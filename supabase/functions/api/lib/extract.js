// 페이지에서 게시글 목록을 찾아낸다.
// 결과: { method, items: [{ key, title, url, date, tags, org, deadline }], candidates }
// 카드 자료에서 읽은 글은 url 이 비어 있을 수 있다(linkless). 그때는 app.js 가 상세 주소를 찾아 채운다.
import * as cheerio from "cheerio";

const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
const DATE = /(?<!\d)(20\d{2})\s?[.\-/년]\s?(\d{1,2})\s?[.\-/월]\s?(\d{1,2})(?!\d)/;
const PAGING = /^(page|pageid|pageno|pageindex|pagenum|pg|p|offset|limit|sort|search\w*|keyword|cate|category\d*|utm_\w+)$/i;

export function findDate(text) {
  const m = DATE.exec(text ?? "");
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}

function uniq(items) {
  const seen = new Map();
  for (const it of items) {
    if (!it.key || !it.title) continue;
    const old = seen.get(it.key);
    if (!old) seen.set(it.key, { date: null, tags: [], org: null, deadline: null, ...it, title: it.title.slice(0, 300) });
  }
  return [...seen.values()];
}

function httpUrl(href, base) {
  try {
    const u = new URL(href, base);
    return ["http:", "https:"].includes(u.protocol) ? u : null;
  } catch { return null; }
}

/* 링커리어: 화면을 그릴 때 쓰는 데이터가 페이지 안에 JSON으로 들어 있다. */
export const LINKAREER_INTERESTS = {
  13: "과학/공학/기술/IT", 15: "창업/자기계발", 5: "교육", 17: "콘텐츠", 6: "디자인/사진/예술/영상",
  8: "경영/컨설팅/마케팅", 7: "경제/금융", 2: "언론/미디어", 3: "문화/역사", 4: "행사/페스티벌",
  21: "사회공헌/교류", 16: "환경/에너지", 11: "의료/보건", 1: "여행/호텔/항공", 9: "정치/사회/법률",
  10: "체육/헬스", 12: "뷰티/미용/화장품", 14: "요리/식품", 56: "유통/물류", 55: "기타",
};
const LINKAREER_TYPES = { 1: "대외활동", 3: "공모전", 5: "인턴/채용", 6: "교육" };

export const isLinkareer = (url) => /(^|\.)linkareer\.com$/.test(new URL(url).hostname);

function linkareer(html, pageUrl) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) return null;
  let state;
  try { state = JSON.parse(m[1]).props?.pageProps?.__APOLLO_STATE__; } catch { return null; }
  const root = state?.ROOT_QUERY;
  if (!root) return null;
  // 광고 칸(activityListFromAds...)은 빼고 실제 목록만 쓴다
  const lists = Object.entries(root).filter(([k, v]) => k.startsWith("activities(") && Array.isArray(v?.nodes));
  if (!lists.length) return null;
  const filtered = new URL(pageUrl).searchParams.has("filterBy_interestIDs");
  const items = lists.flatMap(([, v]) => v.nodes).map((n) => state[n.__ref] ?? n)
    // 분야를 골랐을 때는 분야와 무관하게 끼어드는 교육 과정 글을 뺀다
    .filter((a) => a?.id && !(filtered && a.activityTypeID === 6))
    .map((a) => ({
      key: String(a.id), title: clean(a.title), url: `https://linkareer.com/activity/${a.id}`,
      org: clean(a.organizationName) || null,
      tags: [LINKAREER_TYPES[a.activityTypeID]].filter(Boolean),
      deadline: a.recruitCloseAt ? new Date(a.recruitCloseAt + 9 * 3600e3).toISOString().slice(0, 10) : null,
    }));
  return { method: "링커리어 전용", items: uniq(items) };
}

