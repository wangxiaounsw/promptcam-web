-- App 里同一家公司的人看到同一批口播稿（网站的口播库本来就是按公司的；App 以前只按本人）。
-- 看和改放开给同公司的人；删除仍然只有稿子的主人能做。原来的「自己的全权」不动。
-- 2026-12-02 已在线上执行（Shawn：一个公司里面看到的都一样）。可重复跑。
create or replace function public.my_org_id()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$ select org_id from public.profiles where id = auth.uid() $$;

revoke all on function public.my_org_id() from public;
grant execute on function public.my_org_id() to authenticated;

drop policy if exists "scripts: 同公司的人能看" on public.scripts;
create policy "scripts: 同公司的人能看" on public.scripts
  for select to authenticated
  using (org_id is not null and org_id = public.my_org_id());

drop policy if exists "scripts: 同公司的人能改" on public.scripts;
create policy "scripts: 同公司的人能改" on public.scripts
  for update to authenticated
  using (org_id is not null and org_id = public.my_org_id())
  with check (org_id is not null and org_id = public.my_org_id());
