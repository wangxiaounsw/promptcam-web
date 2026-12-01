-- 主页预览：当场排出来的封面长什么样（主色、风格、放不放人物），按公司存。
-- { color: '#rrggbb', style: 'mix' | 'person' | ..., person: bool }；{} = 还没存过，页面用默认。只加列，可重复跑。
alter table public.xhs_showcases add column if not exists look jsonb not null default '{}'::jsonb;
