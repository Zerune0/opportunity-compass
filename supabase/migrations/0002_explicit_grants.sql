-- Opportunity Compass · L2 补充：显式授权（2026-11-30）
-- 新版 Supabase 建项目时有「Grant API access to new tables automatically」选项。
-- 不勾：新表默认没有任何 API 权限，0001 里没写 grant 的读写会被拒绝；勾上：anon 和 authenticated 默认拿到全部权限。
-- 这里先收回全部表权限，再只授予需要的，两种设置下结果一样。行级权限（RLS）仍然只让本人看到自己的行。
-- 在 0001 之后运行；可以重复运行。

revoke all on public.accounts, public.consents, public.student_store from anon, authenticated;

-- 账号：本人只读（建账号走 create_my_account()，年龄段和角色本人不能改）。
grant select on public.accounts to authenticated;

-- 同意记录：本人读取；新增只能写这三列；更新只能写撤回日期（consents_guard 触发器再把关）。
grant select on public.consents to authenticated;
grant insert (account_id, document, version) on public.consents to authenticated;
grant update (withdrawn_on) on public.consents to authenticated;

-- 学生数据：本人读写自己的行（按 revision 有条件更新和删除时需要 select）；更新只能改 data，revision 和时间由触发器填。
grant select, insert, delete on public.student_store to authenticated;
grant update (data) on public.student_store to authenticated;

-- 序列：触发器和自增主键用到。
revoke all on sequence public.consents_id_seq, public.student_store_revision_seq from anon;
grant usage on sequence public.consents_id_seq, public.student_store_revision_seq to authenticated;

-- 两个函数只给登录用户执行（Supabase 默认也会单独授权 anon，这里一并收回）。
revoke all on function public.create_my_account(text, text, text) from public;
revoke all on function public.create_my_account(text, text, text) from anon;
grant execute on function public.create_my_account(text, text, text) to authenticated;
revoke all on function public.delete_my_account() from public;
revoke all on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;
