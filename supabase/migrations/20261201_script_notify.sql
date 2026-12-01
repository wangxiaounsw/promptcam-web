-- 日历「通知客户」：管理员点一下，给这家公司最早注册的成员发一封汇总邮件，列出要录的定稿口播。
-- notified_hash = 发信时标题+正文的 sha256（src/lib/studio/notify.ts contentHash）；
-- 之后改了标题或正文，指纹对不上，下次会作为「改过」再提醒一次。
-- 只有服务端（service key）写这两列；修改记录触发器不记它们。可重复跑。
alter table public.scripts add column if not exists notified_at timestamptz;
alter table public.scripts add column if not exists notified_hash text;
