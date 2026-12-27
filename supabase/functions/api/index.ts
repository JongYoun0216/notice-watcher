import { createApp } from "./lib/app.js";
import { connectPostgres } from "./lib/db.js";
import { SCHEMA } from "./lib/schema.js";

const env = Deno.env.toObject();
const db = await connectPostgres(env.SUPABASE_DB_URL);
await db.exec(SCHEMA);
const apiUrl = env.PUBLIC_API_URL ?? `${env.SUPABASE_URL}/functions/v1/api`;

// 한 시간마다(매시 7분) DB의 예약 기능(pg_cron)이 /run 을 부르게 등록한다.
// GitHub Actions 의 예약 실행은 자주 건너뛰어져서(16시간에 2번) 이쪽을 주 실행으로 쓴다.
try {
  await db.exec(`
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
  `);
  const headers = { "content-type": "application/json", ...(env.CRON_SECRET ? { "x-cron-key": env.CRON_SECRET } : {}) };
  const quote = (s: string) => `'${s.replaceAll("'", "''")}'`;
  const command = `select net.http_post(url := ${quote(apiUrl + "/run")}, headers := ${quote(JSON.stringify(headers))}::jsonb, body := '{}'::jsonb, timeout_milliseconds := 120000)`;
  const [job] = await db.q("select command from cron.job where jobname = 'notice-watcher-run'");
  if (job?.command !== command) {
    await db.q("select cron.schedule('notice-watcher-run', '7 * * * *', $1::text)", [command]);
    console.log("cron-setup: registered hourly run");
  } else {
    console.log("cron-setup: already registered");
  }
} catch (e) {
  console.error("cron-setup failed", e);
}

Deno.serve(createApp({ db, env: { ...env, PUBLIC_API_URL: apiUrl } }));
