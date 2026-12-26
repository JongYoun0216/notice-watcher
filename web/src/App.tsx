import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { DashboardSquare01Icon, Folder02Icon, Mail01Icon, Settings02Icon, UserGroupIcon } from "@hugeicons/core-free-icons";
import { SidebarLayout, type SidebarTab } from "@/components/ui/sidebar-layout";
import { Button, inputClass } from "@/components/ui/button";
import { ago, api, AuthError, savePassword, type AppState, type Post, type Site } from "@/lib/api";
import { Feed } from "@/panes/feed";
import { Sites } from "@/panes/sites";
import { Alerts } from "@/panes/alerts";

const tabFromHash = () => decodeURIComponent(location.hash.slice(1)) || "all";

export default function App() {
  const [data, setData] = useState<AppState | null>(null);
  const [active, setActive] = useState(tabFromHash);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [login, setLogin] = useState<{ error: string } | null>(null);
  const [failed, setFailed] = useState("");
  const toastTimer = useRef<number>(undefined);

  const notify = useCallback((message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 4000);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setData(await api<AppState>("/state"));
      setLogin(null); setFailed("");
    } catch (e) {
      if (e instanceof AuthError) setLogin({ error: "" });
      else setFailed((e as Error).message);
    }
  }, []);

  // 버튼을 누른 동안 잠그고, 실패하면 이유를 알려 준다
  const run = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) {
      if (e instanceof AuthError) setLogin({ error: "" }); else notify((e as Error).message);
    } finally { setBusy(null); }
  }, [notify]);

  useEffect(() => { refresh(); }, [refresh]);
  // 화면을 열어 둔 동안 1분마다, 그리고 다른 창에서 돌아올 때 새로 불러온다
  useEffect(() => {
    const reload = () => { if (document.visibilityState === "visible") refresh(); };
    const timer = window.setInterval(reload, 60000);
    document.addEventListener("visibilitychange", reload);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", reload); };
  }, [refresh]);
  useEffect(() => {
    const onHash = () => setActive(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const select = (id: string) => { setActive(id); history.replaceState(null, "", `#${id}`); };

  const tabs = useMemo<SidebarTab[]>(() => {
    if (!data) return [];
    const unread = data.posts.filter((p) => p.matched && !p.read);
    const count = (n: number) => (n ? String(n) : undefined);
    return [
      { id: "all", label: "전체 새 글", icon: DashboardSquare01Icon, badge: count(unread.length), header: "전체 새 글", description: data.sites.length ? "등록한 모든 사이트에서 모은 글입니다." : "게시판 주소를 추가하면 새 글이 올라올 때 알려 드립니다." },
      ...data.sites.map((s) => ({
        id: `site-${s.id}`, label: s.name, group: "사이트", alert: Boolean(s.last_error),
        icon: new URL(s.url).hostname.endsWith("linkareer.com") ? UserGroupIcon : Folder02Icon,
        badge: count(unread.filter((p) => p.site_id === s.id).length),
        header: s.name, description: `마지막 확인 ${ago(s.last_checked_at)} · ${s.method ?? ""} · 글 ${s.last_count ?? 0}개 읽음`,
      })),
      { id: "sites", label: "사이트 관리", icon: Settings02Icon, group: "설정", header: "사이트 관리", description: "게시판 주소를 추가하고 키워드 필터를 정합니다." },
      { id: "settings", label: "알림", icon: Mail01Icon, group: "설정", header: "알림", description: "텔레그램 즉시 알림과 카카오톡 하루 요약." },
    ];
  }, [data]);

  if (login) return <Login error={login.error} onSubmit={async (pw) => { savePassword(pw); await refresh(); }} />;
  if (!data) return <p className="grid min-h-dvh place-items-center text-sm text-muted-foreground">{failed || "불러오는 중"}</p>;

  const activeId = tabs.some((t) => t.id === active) ? active : data.sites.length ? "all" : "sites";
  const site = data.sites.find((s) => `site-${s.id}` === activeId);
  const lastCheck = data.sites.map((s) => s.last_checked_at).filter(Boolean).sort().at(-1) ?? null;

  const openPost = (post: Post) => {
    if (post.read) return;
    setData({ ...data, posts: data.posts.map((p) => (p.id === post.id ? { ...p, read: true } : p)) });
    api("/posts/read", "POST", { ids: [post.id] }).catch(() => {});
  };
  const readAll = (ids?: number[]) => run("read", async () => { await api("/posts/read", "POST", ids ? { ids } : {}); await refresh(); });
  const check = (target?: Site) =>
    target
      ? run(`check-${target.id}`, async () => {
          const r = await api(`/sites/${target.id}/check`, "POST");
          await refresh();
          notify(r.check.ok ? (r.check.added ? `새 글 ${r.check.added}개를 찾았습니다.` : "새 글이 없습니다.") : r.check.error);
        })
      : run("run", async () => {
          const r = await api<{ results: { ok: boolean; added?: number }[] }>("/run", "POST");
          await refresh();
          const added = r.results.reduce((n, x) => n + (x.added ?? 0), 0), bad = r.results.filter((x) => !x.ok).length;
          notify(`새 글 ${added}개${bad ? `, 오류 ${bad}곳` : ""}`);
        });

  return (
    <>
      <SidebarLayout brand="공지 알리미" status={lastCheck ? `확인 ${ago(lastCheck)}` : undefined} tabs={tabs} activeId={activeId} onSelect={select}>
        {activeId === "sites" ? (
          <Sites data={data} busy={busy} run={run} refresh={refresh} notify={notify} onCheck={check} />
        ) : activeId === "settings" ? (
          <Alerts data={data} busy={busy} run={run} refresh={refresh} notify={notify} onCheckAll={() => check()} onLogout={() => setLogin({ error: "" })} />
        ) : (
          <Feed key={activeId} data={data} site={site} busy={busy} onOpen={openPost} onReadAll={readAll} onCheck={check} />
        )}
      </SidebarLayout>
      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl bg-foreground px-4 py-2.5 text-sm text-background shadow-xl">
          {toast}
        </div>
      )}
    </>
  );
}

// 서버에 APP_PASSWORD를 넣어 잠근 경우에만 보인다
function Login({ error, onSubmit }: { error: string; onSubmit: (password: string) => Promise<void> }) {
  const [value, setValue] = useState("");
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(value); setValue(""); };
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-3 rounded-3xl border bg-card p-7 shadow-2xl shadow-primary/5">
        <h1 className="text-xs uppercase tracking-wide text-muted-foreground">공지 알리미</h1>
        <label htmlFor="pw" className="text-xl font-medium">비밀번호를 입력하세요.</label>
        <input id="pw" type="password" autoComplete="current-password" required autoFocus value={value} onChange={(e) => setValue(e.target.value)} className={inputClass} />
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <Button type="submit" variant="primary">들어가기</Button>
      </form>
    </main>
  );
}
