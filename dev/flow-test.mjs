// 시험 모드 서버를 다른 포트에 켜고 실행한다 (실제 전송이 일어나지 않게):
//   DEV_MEMORY=1 PORT=8788 deno run -A --config supabase/functions/api/deno.json dev/server.js
//   BASE=http://localhost:8788 node dev/flow-test.mjs
const B = process.env.BASE ?? "http://localhost:8787";
const PW = process.env.APP_PASSWORD; // 시험 서버를 비밀번호와 함께 켰을 때만 넣는다
const call = async (path, method = "GET", body, headers = PW ? { "x-app-key": PW } : {}) => {
  const r = await fetch(B + path, { method, headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  return { status: r.status, location: r.headers.get("location"), data: await r.json().catch(() => null) };
};
const sql = (q) => fetch(B + "/dev/sql", { method: "POST", body: q }).then((r) => r.json());
const outbox = () => fetch(B + "/dev/outbox").then((r) => r.json());
const cron = { "x-cron-key": "dev-cron" };
let fails = 0;
const ok = (name, cond, extra = "") => { if (!cond) fails++; console.log(cond ? "PASS" : "FAIL", name, extra); };

if (PW) {
  ok("비밀번호 틀림 401", (await call("/api/state", "GET", null, { "x-app-key": "x" })).status === 401);
  ok("크론 키로는 목록 조회 불가", (await call("/api/state", "GET", null, cron)).status === 401);
} else {
  const open = await call("/api/state", "GET", null, {});
  ok("로그인 없이 열림", open.status === 200 && open.data.locked === false);
}
for (const s of [
  { url: "https://www.aicoss.kr/www/notice/", name: "AICOSS 공지" },
  { url: "https://sojoong.kr/notice/notice-board/", name: "소중사업단 공지" },
  { url: "https://linkareer.com/list/activity", interests: [13], name: "링커리어 대외활동", include: "AI, 데이터", exclude: "홍보대사" },
]) { const r = await call("/api/sites", "POST", s); ok(`등록 ${s.name}`, r.data?.check?.first && r.data.check.count > 5, JSON.stringify(r.data)); }
ok("중복 등록 거절", (await call("/api/sites", "POST", { url: "https://www.aicoss.kr/www/notice/" })).status === 400);
for (const u of ["http://192.168.0.1/admin", B + "/", "file:///c:/x", "https://example.com/"]) {
  const r = await call("/api/sites", "POST", { url: u }); ok(`거절 ${u.replace("8787", "…")}`, r.status === 400, r.data?.error);
}
let st = (await call("/api/state")).data;
ok("등록 직후에는 새 글·안 읽은 글 없음", st.posts.length > 40 && !st.posts.some((p) => p.is_new || !p.read), `${st.posts.length}개`);
console.log(st.sites.map((s) => `  ${s.id} ${s.name} | ${s.method} | ${s.last_count} | ${s.url}`).join("\n"));
console.log(st.posts.filter((p) => p.site_id === 3).map((p) => `  ${p.matched ? "O" : "x"} ${p.title.slice(0, 50)}`).join("\n"));

let r = await call("/api/run", "POST", null, cron);
ok("새 글 없으면 알림 없음", r.data.results.every((x) => x.ok && x.added === 0) && (await outbox()).length === 0);

// 글 몇 개를 지워서 "새로 올라온 글"을 흉내 낸다
await sql("delete from posts where id in (select id from posts where site_id=1 order by key::int desc limit 2) or id in (select id from posts where site_id=2 order by key::int desc limit 1) or id in (select id from posts where site_id=3 order by key::int desc limit 6)");
r = await call("/api/run", "POST", null, cron);
console.log(" ", JSON.stringify(r.data));
let box = await outbox();
ok("새 글을 텔레그램으로 전송", box.length === 1 && box[0].to === "telegram" && r.data.results[0].added === 2 && r.data.results[1].added === 1);
console.log(box.map((m) => m.text).join("\n---\n"));
st = (await call("/api/state")).data;
const li = st.posts.filter((p) => p.site_id === 3 && p.is_new);
ok("필터에 안 맞는 링커리어 글은 알림 제외", li.length === 6 && r.data.results[2].added === li.filter((p) => p.matched).length, `${li.filter((p) => p.matched).length}/6 통과`);
r = await call("/api/run", "POST", null, cron);
ok("다시 실행해도 중복 알림 없음", (await outbox()).length === 1);

// 카카오 연결과 하루 요약
ok("연결 전에는 요약 건너뜀", (await call("/api/digest", "POST", null, cron)).data.skipped);
const start = await call("/api/kakao/start", "POST");
const state = new URL(start.data.url).searchParams.get("state");
ok("잘못된 state 거절", (await call("/api/kakao/callback?code=abc&state=wrong")).status === 400);
ok("거절 뒤에는 원래 state도 무효", (await call(`/api/kakao/callback?code=abc&state=${state}`)).status === 400);
const s2 = new URL((await call("/api/kakao/start", "POST")).data.url);
ok("인가 주소", s2.origin + s2.pathname === "https://kauth.kakao.com/oauth/authorize" && s2.searchParams.get("scope") === "talk_message" && s2.searchParams.get("redirect_uri") === B + "/api/kakao/callback");
const cb = await call(`/api/kakao/callback?code=abc&state=${s2.searchParams.get("state")}`);
ok("연결 후 화면으로 돌아옴", cb.status === 302 && cb.location === B + "/#settings", cb.location);
await fetch(B + "/dev/clock", { method: "POST", body: "2026-12-27T06:59:00Z" }); // 한국 15:59
ok("16시 전에는 요약 없음", (await call("/api/run", "POST", null, cron)).data.digest === null);
await fetch(B + "/dev/clock", { method: "POST", body: "2026-12-27T07:07:00Z" }); // 한국 16:07
r = await call("/api/run", "POST", null, cron);
box = await outbox();
const k = box.filter((m) => m.to === "kakao");
ok("16시 이후 카카오 요약 1통", k.length === 1 && r.data.digest.sent > 0 && k[0].text.length <= 200, `${k[0]?.text.length}자`);
console.log(k[0]?.text, "\n ", JSON.stringify(k[0]?.link), k[0]?.button_title);
await call("/api/run", "POST", null, cron);
ok("같은 날 요약은 한 번만", (await outbox()).filter((m) => m.to === "kakao").length === 1);

// 수집 오류
await sql("update sites set url='https://sojoong.kr/notice/no-such-board-xyz/' where id=2");
for (let i = 0; i < 4; i++) r = await call("/api/run", "POST", null, cron);
box = await outbox();
st = (await call("/api/state")).data;
ok("오류 3번째에 한 번만 경고", box.filter((m) => m.text?.includes("수집 오류")).length === 1 && st.sites[1].fail_count === 4, st.sites[1].last_error);
ok("다른 사이트는 계속 정상", r.data.results[0].ok && r.data.results[2].ok);

// 검색
const find = async (q, siteId) => (await call("/api/search", "POST", { q, siteId })).data.posts;
const all = (await call("/api/state")).data.posts;
const word = all.find((p) => p.site_id === 1).title.split(/\s+/).find((w) => w.length >= 3);
let hits = await find(word);
ok("검색: 단어가 든 글만 나옴", hits.length > 0 && hits.every((p) => (p.title + (p.org ?? "") + p.tags.join()).toLowerCase().includes(word.toLowerCase())), `"${word}" ${hits.length}개`);
ok("검색: 사이트로 좁히기", (await find(word, 1)).every((p) => p.site_id === 1) && (await find(word, 3)).every((p) => p.site_id === 3));
ok("검색: 대소문자 구분 없음", (await find("ai")).length === (await find("AI")).length && (await find("AI")).length > 0);
ok("검색: 두 단어는 모두 들어 있어야 함", (await find("AI 없는단어zzz")).length === 0);
ok("검색: 걸러진 글도 찾음", (await find("AI")).length >= all.filter((p) => p.matched && /ai/i.test(p.title)).length);
ok("검색: % 와 _ 는 글자 그대로", (await find("%")).every((p) => (p.title + (p.org ?? "")).includes("%")) && (await find("___")).every((p) => p.title.includes("___")));
ok("검색: 빈 검색어", (await find("   ")).length === 0);

// 필터 수정
await call("/api/sites/3", "PATCH", { include: "", exclude: "" });
st = (await call("/api/state")).data;
ok("필터를 비우면 모두 통과", st.posts.filter((p) => p.site_id === 3).every((p) => p.matched));
const before = (await outbox()).length;
await call("/api/run", "POST", null, cron);
ok("필터 수정으로 예전 글이 알림으로 나가지 않음", (await outbox()).length === before);
await call("/api/sites/2", "DELETE");
ok("삭제하면 글도 삭제", (await sql("select count(*)::int n from posts where site_id=2"))[0].n === 0);
console.log(fails ? `\n${fails}개 실패` : "\n모두 통과");
