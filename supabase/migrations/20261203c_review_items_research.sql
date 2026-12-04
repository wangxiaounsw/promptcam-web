-- 选题库里只给 Fordexa 自己看的研究记录：分类、形式、分数、为什么值得做、官方出处、
-- 参考帖子（来源、链接、粉丝数、互动情况）。审稿接口不读这一列，客户看不到。
alter table public.review_items add column if not exists research jsonb;