/* AICOSS 사업단: 글 번호가 자바스크립트 함수에 들어 있다. */
function aicoss($, pageUrl) {
  if (!/(^|\.)aicoss\.kr$/.test(new URL(pageUrl).hostname)) return null;
  const board = new URL(pageUrl).pathname.replace(/\/?$/, "/");
  const items = $('a[href*="movePageView("]').toArray().map((el) => {
    const id = /movePageView\((\d+)\)/.exec($(el).attr("href"))?.[1];
    const row = $(el).closest("tr");
    return {
      key: id, title: clean($(el).find("strong").first().text()), url: new URL(`${board}view/${id}`, pageUrl).href,
      date: findDate(row.text()),
      tags: $(el).find(".boardCat-wrap > span").toArray().map((s) => clean($(s).text())).filter(Boolean),
    };
  });
  return items.length ? { method: "AICOSS 전용", items: uniq(items) } : null;
}

/* KBoard: 소중사업단 등 워드프레스 사이트에서 많이 쓰는 게시판 */
function kboard($, pageUrl) {
  const items = $('a[href*="mod=document"][href*="uid="]').toArray().map((el) => {
    const u = httpUrl($(el).attr("href"), pageUrl);
    const uid = u?.searchParams.get("uid");
    if (!uid) return {};
    const title = clean($(el).find(".custom-title").first().text()) || clean($(el).text());
    const link = new URL(u.pathname, u);
    link.search = `?uid=${uid}&mod=document`;
    return { key: uid, title, url: link.href, date: findDate($(el).closest("tr,li,.kboard-list-item").text()) };
  });
  return items.length >= 2 ? { method: "KBoard 게시판", items: uniq(items) } : null;
}

function feed(xml, pageUrl) {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml.slice(0, 2000))) return null;
  const $ = cheerio.load(xml, { xml: true });
  const items = $("item, entry").toArray().map((el) => {
    const $e = $(el);
    const href = clean($e.children("link").first().text()) || $e.children("link").attr("href") || "";
    const u = httpUrl(href, pageUrl);
    const when = new Date(clean($e.children("pubDate, published, updated, dc\\:date").first().text()));
    return {
      key: clean($e.children("guid, id").first().text()) || u?.href, title: clean($e.children("title").first().text()),
      url: u?.href ?? pageUrl, date: isNaN(when) ? null : new Date(+when + 9 * 3600e3).toISOString().slice(0, 10),
    };
  });
  return { method: "RSS", items: uniq(items) };
}

/* 처음 보는 사이트: 모양이 같은 링크끼리 묶어서 게시판처럼 보이는 묶음을 고른다. */
function describeLink($, el, pageUrl) {
  const href = $(el).attr("href") ?? "";
  const script = /^\s*javascript:/i.test(href) ? href.replace(/^\s*javascript:/i, "") : (!href || href.startsWith("#")) ? $(el).attr("onclick") ?? "" : "";
  if (script) {
    const m = /([\w$.]+)\s*\(([^)]*\d[^)]*)\)/.exec(script);
    if (!m) return null;
    return { pattern: `js:${m[1]}`, key: `${m[1]}(${m[2].replace(/['"\s]/g, "")})`, url: pageUrl };
  }
  if (/^(mailto|tel):/i.test(href)) return null;
  const u = httpUrl(href, pageUrl);
  if (!u) return null;
  u.hash = "";
  const keep = [...u.searchParams].filter(([k]) => !PAGING.test(k)).sort(([a], [b]) => a < b ? -1 : 1);
  const id = u.pathname.replace(/;jsessionid=[^/?]*/i, "");
  if (!/\d/.test(id + keep.map(([, v]) => v).join())) return null;
  const pattern = u.host + id.replace(/\d+/g, "#") + "?" + keep.map(([k, v]) => `${k}=${/\d/.test(v) ? "#" : v}`).join("&");
  return { pattern, key: `${u.host}${id}?${keep.map(([k, v]) => `${k}=${v}`).join("&")}`, url: u.href };
}

function rowText($, el, pattern, patterns) {
  // 같은 묶음의 다른 글이 섞이기 직전까지 부모로 올라가며 날짜를 찾는다
  let node = $(el), text = "";
  for (let i = 0; i < 6; i++) {
    const parent = node.parent();
    if (!parent.length || parent.is("body,html")) break;
    const keys = new Set(parent.find("a").toArray().map((a) => patterns.get(a)).filter((p) => p?.pattern === pattern).map((p) => p.key));
    if (keys.size > 1) break;
    node = parent; text = node.text();
  }
  return text || $(el).text();
}

