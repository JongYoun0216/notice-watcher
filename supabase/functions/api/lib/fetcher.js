// 외부 페이지를 안전하게 읽어 온다. 내부망 주소는 막고, 크기와 시간을 제한한다.
const UA = "Mozilla/5.0 (compatible; NoticeWatcher/1.0; personal notice reader)";
const MAX_BYTES = 4 * 1024 * 1024;

export class UserError extends Error {}

export function checkUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new UserError("주소 형식이 올바르지 않습니다."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new UserError("http 또는 https 주소만 쓸 수 있습니다.");
  if (url.username || url.password) throw new UserError("아이디나 비밀번호가 들어간 주소는 쓸 수 없습니다.");
  const h = url.hostname.toLowerCase();
  // IP 주소로 직접 접속하는 경우는 모두 막는다 (내부망 접근 방지)
  if (!h.includes(".") || h.startsWith("[") || /^[\d.]+$/.test(h) || /(^|\.)(localhost|local|internal|lan|home|arpa)$/.test(h)) {
    throw new UserError("이 주소는 등록할 수 없습니다.");
  }
  return url;
}

function decode(bytes, contentType) {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 4096));
  const charset = (/charset=["']?([\w-]+)/i.exec(contentType) ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head) ??
    /<\?xml[^>]+encoding=["']([\w-]+)/i.exec(head))?.[1] ?? "utf-8";
  try { return new TextDecoder(charset).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

async function readLimited(res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new UserError("페이지가 너무 커서 읽을 수 없습니다.");
    chunks.push(chunk);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

export async function fetchPage(raw, { timeout = 20000 } = {}) {
  let url = checkUrl(raw);
  const signal = AbortSignal.timeout(timeout);
  try {
    for (let hop = 0; hop < 6; hop++) {
      const res = await fetch(url, {
        redirect: "manual", signal,
        headers: { "user-agent": UA, "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5", "accept-language": "ko-KR,ko;q=0.9" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        await res.body?.cancel();
        url = checkUrl(new URL(res.headers.get("location"), url).href);
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new UserError(`사이트가 ${res.status} 오류로 응답했습니다.`);
      }
      return { url: url.href, text: decode(await readLimited(res), res.headers.get("content-type") ?? "") };
    }
  } catch (e) {
    if (e instanceof UserError) throw e;
    if (e?.name === "TimeoutError") throw new UserError("사이트가 제때 응답하지 않았습니다.");
    throw new UserError("사이트에 접속하지 못했습니다.");
  }
  throw new UserError("주소 이동이 너무 많이 반복됩니다.");
}

// robots.txt에서 모든 로봇(*)에 적용되는 규칙만 본다. 가장 긴 규칙이 이긴다.
export function robotsAllows(txt, path) {
  let applies = false, inAgents = false;
  const rules = [];
  for (const line of txt.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === "user-agent") {
      applies = value === "*" || (inAgents && applies);
      inAgents = true;
      continue;
    }
    inAgents = false;
    if (applies && value && (key === "allow" || key === "disallow")) rules.push({ allow: key === "allow", value });
  }
  let best = { allow: true, value: "" };
  for (const r of rules) {
    const end = r.value.endsWith("$");
    const body = (end ? r.value.slice(0, -1) : r.value).split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    if (new RegExp("^" + body + (end ? "$" : "")).test(path) &&
      (r.value.length > best.value.length || (r.value.length === best.value.length && r.allow))) best = r;
  }
  return best.allow;
}

export async function robotsStatus(raw) {
  const url = checkUrl(raw);
  try {
    const { text } = await fetchPage(new URL("/robots.txt", url).href, { timeout: 8000 });
    if (/<html/i.test(text)) return true;
    return robotsAllows(text, url.pathname + url.search);
  } catch { return true; }
}
