# B6 真实环境联调：准备、角色 SQL、测试步骤和记录表

对象：#145（成年学生把 Passport 证据提交审核，读回审核结果）。
环境：测试项目 opportunity-compass-dev。**不要用正式项目。**

## 0. 已经确认的（2026-12-08）

- 测试项目里有 `evidence_review_requests` 表，也有这些函数：
  - `evidence_review_submit`、`evidence_review_withdraw`、`evidence_review_withdraw_all`
  - `evidence_review_my_requests`、`evidence_review_queue`、`evidence_review_decide`
  - `evidence_review_log`、`evidence_review_limit`
  - `connect_is_reviewer`、`create_my_account`
- 用匿名身份调用这些函数，全部返回 permission denied。
- **网站里还没有审核人页面。**`evidence_review_queue` 和 `evidence_review_decide` 只在 `lib/evidence-review/client.ts` 里，没有页面用到它们。所以联调时，审核这一步用下面第 3 节的 SQL 在 Supabase 的 SQL Editor 里做。

## 1. 准备（主导做）

1. 在 Supabase 组织的 Team 页面邀请 B，角色选 **Developer**。
2. 把 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY` 私下发给 B。不要发到群里。
3. 在测试项目的 Authentication → URL Configuration 里，确认 Redirect URLs 包含 `http://localhost:3000/**`。如果 B 用别的端口，也要加上，否则登录链接跳不回本机。
4. 测试项目用的是 Supabase 自带的邮件服务：每小时只能发几封，而且只发给组织成员。所以审核人账号的邮箱也要邀请进组织。

## 2. 建账号（B 做，然后主导分配角色）

1. B 在本机运行 `npm run dev`，打开 `/account`，用邮箱 A 登录，建账号时年龄选 **18 岁及以上**。这个是学生账号。
2. 用邮箱 B 再登录一次，同样选 18 岁及以上。这个是审核人账号。
3. B 把两个邮箱发给主导。主导在 SQL Editor 里运行下面的 SQL（把邮箱换成真的）。

```sql
-- 先看两个账号是否都建好了
select u.email, a.id, a.age_band, a.roles
from auth.users u join public.accounts a on a.id = u.id
where u.email in ('<学生邮箱>', '<审核人邮箱>');

-- 给审核人加 reviewer 角色。学生账号默认就有 student，不用改。
update public.accounts a
set roles = array(select distinct unnest(a.roles || array['reviewer']))
from auth.users u
where u.id = a.id and u.email = '<审核人邮箱>';

-- 审核人不能同时是发布者（connect_is_reviewer 的规则）。这里应该返回 0 行。
select p.* from public.connect_publishers p
join auth.users u on u.id = p.account_id
where u.email = '<审核人邮箱>';
```

## 3. 以审核人身份审核（在 SQL Editor 里）

把 `<审核人 id>` 换成第 2 节查到的 `accounts.id`。下面整段一起运行。

```sql
begin;
select set_config('request.jwt.claims', json_build_object('sub', '<审核人 id>', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 待审列表：记下 id 和 submitted_at（submitted_at 要原样复制，带微秒）
select id, submitted_at, snapshot->>'title' as title from public.evidence_review_queue();

commit;
```

决定的时候，同样以审核人身份运行（这三种决定选一种）：

```sql
begin;
select set_config('request.jwt.claims', json_build_object('sub', '<审核人 id>', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 通过：
select public.evidence_review_decide('<申请 id>', 'reviewed', null, null, '<submitted_at 原样>');
-- 或者不通过（原因只能是 link_unavailable / content_unavailable / content_mismatch）：
-- select public.evidence_review_decide('<申请 id>', 'not_confirmed', 'link_unavailable', '链接打不开', '<submitted_at 原样>');

commit;
```

`submitted_at` 必须原样复制。少了微秒会返回 `evidence_review:stale`，这顺便也验证了微秒往返。

## 4. B6 测试步骤和记录

每一项记录：通过或不通过、浏览器和版本、时间。不通过的，附上操作步骤和截图。

| # | 步骤 | 预期 | 结果 | 记录 |
|---|---|---|---|---|
| 1 | 用学生账号登录，在 Passport 加一条有链接的证据，点「提交审核」 | 显示「等待审核」；第 3 节的队列里能看到这一条 | | |
| 2 | 用 13–17 岁的账号试一次（可选，需要第三个邮箱） | 看不到提交按钮，或者提交被拒绝 | | |
| 3 | 审核人以「通过」决定 | 学生刷新 Passport 后显示 Reviewed | | |
| 4 | 学生修改这条证据的标题或链接并保存 | Reviewed 立即失效，回到可以重新提交的状态 | | |
| 5 | 学生重新提交 | 队列里出现新的一条，旧的那条不在待审里 | | |
| 6 | 审核人以「不通过 + link_unavailable」决定 | 学生看到不通过和对应的原因说明 | | |
| 7 | 学生撤回一条还在等待的申请 | 队列里消失，学生那边回到可以提交的状态 | | |
| 8 | 审核人直接审自己提交的申请（审核人账号也交一条） | 队列里看不到；直接决定返回 `own_record` | | |
| 9 | 决定时 `submitted_at` 去掉微秒 | 返回 `evidence_review:stale`，不改数据 | | |
| 10 | 同一天连续提交到上限 | 达到上限后提示今天的次数用完了 | | |

做完后，B 把结果填进这张表，主导再决定 #145 能不能合并。

## 5. 还没有的

- 审核人页面（审核人在网站里看队列和做决定）。这次联调用 SQL 代替。要不要做、谁来做，在下周的账号计划里定。
- 自己的 SMTP 邮件服务，上线前要配。
