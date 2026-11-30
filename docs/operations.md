# 运维与出事怎么恢复（上线版 L4）

一页说明：网站出问题、数据出问题时谁做什么、按什么顺序做。负责人：Zerune0。

## 平时有什么保护

| 项目 | 现在的状态 | 正式开放给学生前要做的 |
| --- | --- | --- |
| 安全响应头 | 已加（`lib/security/headers.ts`），每个页面都有 | 上线后用 securityheaders.com 扫一次线上地址，目标 A |
| 依赖更新 | `.github/dependabot.yml` 每周检查一次。**不要直接合并 Dependabot 的 PR**：仓库贡献者只能是团队 4 人。审核通过后，由团队成员在自己的分支上做同样的版本修改（`package.json` + 重新生成 `package-lock.json`）并以自己的身份提交，开新 PR 合并，再关闭机器人的 PR | 在 GitHub「Settings → Code security」打开 Dependabot security updates |
| 错误页面 | `app/error.tsx`、`app/global-error.tsx`、`app/not-found.tsx`：出错时告诉学生数据还在，并提供备份入口 | — |
| 错误监控 | 代码已接好（Sentry，用户 2026-11-30 选定），**没设 `NEXT_PUBLIC_SENTRY_DSN` 时完全不启用**。Sentry 项目（组织 opportunity-compass，项目 javascript，美国存储）已建好，隐私开关和位置清除规则已设置并实测 | 按下文「接入 Sentry」设置 |
| 数据库备份 | 测试项目是免费版：**没有自动备份** | 升级 Pro（每日备份，保留 7 天）；要保留 30 天需另选方案，见下文 |
| 学生自己的备份 | 「Your data」页随时导出备份文件，不需要账号 | — |

### 安全策略的两点注意

- Vercel 预览部署（Preview）上的 Vercel Toolbar 会被内容安全策略挡住，不显示，浏览器控制台会报 CSP 违规。正式部署不受影响。如果预览时需要 Toolbar，在 Vercel 项目设置里只对 Preview 处理，不要为此放宽 `lib/security/headers.ts`。
- `Strict-Transport-Security` 带 `includeSubDomains`：将来绑定自己的根域名（例如 `example.org`）时，它会要求这个域名下**所有子域**都用 HTTPS。绑定前确认没有只能用 HTTP 的子域，否则先去掉 `includeSubDomains`。

## 出事时按这个顺序

1. **先止血**
   - 网站打不开、页面大面积出错：在 Vercel「Deployments」里把上一个正常的部署设为 Production（Promote / Instant Rollback），几秒内生效，不用改代码。
   - 账号或同步出问题：在 Vercel 把 `NEXT_PUBLIC_SUPABASE_URL` 删掉并重新部署（不用构建缓存）。网站立刻回到「不登录、数据只存在浏览器里」的状态，学生本机的数据不受影响。
   - 怀疑密钥泄露：在 Supabase「Settings → API Keys」换掉 publishable key 和 secret key，再更新 Vercel 变量。
2. **看清楚影响了谁、影响了什么**：Vercel 的函数日志、Supabase 的「Logs」（Auth / Postgres / API）。只记录时间、页面、错误信息，不把学生的数据复制到聊天记录或工单里。
3. **恢复数据（只有数据库数据丢失或被改坏时）**
   - Pro 计划：Supabase「Database → Backups」选出事前最近的一份每日备份恢复。恢复会覆盖整个数据库，恢复点之后的改动会丢失；先在 PROGRESS.md 记下恢复点和原因。
   - 单个学生的数据：让学生用自己导出的备份文件在「Your data」页恢复，再同步一次。
4. **通知**：如果有学生的数据被别人看到或丢失，按隐私政策（L3，法律审核后）规定的时限通知受影响的学生；13–17 岁学生同时通知家长或监护人。
5. **复盘**：一周内在 PROGRESS.md 写清原因、影响范围、怎么修的、以后怎么防。

## 错误监控的规则

代码：`lib/monitoring/`（`scrub.ts` 清理规则、`client.ts` 启动和上报，都有测试；`client.test.ts` 用真实 SDK 检查实际发出的内容）。

