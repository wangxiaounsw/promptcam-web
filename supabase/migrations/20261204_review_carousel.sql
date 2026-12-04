-- 审稿页第五栏「图文」：一组图片（images：私有桶里的路径，按顺序）加一段配文（body）。
-- 由制作台推过来（制作台\push_review.py carousel <文件夹>），客户同样选同意 / 不同意 / 以后再说并留意见。
alter table public.review_items drop constraint if exists review_items_kind_check;
alter table public.review_items add constraint review_items_kind_check check (kind in ('direction', 'topic', 'article', 'carousel'));
alter table public.review_items add column if not exists images jsonb not null default '[]'::jsonb;
