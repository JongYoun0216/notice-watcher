// 카드형 목록(페이지 안 자료) 읽기 시험. 인터넷 없이 돈다.
//   deno run -A --config supabase/functions/api/deno.json dev/cards-test.js
import { extract } from "../supabase/functions/api/lib/extract.js";
let failed = 0;
const ok = (name, cond, extra = "") => { console.log(cond ? "PASS" : "FAIL", name, extra); if (!cond) failed++; };
const U = "https://cards.example.com/posts/contest?tags=1";
const post = (id, title, more = {}) => ({ type: "post", data: { id, title, organization: "주최 기관", dday: "D-3", tags: [{ id: 1, name: "IT/AI" }], ...more } });
const flight = (list) => {
  const row = `1:["$","div",null,{"state":{"queries":[{"state":{"data":{"data":${JSON.stringify(list)}}}},{"state":{"data":{"data":[{"id":1,"name":"과학"},{"id":2,"name":"경제"},{"id":3,"name":"예술"}]}}}]}}]\n`;
  return `<html><head><title>카드 사이트</title></head><body><a href="/posts/contest">공모전</a><script>self.__next_f.push(${JSON.stringify([1, row])})</script></body></html>`;
};
const five = [
  { type: "ad", data: { id: 900, title: "광고로 끼어든 공모전 안내" } },
  post(105, "다섯 번째 공모전 참가자 모집"), post(104, "네 번째 해커톤 참가팀 모집"), post(103, "세 번째 아이디어 경진대회"),
  post(102, "두 번째 논문 공모전 안내", { is_ad: true }), post(101, "첫 번째 데이터 분석 대회"),
];

let r = extract(flight(five), U);
ok("카드 자료로 읽음", r.method === "카드 자료" && r.items.length === 4, `${r.method} ${r.items.length}개`);
ok("광고는 뺌", !r.items.some((i) => i.key === "900" || i.key === "102"));
ok("주소가 없다고 알림", r.linkless === true && r.items.every((i) => i.url === null));
ok("기관·분류·마감일", r.items[0].org === "주최 기관" && r.items[0].tags.includes("IT/AI") && /^\d{4}-\d{2}-\d{2}$/.test(r.items[0].deadline));
ok("분류 이름 목록은 후보에서 뺌", r.candidates.length === 1, JSON.stringify(r.candidates.map((c) => c.pattern)));
const rule = { pattern: r.pattern };

r = extract(flight([post(105, "다섯 번째 공모전 참가자 모집")]), U);
ok("처음 보는 사이트는 글 1개로는 목록으로 보지 않음", r.items.length === 0);
r = extract(flight([post(105, "다섯 번째 공모전 참가자 모집")]), U, rule);
ok("등록된 사이트는 글이 1개로 줄어도 읽음", r.items.length === 1 && r.method === "카드 자료");
r = extract(flight([]), U, rule);
ok("등록된 사이트의 빈 목록은 오류가 아님", r.items.length === 0 && r.emptyOk === true);
r = extract(flight([]), U);
ok("처음 보는 사이트의 빈 목록은 못 읽은 것", !r.emptyOk);

const next = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { list: [
  { seq: 7, subject: "주소가 들어 있는 글 하나", link: "/view/7", createdAt: "2026-12-20T03:00:00Z" },
  { seq: 8, subject: "주소가 들어 있는 글 둘", link: "/view/8", createdAt: "2026-12-21T03:00:00Z" },
  { seq: 9, subject: "주소가 들어 있는 글 셋", link: "/view/9", createdAt: "2026-12-22T03:00:00Z" }] } } })}</script></body></html>`;
r = extract(next, "https://cards.example.com/board");
ok("자료에 주소가 있으면 그대로 씀", r.items.length === 3 && !r.linkless && r.items[0].url === "https://cards.example.com/view/7" && r.items[0].date === "2026-12-20", JSON.stringify(r.items[0]));

const table = `<html><body><table>${[1, 2, 3, 4].map((n) => `<tr><td><a href="/board/view?no=${n}">일반 게시판의 ${n}번째 공지사항</a></td><td>2026-12-2${n}</td></tr>`).join("")}</table>
<script type="application/json">${JSON.stringify({ menu: [{ id: 1, title: "메뉴 하나요" }, { id: 2, title: "메뉴 둘이요" }, { id: 3, title: "메뉴 셋이요" }] })}</script></body></html>`;
r = extract(table, "https://cards.example.com/board");
ok("링크가 있는 게시판은 예전처럼 링크로 읽음", r.method === "자동 인식" && r.items.length === 4 && r.items[0].url.includes("/board/view?no="), `${r.method} ${r.items.length}개`);

console.log(failed ? `\n실패 ${failed}개` : "\n모두 통과");
if (failed) Deno.exit(1);
