-- 审稿页除了口播稿，再加两类给客户表态的东西：话题（要不要做这一集）和文章。
-- 每条可以选 同意 / 不同意 / 以后再说，可以留多条意见。只有服务端（service key）读写，所以开 RLS 不加策略。
-- 2026-12-02 已在线上执行。可重复跑。
create table if not exists public.review_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('topic', 'article')),
  title text not null,
  body text not null default '',
  ref text,                       -- 制作台推过来的编号（如 ep02），同一家同一类里唯一，重推时按它更新
  position integer not null default 0,
  decision text check (decision in ('agree', 'disagree', 'later')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists review_items_ref on public.review_items (org_id, kind, ref) where ref is not null;
create index if not exists review_items_org on public.review_items (org_id, kind, position);

create table if not exists public.review_item_notes (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.review_items(id) on delete cascade,
  author_id uuid references public.profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists review_item_notes_item on public.review_item_notes (item_id, created_at);

alter table public.review_items enable row level security;
alter table public.review_item_notes enable row level security;
alter table public.review_items add column if not exists body_zh text; -- 文章的中文对照，和 body 一段对一段
alter table public.review_items add column if not exists sources jsonb not null default '[]'::jsonb; -- 文章的出处：[{ id, fact, source, date, url?, shot? }]
