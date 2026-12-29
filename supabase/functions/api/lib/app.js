// 요청 처리: 사이트 등록, 새 글 확인, 알림 전송
import { fetchPage, robotsStatus, checkUrl, UserError } from "./fetcher.js";
import { extract, isLinkareer, LINKAREER_INTERESTS, isAllforyoung, tagOptions } from "./extract.js";
import { telegramReady, sendTelegram, telegramMessages, kakaoDigestText, kakaoAuthUrl, kakaoExchange, sendKakao } from "./notify.js";

const CORS = {
  "vary": "origin",
  "access-control-allow-headers": "content-type, x-app-key, x-cron-key",
  "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8" } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (v) => [...new Set((Array.isArray(v) ? v : String(v ?? "").split(/[,\n]/)).map((s) => String(s).trim()).filter(Boolean))].slice(0, 30);

async function same(a, b) {
  if (!a || !b) return false;
  const h = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// 링커리어 주소는 최신순으로 맞추고, 고른 관심 분야를 주소에 넣는다. 요즘것들은 고른 분류를 tags 로 넣는다.
export function normalizeUrl(raw, interests) {
  const url = checkUrl(String(raw ?? "").trim());
  url.hash = "";
  if (isLinkareer(url.href) && url.pathname.startsWith("/list/")) {
    url.searchParams.delete("page");
    url.searchParams.set("filterBy_status", "OPEN");
    url.searchParams.set("orderBy_direction", "DESC");
    url.searchParams.set("orderBy_field", "CREATED_AT");
    if (Array.isArray(interests)) {
      url.searchParams.delete("filterBy_interestIDs");
      for (const id of interests) if (LINKAREER_INTERESTS[id]) url.searchParams.append("filterBy_interestIDs", String(id));
    }
  }
  if (isAllforyoung(url.href)) {
    url.searchParams.delete("page");
    const tags = (Array.isArray(interests) ? interests : url.searchParams.getAll("tags")).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 1e6);
    url.searchParams.delete("tags");
    for (const id of [...new Set(tags)].slice(0, 6)) url.searchParams.append("tags", String(id));
  }
  return url.href;
}

// 한 번 확인할 때 읽을 주소들. 요즘것들에서 분류를 여러 개 골랐으면 분류마다 하나씩이다.
export function pagesFor(href) {
  const url = new URL(href);
  const tags = isAllforyoung(href) ? url.searchParams.getAll("tags") : [];
  if (tags.length < 2) return [href];
  return tags.map((t) => { const u = new URL(href); u.searchParams.delete("tags"); u.searchParams.set("tags", t); return u.href; });
}

export function matches(site, item) {
  const text = [item.title, item.org, ...(item.tags ?? [])].filter(Boolean).join(" ").toLowerCase();
  const inc = site.include ?? [], exc = site.exclude ?? [];
  if (exc.some((w) => text.includes(w.toLowerCase()))) return false;
  return !inc.length || inc.some((w) => text.includes(w.toLowerCase()));
}

// JSON 값은 문자열로 만들어 $n::text::jsonb 로 넘긴다. $n::jsonb 로 쓰면 연결 라이브러리가 한 번 더 문자열로 감싸 저장한다.
const SITE_COLS = "id, url, name, rule, include, exclude, method, created_at, last_checked_at, last_ok_at, last_error, fail_count, last_count";
const POST_COLS = "p.id, p.site_id, p.title, p.url, p.date::text as date, p.tags, p.org, p.deadline::text as deadline, p.found_at, p.is_new, p.matched, p.read";
// 카카오톡 하루 요약을 보내기 시작하는 한국 시각(시)
const DIGEST_HOUR = 16;

