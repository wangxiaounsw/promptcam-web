-- 文章放到客户网站上（Bizzy /resources）：网址和发布时间。设计 docs/superpowers/specs/2026-12-08-bizzy-blog-design.md
-- 和 archived_at（审稿页「已发布」归档）分开：制作台推新版本会清 archived_at，不能让网站上的文章跟着消失。
alter table public.review_items add column if not exists web_slug text;
-- 排的上线时间，可以是将来：Tony 同意、没有 [L]、时间到了，公开接口才给出去（不用定时任务）
alter table public.review_items add column if not exists web_published_at timestamptz;
-- 横版封面（1200×630）的公开网址，放在 article-images 桶的 web/<org>/ 下
alter table public.review_items add column if not exists web_cover text;
create unique index if not exists review_items_web_slug_key on public.review_items (org_id, web_slug) where web_slug is not null;
-- 竖版封面（1080×1350）的公开网址，同一个桶；审稿页和制作台缩略图用
alter table public.review_items add column if not exists web_cover_tall text;