function generic($, pageUrl, rule) {
  const scope = rule?.selector ? $(rule.selector) : $.root();
  $("script,style,noscript").remove();
  const info = new Map(), groups = new Map();
  for (const el of scope.find("a").addBack("a").toArray()) {
    const d = describeLink($, el, pageUrl);
    if (!d) continue;
    info.set(el, d);
    const g = groups.get(d.pattern) ?? groups.set(d.pattern, new Map()).get(d.pattern);
    const title = clean($(el).attr("title")) && clean($(el).text()).length < 4 ? clean($(el).attr("title")) : clean($(el).text());
    const old = g.get(d.key);
    if (!old || title.length > old.title.length) g.set(d.key, { ...d, el, title });
  }
  const found = [];
  for (const [pattern, g] of groups) {
    const rows = [...g.values()].filter((r) => r.title.length >= 4 && !/^[\d\s.,]+$/.test(r.title));
    if (rows.length < 3 && rule?.pattern !== pattern) continue;
    const items = rows.map((r) => ({ key: r.key, title: r.title, url: r.url, date: findDate(rowText($, r.el, pattern, info)) }));
    const dated = items.filter((i) => i.date).length / (items.length || 1);
    const length = items.reduce((s, i) => s + Math.min(i.title.length, 40), 0) / (items.length || 1);
    found.push({ pattern, items: uniq(items), score: Math.min(items.length, 20) + dated * 40 + length });
  }
  return found.sort((a, b) => b.score - a.score);
}

// 링크 묶음과 카드 자료 묶음을 함께 놓고 가장 게시판다운 것을 고른다. 점수가 같으면 실제 링크가 있는 쪽을 쓴다.
function auto($, html, pageUrl, rule) {
  const data = rule?.selector ? { found: [], emptyOk: false } : cards(html, pageUrl, rule);
  const links = generic($, pageUrl, rule);
  const all = [...links.map((f) => ({ ...f, method: "자동 인식" })), ...data.found.map((f) => ({ ...f, method: "카드 자료" }))]
    .sort((a, b) => b.score - a.score);
  const pick = rule?.pattern ? all.find((f) => f.pattern === rule.pattern) : all[0];
  const isData = pick ? pick.method === "카드 자료" : Boolean(rule?.pattern?.startsWith("data:"));
  return {
    method: isData ? "카드 자료" : "자동 인식", items: pick?.items ?? [], pattern: pick?.pattern ?? null,
    // 주소가 자료에 없으면 글 번호로 상세 주소를 찾아야 한다 (app.js 의 resolveLinks)
    linkless: isData && (pick?.items ?? []).some((i) => !i.url), emptyOk: isData && !pick && data.emptyOk,
    candidates: all.slice(0, 4).map((f) => ({ pattern: f.pattern, count: f.items.length, sample: f.items.slice(0, 2).map((i) => i.title) })),
  };
}

/* 카드형 목록: 화면에는 링크가 없고, 페이지 안에 들어 있는 자료(JSON)로 카드를 그리는 사이트 */
const TITLE_KEYS = [/^(title|subject|headline)$/i, /title|subject/i, /^name$/i];
const ID_KEYS = [/^(id|_id|uid|idx|seq|no|num|slug)$/i, /(^|_)(id|idx|seq|no|uid)$/i, /[a-z](Id|Idx|Seq|No)$/];
const AD = /^(ad|ads|advert\w*|sponsor\w*|banner|promotion|promoted)$/i;
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const pickKey = (o, tests, ok) => { for (const t of tests) for (const k of Object.keys(o)) if (t.test(k) && ok(o[k])) return k; return null; };
const isTitle = (v) => typeof v === "string" && clean(v).length >= 4 && clean(v).length <= 300;
const isId = (v) => (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && /^[\w.\-]{1,80}$/.test(v));