export function createApp({ db, env, fetchImpl = fetch, now = () => new Date() }) {
  const webUrl = env.WEB_URL || "https://example.com";
  // 요청을 보내도 되는 웹 화면 주소. 다른 사이트의 페이지가 방문자 브라우저를 통해 몰래 요청하는 것을 막는다.
  const origins = new Set([webUrl, ...(env.ALLOWED_ORIGINS ?? "").split(",")].filter(Boolean).map((u) => new URL(u.trim()).origin));
  const getSetting = async (key) => (await db.q("select value from settings where key = $1", [key]))[0]?.value ?? null;
  const setSetting = (key, value) => db.q("insert into settings(key, value) values ($1, $2::text::jsonb) on conflict (key) do update set value = excluded.value", [key, JSON.stringify(value)]);

  async function load(url, rule) {
    const pages = [];
    for (const p of pagesFor(url)) pages.push(await fetchPage(p));
    const page = pages[0];
    let results = pages.map((p) => extract(p.text, p.url, rule ?? {}));
    // 글이 한두 개뿐인 분류도 같은 묶음으로 읽도록, 다른 분류에서 찾은 묶음을 알려 주고 다시 읽는다
    const known = results.find((r) => r.items.length);
    if (pages.length > 1 && known?.pattern && !rule?.pattern) results = pages.map((p) => extract(p.text, p.url, { ...rule, pattern: known.pattern }));
    const found = { ...(results.find((r) => r.items.length) ?? results[0]) };
    if (pages.length > 1) {
      const seen = new Map();
      for (const i of results.flatMap((r) => r.items)) if (!seen.has(i.key)) seen.set(i.key, i);
      found.items = [...seen.values()];
      // 번호가 큰 글이 최신이다
      if (found.items.every((i) => /^\d+$/.test(i.key))) found.items.sort((a, b) => b.key - a.key);
      found.emptyOk = !found.items.length && results.every((r) => r.emptyOk);
    }
    if (isAllforyoung(url)) found.options = tagOptions(page.text);
    if (found.linkless) {
      // 카드 자료에는 글 번호만 있고 주소가 없다. 한 번 찾아 둔 주소 틀을 쓰고, 없으면 지금 찾는다. 끝내 못 찾으면 목록 주소로 연결한다.
      found.link = linkTemplate(rule?.link, page.url) ?? await findLink(found.items, page.url) ?? "-";
      for (const i of found.items) i.url ??= found.link === "-" ? page.url : found.link.replace("{id}", encodeURIComponent(i.key));
    }
    return found;
  }

  // 저장해 둔 주소 틀은 같은 사이트의 http(s) 주소일 때만 쓴다
  function linkTemplate(link, pageUrl) {
    if (link === "-") return "-";
    try { return link?.includes("{id}") && new URL(link.replace("{id}", "1")).origin === new URL(pageUrl).origin ? link : null; } catch { return null; }
  }

  // 목록 주소의 경로에 글 번호를 붙여 보며 상세 페이지를 찾는다. 열린 페이지에 그 글 제목이 있어야 맞는 주소로 본다.
  async function findLink(items, pageUrl) {
    const u = new URL(pageUrl);
    const parts = u.pathname.split("/").filter(Boolean);
    const bases = [];
    for (let n = parts.length; n >= 1; n--) {
      const head = parts.slice(0, n);
      bases.push(head.join("/"));
      if (/[^s]s$/.test(head[n - 1])) bases.push([...head.slice(0, -1), head[n - 1].slice(0, -1)].join("/"));
    }
    const squash = (t) => t.replace(/\s+/g, "");
    for (const base of [...new Set(bases)].slice(0, 5)) {
      for (const item of items.slice(0, 2)) {
        // 제목에서 특수문자가 없는 가장 긴 토막을 골라 비교한다 (특수문자는 페이지 안에서 다르게 적힐 수 있다)
        const piece = squash((item.title.match(/[가-힣A-Za-z0-9 ]{6,}/g) ?? []).sort((a, b) => b.length - a.length)[0] ?? "");
        if (piece.length < 5) continue;
        const tpl = `${u.origin}/${base}/{id}`;
        try {
          const page = await fetchPage(tpl.replace("{id}", encodeURIComponent(item.key)), { timeout: 8000 });
          if (new URL(page.url).pathname !== u.pathname && squash(page.text).includes(piece)) return tpl;
        } catch { /* 없는 주소면 다음 후보로 */ }
        break;
      }
    }
    return null;
  }

  async function checkSite(site) {
    try {
      const found = await load(site.url, site.rule);
      if (!found.items.length && !found.emptyOk) throw new UserError("글 목록을 찾지 못했습니다. 사이트 구조가 바뀌었을 수 있습니다.");
      // 카드 자료로 읽은 사이트는 어떤 묶음을 읽었는지와 상세 주소 틀을 기억해 둔다. 글이 한두 개로 줄어도 같은 묶음을 읽고, 주소를 매번 다시 찾지 않는다.
      if (found.method === "카드 자료" && found.pattern && (site.rule?.pattern !== found.pattern || (found.link && site.rule?.link !== found.link))) {
        site.rule = { ...site.rule, pattern: found.pattern, ...(found.link ? { link: found.link } : {}) };
        await db.q("update sites set rule = $2::text::jsonb where id = $1", [site.id, JSON.stringify(site.rule)]);
      }
      const first = !site.last_ok_at;
      const rows = found.items.map((i) => ({ ...i, matched: matches(site, i) }));
      const added = await db.q(
        `insert into posts (site_id, key, title, url, date, tags, org, deadline, matched, is_new, read)
         select $1::int, x.key, x.title, x.url, x.date, coalesce(x.tags, '[]'::jsonb), x.org, x.deadline, x.matched, $3::boolean, $4::boolean
         from jsonb_to_recordset($2::text::jsonb) as x(key text, title text, url text, date date, tags jsonb, org text, deadline date, matched boolean)
         on conflict (site_id, key) do nothing returning id, matched`,
        [site.id, JSON.stringify(rows), !first, first]);
      await db.q("update sites set last_checked_at = now(), last_ok_at = now(), last_error = null, fail_count = 0, last_count = $2, method = $3 where id = $1",
        [site.id, found.items.length, found.method]);
      return { ok: true, first, count: found.items.length, added: first ? 0 : added.filter((r) => r.matched).length };
    } catch (e) {
      if (!(e instanceof UserError)) console.error("checkSite", site.url, e);
      const message = e instanceof UserError ? e.message : "확인하는 중 오류가 발생했습니다.";
      const [row] = await db.q("update sites set last_checked_at = now(), last_error = $2, fail_count = fail_count + 1 where id = $1 returning fail_count", [site.id, message]);
      return { ok: false, error: message, failCount: row?.fail_count ?? 0 };
    }
  }

  // 아직 텔레그램으로 보내지 않은 새 글을 보낸다. 실패하면 표시를 남기지 않아 다음 실행 때 다시 시도한다.
  async function flushTelegram() {
    if (!telegramReady(env)) return { sent: 0, skipped: "텔레그램이 설정되지 않았습니다." };
    const posts = await db.q(
      `select ${POST_COLS}, s.name as site_name from posts p join sites s on s.id = p.site_id
       where p.is_new and p.matched and p.notified_at is null and p.found_at > now() - interval '3 days' order by p.site_id, p.id desc`);
    if (!posts.length) return { sent: 0 };
    try {
      for (const m of telegramMessages(posts)) await sendTelegram(env, fetchImpl, m);
    } catch (e) {
      console.error(e);
      return { sent: 0, error: e.message };
    }
    await db.q("update posts set notified_at = now() where id in (select (jsonb_array_elements_text($1::text::jsonb))::int)", [JSON.stringify(posts.map((p) => p.id))]);
    return { sent: posts.length };
  }

  async function kakaoSend(text) {
    const tokens = await getSetting("kakao");
    try {
      const next = await sendKakao(env, fetchImpl, tokens, text, webUrl);
      if (next !== tokens) await setSetting("kakao", next);
    } catch (e) {
      if (e.tokens && e.tokens !== tokens) await setSetting("kakao", e.tokens);
      throw e;
    }
  }

  async function sendDigest() {
    if (!(await getSetting("kakao"))?.refresh) return { sent: 0, skipped: "카카오톡이 연결되지 않았습니다." };
    const posts = await db.q(
      `select ${POST_COLS}, s.name as site_name from posts p join sites s on s.id = p.site_id
       where p.is_new and p.matched and p.digested_at is null and p.found_at > now() - interval '3 days' order by p.id desc`);
    if (!posts.length) return { sent: 0 };
    try { await kakaoSend(kakaoDigestText(posts)); } catch (e) { console.error(e); return { sent: 0, error: e.message }; }
    await db.q("update posts set digested_at = now() where id in (select (jsonb_array_elements_text($1::text::jsonb))::int)", [JSON.stringify(posts.map((p) => p.id))]);
    return { sent: posts.length };
  }

  async function runAll() {
    const sites = await db.q(`select ${SITE_COLS} from sites order by id`);
    const results = [];
    for (const site of sites) {
      const r = await checkSite(site);
      results.push({ site: site.name, ...r });
      // 세 번 연속 실패한 순간에 한 번만 알린다
      if (!r.ok && r.failCount === 3 && telegramReady(env)) {
        await sendTelegram(env, fetchImpl, `⚠️ <b>${site.name.replace(/[<>&]/g, "")}</b> 수집 오류가 3번 이어졌습니다.\n${r.error.replace(/[<>&]/g, "")}`).catch((e) => console.error(e));
      }
    }
    const telegram = await flushTelegram();
    // 한국 시각 16시 이후 첫 실행에서 하루 요약을 보낸다
    const kst = new Date(now().getTime() + 9 * 3600e3);
    const today = kst.toISOString().slice(0, 10);
    let digest = null;
    if (kst.getUTCHours() >= DIGEST_HOUR && (await getSetting("digest_day")) !== today) {
      digest = await sendDigest();
      // 카카오톡이 연결되지 않아 건너뛴 날은 표시하지 않는다. 그날 늦게 연결하면 바로 요약이 나가야 한다.
      if (!digest.error && !digest.skipped) await setSetting("digest_day", today);
    }
    return { results, telegram, digest };
  }

  async function state() {
    const [sites, posts, kakao] = await Promise.all([
      db.q(`select ${SITE_COLS} from sites order by id`),
      // 같은 때 발견한 글은 게시판에 나온 순서대로 보여 준다
      db.q(`select ${POST_COLS} from posts p order by p.found_at desc, p.id limit 400`),
      getSetting("kakao"),
    ]);
    return {
      sites, posts, interests: LINKAREER_INTERESTS, locked: Boolean(env.APP_PASSWORD),
      telegram: telegramReady(env),
      kakao: { available: Boolean(env.KAKAO_REST_KEY), connected: Boolean(kakao?.refresh), expires: kakao?.refresh_exp ?? null },
    };
  }

  async function preview(body) {
    const url = normalizeUrl(body.url, body.interests);
    const [found, allowed] = await Promise.all([load(url, body.rule), robotsStatus(url)]);
    return {
      url, method: found.method, count: found.items.length, items: found.items.slice(0, 8), pattern: found.pattern ?? null,
      candidates: found.candidates ?? [], pageTitle: found.pageTitle ?? "", robotsAllowed: allowed,
      linkareer: isLinkareer(url), interests: new URL(url).searchParams.getAll("filterBy_interestIDs").map(Number),
      // 등록 화면에 보여 줄 분류 선택 버튼
      filter: isLinkareer(url) && new URL(url).pathname.startsWith("/list/")
        ? { label: "관심 분야 (링커리어)", options: Object.entries(LINKAREER_INTERESTS).map(([id, name]) => ({ id: +id, name })), selected: new URL(url).searchParams.getAll("filterBy_interestIDs").map(Number) }
        : found.options?.length ? { label: "분류 (요즘것들)", options: found.options, selected: new URL(url).searchParams.getAll("tags").map(Number) } : null,
      nameHint: isAllforyoung(url) ? `요즘것들 ${(found.pageTitle ?? "").split("|")[0].trim()}`.trim() : null,
    };
  }

  async function route(req, path) {
    const method = req.method;
    const body = ["POST", "PATCH"].includes(method) ? await req.json().catch(() => ({})) : {};
    const id = Number(/^\/sites\/(\d+)/.exec(path)?.[1]);

    if (method === "GET" && path === "/state") return json(await state());
    if (method === "POST" && path === "/preview") return json(await preview(body));

    if (method === "POST" && path === "/sites") {
      const url = normalizeUrl(body.url, body.interests);
      const name = String(body.name ?? "").trim().slice(0, 40) || new URL(url).hostname;
      const rule = body.rule?.pattern ? { pattern: String(body.rule.pattern).slice(0, 500) } : {};
      if ((await db.q("select 1 from sites where url = $1", [url])).length) throw new UserError("이미 등록된 주소입니다.");
      if ((await db.q("select count(*)::int as n from sites"))[0].n >= 40) throw new UserError("사이트는 40개까지 등록할 수 있습니다.");
      const [site] = await db.q(`insert into sites (url, name, rule, include, exclude) values ($1, $2, $3::text::jsonb, $4::text::jsonb, $5::text::jsonb) returning ${SITE_COLS}`,
        [url, name, JSON.stringify(rule), JSON.stringify(words(body.include)), JSON.stringify(words(body.exclude))]);
      const check = await checkSite(site);
      if (!check.ok) {
        await db.q("delete from sites where id = $1", [site.id]);
        throw new UserError(check.error);
      }
      return json({ ok: true, check });
    }

    if (id && method === "PATCH" && path === `/sites/${id}`) {
      const [site] = await db.q(`select ${SITE_COLS} from sites where id = $1`, [id]);
      if (!site) return json({ error: "사이트를 찾을 수 없습니다." }, 404);
      const next = {
        name: body.name !== undefined ? String(body.name).trim().slice(0, 40) || site.name : site.name,
        include: body.include !== undefined ? words(body.include) : site.include,
        exclude: body.exclude !== undefined ? words(body.exclude) : site.exclude,
      };
      await db.q("update sites set name = $2, include = $3::text::jsonb, exclude = $4::text::jsonb where id = $1", [id, next.name, JSON.stringify(next.include), JSON.stringify(next.exclude)]);
      // 필터가 바뀌면 이미 모은 글에도 다시 적용한다. 예전 글이 새 글처럼 알림으로 나가지 않게 보낸 것으로 표시한다.
      const posts = await db.q("select id, title, org, tags from posts where site_id = $1", [id]);
      await db.q(
        `update posts p set matched = x.m, notified_at = coalesce(p.notified_at, now()), digested_at = coalesce(p.digested_at, now())
         from jsonb_to_recordset($1::text::jsonb) as x(id int, m boolean) where p.id = x.id`,
        [JSON.stringify(posts.map((p) => ({ id: p.id, m: matches(next, p) })))]);
      return json({ ok: true });
    }

    if (id && method === "DELETE" && path === `/sites/${id}`) {
      await db.q("delete from sites where id = $1", [id]);
      return json({ ok: true });
    }

    if (id && method === "POST" && path === `/sites/${id}/check`) {
      const [site] = await db.q(`select ${SITE_COLS} from sites where id = $1`, [id]);
      if (!site) return json({ error: "사이트를 찾을 수 없습니다." }, 404);
      const check = await checkSite(site);
      return json({ check, telegram: await flushTelegram() });
    }

    if (method === "POST" && path === "/run") return json(await runAll());
    if (method === "POST" && path === "/digest") return json(await sendDigest());

    // 모아 둔 모든 글에서 찾는다. 띄어 쓴 단어는 모두 들어 있어야 하고, 제목·기관·분류를 본다.
    if (method === "POST" && path === "/search") {
      const terms = String(body.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6).map((w) => w.slice(0, 40).replace(/[\\%_]/g, "\\$&"));
      if (!terms.length) return json({ posts: [] });
      const siteId = Number.isInteger(body.siteId) ? body.siteId : null;
      const posts = await db.q(
        `select ${POST_COLS} from posts p
         where ($1::int is null or p.site_id = $1::int)
           and not exists (
             select 1 from jsonb_array_elements_text($2::text::jsonb) as w(term)
             where lower(p.title || ' ' || coalesce(p.org, '') || ' ' || p.tags::text) not like '%' || w.term || '%')
         order by p.found_at desc, p.id limit 200`,
        [siteId, JSON.stringify(terms)]);
      return json({ posts });
    }

    if (method === "POST" && path === "/posts/read") {
      if (Array.isArray(body.ids)) await db.q("update posts set read = true where id in (select (jsonb_array_elements_text($1::text::jsonb))::int)", [JSON.stringify(body.ids.map(Number).filter(Number.isInteger))]);
      else await db.q("update posts set read = true where not read");
      return json({ ok: true });
    }

    if (method === "POST" && path === "/test/telegram") {
      if (!telegramReady(env)) throw new UserError("텔레그램 봇 정보가 서버에 설정되지 않았습니다.");
      await sendTelegram(env, fetchImpl, "공지 알리미 시험 메시지입니다. 새 글이 올라오면 여기로 알려 드립니다.").catch((e) => { throw new UserError(e.message); });
      return json({ ok: true });
    }
    if (method === "POST" && path === "/test/kakao") {
      await kakaoSend("공지 알리미 시험 메시지입니다. 매일 오후 4시 이후 새 글 요약을 여기로 보내 드립니다.").catch((e) => { throw new UserError(e.message); });
      return json({ ok: true });
    }

    if (method === "POST" && path === "/kakao/start") {
      if (!env.KAKAO_REST_KEY) throw new UserError("카카오 앱 키가 서버에 설정되지 않았습니다.");
      const state = crypto.randomUUID();
      await setSetting("kakao_state", { state, exp: Date.now() + 10 * 60000 });
      return json({ url: kakaoAuthUrl(env, state) });
    }
    if (method === "DELETE" && path === "/kakao") {
      await db.q("delete from settings where key = 'kakao'");
      return json({ ok: true });
    }
    return json({ error: "없는 주소입니다." }, 404);
  }

  // 카카오 로그인 화면에서 돌아오는 주소. 브라우저가 직접 여는 주소라 비밀번호 대신 1회용 state로 확인한다.
  async function kakaoCallback(url) {
    const saved = await getSetting("kakao_state");
    await db.q("delete from settings where key = 'kakao_state'");
    const text = (msg, status = 400) => new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
    if (!saved || saved.exp < Date.now() || !(await same(saved.state, url.searchParams.get("state")))) return text("연결 요청이 만료되었습니다. 공지 알리미에서 다시 시도해 주세요.");
    const code = url.searchParams.get("code");
    if (!code) return text("카카오 로그인이 취소되었습니다.");
    try {
      await setSetting("kakao", await kakaoExchange(env, fetchImpl, code));
    } catch (e) {
      console.error(e);
      return text("카카오톡 연결에 실패했습니다. 앱 키와 Redirect URI 설정을 확인해 주세요.", 502);
    }
    return new Response(null, { status: 302, headers: { location: `${webUrl}#settings` } });
  }

  async function handler(req) {
    try {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      const url = new URL(req.url);
      // 브라우저는 다른 사이트에서 온 요청에 Origin 을 붙인다. 허용한 주소가 아니면 처리하지 않는다.
      const origin = req.headers.get("origin");
      if (origin && !origins.has(origin) && origin !== url.origin) return json({ error: "허용되지 않은 곳에서 온 요청입니다." }, 403);
      const path = url.pathname.replace(/^.*?\/api(?=\/|$)/, "").replace(/\/$/, "") || "/";
      if (req.method === "GET" && path === "/kakao/callback") return await kakaoCallback(url);

      // 기본은 로그인 없이 쓴다. 서버에 APP_PASSWORD를 넣었을 때만 비밀번호를 확인한다.
      const cronOk = ["/run", "/digest"].includes(path) && await same(req.headers.get("x-cron-key"), env.CRON_SECRET);
      if (env.APP_PASSWORD && !cronOk && !(await same(req.headers.get("x-app-key"), env.APP_PASSWORD))) {
        await sleep(600); // 비밀번호를 빠르게 여러 번 대입하지 못하게 늦춘다
        return json({ error: "비밀번호가 맞지 않습니다." }, 401);
      }
      return await route(req, path);
    } catch (e) {
      if (e instanceof UserError) return json({ error: e.message }, 400);
      console.error(e);
      return json({ error: "서버에서 오류가 발생했습니다." }, 500);
    }
  }

  return async (req) => {
    const res = await handler(req);
    const origin = req.headers.get("origin");
    if (origin && origins.has(origin) && res.status !== 302) res.headers.set("access-control-allow-origin", origin);
    return res;
  };
}
