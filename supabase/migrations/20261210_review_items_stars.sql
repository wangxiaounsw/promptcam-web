-- 审稿页给话题打星（1-5，有多感兴趣）；null = 没打
alter table public.review_items add column if not exists stars smallint check (stars between 1 and 5);
comment on column public.review_items.stars is '审稿页给话题打的星级 1-5，表示有多感兴趣；null = 没打';
