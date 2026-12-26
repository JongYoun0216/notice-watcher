// 텔레그램(즉시 알림)과 카카오톡 나에게 보내기(하루 요약)
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const mmdd = (d) => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : "";

export function telegramReady(env) { return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID); }

export async function sendTelegram(env, fetchImpl, html) {
  const res = await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true } }),
  });
  if (!res.ok) throw new Error(`텔레그램 전송 실패 (${res.status})`);
  await res.body?.cancel();
}

// 새 글을 사이트별로 묶어 메시지로 만든다. 텔레그램 한 통의 길이 제한(4096자)에 맞춰 나눈다.
export function telegramMessages(posts, perSite = 10) {
  const bySite = new Map();
  for (const p of posts) (bySite.get(p.site_name) ?? bySite.set(p.site_name, []).get(p.site_name)).push(p);
  const blocks = [...bySite].map(([name, list]) => {
    const lines = list.slice(0, perSite).map((p) => {
      const extra = [p.org, p.deadline ? `~${mmdd(p.deadline)}` : ""].filter(Boolean).join(" · ");
      return `• <a href="${esc(p.url)}">${esc(p.title)}</a>${extra ? ` <i>${esc(extra)}</i>` : ""}`;
    });
    if (list.length > perSite) lines.push(`외 ${list.length - perSite}개`);
    return `<b>${esc(name)}</b> 새 글 ${list.length}개\n${lines.join("\n")}`;
  });
  const out = [];
  for (const b of blocks) {
    if (out.length && (out.at(-1) + "\n\n" + b).length <= 3800) out[out.length - 1] += "\n\n" + b;
    else out.push(b.slice(0, 3800));
  }
  return out;
}

// 카카오톡 기본 텍스트 메시지는 200자까지라 제목을 줄여 담고 나머지는 개수로 알린다.
export function kakaoDigestText(posts) {
  const head = `오늘 새 글 ${posts.length}개`;
  const lines = [];
  for (const [i, p] of posts.entries()) {
    const rest = posts.length - i - 1;
    const tail = rest ? `\n외 ${rest}개` : "";
    const name = p.site_name.replace(/\s+/g, "").slice(0, 6);
    // 한 글이 자리를 다 차지하지 않게 제목은 26자까지만 쓴다
    const room = Math.min(26, 200 - [head, ...lines].join("\n").length - 1 - tail.length - name.length - 3);
    if (room < 8) { lines.push(`외 ${rest + 1}개`); break; }
    lines.push(`[${name}] ${p.title.length > room ? p.title.slice(0, room - 1) + "…" : p.title}`);
  }
  return [head, ...lines].join("\n").slice(0, 200);
}

export function kakaoAuthUrl(env, state) {
  const q = new URLSearchParams({ client_id: env.KAKAO_REST_KEY, redirect_uri: `${env.PUBLIC_API_URL}/kakao/callback`, response_type: "code", scope: "talk_message", state });
  return `https://kauth.kakao.com/oauth/authorize?${q}`;
}

async function kakaoToken(env, fetchImpl, params) {
  const body = new URLSearchParams({ client_id: env.KAKAO_REST_KEY, ...params });
  if (env.KAKAO_CLIENT_SECRET) body.set("client_secret", env.KAKAO_CLIENT_SECRET);
  const res = await fetchImpl("https://kauth.kakao.com/oauth/token", { method: "POST", body, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`카카오 로그인 정보를 받지 못했습니다 (${data.error ?? res.status})`);
  return data;
}

function mergeTokens(old, data) {
  const now = Date.now();
  return {
    access: data.access_token, access_exp: now + (data.expires_in ?? 0) * 1000,
    // 리프레시 토큰은 유효 기간이 얼마 남지 않았을 때만 새로 내려온다
    refresh: data.refresh_token ?? old?.refresh,
    refresh_exp: data.refresh_token ? now + (data.refresh_token_expires_in ?? 0) * 1000 : old?.refresh_exp,
  };
}

export async function kakaoExchange(env, fetchImpl, code) {
  return mergeTokens(null, await kakaoToken(env, fetchImpl, { grant_type: "authorization_code", redirect_uri: `${env.PUBLIC_API_URL}/kakao/callback`, code }));
}

// 저장된 토큰으로 메시지를 보낸다. 액세스 토큰이 만료됐으면 갱신하고, 바뀐 토큰을 돌려준다.
export async function sendKakao(env, fetchImpl, tokens, text, linkUrl) {
  if (!tokens?.refresh) throw new Error("카카오톡이 연결되어 있지 않습니다.");
  let next = tokens;
  if (!(tokens.access_exp > Date.now() + 60000)) {
    next = mergeTokens(tokens, await kakaoToken(env, fetchImpl, { grant_type: "refresh_token", refresh_token: tokens.refresh }));
  }
  const template = { object_type: "text", text, link: { web_url: linkUrl, mobile_web_url: linkUrl }, button_title: "모아 보기" };
  const res = await fetchImpl("https://kapi.kakao.com/v2/api/talk/memo/default/send", {
    method: "POST", headers: { authorization: `Bearer ${next.access}` }, signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ template_object: JSON.stringify(template) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.result_code !== 0) {
    const e = new Error(`카카오톡 전송 실패 (${data.msg ?? res.status})`);
    e.tokens = next;
    throw e;
  }
  return next;
}
