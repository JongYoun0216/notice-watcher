import { HugeiconsIcon } from "@hugeicons/react";
import { CircleArrowUpRight02Icon, Folder02Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import { shortDate, type Post } from "@/lib/api";

interface PostListProps {
  posts: Post[];
  /** 여러 사이트의 글을 섞어 보여 줄 때 사이트 이름을 붙인다 */
  names?: Map<number, string>;
  onOpen: (post: Post) => void;
  empty: string;
}

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });

export function PostList({ posts, names, onOpen, empty }: PostListProps) {
  if (!posts.length) return <p className="py-14 text-center text-sm text-muted-foreground">{empty}</p>;
  const today = new Date().toISOString().slice(0, 10);
  let last = "";

  return (
    <div className="overflow-hidden rounded-xl border border-border/40 bg-background/50">
      {posts.map((p) => {
        // 등록할 때 이미 있던 글은 발견한 날이 아니라 한 묶음으로 보여 준다
        const label = p.is_new ? `${dayLabel(p.found_at)} 발견` : "등록할 때 있던 글";
        const heading = label !== last ? (last = label) : null;
        return (
          <div key={p.id}>
            {heading && (
              <div className="border-b border-border/40 bg-muted/30 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground [&:not(:first-child)]:border-t">
                {heading}
              </div>
            )}
            <a
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onOpen(p)}
              className={cn("group/row mx-1 my-0.5 flex items-center gap-3 rounded-lg p-2.5 transition-colors hover:bg-muted/40", !p.matched && "opacity-55")}
            >
              <div
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors group-hover/row:bg-primary/5 group-hover/row:text-primary",
                  p.read ? "border-border/40 bg-muted/50 text-muted-foreground/60" : "border-primary/20 bg-primary/10 text-primary",
                )}
                title={p.read ? undefined : "안 읽음"}
              >
                <HugeiconsIcon icon={p.read ? Folder02Icon : Mail01Icon} size={15} />
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className={cn("text-sm leading-snug", p.read ? "text-foreground/75" : "font-semibold text-foreground")}>{p.title}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs tabular-nums text-muted-foreground">
                  {names && <span className="font-medium text-primary">{names.get(p.site_id)}</span>}
                  {p.org && <span>{p.org}</span>}
                  {p.tags.map((t) => <span key={t}>{t}</span>)}
                  {p.date && <span>게시 {shortDate(p.date)}</span>}
                  {p.deadline && <span className={cn(p.deadline >= today && "text-destructive")}>마감 {shortDate(p.deadline)}</span>}
                  {!p.matched && <span>필터로 걸러짐</span>}
                </span>
              </div>
              <HugeiconsIcon
                icon={CircleArrowUpRight02Icon}
                size={14}
                className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100"
              />
            </a>
          </div>
        );
      })}
    </div>
  );
}
