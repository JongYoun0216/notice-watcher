// 페이지에서 게시글 목록을 찾아낸다.
// 결과: { method, items: [{ key, title, url, date, tags, org, deadline }], candidates }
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
  found.sort((a, b) => b.score - a.score);
  const pick = rule?.pattern ? found.find((f) => f.pattern === rule.pattern) : found[0];
  return {
    method: "자동 인식", items: pick?.items ?? [], pattern: pick?.pattern ?? null,
    candidates: found.slice(0, 4).map((f) => ({ pattern: f.pattern, count: f.items.length, sample: f.items.slice(0, 2).map((i) => i.title) })),
  };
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
  const r = (!custom && (aicoss($, pageUrl) ?? kboard($, pageUrl))) || generic($, pageUrl, rule);
  return { ...r, pageTitle: clean($("title").first().text()).slice(0, 80), feed: feedLink ? httpUrl(feedLink, pageUrl)?.href ?? null : null };
}
