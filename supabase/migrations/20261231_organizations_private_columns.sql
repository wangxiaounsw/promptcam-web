-- 2026-12-31 已在线上执行（Supabase SQL，不是从这个文件跑的）。存档用，重跑无害。
-- 客户员工登录后只能读 organizations 的 id / name / is_active 三列；
-- note、style_prompt、style_samples、voice_id、email_domains、presenter_* 等其余列只有后台（service_role）能读。
-- 读哪一行仍由读规则「organizations: 看自己那家」管，这里不动。
-- 以后给这张表加列：默认客户读不到；要给客户看，单独 grant select (新列) ... to authenticated。
-- 不要再对这张表跑整表授权（grant select on organizations to authenticated），那样会全部放开。
begin;

revoke all on table public.organizations from anon, authenticated;
grant select (id, name, is_active) on table public.organizations to authenticated;

do $$
declare
  got text;
begin
  select coalesce(string_agg(a.attname::text, ',' order by a.attname::text), '')
    into got
  from pg_attribute a
  where a.attrelid = 'public.organizations'::regclass
    and a.attnum > 0 and not a.attisdropped
    and has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT');
  if got <> 'id,is_active,name' then
    raise exception 'authenticated 可读的列不对: %', got;
  end if;
  if has_any_column_privilege('anon', 'public.organizations', 'SELECT') then
    raise exception 'anon 仍然能读';
  end if;
end $$;

commit;