function jsonRoots(html) {
  const roots = [];
  const tryParse = (t) => { try { roots.push(JSON.parse(t)); } catch { /* JSON이 아니면 넘어간다 */ } };
  // Next.js(App Router): self.__next_f.push([1,"..."]) 조각을 이어 붙이면 한 줄에 자료 하나씩 들어 있다
  let flight = "";
  for (const m of html.matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)\s*<\/script>/g)) {
    try { const a = JSON.parse(m[1]); if (typeof a[1] === "string") flight += a[1]; } catch { /* 넘어간다 */ }
  }
  for (const line of flight.split("\n")) {
    const m = /^[0-9a-f]+:(?:[A-Z]+)?([\[{][\s\S]*)$/.exec(line);
    if (m) tryParse(m[1]);
  }
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const body = m[2].trim();
    if (/type=["']application\/(ld\+)?json["']|id=["']__NEXT_DATA__["']/i.test(m[1])) tryParse(body);
    else {
      // window.__INITIAL_STATE__ = {...}; 처럼 통째로 넣어 둔 자료
      const w = /^(?:window\.|self\.|var |let |const )[\w$.]+\s*=\s*([\[{][\s\S]*[\]}])\s*;?\s*$/.exec(body);
      if (w) tryParse(w[1]);
    }
  }
  return roots;
}

/* 요즘것들(allforyoung): 분류 하나만 주소로 고를 수 있어서, 여러 분류를 고르면 분류마다 한 번씩 읽어 합친다. */
export const isAllforyoung = (url) => /(^|\.)allforyoung\.com$/.test(new URL(url).hostname) && new URL(url).pathname.startsWith("/posts/");

// 페이지 안 자료에서 분류 목록({ id, type, name } 묶음)을 찾는다
export function tagOptions(html) {
  let best = [];
  const walk = (v, depth) => {
    if (depth > 14 || !v || typeof v !== "object") return;
    if (Array.isArray(v) && v.length >= 3 && v.length > best.length && v.every((e) => isObj(e) && Number.isInteger(e.id) && typeof e.name === "string" && typeof e.type === "string" && Object.keys(e).length <= 4)) best = v;
    for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x, depth + 1);
  };
  for (const root of jsonRoots(html)) walk(root, 0);
  return best.map((e) => ({ id: e.id, name: clean(e.name).slice(0, 30) }));
}

function jsonDate(v) {
  if (typeof v === "number" && v > 1e9) v = new Date(v < 1e11 ? v * 1000 : v).toISOString();
  if (typeof v !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) { const d = new Date(v); return isNaN(d) ? null : new Date(+d + 9 * 3600e3).toISOString().slice(0, 10); }
  return findDate(v);
}

function cardItem(o, pageUrl) {
  const tk = pickKey(o, TITLE_KEYS, isTitle), ik = pickKey(o, ID_KEYS, isId);
  if (!tk || !ik) return null;
  if (o.is_ad === true || o.isAd === true || o.ad === true) return { ad: true };
  const first = (re, map) => { for (const k of Object.keys(o)) if (re.test(k)) { const v = map(o[k]); if (v) return v; } return null; };
  const link = first(/^(url|link|href|permalink|path|(detail|page|web|post|view)_?(url|link|path))$/i, (v) =>
    typeof v === "string" && !/\.(jpe?g|png|gif|webp|svg|pdf)(\?|$)/i.test(v) ? httpUrl(v, pageUrl)?.href : null);
  let deadline = first(/(dead|due|close|expire|finish|end).*(at|date|dt|time|day|line)$|^deadline$/i, jsonDate);
  if (!deadline) {
    const d = first(/^d_?day$/i, (v) => typeof v === "string" && /^D\s*-\s*(\d+|day)$/i.test(v.trim()) ? v : null);
    if (d) deadline = new Date(Date.now() + 9 * 3600e3 + (parseInt(d.replace(/\D/g, "")) || 0) * 864e5).toISOString().slice(0, 10);
  }
  const tags = [];
  for (const k of Object.keys(o)) {
    if (/^(tags?|categor(y|ies)|keywords?|types?|fields?)$/i.test(k)) {
      for (const t of [o[k]].flat()) {
        const name = typeof t === "string" ? t : isObj(t) ? t.name ?? t.title ?? t.label : null;
        if (typeof name === "string" && clean(name) && clean(name).length <= 20) tags.push(clean(name));
      }
    }
  }
  return {
    shape: tk, key: String(o[ik]), title: clean(o[tk]), url: link,
    date: first(/(creat|publish|post|regist|writ|upload|open).*(at|date|dt|time)$|^(date|datetime|reg_?d(ate|t))$/i, jsonDate),
    deadline, tags: [...new Set(tags)].slice(0, 5),
    org: first(/^(organi[sz]ation|organizer|org|company|host|agency|institution)(_?name)?$/i, (v) => typeof v === "string" ? clean(v).slice(0, 60) : null),
  };
}

function cards(html, pageUrl, rule) {
  const lists = new Map(), empties = new Set();
  let budget = 200000;
  const walk = (v, path, depth) => {
    if (depth > 14 || budget-- < 0) return;
    if (isObj(v)) { for (const k of Object.keys(v)) if (v[k] && typeof v[k] === "object") walk(v[k], path ? path + "." + k : k, depth + 1); return; }
    if (!Array.isArray(v)) return;
    empties.add(path); // 글이 하나도 없거나 광고만 남은 날에도 목록 자리가 그대로 있는지 알 수 있게 적어 둔다
    for (const e of v) {
      if (!isObj(e)) { if (Array.isArray(e)) walk(e, path, depth + 1); continue; }
      // 카드가 { type: "post", data: {...} } 처럼 한 겹 싸여 있는 경우도 본다
      let item = cardItem(e, pageUrl), wrap = "";
      if (!item) for (const k of Object.keys(e)) { if (isObj(e[k]) && (item = cardItem(e[k], pageUrl))) { wrap = k; break; } }
      if (item && !item.ad && !Object.keys(e).some((k) => /^(type|kind)$/i.test(k) && typeof e[k] === "string" && AD.test(e[k]))) {
        const sig = "data:" + path + "|" + (wrap ? wrap + "." : "") + item.shape;
        (lists.get(sig) ?? lists.set(sig, []).get(sig)).push(item);
      }
      walk(e, path, depth + 1);
    }
  };
  for (const root of jsonRoots(html)) walk(root, "", 0);
  const found = [...lists].map(([pattern, raw]) => {
    const items = uniq(raw.map(({ shape, ...i }) => i));
    const n = items.length || 1;
    const dated = items.filter((i) => i.date || i.deadline).length / n;
    const length = items.reduce((s, i) => s + Math.min(i.title.length, 40), 0) / n;
    // 제목 칸이 name 뿐인 묶음은 분류·메뉴 목록인 경우가 많아 점수를 낮춘다
    return { pattern, items, length, score: Math.min(items.length, 20) + dated * 40 + length - (pattern.endsWith("name") ? 30 : 0) };
  }).filter((f) => f.pattern === rule?.pattern || (f.items.length >= 3 && !(f.pattern.endsWith("name") && f.length < 10)))
    .sort((a, b) => b.score - a.score);
  const emptyOk = Boolean(rule?.pattern?.startsWith("data:") && empties.has(rule.pattern.slice(5).split("|")[0]));
  return { found, emptyOk };
}

export function extract(text, pageUrl, rule = {}) {
  const asFeed = feed(text, pageUrl);
  if (asFeed) return asFeed;
  const custom = rule?.pattern || rule?.selector;
  if (!custom && isLinkareer(pageUrl)) {
    const r = linkareer(text, pageUrl);
    if (r) return r;
  }
  const $ = cheerio.load(text);
  const feedLink = $('link[type="application/rss+xml"], link[type="application/atom+xml"]').first().attr("href");
  const r = (!custom && (aicoss($, pageUrl) ?? kboard($, pageUrl))) || auto($, text, pageUrl, rule);
  return { ...r, pageTitle: clean($("title").first().text()).slice(0, 80), feed: feedLink ? httpUrl(feedLink, pageUrl)?.href ?? null : null };
}
