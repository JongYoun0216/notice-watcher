// 텔레그램 연결 도우미. .env 의 봇 토큰으로, 봇에게 마지막으로 말을 건 채팅을 찾아 .env 에 적고 시험 메시지를 보낸다.
// 먼저 텔레그램에서 내 봇에게 아무 말이나 보낸 뒤 실행: node dev/telegram-setup.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const envPath = fileURLToPath(new URL("../.env", import.meta.url));
let text;
try { text = readFileSync(envPath, "utf8"); } catch { console.log(".env 파일이 없습니다. .env.example 을 .env 로 복사해 주세요."); process.exit(1); }
const token = /^[ \t]*TELEGRAM_BOT_TOKEN[ \t]*=[ \t]*["']?([^"'\s]+)/m.exec(text)?.[1];
if (!token) { console.log(".env 의 TELEGRAM_BOT_TOKEN= 뒤에 봇 토큰을 붙여 넣고 저장한 뒤 다시 실행해 주세요."); process.exit(1); }

const call = async (method, body) => {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return res.json();
};

const me = await call("getMe");
if (!me.ok) { console.log("토큰이 맞지 않습니다. BotFather 가 준 토큰을 빠짐없이 붙여 넣었는지 확인해 주세요."); process.exit(1); }
console.log(`봇 확인: @${me.result.username}`);

const updates = await call("getUpdates", { allowed_updates: ["message"] });
const chat = updates.result?.map((u) => u.message?.chat).filter((c) => c?.type === "private").at(-1);
if (!chat) {
  console.log(`아직 봇이 받은 메시지가 없습니다. 텔레그램에서 @${me.result.username} 을 열어 "시작"을 누르거나 아무 말이나 보낸 뒤 다시 실행해 주세요.`);
  process.exit(1);
}

const line = `TELEGRAM_CHAT_ID=${chat.id}`;
text = /^[ \t]*TELEGRAM_CHAT_ID[ \t]*=.*$/m.test(text) ? text.replace(/^[ \t]*TELEGRAM_CHAT_ID[ \t]*=.*$/m, line) : `${text.trimEnd()}\n${line}\n`;
writeFileSync(envPath, text);

const sent = await call("sendMessage", { chat_id: chat.id, text: "공지 알리미와 연결되었습니다. 새 글이 올라오면 여기로 알려 드립니다." });
console.log(sent.ok ? `연결했습니다 (${chat.first_name ?? "내 채팅"}). 텔레그램에 시험 메시지가 왔는지 확인해 주세요.` : "채팅은 찾았지만 메시지를 보내지 못했습니다.");
