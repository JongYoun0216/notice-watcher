import { useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { BarChartIcon, CircleArrowUpRight02Icon, DatabaseIcon, InformationCircleIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { motion } from "motion/react";
import { Button, inputClass } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { ago, api, type AppState, type Post, type Site } from "@/lib/api";
import { cn } from "@/lib/utils";
import { PostList } from "./post-list";

interface FeedProps {
  data: AppState;
  /** 사이트 하나만 볼 때 넘긴다. 없으면 전체 */
  site?: Site;
  busy: string | null;
  onOpen: (post: Post) => void;
  onReadAll: (ids?: number[]) => void;
  onCheck: (site?: Site) => void;
}

const PAGE_SIZE = 10;

const Toggle = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: string }) => (
  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-primary" />
    {children}
  </label>
);

export function Feed({ data, site, busy, onOpen, onReadAll, onCheck }: FeedProps) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [showFiltered, setShowFiltered] = useState(false);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  // 검색 결과. null 이면 검색하지 않는 상태
  const [found, setFound] = useState<Post[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [opened, setOpened] = useState<Set<number>>(new Set());
  const latest = useRef(0);

  // 입력이 잠깐 멈추면 서버에 모아 둔 모든 글에서 찾는다. 늦게 도착한 예전 응답은 버린다.
  useEffect(() => {
    const q = query.trim();
    const mine = ++latest.current;
    setSearchError("");
    if (!q) { setFound(null); setSearching(false); return; }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const r = await api<{ posts: Post[] }>("/search", "POST", { q, siteId: site?.id });
        if (mine === latest.current) setFound(r.posts);
      } catch (e) {
        if (mine === latest.current) { setFound([]); setSearchError((e as Error).message); }
      } finally {
        if (mine === latest.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, site?.id]);

  const scope = data.posts.filter((p) => !site || p.site_id === site.id);
  // 검색 결과에는 방금 읽은 표시를 덧입히고, 필터로 걸러진 글도 함께 보여 준다
  const readIds = new Set(data.posts.filter((p) => p.read).map((p) => p.id));
  const results = found?.map((p) => (p.read || readIds.has(p.id) || opened.has(p.id) ? { ...p, read: true } : p));
  const shown = results
    ? results.filter((p) => !unreadOnly || !p.read)
    : scope.filter((p) => (showFiltered || p.matched) && (!unreadOnly || !p.read));
  const open = (p: Post) => { setOpened((old) => new Set(old).add(p.id)); onOpen(p); };
  // 글이 줄어 지금 쪽이 없어지면 마지막 쪽을 보여 준다
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const pagePosts = shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const goTo = (n: number) => { setPage(n); window.scrollTo({ top: 0 }); };
  const matched = scope.filter((p) => p.matched);
  const unread = matched.filter((p) => !p.read);
  const readRatio = matched.length ? ((matched.length - unread.length) / matched.length) * 100 : 0;
  const failing = data.sites.filter((s) => s.last_error).length;
  const names = site ? undefined : new Map(data.sites.map((s) => [s.id, s.name]));
  const checkKey = site ? `check-${site.id}` : "run";

  return (
    <div className="flex flex-col gap-3">
      {!site && (
        <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr_1fr]">
          <div className="relative overflow-hidden rounded-xl border border-border/40 bg-linear-to-br from-background to-muted/20 p-4">
            <div className="relative z-10 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">안 읽은 새 글</span>
                <HugeiconsIcon icon={CircleArrowUpRight02Icon} size={14} className="text-primary" />
              </div>
              <span className="text-3xl font-medium tracking-tight text-foreground tabular-nums">{unread.length}</span>
              <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                <motion.div initial={{ width: 0 }} animate={{ width: `${readRatio}%` }} className="h-full rounded-full bg-primary" />
              </div>
              <span className="text-xs text-muted-foreground">
                모은 글 {matched.length}개 중 {matched.length - unread.length}개 읽음
              </span>
            </div>
            <div className="absolute -bottom-2 -right-2 rotate-12 scale-150 opacity-5">
              <HugeiconsIcon icon={BarChartIcon} size={64} />
            </div>
          </div>
          <div className="col-span-full grid grid-cols-2 gap-3 lg:col-span-2">
            <div className="flex items-center justify-between rounded-xl border border-border/40 bg-background/50 p-3.5">
              <div className="flex flex-col">
                <span className="text-2xl font-medium text-foreground tabular-nums">{data.sites.length}</span>
                <span className="text-[11px] font-medium text-muted-foreground">등록한 사이트</span>
              </div>
              <HugeiconsIcon icon={DatabaseIcon} size={16} className="opacity-20" />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/40 bg-background/50 p-3.5">
              <div className="flex flex-col">
                <span className="text-2xl font-medium text-foreground tabular-nums">{failing}</span>
                <span className="text-[11px] font-medium text-muted-foreground">수집 오류</span>
              </div>
              <HugeiconsIcon icon={InformationCircleIcon} size={16} className={failing ? "text-amber-500" : "opacity-20"} />
            </div>
          </div>
        </div>
      )}

      {site?.last_error && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
          {site.last_error} (연속 {site.fail_count}번, 마지막 성공 {ago(site.last_ok_at)})
        </p>
      )}

      <div className="relative">
        <HugeiconsIcon icon={Search01Icon} size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/70" />
        <input
          type="search"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setPage(1); }}
          placeholder={site ? `${site.name}에서 공지 찾기` : "모든 사이트에서 공지 찾기"}
          aria-label="공지 검색"
          className={cn(inputClass, "h-11 pl-9")}
        />
      </div>
      {found && (
        <p role="status" className="text-xs text-muted-foreground">
          {searchError || (searching ? "찾는 중" : found.length >= 200 ? "검색 결과가 200개를 넘어 최근 200개만 보여 줍니다." : `검색 결과 ${found.length}개`)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Toggle checked={unreadOnly} onChange={(v) => { setUnreadOnly(v); setPage(1); }}>안 읽은 글만</Toggle>
        {!found && <Toggle checked={showFiltered} onChange={(v) => { setShowFiltered(v); setPage(1); }}>필터로 걸러진 글 포함</Toggle>}
        <div className="ml-auto flex gap-2">
          <Button size="sm" disabled={busy === checkKey || !data.sites.length} onClick={() => onCheck(site)}>
            {busy === checkKey ? "확인 중" : "지금 확인"}
          </Button>
          <Button size="sm" disabled={!unread.length || busy === "read"} onClick={() => onReadAll(site ? unread.map((p) => p.id) : undefined)}>
            모두 읽음
          </Button>
        </div>
      </div>

      <PostList
        posts={pagePosts}
        names={names}
        onOpen={open}
        empty={found ? (searching ? "찾는 중" : `"${query.trim()}"이(가) 들어간 글이 없습니다.`) : data.sites.length ? "보여 줄 글이 없습니다." : "사이트 관리에서 게시판 주소를 먼저 추가하세요."}
      />
      <Pagination page={current} pages={pages} onChange={goTo} />
      {pages > 1 && (
        <p className="text-center text-xs tabular-nums text-muted-foreground">
          글 {shown.length}개 중 {(current - 1) * PAGE_SIZE + 1}~{Math.min(current * PAGE_SIZE, shown.length)}번째
        </p>
      )}
    </div>
  );
}
