-- 2026-12-31 已在线上执行（Supabase SQL，不是从这个文件跑的）。存档用，重跑无害。
-- Fordexa 稿全站只给一家用：被别家占用的口播稿，登录用户直接读 idea_bank 读不到那一行。
-- 和当天实际执行的那段做的是同一件事（函数、执行权、读规则一字不差），去掉了执行前后的自检，写成可以重跑的样子（照这些文件重建数据库时用）。
begin;

create or replace function public.fordexa_script_visible(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.fordexa_claims c
    where c.code = p_code
      and not exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and (p.is_admin or p.org_id = c.org_id)
      )
  );
$$;

comment on function public.fordexa_script_visible(text) is
  'Fordexa 稿全站只给一家用：这个编号当前登录的人能不能看（没人占 / 自己公司占 / 管理员）。idea_bank 的读规则在用，别删。';

revoke all on function public.fordexa_script_visible(text) from public, anon;
grant execute on function public.fordexa_script_visible(text) to authenticated, service_role;

drop policy if exists "idea_bank: 被别家占用的不给" on public.idea_bank;
create policy "idea_bank: 被别家占用的不给" on public.idea_bank
  as restrictive for select to authenticated
  using (public.fordexa_script_visible(code));

commit;
