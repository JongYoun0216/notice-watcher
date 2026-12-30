/** 게시판 한 귀퉁이를 파내고 새 글 점을 놓은 표시. public/favicon.svg와 같은 그림이다. */
export function Logo({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <path
        fill="currentColor"
        d="M22 8H39.25A12 12 0 0 0 56 24.75V42A14 14 0 0 1 42 56H22A14 14 0 0 1 8 42V22A14 14 0 0 1 22 8Z"
      />
      <circle cx="49" cy="15" r="7.5" fill="var(--primary)" />
      <rect x="18" y="31" width="17" height="5" rx="2.5" fill="var(--background)" />
      <rect x="18" y="41" width="28" height="5" rx="2.5" fill="var(--background)" />
    </svg>
  );
}
