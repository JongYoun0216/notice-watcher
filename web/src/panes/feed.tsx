import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { BarChartIcon, CircleArrowUpRight02Icon, DatabaseIcon, InformationCircleIcon } from "@hugeicons/core-free-icons";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { ago, type AppState, type Post, type Site } from "@/lib/api";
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

  const scope = data.posts.filter((p) => !site || p.site_id === site.id);
  const shown = scope.filter((p) => (showFiltered || p.matched) && (!unreadOnly || !p.read));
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Toggle checked={unreadOnly} onChange={(v) => { setUnreadOnly(v); setPage(1); }}>안 읽은 글만</Toggle>
        <Toggle checked={showFiltered} onChange={(v) => { setShowFiltered(v); setPage(1); }}>필터로 걸러진 글 포함</Toggle>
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
        onOpen={onOpen}
        empty={data.sites.length ? "보여 줄 글이 없습니다." : "사이트 관리에서 게시판 주소를 먼저 추가하세요."}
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
