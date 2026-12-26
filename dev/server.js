// 로컬 서버. 실제 서버 함수와 같은 코드를 쓰되 저장소는 이 PC의 파일 DB(PGlite)를 쓴다.
// 실행: (먼저 web 폴더에서 npm run build) deno run -A --config supabase/functions/api/deno.json dev/server.js
import { PGlite } from "npm:@electric-sql/pglite@0.6.4";
import { serveDir } from "jsr:@std/http@1/file-server";
import { fromFileUrl } from "jsr:@std/path@1";
import { createApp } from "../supabase/functions/api/lib/app.js";
import { SCHEMA } from "../supabase/functions/api/lib/schema.js";

const root = new URL("..", import.meta.url);
const port = Number(Deno.env.get("PORT") ?? 8787);
// DEV_MEMORY=1 이면 시험 모드: 저장소를 메모리에만 두고 .env 를 읽지 않아 실제 전송이 일어나지 않는다 (flow-test 용)
const testMode = Deno.env.get("DEV_MEMORY") === "1";

// 저장소는 dev/.data 폴더에 남겨서 서버를 껐다 켜도 사이트와 카카오톡 연결이 유지된다
const pg = testMode ? new PGlite() : new PGlite(fromFileUrl(new URL("dev/.data", root)));
await pg.exec(SCHEMA);
const db = { q: async (text, params = []) => (await pg.query(text, params)).rows };

const outbox = [];
let clock = () => new Date();
let app, envStamp = null;

// .env 에 토큰이 있으면 그 서비스는 실제로 보내고, 없으면 보내지 않고 /dev/outbox 에 쌓는다.
// .env 를 고치면 서버를 다시 켜지 않아도 다음 요청부터 반영된다.
async function getApp() {
  const envFile = new URL(".env", root);
  const stamp = testMode ? "test" : await Deno.stat(envFile).then((s) => String(s.mtime?.getTime()), () => "none");
  if (app && stamp === envStamp) return app;
  envStamp = stamp;
  const file = {};
  if (!testMode) {
    for (const line of (await Deno.readTextFile(envFile).catch(() => "")).split(/\r?\n/)) {
      const m = /^[ \t]*([A-Z_]+)[ \t]*=[ \t]*(.*?)[ \t]*$/.exec(line);
      if (m && m[2]) file[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  const real = { telegram: Boolean(file.TELEGRAM_BOT_TOKEN), kakao: Boolean(file.KAKAO_REST_KEY) };
  const fakeFetch = (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const reply = (data) => Promise.resolve(new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } }));
    if (!real.telegram && url.hostname === "api.telegram.org") { outbox.push({ to: "telegram", text: JSON.parse(init.body).text }); return reply({ ok: true }); }
    if (!real.kakao && url.hostname === "kapi.kakao.com") { outbox.push({ to: "kakao", ...JSON.parse(init.body.get("template_object")) }); return reply({ result_code: 0 }); }
    if (!real.kakao && url.hostname === "kauth.kakao.com") return reply({ access_token: "dev-access", expires_in: 21599, refresh_token: "dev-refresh", refresh_token_expires_in: 5183999 });
    return fetch(input, init);
  };
  const env = {
    APP_PASSWORD: Deno.env.get("APP_PASSWORD"), CRON_SECRET: "dev-cron",
    // 시험 모드에서만 가짜 값을 넣는다. 평소에는 .env 에 없으면 화면에 "아직 설정되지 않음"으로 보인다.
    TELEGRAM_BOT_TOKEN: file.TELEGRAM_BOT_TOKEN ?? (testMode ? "dev" : undefined), TELEGRAM_CHAT_ID: file.TELEGRAM_CHAT_ID ?? (testMode ? "dev" : undefined),
    KAKAO_REST_KEY: file.KAKAO_REST_KEY ?? (testMode ? "dev" : undefined), KAKAO_CLIENT_SECRET: file.KAKAO_CLIENT_SECRET,
    WEB_URL: file.WEB_URL ?? `http://localhost:${port}/`, PUBLIC_API_URL: `http://localhost:${port}/api`,
    ALLOWED_ORIGINS: `http://localhost:${port},http://127.0.0.1:${port},http://localhost:5173`,
  };
  const off = testMode ? "시험용" : "설정 전";
  console.log(`텔레그램: ${real.telegram ? (file.TELEGRAM_CHAT_ID ? "실제 전송" : "토큰만 있음 (채팅 연결 필요)") : off}, 카카오톡: ${real.kakao ? "실제 전송" : off}`);
  app = createApp({ db, env, fetchImpl: fakeFetch, now: () => clock() });
  return app;
}
await getApp();

// 127.0.0.1 로만 열어서 같은 와이파이의 다른 기기에서는 접속할 수 없게 한다
Deno.serve({ port, hostname: "127.0.0.1" }, async (req) => {
  const url = new URL(req.url);
  // 저장소를 직접 건드리는 시험용 통로는 시험 모드에서만 연다
  if (testMode && url.pathname === "/dev/outbox") return Response.json(outbox);
  if (testMode && url.pathname === "/dev/sql" && req.method === "POST") return Response.json(await db.q(await req.text()));
  if (testMode && url.pathname === "/dev/clock" && req.method === "POST") { const t = await req.text(); clock = () => new Date(t); return Response.json({ now: t }); }
  if (url.pathname.startsWith("/api")) return (await getApp())(req);
  return serveDir(req, { fsRoot: fromFileUrl(new URL("web/dist", root)), quiet: true });
});
