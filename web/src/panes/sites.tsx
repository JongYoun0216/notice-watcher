import { useState, type FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Search01Icon, UserGroupIcon, Folder02Icon } from "@hugeicons/core-free-icons";
import { Button, inputClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ago, api, type AppState, type Preview, type Site } from "@/lib/api";

interface SitesProps {
  data: AppState;
  busy: string | null;
  run: (key: string, fn: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  onCheck: (site: Site) => void;
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="flex flex-col gap-1 text-xs font-semibold text-foreground">{label}{children}</label>
);
const Chip = ({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    aria-pressed={pressed}
    onClick={onClick}
    className={cn(
      "rounded-full border px-3 py-1.5 text-left text-xs transition-colors",
      pressed ? "border-primary/20 bg-primary/10 font-medium text-primary" : "border-border/60 text-muted-foreground hover:text-foreground",
    )}
  >
    {children}
  </button>
);

function AddSite({ refresh, notify }: Pick<SitesProps, "refresh" | "notify">) {
  const [url, setUrl] = useState("");
  const [draft, setDraft] = useState<Preview | null>(null);
  const [rule, setRule] = useState<{ pattern: string } | null>(null);
  const [form, setForm] = useState({ name: "", include: "", exclude: "" });
  const [error, setError] = useState("");
  const [working, setWorking] = useState<"" | "preview" | "save">("");

  const reset = () => { setUrl(""); setDraft(null); setRule(null); setForm({ name: "", include: "", exclude: "" }); setError(""); };

  async function preview(extra: { interests?: number[]; rule?: { pattern: string } } = {}, fresh = false) {
    setError(""); setWorking("preview");
    try {
      const p = await api<Preview>("/preview", "POST", { url: fresh ? url : draft?.url ?? url, ...extra });
      if (fresh || !draft) {
        const guess = p.nameHint ?? (p.linkareer ? `링커리어 ${p.items[0]?.tags[0] ?? ""}` : p.pageTitle.split(/[|–—-]/)[0]);
        setForm((f) => ({ ...f, name: guess.trim().slice(0, 40) }));
      }
      setDraft(p); setUrl(p.url); setRule(extra.rule ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally { setWorking(""); }
  }

  async function save() {
    if (!draft) return;
    setWorking("save");
    try {
      await api("/sites", "POST", { url: draft.url, interests: draft.filter ? draft.filter.selected : undefined, rule, ...form });
      reset();
      await refresh();
      notify("저장했습니다. 지금 있는 글은 읽은 것으로 두고, 다음에 올라오는 글부터 알려 드립니다.");
    } catch (e) {
      setError((e as Error).message);
    } finally { setWorking(""); }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); preview({}, true); };
  const candidates = draft?.candidates.filter((c) => c.count >= 2) ?? [];

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-border/40 bg-background/50 p-4">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium text-foreground">사이트 추가</span>
        <span className="text-xs text-muted-foreground">게시판 목록이 보이는 주소를 붙여 넣으세요.</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          type="url" inputMode="url" required aria-label="게시판 주소" placeholder="https://"
          value={url} onChange={(e) => { setUrl(e.target.value); setDraft(null); }}
          className={cn(inputClass, "flex-1 basis-60")}
        />
        <Button type="submit" variant="primary" disabled={working !== ""}>
          <HugeiconsIcon icon={Search01Icon} size={14} />
          {working === "preview" ? "읽는 중" : "미리 보기"}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

      {draft && (
        <>
          {draft.filter && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold">{draft.filter.label}</span>
              <div className="flex flex-wrap gap-1.5">
                <Chip pressed={draft.filter.selected.length === 0} onClick={() => preview({ interests: [] })}>전체</Chip>
                {draft.filter.options.map(({ id, name }) => {
                  const on = draft.filter!.selected.includes(id);
                  return (
                    <Chip key={id} pressed={on} onClick={() => preview({ interests: on ? draft.filter!.selected.filter((x) => x !== id) : [...draft.filter!.selected, id] })}>
                      {name}
                    </Chip>
                  );
                })}
              </div>
            </div>
          )}
          <p className="text-sm font-medium">
            {draft.count ? `글 ${draft.count}개를 읽었습니다 (${draft.method}). 최근 글:` : "이 주소에서 글 목록을 찾지 못했습니다. 게시판 목록이 보이는 주소인지 확인해 주세요."}
          </p>
          {!draft.robotsAllowed && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              이 사이트의 robots.txt는 자동 수집을 허용하지 않는 주소로 표시합니다. 등록은 할 수 있지만 사이트 방침을 확인해 주세요.
            </p>
          )}
          <ol className="list-decimal space-y-0.5 pl-5 text-sm text-foreground/80">
            {draft.items.map((i) => (
              <li key={i.key}>
                {i.title}
                <small className="ml-1.5 text-xs text-muted-foreground">{[i.date, i.deadline && `마감 ${i.deadline}`].filter(Boolean).join(" · ")}</small>
              </li>
            ))}
          </ol>
          {candidates.length >= 2 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold">찾으려던 글이 아니라면 다른 묶음을 고르세요</span>
              <div className="flex flex-wrap gap-1.5">
                {candidates.map((c) => (
                  <Chip key={c.pattern} pressed={c.pattern === draft.pattern} onClick={() => preview({ rule: { pattern: c.pattern } })}>
                    {c.sample[0]?.slice(0, 34)} 외 {c.count - 1}개
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="이름"><input className={inputClass} maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="포함 키워드"><input className={inputClass} placeholder="예: AI, 해커톤" value={form.include} onChange={(e) => setForm({ ...form, include: e.target.value })} /></Field>
            <Field label="제외 키워드"><input className={inputClass} placeholder="예: 마케팅" value={form.exclude} onChange={(e) => setForm({ ...form, exclude: e.target.value })} /></Field>
          </div>
          <p className="text-xs text-muted-foreground">포함 키워드는 하나라도 들어 있으면 알립니다. 비워 두면 모든 글을 알립니다.</p>
          <div className="flex justify-end gap-2">
            <Button onClick={reset}>취소</Button>
            <Button variant="primary" disabled={!draft.count || working !== ""} onClick={save}>
              <HugeiconsIcon icon={Add01Icon} size={12} strokeWidth={3} />
              {working === "save" ? "저장 중" : "저장"}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

function SiteRow({ site, busy, run, refresh, onCheck }: { site: Site } & Pick<SitesProps, "busy" | "run" | "refresh" | "onCheck">) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: site.name, include: site.include.join(", "), exclude: site.exclude.join(", ") });
  const filters = [site.include.length && `포함: ${site.include.join(", ")}`, site.exclude.length && `제외: ${site.exclude.join(", ")}`].filter(Boolean).join(" / ");
  const address = new URL(site.url);

  const remove = () => {
    if (!confirm(`'${site.name}'을(를) 삭제할까요? 모아 둔 글 목록도 함께 지워집니다.`)) return;
    run(`delete-${site.id}`, async () => { await api(`/sites/${site.id}`, "DELETE"); await refresh(); });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    run(`edit-${site.id}`, async () => { await api(`/sites/${site.id}`, "PATCH", form); setEditing(false); await refresh(); });
  };

  return (
    <div className="rounded-lg p-2.5 transition-colors hover:bg-muted/30">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/40 bg-muted">
          <HugeiconsIcon icon={address.hostname.endsWith("linkareer.com") ? UserGroupIcon : Folder02Icon} size={14} className="text-muted-foreground" />
          <div
            className={cn("absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background", site.last_error ? "bg-amber-400" : "bg-emerald-400")}
            title={site.last_error ? "수집 오류" : "정상"}
          />
        </div>
        <div className="flex min-w-0 flex-1 basis-48 flex-col">
          <span className="truncate text-sm font-medium text-foreground">{site.name}</span>
          <a href={site.url} target="_blank" rel="noopener noreferrer" className="truncate text-xs text-muted-foreground hover:underline">
            {address.host + decodeURI(address.pathname)}
          </a>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" disabled={busy === `check-${site.id}`} onClick={() => onCheck(site)}>{busy === `check-${site.id}` ? "확인 중" : "지금 확인"}</Button>
          <Button size="sm" onClick={() => setEditing(!editing)}>수정</Button>
          <Button size="sm" variant="danger" disabled={busy === `delete-${site.id}`} onClick={remove}>삭제</Button>
        </div>
      </div>
      <p className="mt-1.5 pl-11 text-xs text-muted-foreground">
        마지막 확인 {ago(site.last_checked_at)} · 글 {site.last_count ?? 0}개 읽음 · {site.method}{filters && ` · ${filters}`}
      </p>
      {site.last_error && (
        <p className="mt-1 pl-11 text-xs text-amber-700">{site.last_error} (연속 {site.fail_count}번, 마지막 성공 {ago(site.last_ok_at)})</p>
      )}
      {editing && (
        <form onSubmit={save} className="mt-3 flex flex-col gap-3 pl-11">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="이름"><input className={inputClass} maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="포함 키워드"><input className={inputClass} value={form.include} onChange={(e) => setForm({ ...form, include: e.target.value })} /></Field>
            <Field label="제외 키워드"><input className={inputClass} value={form.exclude} onChange={(e) => setForm({ ...form, exclude: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end"><Button type="submit" size="sm" variant="primary" disabled={busy === `edit-${site.id}`}>저장</Button></div>
        </form>
      )}
    </div>
  );
}

export function Sites(props: SitesProps) {
  const { data } = props;
  return (
    <div className="flex flex-col gap-3">
      <AddSite refresh={props.refresh} notify={props.notify} />
      <div className="flex flex-col overflow-hidden rounded-xl border border-border/40 bg-background/50">
        <div className="flex items-center justify-between border-b border-border/40 bg-muted/30 px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">등록한 사이트</span>
          <span className="text-[11px] tabular-nums text-muted-foreground">{data.sites.length}곳</span>
        </div>
        <div className="flex flex-col gap-0.5 p-1">
          {data.sites.length
            ? data.sites.map((s) => <SiteRow key={s.id} site={s} busy={props.busy} run={props.run} refresh={props.refresh} onCheck={props.onCheck} />)
            : <p className="py-10 text-center text-sm text-muted-foreground">아직 등록한 사이트가 없습니다.</p>}
        </div>
      </div>
    </div>
  );
}
