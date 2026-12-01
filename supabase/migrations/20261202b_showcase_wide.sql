-- 主页预览：封面分横版（16:9，视频频道那边）和竖版（3:4，手机那边）。以前的都是竖版。只加列，可重复跑。
alter table public.xhs_showcase_notes add column if not exists is_wide boolean not null default false;