- 只上报：错误类型和信息、出错的代码位置、页面路径（去掉 `?` 和 `#` 后面的部分）、浏览器和系统类型、时间、环境。
- 不上报：学生填写的任何内容、本机存储、用户信息、IP（SDK 设为不推断）、cookie、请求头、请求内容、点击和输入记录、控制台；不做性能追踪，不录会话。
- 错误信息里引号中的内容、非 Error 的拒绝值，以及像邮箱、编号、长串数字、令牌的内容换成占位符，并截到 200 个字符。请求头只留浏览器类型（User-Agent）。
- 只在正式构建里启用；没设 DSN 时 SDK 不下载、不发送任何东西。
- 安全策略只放行 DSN 对应的 sentry.io 主机（`lib/security/headers.ts`）。
- 隐私政策草稿已写明（「Error reports」一节）。

### 接入 Sentry（负责人 Zerune0）

1. 注册 sentry.io，选 Developer（免费）计划。2026-11-30 官网写的是：每月 5,000 个错误，1 个用户，保留 30 天。换计划（保留天数会变）时同步改隐私政策「Error reports」一节。
2. 新建项目（不连接代码仓库：选 Continue without a repo；只勾 Error monitoring），平台选 **Browser JavaScript**，复制它给的 **DSN**（形如 `https://…@o….ingest.us.sentry.io/…`，可以公开）。**不要**用 auth token。
3. 项目设置 → **Security & Privacy**：打开 **Data Scrubber** 和 **Use Default Scrubbers**；打开 **Prevent Storing of IP Addresses**。
   - 同一页的 **Advanced Data Scrubbing** → **Add Rule**：Method 选 **Remove**，Data Type 选 **Anything**，Source 填 `$user.geo.**`，保存。**这一步不能省**：只开「不保存 IP」时，Sentry 仍会先用连接 IP 算出城市级位置（`user.geo`）再丢掉 IP。2026-11-30 实测：没有这条规则时记录了城市，加上后 `user.geo` 为空。
4. 在 Vercel 项目 → Settings → Environment Variables 加 `NEXT_PUBLIC_SENTRY_DSN`，**只勾 Production**，然后不用构建缓存重新部署（变量在构建时写进代码）。
5. 验收（另外打开一个错误的详情，确认 Contexts 里没有 Geography、HTTP Request 里没有网址参数）：在线上浏览器控制台运行 `setTimeout(() => { throw new Error("monitoring test a@b.co") })`，一分钟内 Sentry 里能看到一条错误，内容是 `monitoring test [email]`，没有 IP、没有网址参数。

## 备份保留 30 天的方案（待用户决定）

Supabase Pro 的每日备份只保留 7 天。任务书要求 30 天，可选：

1. Pro + PITR（按时间点恢复）附加功能：在 Supabase 里打开就行，最省事，但每月额外收费。
2. 自己每天导出一份（pg_dump）存到只有负责人能访问的加密存储里，保留 30 天。**不要**存在 GitHub Actions 的构建产物里：仓库协作者都能下载，里面有学生数据。

两种都要付费或要额外的账号，都需要用户批准并记进费用记录。

## 开放账号前的检查清单（L3）

和 `lib/auth/legal.ts` 里把 `LEGAL_IS_DRAFT` 改成 false 的条件一致，全部完成才开放账号：

- [ ] 隐私政策和使用条款经律师或学校法务审阅；补上联系方式。
- [ ] 写明数据所在地区和备份保留期（见上一节）。
- [ ] Supabase Auth 的审计日志（`auth.audit_log_entries`，含 IP 和邮箱）：决定是否开启、保留多久；登录会话记录（`auth.sessions`，含 IP 和浏览器类型）保留多久。写进隐私政策，替换「待确认」占位。注意 `delete_my_account()` 不会删除审计日志里的条目。
- [ ] 清理只申请过登录链接、从没建账号的邮箱（`auth.users` 里没有对应 `accounts` 行的记录）：定一个期限和定期清理的办法，写进隐私政策。
- [ ] Sentry 的 IP 和地理位置清理设置已按「接入 Sentry」一节打开。
