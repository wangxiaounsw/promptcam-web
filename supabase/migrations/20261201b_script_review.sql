-- 审稿页（/confirm）：客户对着中英对照逐句看口播稿，改某一句、留意见、点「确认」。
-- 稿子由 Bizzy 制作台推过来（制作台\push.py）。只加列，不动已有数据，可重复跑。
--
-- body_zh      和 body 一行对一行的中文对照（空行对空行）。客户改了某句英文，那一行中文清空，等制作台重翻。
-- review_base  制作台上次推过来的正文。和 body 逐行比，就知道客户改了哪几句、原来怎么写的。
-- approved_*   客户点了「确认这篇」：谁、什么时候、确认的是哪一版（body 的 sha256）。
--              之后正文再变，指纹对不上，页面显示「确认后改过」。确认不锁稿。
-- 只有服务端（service key）写这几列；修改记录触发器不记它们（确认和取消确认记成一条系统备注）。
alter table public.scripts add column if not exists body_zh text;
alter table public.scripts add column if not exists review_base text;
alter table public.scripts add column if not exists approved_at timestamptz;
alter table public.scripts add column if not exists approved_by uuid references public.profiles(id);
alter table public.scripts add column if not exists approved_hash text;
