-- 「近期方向」客户可以整篇改。第一次改之前的原文留在 body_first，之后能对比客户改了什么。
alter table public.review_items add column if not exists body_first text;
