/** 모서리를 접은 종이의 아랫단을 벌려 종으로 만든 표시. public/favicon.svg와 같은 그림이다. */
export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} fill="var(--primary)" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M18 13A5 5 0 0 1 23 8H36V15A3 3 0 0 0 39 18H46V30C46 38 48 43 54 47H10C16 43 18 38 18 30ZM26 24H33A2 2 0 0 1 33 28H26A2 2 0 0 1 26 24ZM26 32H38A2 2 0 0 1 38 36H26A2 2 0 0 1 26 32Z"
      />
      <path opacity="0.5" d="M36 8L46 18H39A3 3 0 0 1 36 15Z" />
      <circle cx="32" cy="54.5" r="4.75" />
    </svg>
  );
}
