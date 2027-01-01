-- 发布记录：一条内容发到一个平台的一个账号 = 一行。以前 scripts 只有一个 published_url，而且只认小红书。
-- 口播稿挂 script_id；文章、图文挂 review_item_id；几期合成的片子两个都空，只写标题。
-- 写入只走服务端（service key，scripts/publish-log.mjs）；本公司的人能看自己家的。
-- 只加不删，可重复跑。2026-12-23 已经在线上库跑过。
create table if not exists public.publications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  script_id uuid references public.scripts(id) on delete set null,
  review_item_id uuid references public.review_items(id) on delete set null,
  title text not null,
  platform text not null check (platform in ('youtube', 'xiaohongshu', 'bilibili', 'tiktok', 'douyin', 'instagram', 'facebook', 'linkedin', 'wechat', 'website')),
  account text not null,                 -- 发在哪个账号上，如 @doesworks
  status text not null default 'live' check (status in ('submitted', 'live')), -- submitted = 点了发布，还在审核或还没拿到链接
  url text,
  published_on date not null,            -- 墨尔本日期
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'submitted' or url is not null),
  check (script_id is null or review_item_id is null)
);
create unique index if not exists publications_script on public.publications (script_id, platform, account) where script_id is not null;
create unique index if not exists publications_item on public.publications (review_item_id, platform, account) where review_item_id is not null;
create unique index if not exists publications_url on public.publications (url) where url is not null;
create index if not exists publications_org on public.publications (org_id, published_on desc);
alter table public.publications enable row level security;
drop policy if exists "publications: 看自己家的" on public.publications;
create policy "publications: 看自己家的" on public.publications for select to authenticated using (org_id = public.my_org_id());
