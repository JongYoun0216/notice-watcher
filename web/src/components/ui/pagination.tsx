import { cn } from "@/lib/utils";

interface PaginationProps {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}

// 쪽이 많으면 처음, 끝, 지금 쪽 주변만 보여 주고 사이는 …로 줄인다
function pageNumbers(page: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => keep.add(n));
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => keep.add(n));
  const out: (number | "gap")[] = [];
  for (let n = 1; n <= pages; n++) {
    if (keep.has(n)) out.push(n);
    else if (out.at(-1) !== "gap") out.push("gap");
  }
  return out;
}

export function Pagination({ page, pages, onChange }: PaginationProps) {
  if (pages <= 1) return null;
  const item = "flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-sm tabular-nums transition-colors";
  const idle = "border-border/60 text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent";

  return (
    <nav aria-label="쪽 번호" className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
      <button type="button" className={cn(item, idle)} disabled={page === 1} onClick={() => onChange(page - 1)}>이전</button>
      {pageNumbers(page, pages).map((n, i) =>
        n === "gap" ? (
          <span key={`gap-${i}`} className="px-1 text-sm text-muted-foreground">…</span>
        ) : (
          <button
            key={n}
            type="button"
            aria-current={n === page ? "page" : undefined}
            aria-label={`${n}쪽`}
            className={cn(item, n === page ? "border-primary/20 bg-primary/10 font-semibold text-primary" : idle)}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        ),
      )}
      <button type="button" className={cn(item, idle)} disabled={page === pages} onClick={() => onChange(page + 1)}>다음</button>
    </nav>
  );
}
