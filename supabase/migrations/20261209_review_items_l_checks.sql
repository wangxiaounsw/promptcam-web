-- 文章里 [L] 开头的句子（依据是 lender 给 broker 的文件），Tony 在审稿页一句一句点「对」/「不对」。
-- 键是这句的纯文本（src/lib/studio/l-claims.ts 的 claimsOf），值是 {ok, note, by, at}。
-- 句子改了键就变，要重新确认。还有没点「对」的，文章不出现在公开接口里。
alter table public.review_items
  add column if not exists l_checks jsonb not null default '{}'::jsonb;

comment on column public.review_items.l_checks is
  'Tony 对 [L] 句子的确认：{句子纯文本: {ok, note, by, at}}，见 src/lib/studio/l-claims.ts';
