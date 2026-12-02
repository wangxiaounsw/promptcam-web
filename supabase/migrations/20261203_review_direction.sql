-- 审稿页第四栏「近期方向」：一段时间内做什么、不做什么，客户同样选同意 / 不同意 / 以后再说并留意见。
-- 标题写时间段（如 2026年12月1日 – 2027年1月1日），正文写方向。
alter table public.review_items drop constraint if exists review_items_kind_check;
alter table public.review_items add constraint review_items_kind_check check (kind in ('direction', 'topic', 'article'));
