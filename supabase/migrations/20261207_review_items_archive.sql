-- 审稿页筛选和自动归档（docs/superpowers/specs/2026-12-07-review-filter-archive-design.md）
--   category    文章的分类（车贷 / 生意用车和 GST / 生意贷款），左边列表按它筛
--   done_ref    话题写成了哪一集（如 ep07），有值就归档
--   archived_at 文章、图文标成已发布的时间，有值就归档
-- 只加列，不动已有数据。
alter table public.review_items add column if not exists category text;
alter table public.review_items add column if not exists done_ref text;
alter table public.review_items add column if not exists archived_at timestamptz;
