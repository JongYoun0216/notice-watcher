// 저장소 구조. 서버가 켜질 때마다 실행해도 되도록 "없으면 만든다"로만 쓴다.
// 그래서 DB에 따로 접속해 구조를 만드는 단계가 필요 없다.
export const SCHEMA = `
-- 공지 알리미 저장소. 모든 표는 서버 함수만 읽고 쓴다(RLS를 켜고 정책을 두지 않음).
create table if not exists sites (
  id integer generated always as identity primary key,
  url text not null unique,
  name text not null,
  rule jsonb not null default '{}',
  include jsonb not null default '[]',
  exclude jsonb not null default '[]',
  method text,
  created_at timestamptz not null default now(),
  last_checked_at timestamptz,
  last_ok_at timestamptz,
  last_error text,
  fail_count integer not null default 0,
  last_count integer
);

create table if not exists posts (
  id integer generated always as identity primary key,
  site_id integer not null references sites(id) on delete cascade,
  key text not null,
  title text not null,
  url text not null,
  date date,
  tags jsonb not null default '[]',
  org text,
  deadline date,
  found_at timestamptz not null default now(),
  is_new boolean not null default true,      -- 사이트를 처음 등록할 때 이미 있던 글은 false
  matched boolean not null default true,     -- 키워드 필터를 통과했는지
  read boolean not null default false,
  notified_at timestamptz,                   -- 텔레그램으로 보낸 시각
  digested_at timestamptz,                   -- 카카오톡 요약에 넣은 시각
  unique (site_id, key)
);
create index if not exists posts_found_idx on posts (found_at desc, id desc);

create table if not exists settings (
  key text primary key,
  value jsonb not null
);

alter table sites enable row level security;
alter table posts enable row level security;
alter table settings enable row level security;
`;
