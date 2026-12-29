import type { IconSvgElement } from "@hugeicons/react";

declare global {
  interface Window { API_URL: string }
}

export interface Site {
  id: number; url: string; name: string; include: string[]; exclude: string[]; method: string | null;
  last_checked_at: string | null; last_ok_at: string | null; last_error: string | null; fail_count: number; last_count: number | null;
}
export interface Post {
  id: number; site_id: number; title: string; url: string; date: string | null; tags: string[]; org: string | null;
  deadline: string | null; found_at: string; is_new: boolean; matched: boolean; read: boolean;
}
export interface AppState {
  sites: Site[]; posts: Post[]; interests: Record<string, string>; locked: boolean; telegram: boolean;
  kakao: { available: boolean; connected: boolean; expires: number | null };
}
export interface PreviewItem { key: string; title: string; date: string | null; deadline: string | null; tags: string[] }
export interface Preview {
  url: string; method: string; count: number; items: PreviewItem[]; pattern: string | null;
  candidates: { pattern: string; count: number; sample: string[] }[]; pageTitle: string; robotsAllowed: boolean;
  linkareer: boolean; interests: number[];
  filter: { label: string; options: { id: number; name: string }[]; selected: number[] } | null; nameHint: string | null;
}
export type Icon = IconSvgElement;

const KEY = "notice-watcher-key";
export class AuthError extends Error {}
export const savePassword = (value: string) => localStorage.setItem(KEY, value);
export const clearPassword = () => localStorage.removeItem(KEY);

export async function api<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const key = localStorage.getItem(KEY);
  const res = await fetch(window.API_URL + path, {
    method,
    headers: { ...(key ? { "x-app-key": key } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new Error("서버에 연결하지 못했습니다."); });
  const out = await res.json().catch(() => ({}));
  if (res.status === 401) throw new AuthError(out.error ?? "비밀번호가 필요합니다.");
  if (!res.ok) throw new Error(out.error ?? "요청을 처리하지 못했습니다.");
  return out as T;
}

export function ago(iso: string | null) {
  if (!iso) return "아직 없음";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`;
}
export const shortDate = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
