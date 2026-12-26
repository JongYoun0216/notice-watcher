import { createApp } from "./lib/app.js";
import { connectPostgres } from "./lib/db.js";
import { SCHEMA } from "./lib/schema.js";

const env = Deno.env.toObject();
const db = await connectPostgres(env.SUPABASE_DB_URL);
await db.exec(SCHEMA);
const apiUrl = env.PUBLIC_API_URL ?? `${env.SUPABASE_URL}/functions/v1/api`;
Deno.serve(createApp({ db, env: { ...env, PUBLIC_API_URL: apiUrl } }));
