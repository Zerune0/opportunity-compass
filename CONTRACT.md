# CONTRACT — Opportunity Compass 团队契约

给四位队友看的共享约定。**类型以 `lib/types.ts` 为准**；本文件与代码不一致时，以代码为准并立刻告诉主导。
产品全貌见 `docs/`；第一阶段（四天）与第二阶段的范围都以本文件为准。

---

## ① 类型一览（`lib/types.ts`）

通用：日期 `YYYY-MM-DD`；金额美元（字段带 `_usd`）；时间小时（字段带 `hours`）；技能名小写 slug（如 `python`）。
学生可能没填的字段都是可选或 `null`，**没填 = 判断返回 unknown，不猜**。

| 类型 | 用途 | 关键字段 |
|---|---|---|
| `Opportunity` | 一个真实机会 | `id`、`title`、`organizer`、`category`、`fields`、**`official_url`、`verified_on`、`verified_by`**、`deadline`（null=滚动/未写清）、`location`（`format`: online/in_person/hybrid/unknown；unknown = 官网没说清参与形式，不等于 hybrid、也不等于线下）、`cost.fee_usd`、`time_commitment`（每周小时、周数）、`required_devices`、`requirements`、`preparation`、`is_sample` |
| `Requirement` | 一条官方要求 | `id`、`type`（grade/age/region/citizenship/status/prerequisite_skill/portfolio/manual）、该类型的规则参数（如 `min`/`max`）、`hard`（true=硬性）、`label`、**`source_text`（官网原文）**。`manual` = 机器判定不了，永远 unknown |
| `PrepItem` | 准备项（路线规划用） | `id`、`title`、`skill`、`evidence_kind`、`estimated_hours`、`estimated_cost_usd`、`depends_on`、`required_for_application` |
| `StudentProfile` | 学生档案 | `id`、**`is_sample`**、`display_name`、`grade`、`age`、`birth_date?`（第三阶段新增，可选，`ISODate \| null`；敏感信息，只存在学生自己的浏览器，不上传、不出现在任何分享视图里；规则见「`checkEligibility` 的年龄规则」）、`region`、`citizenships`、`statuses`、`school_name`（只展示，**任何判断不得读取**）、`hours_per_week_available`、`budget_usd`、`transport`、`devices`、`skills`、`evidence`、`interests` |
| `EvidenceItem` | 作品 / 经历证据 | `id`、`title`、`kind`、`skills`、`prep_item_ids`、`status`（self_reported / evidence_attached / reviewed / unverified；附链接 ≠ 专业认证） |
| `EligibilityResult` | 资格结果 | `overall`（eligible / not_eligible / unknown）、`items[]`：`status`（**satisfied / not_satisfied / unknown**）、`source_text`、`explanation`、`confirm_with_official`（unknown 时的「请向官方确认」提示） |
| `ResourceGrant` | 主办方已分配给某学生的资源（针对某机会，或对该学生所有机会有效） | `student_id`、**`opportunity_id`（`string \| null`：字符串 = 只对该机会有效；`null` = 对该学生的所有机会都有效，如借出的笔记本、交通卡；只有 `=== null` 才算，缺该字段的 grant 不生效；`null` 主要用于可重复使用的资源 device / time_support，按金额计的 transport_subsidy / fee_waiver 建议指定具体机会）**、`intervention_id?`（来自哪个措施，若有）、`type`（device / transport_subsidy / fee_waiver / time_support / alternative_access）、`status`（approved / pending）、`amount_usd`、`device`、`hours_per_week`、`is_sample` |
| `ReachabilityResult` | 可达性 | `eligibility`、`readiness_gaps`、`barriers[]`（`type`: time/cost/transport/device，`resolved`、`resolved_by_grant_ids`）、**`reachable`（true / false / null=信息不足）**、`missing_info`、`summary` |
| `Route` / `RouteStep` | 一条成长路线 | `type`（learning_first / practice_first / community；第四阶段追加 competition：传了 `options.catalog` 时 `planRoutes` 可能生成，见「第四阶段第 1 层：引擎规则」）、`steps`（已按依赖排序；`depends_on`、`hours`、`cost_usd`、`skipped`、`skip_reason`；第四阶段新增可选 `relation` / `official` / `evidence_needed`（`planRoutes` 每一步都填写）与 `related_opportunity_id`（只有 competition 那一步填写），见「第四阶段契约新增」）、`total_hours`、`total_cost_usd`、`feasible_by_deadline`（true/false/null）、`rationale`、`warnings` |
| `PlanResult` | `planRoutes` 的返回 | `status: 'routes'` → `routes`（2–3 条；传了 `options.catalog` 时可能在最后多一条 competition，最多 4 条）；`status: 'blocked'` → `routes: []` + `blocking_requirements`、`reasons`、`alternatives`（下一届 / 同领域替代） |
| `RouteDiff` | 两次规划的变化 | `status_change`、`route_changes[]`（新增 / 移除 / 新跳过 / 取消跳过的步骤，小时与费用变化）、**`reasons`（为什么变）** |
| `SupportType` | 支持 / 资源类型（grant 与措施共用） | `device`、`transport_subsidy`、`fee_waiver`、`time_support`、**`alternative_access`**（替代参与方式，如线上参与入口、卫星会场，让学生不必前往主会场；与 `transport_subsidy` 同等化解 transport 障碍） |
| `Scenario` | 主办方 what-if 场景（示例场景，或主办方导入的匿名名单；结果一律是模拟） | `is_sample: boolean`、`origin?`（见「⑧ 主办方导入的名单」）、`students`、`opportunities`、`interventions`、`budget_usd`、`evaluation_date`、`existing_grants`（`id` 必须唯一；带 `intervention_id` 的已有 grant 不论 status 都占用该措施的容量，按不同学生计；只有 **approved** 的已有 grant 让同一 (措施, 学生) 的分配免成本；`intervention_id` 指向场景内措施的 grant **可被方案撤回**，撤回后不计入 R1、不占容量、不免成本）、`opportunity_time_slots?`（机会 id → 非空字符串时段标签；未列出的机会归入同一个默认时段） |
| `Intervention` | 可选支持措施 | `type`、`resolves`（障碍类型，仅展示）、`unit_cost_usd`（每服务一位**不同学生**的边际成本）、`fixed_cost_usd`（只计一次）、`capacity`（最多可服务的**不同学生**人数；null 或缺省 = 不限）、`amount_usd?` / `hours_per_week?`（给出时须非负）、`opportunity_ids?`、`mutually_exclusive_with`、`status?`（approved / pending，缺省 approved）、`requires?`（前置依赖）、`capacity_scope?`（total / per_time_slot，缺省 total）。同一学生凭同一措施参加多个机会，只占 1 个容量、只计一次成本 |
| `SolveOptions` | `solveJoint` 的可选第二参数 | `mode?`（protect = 默认保护模式，L = 0 且不撤回任何已有 grant；tradeoff = 权衡分析模式，允许撤回，L ≤ `loss_cap`）、`loss_cap?`、`max_search_nodes?`、`required_intervention_ids?`、`min_gain?`、`fairness_floors?`（后三项是主办方的**软要求**） |
| `FairnessFloor` | 公平底线（软要求） | `id`、`label`、`basis`（分组依据，必填）、`statuses_any_of`（按学生自己声明的 `statuses` 定义群体）、`min_ratio`（0–1） |
| `FairnessReport` | 一条底线在某方案下的结果 | `floor_id`、`eligible_members`（分母：群体中至少对一个机会资格 eligible 的学生）、`covered_members`（分子：其中至少有一个对在 R1 的学生）、`ratio`（分母为 0 时 null = 不适用）、`min_ratio`、`satisfied` |
| `Allocation` | 一次资源分配（某措施用于某学生的某机会） | `intervention_id`、`student_id`、`opportunity_id`、`cost_usd`。同一 (`intervention_id`, `student_id`) 可有多条（对应不同机会）；容量与成本按不同的 (`intervention_id`, `student_id`) 计数；其中只有一条的 `cost_usd` 记 `unit_cost_usd`，其余记 0；若该 (`intervention_id`, `student_id`) 已出现在 `existing_grants` 中（grant 带相同 `intervention_id`），容量不再重复占用（已有 grant 已占 1 个，不论 status）；若该 grant 为 **approved**，其所有 `Allocation` 的 `cost_usd` 还都记 0（pending 的不免成本） |
| `JointPlan` | 候选方案（`verifyPlan` 的输入） | `selected_intervention_ids`、`allocations`、`revoked_grant_ids?`（撤回的已有 grant，只在 tradeoff 模式下允许非空；选中与措施 k 互斥的措施时，k 的已有 grant 必须全部撤回，因此 protect 模式下不能选中这样的措施） |
| `GrantRevocation` | 一条撤回明细 | `grant_id`、`intervention_id`、`student_id`、`forced_by`（导致强制撤回的选中措施 id；自愿撤回为 null） |
| `JointOutcome` | 一个方案的结果指标（不含状态） | `JointPlan` 字段 + `R1`、`G`、`L`、`N`、`cost`；新增可选 `lost_pairs?`（R0 \ R1）、`revocations?`、`fairness?`（求解器返回时必须给出前两项；给了底线时给出 `fairness`） |
| `SoftRequirementKey` | 可被整项放松的软要求 | `min_gain` / `fairness_floors` / `required_intervention_ids`；常量 `SOFT_REQUIREMENT_RELAX_ORDER` 是固定优先级 |
| `JointAlternative` | INFEASIBLE 时只放松软要求后的替代方案 | `JointOutcome` 字段 + `relaxed`（`SoftRequirementKey[]`：放松了 `min_gain` / `fairness_floors` / `required_intervention_ids` 中的哪些）、`note` |
| `JointConditional` | 条件性结果（「如果这些 pending 措施获批，则……」，未生效） | `JointOutcome` 字段 + `status`、`assumed_approved_intervention_ids`、`note` |
| `JointResult` | 联合求解结果（`extends JointOutcome`，原有字段不变） | `status`（OPTIMAL / INFEASIBLE / SEARCH_LIMIT_REACHED / UNSUPPORTED_INPUT）、`selected_intervention_ids`、`allocations`、`R0`、`R1`、`G`、`L`、`N`、`cost`（`marginal_usd` = 各 Allocation 的 `cost_usd` 之和）、`notes`；新增可选 `alternative?`、`conditional?`、`verification?` |
| `EvalOptions` | `checkEligibility` / `analyzeReachability` / `planRoutes` 的可选末位参数 | `today?: ISODate`（评估基准日；不传时不读系统时间，依赖日期的判断按信息不足处理）；`catalog?: Opportunity[]`（第四阶段新增：只有 `planRoutes` 读取，用来生成 competition 路线；不传时不生成 competition，其余结果与第四阶段之前相同（只多了步骤的三个说明字段）） |
| `VerifyOptions` | `verifyPlan` 的可选第三参数（已确认保留） | `mode`、`loss_cap`（均可选，类型同 `SolveOptions`）；复核损失时用，不传按 protect 处理（损失必须为 0）；`mode: 'tradeoff'` 但没给 `loss_cap` 时判为不通过。新增可选 `assume_approved_intervention_ids?`（复核条件性方案时把这些 pending 措施当作已批准）、`required_intervention_ids?`、`min_gain?`、`fairness_floors?`（与 `SolveOptions` 同义，传了才检查） |
| `VerifyResult` | 独立复核 | `passed`、`checks[]`（`name`、`passed`、`detail`）；`capacity` / `cost_accounting` 按 `Allocation` 的口径复核（按不同 (`intervention_id`, `student_id`) 计）；检查项名称见「联合求解模型」（新增 `revocation`、`fairness`） |
| `BaselineId` / `BaselineRow` / `BaselineMetrics` / `BaselineComparison` | 基线对比（`compareBaselines` 的返回） | 行 `A_eligibility_only` / `B_student_side` / `C_organizer_side` / `D_coordinated` / `joint`：`label`、`description`、`claimed_reachable`（自称）、`plan`、`verification`（同一验证器复核）、`verified`（可执行时的独立重算指标，否则 null）、`soft_requirements_met`、`repaired`（先到先得截断后的指标）、`coordination?`（只有 D 行：`{ rounds, converged, max_rounds }`）；`notes` |

`R0 / R1 / G / L / N`（出自 `docs/product-scope.md` Shared constraints）：在同一评估时间和假设下，
`R0` = 原始覆盖（不加新措施时现实可达的学生-机会对集合），`R1` = 全局分配后的覆盖；
`G = |R1 \ R0|`（增益），`L = |R0 \ R1|`（损失），`N = G − L`（净值）。默认 protect 模式要求 `L = 0`，并且**不动任何已有承诺**（不允许撤回任何已有 grant）；tradeoff 模式必须显式给 `loss_cap`，允许撤回，且 `L ≤ loss_cap`。不撤回任何已有 grant 时 `L` 恒为 0，`L > 0` 只可能来自撤回。

常量：`ELIGIBILITY_STATUSES`、`BARRIER_TYPES`、`ROUTE_TYPES`、`JOINT_STATUSES`、`SUPPORT_RESOLVES`（支持类型 → 化解的障碍类型）、`STUDENT_STATUSES`（`StudentStatus` 的全部取值）、`SOFT_REQUIREMENT_RELAX_ORDER`。

### 第二阶段新增类型（全部向后兼容：新类型、新的可选字段、只读常量；现有字段不改名、不删除、不改类型）

| 类型 | 用途 | 关键字段 |
|---|---|---|
| `SourceTier`；`Opportunity.source_tier` / `posted_by` | 机会信息的来源等级 | 取值 `official`（由人打开主办方官网核实）/ `trusted_aggregator`（可信的机会汇总站，仍以官网为准）/ `user_posted`（用户发布，本阶段只来自 Connect 的本地示例）。`Opportunity.source_tier?` 缺省按 `'official'` 处理，读取时写 `opp.source_tier ?? 'official'`；`Opportunity.posted_by?: string \| null` = user_posted 时为 `SamplePublisher.id`，其他等级为 null 或缺省。**user_posted 的机会必须同时 `is_sample: true`**，它的 `verified_on` / `verified_by` 只记录发布日期与示例发布者，界面不得显示为「已核实」 |
| `MaterialKind`；`PrepItem.material_kind` / `reusable_across_opportunities` | 申请材料种类 | 取值 `resume` / `transcript` / `personal_statement` / `recommendation_letter` / `portfolio` / `essay` / `other`。`PrepItem.material_kind?: MaterialKind \| null`（null / 缺省 = 这个准备项不是材料）；`PrepItem.reusable_across_opportunities?: boolean \| null`（true = 通用材料，联合规划时只算一次；false = 针对每个机会单独准备；null / 缺省按 false 处理，不确定时不假设省时间） |
| `GapCategory` | 差距五类 | `knowledge_or_experience`（知识或经验）/ `materials`（材料）/ `time_and_cost`（时间和成本）/ `unchangeable_eligibility`（当前不可改变的资格限制）/ `unknown_info`（未知信息）；常量 `GAP_CATEGORIES` 是固定顺序（也是界面展示顺序） |
| `GapBasis` | 一条差距的依据（判别联合，判别字段 `kind`） | `{ kind: 'requirement', requirement_id, source_text }` / `{ kind: 'prep_item', prep_item_id, source_text: string \| null }` / `{ kind: 'barrier', barrier_type }` / `{ kind: 'missing_field', field }`（`field` 的写法与 `missing_info` 一致，如 `profile.devices`） |
| `GapItem` | 一条差距 | `id`（结果内唯一且稳定，形如 `materials:prep-resume`；设备障碍为 `time_and_cost:device:<设备>`；重复时加 `#2`、`#3`）、`category`、`title`、`detail`、`basis`、`improvable`、**`action`（`string \| null`；`improvable` 为 false 时为 null；`unchangeable_eligibility` 一律为 null）**、`estimated_hours?`、`estimated_cost_usd?`（不适用或不知道为 null） |
| `GapAnalysis` | `analyzeGaps` 的返回 | `profile_id`、`opportunity_id`、`items`（先按 `GAP_CATEGORIES` 分组，组内按机会里的原顺序）、`counts`（`Record<GapCategory, number>`，五个键都有）、`eligibility_overall`、`reachable`（语义同 `ReachabilityResult.reachable`）、`summary` |
| `AlternativeSuggestion` | `findAlternatives` 返回数组中的一条（学生在原机会上没有受阻时，数组为 `[]`） | `kind`（`next_cycle` = 等下一届，给出条件见「第二阶段新函数」中 `findAlternatives` / `same_field` = 同领域的其他机会）、`opportunity_id`（`string \| null`；same_field 为目录中那个机会，next_cycle 指原机会）、`title`、`reason`、`eligibility_overall`（`OverallEligibility \| null`；same_field 不会是 `not_eligible`；next_cycle 为 null）、`shared_fields`（与原机会共有的领域标签，按 `normalizeTag` 比较，用建议机会原本的写法；next_cycle 为原机会的全部 `fields`，按 `normalizeTag` 去重）。给了 `options.today` 时 same_field 不含截止日期已过的机会。第四阶段追加 `stepping_stone` / `remote_option`（已生成，规则见「第四阶段第 1 层：引擎规则」） |
| `MatchReasonKind` / `MatchReason` | 一条匹配理由 | `kind`：`interest` / `eligibility` / `reachability` / `format` / `time` / `cost` / `device` / `transport`（常量 `MATCH_REASON_KINDS`；`device`、`transport` 为第二阶段第 2 层新增，只追加在末尾。**页面对 `kind` 做映射（图标、标题等）时要有兜底分支**，以后再加种类也不会出错）；`positive`（true = 有利 / false = 不利 / null = 信息不足，不猜）、`text` |
| `MatchExplanation` | `explainMatch` 的返回 | `profile_id`、`opportunity_id`、`reasons`（按 `MATCH_REASON_KINDS` 顺序，**每个种类最多一条，没有可说的种类不出现（如线上机会没有 `transport`），所以条数不固定；页面不要按下标取理由**，用 `kind` 查找）、`eligibility_overall`、`reachable`、`shared_interests`（`profile.interests ∩ opp.fields`，按 `normalizeTag` 比较，用机会原本的写法、按 `opp.fields` 顺序；兴趣没填时为 `[]`）、`summary`。**没有任何分数、百分比或名次字段** |
| `MatchOptions` | `explainMatch` 的可选第三参数、`findAlternatives` 的可选第四参数（`extends EvalOptions`） | `today?`；`grants?: ResourceGrant[]`（主办方已分配给该学生、对这个机会生效的资源，与 `analyzeGaps` 的 `grants` 同义；缺省 = `[]`）。同一页面上 `analyzeGaps`、`explainMatch`、`findAlternatives` 传同一组 grants，结论才一致 |
| `CrossPlanItem` | 联合规划中的一个机会 | `opportunity_id`、`title`、`deadline`、`status`（`planned` / `blocked` / `past_deadline` / `insufficient_data`；后三者小时为 0、不计入负荷；`insufficient_data` = 机会数据不完整、规划时出错，仍列在 `items` 里，`note` 说明缺什么，同时写进 `warnings` 与 `missing_info`）、`route_type`（`RouteType \| null`；非 planned 为 null）、`required_hours`（计入材料复用后：可复用材料只算在 `order` 最靠前的机会上，按 `hours_each` 计，所以承担者的 `required_hours` 可能大于它的 `hours_before_reuse`）、`hours_before_reuse`（不考虑复用时自己需要的小时；**只算所选路线的必需步骤及其未完成的前置步骤**，建议项小时不计入、只写在 `note` 里，见变更记录第二阶段第 2 层）、`hours_saved_by_reuse`（因材料已由更靠前的机会承担而少算的小时，≥ 0；承担者为 0）、`weeks_left`（`number \| null`）、`feasible_alone`（`boolean \| null`，口径见「第二阶段新函数」中 `planAcrossOpportunities`）、`order`（1 起，按截止日期；只是建议）、`note`。非 planned 时三个小时字段都为 0 |
| `MaterialReuse` | 一类材料在多个机会之间的复用情况 | `material_kind`、`reusable`、`opportunity_ids`、`hours_each`（各机会该材料小时数的最大值）、`hours_saved`（reusable 时 = 各机会之和 − `hours_each`；不可复用时为 0）、`note` |
| `WeeklyLoad` | 某一周的负荷（按天分摊） | `week_start`（该周周一）、`days`（该周落在计划窗口里的天数，1–7：第一周从 today 算起，最后一周算到计入负荷的机会中最晚的截止日）、`hours_needed`（各机会每天分摊小时 × 该机会在本周的天数，求和）、`hours_available`（`number \| null`；= `hours_per_week_available × days / 7`，即按该周落在计划窗口内的天数折算后的小时；没填为 null）、`over`（`boolean \| null`；`hours_available` 为 null 时为 null）、`opportunity_ids` |
| `CrossPlan` | `planAcrossOpportunities` 的返回 | `profile_id`、`evaluated_on`（`ISODate \| null`）、`items`（按 `order` 升序）、`weekly_load`、`reuse`、`total_hours`、`total_hours_without_reuse`（两者只算 planned 的机会，差 = 复用省下的小时）、`conflicts`、`warnings`、`missing_info` |
| `CrossPlanOptions` | `planAcrossOpportunities` 的可选末位参数（`extends EvalOptions`） | `today?`；`priorities?: string[]`（学生自己给的优先顺序，只用于冲突说明里的对照，不改变 `order`，也不代表系统建议放弃其他机会）；`materials?: Material[]`（学生已存的申请材料，**页面应把 `loadMaterials(profile_id)` 的结果传进来**；缺省 = 不考虑已有材料；只有 `status: 'ready'` 且 `profile_id` 与档案相同（或没写）的材料生效，规则见「第二阶段新函数」中 `planAcrossOpportunities`） |
| `JournalApplicationStatus` / `EligibilityConfirmation` / `JournalDecision` | Quest Journal 的三项独立状态（学生自己记录，不是系统判断） | `JournalApplicationStatus`：`preparing` / `submitted` / `withdrawn`（学生的申请进度）；`EligibilityConfirmation`：`unconfirmed` / `confirmed` / `rejected`（官方是否确认了资格）；`JournalDecision`：`pending` / `admitted` / `not_admitted`（官方录取结果）。连同 `JournalEntry.participated`，**四项互相独立：提交 ≠ 官方确认资格 ≠ 被录取 ≠ 已参与**，界面分开显示，不能互相推断 |
| `JournalEvent` / `JournalHistoryItem` | Journal 事件与事件记录 | `JournalEvent`（常量 `JOURNAL_EVENTS`）：`added`（创建条目时记录，不改其他字段）/ `submitted`（`application = 'submitted'`，`submitted_on` = 当天）/ `withdrawn`（`application = 'withdrawn'`，`submitted_on` 保留）/ `reopened`（`application` 回到 `'preparing'`，`submitted_on = null`）/ `eligibility_confirmed` / `eligibility_rejected`（`eligibility_confirmation` = `'confirmed'` / `'rejected'`）/ `admitted` / `not_admitted`（`decision`）/ `participated` / `did_not_participate`（`participated` = true / false）；**第三阶段新增更正事件**（撤回记错的记录，`JOURNAL_EVENTS` 末尾追加）：`eligibility_cleared`（`eligibility_confirmation` 回到 `'unconfirmed'`）/ `decision_cleared`（`decision` 回到 `'pending'`）/ `participation_cleared`（`participated` 回到 null），即恢复成 `createJournalEntry` 的初始值，每个只改自己那一项；申请进度的更正用已有的 `reopened`。`JournalHistoryItem` = `{ event, on }`；`on` 可以是过去的日期（补记），不晚于当天由页面限制 |
| `JournalTask` | Journal 里的一条任务 | `id`、`title`、`prep_item_id?`、`done`、`done_on?` |
| `Material`（`MaterialStatus`） | 一份申请材料（单独存放，Journal 条目用 `material_ids` 引用） | `id`（全局唯一）、`profile_id`（属于哪个档案）、`kind`（`MaterialKind`）、`title`、`reusable`、`opportunity_id`（`string \| null`；通用材料为 null）、`prep_item_id?`、`estimated_hours`（`number \| null`）、`status`（`not_started` / `in_progress` / `ready`，常量 `MATERIAL_STATUSES`）。可复用材料被多个条目引用时是同一条记录：改一次状态，所有引用它的条目都看到 |
| `OutcomeFeedback` | 学生自愿记录的主观反馈 | 全部可缺（缺省 / null = 没记）：`discovered_new_opportunity?`、`understood_eligibility?`、`completed_materials?`、`helpful_note?`、`recorded_on?`。是否提交、是否参与以 `JournalEntry` 的 `application` / `participated` 为准，这里不重复。不是系统判断，也不是真实影响的证据 |
| `JournalEntry` | Quest Journal 的一个条目（一个档案 × 一个机会，存在浏览器 localStorage；唯一键 (`profile_id`, `opportunity_id`)） | `id`（全局唯一）、`profile_id`、`opportunity_id`、`added_on`、`application`（`JournalApplicationStatus`）、`submitted_on`（`ISODate \| null`；最近一次提交的日期）、`eligibility_confirmation`（`EligibilityConfirmation`）、`decision`（`JournalDecision`）、`participated`（`boolean \| null`；null = 还没发生 / 没记录）、`history`（`JournalHistoryItem[]`，按记录先后，通常第一项是 `added`；连续重复（与最后一条同一事件、同一天）不追加，中间隔了别的事件则照常追加）、`route_type?`、`tasks`、`material_ids`（引用同一档案的 `Material.id`）、`official_url`（不完成任何任务也能直接去官方申请）、`notes?`、`outcome?` |
| `PlanTrigger` | 触发一次重新规划的原因 | `initial` / `evidence_added` / `evidence_removed` / `evidence_edited` / `profile_edited` / `manual`（常量 `PLAN_TRIGGERS`） |
| `PlanSnapshot`（`PlanSnapshotInputs`） | 一次规划的快照（回放用） | `id`、`profile_id`、`opportunity_id`、`taken_on`、`plan`（当时 `planRoutes` 的完整结果）、`inputs`（`evidence_ids`、`hours_per_week_available`、`budget_usd`、`grade`、`today`、`changed_fields?`：触发原因为 `profile_edited` 时改了哪些档案字段，如 `['grade', 'hours_per_week_available']`，其他情况缺省）、`trigger`、`trigger_detail?`。回放取同一档案、同一机会相邻的两个快照，用 `diffRoutes(before.plan, after.plan)` 得到变化与原因 |
| `SamplePublisher`（`PublisherKind`） | Connect 的示例发布者（虚构账户） | `id`、`name`、`kind`（`research_group` / `student_club` / `nonprofit` / `project_team` / `individual`）、`is_sample: true`、`description?` |
| `ShareSettings` | Talent Board 的按字段授权（学生自己设置，存在浏览器本地） | `profile_id`、`share_handle`（对发布者显示的不透明句柄，如 `share-<uuid>`，不含姓名、档案 id 或其片段；由 `defaultShareSettings` 生成，同一档案保存后保持不变、撤回分享也不换；邀请与屏蔽都按它关联）、`evidence_ids`、`skills`、`share_interests`、`collaboration_note`（`string \| null`）、`updated_on`。默认全部不分享，可随时撤回；联系方式、精确位置、学校名、身份标签、私人材料永不分享 |
| `SharedProfileView` | 发布者能看到的内容（只含已授权字段） | `share_handle`（= `ShareSettings.share_handle`；**不含档案 id**）、`alias`（化名，不是 `display_name`）、`evidence`（只含 `id` / `title` / `kind` / `skills` / `status`）、`skills`、`interests`（`share_interests` 为 false 时为 `[]`）、`collaboration_note`、`is_sample` |
| `Invitation`（`InvitationStatus`） | 示例发布者发给学生的邀请（本地示例，不发生真实联系） | `id`、`publisher_id`、`share_handle`（被邀请学生的 `SharedProfileView.share_handle`；发布者只知道句柄，不知道档案 id，学生自己的浏览器里用 `profileIdForShareHandle` 对回档案）、`opportunity_id`（`string \| null`）、`reasons`（可解释的理由，不含分数或名次）、`status`（`pending` / `declined` / `accepted` / `blocked`）、`is_sample: true`、`sent_on`、`responded_on?` |

第二阶段新增常量：`SOURCE_TIERS`、`MATERIAL_KINDS`、`MATERIAL_STATUSES`、`GAP_CATEGORIES`、`MATCH_REASON_KINDS`、`JOURNAL_EVENTS`、`PLAN_TRIGGERS`（都从 `@/lib/types` 导入；`lib/validation.ts` 里有同名的 `SOURCE_TIERS` / `MATERIAL_KINDS` 校验用常量，页面不要从那里导入）。

### 第四阶段契约新增（2026-11-18；全部向后兼容。引擎已在第 1 层（2026-11-19）实现，规则见本节末尾「第四阶段第 1 层：引擎规则」）

| 类型 / 字段 | 用途 | 说明 |
|---|---|---|
| `RouteType` 追加 `'competition'`（`ROUTE_TYPES` 末尾追加，现为四项） | 新手竞赛路线 | 用户已批准扩大这个已发布的联合类型。`planRoutes` 只在传了 `options.catalog` 且找到合适的已核实竞赛时生成（排在最后，最多一条）。**对 `RouteType` 做穷尽式映射（如 `Record<RouteType, …>`）的代码需要补 `competition`，并保留不认识类型的通用默认文字**（`app/journal/labels.ts`、`app/map/RecommendationReplay.tsx`、`lib/path/shared.ts` 已补，标题 "Beginner competition"） |
| `AlternativeSuggestion.kind` 追加 `'stepping_stone'`、`'remote_option'` | 两类新的替代建议 | 用户已批准扩大。`stepping_stone` = 目录里一条该学生现在能参加、能为目标积累证据的已核实机会，**不是官方前置条件**（界面标 "Evidence-building step — not a prerequisite"）；`remote_option` = 交通受阻时的线上参加途径（界面标 "Online option"），目标自身为 hybrid 时 `opportunity_id` 可指向目标自己，此时文字必须是「向官方确认」。`findAlternatives` 已生成这两类。`AlternativeHint`（`planRoutes` blocked 时的提示）不变 |
| `RouteStep.relation?` / `official?` / `evidence_needed?` | 路线步骤的说明 | 全部可选：`relation?: string \| null`（这一步与目标哪条要求 / 准备项有关，规则生成的一句话）；`official?: RouteStepOfficial \| null`（`official_requirement` / `team_suggestion` / `application_step`，常量 `ROUTE_STEP_OFFICIAL_KINDS`）；`evidence_needed?: EvidenceKind \| MaterialKind \| null`（完成后能记下的证据或材料的**种类代码**，取自准备项的 `material_kind`，没有时取证据种类；不是给学生看的句子，页面显示前查标签表；不产出可记录的东西时为 null）。**缺失 = 未记录**（老快照没有）。`diffRoutes` 不比较这三个字段。`planRoutes` 每一步都填写。第 1 层另加可选 `related_opportunity_id?: string \| null`（competition 路线里「参加 <机会>」那一步指向的已核实机会 id，页面可据此链接到 `/quests/[id]`；其他步骤缺失；`diffRoutes` 照常比较它） |
| `TeamRequirement`；`Opportunity.team_requirement?` | 机会的组队要求 | `team_requirement?: TeamRequirement \| null`；`TeamRequirement` = `{ required: boolean \| null; min_size?: number \| null; max_size?: number \| null; source_text: string \| null }`。缺字段、null 或 `required: null` = 未知（不猜）。`validateOpportunity` 校验：`required` 为 boolean 或 null，`min_size` / `max_size` 为非负整数或 null 且 min ≤ max，`source_text` 为 string 或 null。`analyzeGaps` 读取（规则见本节末尾） |
| `EvalOptions.catalog?` | 机会目录 | 见「① 类型一览」`EvalOptions` 一行。`MatchOptions` / `CrossPlanOptions` 继承 `EvalOptions`，因此也带这个可选字段，但 `findAlternatives` 仍以第三参数 `catalog` 为准，`planAcrossOpportunities` 不读取它（它调用 `planRoutes` 时只传 `today`，所以联合规划不会选中 competition，有测试） |
| `ViewPreference`（`VIEW_PREFERENCES`） | 地图页视图偏好 | `'adventure'`（冒险地图，默认）/ `'classic'`（经典表格）。存取见「浏览器存储」一节的 `loadViewPreference` / `saveViewPreference` |

#### 第四阶段第 1 层：引擎规则（2026-11-19 实现）

**共用筛选 `findEvidenceBuildingCandidates(profile, target, catalog, options?)`**（`lib/match/evidence-building.ts`；competition 路线与 stepping_stone 只从这里取候选）
- 目标「还缺的证据」：① 被 `checkEligibility` 判为 `not_satisfied`、**没有限定 `skill`** 的 `portfolio` 要求（硬性与偏好都算；想要的种类 = 要求的 `evidence_kind`，没限定时任何种类都行）；② 未被证据覆盖、`evidence_kind` 非空或 `material_kind` 为 `portfolio` 的准备项（想要的种类 = `evidence_kind`，`material_kind` 为 portfolio 时加 `portfolio`）。`prerequisite_skill` 不直接对应（说不清一场活动能教会哪项技能）。
- 候选能产出的证据只按类别（`CATEGORY_PRODUCES`）：`hackathon` → project、portfolio；`competition` → competition_result；`project` → project、portfolio。其他类别（research、scholarship、internship、fellowship、summer_program、public_service、other）一律不是候选。
- 候选须同时满足：有非空 id、不是目标自身、id 不重复（重复取第一条）；`source_tier ?? 'official'` 不是 `user_posted`；类别在上表；与目标至少一个共同领域标签（`normalizeTag`）**并且**产出种类能对上至少一条「还缺的证据」——缺一不算；给了 `today` 时截止没过（null / 无法解析保留）；`checkEligibility` 不出错且不是 `not_eligible`。
- 排序：截止日期早的在前（null / 无法解析最后）→ id 字典序。返回每个候选的 `shared_fields`、`eligibility_overall`、`links`（对应目标的哪条要求 / 准备项：先要求、后准备项，各按原顺序）。

**`planRoutes` 的 competition 路线**
- 只在传了 `options.catalog` 时考虑；`blocked` 时不生成任何路线（含 competition）。排在 learning_first / practice_first / community 之后，最多一条，`id` 为 `<机会 id>:competition`，标题 "Beginner competition"。
- 生成条件（全部满足）：候选来自共用筛选且类别为 `hackathon` 或 `competition`；`options.today`、目标 `deadline`、候选 `time_commitment.start_date` 与 `end_date` 都可解析，且 **today ≤ start_date ≤ end_date < 目标截止日期**（已开始的候选不算：start = today 可以，start < today 不行；任一日期不清楚就不生成——无法确认还能参加、能在截止前完成时不给）；候选的 `links` 里有目标的一个**未被证据覆盖的实践类准备项**（口径同 practice_first：`evidence_kind` ∈ project / portfolio / competition_result / work_experience / volunteer_experience）。取候选顺序中第一个满足的候选、它对应的第一个这样的准备项；`competition-<候选 id>` 与某个准备项 id 冲突时跳过这个候选、看下一个。
- 路线 = 其他步骤照旧，被替代的准备项换成「参加 <候选标题>」一步：`id` = `competition-<候选 id>`（与准备项 id 冲突时不生成），`related_opportunity_id` = 候选 id，`prep_item_id` = null，依赖沿用被替代项（原本依赖被替代项的步骤改为依赖这一步），按 practice_first 的方式排序；`hours` = 候选 `hours_per_week × total_weeks`，`cost_usd` = 候选 `cost.fee_usd`；为 null 时按 0 计入并加 warning（"The time needed for <标题> is not stated by its organizer, so this route's total is a minimum." / "The cost of <标题> is not stated by its organizer, so this route's total cost is a minimum."）；候选不是线上且没写明无差旅费时提醒差旅费未计入；候选资格为 unknown、或被替代项是申请必需项时各加一条提醒。
- 这一步的 `description` 固定包含 `This is one way to build evidence. It is not an official requirement of <目标标题>.`，并写明替代了哪个准备项、起止日期、候选记录里的费用与形式（`candidateFactsText`：费用已知写 `Its listed fee is $X.`，未知写 `Its fee is not stated.`；线上写 `It takes place online.`，线下 / 混合写 `It is in person / hybrid (partly in person) in <地点>; travel time and cost are not included.`，未知写 `Its format is not stated.`；只陈述记录，不另做可达性判断）与官网链接；`official` = `team_suggestion`；`relation` = `Builds <种类> evidence in place of the prep item "<准备项标题>". Suggested by our team; not tied to a requirement stated by the organizer.`；`evidence_needed` = 被替代项的种类。
- 合计、`estimated_weeks`、`feasible_by_deadline`、预算与截止提醒走现有逻辑；**例外：候选小时未知时合计只是下限**，按下限算出 `feasible_by_deadline: true` 时改报 `null`（无法判断，与其他信息不足一致，并加 "We can't tell yet if you can finish before the deadline: the time needed for <标题> is not stated by its organizer."），下限都放不下时 `false` 保留；`rationale` 的周数同样写成下限（"…it takes at least N weeks; we can't say how long in total."），不说「约 N 周」。费用未知时照常生成，`feasible_by_deadline` 不受影响，只加「合计费用是下限」的 warning。
- **不传 `options.catalog` 时不生成 competition**，去掉三个说明字段后的结果与 0905b62 逐字相同（`lib/contract-p4.test.ts` 用改动前引擎生成的基线对照；基线按数据指纹记录，**只在记录时的数据快照上运行**，数据变了就跳过、不失败）。任何数据上都成立的性质（传 / 不传 catalog 时非 competition 路线完全相同等）由 `lib/engine-p4.test.ts` 在真实目录上始终检查。

**`RouteStep` 的三个说明字段（`planRoutes` 每一步都填）**
- 准备项：`official` 按顺序判（`prepOfficial`）：① `required_for_application !== true` → `team_suggestion`（即使 `source_text` 以 `Official excerpt:` 开头）；② `source_text` 以 `Official excerpt:` 开头（忽略大小写和前导空白）且引号内的官网原文非空（`lib/source-text.ts` 的 `parseSourceText`）→ `official_requirement`，后面我们自己的核实说明里出现 "team" 等字样不影响；③ 否则 `source_text` 是非空字符串、且不含 "team" 一词或 "not an official"（数据里团队建议写作 "Team suggestion…" / "…not an official application requirement…"）→ `official_requirement`；**其余一律 `team_suggestion`**（判别不了时宁可少标官方）。`relation`：能对上一条官方要求（与 `analyzeGaps` 找「能补上要求的准备项」同口径：技能要求看 `skill`；作品要求看 `skill` 与 `evidence_kind` / `material_kind`）→ `Works toward "<要求标题>", which the organizer lists as a requirement / a plus (not required).`；否则官方准备项 → `Prepares "<准备项标题>", which the organizer lists as needed to apply.`；否则**标为必需且有原文、只因措辞被保守判成 team_suggestion** → `We could not tell whether the organizer requires this. Read the source text and confirm with the organizer.`（不说成团队建议）；否则（`required_for_application` 为 false，或没有原文）→ `Suggested by our team; not tied to a requirement stated by the organizer.`。`description` 的开头与之一致：官方 → `Required to apply.`（其后的 `Source:` 对 ② 只引引号内的官网原文 `Source: "<原文>"`，不带我们的核实说明；其余情况仍原样附 `source_text`）；标为必需但有原文而无法确认 → `Marked as needed to apply in our records, but the source text does not read as an organizer requirement; confirm with the organizer.`；标为必需而没有原文 → `Marked as needed to apply in our records; no source text is recorded, so confirm with the organizer.`；非必需 → `Recommended; can make your application stronger.`（有测试断言同一步的 description 与 relation 不矛盾）。`evidence_needed` = `material_kind ?? evidence_kind ?? null`。
- 「提交申请」：`application_step`、`relation` = `The application itself for <机会标题>.`、`evidence_needed` = null。「找到同伴或导师」：`team_suggestion`、上面的团队建议句子、null。competition 那一步见上。
- 真实目录里，`required_for_application: true` 且以 `Official excerpt:` 开头的准备项，在包含它的路线里对应步骤都是 `official_requirement`（`lib/engine-p4.test.ts` 在真实目录上检查，不写死数量）；地图节点的「Official requirement?」只把引号内的原文显示为主办方原文（`Stated by the organizer — “<原文>”`），我们的核实说明另起一句 `Our note: …`。

**`findAlternatives` 的两类新建议**（结果顺序 next_cycle → same_field → stepping_stone → remote_option；**同一机会只出现一次，优先级 stepping_stone > remote_option > same_field**，被归入新类的机会在 same_field 取前 3 条之前就排除；remote_option 指向目标自身时可与 next_cycle 同时出现。没有出现新类的输入上，next_cycle / same_field 与以前完全相同）
- `stepping_stone`（最多 3 条）：仅当学生受阻、受阻原因里至少有一条「可以改善」——硬性 `prerequisite_skill` / `portfolio` 不满足（fixable）、截止已过、未化解的 `cost` 障碍（费用放不下）——并且**没有任何 permanent 阻断**（高于上限、地区、国籍、身份、档案值缺失等）。只因年级 / 年龄低于下限、时间、交通、设备受阻时不给。候选与顺序来自共用筛选；`eligibility_overall` 不会是 `not_eligible`；`shared_fields` 非空。`reason` = `Taking part in <标题> can give you <种类> evidence for <对应的要求 / 准备项> of <目标标题>. It is also in <共同领域>. <资格一句> This builds evidence; it is not a prerequisite.` **时间规则**：目标截止已过且 `recurring_annually === false` → 不给（不会再办）；目标截止已过、`recurring_annually` 为 true / null / 缺省 → 可以给，`reason` 加 `This round of <目标标题> has closed, so this would be for a future round, not this one.`（null / 缺省再加 `Whether it runs every year is not confirmed — check with the organizer.`），此时不比较候选的结束日期；目标截止未过（或没传 today）且目标截止日期可解析 → 候选 `end_date` 必须可解析且早于目标截止，否则不给；目标没有截止日期时不比较；候选 `start_date` 可解析且早于 today（已经开始）→ 不给，`start_date` 未知时只要它的报名截止没过就可以。`reason` 在资格一句后写出候选的费用与形式（`candidateFactsText`，同 competition）。
- `remote_option`：仅当目标有**未化解的 `transport` 障碍**（引擎把「需自费差旅」记在 transport 障碍里，所以自费差旅造成的费用问题也由它触发；`cost` 障碍本身不触发；资格 `not_eligible` 时不计算障碍，所以不给）。 注意：障碍类型只在 `analyzeReachability` 判为 `reachable === false` 时收集，所以 `reachable` 为 null（信息不足）时既不会因 cost 给 stepping_stone，也不会给 remote_option（不猜）。
  - (a) 目标 `location.format === 'hybrid'` 且截止没过 → 一条指向目标自身：`opportunity_id` = 目标 id，`eligibility_overall` = 目标的资格结论，`shared_fields` 同 next_cycle，`reason` = `Confirm with the organizer whether you can take part online. The official listing marks <标题> as hybrid (partly online, partly in person); it does not tell us whether you could take part fully online.`——不断言可以。**目标为 `in_person` 时不给 (a)，也不提示「也许可以远程」。**
  - (b) 目录里 `location.format === 'online'`、非 `user_posted`、与目标至少一个共同领域标签、给了 `today` 时截止没过、`checkEligibility` 不出错且不是 `not_eligible` 的其他机会（已是 stepping_stone 的除外），最多 3 条，排序 eligible 在 unknown 前 → 共同标签多 → 截止早（null 最后）→ id。(a) 在 (b) 前。

**`analyzeGaps` 的组队要求**
- `team_requirement` 是对象且 `required === true` → `materials` 组末尾加一条（`id` `materials:team_requirement`；`basis` = `{ kind: 'requirement', requirement_id: 'team_requirement', source_text: <官网原文> }`，**没有官网原文时**改为 `{ kind: 'missing_field', field: 'opportunity.team_requirement' }`（不用空字符串冒充原文）；标题带人数范围，如 "Team needed (2–4 people)" / "(exactly 3 people)" / "(at least 2 people)"；`detail` 附官网原文；`action` 为组队并查看官网组队规则；小时 / 费用为 null）。
- `required === null` → `unknown_info` 组里、`missing_info` 各条之前加一条（`id` `unknown_info:team_requirement`；`basis` = `{ kind: 'missing_field', field: 'opportunity.team_requirement' }`；行动为向主办方确认是否要组队、几个人）。
- 条目 `id` 与其他条目冲突时（例如机会里恰好有一条 id 为 `team_requirement` 的要求），沿用 `analyzeGaps` 的去重规则依次加 `#2`、`#3`。
- `required === false`、字段缺失、`team_requirement: null` 或不是对象 → 不加，结果逐字不变。不新增障碍类型，不影响 `eligibility_overall` / `reachable`。

**`diffRoutes` 与 competition 路线**（没有 competition 路线的输入，结果与以前逐字相同，有测试）
- competition 路线新出现：`New Beginner competition route: "<竞赛标题>" in the verified catalog fits this plan and takes the place of "<被替代的准备项>". It is one way to build evidence, not an official requirement.`
- competition 路线消失：被替代的准备项（learning_first 里有、competition 路线里没有的那一项）在新计划里已被证据跳过 → 说明是新证据覆盖了那一步（附跳过原因）；那一项已不在新计划里 → 说明它已不在机会的准备项里；看不出来时用 `The Beginner competition route is gone: no competition in the verified catalog fits this plan any more (the step it replaced may now be covered, or the competition may have started or closed).`——不编原因。
- 两边都有 competition 路线但竞赛换了一场：竞赛那一步（带 `related_opportunity_id`）的新增 / 移除说成「另一场竞赛现在适用」/「那场竞赛不再适用（可能已开始或关闭，或目录变了）」，不说成「机会的准备项更新了」。

**真实数据上的结果（截至 2026-11-19 的数据，仅供参考；测试不写死这些条数，数据由队友 A 继续更新）**（4 个示例档案 × 12 条机会，today = 2026-11-19）：competition 0 条（唯一的 hackathon `mlh-open-source-week-2026` 领域为 software_development / open_source，与其他 11 条都没有交集）；stepping_stone 0 条（同一原因：目录里没有能对上的候选）；remote_option 2 条——`sample-leo` 与 `sample-noor` 在 `dan-herbatschek-fellowship-2027`（hybrid，二人交通受限）上的 (a)「向官方确认」；没有 (b)。现有 12 条机会都没有 `team_requirement`，`analyzeGaps` 结果不变。这三类在虚构数据上都有测试证明能生成。**2026-11-19 更新**：队友 A 把 `dan-herbatschek-fellowship-2027` 的 `location.format` 由 hybrid 改为 unknown（官网两页都没有写参与形式）之后，remote_option 在真实数据上也是 0 条；可达性为 0 对可达、30 对无法判断、18 对不可达。**同日再更新**：队友 A 新增 `hackrare-2027`（hackathon，领域 biomedical_research / life_sciences，2027-02-27 至 02-28，线下，Cambridge MA）后目录为 13 条：competition 1 条（`sample-noor` × `rutgers-newark-summer-research-2027`，候选的小时数官网未写，`feasible_by_deadline` 为 null 并带提醒）；stepping_stone、remote_option 仍为 0；可达性为 0 / 30 / 22（共 52 对）。

**领域标签的比较**：`Opportunity.fields` 与档案的 `interests` 比较时一律用 `lib/tags.ts` 的 `normalizeTag`（去首尾空格、转小写，连续的空白 / 下划线 / 连字符合并成一个下划线，所以 `Data-Science`、`data science`、`data_science` 视为同一标签）；页面做领域筛选、兴趣匹配时也必须用它（或 `normalizedTagSet` / `sharedTags`），不要自己写 `===`。归一化只用于比较，给学生看的标签保留数据原本的写法。数据里推荐统一写成小写加下划线。

---

## ② 十个共享函数（第一阶段六个 + 第二阶段四个）

全部是 `lib/` 下的**纯函数**：确定性、无 IO、不读 localStorage、不调 AI。AI 不参与资格判断、路线规划和求解。

| 函数 | 位置 | 签名 | 状态 |
|---|---|---|---|
| `checkEligibility` | `lib/eligibility` | `(profile: StudentProfile, opp: Opportunity, options?: EvalOptions) => EligibilityResult` | 已实现 |
| `analyzeReachability` | `lib/reachability` | `(profile: StudentProfile, opp: Opportunity, grants: ResourceGrant[], options?: EvalOptions) => ReachabilityResult` | 已实现 |
| `planRoutes` | `lib/path` | `(profile: StudentProfile, opp: Opportunity, options?: EvalOptions) => PlanResult` | 已实现 |
| `diffRoutes` | `lib/path` | `(before: PlanResult, after: PlanResult) => RouteDiff` | 已实现 |
| `solveJoint` | `lib/joint`（主办方端与 Connect 负责人） | `(scenario: Scenario, options?: SolveOptions) => JointResult` | 已实现（精确搜索，含撤回 / 权衡模式 / 公平底线，见「联合求解模型」） |
| `verifyPlan` | `lib/joint`（主办方端与 Connect 负责人） | `(scenario: Scenario, plan: JointPlan, options?: VerifyOptions) => VerifyResult` | 已实现（独立复核，不 import 求解器；含第 3 层的 `revocation` / `fairness` 检查） |
| `analyzeGaps` | `lib/gap`（第二阶段） | `(profile: StudentProfile, opp: Opportunity, grants: ResourceGrant[], options?: EvalOptions) => GapAnalysis` | 已实现（第二阶段第 1 层） |
| `findAlternatives` | `lib/match`（第二阶段） | `(profile: StudentProfile, opp: Opportunity, catalog: Opportunity[], options?: MatchOptions) => AlternativeSuggestion[]` | 已实现（第二阶段第 1 层；第四参数由 `EvalOptions` 扩展为 `MatchOptions`，向后兼容） |
| `planAcrossOpportunities` | `lib/planner`（第二阶段） | `(profile: StudentProfile, opps: Opportunity[], options?: CrossPlanOptions) => CrossPlan` | 已实现（第二阶段第 2 层；`CrossPlanOptions` 新增可选 `materials`，向后兼容） |
| `explainMatch` | `lib/match`（第二阶段） | `(profile: StudentProfile, opp: Opportunity, options?: MatchOptions) => MatchExplanation` | 已实现（第二阶段第 2 层） |

第 3 层新增（不属于上表的共享函数）：`compareBaselines`（`lib/joint/baselines.ts`）`(scenario: Scenario, options?: SolveOptions) => BaselineComparison`，已实现（A / B / C / D / joint 五行；D 在 `lib/joint/baseline-d.ts`），规则见「联合求解模型」第 10 条。`solveJoint` 的撤回、权衡模式、公平底线与新目标顺序均已实现。

`VerifyOptions = { mode?: 'protect' | 'tradeoff'; loss_cap?: number; assume_approved_intervention_ids?: string[]; required_intervention_ids?: string[]; min_gain?: number; fairness_floors?: FairnessFloor[] }`（字段类型沿用 `SolveOptions`）。**第三参数确定保留，为可选**：复核损失 `L` 时需要知道模式与损失上限。不传（或不给 `mode`）按 protect 处理，即损失 `L` 必须为 0；`mode: 'tradeoff'` 时 `L ≤ loss_cap` 才算通过；`mode: 'tradeoff'` 但没给 `loss_cap` 时 `verifyPlan` 判为不通过（与 `solveJoint` 在同样输入下返回 `UNSUPPORTED_INPUT` 一致）。

导入：`import { checkEligibility } from '@/lib/eligibility'`，类型 `import type { Opportunity } from '@/lib/types'`；第二阶段：`import { analyzeGaps } from '@/lib/gap'`、`import { explainMatch, findAlternatives } from '@/lib/match'`、`import { planAcrossOpportunities } from '@/lib/planner'`。

第二阶段的辅助纯函数（不属于上表的共享函数，页面可以直接用）：
- `lib/tags.ts`：`normalizeTag(s: string): string`（`' Data-Science '` → `'data_science'`）；`normalizedTagSet(tags: readonly unknown[]): Set<string>`（跳过非字符串与归一化后为空的项）；`sharedTags(tags: readonly string[], against: ReadonlySet<string>): string[]`（`tags` 中归一化后在 `against` 里的项，保留原写法与顺序，归一化后重复的只留第一个）。
- `lib/journal.ts`：`isJournalEvent(v: unknown): v is JournalEvent`；`applyJournalEvent(entry: JournalEntry, event: JournalEvent, on: ISODate): JournalEntry`（返回新对象，按 `JournalEvent` 更新对应字段并追加 `history`，与 `history` 最后一条相同（同一事件、同一天）时不重复追加，中间隔了别的事件则照常追加；页面一般不直接调用，用 `recordJournalEvent`）；`journalHeadline(entry: JournalEntry): string`（列表用的一句英文摘要，由四项派生，只说学生记录了什么）；第三阶段新增 `sortJournalHistory(history): JournalHistoryItem[]`（按日期排序、同一天保持记录先后，返回新数组，显示 history 时用）与 `resolveRecordDate(input: string | null | undefined, today: ISODate): ISODate`（页面「记录日期」输入的取值：合法且不晚于 `today` 原样返回，空 / 非法 / 晚于 `today` 返回 `today`；不读系统时钟）。
**现有参数不会删改；如需扩展，只在末位新增可选参数（向后兼容，见文末「变更记录」），其余只换实现**。第一阶段的六个共享函数都已是真实实现；第二阶段的四个函数都已是完整实现（`analyzeGaps`、`findAlternatives` 在第 1 层，`planAcrossOpportunities`、`explainMatch` 在第 2 层），签名与返回类型与示例版本相同。

### 第二阶段新函数：规则（四个函数均为完整实现，各自附「仍然不做」）

四个函数都是纯函数：只读传入的参数，日期只来自 `options.today`（不读系统时钟），无随机、无 IO、不调 AI，**永不抛异常**（数据不完整时返回「信息不足」形式的结果），不修改输入；都不读取 `school_name`、`display_name`（只改这两项，结果完全不变，有对照测试 `lib/fairness-p2.test.ts`）。它们不编造：只整理已有引擎（`checkEligibility` / `analyzeReachability` / `planRoutes`）的结论。

**`analyzeGaps`**（`lib/gap/index.ts`，完整实现）
- 内部只调用一次 `analyzeReachability(profile, opp, grants, options)`（它内部调用 `checkEligibility`），按它的结论归类，不发明新规则；`eligibility_overall` 与 `reachable` 直接取它的结果。
- **资格项**（按 `opp.requirements` 顺序）：
  - `not_satisfied` 的 `prerequisite_skill` → `knowledge_or_experience`；`not_satisfied` 的 `portfolio` → `materials`。硬性与偏好都列，`detail` 写明是否影响资格；`improvable: true`，`estimated_hours` / `estimated_cost_usd` 为 null（小时已算在对应准备项那一条里，避免重复计）。
    - 行动：机会里有**尚未覆盖**（在 `readiness_gaps` 里）的准备项能补上它时，指向第一个这样的准备项，并在行动文字里写出它的小时与费用。技能：准备项的 `skill` 相同（去首尾空格、不区分大小写）。作品：要求规定了 `skill` 时准备项的 `skill` 也要相同；规定了 `evidence_kind` 时准备项的 `evidence_kind` 相同，或要求为 `portfolio` 而准备项 `material_kind` 为 `portfolio`；没规定 `evidence_kind` 时准备项有 `evidence_kind` 或 `material_kind` 为 `portfolio` 即可。
    - 没有这样的准备项时如实说「这个机会的准备清单里没有对应项」，说明需要相应技能 / 作品，已有的话去 Skill Passport 补充。
    - 技能要求高于 `beginner` 时，只提示在 Skill Passport 更新技能等级（证据只对 `beginner` 要求有效，与 `checkEligibility` 一致）。
  - 其余**硬性**且 `not_satisfied` 的要求（实际只可能是 `grade` / `age` / `region` / `citizenship` / `status`，`manual` 永远是 unknown）→ `unchangeable_eligibility`：`improvable: false`、**`action: null`**。`grade` / `age` 低于下限时 `detail` 写明「现在不满足，可能随升年级 / 年龄增长而满足，届时按官网当时的要求重新确认」；高于上限、`region`、`citizenship`、`status` 只给原因与官网原文。「低于下限」的口径见下文「年龄 / 年级『低于下限』的共同口径」（与 `findAlternatives` 共用同一函数）。
  - **偏好**（`hard: false`）且 `not_satisfied` 的 `grade` / `age` / `region` / `citizenship` / `status`：刻意不列——不影响资格，学生也无法通过行动改变，列出来只会制造焦虑。
  - status 为 `unknown`（硬性与偏好都列，含 `manual`）→ `unknown_info`，`detail` 带官网原文并说明是否影响资格，行动为该项的 `confirm_with_official`（没有时用官网原文生成一句「向主办方确认」）。
- **准备差距**（`readiness_gaps`，按 `opp.preparation` 顺序）：准备项有 `material_kind` → `materials`，否则 → `knowledge_or_experience`。`detail` = 差距原因 + 「申请必需 / 建议但非必需」。行动写出要做哪个准备项、估计小时与费用、它产出哪种材料（或培养哪项技能）、完成后在 Skill Passport 记录哪种证据（`evidence_kind`）并关联到这个准备项；前置依赖中也未覆盖的，点明先做哪几个；**与本项成环的依赖**（对方也直接或间接依赖本项，如 A 依赖 B、B 依赖 A）不提示先后，改为一句中性说明：这几项在机会数据里互相依赖，顺序请按官网或向主办方确认。`estimated_hours` / `estimated_cost_usd` 取准备项的估计（负数按 0，非有限数为 null）。
- **障碍**：只列未被 approved grant 化解的（`resolved: false`），按 `BARRIER_TYPES` 顺序，同类保持原顺序，归入 `time_and_cost`；已化解的不列，只在 `summary` 里说有几条已被生效的支持化解。
  - 标题带缺口数值：time 写每周缺几小时，cost 写差多少美元，device 写缺哪种设备。`estimated_hours` = time 障碍的每周缺口小时，`estimated_cost_usd` = cost 障碍的缺口美元，其他为 null。
  - **报名费未知（`fee_usd: null`）时 cost 的数字**：统一为「缺口 − 已批准且有金额的减免」（与引擎 `description` 里「至少还差」同一口径），标题、行动、`estimated_cost_usd` 都用这个数，并都写成 `at least $X`。报名费已知时用引擎的缺口（与 `description` 一致）；已有生效的减免但不足时，行动里另注明已被抵掉多少、还剩多少。
  - 障碍有 `pending_grant_ids` 时，**按引擎口径判断**：把这条障碍 `pending_grant_ids` 里的 pending grant 当作 approved，再调用一次 `analyzeReachability`，按「同类型 + 同设备 + 同类内序号」找到同一条障碍（已批准的支持照常计入），三种措辞：
    - 变为 resolved → 「获批后会化解」；
    - 仍未化解，但剩余缺口（缺口 − 已生效支持可抵的量，算法同引擎：cost = 有金额的减免之和 + 有无金额减免时的官方费用，报名费未知时只算有金额的；time = `time_support` 小时之和）变小 → 「只能化解一部分」，并写出剩余数值（cost 为美元，报名费未知时写 `at least`；time 为每周小时）；
    - 剩余缺口不变 → 「即使获批也不会减少这个缺口」，如实说明原因（如无金额的减免只抵一次官方费用、已被计入），并给出无 pending 时的建议，不说「覆盖一部分」。
    - 报名费未知且获批后那条 cost 障碍不再出现（可算出的缺口被抵掉）→ 「能抵掉可算出的缺口，但官方费用不清楚，总额可能仍超出」。
    - 任何情况下都写明有几条待批准的支持，并说明**尚未生效（pending ≠ approved）**、可向主办方确认进度。
  - 没有 pending 时：建议可以向主办方询问的支持类型（time：多挤出的每周小时数或时间支持；cost：费用减免 / 资助；transport：线上参与、更近的会场或交通支持；device：向主办方、学校或图书馆借用该设备），并明说对方不一定提供。
  - 已过截止日期（time 障碍且 `shortfall` 为 null）：`improvable: false`、`action: null`，`detail` = 引擎原文 + 一句指向替代机会（不重复引擎原文里的「下一届」）；`opp.recurring_annually === false` 时这一句不提下一届，只说不是每年举办、看同领域机会。
- **`missing_info`**：每个字段各一条 `unknown_info`（`basis.kind = 'missing_field'`，`basis.field` 保留内部字段名），不合并：`profile.*` → 「在 Skill Passport 填写 <可读名称>」；`opportunity.*` → 「向主办方或在官网确认 <可读名称>」并说明影响哪一项判断；`options.today` → 没传时说明页面没有传入今天的日期，传了但无法解析（如 `'not-a-date'`）时写「缺失或无法读取」（不说「没有传」）；都说明没有猜，建议重新加载页面或自己查看官网截止日期。可读名称与影响项见代码中的 `FIELD_INFO`，未列出的字段用最后一段字段名兜底；面向学生的文字不出现内部字段名。
- **档案数据损坏**（字段有值但类型不对；没填 = null / 缺省不算）：**先于引擎检查**，有就不调用引擎，每个字段一条 `unknown_info`（标题「Unclear in your profile」，行动是在 Skill Passport 更正该字段），同时列出机会的结构问题，**不逐条重试官方要求**（不把档案的问题归咎于机会数据）。检查项：`grade` / `age` / `budget_usd` / `hours_per_week_available` 为有限数；`skills` 为对象数组且每项 `name` 为字符串、`level` 为合法等级；`citizenships` / `statuses` / `devices` 为字符串数组；`region` 为对象且 `country` / `state` 为字符串（或没填）；`transport` 为对象且 `level` 合法；`evidence` 为数组且每条的 `id` / `title` / `kind` / `status` 为字符串、`skills` / `prep_item_ids` 为字符串数组（或没填）。
- **档案没问题、但引擎因数据不完整抛错时**：不猜，逐字段诊断，每个问题一条 `unknown_info`：机会的 `requirements` 不是数组，`cost` / `location` / `time_commitment` 不是对象；逐条单独试官方要求，读不了的那条单独列出（`id` 为 `unknown_info:opportunity.requirements.<要求 id 或 #序号>`，带官网原文）。诊断不出任何问题（或诊断本身出错）时，退回一条笼统的 `unknown_info`（`basis.field = 'opportunity'`）。以上两种情况 `eligibility_overall = 'unknown'`、`reachable = null`，`summary` 说明信息不完整、列了几条；问题全在档案里时请学生在 Skill Passport 更正，否则请查看官网。
- **排序与 `id`**：`items` 按 `GAP_CATEGORIES` 分组，组内按上述原顺序（资格项 → 准备差距 → 障碍 → `missing_info`）。`id = <category>:<依据 id>`（资格项为要求 id，准备差距为准备项 id，障碍为障碍类型，缺失字段为字段名）；设备障碍为 `time_and_cost:device:<设备>`（设备与引擎生成设备障碍的方式一致：按 `required_devices` 顺序、档案 `devices` 里没有的每一项；`devices` 不是字符串数组时走上面的档案损坏分支；数量对不上时为 `time_and_cost:device`）；重复时依次加 `#2`、`#3`，保证结果内唯一且稳定。
- **`summary`**：一两句英文——总条数与各类条数；当前不满足的硬性限制（列出名称，说明这一届无法申请）；还需补填 / 确认的未知信息条数；已被生效支持化解的障碍条数；可达时注明「可达 ≠ 录取」，不可达且没有硬性限制时说明目前不可达，`reachable` 为 null 时说明还无法判断。不出现分数，不暗示录取。

**`findAlternatives`**（`lib/match/index.ts`、`lib/match/block.ts`，完整实现）
- 只从传入的 `catalog` 里找，不编造机会；**不把任何候选说成目标机会的官方前置条件或跳板**（第四阶段的 `stepping_stone` 只说「能积累证据」，`reason` 固定写明不是前置条件），`reason` 不出现分数、名次或录取可能性。
- 第四参数为 `MatchOptions`：`today?` 与 `grants?`（缺省 `[]`，与 `analyzeGaps` / `explainMatch` 的 grants 同义）。grants 只经由 `analyzeReachability` 起作用：用于判断 `not_reachable`，也用于候选机会的可达性（排序与 `reason`）。引擎本身只认与该学生、该机会匹配的 approved grant（pending、别的学生、别的机会、缺 `opportunity_id` 的都不生效）。`too_little_time` 来自 `planRoutes`，与 grants 无关。
- **先判断学生在 `opp` 上受阻的原因**（可多个；`today` 只取 `options.today`）：
  - `eligibility_block`：`checkEligibility` 总体为 `not_eligible`。每条硬性 `not_satisfied` 的要求按 `lib/match/block.ts` 的 `blockNature` 分为 **improvable**（`grade` / `age` 「低于下限」，口径见下文「年龄 / 年级『低于下限』的共同口径」）、**fixable**（`prerequisite_skill`、`portfolio`：学生可以自己补上，补上后这一届就能申请）、**permanent**（其余：高于 `max`、到参考日会超过 `max`、档案值缺失、区间无效、`region`、`citizenship`、`status` 等）。
  - `past_deadline`：给了 `today`，且 `opp.deadline` 可解析并早于 `today`。
  - `not_reachable`：资格不是 `not_eligible`，且 `analyzeReachability(profile, opp, grants, options)` 的 `reachable` 为 false、有未化解的障碍（「已过截止日期」那条不算，它已由 `past_deadline` 表示）。
  - `too_little_time`：资格不是 `not_eligible`、截止没过，`planRoutes` 返回 `status: 'routes'` 且每条路线的 `feasible_by_deadline === false`。
  - 判断某一类原因时出错，视为该原因不存在。**四种都没有 → 学生没有受阻，返回 `[]`**（不在学生没问题时推销别的机会）。
- **`next_cycle`**（最多一条，排在最前；`opportunity_id` = 原机会 id，`eligibility_overall: null`，`shared_fields` = 原机会 `fields` 按 `normalizeTag` 去重）：
  - `opp.recurring_annually === false` 时不给。
  - 有任何 **permanent** 阻断时不给（下一届同样不符合）。
  - 否则满足其一才给：`past_deadline`；或至少一条 **improvable** 阻断；或（前两者都没有时）`too_little_time`。**只有 fixable 阻断时不给**（补上就能申请这一届）。
  - `reason` 如实写出是哪一种（截止已过 / 年级或年龄暂时不够 / 每条路线都来不及），有 fixable 阻断时一并说明还要补哪几项；不承诺下一届能申请，提醒届时按官网最新要求确认。
  - `recurring_annually` 为 `null` / 缺省时**也给**，`reason` 注明「是否每年举办未确认，请向主办方确认」。
- **`same_field`**（最多 3 条，仅在学生受阻时给）：候选 = `catalog` 中满足以下全部条件的机会——`id` 非空、不是 `opp.id`、`id` 不重复（重复只取第一条）；与 `opp.fields` 至少一个共同标签（按 `normalizeTag` 比较；`shared_fields` 用候选原本的写法并去重）；给了 `today` 时截止日期没过（`null` = 滚动招生、无法解析的都保留；没给 `today` 时不按截止日期过滤）；`analyzeReachability(profile, 候选, grants, options)` 不出错且资格不是 `not_eligible`（出错 = 数据不完整，跳过）。`opp.fields` 为空时没有 `same_field`。
  - 排序键依次为：`source_tier === 'user_posted'` 的排在所有其他候选之后 → 资格 `eligible` 在 `unknown` 前 → （**仅当受阻原因含 `not_reachable`**）`reachable` true < null < false → 共同标签数多的在前 → 截止日期早的在前（null / 无法解析的最后）→ `id` 字典序。
  - `reason` 的组成：「另一个同属 <共同领域> 的机会」；资格结论（符合可检查的硬性要求 / 列出待向官方确认的硬性要求）；现实条件一句话（看起来走得通但与录取无关 / 信息不足无法判断 / 也有未化解的障碍：列出哪几类）；`user_posted` 注明是示例发布、未经官网核实。
- 结果顺序：`next_cycle` 在前，其后 `same_field`；第四阶段起再接 `stepping_stone`、`remote_option`（规则与去重见「第四阶段第 1 层：引擎规则」）。

**`checkEligibility` 的年龄规则（第三阶段起含可选的 `birth_date`）**——所有判断年龄要求的地方都从统一入口 `lib/eligibility/age.ts` 取年龄（`exactAgeOnReference`、`ageRangeOn`）
- 参考日 R = `as_of ?? opp.deadline`；两者都没有时用 `options.today`。
- **有可用的 `birth_date`**（合法 `YYYY-MM-DD`；给了 `today` 时不晚于 today）且能算出 R 当天的年龄 → 用确切年龄（`ageOn(birth_date, R)`），直接 satisfied / not_satisfied，不再给范围；R 来自 `as_of` / `deadline` 时不需要 `today`。`used_profile_fields` 为 `['birth_date']`。
- 年龄按日历年月日算整岁；**2 月 29 日出生者在非闰年按 3 月 1 日满岁**。`ageOn(birthDate, onDate): number \| null`（`lib/eligibility/dates.ts`，也从 `lib/eligibility` 导出）：日期非法、出生日期晚于 onDate → null。
- 有 `birth_date` 但没有任何参考日（R 与 `today` 都没有）→ 与没有 `today` 时的旧行为一致（有 `age` 就用当前年龄，否则 unknown），不读系统时钟。
- `birth_date` 与 `age` 矛盾（按 `today` 由出生日期算出的年龄 ≠ `age`）→ 以 `birth_date` 为准，并在该条的 `explanation` 里写明不一致（不新增返回字段）；页面表单也会提示。
- `birth_date` 非法或晚于 today → 不使用，按 `age` 判断，`explanation` 末尾说明出生日期没有被使用。
- **没有 `birth_date`（缺省或 null）→ 与第一阶段完全相同**：由当前年龄推出 R 当天可能的年龄（R 不是今天且不是整年时有两个可能值），全满足 / 全不满足 / 混合 → satisfied / not_satisfied / unknown。
- `validateProfile(value, options?)`：`birth_date` 缺省 / null / 合法日期都通过；非法格式报错；传了 `options.today` 时晚于 today 报错（不传不查）。`lib/store.ts` 读 / 更新档案时把非法的 `birth_date` 改为 null（只丢这个值，不丢档案）。`buildSharedProfileView` 不含 `birth_date` 与 `age`（有测试）。

**年龄 / 年级「低于下限」的共同口径**（`lib/requirement-timing.ts` 的 `belowMinimumLater`，`analyzeGaps` 的「以后可能满足」说明与 `findAlternatives` 的 improvable 共用，结论一致）
- 只有同时满足才算「会随时间改善」：要求是 `grade` / `age`，`min` 是数字，`max` 缺省或 `max ≥ min`；`grade`：档案年级 < `min`；`age`：在参考日（`as_of ?? deadline`）当天可能的年龄（与 `checkEligibility` 同一入口；有可用的 `birth_date` 时只有一个确切值，档案 `age` 可以没填；生日未知时可能有两个）**全部** < `min`（参考日缺省时用当前年龄）。
- 其他情况（高于上限、现在低于下限但到参考日会超过上限、档案值缺失、区间无效）都不算。
- `planRoutes`（`lib/path/plan.ts`）：档案有可用的 `birth_date` 时，年龄走向用同一个 `belowMinimumLater`，与此一致；**没有 `birth_date` 时仍用档案里的当前年龄**（刻意保留，保证行为不变），与此在「现在低于下限、到参考日会超过上限」这类边界上可能不同（`planRoutes` 的 `alternatives` 可能仍有下一届提示）；`grade` 的规则相同。

**`planAcrossOpportunities`**（`lib/planner/index.ts`，完整实现）
- 只把数字摆出来，**不替学生决定放弃哪个机会**，不给分数或排名。
- 机会去重（同 id 只取第一条；非对象 / 无 id 的跳过并写进 `warnings`）；每个机会调用 `planRoutes`：
  - `blocked` → `status: 'blocked'`、小时为 0、`route_type: null`，`note` 用 `planRoutes` 的第一条原因；
  - 否则按 `today` 截止已过 → `past_deadline`、小时为 0、`route_type: null`、`feasible_alone: false`；
  - `planRoutes` 因数据不完整出错 → `status: 'insufficient_data'`（小时为 0、`route_type: null`、`feasible_alone: null`，`note` 说明缺什么），**仍列在 `items` 里**，同时写进 `warnings` 与 `missing_info`（`opportunity.<id>`）；
  - 否则 `planned`，按下一条选路线、算必需小时。
- **路线选择与必需小时**（`RouteStep` 上没有「建议 / 可选」字段，用 `step.prep_item_id` 找回 `PrepItem.required_for_application` 区分）：
  - 「已完成」的步骤 = `skipped`（证据覆盖）或被 `options.materials` 里的就绪材料覆盖（见下文「已有材料」）。
  - 必需步骤 = 从 `required_for_application === true` 的未完成步骤出发，沿 `depends_on` 追到的未完成前置步骤（已完成的不再往前追，与 `requiredPrepClosure` 同一口径）+ 路线固定步骤（社区路线的 `find-partner` 2h、`submit-application` 0h；不沿 `submit-application` 的依赖追）。`prep_item_id` 找不到对应准备项的步骤按必需算（不确定时不少算）。
  - 建议项 = 其余未完成的步骤：小时**不计入**负荷，在 `note` 里如实写出（"Plus N optional hours of suggested prep, not counted here."）。
  - 在 `planRoutes` 的路线里选一条：先看 `feasible_by_deadline === true` 的（`planRoutes` 自己的判断，按含建议项的总小时），其中取必需小时最少的；没有可行的就在全部路线里取必需小时最少的；并列按 `planRoutes` 原顺序。`route_type` 即所选路线的类型。
  - `hours_before_reuse` = 所选路线的必需小时。
- **依赖链**：在所选路线的必需步骤里求最长依赖链；链上至少两个有小时的步骤、且链的小时 > H × D / 7（与 `feasible_alone` 同一口径）时，在 `note` 与 `warnings` 里说明「光是这条必须按顺序做的链就放不下」。这条提醒只会和 `feasible_alone === false` 同时出现（截止当天 `feasible_alone` 为 null，也可能出现）。不逐步排日程。
- **已有材料**（`options.materials`，缺省 = 不考虑）：只有 `status: 'ready'` 且 `profile_id` 与档案相同（或没写）的材料生效；`kind` 与步骤准备项的 `material_kind` 相同，并且满足其一：材料是通用的（`reusable: true`）且准备项标明可复用（`reusable_across_opportunities === true`）——准备项要求针对性准备（false / 未标明）时通用材料不抵消；或材料针对的就是这个机会（`opportunity_id` 相同，若带 `prep_item_id` 还须与准备项 id 相同）。被覆盖的步骤小时计 0（视同已完成），`note` 里说明 "already prepared"；这类步骤不再进入材料复用统计。
- `order`：按截止日期升序，无截止日期（或无法解析）的排最后，同日期按输入顺序；`items` 按 `order` 排列。
- **材料复用**：只看所选路线里计入必需小时、且对应准备项 `material_kind` 非空的步骤。`reusable_across_opportunities === true` 的同类材料被 ≥ 2 个机会用到 → 一条 `reusable: true`，`hours_each` = 各机会该材料小时的最大值，`hours_saved` = 各机会之和 − `hours_each`；这份材料只算在 `order` 最靠前的机会上（按 `hours_each` 计，所以它的 `required_hours` 可能大于 `hours_before_reuse`），其他机会的 `required_hours` 减去自己那份，并把这份计入 `hours_saved_by_reuse`，这些非承担者的 `note` 里写明 "<材料> hours are counted under "<承担者标题>" (prepared once, reused here)."。其余（不可复用 / 未标明）的同类材料被 ≥ 2 个机会用到 → 一条 `reusable: false`、`hours_saved: 0` 的说明。
- `weekly_load`（**按天分摊**，需要 `options.today`）：设 H = `profile.hours_per_week_available`。
  - 每个 planned 且 `required_hours > 0` 的机会：D = today（含）到截止日（含）的天数，每天分摊 = `required_hours / D`；它在某周的小时 = 每天分摊 × 它落在该周的天数；各机会按周一对齐求和得到 `hours_needed`。
  - 计划窗口 = today（含）到计入负荷的机会中最晚的截止日（含）；`days` = 该周落在窗口里的天数（1–7）；`hours_available = H × days / 7`；`over = hours_needed > hours_available`（H 没填时两者为 null，并写进 `missing_info` 的 `profile.hours_per_week_available`）。没有任何机会投入的周不列出。
  - 没有截止日期（或无法解析）的 planned 机会不进 `weekly_load`，写进 `missing_info`（`opportunity.<id>.deadline`）。
  - `over: true` 的周生成一条 `conflicts`；给了 `options.priorities` 时再说明「这一周只保留其中前几个优先项时需要多少小时」：直接点出机会标题，每种保留方式都在保留的子集里重算材料复用（不沿用全量计划的承担者归属）；一个都放不下时说「即使只留 "Y" 也需要约 N 小时」。只做对照，不替学生取舍。
- **优先顺序的整体对照**（给了 `priorities`、有超出的周、H 已填时）：k 从「有截止日期的 planned 机会数 − 1」（不超过其中优先项的个数）递减到 1，只保留前 k 个优先项重新算复用与每周负荷，取第一个让所有周都不超的 k；都不行就说明「即使只保留第一个」也有几周超出。放在 `conflicts` 末尾，措辞是对照、不建议放弃。`priorities` 里不是本次机会 id 的项忽略并写一条 `warning`。
- **参与期**（`time_commitment.start_date` / `end_date` / `hours_per_week` 都有效的 planned 机会；数据缺失就不判断）：≥ 2 个机会参与期重叠、合计每周小时 > H → 每个重叠区间一条 `warning`；某机会的准备期（today 到截止日）与另一个机会的参与期重叠 → 一条 `warning`，说明那段时间每周大约还剩几小时可用于准备。有 today 时只看 today 及以后。参与期小时**不计入** `weekly_load`（它只算准备）。
- `feasible_alone`（planned 时）= `hours_before_reuse ≤ H × D / 7`（不考虑复用；D 同上；不抄 `feasible_by_deadline`）；today、截止日期或 H 缺失时为 null。**截止日就是 today（D = 1）时为 null**（2026-11-19 起）：截止的具体时刻和时区不知道，无法判断是否还来得及，不按「还剩 1 天」算；该条目的 `note` 与计划的 `warnings`（`"<标题>": <提醒>`）里加 "The deadline is today. We can't tell whether there is still time: check the exact closing time and time zone on the official page."（与 `planRoutes`、`analyzeReachability` 同一句）。截止当天的 `weekly_load` 仍按 1 天摊开，`over` 照算。除截止当天外，只有一个机会时，某周 `over` 为 true ⇔ 该机会 `feasible_alone` 为 false，两者一致。**注意**：第一阶段 `planRoutes` 的 `Route.feasible_by_deadline` 按「today 到截止日的天数差」（不含 today 当天）且含建议项计，两者可能不同；**联合规划页以 `feasible_alone` 为准**。
- `total_hours` / `total_hours_without_reuse` 只算 planned 的机会。
- 仍然不做：不逐步排日程（每周负荷是按天平均摊开的估计），不考虑考试周、节假日等个人日历；材料复用只按 `material_kind` 粗分（同类即视为同一份），不看内容是否真能通用；不判断材料质量（学生标记 ready 就按已完成算）；不替学生取舍、不给分数或排名（`order` 只按截止日期，优先项只用于对照）。

**`explainMatch`**（`lib/match/explain.ts`，从 `lib/match` 导出；完整实现）
- 只整理已有引擎的结论，不另写判断：`r = analyzeReachability(profile, opp, options.grants ?? [], { today })`（内部调用 `checkEligibility`），`eligibility_overall` 与 `reachable` 直接取 `r`。引擎只认与该学生、该机会匹配的 approved grant——**与 `analyzeGaps` / `findAlternatives` 传同一组 grants 时三者结论一致**。
- 理由按 `MATCH_REASON_KINDS` 顺序输出，**每个种类最多一条，没有可说的种类不输出（条数不固定）**：
  - `interest`：`profile.interests ∩ opp.fields`（按 `normalizeTag` 比较；`shared_interests` 保留机会里的原顺序与原写法）。兴趣没填 / 为空数组（提示可在 Skill Passport 补充）或机会没有领域标签 → `positive: null`；有交集 → true；都填了但没交集 → false。
  - `eligibility`：eligible → true；not_eligible → false，列出不满足的硬性要求（最多 3 条，其余写「还有 N 条」），每条按 `lib/match/block.ts` 的 `blockNature` 说明走向：permanent「不是靠准备能改变的」/ improvable「升年级或长大后可能满足」（附「届时按官网要求重新确认」）/ fixable「可以自己补上」；unknown → null，列出待确认的硬性要求（最多 3 条），每条注明「在 Skill Passport 补填某项」还是「向主办方确认」——**以 `checkEligibility` 返回的 `confirm_with_official` 为准**（档案缺该项时引擎给 "Add your <字段> to your profile first."，如档案有国家但缺州 / 省；其余如 `manual`、生日不确定为向主办方确认）。偏好（非硬性）要求不列。
  - `reachability`：`r.reachable` 与 `r.summary`（引擎原文，含「可达 ≠ 录取」）。
  - `format`：online → true；in_person / hybrid（附地点）按档案交通等级：reliable → true（若引擎仍有未化解的交通障碍，如需自费差旅，文字加半句指向 `transport` 那条）；limited / none → false，交通障碍已被 approved grant 化解时 → true 并写明；交通没填 → null；形式缺失或无法识别 → null。**形式为 `unknown` → null**（"The organizer has not said whether this is online or in person. …"），不说成线上 / 混合 / 线下。**线下地点不明确**（in_person / hybrid 且 `city`、`state` 都没有，只有国家不算明确）且交通 reliable → null（"It is in person, but the organizer has not said where …"；有国家时补 "(only the country is given)"，连国家都没有时不补）；交通 limited / none 且障碍未化解时照旧 false（障碍是确定的）；障碍已被 approved 支持化解时 → null（写明支持已批准，但不知道地点、无法确认够不够用）。
  - `time`：已过截止 → false（引擎描述）；未化解的 time 障碍 → false（引擎描述，pending 只说「尚未生效」）；全部已被 `time_support` 化解 → true；缺每周可用小时 / 机会每周小时 / 截止日期 / `today` → null（写出缺什么、去哪补）；否则 true（每周需要与可用小时、截止前剩几天、必需准备小时放得下；没有截止日期时提示可能是滚动截止）。
  - `cost`：未化解的 cost 障碍 → false（引擎描述；官方费用未知时为 `at least $X`，与 `analyzeGaps` 同一口径；官方费用已知且已批准支持只抵一部分时补一句还差多少）；已被 `fee_waiver` 化解 → true；缺官方费用或预算 → null（官方费用未知、预算已填时如实说明必需准备费与预算的关系：放得下但总数可能更多 / 高于预算、加上主办方已批准的有金额减免才放得下且总数可能更高）；否则 true（费用 + 必需准备费，在预算内）。`financial_aid_available` 为 true 时注明「有资助 ≠ 你已获得」。
  - `device`：没有必需设备 → true；档案没填设备 → null；缺的设备逐个说明（被 approved device grant 化解的写明是主办方批准的借用，未化解的用引擎描述 + pending 提示）；有未化解的 → false，否则 true。
  - `transport`：线上机会不输出；未化解的交通障碍 → false（引擎描述 + pending 提示）；已化解 → true（写明是交通补助 / 替代参与方式）；缺档案交通或「是否自费差旅」→ null；否则 true。形式为 `unknown` 或地点不明确（`missing_info` 含 `opportunity.location.format` / `opportunity.location`）→ null（不说没问题，也不说有障碍）；交通障碍已被化解但形式未知 / 地点不明确时也是 null（写明支持已批准，但无法确认够不够用，不说 "covers getting there"）。
- `summary`：一句英文，按「资格 → 现实条件 → 兴趣」：
  - not_eligible：不加任何鼓励申请的话、不提兴趣。不满足的硬性要求**全部可以自己补上**（fixable：`portfolio`、`prerequisite_skill`）时说 `Right now you don't meet the hard requirement "…" — this is something you can work on yourself.`（不说本届不能申请，也不承诺补上后会被录取）；含无法改变或需等待的要求时说本届不能申请及原因。
  - unknown：先说要向主办方确认（或补填档案）哪几条，再说现实条件；eligible：说可达（注明不代表录取）/ 不可达的障碍类别 / 还缺哪些信息；最后一句兴趣。
- 档案字段损坏（有值但类型不对，与 `analyzeGaps` 同口径）：不调用引擎，只给 `interest` / `eligibility` / `reachability` 三条，后两条为 null，说明是档案问题、请在 Skill Passport 更正（不归咎于机会）。机会数据不完整导致引擎出错：同样三条，提示查看官网。两种情况 `eligibility_overall: 'unknown'`、`reachable: null`。
- 仍然不做：不比较学生所在地与举办地的距离（只提示学生自己核对路程）；不读学生的形式偏好（档案没有这个字段）；不预测 pending 支持获批后的效果（只说尚未生效，详细推演见 `analyzeGaps`）；不输出任何分数、百分比、名次或匹配等级，也不按理由条数排序机会。

**页面必须遵守的约定**
- **`explainMatch` 不输出分数、百分比或名次，不得用它（或拼出的任何数字）给学生排名**；页面也不要从理由条数推算分数。
- **在同一页面上调用 `analyzeGaps`、`explainMatch`、`findAlternatives` 时传同一组 grants**（`analyzeGaps` 的第三参数、另两个的 `options.grants`），三者的可达性结论才一致。
- **`unchangeable_eligibility` 的条目没有 action（恒为 null）**，页面不得自行补「绕过」建议；只显示原因与官网原文（`grade` / `age` 低于下限时 `detail` 里已有「以后可能满足、届时重新确认」的说明，页面不要改写成承诺）；可以并列显示 `findAlternatives` 的结果。「已过截止日期」那条 `time_and_cost` 同样 `action: null`。
- **`time_and_cost` 里带 pending grant 的条目**：行动文字已写明「尚未生效」，页面不得把它显示成已化解；只有 approved 的 grant 才化解障碍。
- **`findAlternatives` 的 `same_field` 不会返回该学生硬性资格不满足（`not_eligible`）的机会**；`eligibility_overall` 为 `'unknown'` 的建议要显示为 `Unknown` 并提示向官方确认，不能显示成符合资格。
- **替代机会只在学生受阻时出现**：`findAlternatives` 返回 `[]` 表示学生在这个机会上没有受阻（或目录里没有合适的候选），页面不要另找机会填充。替代机会不是目标机会的前置条件，页面不得写成「先做这个才能申请那个」；`next_cycle` 不是「下一届一定能申请」的承诺，`reason` 里「是否每年举办未确认」的提示要照常显示。
- **`planAcrossOpportunities` 不替学生取舍**：只摆出截止日期、每周负荷、冲突、复用与省下的小时；`order` 只是按截止日期的建议，页面不得写成「建议放弃某个机会」。`insufficient_data` 的条目要照常列出并显示它的 `note`，不能从页面上消失；判断「来得及吗」用 `feasible_alone`，不要另用 `planRoutes` 的 `feasible_by_deadline`。
- **领域标签一律用 `normalizeTag` 比较**（见「① 类型一览」第二阶段一节末尾），页面的领域筛选也一样。
- **Quest Journal**：
  - 申请（`application`）、官方资格确认（`eligibility_confirmation`）、录取决定（`decision`）、是否参与（`participated`）**四项互相独立，必须分开显示**，不能合并成一个状态，也不能由其中一项推断另一项：**提交 ≠ 官方确认资格 ≠ 被录取 ≠ 已参与**。
  - 状态变化一律通过 `lib/store.ts` 的 `recordJournalEvent` 记录（它用 `lib/journal.ts` 的 `applyJournalEvent` 更新对应字段并追加 `history`），不要直接改这几个字段。
  - 列表里需要一句话摘要时用 `lib/journal.ts` 的 `journalHeadline(entry)`（由四项派生、不存储）；它不能代替四项的分开显示。
  - 不阻止「不合常理」的顺序（如没提交就记 `admitted`）——学生记录的是现实。页面引导而不拦截：未提交时把录取结果 / 资格确认放在次要位置并提示「通常在提交后才会有」；记这些事件时若仍是 `preparing`，询问是否同时记一次 `submitted`；已 `withdrawn` 时把 `reopened` 放在显眼处。
  - **更正（第三阶段）**：记错了用更正事件撤回（`eligibility_cleared` / `decision_cleared` / `participation_cleared`，申请进度用 `reopened`），不要删 `history` 或直接改字段；`history` 只追加，更正本身也是一条历史。页面只在该行已有记录时显示 "Clear this record"，点击前确认。
  - **补记日期（第三阶段）**：每个记录操作可以选一个过去的日期（默认当天，日期输入 `max` = 当天）；提交给 `recordJournalEvent` 前用 `resolveRecordDate(input, today)` 处理，不记未来日期。「同时记一次提交」用同一个日期。`history` 的存储顺序是记录先后；History 按记录先后显示（当前状态由记录先后推出），`sortJournalHistory` 仅供需要按日期查看时使用。
  - 读写 Journal 与材料时都带上当前档案的 `profile_id`（按档案隔离，见「浏览器存储」）。
- **四个函数都要传 `{ today: 'YYYY-MM-DD' }`**（由页面传入今天）。不传时：
  - `analyzeGaps`：依赖日期的判断按信息不足处理——有截止日期的机会 `reachable` 不会是 true（没有其他确定的阻碍时为 null），`unknown_info` 里会多一条 `options.today`；有参考日期（`as_of` 或截止日期）的年龄要求为 unknown。
  - `findAlternatives`：不会判出 `past_deadline` 与 `too_little_time`（依赖日期），所以只有资格 `not_eligible` 或日期以外的现实障碍时才算受阻，否则返回 `[]`；因截止已过或时间不够而本该出现的 `next_cycle` 不会出现。候选机会中依赖日期的资格判断为 unknown，`same_field` 的 `eligibility_overall` 可能是 `'unknown'`（因此本应按年龄排除的机会可能以 unknown 出现）；也不按截止日期过滤，截止已过的机会可能出现。
  - `explainMatch`：`eligibility` 理由可能是 `positive: null`（unknown），有截止日期的机会 `reachable` 不会是 true。
  - `planAcrossOpportunities`：`evaluated_on` 为 null，`weekly_load` 为 `[]`，`conflicts` 为空，每项的 `weeks_left` 与 `feasible_alone` 为 null，不会出现 `past_deadline`，`missing_info` 含 `options.today`。

### 联合求解模型（`solveJoint` / `verifyPlan` / `compareBaselines` 的实现者只读这一节）

本节逐条可执行；`lib/types.ts` 中联合求解相关注释是它的摘要，两处必须一致。所有结果都是**模拟**，不是真实影响；可达 ≠ 录取。

**0. 记号与通用规则**
- `S` = `scenario.students`，`O` = `scenario.opportunities`，`I` = `scenario.interventions`；所有（学生, 机会）对 = `S × O`。
- `E` = `scenario.existing_grants ?? []`。
- `X` = 方案撤回的 grant id 集合 = `plan.revoked_grant_ids ?? []`；`E'` = `{ g ∈ E : g.id ∉ X }`（未被撤回的已有 grant）。
- 「可撤回的 grant」= `E` 中 `intervention_id` 是字符串、等于 `I` 中某项措施 id、**且 `student_id` 是 `S` 中某个学生的 id** 的 grant（不看 status）。其余已有 grant（无 / null `intervention_id`、指向场景外的 id，或**学生不在场景内**）**不可撤回**。理由：场景外学生的损失无法评估，缺信息不猜，所以不能动。不可撤回的 grant 照样生效、照样占容量（第 3 条第 5 款），approved 的照样让 (措施, 学生) 免成本（第 3 条第 6 款）。
- 「运行中的措施」= `I` 中被 `E` 里任何一条 grant 的 `intervention_id` 指向的措施（不论学生是否在场景内、不论 approved / pending）。What-if 勾选不能把它移出场景（第 9 条）。
- 「措施 i 已批准」= `i.status !== 'pending'`（缺省算 approved）。条件性求解 / 复核时，`assume_approved` 列出的 pending 措施也算已批准。
- 「互斥」`excl(a, b)`：措施 a 的 `mutually_exclusive_with` 含 b，或 b 的含 a（对称）。
- 「空方案」= `selected_intervention_ids = []`、`allocations = []`、`revoked_grant_ids = []`、`cost = { fixed_usd: 0, marginal_usd: 0, total_usd: 0 }`。
- 字符串比较一律按 UTF-16 码元（JS 的 `<` / 默认 `sort()`），不用 `localeCompare`。
- 稳定排序：`selected_intervention_ids`、`revoked_grant_ids` 按 id 升序；`allocations` 按 (`intervention_id`, `student_id`, `opportunity_id`) 升序；`R0` / `R1` / `lost_pairs` 按 (`student_id`, `opportunity_id`) 升序；`revocations` 按 `grant_id` 升序；`fairness` 按 `options.fairness_floors` 的输入顺序。
- 金额与指标比较允许 `1e-6` 的浮点误差（`a ≤ b` 判为 `a ≤ b + 1e-6`；相等判为 `|a − b| ≤ 1e-6`）。唯一例外：公平底线的 `ratio ≥ min_ratio` 判为 `ratio ≥ min_ratio − 1e-9`（第 4 条）。
- **null 视同未给**：`SolveOptions` / `VerifyOptions` 中值为 `null` 的字段（如 `loss_cap`、`min_gain`、`required_intervention_ids`、`fairness_floors`、`mode`），措施的 `capacity`（`undefined` 视同 `null` = 不限）/ `opportunity_ids` / `requires` / `mutually_exclusive_with` / `amount_usd` / `hours_per_week`，`existing_grants`、`opportunity_time_slots`，以及方案的 `revoked_grant_ids` 为 `null` 时，都按「没给」处理。例外：`fixed_cost_usd` 给出（含 `null`）时必须是非负有限数。
- 「复核选项」= `{ mode, loss_cap, required_intervention_ids, min_gain, fairness_floors }`，取值与本次求解的 options 相同（求解器每次调用 `verifyPlan` 都传它；`alternative` 的候选去掉已放松的项；条件性方案另传 `assume_approved_intervention_ids`）。

**1. 评估**
- `reach(pair, grants)` = `analyzeReachability(student, opp, grants, { today: scenario.evaluation_date }).reachable === true`。`null`（信息不足）一律当作**不可达**，不猜。`grants` 传整个列表即可（`analyzeReachability` 自己按 `student_id` / `opportunity_id` 筛选）。
- **R0** = `{ pair ∈ S × O : reach(pair, E) }`——按**全部**已有 grant 计算，与方案是否撤回无关。

**2. 方案生效方式**
- 每条 `Allocation (i, s, o)` 合成一条 grant：
  `{ id: 'alloc:' + i + ':' + s + ':' + o, student_id: s, opportunity_id: o, intervention_id: i, type: I[i].type, amount_usd: I[i].amount_usd ?? null, device: I[i].device ?? null, hours_per_week: I[i].hours_per_week ?? null, status: 'approved', provider: scenario.title, is_sample: true }`。
- **R1** = `{ pair ∈ S × O : reach(pair, E' ∪ 全部合成 grant) }`。`G = |R1 \ R0|`，`L = |R0 \ R1|`，`N = G − L`。
- 措施只能通过 grant 化解现实障碍（设备 / 交通 / 费用 / 时间），**不能改变官方资格**。措施的效果完全由合成 grant 的 `type` 与 `amount_usd` / `device` / `hours_per_week` 经 `analyzeReachability` 决定；`Intervention.resolves` 只用于展示，求解与复核都不读它。
- **撤回已有 grant**（**仅 tradeoff 模式**；protect 模式下 `revoked_grant_ids` 必须为空）：方案可以在 `revoked_grant_ids` 中列出可撤回的已有 grant（规则见第 3 条第 8 款）。被撤回的 grant：
  - 不计入 R1 的 grant 集合（上面的 `E'`）；
  - 不占该措施的容量（第 3 条第 5 款只数 `E'`）；
  - 不再让 (措施, 学生) 免成本（第 3 条第 6 款只认 `E'` 中 approved 的 grant）；
  - **不退款**：已有 grant 的花费本来就不计入方案成本，撤回不会增加预算，也不会减少方案成本。
- 未被撤回的已有 grant（包括未选中措施的）照样生效，计入 R1。
- 由于措施与已有 grant 的额度必须非负、`analyzeReachability` 对 grant 单调（多一条 approved grant 只会多化解障碍）：**不撤回任何已有 grant 时 `L` 恒为 0；`L > 0` 只可能来自撤回。**
- 实现提示：撤回后，R0 中的对可能要分到新措施才能保持可达（例如撤回措施 k 的设备、改由措施 i 补上），求解器不能再假定 R0 中的对无需分配。

**3. 硬约束**（任何情况下都不得放松，protect 与 tradeoff 两种模式都一样）
1. **措施合法**（检查名 `approval`）：`selected_intervention_ids` 中每个 id 都在 `I` 里、不重复、已批准（见第 0 条）。
2. **互斥**（`mutual_exclusion`）：选中集合内没有 `excl` 的两项；并且（两种模式都适用）若措施 k ∈ `I` 有**不可撤回**的已有 grant（`E` 中 `intervention_id === k`、`student_id` 不在 `S` 中），则任何与 k `excl` 的措施都不能被选中——选中它就必须停掉 k，而 k 发给场景外学生的承诺既不能撤回、损失也无法评估。`detail` 写明是哪项措施与哪项「有场景外学生已有承诺」的措施冲突。
3. **前置依赖**（`prerequisite`）：每个选中措施的 `requires` 全部在选中集合里（只要求被选中，不要求有 Allocation）。依赖成环时要么都选、要么都不选。
4. **分配合法**（`allocation_validity`）：每条 Allocation 的 `intervention_id` 是选中的措施，`student_id` ∈ `S`，`opportunity_id` ∈ `O`；该措施给出 `opportunity_ids` 时必须包含该机会；没有重复的 (i, s, o)。选中但没有任何 Allocation 的措施是允许的（仍计固定成本）。
5. **容量**（`capacity`）：对每个选中措施 i（`capacity` 为 null 时不限）：
   - 时段：`slot(o)` = `scenario.opportunity_time_slots?.[o]`；没列出的机会都属于同一个**默认时段**，它与任何显式标签都不同。
   - 已占用：`E_i` = `E'` 中 `intervention_id === i` 的 grant（**不看 status，也不看 student_id 是否在场景内**：已有承诺就占位，保守；**被撤回的不占**）。
   - `capacity_scope` 缺省或为 `'total'`：`|{ g.student_id : g ∈ E_i } ∪ { s : (i, s, ·) ∈ allocations }| ≤ capacity`。
   - `'per_time_slot'`：对每个时段 t：`|{ g.student_id : g ∈ E_i 且 (g.opportunity_id === null 或 slot(g.opportunity_id) = t) } ∪ { s : (i, s, o) ∈ allocations 且 slot(o) = t }| ≤ capacity`。要检查的时段 = 所有显式标签 + 默认时段。
   - 即：同一学生在同一范围内只计 1 次；已被（未撤回的）existing grant 占用的学生再分配不重复占容量。
6. **成本**（`cost_accounting` 与 `budget`）：
   - `fixed_usd` = 选中措施的 `fixed_cost_usd ?? 0` 之和（每项一次）。
   - `marginal_usd` = 各 Allocation 的 `cost_usd` 之和。
   - 对每个出现在 allocations 中的 (i, s)：若 `E'` 中有 `intervention_id === i`、`student_id === s` 且 **`status === 'approved'`** 的 grant，则这组 Allocation 的 `cost_usd` 全为 0（pending 的已有 grant 只占容量、**不免成本**）；否则这组中**恰好一条**记 `unit_cost_usd`、其余为 0（`unit_cost_usd` 为 0 时全为 0）。求解器把全额记在这组按稳定排序的第一条上；复核只检查「恰好一条为全额、其余为 0」。
   - `total_usd = fixed_usd + marginal_usd ≤ scenario.budget_usd`（`budget` 检查）。
7. **损失**（`coverage_loss`）：`L = |R0 \ R1|`（R1 按 `E'` 计算，见第 2 条）。
   - `mode` 缺省或 `'protect'`（默认保护模式）：要求 `L = 0`（此时忽略 `loss_cap`）——不能无提示地让原本可达的学生失去机会；并且不允许任何撤回（第 8 款 d），所以 protect 下 `L` 必然为 0。
   - `'tradeoff'`（权衡分析模式）：只有组织者主动给出 `loss_cap` 才允许损失，要求 `L ≤ loss_cap`；没给 `loss_cap` → `UNSUPPORTED_INPUT`（求解器）/ `coverage_loss` 不通过（验证器）。
   - 受影响的对与原因通过 `lost_pairs` 与 `revocations` 说明（第 5 条）。
8. **撤回**（`revocation`）：
   a. 撤回列表合法：`revoked_grant_ids` 缺省 / null 视为 `[]`；给出时必须是数组，每个元素是字符串、不重复，且是 `E` 中某条**可撤回** grant 的 id。
   b. **强制撤回**：对每条可撤回的 `g ∈ E`，若存在选中的措施 i（i ∈ `selected_intervention_ids` 且 i ∈ `I`）满足 `excl(i, g.intervention_id)`，则 `g.id ∈ X`——措施 `g.intervention_id` 不能与 i 同时运行，选中 i 就必须承担撤回它全部可撤回 grant 的后果（包括 pending 的 grant）。强制撤回只针对可撤回的 grant；该措施若还有场景外学生的（不可撤回的）grant，i 本身就不能选中（第 2 款）。
   c. 撤回后不再补发同一措施：若 `X` 中有一条 grant 的 (`intervention_id`, `student_id`) = (k, s)，则 allocations 中不得有 `intervention_id === k` 且 `student_id === s` 的条目。
   d. **保护模式不动任何已有承诺**：`mode` 缺省或 `'protect'` 时，`revoked_grant_ids` 必须为空（缺省 / null / `[]`）——不允许任何撤回，无论是 b 要求的强制撤回还是自愿撤回，也无论被撤回的 grant 是 approved 还是 pending。因此 protect 模式下，与某项「有可撤回已有 grant」的措施互斥的措施**不能被选中**（选中就违反 b，而撤回又违反 d）。
   - 只有 tradeoff 模式（必须给出 `loss_cap`）允许撤回：强制撤回与自愿撤回都可以，约束是 `L ≤ loss_cap`（第 7 款）。`loss_cap` 按（学生, 机会）对计（与 `L` 同单位）。**tradeoff 且 `loss_cap = 0` 不等同 protect**：它仍允许撤回 pending 的 grant 和不造成损失的撤回（例如撤回本来就不可达的学生的 grant 来腾出名额），只要求 `L = 0`。
   - 不是 b 要求的撤回称为**自愿撤回**（例如为腾出名额给别人），仅 tradeoff 模式允许；它造成的不可达同样计入 `L`。
   - tradeoff 模式下撤回 pending 的已有 grant 不影响可达性（pending 本来就不化解障碍），因此不产生损失，但会腾出容量，并照样出现在 `revocations` 里。protect 模式下 pending 的已有 grant 同样不能撤回（照常占容量）。
- 原有口径（保留）：`Intervention.capacity` = 最多可服务的**不同学生**人数；`unit_cost_usd` = 每服务一位不同学生的边际成本；同一学生凭同一措施参加多个机会只占 1 个容量、只计一次成本；同一 (`intervention_id`, `student_id`) 可有多条 Allocation（对应不同机会），`JointCost.marginal_usd` 仍等于各 Allocation 的 `cost_usd` 之和；未撤回的 existing grant 已覆盖的 (`intervention_id`, `student_id`) 不重复占容量，其中 approved 的还让成本记 0。

**4. 软要求**（主办方自己提的；只有 INFEASIBLE 时才可放松，并且必须明示。`required_intervention_ids` 与 `min_gain` 的检查名为 `organizer_requirements`，公平底线的检查名为 `fairness`）
- `required_intervention_ids` 全部在选中集合里。
- `G ≥ min_gain`。
- **公平底线** `fairness_floors`：每条底线 f 的 `FairnessReport.satisfied === true`。对每条 f（按输入顺序）：
  - 群体成员 `M_f` = `{ s ∈ S : Array.isArray(s.statuses) 且 s.statuses 中至少有一个值 ∈ f.statuses_any_of }`。`statuses` 没填（null / undefined / 非数组）的学生不属于任何群体。
  - 分母 `eligible_members` = `|{ s ∈ M_f : 存在 o ∈ O 使 checkEligibility(s, o, { today: evaluation_date }).overall === 'eligible' }|`（「符合该项支持条件的档案」：至少对场景内一个机会官方资格为 eligible）。**分母保持这个定义**，即使其中有人在当前启用的措施下无论如何都不可达（例如缺少的条件没有措施能化解）；这类情况由说明文字里的上界提示，不从分母中去掉。
  - **覆盖上界（只用于说明，不是约束）**：分母中「至少一个 (s, o) 本来就可达（∈ R0），或存在一组可用措施能让它可达（不考虑名额、预算与其他学生）」的人数。可用措施 = 已批准、前置依赖都可用、不与有场景外学生已有承诺的措施互斥、protect 下不会引起强制撤回；一组措施连同其前置依赖闭包两两不互斥，按它们的强制撤回去掉相应 grant 后、且不给被撤回的 (措施, 学生) 再分配时可达。求解器在公平底线不可行的说明与放松底线的 `alternative.note` 中写「当前启用的措施下该群体最多可覆盖 X / Y 名」，What-if 页面在底线结果中显示同一数字，避免把替代方案的覆盖率误当作上限。
  - 分子 `covered_members` = 上述分母中的学生里，存在 o 使 (s, o) ∈ R1 的学生数（**按学生计**，至少一个可达对即算覆盖，不按对计）。
  - `ratio` = `covered_members / eligible_members`；**分母为 0 时 `ratio = null`**（不计算比例，该底线视为不适用、自动满足）。
  - `min_ratio` 抄自 f；`satisfied` = `ratio === null || ratio ≥ f.min_ratio − 1e-9`。
  - **重复归属（事先声明的方法）**：一个学生属于多个群体时，每条底线各自独立计算，同一学生在每个所属群体里各计一次。
  - 只读学生自己声明的 `statuses`，**不得读取 `school_name`、`display_name`**。
  - 注意：R0 本身就可能达不到底线，此时空方案也不满足软要求（INFEASIBLE 可能由此造成）。
- `fairness` 报告：options 给出 `fairness_floors`（非 null，含空数组）时，求解器返回的每个**已评估**方案（主结果、`alternative`、`conditional`，包括 INFEASIBLE 的空主方案和已放松底线的 `alternative`）都带 `fairness`，按上面的定义对该方案的 R1 计算，顺序同输入；没给时省略该字段。

**5. 目标与确定性**
在满足全部硬约束和软要求的方案中，依次比较：
1. `N = G − L` 最大；
2. `L` 最小（protect 模式不允许撤回，`L` 与撤回数恒为 0，此步与第 6 步都不起作用）；
3. `cost.total_usd` 最小；
4. Allocation 条数最少；
5. 选中措施数（`selected_intervention_ids.length`）最少；
6. 撤回的 grant 数（`revoked_grant_ids.length`）最少（protect 模式下恒为 0）；
7. 字典序最小：先逐元素比较排序后的 `selected_intervention_ids`（前缀更短者更小），再逐元素比较排序后的 allocations（按 (`intervention_id`, `student_id`, `opportunity_id`) 元组比较，前缀更短者更小），再逐元素比较排序后的 `revoked_grant_ids`（前缀更短者更小）。
同输入必须同输出；返回的数组都按第 0 条的稳定顺序排序。
- **规范化（由第 5 步保证）**：求解器返回的任何方案（主结果、`alternative`、`conditional`）中，每个选中措施要么至少有一条 Allocation，要么在（该方案仍要求的）`required_intervention_ids` 里，要么是前两类措施的（传递）前置依赖；其余措施不会被选中（去掉它们得到的方案同样可行——强制撤回只会变少；tradeoff 模式下原来的撤回可以作为自愿撤回原样保留，protect 模式下本来就没有撤回——R1 不变或更大、成本不变或更低、分配条数不变、措施数更少）。
- 名额或预算不够、多名学生条件相同时，按学生编号顺序（字典序）决定——这是模拟中的确定性规则，**不代表谁更需要**；`notes` 中写明这一点。
- **结果中的撤回与损失明细**（求解器返回的每个方案都必须给出，可为空数组；`UNSUPPORTED_INPUT` 的空方案及占位方案为 `revoked_grant_ids = []`、`lost_pairs = []`、`revocations = []`，省略 `fairness`）：
  - `revoked_grant_ids`：按 id 升序。
  - `lost_pairs` = `R0 \ R1`，稳定排序。
  - `revocations`：`X` 中每条 grant g 一条 `{ grant_id: g.id, intervention_id: g.intervention_id, student_id: g.student_id, forced_by }`；`forced_by` = 满足 `excl(i, g.intervention_id)` 的选中措施 i（i ∈ `I`）中 id 最小者，没有则为 `null`（自愿撤回）。按 `grant_id` 升序。
  - 界面只显示人数与汇总（受影响的对数、撤回条数、其中强制撤回条数），不显示单个学生。

**6. 状态**（按以下顺序判定）
- **`UNSUPPORTED_INPUT`**（不做评估；返回空方案，`R0 = R1 = []`，`notes` 写明原因；`alternative` / `conditional` / `verification` 为 null）。求解器（`validateJointInput`）与验证器（`input_validity`）**各自实现、规则相同**（第 0 条「null 视同未给」同样适用）：
  - 形状：`students` / `opportunities` / `interventions` 不是数组，或其中有不是「带字符串 `id` 的对象」的条目；`existing_grants` 给出但不是数组，或含非对象条目；`opportunity_time_slots` 给出但不是（非数组的）对象；
  - existing grant 的 `id` 不是字符串，或在 `existing_grants` 内重复（方案按 id 撤回，id 必须唯一）；
  - `budget_usd` 为负或非有限数；
  - `mode` 给出但不是 `'protect'` / `'tradeoff'`；`mode: 'tradeoff'` 但没给 `loss_cap`；`loss_cap` 或 `min_gain` 为负或非有限数；`max_search_nodes` 给出但不是正整数（只有求解器检查）；
  - 学生 / 机会 / 措施 id 有重复；
  - `required_intervention_ids`、`requires`、`mutually_exclusive_with` 给出但不是数组、引用了不存在的措施 id，或 `requires` / `mutually_exclusive_with` 引用了措施自己；`opportunity_ids` 给出但不是数组或引用了不存在的机会 id；`opportunity_time_slots` 的键引用了不存在的机会 id；
  - `opportunity_time_slots` 的**标签不是非空字符串**（如数字、`null`、`''`）；
  - `capacity`（非 null 时）、`unit_cost_usd`、`fixed_cost_usd` 为负或非有限数；
  - 措施的 `amount_usd` / `hours_per_week`，或 existing grant 的 `amount_usd` / `hours_per_week`（非 null 时）为负或非有限数；
  - `evaluation_date` 不是**严格**的 `YYYY-MM-DD` 合法日期（前后有空格、不补零、不存在的日期都不合法）；
  - 只算**全部** existing grant（不考虑任何撤回）就已经超过某措施的容量（任一范围 / 时段）；
  - `fairness_floors` 给出但不是数组；或其中有：不是对象的条目；`id` 不是非空字符串，或 id 重复；`label` 或 `basis` 不是字符串，或 `trim()` 后为空；`statuses_any_of` 不是非空数组，或含 `STUDENT_STATUSES` 以外的值；`min_ratio` 不是 0–1（含两端）的有限数。
  - 方案的 `revoked_grant_ids` 是方案的一部分，不是输入：它不合法只让 `revocation` 检查不通过，不触发 `UNSUPPORTED_INPUT`。
- **不得返回「OPTIMAL 但复核不通过」**（兜底）：求解器对自己将返回的方案调用 `verifyPlan` 复核（传入「复核选项」，条件性方案另传 `assume_approved_intervention_ids`）。完整搜索得到的最优方案复核不通过时：
  - 主结果返回 `UNSUPPORTED_INPUT` + 空方案（`R0 = R1 = []`，`alternative` / `conditional` 为 null），`notes` 写「内部复核未通过，按不支持的输入处理，请检查场景数据」（并列出未通过的检查项），**`verification` 保留那次失败的复核结果**（这是 `UNSUPPORTED_INPUT` 时 `verification` 非 null 的唯一情况）；
  - `conditional`：不给出该方案，`conditional.status = 'UNSUPPORTED_INPUT'`、方案为空方案占位，`note` 写明内部复核未通过；
  - `alternative`：舍弃复核不通过的候选，从其余放松方式中选；都不可用时给出空方案占位，`note` 写明内部复核未通过。
  - 合法输入下求解器与验证器应当一致，这条兜底不应被触发；触发即说明场景数据或实现有问题。
- **`INFEASIBLE`**：搜索完成，证明没有方案同时满足硬约束和软要求。由于空方案总满足全部硬约束（预算 ≥ 0；不选措施就没有强制撤回；不撤回则 R1 = R0、L = 0），INFEASIBLE 只可能由软要求造成（例如：必须启用的措施的固定成本超出预算、必须启用的措施是 pending、两个必须启用的措施互斥、protect 模式下必须启用的措施与某项有可撤回已有 grant 的措施互斥、必须启用的措施与有场景外学生已有承诺的措施互斥（两种模式）、tradeoff 下必须启用的措施的强制撤回造成的损失超过 `loss_cap`、`min_gain` 达不到、公平底线在预算 / 名额 / 资格下达不到）。**不得为了得到可行结果而暗中降低任何阈值**。
  - 主结果为空方案（`R1 = R0`，`G = L = N = 0`，成本 0；给了底线时带 `fairness`），`verification = null`。
  - `alternative`（必须非空）= 只放松软要求后的最优方案，`relaxed` 写明放松了哪些、`note` 写明原要求为何达不到。放松 = 整项不再要求（不做部分放松、不降低阈值）。规则：
    - `K` = options 中给出（非 null，含空数组）的软要求项，取自 `min_gain`、`fairness_floors`、`required_intervention_ids`。
    - 按放松的项数 m = 1, 2, …, |K| 依次进行：对 `K` 的每个 m 元子集 T，在「硬约束不变、软要求只剩 `K \ T`」下求解（每个子集的搜索单独计数 `max_search_nodes`），只保留以「复核选项去掉 T 中各项」通过内部复核的方案。只要某个 m 有子集得到方案，就在这些子集的方案中按第 5 条取最优者；完全并列时，把各子集按固定优先级 `min_gain` < `fairness_floors` < `required_intervention_ids` 排成序列后取字典序最小者（即靠前者优先被放松，例如 {`min_gain`, `fairness_floors`} 优先于 {`min_gain`, `required_intervention_ids`}）。找到即停止，不再尝试更大的 m。
    - `T = K` 时空方案必可行，所以一定能停下。
    - 某个子集的搜索达到上限但已找到复核通过的方案，视为该子集可行（`note` 写明未证明最优）；达到上限且没找到方案，视为该子集不可行。
    - `relaxed` = T，按上述固定优先级排列。
    - 与之前的两项规则一致：|K| ≤ 2 时，此规则与原规则（先分别只放松一项，取更优者，完全并列取只放松 `min_gain`；都不可行时两项都放松）结果完全相同。
  - **不得悄悄降低要求**：主结果的 `status` 仍是 INFEASIBLE。
- **`SEARCH_LIMIT_REACHED`**：达到 `max_search_nodes` 时停止。只返回已找到的、经 `verifyPlan`（传入「复核选项」）复核通过的最好方案，`verification` 为该复核结果；`notes` 写明「未证明最优」。做法：搜索中每次刷新最好方案时记录该候选（只保留最近 K = 8 个，后记录的严格更优）；达到上限时按目标顺序（最新 = 最优）依次复核，返回第一个通过的。没有复核通过的方案时返回空方案，`verification` 为空方案的复核结果（有软要求时可能不通过），`notes` 写明「搜索上限内未找到满足全部要求的方案，这是不启用任何措施的占位方案」。不得声称最优，也不等于无解。
- **`OPTIMAL`**：搜索完成并证明最优；`verification` 必须非空且通过（不通过时按上面的兜底返回 `UNSUPPORTED_INPUT`）。
- `max_search_nodes` 的含义不变；撤回决策（自愿撤回哪些可撤回的 grant）纳入搜索空间，「节点」如何计数由求解器文件头说明。`alternative` 的搜索也受同一个 `max_search_nodes`（每个子集单独计数）；达到上限时给出已找到的、复核通过的最好替代方案，并在 `note` 中写明未证明最优。

**7. 条件性结果**
- 场景里存在 pending 措施、且主状态不是 UNSUPPORTED_INPUT 时：`conditional` = 把**全部** pending 措施当作已批准、其他条件（含 options 中的软要求、`fairness_floors`、`mode` / `loss_cap` 与 `max_search_nodes`）相同再求解一次的结果；`status` 为这次求解的状态（规则同第 6 条，含「内部复核未通过 → UNSUPPORTED_INPUT」），`assumed_approved_intervention_ids` 列出这些措施（升序），`note` 写明「如果这些措施获批，则……，目前尚未生效」；与主结果比较时称「主结果（仅含已批准措施）」，不说「已生效」。否则 `conditional` 为 null。
- `existing_grants` 不变：pending 的 existing grant 仍按 pending 处理，R0 与主结果相同；撤回规则（第 3 条第 8 款）照常适用。
- **主结果永远不含 pending 措施。**

**8. `verifyPlan(scenario, plan, options?)` —— 独立复核**
- 不得 import 求解器或基线模块的任何代码（求解器、验证器、基线放在 `lib/joint/` 下不同文件，验证器文件不 import 求解器与基线文件；求解器与基线可以调用验证器）。可以调用学生端的 `analyzeReachability` / `checkEligibility`（它们不是求解器）。
- 自己重算 R0、R1、G、L、N、成本、`lost_pairs`、`revocations`、`fairness`，不信任 plan 里自带的任何指标或可行性标记。
- 重算时 `X` 只取 `revoked_grant_ids` 中合法的部分（是字符串、是可撤回 grant 的 id，去重）；不合法的部分只让 `revocation` 不通过。
- 输出的每项检查一条 `VerifyCheck`，`passed` = 全部检查都通过。检查项（名称固定）：
  - `input_validity`：scenario / options 是否命中第 6 条 UNSUPPORTED_INPUT 的任一条件（`max_search_nodes` 除外），或 `assume_approved_intervention_ids` 引用了不存在的措施。命中则不通过（其余检查仍尽量给出）。规则与求解器相同，但在验证器文件里**独立实现**（不共用校验函数）；对任一输入，「求解器返回 UNSUPPORTED_INPUT（输入校验）」⇔「`input_validity` 不通过」（有对照测试）。
  - `approval`、`mutual_exclusion`、`prerequisite`、`allocation_validity`、`capacity`、`cost_accounting`、`budget`、`coverage_loss`、`revocation`：对应第 3 条的硬约束 1–8（`approval` 中 `assume_approved_intervention_ids` 列出的 pending 措施算已批准；`capacity` 只数 `E'`；`cost_accounting` 的免成本只认 `E'` 中 approved 的 grant；`coverage_loss` 的 R1 按 `E'` 计算，按 `options.mode` / `loss_cap` 判定，不传按 protect，tradeoff 缺 `loss_cap` 判不通过；`revocation` 始终输出，按第 3 条第 8 款 a、b、c、d 检查：`options.mode` 缺省或 `'protect'` 时，任何非空的 `revoked_grant_ids`（不论其中 id 是否合法、是否强制、grant 是 approved 还是 pending）都判不通过；`detail` 写明非法 id、该撤回而没撤回的 grant、撤回后又分配的 (措施, 学生)、protect 模式下出现的撤回）。
  - `eligibility`（交叉检查）：`R1 \ R0` 中每个对的 `checkEligibility(student, opp, { today: evaluation_date }).overall === 'eligible'`。
  - `deadline`（交叉检查）：`R1 \ R0` 中每个对的机会 `deadline` 为 null 或不早于 `evaluation_date`。
  - `barrier_resolution`（交叉检查）：`R1 \ R0` 中每个对，在带 `E'` ∪ 全部合成 grant 的 `analyzeReachability` 结果里所有障碍 `resolved === true`，且至少一条障碍的 `resolved_by_grant_ids` 含 `'alloc:'` 开头的合成 grant。
  - `organizer_requirements`：只有 options 传了 `required_intervention_ids` 或 `min_gain` 时才输出；按第 4 条前两项检查（不含公平底线）。
  - `fairness`：只有 options 给出 `fairness_floors`（非 null，含空数组）时才输出；按第 4 条对重算的 R1 计算每条底线，全部 `satisfied` 才通过（空数组直接通过），`detail` 写明每条底线的分子 / 分母 / 比例。
  - `metrics`：始终输出。plan 若带有 `R0` / `R1` / `G` / `L` / `N` / `cost` / `lost_pairs` / `revocations` / `fairness` 中的任一字段（如传入的是 `JointResult`），逐项与重算值比较，任一不一致则不通过；plan 不带这些字段时通过，`detail` 写明「plan 未携带指标，仅重算」。比较方式：
    - `R0` / `R1` / `lost_pairs`：按集合比较，且不得有重复对；数值按第 0 条的误差。
    - `revocations`：按 `grant_id` 作为键的集合比较，不得有重复 `grant_id`；每条的 `intervention_id`、`student_id`、`forced_by` 必须与重算值全等。
    - `fairness`：options 给出底线时，长度相同且按顺序逐条比较：`floor_id`、`eligible_members`、`covered_members`、`satisfied` 全等，`ratio` 同为 null 或差 ≤ 1e-6，`min_ratio` 差 ≤ 1e-6；**options 没给底线时不比较** plan 自带的 `fairness`（它可能是按原底线报告的，例如已放松底线的 `alternative`），有无、内容都不影响 `metrics`。
    - `revoked_grant_ids` 是方案本身（由 `revocation` 检查），不属于指标。
- 复核条件性方案时，调用方传 `assume_approved_intervention_ids: conditional.assumed_approved_intervention_ids`。

**9. 实现位置与测试**
- `lib/joint/solve.ts`（`solveJoint`，精确搜索；节点计数与缺省上限见 `lib/joint/index.ts` 文件头）、`lib/joint/verify.ts`（`verifyPlan`）、`lib/joint/baselines.ts`（`compareBaselines`，第 10 条）、`lib/joint/exhaustive.ts`（只用于测试的穷举 / 朴素枚举参考实现；需要同时枚举可撤回 grant 的子集）、`lib/joint/whatif.ts`（What-if 页面视图模型 `runWhatIf`）、`lib/joint/scenarios.ts`（演示场景与 `withEnabledInterventions` / `resolveEnabledInterventions` / `withBudget`）。
- 独立性：`verify.ts` / `exhaustive.ts` 不 import `./solve`、`./index`、`./scenarios`、`./baselines`（有静态守卫测试）。`baselines.ts` 可以 import `./solve`（为了 joint 行）和 `./verify`。
- `withEnabledInterventions(scenario, ids)`：只保留勾选的措施；**前置依赖没有全部启用的措施一并移除**（按闭包反复判断；前置依赖只认「勾选且自身依赖满足」的措施），不会删掉 `requires` 让措施单独生效；指向已移除措施的互斥引用会被清理（互斥对象不在场景里不构成约束）。
- **运行中的措施（第 0 条）不能通过取消勾选而消失**：它一律保留在场景里，不受勾选影响，互斥、容量、已有 grant 的效果照常生效（例如只勾选与它互斥的新措施时，选中新措施仍须按第 3 条第 8 款撤回它的可撤回 grant，protect 下新措施因此不能选）。它是否继续接受**新分配**由勾选决定：没有勾选（或勾选了但前置依赖没有全部启用）的运行中措施，在返回的场景副本里 `opportunity_ids` 设为 `[]`（不适用于任何机会，因此不可能出现它的新 Allocation；`[]` 是合法输入，不触发 `UNSUPPORTED_INPUT`；容量只数已有 grant 与 Allocation、不看 `opportunity_ids`，所以已有 grant 的占用不变），其余字段不变；只有这类措施的 `requires` 可能指向已移除的措施，这些引用被清理（它不会有新分配，清理不放松实际约束）。
- `resolveEnabledInterventions` 返回 `enabled`（勾选且依赖满足）、`removed`（真正移出场景的，不含运行中的措施）、`running`（全部运行中的措施）、`frozen`（运行中但不接受新分配的措施及原因 `unchecked` / `missing_requires`）。`runningInterventionIds(scenario)` 返回运行中的措施。What-if 页面给运行中的措施显示英文徽标 `Running` 与一句英文说明（大意：已有 N 份资源在使用，不能从方案中移除；取消勾选只表示不再新增分配）。

**10. 基线对比 `compareBaselines(scenario, options?)`**（`lib/joint/baselines.ts`；类型 `BaselineComparison` / `BaselineRow` / `BaselineMetrics` / `BaselineId`）
- 签名：`(scenario: Scenario, options?: SolveOptions) => BaselineComparison`。纯函数、确定性。所有基线使用**同一份** scenario、同一份 options（`mode`、`loss_cap`、软要求、`fairness_floors`）、同一个 `analyzeReachability`、同一个验证器；不得故意削弱任何基线。下面的「按 id 升序」「先到先得」都是确定性的简化，不代表任何真实系统。
- 公共定义：
  - `opts` = `options ?? {}`；`VO` = 由 `opts` 得到的「复核选项」（第 0 条；不传 `assume_approved_intervention_ids`）。
  - `J` = `solveJoint(scenario, opts)`。若 `J.status === 'UNSUPPORTED_INPUT'`：返回 `rows = []`，`notes` = `['输入不合法或内部复核未通过，未做基线对比。', ...J.notes]`，结束。
  - `AP` = `I` 中已批准（`status !== 'pending'`）的措施，按 id 升序。B、C 只用 `AP`（基线只对比主结果，不做条件性对比）。
  - `R0`、`reach` 同第 1 条（用全部 `E`）。`applicable(i, o)` = `i.opportunity_ids` 缺省 / null 或包含 o。
  - `fill_costs(allocations)`：按第 3 条第 6 款给 `cost_usd`——对每个 (i, s) 组：若 `E` 中有 `intervention_id === i`、`student_id === s`、`status === 'approved'` 的 grant，全组为 0；否则按稳定排序的第一条记 `unit_cost_usd`，其余为 0。（B、C 都不撤回，`E' = E`。）
  - 对每行的 `plan`（只含 `selected_intervention_ids`、`allocations`、`revoked_grant_ids` 三个字段，均按稳定顺序）：
    - `verification` = `verifyPlan(scenario, plan, VO)`（每行都重新调用，joint 行也不复用 `J.verification`）；
    - 「可执行」= `verification.checks` 中名称不是 `organizer_requirements`、`fairness` 的检查全部通过；
    - `verified` = 可执行时取验证器对该 plan 独立重算的指标 `{ R1_count: |R1|, G, L, N, total_usd: cost.total_usd }`（例如 `verify.ts` 的 `verifyAndMeasure` 返回的重算值；不得用方案自带或基线自己算的数字），否则 `null`；
    - `soft_requirements_met` = `VO` 中 `required_intervention_ids`、`min_gain`、`fairness_floors` 都没给时为 `null`；否则 = `verification` 中输出了的 `organizer_requirements`、`fairness` 检查全部通过；
    - `repaired` 见各行；A 与 joint 恒为 `null`。
- **A `A_eligibility_only`，label「基础资格筛选」**：只调用 `checkEligibility`。`claimed_reachable` = `S × O` 中 `checkEligibility(s, o, { today: evaluation_date }).overall === 'eligible'` 的对数。`plan` = 空方案。`verified` 即 R0 的情况（`R1_count = |R0|`，G = L = N = 0，成本 0）。description 要点：只判断条件是否满足，不安排行动与共享资源，会把「符合资格」误当作「能参加」。
- **B `B_student_side`，label「学生端约束规划器」**：每个对单独规划，不直接优化机构干预。
  1. 对每个不在 R0 中的对 p = (s, o)，按 (`student_id`, `opportunity_id`) 升序：候选措施 `C_p` = `{ i ∈ AP : applicable(i, o) }`。按集合大小 1, 2, …, |C_p| 枚举 `C_p` 的子集，同一大小内按「排序后的 id 数组」字典序；取第一个满足 `reach(p, E ∪ { 子集中每个 i 的合成 grant (i, s, o) })` 的子集 `T_p`。没有则该对不计入。B 不考虑互斥、前置依赖、名额、预算、撤回，也不考虑名额与预算是否被别人占用。
  2. `P_B` = 找到了 `T_p` 的对的列表（升序）。`build_B(Q)`（Q ⊆ `P_B`）：`allocations` = `fill_costs({ (i, s, o) : (s, o) ∈ Q, i ∈ T_(s,o) })`；`selected_intervention_ids` = 这些 Allocation 用到的措施再按 `requires` 取传递闭包（只取 `I` 中存在的 id）；`revoked_grant_ids = []`。若因此选中了互斥的两项或 pending 的前置依赖，按现状保留，由复核判定。
  3. `plan` = `build_B(P_B)`；`claimed_reachable` = |R0| + |P_B|。
  4. `repaired`：plan 可执行时为 `null`。否则：`acc = []`；按 `P_B` 的顺序逐个对 p：若 `build_B(acc ∪ {p})` 经 `verifyPlan(…, VO)` 可执行，则把 p 加入 `acc`，否则跳过 p（先到先得）。`repaired` = 验证器对 `build_B(acc)` 重算的指标（`acc` 为空时即空方案），`note` = 「按（学生编号, 机会编号）升序先到先得截断：保留 a 个对，跳过 b 个对；这是模拟中的确定性规则，不代表谁更需要。」（a、b 为实际数字）。
  - description 要点：能为每个学生规划路线，但各自假设资源都归自己，不协调名额、预算与互斥。
- **C `C_organizer_side`，label「机构端干预规划器」**：只看措施与障碍类型的对应，不计算学生是否因此完整可达。
  1. 预计算：对每个对 p，`rr_p` = `analyzeReachability(s, o, E, { today: evaluation_date })`；`U_p` = `rr_p.barriers` 中 `resolved === false` 的障碍类型集合（R0 中的对 `U_p` 为空）。`believed_p` = 空集（C 认为已化解的障碍类型）。
  2. `remaining = budget_usd`，`sel = []`，`alloc = []`。按 id 升序处理每个 i ∈ `AP`：
     - 跳过 i，若：`requires` 中有不在 `sel` 里的措施（按 id 顺序处理，依赖于 id 更大的措施的 i 因此总被跳过）；或与 `sel` 中某项 `excl`；或与任何在 `E` 中有已有 grant 的措施 k（`E` 中存在 `intervention_id === k` 的 grant）`excl`（C 不撤回已有 grant）；或 `(i.fixed_cost_usd ?? 0) > remaining + 1e-6`。
     - 试分配：`r = remaining − (i.fixed_cost_usd ?? 0)`；`t = SUPPORT_RESOLVES[i.type]`；按 (`student_id`, `opportunity_id`) 升序遍历对 p = (s, o)，选出满足 `applicable(i, o)`、`t ∈ U_p`、`t ∉ believed_p` 的对。对每个这样的对：
       - 容量：范围（`total` = 全场景；`per_time_slot` = `slot(o)` 所在时段）内已占用的学生集合 = `E` 中 `intervention_id === i` 且在该范围内的 grant 的 `student_id`（时段规则同第 3 条第 5 款）∪ 本次已试分配给 i、且在该范围内的学生。s 已在其中则不占新容量；否则需 `capacity` 为 null 或 `集合大小 + 1 ≤ capacity`，不满足则跳过该对。
       - 成本：若本次已给 (i, s) 分配过，或 `E` 中有 (i, s) 的 approved grant，则为 0；否则为 `unit_cost_usd`，需 `≤ r + 1e-6`，不满足则跳过该对。
       - 通过则记一条 Allocation (i, s, o)，`r` 减去成本，并在本次试分配中记下 t 属于 `believed_p`。
       - 遍历完：若 i 至少有一条 Allocation，则选中 i（加入 `sel`），`remaining = r`，提交这些 Allocation 与 `believed` 更新；否则不选 i（不花固定成本），撤销本次试分配。
     - C 不检查资格、不检查其他类型的障碍。
  3. `plan` = `{ selected_intervention_ids: sel, allocations: fill_costs(alloc), revoked_grant_ids: [] }`；`claimed_reachable` = |R0| + 至少有一条 Allocation 的不同对数（它以为化解了障碍就可达）。
  4. `repaired`：plan 可执行时为 `null`（通常如此：C 遵守名额与预算；`verified` 会少于 `claimed_reachable`，因为有些学生还缺别的条件或资格不符）。否则按 B 第 4 步的方法截断：以「有 Allocation 的对」为单位按升序逐个加入（加入一个对 = 加入 C 给该对的全部 Allocation），`selected_intervention_ids` 保持为 `sel`，`cost_usd` 每次用 `fill_costs` 重算，不可执行则跳过该对；`note` 同 B 的格式。
  - description 要点：能按障碍类型分配名额与预算，但不联合计算学生的准备路线与其他条件，化解一种障碍不等于能参加。
- **joint `joint`，label「联合求解」**：`plan` = `J` 的 `selected_intervention_ids`、`allocations`、`revoked_grant_ids ?? []`（INFEASIBLE 时即空主方案，不用 `alternative`）；`claimed_reachable` = `J.R1.length`。description 要点：同时考虑学生的资格、障碍与主办方的名额、预算、互斥、依赖和损失底线。
- **D `D_coordinated`，label "Coordinated separate planners"（充分协调的分离式规划器）**（`lib/joint/baseline-d.ts`，由 `compareBaselines` 调用）：学生端规划器与机构端规划器是两个分开的角色，交换完整信息、共享约束、反复协调。这是最强的基线，可能与联合求解取得相同最优解，不得故意削弱。
  1. **学生端角色**：对机构端的提议（选中措施、分配、撤回）报告：(a) 每个对在该提议下是否完整可达（用 `./verify` 的 `createJointEvaluator`，与验证器同一口径）；(b) 每个对的全部**极小**可达措施集合（候选 = `{ i ∈ AP : applicable(i, o) }`，按大小、同大小按排序后 id 数组的字典序枚举，跳过已找到集合的超集；不撤回就可达时为 `[[]]`），并按「该对相关的可撤回已有 grant（`student_id = s`，`opportunity_id` 为 null 或 = o）被撤回了哪些」分情况给出（按需计算并缓存，内容等同一次全部给出）；(c) 分到了但用不上的分配条数（拿掉不影响该对可达，或该对无论如何不可达）；(d) 每名学生是否至少对一个机会官方资格为 eligible（公平底线分母）。
  2. **机构端角色**：不计算可达性，只读学生端的报告。枚举 `AP` 的子集作为选中集合（要求：`requires` 都在集合内、集合内无 `excl`、不与有场景外学生已有承诺的措施 `excl`、包含 `required_intervention_ids`、固定成本 ≤ 预算）；强制撤回 = 与选中措施 `excl` 的措施的全部可撤回 grant，protect 下强制撤回非空的集合不用；tradeoff 下另外枚举自愿撤回（候选只取「措施在选中集合内且有名额上限」的可撤回 grant，其余自愿撤回只会更差）。对每个（选中集合, 撤回集合），每个对的选项 = 学生端在对应撤回情况下给出的极小集合中、全部措施都已选中且不是「撤回后又分配同一 (措施, 学生)」的那些，或者不分配；对选项做分支定界的精确搜索，遵守容量（含时段、已有 grant 占位，`E'` 计）、成本（`E'` 中 approved 的 (措施, 学生) 免成本）、预算、损失（protect `L = 0`；tradeoff `L ≤ loss_cap`），并把软要求（`min_gain`、`fairness_floors`，按学生端报告的可达对计算）当作约束。目标顺序与第 5 条相同：N → L → 成本 → 分配条数 → 措施数 → 撤回数 → 字典序。没有方案满足全部约束（含软要求）时提议空方案（与联合求解 INFEASIBLE 的主结果一致，软要求如实不满足，不放松）。
  3. **协调协议**：第 0 轮机构端提议空方案（空方案总满足全部硬约束）。第 r 轮：学生端评估上一轮提议并报告 → 机构端核对（自己以为可达、学生端说不可达的（对, 撤回情况, 措施集合）记为无效，以后不用）并重新规划。新提议与刚评估的提议相同即收敛（不动点），`rounds = r`。上限 `MAX_COORDINATION_ROUNDS = 50`（因为第 1 轮学生端就给出完整的条件性报告，通常第 2 轮确认收敛，空方案已最优时第 1 轮收敛；50 远大于此，不会人为卡住）；到上限仍未收敛时 `converged = false`，返回机构端最后一次提议（尚未经学生端确认，照常由验证器复核），`notes` 写明。
  4. **计算资源与规模保护**：机构端搜索的节点上限 = `options.max_search_nodes ?? 200000`（与联合求解相同的数值；「节点」= 一个（选中集合, 撤回集合）或分支定界的一个状态，计法与联合求解不同）。已批准措施超过 12 项时只枚举至多 4 项的组合；某对候选措施超过 12 项时只列至多 3 项的极小集合；可自愿撤回的候选超过 10 条时只做强制撤回；某对相关的可撤回 grant 超过 6 条时只报告「不撤回」与「全部撤回」。达到节点上限或触发任一保护时 `notes` 写明（D 因此可能不如联合求解）。
  5. 输出：`plan` = 最后的提议；`claimed_reachable` = 机构端按学生端报告认为可达的对数（收敛时 = 学生端在确认轮报告的可达对数）；`repaired` 恒为 `null`（D 的提议按构造满足硬约束，没有截断规则）；`coordination = { rounds, converged, max_rounds }`（其他行不带此字段）。`soft_requirements_met` 按公共定义（D 考虑软要求，包括公平底线）。
  6. 独立性：`baseline-d.ts` 不得 import `./solve`（不调用 `solveJoint`，有静态守卫测试），只用 `./verify` 的评估器；确定性（并列按 id 升序与第 5 条字典序）、不读时钟、无随机、不修改输入。
  - description 要点：两个分开的规划器、交换完整信息并反复协调、是最强的基线、可能与联合求解打平。
- `rows` 固定顺序：A、B、C、D、joint。
- `notes` 必须包含（措辞可调整，含义不变）：
  - 「所有行使用相同的场景、预算、名额、规则与复核器。」
  - 「基线 D 与联合求解打平是预期中可能出现的结果；打平不代表联合求解没有价值，也不代表它有价值，只是在这些示例场景上的事实。」
  - D 的协调说明（只含人数）：第 1 轮学生端的报告、收敛轮数或「未收敛、停在上限」、以及（如触发）节点上限 / 规模保护 / 软要求无解的说明。
  - 「全部为模拟结果，基于示例数据，不代表真实影响；可达不等于录取。」
  - 「基线的顺序规则（按编号升序、先到先得）是确定性的简化，不代表任何真实系统，也不代表谁更需要。」
  - `J.status` 为 `SEARCH_LIMIT_REACHED` 时加一条「联合求解达到搜索上限，未证明最优」；为 `INFEASIBLE` 时加一条「联合求解在当前要求下无解，表中为空方案，放松后的替代方案见求解结果」。
- 界面展示基线时同样只显示人数与汇总，不显示单个学生。

### 接入学生端函数的提示

- **传入今天的日期**：有截止日期的机会，调用 `checkEligibility` / `analyzeReachability` / `planRoutes`（以及第二阶段的四个函数，见「第二阶段新函数」一节）时要传 `{ today: 'YYYY-MM-DD' }`。不传时依赖日期的结果按设计为 unknown / null：例如 `reachable` 为 `null`、`missing_info` 含 `options.today`，路线的 `feasible_by_deadline` 为 `null`。
- **`missing_info` 目前可能出现的字段名**：`profile.devices`、`profile.budget_usd`、`profile.transport`、`profile.hours_per_week_available`、`opportunity.cost.fee_usd`、`opportunity.cost.requires_travel_expense`、`opportunity.time_commitment.hours_per_week`、`opportunity.deadline`（格式无法识别）、`options.today`；（2026-11-19 新增）`opportunity.location.format`（参与形式为 unknown）、`opportunity.location`（线下 / 混合但没有州和城市，例如只有国家）；（2026-11-19 新增）`opportunity.deadline.closing_time`（截止日就是 today，截止的具体时刻和时区不知道）。
- **grant 是否化解障碍**：`applied_grant_ids` 是所有匹配的 approved grant，**不等于「已化解」**；是否化解看每条障碍的 `resolved` / `resolved_by_grant_ids`。
- **已过截止日期**：表现为一条 `type: 'time'`、`shortfall: null`、任何 grant 都不能化解的障碍。
- **`planRoutes`**：`status: 'routes'` 时路线 2–3 条（传了 `options.catalog` 时可能多一条 competition，排在最后）；固定步骤 id 为 `submit-application`（提交申请）和 `find-partner`（找到同伴或导师），competition 那一步为 `competition-<机会 id>`，准备项不要用这些 id；被证据覆盖的步骤 `skipped: true`，不计入合计；`status: 'blocked'` 时 `routes` 为空。
  - **`feasible_by_deadline` 的日期规则**（按 today 到截止日的天数差，不含 today 当天）：天数差 < 0（截止已过）→ `false`；天数差 = 0（截止日就是今天）→ `null`（截止的具体时刻和时区不知道，无法判断，不按「还剩 1 天」算），并在该路线 `warnings` 里加 "The deadline is today. We can't tell whether there is still time: check the exact closing time and time zone on the official page."；天数差 ≥ 1 → 合计小时 ≤ 每周小时 × 天数 / 7。`diffRoutes` 对「来得及 → 无法判断」且新出现这句提醒的变化，原因写 "the deadline is now today, and we don't know its exact closing time and time zone"。
- **地区规则**：州 / 省请统一用代码（如 `CA`），国家与州 / 省代码都大小写不敏感。
- **证据关联准备项**：证据的 `prep_item_ids` 建议写成 `<opportunity_id>:<prep_id>`，避免跨机会误匹配（裸 `prep_id` 也能匹配，但不同机会的同名准备项会被一起覆盖）。
- 导入 `data/*.json` 时，TypeScript 会把字面量（如 `'online'`、`'approved'`）拓宽成 `string`，与联合类型不兼容；目前需要断言，例如
  `import profilesJson from '@/data/profiles.json'; const profiles = profilesJson as unknown as StudentProfile[];`。**页面不要这样直接读**：改用带校验的 `lib/data.ts`（见下方「数据加载」一节）；直接导入只留给 `lib/` 里的测试。
- **主办方 What-if（`solveJoint` / `verifyPlan`）**：
  - `/organizer` 页面用 `runWhatIfWithPlan(scenario, input, availableFloors?)`（`lib/joint/whatif.ts`）拿汇总视图（页面支持切换演示场景、保护 / 权衡模式与损失上限、勾选公平底线并调整比例，并显示 A / B / C / D / 联合求解的基线对比表，D 行显示协调轮数，如 "2 rounds, converged"）：它处理勾选与前置依赖、调用 `solveJoint`、**再独立调用一次 `verifyPlan`**，返回 `{ view, plan }`——`view` 是只含人数和汇总数字的 `WhatIfView`；`plan`（`WhatIfPlanDetail`，含匿名学生编号与逐人分配）只交给「回到学生端的桥」（`lib/joint/bridge.ts` 的 `decideBridge`），页面不渲染其中任何内容。同文件的 `runWhatIf(scenario, input, availableFloors?)` 仍在、行为不变，是它只取 `view` 的包装（同一次求解与复核）。
  - 直接用 `solveJoint` 时，展示前**自己再调一次 `verifyPlan`**（相同的 `mode` / `loss_cap` / 软要求；复核 `conditional` 时传 `assume_approved_intervention_ids`），不要只信结果里自带的 `verification`。
  - 所有结果都是**模拟**（示例学生、示例场景），界面标 `Sample` / `Simulated`；可达 ≠ 录取；`SEARCH_LIMIT_REACHED` 不等于最优也不等于无解；`INFEASIBLE` 的主结果是空方案，替代方案要写明放松了什么。
  - 权衡分析模式（tradeoff）只在组织者主动设置 `loss_cap` 时使用；界面要说明受影响的对数（`lost_pairs` 的数量）和撤回条数（其中强制撤回多少条），不列出具体学生。公平底线、基线对比同样只显示人数与比例。
  - **不要在界面显示单个学生的信息**（id、姓名、学校、逐人分配）；只显示人数与汇总。`runWhatIf` 已把说明文字里的学生 id / 姓名 / 学校替换为「某学生」。

语义约定：
- **unknown**：信息不全（学生没填、或官方要求机器判定不了）时返回 unknown，并给出「请向官方确认」提示。界面要把 unknown 显示成 `Unknown`（并提示向官方确认），不能显示成通过或不通过。
- **总体资格**：任一硬性要求 not_satisfied → not_eligible；否则任一硬性 unknown → unknown；否则 eligible。非硬性（偏好）不影响总体。
- **`reachable` 的语义（固定，按顺序判定）**：
  - `false`：存在硬性要求 `not_satisfied`，**或**存在未被 approved grant 化解的障碍（无论资格是否 unknown，结论都确定）。
  - `null`：没有上述情况，但资格总体为 unknown，或缺少判断障碍所需的关键信息（见 `missing_info`）。
  - `true`：硬性要求全部 satisfied，且所有障碍不存在或已被化解。**截止当天（today 等于截止日）不为 true**：截止的具体时刻和时区不知道，没有其他确定的阻碍时为 `null`（见下方「截止当天」）。
  - 准备差距（`readiness_gaps`）**不直接**决定 `reachable`，只通过「补齐所需小时数 vs 可用时间」体现为 time 障碍。
- **可达 ≠ 录取**：`reachable = true` 只表示资格不冲突、现实条件走得通，不代表录取概率。界面不得暗示「会被录取」。
- **参与形式未知与地点不明确**（2026-11-19）：`analyzeReachability` 对 `location.format = 'unknown'` **不按交通等级造障碍（不当作线下），也不当作线上放行**：把 `opportunity.location.format` 记进 `missing_info`，交通没填照常记 `profile.transport`，「是否自费差旅」为 null 照常记 `opportunity.cost.requires_travel_expense`。`requires_travel_expense === true` 是主办方写明的事实，形式未知时照常生成一条「需要自费差旅」的 transport 障碍（文字只说差旅，不推断是线下），按原规则被 approved 的交通补助 / 替代参与方式化解：未化解 → false，化解后仍因形式未知为 null。`location` 不是对象、`format` 缺失或不是 online / in_person / hybrid（只可能来自本地存储 / 备份导入的坏数据）**一律按 `unknown` 处理**，不当作线下。线下 / 混合且「地点不明确」（`city`、`state` 都没有；判定函数 `isLocationUnclear`，`lib/reachability` 导出）、又**没有未化解的交通障碍**时——包括本来就没有障碍（交通 reliable 或没填、无需自费差旅），以及交通障碍（交通 limited / none、需自费差旅）**已被 approved 的交通补助 / 替代参与方式化解**——把 `opportunity.location` 记进 `missing_info`：不知道去哪，就无法确认「附近」能到，也无法确认已批准的支持够不够用。仍有未化解的交通障碍时不记地点，结论照旧是确定的 false。`reachable` 套用同一条缺失信息规则：硬性 not_satisfied 或有其他未化解障碍 → false，否则 → null，**绝不因形式未知 / 地点不明确而为 true**；approved 的支持不会让未知的形式或地点变成已知，所以也不会因此变成 true。结果单调：给同一学生更多支持不会让 null 变成 false。`findAlternatives`、联合求解与 `verifyPlan` 都经由 `analyzeReachability` 得到同一结论，不另判形式。以后实现 `remote_option` 时：`unknown` 不是线上途径，也不是 hybrid。
- **Quest Board 的「Online or hybrid」筛选**只放行 `online` 与 `hybrid`，`unknown` 与 `in_person` 都排除；不开筛选时 `unknown` 的机会照常出现，卡片标 "Format unknown"。
- **截止当天**（2026-11-19）：`analyzeReachability` 在 today 等于截止日时**不给 `reachable: true`**——截止的具体时刻和时区不知道，无法判断是否还来得及（与 `planRoutes` 的 `feasible_by_deadline: null` 同一口径）。规则：截止已过的行为不变（不可化解的时间障碍）；截止当天、必需准备小时 > 每周小时 / 7 的「今天做不完」时间障碍照旧，未化解时结论是 false、不再记截止时刻；其余情况（包括本来没有障碍，或障碍全部被 approved 的 grant 化解）把 `opportunity.deadline.closing_time` 记进 `missing_info`，按缺失信息规则：有其他未化解的障碍或硬性 not_satisfied → false，否则 → `null`，`summary` 为 "The deadline is today. We can't tell whether there is still time: check the exact closing time and time zone on the official page."（常量 `DEADLINE_TODAY_WARNING`，`lib/path/shared.ts`；路径常量 `DEADLINE_CLOSING_TIME_FIELD`，`lib/reachability` 导出；还有其他缺失信息时在这句后面接着列出）。**approved 的 grant 不能把这个未知变成可达**。`explainMatch` 的 time 理由与 `analyzeGaps` 的 `unknown_info` 据此给「信息不足」，行动是到官网 / 向主办方确认截止的具体时刻和时区；联合求解按 `reachable === true` 判断，所以截止当天的对算不可达（示例场景的评估日都不是截止日，结果不变）。
- **grants 的作用**：`analyzeReachability` 只用 `status = 'approved'` 且 student_id / opportunity_id 匹配的 grants 去化解对应障碍（设备→device、交通补助或替代参与方式（`alternative_access`）→transport（任一即可）、费用减免→cost、时间支持→time）；`pending` 只产生「若获批」的条件提示。「匹配」= `student_id` 等于该学生，且 `opportunity_id === null`（对该学生的所有机会都有效）或等于该机会 id；缺少 `opportunity_id` 字段的 grant 一律不生效（信息不足不猜）。`lib/store.ts` 的 `grantsFor` 按同一规则筛选，`loadGrants` 读取时逐条丢掉非法条目（含缺 `opportunity_id` 的）、保留合法的。按金额计的资助对每个机会各按全额计算，不在机会之间分摊，因此 `opportunity_id: null` 建议只用于可重复使用的资源（device、time_support）。
- **硬性不满足不给绕过路线**：`planRoutes` 遇到硬性 not_satisfied 返回 `status: 'blocked'`，只给原因和「下一届 / 同领域替代」提示，`routes` 为空。资格 unknown 时仍给路线，但带提醒。
- **证据跳过步骤**：学生已有证据覆盖的步骤标 `skipped: true` 并写 `skip_reason`，不计入总小时 / 费用；`diffRoutes` 要说得出变化原因。
- **评估基准日 `options.today`**：`today`（`YYYY-MM-DD`）用于算年龄、距截止还有多久、是否来得及。**不传时函数不得读系统时间**（不用 `Date.now()` / `new Date()`），凡是依赖日期的判断一律按「信息不足」处理（unknown / null）；由界面层负责传入今天。
- **公平性**：任何判断函数都不得读取 `school_name`。
- **联合求解**：SEARCH_LIMIT_REACHED 不等于无解，也不得声称全局最优；INFEASIBLE 不得悄悄放松约束；`verifyPlan` 独立复核，不依赖求解器自己的可行性标记。所有结果都是模拟。

### 数据加载（`lib/data.ts`）

页面读取仓库数据（`data/opportunities.json`、`data/profiles.json`）一律通过 `lib/data.ts`，不要在 `app/` 里直接 `import … from '@/data/*.json'` 再 `as unknown as …`。

```ts
loadCatalog(): { opportunities: Opportunity[]; rejected: RejectedRecord[]; warnings: { id: string; warnings: string[] }[] }
loadSampleProfiles(): { profiles: StudentProfile[]; rejected: RejectedRecord[] }
catalogOpportunities(options?: { demo?: boolean }): Opportunity[]        // 正式模式不含示例机会，见「⑧ 上线版契约」
findCatalogOpportunity(id: string | null | undefined, options?: { demo?: boolean }): Opportunity | null
isDemoMode(value?: string): boolean
filterCatalogForMode(list: readonly Opportunity[], demo: boolean): Opportunity[]
sampleProfiles(): StudentProfile[]
// 纯函数，可注入任意数据：
partitionOpportunities(raw: unknown): ReturnType<typeof loadCatalog>
partitionProfiles(raw: unknown): ReturnType<typeof loadSampleProfiles>
type RejectedRecord = { id: string | null; index: number; errors: string[] }  // index：原数组位置（0 起）；整个文件不是数组时为 -1
```

- **会被拒绝（不进页面，进 `rejected`，不抛异常）**：`validateOpportunity` / `validateProfile` 报出的结构性错误——缺必需字段、类型错、枚举取值错、日期格式非法、违反底线（没有 http(s) `official_url`、没有 `verified_on` / `verified_by`、`user_posted` 却不是 `is_sample: true`）；整个文件不是数组；id 重复（保留第一条通过校验的，后面同 id 的拒绝）；示例档案不是 `is_sample: true`。
- **不会被拒绝**：官网没写的信息写 `null`（= unknown，合法）；截止日期已过（不读时钟，不是数据错误）；多余字段（原样保留）。`opportunityWarnings` 的提醒只放进 `warnings`，不影响通过。
- 纯同步、无 IO（JSON 由打包器内联）、不读时钟；结果在模块内缓存，对外每次返回数组的浅拷贝（记录对象共享，不要修改）。开发环境有被拒绝的记录时 `console.warn` 一次，生产环境不输出。
- 用户在浏览器里发布的机会（`loadUserPostedOpportunities`）不经过这里，仍由 `lib/store.ts` 读取时校验。

### 浏览器存储 `lib/store.ts`

`lib/store.ts`（主导）封装 localStorage，键名 `oc:v1:*`，SSR 安全（服务器端读返回默认值，写 / 清除为空操作）；JSON 损坏或形状不对时回退默认值，列表逐条丢弃非法条目，不抛异常。
- **页面不直接读写 localStorage**，一律用下面的函数（`readJSON` / `writeJSON` / `removeKey` / `storageKey` / `STORE_KEYS` 是底层工具，页面不要用）；需要新的键找主导。
- **读取放在挂载后的 effect 里**（React 的 `useEffect`），不要在渲染时读，否则首屏会不一致（hydration mismatch）。
- **日期一律由调用方传入**（`on` / `taken_on` / `updated_on` 等）：存储层不读系统时钟；唯一例外是生成 id 与分享句柄（`createEmptyProfile`、`createJournalEntry`、`defaultShareSettings` 用 `crypto.randomUUID`，不可用时回退为时间戳 + 计数）。

第一阶段（不变）：`loadProfile / saveProfile / clearProfile`、`loadEvidence / addEvidence / removeEvidence`（证据存在档案里）、`loadSavedOpportunityIds / saveSavedOpportunityIds / toggleSavedOpportunity / clearSavedOpportunityIds`、`loadGrants / saveGrants / grantsFor / clearGrants`、`clearAll`（现在也会清除第二阶段新增的键）。

上线版新增：`sync_meta`（同步记账，见「⑧ 后端」）、`organizer_import`（主办方导入的名单：`loadOrganizerImport / saveOrganizerImport / clearOrganizerImport`，不同步、不进备份，见「⑧ 主办方导入的名单」）。

**主办方 grants：追加与按 id 撤回**（第三阶段新增；上面四个 grants 函数的行为不变）
- **页面不要直接操作 localStorage，也不要为了加 / 删几条而先 `loadGrants` 再整体 `saveGrants`**：主办方端的桥用 `addGrants` 写入、`removeGrants` 撤回；学生端照旧用 `grantsFor` / `loadGrants` 读取。
- `addGrants(grants: ResourceGrant[]): ResourceGrant[]` —— 追加：过不了 `isGrant` 的条目（如缺 `opportunity_id`、缺 `id` / `student_id`、不是对象）丢弃；**每条一律强制 `is_sample: true`**（本应用里所有支持都是模拟的，学生端靠它显示 "Simulated support"；与 `lib/backup.ts` 导入时的做法一致；不修改调用方传入的对象）；按 `id` 去重——同 id 的新条目替换已存的旧条目（保持旧条目的位置），同一批里同 id 以最后一条为准；新 id 接在末尾。返回写入后存储里的完整列表。传入的不是数组、或没有合法条目时不写入，返回当前列表。
- `removeGrants(ids: string[]): ResourceGrant[]` —— 只删除给定 id 的条目，别的学生、别的机会、别的键都不动；id 不存在不报错；非字符串的 id 忽略；传入的不是数组视为空。返回剩余列表。
- `grantsByIntervention(interventionId: string): ResourceGrant[]` —— 某个措施（`Intervention.id`）写出的全部 grants（所有学生、所有机会）；没有 `intervention_id` 的不取。用途：主办方页面刷新后找回「这次应用写入了哪些」，再交给 `removeGrants` 撤回（建议桥写入时带上 `intervention_id`，并用可区分的 id，例如以措施 id 为前缀）。
- 失败不抛异常：SSR、存储被禁用或写入失败（如配额满）时，`addGrants` / `removeGrants` 返回存储里实际的（未改变的）列表——SSR 下为 `[]`。调用方检查返回列表里是否包含（或已不含）这些 id 来判断是否成功。`addGrants` / `removeGrants` 写回的是 `loadGrants()` 读得出来的列表，所以存储里原本就读不出来的非法条目会被顺手清掉。`grantsByIntervention('')` 返回 `[]`。
- 只有 `status: 'approved'` 的 grant 才化解障碍；写入 pending 的 grant 只会让学生端显示「尚未生效」的提示。可达 ≠ 录取。

第二阶段新增（新键：`journal`、`materials`、`plan_snapshots`、`user_posted_opportunities`、`share_settings`、`invitations`）。**Journal 与材料都按 `profile_id` 隔离**：同一浏览器里可能切换示例档案，各档案的 Journal、材料互不影响；读写时都带上当前档案的 `profile_id`。

**档案与证据**
- `createEmptyProfile(displayName?: string): StudentProfile` —— 纯构造、不写存储：非示例档案（`is_sample: false`），`display_name` 缺省 `'My profile'`，`evidence: []`，其余字段都不填（= 没填）。
- `updateProfile(patch: Partial<Omit<StudentProfile, 'id' | 'evidence'>>): StudentProfile | null` —— 把 patch 合并到当前档案并保存，返回保存后的档案；没有档案时先用 `createEmptyProfile()` 建一个再合并。**patch 中 `undefined` = 不改该字段；`null` = 清空该字段（保存为 null，判断时等于「没填」）**。`id`、`evidence` 不能通过 patch 修改（运行时也忽略）；`display_name` / `is_sample` 不接受 null（忽略）；示例档案编辑后 `is_sample` 仍为 true，除非 patch 明确给出 `is_sample`。写入失败（含 SSR）返回 null。
- `updateEvidence(evidenceId: string, patch: Partial<Omit<EvidenceItem, 'id'>>): StudentProfile | null` —— 修改一条证据（状态、标题、技能、链接、`prep_item_ids` 等），返回更新后的档案。**找不到档案或该证据时返回 null，且不写存储**。`undefined` = 不改；`null` = 清空，只对可空字段 `url` / `description` 生效，必填字段（`title` / `kind` / `skills` / `status` / `added_on`）忽略 null；要清空 `prep_item_ids` 传 `[]`（它不接受 null）；`id` 不能改。
- `prepLinkKey(opportunityId: string, prepItemId: string): string` —— 返回 `<opportunity_id>:<prep_item_id>`（证据关联准备项的推荐写法）。
- `linkEvidenceToPrep(evidenceId: string, opportunityId: string, prepItemId: string): StudentProfile | null` —— 把该键写入证据的 `prep_item_ids`（去重），返回更新后的档案；档案 / 证据不存在返回 null。
- `unlinkEvidenceFromPrep(evidenceId: string, opportunityId: string, prepItemId: string): StudentProfile | null` —— 解除关联（同时对剩余项去重；原本没关联也返回档案）；档案 / 证据不存在返回 null。

**Quest Journal**（按 (`profile_id`, `opportunity_id`) 唯一；条目只存 `material_ids`，材料见下一组）
- `loadJournal(profileId?: string): JournalEntry[]` —— 传 `profileId` = 只返回该档案的条目；不传 = 所有档案。损坏回退 `[]`，非法条目逐条丢弃，同 (`profile_id`, `opportunity_id`) 重复时保留第一条；条目内的 `history` / `tasks` 逐条过滤，`material_ids` 只留字符串并去重。
- `saveJournal(entries: JournalEntry[]): boolean` —— 整体保存（**覆盖所有档案的条目**；同 (`profile_id`, `opportunity_id`) 只留最后一条）；SSR / 写入失败返回 false。
- `getJournalEntry(profileId: string, opportunityId: string): JournalEntry | null`。
- `createJournalEntry(profileId: string, opportunity: Pick<Opportunity, 'id' | 'official_url'>, on: ISODate): JournalEntry` —— 纯构造、不写存储：`application: 'preparing'`、`submitted_on: null`、`eligibility_confirmation: 'unconfirmed'`、`decision: 'pending'`、`participated: null`、`history: [{ event: 'added', on }]`、无任务、无材料、`official_url` 抄自机会。
- `upsertJournalEntry(entry: JournalEntry): JournalEntry[]` —— 新增或替换（替换时保持原位置），返回**该档案**（`entry.profile_id`）更新后的条目列表；形状不对时不写，返回该档案现有列表（连 `profile_id` 都没有时返回 `[]`）。
- `removeJournalEntry(profileId: string, opportunityId: string): JournalEntry[]` —— 删除该档案在该机会上的条目，返回该档案剩下的条目。**删除条目不删材料**（可复用材料可能还被别的条目用；不再需要的材料用 `removeMaterial` 删）。
- `recordJournalEvent(profileId: string, opportunityId: string, event: JournalEvent, on: ISODate): JournalEntry | null` —— 记录一个事件：用 `lib/journal.ts` 的 `applyJournalEvent` 更新对应字段（见 `JournalEvent`）并在 `history` 追加 `{ event, on }`；与 `history` 最后一条相同（同一事件、同一天）时不重复追加，中间隔了别的事件则照常追加。条目不存在或事件非法返回 null。不阻止不合常理的顺序（页面引导，见「页面必须遵守的约定」）。接受第三阶段的更正事件；`on` 可以是过去的日期（补记），存储层不检查是否晚于当天（由页面用 `resolveRecordDate` 限制）。
- `toggleJournalTask(profileId: string, opportunityId: string, taskId: string, done: boolean, on?: ISODate): JournalEntry | null` —— `done: true` 时 `done_on = on`（没传为 null），`done: false` 时 `done_on = null`；条目或任务不存在返回 null。
- `clearJournal(profileId?: string): void` —— 不传 = 清空全部条目（所有档案）；传 = 只清该档案的条目。

**申请材料**（单独存，按 `id` 唯一；**可复用材料只有一条记录**，被多个条目的 `material_ids` 引用，改一次状态所有引用它的条目都看到）
- `loadMaterials(profileId?: string): Material[]` —— 传 `profileId` = 只返回该档案的；不传 = 全部。损坏回退 `[]`，非法条目逐条丢弃，同 id 重复时保留第一条。
- `upsertMaterial(material: Material): Material[]` —— 新增或替换（按 id，替换时保持原位置），返回该档案（`material.profile_id`）更新后的材料列表；形状不对时不写，返回该档案现有列表（连 `profile_id` 都没有时返回 `[]`）。
- `removeMaterial(id: string): boolean` —— 删除一份材料，并从所有 Journal 条目的 `material_ids` 里移除它；返回是否找到并删除（SSR / 不存在为 false）。
- `setMaterialStatus(id: string, status: MaterialStatus): Material | null` —— 设置材料状态；材料不存在或状态非法返回 null。
- `clearMaterials(profileId?: string): void` —— 不传 = 清空全部材料（并清空所有条目的 `material_ids`）；传 = 只清该档案的材料（并清空该档案条目的 `material_ids`）。

**规划快照**
- `loadPlanSnapshots(opportunityId?: string, profileId?: string): PlanSnapshot[]` —— 旧 → 新（按 `taken_on`，同一天按插入顺序）；可按机会、档案过滤（不传 = 不过滤）。
- `pushPlanSnapshot(snapshot: PlanSnapshot, keep = 5): PlanSnapshot[]` —— 追加一个快照（同 id 先移除旧的，新的算作最新插入）；**每个 (`profile_id`, `opportunity_id`) 按插入顺序只保留最近插入的 `keep` 条（缺省 5，至少 1）**，刚推入的一定保留（即使它的 `taken_on` 比已有的都早）；**返回该 (`profile_id`, `opportunity_id`) 保留下来的快照（按 `taken_on` 旧 → 新）**，不是全部快照。
- `latestPlanSnapshot(opportunityId: string, profileId: string): PlanSnapshot | null`。
- `clearPlanSnapshots(opportunityId?: string): void` —— 不传 = 清空全部；传 = 只清该机会的快照（所有档案）。

**用户发布的机会**（Connect 本地示例）
- `loadUserPostedOpportunities(): Opportunity[]` —— 不是 `source_tier: 'user_posted'` 且 `is_sample: true` 的条目一律丢弃。
- `addUserPostedOpportunity(opp: Opportunity): Opportunity[]` —— 添加（同 id 替换），**传入的 `source_tier` / `is_sample` 一律被覆盖为 `'user_posted'` / `true`**（用户发布的机会永远不能伪装成官网核实的机会）；返回更新后的列表。
- `removeUserPostedOpportunity(id: string): Opportunity[]` —— 删除并返回剩下的列表。
- `clearUserPostedOpportunities(): void`。

**分享设置**（Connect 本地示例；按 `profile_id` 唯一）
- `defaultShareSettings(profileId: string, on: ISODate, shareHandle?: string): ShareSettings` —— 纯构造：什么都不分享；`shareHandle` 不传时新生成一个不透明句柄（每次调用都不同——要让句柄稳定，请保存，或用 `getOrCreateShareSettings`）。
- `loadShareSettings(profileId: string): ShareSettings | null` —— 没有（或损坏）返回 null。
- `getOrCreateShareSettings(profileId: string, on: ISODate): ShareSettings` —— 有就返回；没有就用 `defaultShareSettings` 新建并保存（从此 `share_handle` 稳定）。SSR / 写入失败时仍返回新建的默认设置（未保存，句柄下次会不同）。
- `saveShareSettings(settings: ShareSettings): boolean` —— 按 `profile_id` 替换；形状不对、`share_handle` 已被别的档案使用、SSR 或写入失败返回 false。
- `profileIdForShareHandle(handle: string): string | null` —— 学生自己的浏览器里由句柄对回档案 id（邀请只带句柄）；找不到返回 null。
- `clearShareSettings(profileId?: string, on?: ISODate): void` —— 不传 = 清空全部分享设置（含句柄）；传 = 撤回该档案的分享：**恢复默认（什么都不分享）但保留原 `share_handle`**，这样已有的邀请与屏蔽仍然对得上（`updated_on` 用 `on`，没传沿用原日期）；该档案没有设置时什么都不做。
- `buildSharedProfileView(profile: StudentProfile, settings: ShareSettings | null): SharedProfileView | null` —— 纯函数，**只输出学生已授权的字段**：`share_handle` 抄自 settings（不含档案 id）；证据只含被勾选且档案里确实存在的，只取 `id` / `title` / `kind` / `skills` / `status`；技能只含被勾选且档案里确实有的；`interests` 仅在 `share_interests` 为 true 时给出；空白的 `collaboration_note` 视为 null；`alias` 为 `'Sample student'`（示例档案）或 `'Student'`。永不包含档案 id、显示名、学校名、地区、联系方式、身份标签、年级、预算。**settings 为 null、属于别的档案、没有 `share_handle`、或最终什么都没分享时返回 null**；档案损坏时不抛异常。

**邀请**（Connect 本地示例；**按 `share_handle` 关联**，发布者不知道档案 id）
- `loadInvitations(shareHandle?: string): Invitation[]` —— 可按被邀请学生的 `share_handle` 过滤（学生页面：先 `loadShareSettings(profileId)?.share_handle`，再用它读取）；非法条目（含 `is_sample` 不为 true 的）逐条丢弃。
- `saveInvitations(list: Invitation[]): boolean` —— 整体保存，`is_sample` 强制为 true；SSR / 写入失败返回 false。
- `addInvitation(inv: Invitation): Invitation[]` —— 添加（同 id 替换，`is_sample` 强制为 true），返回更新后的全部邀请。它不检查发布者是否已被屏蔽，显示前请用 `blockedPublisherIds` 过滤。
- `setInvitationStatus(id: string, status: InvitationStatus, on: ISODate): Invitation | null` —— 改为 `pending` 时 `responded_on = null`，否则 `= on`；邀请不存在或状态非法返回 null。
- `blockedPublisherIds(shareHandle: string): string[]` —— 该句柄（学生）屏蔽了的发布者 id（来自状态为 `blocked` 的邀请，去重）。
- `clearInvitations(): void`。

**地图视图偏好**（第四阶段新增键：`view_preference`）
- `loadViewPreference(): ViewPreference` —— 没存过、值非法、JSON 损坏、SSR 或 localStorage 不可用时返回 `'adventure'`（常量 `DEFAULT_VIEW_PREFERENCE`，与地图页现有默认一致：不带 `?view=classic` 时显示冒险地图）。
- `saveViewPreference(v: ViewPreference): void` —— 值非法时不写；SSR / 写入失败静默忽略，不抛错。
- 本次只提供存储函数，地图页尚未接入（仍用 URL 参数 `?view=classic`）。

**全部清除**
- `clearAll(): void` —— 清除本应用（当前版本）写入的所有键，含第二阶段新增的六个键与第四阶段的 `view_preference`。

### 数据备份（`lib/backup.ts`）

没有账号和后端，这个文件是学生唯一的备份方式（本地文件，不是同步）。页面 `/data`（"Your data"）在浏览器内导出 / 导入 / 全部清除，不上传任何内容（不用 fetch）。

- 纯函数（不读写存储、不读系统时钟、不抛异常）：
  - `buildBackup(data: Partial<BackupData>, exportedOn: ISODate): BackupFile` —— 只取白名单键组装。
  - `parseBackup(input: unknown): { ok: true; backup: BackupFile; warnings: string[] } | { ok: false; error: string }` —— 接受文件文本或已解析的对象。
  - `summarizeBackup(backup: Pick<BackupFile, 'data'>): BackupSummary` —— 档案有无 / 是否示例 / 显示名，以及证据、收藏、grants、Journal、材料、快照、用户发布的机会、分享设置、邀请的条数。
  - `backupFileName(on: ISODate): string` —— `opportunity-compass-backup-YYYY-MM-DD.json`。
- 存储胶水（只在浏览器 effect / 事件处理里调用）：
  - `collectBackupData(): BackupData` —— 用 store 现有的 load 函数读全部（所有档案）。
  - `applyBackup(backup: BackupFile): { ok: true; warnings: string[] } | { ok: false; error: string }` —— **整体替换**：先用 `parseBackup` 再校验一遍，再 `clearAll()`，再逐类写入；不合并。任何一项写入失败（如配额满）时恢复导入前的原始内容并返回失败；没有 localStorage 时返回失败。
- 文件格式：`{ app: 'opportunity-compass', format_version: 1, exported_on: ISODate | null, data: BackupData }`；`BackupData` 的键与 `STORE_KEYS` 的值一一对应：`profile`、`saved_opportunity_ids`、`grants`、`journal`、`materials`、`plan_snapshots`、`user_posted_opportunities`、`share_settings`、`invitations`、`view_preference`（第四阶段新增；`ViewPreference | null`，null = 文件里没有或值非法，导入时不写、读取回到默认；**旧备份文件没有这个键照常导入**；值非法时丢弃并 warning；`collectBackupData` 只导出真正存过的偏好，没存过为 null；`summarizeBackup` 不统计它）（新增存储键时必须同时加进备份，测试会检查）。
- 版本规则：`format_version` 必须是正整数；比当前（`BACKUP_FORMAT_VERSION = 1`）新的拒绝并提示是更新版本导出的；格式变化时升级版本号，旧版本的文件继续可读。
- 校验规则：
  - 拒绝（英文错误）：超过 2 MB（`MAX_BACKUP_BYTES`，按 UTF-8 字节）、不是 JSON 或无法解析（含超深嵌套，统一提示 "This file could not be read as a backup."）、`app` 不对、版本非法或过新、没有 `data` 对象。
  - 每一类用 store 读取时的同一套单条规则过滤（`STORE_VALIDATORS`，由 `lib/store.ts` 只读导出，行为不变）：坏条目、重复条目丢弃，并在 `warnings` 里写明哪一类丢了几条；某一段不是数组时整段跳过并 warning；未知段落忽略并 warning；档案里非法的 `birth_date` 改为 null 并 warning。一条坏数据不会毁掉整个导入。
  - 防原型污染：解析时丢弃所有名为 `__proto__` / `constructor` / `prototype` 的键；不做深合并，输出只含白名单键。
  - 去重规则与 store 一致：Journal 按 (profile_id, opportunity_id)、分享设置按 profile_id 且同一 share_handle 不能属于两个档案、其余按 id（收藏按值）。
  - **导入的 grants 一律强制 `is_sample: true`**（本应用没有真实的主办方发放渠道，所有 grants 都是示例 / 模拟；做法同 `saveInvitations` 对邀请的处理）：原文件里 `is_sample` 不是 true 的条数写进 `warnings`。`parseBackup` 与 `applyBackup` 两处都强制；`lib/store.ts` 的 `saveGrants` / `isGrant` 行为不变。
  - Journal 条目的 `official_url` 不是 http(s) 链接时置为空字符串（条目保留，界面不显示链接），并 warning。

### 日历导出（`lib/calendar.ts`）

纯函数，不读系统时钟、不读 localStorage、不抛异常；页面在浏览器里用 Blob 下载生成的文本，不发送到任何地方。

- `buildDeadlineCalendar(items: unknown, options: unknown): CalendarResult`
  - `items`：`CalendarItem[]` = `{ opportunity_id, title, deadline: ISODate | null, deadline_note?, official_url?, application?, program_start?, program_end? }`（`program_*` 取自 `Opportunity.time_commitment.start_date / end_date`）。
  - `options`：`{ generatedOn: ISODate, includeProgramDates?: boolean }`；`generatedOn` 用作 `DTSTAMP`（非法时用固定的 `19700101T000000Z`）。
  - 返回 `{ ics, included, program_included, skipped }`：`ics` 为 iCalendar 文本；`included` / `program_included` 为生成了截止 / 参与期事件的机会 id；`skipped` 为 `{ opportunity_id, title, reason: 'no_deadline' | 'invalid_deadline' | 'withdrawn' }[]`，页面据此如实告诉学生哪些没进日历。
- 规则：
  - 每个合法截止日期一个**全天事件**（`DTSTART;VALUE=DATE`，`DTEND` 为次日），`SUMMARY` = `Deadline: <title>`；截止时间（`deadline_note`）**只写在 `DESCRIPTION` 里**，并附 "Check the official page for the exact time."、官网链接与固定说明句。`URL` 只接受 http / https。
  - `includeProgramDates` 为 true 且起止日期都合法、结束不早于开始时，另加全天多日事件 `Program: <title>`（`DTEND` = 结束日次日）。截止日期缺失不影响参与期事件。
  - **不含提醒**（没有 `VALARM`）；页面说明学生在自己的日历里加提醒，不得声称「提醒已设置」。
  - 跳过：没有截止日期、日期非法（严格 `YYYY-MM-DD`，如 `2027-02-30` 非法）、`application === 'withdrawn'`；非对象条目、没有字符串 id 的条目、重复 id（保留第一个）静默忽略。
  - 格式：`VERSION:2.0`、`PRODID`、`CALSCALE:GREGORIAN`、`METHOD:PUBLISH`；CRLF 换行；TEXT 转义 `\\`、`;`、`,`、换行，去掉其他控制字符；超过 75 个 UTF-8 字节的行折行（不切断多字节字符）；`UID` = `<清洗后的 id>-deadline@opportunity-compass` / `-program@…`，清洗过的 id 附原 id 的哈希以保持唯一，同输入输出完全相同。

---

## ③ 目录归属（只改自己的）

| 负责人 | 目录 / 文件 |
|---|---|
| 主导 | `lib/types.ts`、`lib/store.ts`、`CONTRACT.md`、`lib/eligibility/`、`lib/reachability/`、`lib/path/`、`lib/gap/`（第二阶段新增）、`lib/planner/`（新增）、`lib/match/`（新增）、`lib/validation.ts`、`lib/tags.ts`（新增）、`lib/journal.ts`（新增）、`lib/format.ts`、`lib/backup.ts`（新增）、`lib/calendar.ts`（新增）、`lib/data.ts`（新增）、`lib/` 根目录的共享测试（`lib/*.test.ts`，如 `lib/fairness.test.ts`、`lib/fairness-p2.test.ts`、`lib/store.test.ts`、`lib/demo-mainline.test.ts`）、`data/profiles.json`、`package.json`、`package-lock.json`、配置文件（`tsconfig.json`、`next.config.ts`、`eslint.config.mjs`、`vitest.config.mts`）、`app/layout.tsx`、`app/page.tsx`、`app/data/`（新增，"Your data" 页面） |
| 主办方端与 Connect 负责人（目前由主导代管，之后可能交接） | `lib/joint/`、`app/organizer/`、`data/scenarios/`（不变）；`lib/connect/`（新增）、`app/connect/`（新增）、`data/connect/`（新增） |
| 队友 A | `data/opportunities.json`、`app/quests/` |
| 队友 B | `app/map/`、`app/passport/`、`app/journal/`（新增）、`components/rpg/`、`app/globals.css`、`app/tokens.css`、`app/base.css` |

**上线版新增目录**（2026-11-30，任务书 `private-docs/launch/`）：主导 `lib/sync/`、`lib/auth/`、`lib/outcomes/`、`app/account/`、`app/legal/`、`supabase/`（除 `connect_` / `organizer_` / `evidence_review_` 开头的迁移）、`e2e/`、`.github/workflows/`；Charles（主办方端与 Connect 负责人）`lib/organizer-import/`、`lib/blind-spots/`、`lib/organizer-cloud/`（C6，2026-12-07 补记）、`lib/evidence-review/`（B6 后端，2026-12-07）、`supabase/migrations/connect_*`、`supabase/migrations/organizer_*`、`supabase/migrations/evidence_review_*`；队友 A `data/archive/`、`lib/intake/`、`app/admin/intake/`、`app/about/`、`app/guide/`、`scripts/opportunities/`；队友 B `messages/`（多语言文本）、`public/manifest.webmanifest`、`public/icons/`、Service Worker 文件。

需要改别人目录里的东西：找对方，或在群里说明后由对方改。

- **`lib/metrics/`**（第四阶段新增）：联合求解与基线的指标（`reliability.ts`、`format.ts`）归 Charles；学生端指标（`route-checker.ts`、`student-reliability.ts`、`format-student.ts`）归主导。入口 `run.metrics.ts`，用 `npm run metrics` 运行（只打印，不断言）。

- **首页 `app/page.tsx`**：归主导；本阶段的首页改版交给队友 B 做，改之前在群里说一声即可。

- **新增依赖**：先在群里说一声，由主导统一加到 `package.json` / `package-lock.json`，避免 lockfile 冲突。
- **`app/layout.tsx`**：队友 B 做全站样式需要改时可以直接改，改之前在群里说一声。

---

## ④ 分支规则

- 第二阶段每人只在自己的分支提交（从最新的 `main` 切出）：主导 `feat/core-p2`、主办方端与 Connect 负责人 `feat/joint-p2`、队友 A `feat/quests-p2`、队友 B `feat/map-p2`。
- **上线版起**：一项任务一个分支，名字用任务编号，如 `feat/l2-auth`、`feat/c1-organizer-import`、`feat/a1-intake`、`feat/b1-i18n`。
- **不直接推 `main`**。合并一律走 Pull Request，由主导检查后合并，合并方式选 **Create a merge commit**。**PR 一律由 Zerune0 本人点合并**：Vercel 只为项目成员的提交自动部署，别人点合并的提交不会上线。
- 开 PR 之前：先把最新的 `main` 合进自己的分支；本地跑通 `npm run build`、`npm test`、`npx tsc --noEmit`、`npm run lint` **四条**。
- 提交信息里不加任何 AI 署名（`Co-Authored-By`、`Generated with …` 等）。
- **一个工作目录只给一个 AI 会话用**：两个会话同时在同一个文件夹里切分支、开服务，会互相覆盖。要并行就各自克隆一份。

---

## ⑤ 数据约定

- `data/opportunities.json`：每条机会必须**真实**，有 `official_url`（主办方官网）、`verified_on`（核实日期）、`verified_by`，**由人打开官网确认**。AI 给的机会信息不直接采用。
- 每条官方要求都要有 `source_text`（官网原文）。看不清的要求用 `type: 'manual'`（结果为 unknown，提示向官方确认），不要猜。
- **团队建议的准备项一律 `required_for_application: false`**，`source_text` 写明是团队建议（如 "Team suggestion — not an official requirement"）。`required_for_application: true` 只留给官网明确要求的准备项，并在 `source_text` 里摘录官网原文（`planRoutes` 据此把步骤标成 `official_requirement`；引擎不会反过来识别「写了 true 的团队建议」）。
- **准备项 `source_text` 的写法**：官方必需的准备项（`required_for_application: true`）以 `Official excerpt: "<官网原文>"` 开头，引号后面可以跟我们自己的核实说明（核实人、日期、来源链接、「小时数和费用是团队估计」等）。引擎凭这个前缀判为官方要求（说明里出现 "team" 不影响）；页面只把引号里的内容显示为主办方原文，说明部分标为我们的说明。引号支持直引号 `"…"`（原文内部可以含弯引号）和弯引号 `“…”`。团队建议仍写 `Team suggestion…` 且 `required_for_application: false`。没有这个前缀的旧写法仍按「不含 team / not an official」的保守规则判别。
- 示例学生、示例发布者、示例主办方、模拟结果：数据里标 `is_sample: true`。**界面文字统一用英文**：示例数据标 `Sample`，模拟结果标 `Simulated`，占位标 `Placeholder`。
- 不把模拟结果说成真实影响；可达 ≠ 录取；本地示例 ≠ 真实连接。
- **来源等级 `source_tier`**：`official`（由人打开主办方官网核实；`data/opportunities.json` 的真实机会都是这一级，缺省即按它处理）/ `trusted_aggregator`（来自可信的机会汇总站，仍需以主办方官网为准）/ `user_posted`（用户发布；本阶段只来自 Connect 的本地示例，发布者是标 `Sample` 的虚构账户）。界面上**用户发布的机会必须与官网核实的机会用不同标记**，不得显示为「已核实」，并且它**一定同时是示例**（`is_sample: true`，界面同时标 `Sample`）。
- **示例档案**（`data/profiles.json`，现在 4 个，全部 `is_sample: true`，显示名带 `Sample`）：
  - `sample-maya`：11 年级，加州城市；每周 4 小时、预算 20 美元；只有手机；有一条自报的 Python 证据；声明了低收入、第一代大学生等身份。
  - `sample-leo`：10 年级，蒙大拿州乡村；没有交通工具（最近的城市单程两小时）；有笔记本与家庭网络；每周 10 小时、预算 40 美元（第二阶段补上）；年龄、国籍、身份标签没填（相关判断为 unknown）。
  - `sample-ana`：12 年级，纽约州郊区；交通可靠、设备齐全；每周 12 小时、预算 200 美元；会 python 与 data_analysis，没有证据。
  - `sample-noor`（第二阶段新增）：`grade: 13` = 本科第 1 年（大一），俄亥俄州郊区；交通有限（公交只在工作日运行）；有笔记本与手机；每周 5 小时、预算 30 美元；有一条自报的 Python 项目证据；身份为本科生、第一代大学生。用于查看面向本科生的机会。
- **领域标签**：`Opportunity.fields` 与档案的 `interests` 用同一套标签，数据里推荐统一写成小写加下划线（如 `computer_science`）。目前 `data/opportunities.json` 的 `fields` 里还有连字符写法（如 `biomedical-research`）；比较时一律用 `lib/tags.ts` 的 `normalizeTag`（连字符、下划线、空格、大小写视为相同），所以写法不同不影响 `explainMatch` / `findAlternatives` 的结果。页面做领域筛选时也必须用 `normalizeTag`。
- **参与形式**：官网没写清是线上还是线下，`location.format` 就填 `unknown`，不要填 `hybrid`（「在线申请」不是线上参与的证据）。线下 / 混合项目尽量填到州 / 城市；只有国家时引擎会把地点列为待确认（`missing_info` 含 `opportunity.location`，交通可靠的学生也不会得到「可达」）。
- 测试用的虚构机会写在测试文件里，链接用 `example.com`，不要混进 `data/opportunities.json`。
- 学生填写的内容默认只存浏览器 localStorage；上线版接入后端后，登录的学生可以选择云端同步（规则见「⑧ 上线版契约」），不登录时行为不变。API key 只放 `.env`（线上放 Vercel 环境变量），绝不提交进仓库。
- 正式模式（`NEXT_PUBLIC_DEMO_MODE=0`）下不出现任何示例机会；示例机会（如 `sample-climate-code-club-2027`）只为演示存在，必须标 Sample、不显示官方链接（规则见「⑧ 上线版契约」）。
- 不做排行榜、抽卡、签到；不用游戏进度锁住真实机会。

---

## ⑥ 改动契约的流程

- 修改 `CONTRACT.md` 或 `lib/types.ts`：**先找主导**，说明要改什么、为什么、影响谁；主导确认（并经用户批准）后由主导修改并通知全员。
- 不要在自己的分支里私自改这两个文件；需要临时类型就在自己的目录里定义，之后再提议合并进契约。
- 发现代码与本文不一致：告诉主导，不要自己改约定。

---

## ⑦ 本地运行

```bash
npm install        # 安装依赖
npm run dev        # 本地开发，打开 http://localhost:3000
npm test           # Vitest，运行 lib/**/*.test.ts
npm run build      # 生产构建（提交前必须通过）
npx tsc --noEmit   # 类型检查（开 PR 前必须通过）
npm run lint       # ESLint（开 PR 前必须通过）
```

---

## ⑧ 上线版契约（L1，2026-11-30）

比赛版已提交，项目进入「公开上线」阶段，任务书在 `private-docs/launch/`（主导 L1–L7、Charles C1–C6、队友 A A1–A6、队友 B B1–B6）。本节是各任务之间交换数据的约定。**全部向后兼容**：只新增类型、常量和可选参数，现有字段不改名、不删除、不改类型；后端尚未接入，表结构是草案，等用户确认选型后在 L2 落地。

### 新类型（`lib/types.ts` 末尾「上线版契约」一段）

| 类型 | 用在哪个任务 | 要点 |
|---|---|---|
| `AgeBand`、`AGE_BANDS` | L3 | `under_13` / `13_17` / `18_plus`；注册时只问出生年月，算出年龄段后不保存出生日；`under_13` 不开放注册 |
| `AccountRole`、`ACCOUNT_ROLES` | L2、C5、B6 | `student` / `organizer` / `reviewer` / `admin`；只有 `reviewer` 能核验发布者、审核任务、把证据标为 Reviewed |
| `ConsentRecord` | L3、L6、B5 | 文件（`terms` / `privacy` / `sync_sensitive` / `share_outcomes`）+ 版本 + 同意日期 + 撤回日期；条款更新后要求重新同意，旧记录保留 |
| `Account` | L2 | 不含姓名、学校、出生日；`profile_id` 指向学生自己的档案 |
| `OpportunityStatus`、`OPPORTUNITY_STATUSES` | A3 | `active` / `archived`；`archived` 移到「往届」，Journal 里照常显示并标「已截止」。目前是独立类型，`Opportunity` 上加不加可选字段 `status?` 由 A3 时再定 |
| `IntakeFieldState`、`IntakeDraft` | A1 | 每个字段 `draft` / `confirmed` + 官网原文；有任何 `draft` 字段不能导出；AI 起草的字段默认 `draft` |
| `OrganizerImportRow` | C1 | 匿名名单一行；**刻意不含**姓名、学校、邮箱、出生日；缺值为 `null`（未知）；`row` = 电子表格里显示的行号（表头 = 第 1 行，第一名学生 = 第 2 行） |
| `OrganizerImportRecord` | C1、C2 | 本机保存的导入名单：`{ imported_on: ISODate; rows: OrganizerImportRow[] }`，规则见「主办方导入的名单」 |
| `OutcomeStage`、`OUTCOME_STAGES`、`OutcomeRecord` | L6、B5、C6 | 五个阶段分别计数；`source` 区分 `self_reported` 与 `simulated`；匿名分享需要 `share_outcomes` 同意 |

### 演示模式（`lib/data.ts`）

```ts
isDemoMode(value?: string): boolean            // 默认读 process.env.NEXT_PUBLIC_DEMO_MODE
filterCatalogForMode(list: readonly Opportunity[], demo: boolean): Opportunity[]
catalogOpportunities(options?: { demo?: boolean }): Opportunity[]
findCatalogOpportunity(id, options?: { demo?: boolean }): Opportunity | null
```

- 开关是构建时环境变量 `NEXT_PUBLIC_DEMO_MODE`：`0` 或 `false` = **正式模式**，其余（包括没设置）= **演示模式**。默认演示模式，所以现在的线上站和全部测试不变；**正式公开推广前在 Vercel 设为 `0`**（主导负责）。服务端和浏览器读到同一个值，不会出现两边不一致。
- 正式模式：目录里不出现任何 `is_sample: true` 的机会，按 id 也找不到（详情页、地图页显示「找不到」）。Map 页的「一键示例地图」入口只在演示模式出现。
- 还没接入、由各自负责人做：Organizer 正式模式下只显示导入的数据、不显示示例场景（Charles C1）；页面上的「演示模式」标签与切换（队友 B）；Quest Board 的显示（队友 A，数据层已经过滤好，通常不用改）。
- 示例**档案**（Maya 等）两种模式都保留，作为「先试一试」的入口，界面照常标 Sample。
- **切换模式时清掉构建缓存**：本地只改这个变量再 `npm run build`，可能复用上一次构建的缓存，出现「页面一半是演示模式、一半是正式模式」（L1 实测遇到过）。本地切换前先 `rm -rf .next`；Vercel 上改了这个变量后，用 Redeploy 并**取消勾选「Use existing Build Cache」**。

### 主办方导入的名单（C1 / C2，2026-12-01）

- **`Scenario.origin?: 'sample' | 'imported'`**：缺省 = `'sample'`（向后兼容），读取一律用 `scenarioOrigin(s)`（`lib/types.ts`）。`Scenario.is_sample` 从字面量 `true` 放宽为 `boolean`。规则：`origin: 'imported'` ⇒ `is_sample: false`（导入的是匿名的真实名单，不标「示例」）；示例场景一律 `is_sample: true`，界面照常标「示例 / 模拟」。无论哪种来源，求解结果都只是模拟 / 可达，不是真实影响、不是录取。`solveJoint` / `verifyPlan` 不读这两个字段，行为不变；`lib/joint` 里只给示例数据用的形状检查（`assertScenarioShape` 等）仍要求 `is_sample: true`，导入的场景不要经过它们。
- **存储键 `organizer_import`**（完整键名 `oc:v1:organizer_import`，`STORE_KEYS.organizerImport`），值是 `OrganizerImportRecord`（只存原始行和导入日期，C2 用 `rosterToScenario` 重新拼场景）。函数：`loadOrganizerImport(): OrganizerImportRecord | null`（没存过 / JSON 损坏 / 形状不对 → `null`，任何一行不对整份无效）、`saveOrganizerImport(record): boolean`（形状不对不写、返回 false；整份替换）、`clearOrganizerImport()`。
- 规则：只留在这台设备——**不在 `SYNC_KEYS`**（不同步到云端，也不记同步修改时间）、**不进备份 / 导出**（`lib/backup.ts`、/data 页）；`clearAll`（「Delete everything」）、退出时的「从这台设备清除」、以及导入备份（先 `clearAll` 再写）都会清掉它。
- **导入名单页面上的数字一律分档**（C2 评审后用户决定；逐格隐藏挡不住重叠分组的加减）：/organizer/import 的每列留空数、障碍汇总的每个格子与总数、What-if 的 R0 / R1 / G / L、「仍未覆盖」、每项措施服务的人数、名额占用、基线对比各行、公平底线的人数——任何学生数或对数都只显示档位：0 写「0」，1–9 写「fewer than 10」，10 及以上写宽度 10 的一档（10–19、20–29……）。由计数算出来的金额（每项措施的小计、总成本、余额）写成档位推出的范围（如 $250–$475）；不涉及计数的金额（固定成本、预算）照实。净值 N 不给数字，只在 G、L 两个档位不重叠时说哪边多。名单本身的大小（学生数、机会数、对数）照实。底层计算照旧确切，分档只在 `lib/joint/bands.ts` 做一次（导入名单的 lib 输出里没有确切计数）；带计数的英文说明句子不给页面。示例场景（虚构数据）的页面照旧显示确切数字。已知局限：在边缘处（例如某个档位碰到名单大小时）有时仍能推出一个小数目，页面如实说明；名单只在主办方自己的浏览器里。主办方自己项目的年级范围只留下不到 10 名学生（且排除了一些人）时，这次不给任何结果。**每次改第 1 步的设置都是一次新的查询：数字在每次查询里分档，但两次查询相比仍可能缩小到小组——这份名单只在主办方自己的浏览器里，不含姓名。**
- **搜索上限**：导入名单的 What-if 在求解器达到搜索上限时，如果一个简单的贪心方案通过独立复核、而且更好，就显示贪心方案（状态仍是 `SEARCH_LIMIT_REACHED`）；页面写明「搜索提前停止，这是找到的最好方案，没有证明最优」；求解器那句「不启用任何措施的占位方案」换成说明贪心方案的一句。示例场景不走这条路，输出不变。
- **机会盲点报告**（C3，`/organizer/blind-spots`，`lib/blind-spots/`）：只列「值得进一步查看的地区」这类线索，从不下结论；对导入名单只列出地区、不给任何地区的人数：只列学生不少于 10 名的地区，并在读者能用名单总人数和导入页两列留空数的档位推出的上界 s = n − 10·|L| − c 落在 0–9 时（s = 0 会公开「每处恰好 10 人」），从固定顺序的最后一个起去掉列出的地区，直到 s ≥ 10 或一个都不列。已知局限：这份地区列表与导入名单障碍汇总里地区资格那一行（Region (country or state)）的档位放在一起时，没有做联合分析，仍可能推出一个小数目。
- **云端保存与团队分享**（C6，`/organizer/cloud`，`lib/organizer-cloud/`，迁移 `organizer_0001` / `organizer_0002`）：存到云端的只有 `buildCloudSummary` 的结果（每个格子一个档位 + 名单的三个大小 + 评估日期），没有任何行；少于 10 名学生的名单不保存。**分享给队友改变了上面「名单只在主办方自己的浏览器里」的理由**：队友能读到分享的汇总——里面只有分档的格子和名单大小，但队友比较两份几乎相同名单的汇总（例如同一份名单加减一两个人之后各存一份），仍可能在档位边缘缩小到小组。这是已知局限，没有用技术手段挡住。汇总的**标题只有主人读得到**（2026-12-07 用户决定）：数据库对 `organizer_summaries.title` 不给客户端列权限，主人用 `organizer_my_summary_titles()` 取自己的标题；队友看到的是页面用固定字段生成的标签「Shared summary · 评估日期 · 学生数 students」（已翻译）。团队名仍是自由文字，队友读得到，页面提醒不要写学生姓名。成员离开、被移除或失去主办方身份时邀请码自动更换。

### 后端（L2，2026-11-30 用户确认用 Supabase）

迁移文件在 `supabase/migrations/`（主导；Connect 和主办方的迁移由 Charles 写，以 `connect_` / `organizer_` 开头），开通步骤见 `docs/backend-setup.md`。**只有配置了 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY` 才启用账号**（`lib/auth/supabase.ts` 的 `cloudConfigured()`）；没配置时没有登录入口，网站行为不变。每张表都开 RLS。

| 表 | 内容 | 谁能读写 |
|---|---|---|
| `accounts` | `id`（= 登录用户）、`age_band`（数据库约束只接受 `13_17` / `18_plus`）、`roles`（默认 `student`） | 本人只读；**只能通过 `create_my_account()` 建立**；本人不能改角色和年龄段（13–17 岁不能把自己改成成年），由 admin 用服务端密钥改 |
| `consents` | `ConsentRecord` + `account_id`；`accepted_on` 由数据库填（不能倒填）；撤回 = 填 `withdrawn_on`（只能改这一列、只能改一次、日期由数据库填），不删旧记录 | 本人 |
| `student_store` | 每行 = 一个同步键的整份数据（`account_id`、`key`、`data` jsonb、`revision`、`updated_at`）；`revision` 由数据库每次写入从全局序列取号，`updated_at` 也由数据库填；`key` 只能是 `SYNC_KEYS` | 本人 |
| 函数 `create_my_account(age_band, terms_version, privacy_version)` | 一次事务里建账号并写入条款与隐私政策的同意 | 本人 |
| 函数 `delete_my_account()` | 删除登录用户，上面三张表级联删除；未满 13 岁时用它删除刚建的登录记录 | 本人 |
| `organizer_*`（C6：团队、成员、邀请码、云端汇总、每月结果快照） | 见「主办方导入的名单」的云端一条和「自愿结果汇总」 | 只读、只给登录用户；汇总标题只有主人读得到；邀请码和每月快照客户端没有任何权限；组内少于 10 人的数字不返回 |
| 以后：`outcomes`（L6）、`connect_*`（C5） | 见各任务 | 按各自规则；组内少于 10 人的汇总不返回 |

- **同步单位是存储键**（`lib/sync/plan.ts` 的 `SYNC_KEYS`：`profile`、`saved_opportunity_ids`、`journal`、`materials`、`plan_snapshots`、`view_preference`）。模拟的主办方支持（`grants`）和 Connect 本地示例不上传。
- **同步规则**（纯函数、有测试）：`lib/store.ts` 的 `writeJSON` / `removeKey` 写同步键时记下本机修改时间（存在 `sync_meta`，不进备份文件；同步程序写回本机时传 `{ track: false }`）。判断改过没有时**不比较不同设备的时钟**：本机 = 本机修改时间晚于本机上次同步时间；云端 = 当前 `revision` 与本机上次见到的不同（包括被删掉）。只有一边改过就用那一边（**删除也会同步**）；两边都改过且内容不同 = 冲突，由学生选保留哪一份，不自动覆盖；修改时间未知按「改过」处理。**上传是有条件的写**：只有云端仍是本机刚读到（或冲突显示时）的 `revision` 才写入，否则当作冲突，两台设备同时上传不会互相覆盖。
- **同步记录绑定账号**（`sync_meta.account_id`）：这台设备从没和当前账号同步过时，必须先让学生选「本机数据是我的，并进账号」或「本机只用账号里的数据」（`bindAccount`），防止公用电脑上前一个人的数据进到下一个人的账号；退出时可以选「同时从本机清除数据」：先同步一次，仍有没进账号的改动时列出来让学生确认，再清除本站在这个浏览器存的全部数据。
- **敏感字段**（`birth_date`、`statuses`、`transport.note`）只有学生给了 `sync_sensitive` 同意才上传（`lib/sync/sensitive.ts`）；下载时本机已有的这些字段保留不动。**规划快照**（`plan_snapshots`）里的说明会写出由身份、年龄推出的结论，也只在同意后同步（`SENSITIVE_SYNC_KEYS`）。
- **条款版本**：加载账号时检查是否同意了当前版本的条款和隐私政策；没有（注册中途失败，或条款更新）就要求补签，补签前不同步。
- **年龄**：注册只问出生年月，`lib/auth/age.ts` 的 `ageBandFrom` 算年龄段（出生当月按「还没过生日」算）；不保存出生年月；13 岁以下不能建账号（删除刚建的登录记录，本机记下 24 小时内不再显示注册表单，过期后公用电脑上的下一个人可以注册），可以继续不登录使用。
- **条款**：`/legal/terms`、`/legal/privacy` 是草稿（`lib/auth/legal.ts` 的 `LEGAL_IS_DRAFT`），**审阅前不对学生开放账号**。
- **删除账号**：`/account` 调 `delete_my_account()`，本机数据保留；导出仍用 `/data` 的备份文件。

### 判断逻辑不变

后端只负责存取数据。资格判断、可达性、路线、差距、匹配理由、联合求解和验证仍然都是 `lib/` 下的纯函数，客户端和服务端算出的结果相同；AI 只可用于起草机会信息（A1，须人工逐项确认）和改写说明文字，不参与任何判断。

---

### 安全响应头（L4）
- 所有页面的响应头由 `lib/security/headers.ts` 生成（纯函数、有测试），`next.config.ts` 引用；主导负责。
- 内容安全策略（CSP）默认只允许本站：**不要加载外部脚本、样式、字体或图片**（字体用 `next/font`，构建时存到本站）。唯一的外部连接是 Supabase（只在设置了变量时放行）。
- 确实要接外部服务（例如错误监控）时，先改 `lib/security/headers.ts` 并补测试，否则会被浏览器挡住。
- 网站不能被别的站点嵌入（`frame-ancestors 'none'`），也不使用摄像头、麦克风、定位。
- 错误监控（Sentry）只在设置了 `NEXT_PUBLIC_SENTRY_DSN` 的正式构建里启用，上报前经过 `lib/monitoring/scrub.ts`。**不要**在代码里调用 Sentry 时附带学生数据（`setUser`、`setExtra`、`setContext`、面包屑都不用）；需要上报就调用 `reportError(error)`。

### 自愿结果汇总（L6，`lib/outcomes/`）

纯函数，不读写存储、不读时钟（`today` 由调用方传）。B5 的「我的结果」和「愿意匿名分享」开关用这些函数；云端提交见下面「云端提交（L6 云端部分）」。

```ts
summarizeOutcomes({ profile, entries, opportunities }): PersonalOutcomeSummary   // 只在本机显示，含机会 id，不得上传
anonymizeOutcomeSummary(summary, { consent, today }): AnonymizedOutcomeSummary | null  // consent !== true → null
aggregateOutcomeSummaries(summaries, { minGroupSize? }): OutcomeAggregate          // 给主办方；默认最小组规模 10
hasShareOutcomesConsent(consents, version?): boolean   // 有未撤回的 share_outcomes 同意
isAnonymizedOutcomeSummary(v): boolean                 // 键集合必须完全一致
entryReachedStage(entry, stage): boolean
```

- **五个阶段的依据**（`OUTCOME_STAGE_BASIS`，英文说明 `OUTCOME_BASIS_TEXT`，B5 可放进 `messages/` 翻译）：`discovered_new` / `understood_eligibility` / `prepared_materials` 只看学生在 Journal 里记的 `outcome.discovered_new_opportunity` / `understood_eligibility` / `completed_materials` `=== true`（官方确认资格不等于「看懂了」，不算）；`applied` = `application === 'submitted'`，或 `withdrawn` 且 `submitted_on` 不为空；`participated` = `participated === true`。**录取结果（`decision`）不进任何阶段**。没记、值不合法一律不算；同一机会在每个阶段最多算一次。
- **来源分开**：示例档案（`is_sample` 不是确切的 `false` 也按示例）、`is_sample` 机会、主办方演示副本、Connect 本地任务 → `simulated`；其余 → `self_reported`。`verified` 一律为 `null`：数据模型里还没有核实过的真实结果，不是 0 个。传入的机会列表里找不到的条目不计入（`excluded.opportunity_not_found`），因为判断不了是不是示例——B5 应传目录 + 往届 + 本机记录的全部机会。
- **匿名汇总**只有四个键：`schema_version`（`OUTCOME_SUMMARY_SCHEMA_VERSION` = 1）、`period`（`YYYY-MM`）、`stages`（每阶段 `self_reported` / `simulated` 计数）、`categories`（达到任一阶段的机会按类别、按来源计数）。**不含**姓名、学校、出生日、任何地点（州 / 国家也不放）、备注、证据、档案 / 条目 / 机会 id、精确日期。B5 的预览必须直接显示这个对象，提交的也是同一个对象。
- **主办方汇总**：合法记录少于 10 条 → `suppressed: true`，所有数字（含记录数）都是 `{ suppressed: true }`；记录够了，单个数字由少于 10 条记录贡献时也压制。`minGroupSize` 只能调大，传更小的值按 10 处理。每条记录在每个格子最多贡献 `OUTCOME_CELL_CAP`（5），防止一条记录主导一个格子，所以汇总数字是截断后的总和。年月范围 `period_from` / `period_to` 只在每个出现的月份都有至少 10 条记录时给出，否则为 `null`。`simulated` 与 `self_reported` 永远分开。
  **不给确切数字**（2026-12-07 用户决定，`OutcomeAggregate` 的数字类型由 `number | SuppressedCount` 改为 `BandedCount = CountBand | SuppressedCount`）：`record_count`、`rejected` 和每个给出的格子都是 `lib/joint/bands` 的 `bandCount` 档位（0 写 `{ kind: 'zero' }`，10 及以上是宽度 10 的一档 `{ kind: 'range', low, high }`；给出的格子不会是「fewer than 10」）。**互补规则**：没有贡献的记录（记录数 − 贡献者）有 1–9 条时这一格也压制，否则「有几个人报了 0」能从记录数和贡献者推出来；只有贡献者为 0 时才给出 0（这时记录数 ≥ 10，没有贡献的记录不少于 10）。
- **说明文字**：个人页用 `OUTCOME_PERSONAL_DISCLAIMER`（分开说自述和模拟的来源），主办方 / 汇总页用 `OUTCOME_AGGREGATE_DISCLAIMER`（不用「你」）。
- **云端汇总（C6 / L2 接入时必须遵守）**：只按固定周期（例如自然月）汇总和返回，**不允许**任意子集筛选、自定义时间段或滚动窗口——否则两次查询相减就能还原出少于 10 人的组（差分攻击）。同一账号的重复提交由服务端去重，只保留最新一份；撤回同意后删除该账号的提交，不再计入。C6 的实现（`organizer_0002`，2026-12-07 用户决定）：
  - **只给已经结束的自然月**（`organizer_outcome_month(期间)`，期间早于「UTC 现在 − 14 小时」所在的月份），结果就是 `aggregateOutcomeSummaries(这个月计入的全部提交)`（parity 测试逐键比对）。
  - **每个月只算一次**：月份结束（UTC 月底 + 14 小时）之后第一次被查（查这个月，或列出月份）时算好，存进只能插入的 `organizer_outcome_month_snapshots(period 主键, result, computed_at)`（客户端没有任何权限，触发器拒绝改和删），以后一直返回这份快照。撤回同意、删除提交、删除账号照样删除原始的行，这些行不计入还没发布的月份；**已经发布的月份不重算**，所以前后两次查询相减得不出撤回者的贡献。
  - **只计入月初之前就有的账号和同意**：提交的账号必须在这个月开始（UTC 1 日 0 点）之前建立，而且有一份在月初之前给出、没有撤回的 `share_outcomes` 同意。挡住「这个月临时注册 9 个账号 + 1 个真实学生」。
  - **仍然存在的风险（如实说明）**：提前一个月（或更早）准备好多个账号并开启分享的人，仍然可以凑数，再从结果里减掉自己那几行；账号不验证真实身份，数据库这一层挡不住。分档和互补规则让减出来的只是范围、不是确切值，但不能保证推不出任何关于个别学生的信息。同一个学生用多个账号提交也无法识别。月份结束到第一次被查之间的删除会改变这个月的结果（那时还没有人见过数字）；已经发布的快照里含着撤回者当时的贡献（档位），收不回来。
- 与 `OutcomeRecord` 的关系：`OutcomeRecord` 是「一个机会 × 一个阶段 × 精确日期」的一行，带 `opportunity_id`，不适合做匿名分享的形状，所以匿名汇总用 `lib/outcomes/` 自己的 `AnonymizedOutcomeSummary`；`OutcomeRecord` 暂时没有函数产出，等 L2 云端表结构确定时再定是否保留。

#### 云端提交（L6 云端部分）

表 `public.outcome_submissions`（`supabase/migrations/0003_outcome_submissions.sql`，在 0002 之后运行）：`account_id`、`period`（`YYYY-MM`）、`summary`（jsonb，就是 `AnonymizedOutcomeSummary`）、`submitted_at`（数据库填）；主键 `(account_id, period)`。函数在 `lib/outcomes/cloud.ts`（`index.ts` 保持纯函数、不引入 Supabase，所以**只从 `cloud.ts` 导入**）：

```ts
fetchShareOutcomesConsent(sb, accountId): Promise<boolean | null>     // 有未撤回的当前版本 share_outcomes 同意；读取失败 null
giveShareOutcomesConsent(sb, accountId): Promise<boolean>             // 写同意（版本 SHARE_OUTCOMES_VERSION），已有当前版本则不重复写
withdrawShareOutcomesConsent(sb, accountId): Promise<boolean>         // 撤回全部有效同意并删除提交；任何一步出错 false
submitOutcomeSummary(sb, accountId, summary): Promise<{ ok: true } | { ok: false; reason: 'invalid' | 'no_consent' | 'error' }>
fetchMySubmissions(sb, accountId): Promise<{ period: string; submitted_at: string }[] | null>  // 新的在前
```

- **必须有同意**：数据库触发器检查未撤回的 `share_outcomes` 同意（任何版本；检查时锁住这条同意，和同时进行的撤回不会交错），绕过界面直接调 API 也提交不了（返回 `no_consent`）。
- **同意版本**：`SHARE_OUTCOMES_VERSION`（`lib/auth/legal.ts`）。客户端只把当前版本的同意算作同意：换版本后开关显示为关闭、重新询问，同意后新增一条当前版本的记录。旧版本下已提交的内容保留，直到学生撤回。
- **形状由数据库再查一遍**（只查形状，不查计数真假）：顶层键必须正好是四个、`schema_version` = 1、`summary.period` = 行的 `period`；`stages` 的键正好是 `OUTCOME_STAGES`，每项正好是 `self_reported` / `simulated`；`categories` 正好是 `self_reported` / `simulated`，各自的键正好是 `OPPORTUNITY_CATEGORIES`；计数是 0–9999 的整数。**只收当前月份**（按 UTC 前后放宽 14 小时），过去和未来的月份都拒绝。SQL 里写死了阶段和类别清单，`lib/outcomes/migration.test.ts` 比对两边；改 `OUTCOME_STAGES` 或 `OPPORTUNITY_CATEGORIES` 时必须另写迁移更新 `outcome_submissions_guard`。`submitOutcomeSummary` 在本机先用 `isAnonymizedOutcomeSummary` 检查（`period` 为 `null` 也算不合法），不合法不发请求。上传的 `summary` 就是传入的对象，不加字段。
- **每个账号每月一份**：同月重新提交覆盖成最新一份。
- **撤回即删除**：`share_outcomes` 的撤回日期一填，数据库删除该账号全部提交（`withdrawShareOutcomesConsent` 再删一次作保险）。删除账号时一并删除。
- **只有本人能读写**；主办方只通过按固定自然月返回的服务端函数 `organizer_outcome_month` / `organizer_outcome_months`（C6，`organizer_0002`）拿到合并后的统计，读不到任何一行提交（规则见上面「云端汇总」一条）。
- **隐私政策**已写明这项分享（`app/legal/privacy`，`PRIVACY_VERSION` 改为 `2026-11-30-draft-3`；2026-12-07 写明主办方只看到分档的整月总数、只计入月初之前的账号，以及「撤回会删除你的提交，它们不计入还没发布的月份；已经发布的月份统计不会重新计算」，改为 `2026-11-30-draft-4`）；政策里开关名写作「愿意匿名分享结果」/ "Share my results anonymously"，B5 的界面文字请保持一致。
- **B5 接入流程**：已登录 → `fetchShareOutcomesConsent` 决定开关状态（`null` 显示「暂时无法读取」）→ 打开开关：用 `anonymizeOutcomeSummary(summary, { consent: true, today })` 生成对象并原样显示为预览 → 学生确认 → `giveShareOutcomesConsent`，成功后 `submitOutcomeSummary(同一个对象)`；`fetchMySubmissions` 显示「已分享 2026-11」→ 关闭开关：`withdrawShareOutcomesConsent`。未登录：开关不可用，旁边注明「登录后才能分享」；本机的「我的结果」照常可用。

### Connect：原因与防护（`connect_0004`，2026-12-07 用户批准，2026-12-08 第二轮修订，**实现中**）

状态：第一版实现在 #153（Charles），按 2026-12-08 第二轮修订（下文标「第二轮」的几处）再改一次后合并。全部改动放在新文件 `supabase/migrations/connect_0004_reasons_and_guards.sql`（排在 `connect_0003` 之后，可重复执行）；已经跑过的 `connect_0001`–`0003` 不改。`lib/connect/cloud/` 的规则、客户端和四个页面同步改。

#### 1　发布者能看到的固定原因

新增列（`alter table … add column if not exists`）：

| 表 | 列 | 说明 |
|---|---|---|
| `connect_publishers` | `status_reason` text，可空 | 发布者当前不是「已核验」的原因。只有本人和审核人读得到这一行；`status = 'verified'` 时必须为空（表约束），所以别人能读的已核验行里这一列一定是空 |
| `connect_quests` | `review_reason` text，可空 | 任务被拒绝或移除的原因。任务表本来就只有发布者本人和审核人能读；`connect_published_quests()` 不返回这一列 |

表约束：取值必须在下面的列表里。没有「其他」；自由文字的备注仍然只有审核人能读，列表不够用时由主导加一项。

**发布者（`status_reason`）**

| 取值 | 给发布者看的意思 | 谁写入 |
|---|---|---|
| `identity_not_confirmed` | 组织身份无法确认 | 审核人：unverify / suspend |
| `website_mismatch` | 官网和填写的信息对不上 | 审核人 |
| `email_domain_mismatch` | 邮箱域名和组织对不上 | 审核人 |
| `contact_person_unclear` | 负责人不明确 | 审核人 |
| `rules_broken` | 违反发布规则 | 审核人 |
| `profile_changed` | 资料改过，需要重新核验 | 自动：已核验的发布者改了资料（`connect_update_publisher`） |
| `upheld_reports` | 经审核确认的举报，账号已暂停（**不透露次数**） | 自动：举报成立后的自动暂停 |
| `account_not_eligible` | 账号不再符合发布者条件（泛泛的说法，不说是哪条） | 自动：年龄段触发器 |
| `reinstated` | 已恢复，等待重新核验 | 审核人 reinstate 时自动填，不用选 |

**任务（`review_reason`）**

| 取值 | 给发布者看的意思 | 谁写入 |
|---|---|---|
| `missing_information` | 必填信息不完整或不清楚 | 审核人：reject / remove |
| `fee_or_upfront_payment` | 收费或要求学生先付款 | 审核人 |
| `source_not_official` | 来源链接不是官方页面或打不开 | 审核人 |
| `eligibility_unclear` | 资格要求不清楚 | 审核人 |
| `not_an_opportunity` | 不是面向学生的机会 | 审核人 |
| `unsafe_or_inappropriate` | 内容不安全或不合适 | 审核人 |
| `duplicate` | 和已有任务重复 | 审核人 |
| `deadline_passed` | 申请截止日期已过（第二轮新增） | 审核人：reject（审核中的任务过了截止日期时用；也包括暂停后退回审核的任务） |
| `upheld_report` | 举报成立后被移除 | 自动：举报成立移除任务 |

**函数签名的变化**（新迁移 `drop function` 旧的 4 参数版本，建 5 参数版本；所有参数必填，不用的传 null）：

```
connect_review_publisher(p_account uuid, p_decision text, p_reason text, p_note text, p_seen_updated_at timestamptz) → void
connect_review_quest(p_quest uuid, p_decision text, p_reason text, p_note text, p_seen_submitted_at timestamptz) → void
```

- unverify / suspend / reject / remove：`p_reason` 必填，且在对应列表里「审核人可选」的那几项中，否则 `reason_required`（新错误码）。备注改为可选。
- verify / approve / reinstate：`p_reason` 必须为 null，否则 `invalid_input`。
- **reinstate 的备注仍然必填**（`note_required`，第二轮明确）：恢复是撤销一项处置，没有原因代码，备注是唯一的理由记录。verify / approve 的备注可选。
- 两个新函数：`security definer`、`set search_path = ''`，`revoke all … from public` 后只 `grant execute` 给 `authenticated`；`anon` 不能执行。
- 原因什么时候清空：发布者被核验时清空 `status_reason`；任务被撤回成草稿后保留 `review_reason`（发布者改的时候还看得到），重新提交时清空。
- `connect_handle_report`（签名不变）成立时：移除任务写 `upheld_report`，自动暂停写 `upheld_reports`。
- 审核日志不加列：原因代码写在备注前面（`[reason] 备注`）。

#### 2　批准任务时检查截止日期

`connect_review_quest(…, 'approve', …)`：任务的 `deadline` 早于数据库的 UTC 当天时拒绝，错误码 `deadline_passed`（提交任务时用的同一个）。检查顺序：`not_reviewer` → `not_found` → `own_record` → `bad_transition` → `stale` → 原因 / 备注（`reason_required` / `invalid_input` / `note_required`）→ `not_verified` → `deadline_passed`。拒绝和移除不受影响。

#### 3　卡片消失时拒绝待处理的邀请

`connect_talent_cards` 上的 `after delete` 触发器（第二轮：原写 `connect_talent_settings`；卡片的每种消失方式——保存时关掉分享或一项内容都没有、停止分享、清空设置、**审核人锁定卡片**、账号变成 13–17——都经过删除这一行）：和 `connect_stop_sharing` 一样，把这位学生所有 `pending` 的邀请改成 `declined`；已接受的不动。不重写 `connect_0002` 里的函数。

- **不能区分**：「学生自己拒绝」「保存时关掉分享」「被锁定」三种情况下，发布者读到的邀请行除 id 和时间外逐列相同：同一个状态值 `declined`、同样写 `responded_at`，不新增任何状态或列（有测试）。
- **补数据（第二轮）**：迁移时，学生已经没有卡片（`share_handle` 不在 `connect_talent_cards` 里）却还有 `pending` 的邀请，一并改成 `declined`、写 `responded_at = now()`；可重复执行。

#### 4　被暂停的发布者不能写草稿

`connect_quests` 上加 `before insert or update` 触发器：**只拦客户端直接写表**——`current_user = 'authenticated'`、操作者（`auth.uid()`）是这条任务的发布者、且发布者状态是 `suspended` 时拒绝，返回 `connect:suspended`。`security definer` 函数里 `current_user` 是函数属主，所以撤回、删除（`connect_withdraw_quest` / `connect_delete_quest`）和暂停时把任务退回审核都不受影响：被暂停的发布者仍然可以把自己的东西收回或删掉。

- **暂停提交瞬间的竞态（第二轮）**：新建这一半要堵上——草稿上限触发器锁住发布者行之后，再读一次发布者状态，是 `suspended` 就报 `connect:suspended`（加锁后的语句能看到刚提交的暂停）。修改草稿这一半接受现状：漏过去的只是一份私有草稿，不能提交。

#### 5　每个发布者最多 20 条草稿

- `connect_limit('drafts_per_publisher')` = 20（`connect_limit` 用 `create or replace` 加一项；TS 的 `CONNECT_LIMITS` 同步）。
- `connect_quests` 的 `before insert` 触发器：先 `select … for no key update` 锁住这个发布者在 `connect_publishers` 的那一行（第二轮：原写 `for update`；两个 `for no key update` 同样互相排队，又不挡外键检查要的 `for key share`），再数**从未提交过审核**的草稿（`status = 'draft' and first_submitted_at is null`，第二轮：撤回的草稿不算，因为它们删不掉，算进去会让未核验的发布者永远卡住；撤回的数量本来就受每天提交次数限制）；已有 20 条时拒绝，新错误码 `draft_limit`。
- 操作者已登录且不是这条任务的发布者（`auth.uid()` 不为空且 ≠ `publisher_id`）时触发器直接放行，由行级权限拒绝，避免任何账号探出别人是否满 20 条。因此**以后不得新增「替别人新建任务」的 `security definer` 函数**，否则会绕过这个上限。并发靠这把行锁（本机测试库只有一个连接，只有顺序测试；主导在测试项目上用两个连接验证一次）。
- 只在新建时检查：撤回任务回到草稿不受这个上限限制（否则发布者收不回已发布的任务）。

#### 6　新增和变化一览

- **新错误码**：`reason_required`、`draft_limit`。其余用已有的（`deadline_passed`、`suspended`、`invalid_input`）。
- **新列**：`connect_publishers.status_reason`、`connect_quests.review_reason`。
- **签名变了的函数**：`connect_review_publisher`、`connect_review_quest`（各多一个 `p_reason`）。
- **行为变了、签名没变**：`connect_save_talent_settings`、`connect_handle_report`、`connect_update_publisher`（写 `profile_changed`）、`connect_limit`。
- **TypeScript**：`CONNECT_PUBLISHER_REASONS`、`CONNECT_QUEST_REASONS`（各分「审核人可选」和「自动」两组）、`CONNECT_LIMITS.drafts_per_publisher`、两个新错误码；`reviewPublisherRefusal` / `reviewQuestRefusal` 加原因和截止日期；`saveQuestDraftRefusal`（暂停、草稿上限）。客户端 `reviewPublisher` / `reviewQuest` 的输入多一个 `reason`；`PublisherRow` / `QuestRow` 多一列。
- **页面**：审核人页面在拒绝、移除、取消核验、暂停时出现原因下拉（必选），备注变可选；发布者页面把「原因不在这里显示」换成列表里的那句话；过期任务的批准按钮禁用并说明；草稿到上限时说明。
- **文案**：第一版新增 49 条、改写 13 条 `connect.cloud.*`，主导已翻译；第二轮新增的原因 `deadline_passed` 等再交主导翻译（三语）。
- **测试**：迁移文本对照 TS 列表；每个新错误码；原因只有本人和审核人读得到；已核验的行原因为空；过期任务批准被拒；关掉分享 / 锁定后邀请变 `declined` 且三种情况逐列相同；被暂停的发布者直接 insert / update 被拒、调用撤回和删除函数成功；第 20 条草稿成功、第 21 条被拒、撤回不受限。

#### 7　上线顺序

main 上现有页面调用的是 4 参数版本，所以**迁移、客户端和页面改动在同一个 PR 里**。上线：先合并代码，再在 Supabase 跑 `connect_0004`；Connect 云端开关（`NEXT_PUBLIC_CONNECT_CLOUD`）在这期间一直保持关闭。`docs/backend-setup.md` 的迁移顺序同步加上 `connect_0004`（主导），并写明重跑 `connect_0001`–`0003` 任一个之后要再跑一次 `connect_0004`。

### 证据审核（B6 后端，2026-12-07 用户批准，2026-12-08 **后端已实现**）

状态：后端（迁移 `evidence_review_0001_requests_and_reviews.sql`、`lib/evidence-review/`）已实现（Charles 不在线，由主导代做，2026-12-08 用户决定）；审核人分区页面和 Passport 接线还没做。B 按 `lib/evidence-review` 的导出把 #145 从 mock 切到真实状态。
归属：`supabase/migrations/evidence_review_0001_*.sql`、`lib/evidence-review/`、`/connect/cloud/review` 里的审核人分区归 Charles；Passport 里学生这一侧归队友 B。

#### 含义

- `reviewed` 只表示「一位审核人打开看过，内容和链接对得上」，**不是技能认证**。
- 服务端永远不接受客户端自己声明的 `reviewed`。Passport 里某条证据显示 Reviewed 的唯一条件：**本机这条证据现在算出的指纹，等于服务端一条状态为 `reviewed` 的申请的指纹**。本机存的 `EvidenceItem.status` 不由客户端写成 `reviewed`；`lib/types.ts` 的 `EvidenceStatus` 不改。
- 第一版只对 `18_plus` 账号开放。`13_17` 账号的「提交审核」按钮不可用，旁边说明以后开放；服务端同样拒绝（`adults_only`）。监护人确认等法律审阅后再做。

#### 快照和指纹

快照正好 5 个字段，全部来自 `EvidenceItem`，不含证据 id、档案 id、姓名、学校：

| 字段 | 类型 | 限制 |
|---|---|---|
| `title` | string | 1–120 字符；不能像联系方式 |
| `kind` | `EvidenceKind` | 必须是 `lib/types.ts` 里 `EvidenceKind` 的取值之一 |
| `skills` | string[] | 最多 20 项，每项 1–60 字符；去重后按码位排序；**不检查是否像联系方式**（2026-12-08 用户定：`ASP.NET`、`Socket.IO` 这类技能名会被误判） |
| `url` | string \| null | null，或 https、无空白、最多 300 字符 |
| `description` | string \| null | 最多 1000 字符；空白串按 null；不能像联系方式 |

**skills 的排序写死**：按 Unicode 码位比较。JS 端不用默认的 `sort()`（它按 UTF-16 编码单元比较，遇到 emoji 等辅助平面字符会和码位顺序不同），用 `compareCodePoints`；SQL 端用 `order by … collate "C"`（UTF-8 下就是码位顺序）。

指纹（前后端同一个算法；**只认服务端算的**，客户端传来的不用）：

```
部件顺序固定：'v1', title, kind, url ?? '', description ?? '', 然后是排序后的每个 skill
每个部件写成「UTF-8 字节数的十进制 + ':' + UTF-8 字节」，全部首尾相接
指纹 = 这串字节的 SHA-256，小写十六进制（64 个字符）
```

- 不用 JSON 拼接：SQL 和 JS 的 JSON 转义不保证逐字节一致；长度前缀两边都能精确实现，也没有分隔符歧义。
- 文字不做大小写或 Unicode 归一：学生改一个字符，指纹就变，原审核自动失效。
- `lib/evidence-review/fingerprint.ts`：`evidenceFingerprint(snapshot): Promise<string>`（Web Crypto，不加新依赖）。

#### 表和权限

`public.evidence_review_requests`

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | uuid | 申请 id |
| `account_id` | uuid，可空，`references public.accounts on delete set null` | 提交的学生。任何函数都不返回给审核人 |
| `evidence_id` | text，最多 64 | 学生本机的证据 id，只返回给学生本人 |
| `fingerprint` | text | 服务端按上面的算法算出 |
| `snapshot` | jsonb，可空 | 上面的 5 个字段。**只在 `pending` 时非空**（表约束） |
| `status` | text | `pending` / `reviewed` / `not_confirmed` / `withdrawn` |
| `not_confirmed_reason` | text，可空 | 仅 `not_confirmed` 时有值：`link_unavailable`（链接打不开）/ `content_unavailable`（看不到内容）/ `content_mismatch`（内容和描述对不上） |
| `submitted_at` | timestamptz | |
| `decided_at` | timestamptz，可空 | |

- 表里**不存审核人 id，也不存备注**；两者只写进审核日志。
- 约束：同一账号同一 `evidence_id` 最多一条 `pending`；`snapshot` 非空当且仅当 `status = 'pending'`；`kind` 的取值检查。
- **权限**：新表开 RLS，**不建任何策略**；`anon` 和 `authenticated` 对它没有任何直接权限（先 `revoke all`，不授任何表权限），所有读写都经函数。函数全部 `security definer`、`set search_path = ''`、对象名写全限定名；先 `revoke all … from public`，再只把下面列出的函数 `grant execute` 给 `authenticated`，`anon` 不能执行任何一个。
- **删除账号**：`on delete set null` 只清账号 id，不改状态、不清文字，所以另有 `public.accounts` 上的 `before delete` 触发器：先把这个账号的所有 `pending` 申请改成 `withdrawn` 并清空快照，然后外键才把 `account_id` 置空。
- **审核日志**（已有的 `connect_review_log`）：每个决定写一行，action `review_evidence`，target_kind `evidence_request`，target_id = 申请 id，`reviewer_id` = 做决定的审核人，`note` = 备注（最多 1000 字符）。`target_kind = 'evidence_request'` 的行**不能直接读表**：新迁移把现有的「审核人读全部」策略换成排除这一类的策略；这些行只能通过 `evidence_review_log()` 读，而且读不到**读取者自己提交的申请**的那些行——既是审核人又提交过证据的人，查不到是谁审了自己、写了什么备注。
- **迁移**：已经跑过的 `connect_0001`–`0003` 不改。新迁移排在 `connect_0004` 之后（2026-12-07 定：先做 `connect_0004`；`docs/backend-setup.md` 的顺序同步），用 `alter table` 放宽 `connect_review_log.action` / `target_kind` 和 `connect_daily_counts.kind` 的取值检查，并替换上面那条读取策略。

#### 函数

错误一律是 `evidence_review:<code>`。所有参数必填（不用的传 null）。

**学生**

| 函数 | 返回 | 可能的错误码 |
|---|---|---|
| `evidence_review_limit(p_key text)` | int。`requests_per_day` = 5 | `invalid_input` |
| `evidence_review_submit(p_evidence_id text, p_snapshot jsonb)` | jsonb `{ id, fingerprint, status, submitted_at }` | `not_signed_in`、`no_account`、`adults_only`、`invalid_input`、`contact_in_title`、`contact_in_description`、`already_pending`、`limit_reached` |
| `evidence_review_withdraw(p_request uuid)` | void。只能撤回自己的 `pending` | `not_signed_in`、`not_found`、`bad_transition` |
| `evidence_review_withdraw_all()` | int（撤回了几条）。把自己所有 `pending` 的申请撤回并清空文字；和 Talent Board 分享无关，单独可用 | `not_signed_in`、`no_account` |
| `evidence_review_my_requests()` | 表：`id, evidence_id, fingerprint, status, not_confirmed_reason, submitted_at, decided_at`。没有备注，没有审核人 | `not_signed_in`、`no_account` |

- 像联系方式的内容**直接拒绝**（沿用 `connect_looks_like_contact`），错误码分字段：`contact_in_title` / `contact_in_description`。`snapshotProblems` 在提交前给出同样的结果（字段 + 代码），界面据此指出是哪个字段、该怎么改。
- 提交时如果这个账号已有一条指纹相同、状态为 `reviewed` 的申请，直接返回那一条，不新建、不计入当日次数。
- 每日次数沿用 `connect_daily_counts`，新增 kind `evidence_review`，按 UTC 日。学生经已有的「只读自己」策略读当天次数（`fetchUsedToday`）；Connect 的 `fetchDailyCounts` 只读它认识的 kind。

**审核人**（`connect_is_reviewer()` 为真：成年、有 `reviewer` 角色、没有发布者资料）

| 函数 | 返回 | 可能的错误码 |
|---|---|---|
| `evidence_review_queue()` | 表：`id, snapshot, submitted_at`，只含 `pending`，**不含自己提交的**，按提交时间升序。没有账号 id、没有 `evidence_id` | `not_reviewer` |
| `evidence_review_decide(p_request uuid, p_decision text, p_reason text, p_note text, p_seen_submitted_at timestamptz)` | void。决定后这一行的快照立即清空 | `not_reviewer`、`not_found`、`own_record`、`bad_transition`、`stale`、`invalid_input`、`reason_required` |
| `evidence_review_log()` | 表：`id, request_id, decision, reason, note, reviewer_id, created_at`，最新在前；**不含读取者自己提交的申请** | `not_reviewer` |

- `p_decision`：`reviewed`（`p_reason` 必须为 null）或 `not_confirmed`（`p_reason` 必填且在固定列表里）。备注都可选。
- `p_seen_submitted_at` 必须是读到的原字符串（经过 JS `Date` 会丢微秒，结果是 `stale`）。
- 审核自己提交的证据：队列里看不到；直接调用返回 `own_record`。

#### TypeScript（`lib/evidence-review/`，纯函数 + 薄客户端）

```ts
EVIDENCE_REVIEW_STATUSES, EVIDENCE_REVIEW_REASONS, EVIDENCE_REVIEW_ERROR_CODES, EVIDENCE_REVIEW_LIMITS, EVIDENCE_REVIEW_KINDS
type EvidenceSnapshot = { title; kind; skills; url; description }
compareCodePoints(a, b): number                                  // 按码位比较，skills 排序用
snapshotOf(item: EvidenceItem): EvidenceSnapshot                 // 只取 5 个字段，skills 去重后按码位排序
snapshotProblems(snapshot): { field, code }[]                    // 和数据库同一套限制，含 contact_in_title / contact_in_description
evidenceFingerprint(snapshot): Promise<string>
canRequestReview(ageBand): boolean                               // 只有 '18_plus'
submitRefusal(facts) / withdrawRefusal(facts) / decideRefusal(facts): 错误码 | null
type MyRequest = { id; evidence_id; fingerprint; status; not_confirmed_reason; submitted_at; decided_at }
reviewStateOf(localFingerprint, evidenceId, requests: MyRequest[]):
    { state: 'reviewed'; decidedAt } | { state: 'pending'; requestId } | { state: 'not_confirmed'; reason; decidedAt } | { state: 'none' }
    // reviewed：存在指纹相同且 status = 'reviewed' 的申请（不看 evidence_id）
    // pending / not_confirmed：按 evidence_id 找最新一条，且指纹仍相同；指纹变了就是 'none'（可重新提交）

// client.ts（约定同 lib/organizer-cloud/client.ts：第一个参数是 Supabase 客户端，
// 返回 { ok, value } | { ok: false, code }，逐项校验返回值）
submitRequest(sb, evidenceId, snapshot) / withdrawRequest(sb, requestId) / withdrawAllRequests(sb) / fetchMyRequests(sb) / fetchLimits(sb)
fetchQueue(sb) / decideRequest(sb, { requestId, decision, reason, note, seenSubmittedAt }) / fetchEvidenceLog(sb)
```

B 的界面读 `reviewStateOf` 的结果来显示。

**必须有的测试**（除常规的规则、迁移文本对照、每个函数和错误码之外）：

1. 指纹向量含 emoji（辅助平面字符）和中文，包括只在排序上能区分码位顺序和 UTF-16 顺序的一组 skills；TS 与 PGlite（跑真实迁移）结果完全一致。
2. 数据库允许的 `kind` 列表**等于** `lib/types.ts` 里的 `EvidenceKind`（多一个少一个都失败）。
3. 删除账号：有 `pending` 申请的学生删号后，审核人队列里看不到这条申请；表里原来的行 `account_id` 为空、状态 `withdrawn`、`snapshot` 为空；整张表里找不到快照里的任何文字。
4. 审核人兼学生：直接读 `connect_review_log` 读不到任何 `evidence_request` 行；`evidence_review_log()` 读不到自己那条申请的行；队列里看不到自己的申请；直接决定返回 `own_record`。

#### 文字什么时候删

快照文字只在 `pending` 期间存在。

| 事件 | 这条申请怎么变 |
|---|---|
| 审核人作出决定 | `pending` → `reviewed` / `not_confirmed`，**快照立即清空** |
| 学生撤回一条（`evidence_review_withdraw`） | `pending` → `withdrawn`，快照清空 |
| 学生撤回全部（`evidence_review_withdraw_all`） | 所有 `pending` → `withdrawn`，快照清空 |
| 学生停止分享（`connect_stop_sharing` / `connect_delete_talent_settings`） | 同「撤回全部」（新迁移在 `connect_talent_settings` 上加触发器；`connect_0002` 不改）。只在学生自己把分享从开改成关、或设置被清空时触发；分享本来就关着时保存设置、审核人锁卡或解锁、重跑 `connect_0002` 的数据修正都不触发（2026-12-08 收窄） |
| 学生删除账号 | 删除前的触发器先做「撤回全部」，随后外键把 `account_id` 置空 |

留下来的只有指纹、状态、原因和时间，不含任何文字。已有结论的申请（`reviewed` / `not_confirmed`）在这些事件里状态和指纹不变。

#### 界面规则

- **学生一侧（B）**：Reviewed 固定显示为一行「**Reviewed · Opportunity Compass reviewer · 决定日期**」，三种语言都要有；永远不显示审核人身份。旁边一句短说明（审核人看过，内容和链接对得上，不是技能认证），详细的放进 ⓘ。`not_confirmed` 只显示固定原因列表里的那一条和决定日期，不显示备注。提交前提醒：审核人会看到这条证据的全部文字，不要填写联系方式等个人信息；被 `contact_in_title` / `contact_in_description` 拒绝时，指出是哪个字段、该怎么改。`13_17` 账号按钮不可用，旁边说明以后开放。
- **审核人一侧（Charles）**：`/connect/cloud/review` 的新分区，和 Connect 审核同一个入口开关。链接只在地址是 https 且全部是可见 ASCII 字符时才做成可点击的链接，否则只显示提示。


## 变更记录

- 2026-11-17：三个学生端函数（`checkEligibility` / `analyzeReachability` / `planRoutes`）新增可选 `options.today`（类型 `EvalOptions`），向后兼容。调用方无需修改；界面层若需要日期相关判断，应传入 `{ today }`。
- 2026-11-17：四个学生端函数由 mock 换为真实实现（签名不变）；更新状态说明与接入提示。
- 2026-11-17：三项约定确认：
  - **`verifyPlan` 第三参数确定保留**（可选 `VerifyOptions`，不传按 protect 处理）。注释澄清，调用方无需修改。
  - **共享资源计量单位**：`Intervention.capacity` / `unit_cost_usd` 按不同学生计，同一 (`intervention_id`, `student_id`) 的多条 `Allocation` 只计一次成本（注释澄清，字段不变）；`ResourceGrant` 新增可选字段 `intervention_id`（向后兼容）。**`ResourceGrant.opportunity_id` 改为 `string | null`**（`null` = 对该学生所有机会有效）——**可能需要调用方改代码**：把它当必填字符串使用的代码需要加空值判断。`analyzeReachability` 与 `lib/store.ts`（`grantsFor`、读取校验）已同步支持 `null`；只有 `=== null` 表示所有机会，缺该字段的 grant 不生效。已在 `existing_grants` 中的 (`intervention_id`, `student_id`) 在方案里成本记 0、不重复占容量；`verifyPlan` 在 tradeoff 缺 `loss_cap` 时判不通过。
  - **目录归属补充**：`package.json`、`package-lock.json`、配置文件、`app/layout.tsx`、`app/page.tsx` 归主导；新增依赖先在群里说，由主导统一加；队友 B 改 `app/layout.tsx` 前说一声即可直接改。
- 2026-11-17：**联合求解契约扩展（全部向后兼容）**，原 Charles 负责的 `lib/joint/`、`app/organizer/`、`data/scenarios/` 与 `feat/joint` 分支由主导接手（分支名与合并顺序不变）：
  - **新资源类型 `alternative_access`**（`SupportType` 并集新增一个取值）：替代参与方式（如线上参与入口、卫星会场），让学生不必前往主会场。`SUPPORT_RESOLVES.alternative_access = 'transport'`；`analyzeReachability` 中 approved 的 `alternative_access` 与 `transport_subsidy` 同等化解 transport 障碍，pending 的列入 `pending_grant_ids`。**如果你的代码对 `SupportType` 做了穷尽式 `switch`（或 `Record<SupportType, …>` 映射），需要补一个 `alternative_access` 分支 / 键**，否则 TypeScript 会报错。`lib/store.ts` 不校验 grant 的 `type`，无需改动。
  - 新可选字段：`Intervention.status?`、`requires?`、`capacity_scope?`；`Scenario.opportunity_time_slots?`；`SolveOptions.required_intervention_ids?`、`min_gain?`；`VerifyOptions.assume_approved_intervention_ids?`、`required_intervention_ids?`、`min_gain?`；`JointResult.alternative?`、`conditional?`、`verification?`。
  - 新类型：`JointOutcome`、`JointAlternative`、`JointConditional`；`JointResult` 改为 `extends JointOutcome`，字段集合与类型不变。
  - `VerifyCheck.name` 建议取值补充 `input_validity`、`approval`、`prerequisite`、`deadline`、`organizer_requirements`、`metrics`。
  - 原「联合求解的计量口径」并入新的「联合求解模型」一节（原有口径保留）；当时 `solveJoint` / `verifyPlan` 尚未实现（占位）。
- 2026-11-17：**`solveJoint` / `verifyPlan` 已实现**（签名不变），按第 1 层评审修订「联合求解模型」（只影响联合求解，学生端函数不变）：
  - 第 6 条：不得返回「OPTIMAL 但复核不通过」——内部复核不通过时返回 `UNSUPPORTED_INPUT` + 空方案并保留失败的复核；`conditional` / `alternative` 同理不给出该方案。`JointConditional.status` 因此可能是 `UNSUPPORTED_INPUT`（仅此一种情况）。
  - 第 6 条：`UNSUPPORTED_INPUT` 补充——时段标签必须是非空字符串；`evaluation_date` 必须严格 `YYYY-MM-DD`；措施与已有 grant 的 `amount_usd` / `hours_per_week` 不得为负或非有限；`mode` 只能是 protect / tradeoff；形状不对（非数组、非对象条目）。求解器与验证器各自实现、规则相同。第 0 条：`null` 视同未给，`capacity` 为 `undefined` 视同不限。
  - 第 7 条（损失）：合法输入下 `L` 恒为 0；`tradeoff` / `loss_cap` 仅为向前兼容保留。
  - 第 5 条：并列规则在「分配条数更少」之后加「选中措施数更少」，并写明规范化（不选无分配、非必须、非依赖的措施）与「名额并列按学生编号，不代表谁更需要」。
  - 第 3 条第 6 款：**pending 的已有 grant 只占容量、不再免成本**（免成本只认 approved）。**可能影响调用方**：带 pending 已有 grant 的场景，成本会比之前高。
  - 第 6 条 `SEARCH_LIMIT_REACHED`：保留最近 8 个改进候选，达到上限时按目标顺序依次复核、返回第一个通过的。
  - `withEnabledInterventions`：前置依赖未全部启用的措施改为一并移除（之前是删掉 `requires` 引用，会悄悄放松依赖）；新增 `resolveEnabledInterventions`。
  - 「接入提示」改为 What-if 的用法（`runWhatIf`、直接调用时自行复核、模拟标注、不显示单个学生信息）。字段与签名都没有变化。
- 2026-11-17：**联合求解第 3 层契约**（权衡分析、公平底线、基线对比）。全部为向后兼容的新增，现有字段不改名、不删、不改类型：
  - 新可选字段：`JointPlan.revoked_grant_ids?`；`JointOutcome.lost_pairs?`、`revocations?`、`fairness?`；`SolveOptions.fairness_floors?`、`VerifyOptions.fairness_floors?`。
  - 新类型：`GrantRevocation`、`FairnessFloor`、`FairnessReport`、`SoftRequirementKey`、`BaselineId`、`BaselineMetrics`、`BaselineRow`、`BaselineComparison`；新常量 `STUDENT_STATUSES`、`SOFT_REQUIREMENT_RELAX_ORDER`。
  - `JointAlternative.relaxed` 的取值并集新增 `'fairness_floors'`（类型改写为 `SoftRequirementKey[]`）。**如果你的代码对它做了穷尽式映射（如 `Record<…, string>`），需要补一个 `fairness_floors` 键**（`lib/joint/whatif.ts` 已补）。
  - 模型变化（「联合求解模型」）：第 2、3 条新增撤回已有 grant 与硬约束第 8 条 `revocation`；第 4 条新增公平底线；第 5 条目标顺序改为 N → L → 成本 → 分配条数 → 措施数 → 撤回数 → 字典序；第 6 条新增 UNSUPPORTED_INPUT 条件（existing grant 的 `id` 必须是唯一字符串；`fairness_floors` 格式）与三项软要求统一的放松规则（两项时与原规则一致）；第 8 条新增检查项 `revocation`、`fairness`，`capacity` / `cost_accounting` / `coverage_loss` / `metrics` 按撤回更新；新增第 10 条基线对比。删去「合法输入下 L 恒为 0」「tradeoff 仅为向前兼容」的说法。
  - **行为变化**：选中与「已有 grant 所属措施」互斥的措施时，现在必须撤回那些 grant（此前不要求，那些 grant 照样生效）。由此可能产生 `L > 0`，protect 模式下这样的方案不可行。existing grant 的 `id` 不唯一的场景现在是 `UNSUPPORTED_INPUT`。
  - **补充（用户决定）**：**保护模式不动任何已有承诺**——`mode` 为 protect（默认）时 `revoked_grant_ids` 必须为空，强制与自愿撤回都不允许（approved 与 pending 一样）；因此 protect 下与「有可撤回已有 grant 的措施」互斥的措施不能被选中。只有 tradeoff 模式（给出 `loss_cap`）允许撤回，约束 `L ≤ loss_cap`。验证器的 `revocation` 检查在 protect 下对任何非空 `revoked_grant_ids` 判不通过（第 3 条第 8 款 d、第 5 条、第 8 条已同步）。
  - 当时 `solveJoint` / `verifyPlan` 尚未实现这些规则，`compareBaselines` 尚未编写（均已实现，见下一条）。
- 2026-11-17：**第 3 层评审修订（只影响联合求解；字段与签名不变）**：
  - **行为变化：场景外学生的已有 grant 不可撤回**（第 0 条「可撤回」增加「`student_id` 在场景内」）。它们照样占容量、approved 的照样免成本；与「有这类 grant 的措施」互斥的措施在 protect 与 tradeoff 下都不能选中（第 3 条第 2 款，归入 `mutual_exclusion`）；强制撤回只针对可撤回的 grant。此前这类 grant 会被强制或自愿撤回。
  - **行为变化：运行中的措施不能被移除**（第 9 条）：`withEnabledInterventions` / `resolveEnabledInterventions` 不再把有已有 grant 的措施移出场景，未勾选时保留但 `opportunity_ids = []`（不接受新分配）；删去「被移除措施的已有 grant 变为指向场景外」的说法。例如只勾选周末卫星会场时，保护模式下它不能启用（G = 0，此前误为 G = 6、L = 0）；权衡模式损失上限 3 时启用它并强制撤回 3 条接驳车 grant（L = 3）。`resolveEnabledInterventions` 的返回值新增 `running`、`frozen`（只增字段）。
  - 第 8 条 `metrics`：options 没给 `fairness_floors` 时不比较 plan 自带的 `fairness`。
  - 第 3 条第 8 款：写明 `loss_cap` 按（学生, 机会）对计，tradeoff 且 `loss_cap = 0` 不等同 protect。
  - 第 4 条：公平底线的分母保持原定义；新增「覆盖上界」说明（只用于说明文字与页面显示）。
- 2026-11-17：**第 3 层已实现（状态更新，规则条文不变）**：`solveJoint` / `verifyPlan` 支持撤回已有 grant、权衡模式（`loss_cap`）与公平底线（`revocation`、`fairness` 检查）；新增 `compareBaselines`（`lib/joint/baselines.ts`，从 `lib/joint` 导出），A / B / C / joint 四行，说明书中的基线 D 未实现。`runWhatIf` 新增可选第三参数 `availableFloors`，`WhatIfInput` 新增 `fairnessFloorIds?`、`minRatioOverrides?`，视图新增模式说明、失去 / 收回汇总、公平底线结果与基线对比（只含人数与汇总）；`/organizer` 页面可切换两个演示场景。全部为模拟结果。
- 2026-11-18：**第二阶段契约**。全部向后兼容（新类型、新的可选字段、新常量、新函数、新存储函数；现有字段与函数签名不改名、不删除、不改类型）：
  - 新类型（「① 类型一览」第二阶段一节）：`SourceTier`、`MaterialKind`、`GapCategory` / `GapBasis` / `GapItem` / `GapAnalysis`、`AlternativeSuggestion`、`MatchReasonKind` / `MatchReason` / `MatchExplanation` / `MatchOptions`、`CrossPlanItem` / `MaterialReuse` / `WeeklyLoad` / `CrossPlan` / `CrossPlanOptions`、`JournalApplicationStatus` / `EligibilityConfirmation` / `JournalDecision` / `JournalEvent` / `JournalHistoryItem` / `JournalTask` / `MaterialStatus` / `Material` / `OutcomeFeedback` / `JournalEntry`、`PlanTrigger` / `PlanSnapshotInputs` / `PlanSnapshot`、`PublisherKind` / `SamplePublisher` / `ShareSettings` / `SharedProfileView` / `InvitationStatus` / `Invitation`；新常量 `SOURCE_TIERS`、`MATERIAL_KINDS`、`MATERIAL_STATUSES`、`GAP_CATEGORIES`、`MATCH_REASON_KINDS`、`JOURNAL_EVENTS`、`PLAN_TRIGGERS`。
  - 新的可选字段：`Opportunity.source_tier?`、`Opportunity.posted_by?`；`PrepItem.material_kind?`、`PrepItem.reusable_across_opportunities?`。
  - 四个新共享函数（示例版本，签名为最终版）：`analyzeGaps`（`lib/gap`）、`findAlternatives` 与 `explainMatch`（`lib/match`，`explainMatch` 的第三参数为 `MatchOptions`，可传 `grants`）、`planAcrossOpportunities`（`lib/planner`）；新增「第二阶段新函数：现在的示例版本做了什么、还没做什么」一节与页面必须遵守的约定。要点：`findAlternatives` 给了 `today` 时不返回截止已过的机会；`planAcrossOpportunities` 的 `weekly_load` 按天分摊（`WeeklyLoad.days`，`hours_available` 按该周落在计划窗口内的天数折算），`feasible_alone` 用同一口径（与 `Route.feasible_by_deadline` 在临界日可能不同，联合规划页以 `feasible_alone` 为准），出错的机会以 `insufficient_data` 留在 `items` 里，`CrossPlanItem.hours_saved_by_reuse` 写明复用少算的小时。
  - Quest Journal：一个条目 = 一个档案 × 一个机会；申请、官方资格确认、录取决定、是否参与四项独立（`application` / `eligibility_confirmation` / `decision` / `participated`），变化用事件记录（`history`）；材料单独存放、条目用 `material_ids` 引用。纯函数 `applyJournalEvent` / `journalHeadline` / `isJournalEvent` 在新文件 `lib/journal.ts`。
  - 领域标签：新文件 `lib/tags.ts`（`normalizeTag` / `normalizedTagSet` / `sharedTags`），标签比较一律用它；`sample-noor` 的 `interests` 改为下划线写法。
  - `lib/store.ts` 新增档案编辑、证据编辑与准备项关联、Quest Journal（按档案隔离）、申请材料（单独存）、规划快照、用户发布的机会、分享设置（`share_handle`）、邀请（按 `share_handle`）的存储函数与 6 个新键；`clearAll` 也清除新键。`lib/validation.ts` 校验 `source_tier`、`posted_by`、`material_kind`、`reusable_across_opportunities`，并要求 `user_posted` 的机会 `is_sample: true`。
  - 分享不暴露档案 id：`ShareSettings` 新增 `share_handle`；`SharedProfileView` 与 `Invitation` 用 `share_handle`（没有 `profile_id` 字段）。
  - 公平性：`lib/fairness-p2.test.ts` 对照测试第二阶段四个函数；`lib/fairness.test.ts` 的静态守卫也检查 `lib/gap/`、`lib/match/`、`lib/planner/`、`lib/tags.ts`、`lib/journal.ts`。
  - 目录归属：主导新增 `lib/gap/`、`lib/planner/`、`lib/match/`、`lib/validation.ts`、`lib/tags.ts`、`lib/journal.ts`、`lib/format.ts`、`lib/` 根目录的共享测试；「主导（接手 Charles 的任务）」改称「主办方端与 Connect 负责人」（目前由主导代管），新增 `lib/connect/`、`app/connect/`、`data/connect/`；队友 B 新增 `app/journal/`、`app/tokens.css`、`app/base.css`；首页改版交给队友 B。
  - 分支规则：第二阶段分支 `feat/core-p2` / `feat/joint-p2` / `feat/quests-p2` / `feat/map-p2`；合并一律走 PR、以 merge commit 合并；开 PR 前合入最新 main 并跑通四条检查命令。
  - 数据约定：`source_tier` 的取值与界面标记；领域标签推荐小写加下划线，比较用 `normalizeTag`；界面标记改为英文 `Sample` / `Simulated` / `Placeholder`。
  - 「联合求解模型」第 9 条：运行中措施的徽标按界面实际文字写为 `Running`（规则不变）。
  - **行为变化（只有这一处需要提醒）**：示例档案 `sample-leo` 补了 `budget_usd: 40`（此前没填，与预算相关的判断为 unknown / null），并新增第 4 个示例档案 `sample-noor`（大一学生）。**依赖「恰好 3 个示例档案」的代码（如写死数量、下标或遍历结果的断言）需要更新**。
- 2026-11-18：**第二阶段第 1 层：`analyzeGaps`、`findAlternatives` 换成完整实现**（签名与返回类型不变，页面不用改；规则见「第二阶段新函数」一节；`planAcrossOpportunities`、`explainMatch` 仍是示例版本）。行为变化要点：
  - **`findAlternatives` 在学生没有受阻时返回 `[]`**（受阻 = 资格 `not_eligible`、截止已过、有未化解的现实障碍、或每条路线都来不及）。此前不论是否受阻都会返回建议。
  - **`next_cycle` 的条件**：`recurring_annually` 不是 `false`，没有不会随时间改善的阻断（高于上限、地区、国籍、身份等），并且截止已过、或有年级 / 年龄低于下限的阻断、或（两者都没有时）每条路线都来不及；只有学生能自己补上的阻断（技能、作品）时不给。`recurring_annually` 为 `null` / 缺省时也给，`reason` 注明「是否每年举办未确认」（此前只在 `=== true` 时给）。
  - `same_field` 增加现实可达性与来源等级的排序（`user_posted` 排最后），不再只按 id 排序。
  - **设备障碍的差距 `id` 带设备名**：`time_and_cost:device:<设备>`（此前为 `time_and_cost:device`，多个设备时靠 `#2` 区分）。
  - `analyzeGaps`：年级 / 年龄低于下限的条目在 `detail` 里说明以后可能满足（仍是 `unchangeable_eligibility`、`action: null`）；行动指向具体准备项并写出缺口数值；time / cost 障碍的 `estimated_hours` / `estimated_cost_usd` 为缺口数值；pending grant 按引擎口径（把它当作 approved 再算一次）写明「获批后会化解 / 只化解一部分（写出剩余）/ 获批也不改变」，并说明目前未生效；报名费未知时 cost 的数字统一为「至少还差」；成环的准备项依赖不提示先后；档案字段类型不对时先列为档案字段（行动：在 Skill Passport 更正），不再说成官方要求读不了；`today` 无法解析时写「缺失或无法读取」；已过截止那条不重复「下一届」，不每年举办时不提下一届；引擎出错时逐字段列出缺什么。
  - **`findAlternatives` 的第四参数由 `EvalOptions` 扩展为 `MatchOptions`（新增可选 `grants`，向后兼容，原有调用不用改）**：受阻判定中的 `not_reachable` 与候选机会的可达性都使用传入的 grants；例如学生缺 webcam 但已有批准的 webcam 设备支持时，不再判为受阻。
  - 年龄 / 年级「低于下限」改为与 `analyzeGaps` 共用 `lib/requirement-timing.ts`：年龄按参考日当天可能的年龄判断（此前 `findAlternatives` 用当前年龄），到参考日会超过上限时不再给 `next_cycle`。
  - `lib/types.ts` 中 `AlternativeSuggestion`、`GapItem.id`、`MatchOptions` 的注释同步（只改注释）。
- 2026-11-18：**第二阶段第 2 层：`planAcrossOpportunities`、`explainMatch` 换成完整实现**（签名不变；规则见「第二阶段新函数」一节，四个函数至此都是完整实现）。行为变化要点：
  - ⚠️ **已发布字段的行为变化：`CrossPlanItem.hours_before_reuse` 现在只算所选路线的必需步骤（及其未完成的前置步骤、路线固定步骤）**，建议项的小时不再计入，只写在 `note` 里（"Plus N optional hours …"）。此前它等于 learning_first 路线的 `route.total_hours`（含建议项）。`required_hours`、`total_hours`、`total_hours_without_reuse`、`weekly_load`、`feasible_alone` 随之变小。**Quest Journal / 排期页面若把它当作「含建议项的总小时」显示或与 `planRoutes` 的 `total_hours` 对比，需要改文案或改用 `planRoutes`。**
  - `planAcrossOpportunities` 不再固定取 learning_first：在可行路线中取必需小时最少的一条（`route_type` 可能是任一类型）。
  - **`CrossPlanOptions` 新增可选 `materials?: Material[]`**（向后兼容）：页面应把 `loadMaterials(profile_id)` 的结果传进来，就绪材料覆盖的步骤计 0。
  - `planAcrossOpportunities` 新增提醒：必需步骤依赖链放不下、参与期重叠、准备期与参与期重叠（写在 `warnings`）；有 `priorities` 时 `conflicts` 末尾有跨周整体对照；单周对照点出机会标题并在保留的子集里重算复用；复用的非承担者 `note` 写明材料小时计在哪个机会上。
  - **`MatchReasonKind` 新增 `device`、`transport`**（`MATCH_REASON_KINDS` 末尾追加）。**对 `kind` 做穷尽式映射（如 `Record<MatchReasonKind, …>`）的代码需要补这两个键，并保留兜底分支。**
  - **`explainMatch` 的 `reasons` 条数不固定**：每个种类最多一条，没有可说的不出现（如线上机会没有 `transport`；档案字段损坏或机会数据不完整时只有三条）。**页面不要按下标取理由**，用 `kind` 查找。此前固定三条。
  - `explainMatch` 新增 `format` / `time` / `cost` / `device` / `transport` 理由；资格 unknown 时按引擎提示区分「补填档案」与「向主办方确认」；not_eligible 且全部可自己补上时 `summary` 不再说本届不能申请。
  - `lib/types.ts` 中 `MatchReasonKind`、`MatchExplanation.reasons`、`CrossPlanItem.hours_before_reuse` / `note`、`CrossPlanOptions` 的注释同步。
- 2026-11-18：**第三阶段：Journal 更正事件**（全部向后兼容：`JournalEvent` / `JOURNAL_EVENTS` 末尾追加成员，`lib/journal.ts` 新增两个纯函数；现有字段、事件与函数签名不改）：
  - ⚠️ 规则变化：`history` 的去重从「同一事件同一天只记一次」改为「只有与最后一条完全相同才不追加」。原因：同一天「记录 → 清除 → 再记录」时，旧规则会丢掉第二次记录，历史末条与当前状态对不上。连续重复调用仍然幂等。
  - 新事件 `eligibility_cleared` / `decision_cleared` / `participation_cleared`：把对应一项恢复成未记录（`'unconfirmed'` / `'pending'` / null），不影响其他三项；`history` 照常追加（撤回也留痕），幂等规则见上一条。申请进度不新增事件，更正用 `reopened`。
  - 日期可补记：`recordJournalEvent` 的 `on` 可以是过去的日期；不晚于当天由页面限制（新函数 `resolveRecordDate`）。页面按记录先后显示 `history`；新函数 `sortJournalHistory`（按日期，同一天保持记录先后）仅供需要按日期查看时使用。
  - 旧数据照常读取；`isJournalEvent` 与存储的 sanitize 认识新事件。**对 `JournalEvent` 做穷尽式映射（如 `Record<JournalEvent, …>`）的代码需要补这三个键**（`app/journal/labels.ts` 已补）。
- 2026-11-18：**第三阶段：birth_date**（全部向后兼容：`StudentProfile` 新增可选字段 `birth_date?: ISODate | null`；现有字段不改名、不删、不改类型）：
  - 有可用的出生日期时，年龄要求按参考日当天的确切年龄判断（规则见「`checkEligibility` 的年龄规则」）；**没填时所有函数的行为不变**。统一入口 `lib/eligibility/age.ts`；新纯函数 `ageOn`（`lib/eligibility/dates.ts`，2 月 29 日出生者在非闰年按 3 月 1 日满岁）。
  - `lib/requirement-timing.ts`：`ageCandidates` 第一参数放宽为 `number | null`，末位新增可选 `birthDate`（有出生日期时返回单一确切值）；`belowMinimumLater` 读 `birth_date`，所以 `analyzeGaps` / `findAlternatives` / `explainMatch` 的「以后可能满足」在有出生日期时给确定结论。`planRoutes` 的下一届提示在有出生日期时与之一致。
  - 与 `age` 矛盾时以 `birth_date` 为准，在资格条目的 `explanation` 里写明。
  - `validateProfile` 新增可选第二参数 `{ today? }`（检查出生日期不在未来）；`lib/store.ts` 丢弃非法的 `birth_date`；分享视图不含 `birth_date` / `age`。
  - 页面：Skill Passport 的档案表单新增可选的 "Date of birth"（`max` = 当天），保留 Age 字段，两者不一致时提示以出生日期为准。测试：`lib/birth-date.test.ts`。
- 2026-11-18：**数据加载层 `lib/data.ts`**（新增，向后兼容）：`loadCatalog` / `loadSampleProfiles` / `catalogOpportunities` / `findCatalogOpportunity` / `sampleProfiles`，加载时用 `lib/validation.ts` 校验，坏记录不进页面（规则见「数据加载」一节）。页面（Quests、Quest Journal、Skill Passport、Adventure Map）改为通过它取数；当前数据全部通过，页面行为不变。`lib/data.test.ts` 把仓库数据钉住（全部通过、id 唯一、底线字段齐全、无 `user_posted`、示例档案全部 `is_sample: true`）。
- 2026-11-18：**日历导出 `lib/calendar.ts`**（新增，向后兼容）：`buildDeadlineCalendar` 把 Quest Journal 中机会的截止日期（可选加参与期）生成 iCalendar 文本，全天事件、不含提醒、截止时间只写在说明里，返回被跳过的机会；规则见「日历导出」一节。Quest Journal 的 "Plan across my quests" 新增 "Add deadlines to my calendar (.ics)" 与 "Print this plan"（只作用于本页的 `print:` 样式，不改全局 CSS）。
- 2026-11-18：**数据备份 `lib/backup.ts`**（新增，向后兼容）：`buildBackup` / `parseBackup` / `summarizeBackup` / `backupFileName` / `collectBackupData` / `applyBackup`，规则见「数据备份」一节；`lib/store.ts` 只读导出 `STORE_VALIDATORS`（已有的单条校验函数，行为不变）。新页面 `/data`（"Your data"，导航最后一项）：查看各类条数、导出 JSON、导入前先预览并对照、确认后整体替换、全部清除。
- 2026-11-18：**第三阶段：grants 追加与按 id 撤回**（全部向后兼容：`lib/store.ts` 新增 `addGrants` / `removeGrants` / `grantsByIntervention`；`loadGrants` / `saveGrants` / `grantsFor` / `clearGrants` / `isGrant` 的行为不变，存储键不变）：供主办方端的桥在求解通过后把批准的资源写成 grants，并只撤回这次写入的那几条。`addGrants` 丢弃非法条目、按 id 去重（同 id 替换）、一律强制 `is_sample: true`；`removeGrants` 只删给定 id。规则见「浏览器存储」一节。页面暂未调用（主办方端的写回操作尚未做）。测试：`lib/store.test.ts`；`lib/demo-mainline.test.ts` 新增「演示最后一幕」一组用例（含 store 往返）。
- 2026-11-18：**第四阶段契约**（全部向后兼容；本次只是契约，不实现新的引擎逻辑）。规则见「① 类型一览」中「第四阶段契约新增」：
  - ⚠️ **用户批准扩大两个已发布的联合类型**：`RouteType` 追加 `'competition'`（`ROUTE_TYPES` 现为四项）；`AlternativeSuggestion.kind` 追加 `'stepping_stone'`、`'remote_option'`。对它们做穷尽式映射的代码需要补新成员并保留通用默认文字（本次已补：`app/journal/labels.ts`、`app/journal/PlanTables.tsx`、`app/map/RecommendationReplay.tsx`、`app/map/AdventureMap.tsx`、`app/quests/[id]/quest-assessment.tsx`、`app/quests/[id]/alternatives.tsx`、`lib/path/shared.ts`、`lib/path/plan.ts`）。
  - 新增可选字段：`RouteStep.relation` / `official`（`RouteStepOfficial` / `ROUTE_STEP_OFFICIAL_KINDS`）/ `evidence_needed`（缺失 = 未记录；`diffRoutes` 不比较这三个字段）；`Opportunity.team_requirement`（`TeamRequirement`）；`EvalOptions.catalog`。
  - 新类型 `ViewPreference` / `VIEW_PREFERENCES`；`lib/store.ts` 新增 `loadViewPreference` / `saveViewPreference`（新键 `view_preference`，默认 `'adventure'`），加进 `STORE_VALIDATORS`（`isViewPreference`）与备份（旧备份照常导入）。
  - `validateOpportunity` 接受并校验 `team_requirement`（`min_size` / `max_size` 给出时为不小于 1 的整数）；现有机会数据不变、全部通过。
  - `AlternativeSuggestion` 两种新 kind 的字段取值与结果顺序（next_cycle → same_field → stepping_stone → remote_option）写在 `lib/types.ts` 该接口的注释里；`opportunity_id` 可能指向没有详情页的用户发布机会，页面生成链接前要确认它在已核实目录里。
  - 备份文件新增可选键 `view_preference`，不算格式变化，`format_version` 仍为 1：旧文件照常导入；新文件在旧版本应用里只会提示忽略了一个未知部分。
  - **引擎尚未**生成 competition 路线、`stepping_stone` / `remote_option` 建议，也尚未填写 RouteStep 的三个字段；`planRoutes` / `findAlternatives` / `analyzeGaps` / `diffRoutes` 的输出与改动前相同（`lib/contract-p4.test.ts` 中标 "contract only" 的测试守住这一点，下一层实现时有意修改）。
  - **`lib/metrics/` 本轮归 Charles**；`package.json` 的 `metrics` 脚本等他确定入口文件后再加。
- 2026-11-19：**第四阶段第 1 层：引擎实现**（向后兼容；规则见「① 类型一览」末尾「第四阶段第 1 层：引擎规则」）：
  - 新文件 `lib/match/evidence-building.ts`：共用筛选 `findEvidenceBuildingCandidates`（已核实目录、非 user_posted、非目标自身、截止没过、资格不是 not_eligible、领域标签有交集**并且**类别产出能对上目标还缺的证据）。
  - `planRoutes`：传了 `options.catalog` 时可能在最后多一条 `competition` 路线（`routes` 现为 2–4 条）；每个步骤都填 `relation` / `official` / `evidence_needed`。**不传 `catalog` 时**去掉这三个字段后与 0905b62 逐字相同（基线钉在 `lib/contract-p4.test.ts`；按数据指纹记录 0905b62 与 3509d8e 两份数据的基线；数据变了这两条对照跳过、不失败，标题注明 "runs only on the data snapshots it was recorded for"）。
  - `findAlternatives`：新增 `stepping_stone`、`remote_option`；被归入新类的机会不再出现在 `same_field`（同一机会只出现一次）。没有新类出现的输入上旧两类不变。
  - `analyzeGaps`：读 `team_requirement`（`required` 为 true → materials 一条；null → unknown_info 一条；其余不变）。
  - `lib/types.ts` 只加了可选字段 `RouteStep.related_opportunity_id?: string | null` 与注释更新；已有字段与联合类型未改。
  - 页面暂未传 `catalog`，所以 competition 路线在页面上还不会出现；`findAlternatives` 的两类新建议页面已能收到（Quest Details 等已为新 kind 准备了默认文字）。
  - 真实数据上（截至 2026-11-19 的数据）：competition 0、stepping_stone 0、remote_option 2（`sample-leo` / `sample-noor` × `dan-herbatschek-fellowship-2027`）。测试不写死这些条数。
  - 竞赛候选小时未知时 `feasible_by_deadline` 不报 true（改报 null）；组队要求没有官网原文时 basis 为 missing_field。
  - 测试：`lib/engine-p4.test.ts`（三项功能与共用筛选的正向 / 反向 / blocked；真实目录上只断言不随数据变化的性质，并在「真实目录 + 虚构机会」上确认三类都实际出现）、`lib/fairness-p4.test.ts`（只改学校名 / 显示名结果不变）；`lib/contract-p4.test.ts` 中原来两条 "contract only" 测试按新行为改写。
- 2026-11-19：**第四阶段第 1 层评审修补**（向后兼容；没有 competition / 新建议的输入结果不变，有基线测试）：
  - `stepping_stone` 看时间：目标截止已过且不再举办不给；截止已过时写明是为以后的轮次；截止未过时候选须在目标截止前结束；已开始的候选不给。
  - competition 路线要求候选 `start_date` 可解析且不早于 today（已开始的不生成），`end_date` 早于目标截止。
  - 标为必需、原文措辞含 "team" 的准备项：`official` 仍保守为 `team_suggestion`，但 `relation` 改为中性句子，`description` 开头随之调整，不再自相矛盾。
  - competition 那一步与 `stepping_stone` 的文字如实写出候选的费用与形式；小时未知时 `rationale` 的周数写成 at least。
  - `diffRoutes` 对 competition 路线的出现 / 消失 / 换场给出原因。
  - 数据约定：团队建议的准备项一律 `required_for_application: false`。
- 2026-11-19：**参与形式未知（`OpportunityFormat` 追加 `'unknown'`）与线下地点不明确**：
  - ⚠️ **对已发布联合类型的扩展（项目负责人已同意）**：`OpportunityFormat` 现为 `'online' | 'in_person' | 'hybrid' | 'unknown'`，`OPPORTUNITY_FORMATS` 同步为四项。对它做穷尽式映射的代码需要补 `unknown` 分支，且不能显示成别的形式。`validateOpportunity` 接受 `unknown`；`opportunityWarnings` 对它给一条「形式未确认」提醒，不再给「线下但差旅未知」那条；`lib/data.ts` 加载、`lib/backup.ts` 导入用户发布的机会都不因它丢记录。
  - 引擎规则见「接入学生端函数的提示」中「参与形式未知与地点不明确」，`explainMatch` 的 `format` / `transport` 两条见「第二阶段新函数」；`missing_info` 新增两个字段名 `opportunity.location.format`、`opportunity.location`（`analyzeGaps` 的可读名称：「whether it takes place online or in person」「where exactly it takes place」）。
  - 结果变化：只有国家的线下 / 混合机会（当前真实数据中的 `doe-suli-summer-2027`、`noaa-hollings-scholarship-2027`、`doe-cci-summer-2027`，以及无地点的 hybrid `dan-herbatschek-fellowship-2027`）对交通可靠的示例学生（`sample-maya`、`sample-ana`）`missing_info` 多一项 `opportunity.location`、`format` 理由由 true 变为 null；`reachable` 不变（这些机会本来就缺「是否自费差旅」等信息）。`data/scenarios/` 的示例机会都有州和城市，演示最后一幕不变。
  - 规则层面的两处收紧（真实数据与示例场景中目前没有触发的组合）：① 只有国家（或没有地点）的线下 / 混合机会 + 交通 limited / none 或需自费差旅 + **approved** 的交通补助 / 替代参与方式：此前为 `true`，现在为 **`null`**（`missing_info` 含 `opportunity.location`；`explainMatch` 的 `format` / `transport` 理由由 true 变为 null）；交通 reliable、无需差旅的同一机会本来就是 null，两者口径统一。② 形式为 `unknown` 且 `requires_travel_expense === true`：此前不造障碍（null），现在生成「需要自费差旅」障碍，未化解为 false、化解后为 null。另外，`location` 非对象 / `format` 缺失或非法的坏数据此前会被当作线下（可能得到 true），现在按 `unknown` 处理。
  - 页面跟着改的文件（`app/quests/`，经队友 A 在 issue 中同意由主导统一实现）：`app/quests/board-model.ts`（「Online or hybrid」排除 `unknown`）、`app/quests/page.tsx`（标签 "Format unknown"；形式未知且没有地点时 Location 显示 "Format unknown — confirm with the organizer"）、`app/quests/[id]/quest-details.tsx`（新增 Format 一行，unknown 显示 "Unknown — confirm with the organizer"）。其他页面没有按形式取文字或分支的地方。
  - 测试：`lib/format-unknown.test.ts`（新增；含只有国家 × 交通 × 差旅 × 支持的结果表、单调性、形式未知 × 自费差旅、坏 `location` 数据）、`app/quests/board-model.test.ts`（新增一条）、`lib/reachability/reachability.test.ts`（两个只测交通规则的虚构机会补上州；一条 `missing_info` 断言加上 `opportunity.location`）。
- 2026-11-19：**文档补记（只记已有实现，签名与行为都没有变化）**：
  - `runWhatIfWithPlan`（`lib/joint/whatif.ts`）：与 `runWhatIf` 同一次求解、同一次独立复核，另外返回方案明细 `plan`（`WhatIfPlanDetail`）；`/organizer` 页面现在用它，`runWhatIf` 是它只取 `view` 的包装。见「接入学生端函数的提示」中「主办方 What-if」。
  - `/organizer` 的本地演示桥：纯函数在 `lib/joint/bridge.ts`（`decideBridge`、`bridgeGrantId` / `isBridgeGrantOf` / `findBridgeGrants` 等，不碰存储），浏览器端读写在 `app/organizer/bridge-store.ts`，界面在 `app/organizer/student-bridge.tsx`。读写只经 `lib/store.ts`：写入用 `addGrants`、找回用 `grantsByIntervention`、撤回用 `removeGrants`（按 id，只删本场景的桥写入的 grant）；学生端目录里没有的机会先用 `addUserPostedOpportunity` 存一份本地示例副本（存储层强制 `user_posted` + `is_sample`）。写入的 grant 都是模拟（`is_sample: true`），只来自已批准措施、OPTIMAL 且通过复核的方案。
  - `lib/official-link.ts`：`hasOfficialPage`（用户发布 / 示例机会或占位链接 → 不显示「官方页面」链接）、`journalOfficialUrl`（Quest Journal 条目该显示的官方链接，找不到机会时只认非占位的抄录链接）、`isPlaceholderUrl`（非 http(s) 或保留示例域名 example.com / .org / .net 及其子域）。纯函数，不抛异常。
  - `lib/metrics/`（归 Charles）：联合求解器与基线在示例场景上的可靠性指标，用 `npm run metrics` 运行；只是这些示例输入上的算法正确性证据，不代表真实影响。
  - Connect 本地示例的保护规则（未成年人 / 年级 ≤ 12 / 年龄不明时更严格的默认设置）写在 `lib/connect/protection.ts` 的文件头。
- 2026-11-19：**基线 D「充分协调的分离式规划器」已实现**（规则见「联合求解模型」第 10 条 D 行）：
  - ⚠️ **用户批准扩大已发布的联合类型 `BaselineId`**：追加 `'D_coordinated'`。`BaselineRow` 新增可选字段 `coordination?: { rounds; converged; max_rounds } | null`（只有 D 行带）。其他类型与字段不变。**对 `BaselineId` 做穷尽式映射（如 `Record<BaselineId, …>`）、或写死基线行数 / 行顺序的代码需要补 D**（本次已补：`lib/joint/baselines.ts`、`lib/joint/whatif.ts`、`app/organizer/what-if.tsx`、`lib/metrics/format.ts`、`lib/metrics/reliability.ts`）。
  - `compareBaselines` 的 `rows` 现为五行：A、B、C、D、joint；A / B / C / joint 四行逐字段不变。`notes` 中「基线 D 未实现」一句改为「D 与联合求解打平是预期中可能的结果……」，并追加 D 的协调说明。新文件 `lib/joint/baseline-d.ts`（`planCoordinated`、`MAX_COORDINATION_ROUNDS = 50`），不 import `./solve`；`lib/joint/baselines.ts` 另导出 `compareBaselinesWith`（第三参数只供测试注入较小的轮数上限）。
  - D 考虑软要求（必须启用的措施、`min_gain`、公平底线），做不到时提议空方案、`soft_requirements_met = false`，与联合求解一致，不放松。
  - What-if：`WhatIfBaselineRow` 新增 `coordination`、`coordination_label`（其他行为 null）；`/organizer` 的基线表多一行 D 并显示轮数，表下说明 D 与联合求解打平的含义。
  - 指标（`lib/metrics/`，`npm run metrics`）：基线表多出 D 一行 / 一列（数字取验证器重算）；`BASELINE_IDS` 为 A、B、C、D、joint。协调轮数由 not_measured 改为对 D 实测（`CaseMetrics.baselines[].coordination`、汇总 `coordination_rounds` 给出最小 / 最大 / 分布与未收敛数，没有 D 行的用例计为未测量），并说明轮数反映的是协议设计（学生端第 1 轮就交出完整报告）而不是协调难度；新增 `d_vs_joint` 对照（打平数、D 不可执行数、D 的 N 超过联合求解的用例会醒目标出）；基线说明补上「D 考虑公平底线」。`not_measured` 只剩 runtime。
  - 结果（模拟）：三个示例场景在 protect、公平底线、tradeoff（`loss_cap` 0 / 2 / 3）、`min_gain` 下，D 与联合求解在 N、L、成本上全部打平，均 2 轮收敛。测试：`lib/joint/baseline-d.test.ts`（含与穷举参考、40 个固定种子随机小场景的对照）。
- 2026-11-19：**学生端可靠性指标与截止当天的口径差异（文档补记；同日已修，见本条末尾）**：`lib/metrics/route-checker.ts` 是不 import `lib/path/` 的独立路线检查器，`lib/metrics/student-reliability.ts` 在全部示例档案 × 已核实机会上统计（`npm run metrics` 的第二段）。检查器按规则文字把「today 到截止日的天数差（不含 today 当天）」算作可用天数；`planRoutes` 在截止日就是 today 时按至少 1 天计算容量。两者只在截止当天不同，当前数据没有命中。**已修（2026-11-19）**：`planRoutes` 在截止日就是 today（天数差 0）时 `feasible_by_deadline` 改报 `null` 并加截止当天的提醒（规则见「接入学生端函数的提示」·`planRoutes`）；截止已过（false）和天数差 ≥ 1 的行为不变。检查器的独立实现不变，两者现在一致（`lib/metrics/route-checker.test.ts` 有截止当天的对照）。`planAcrossOpportunities` 的 `feasible_alone`（天数含今天，截止当天 D = 1）与 `analyzeReachability` 的截止前准备时间（截止当天按 1 天容量）口径不同，未改。此前变更记录里「`metrics` 脚本等确定入口文件后再加」已完成（`package.json` 的 `metrics`）。
- 2026-11-19：**准备项 `source_text` 的 `Official excerpt:` 前缀**（向后兼容；签名与类型不变）：数据里官方必需的准备项写作 `Official excerpt: "<官网原文>" <我们的核实说明>`，说明里有 "team estimates"，此前被 `prepOfficial` 全部判成 `team_suggestion`。新增纯函数 `lib/source-text.ts` 的 `parseSourceText`（拆出 `excerpt` / `notes` / `marked_official`）；`prepOfficial` 在原规则前加一条：必需 + 有前缀 + 引号内原文非空 → `official_requirement`；官方步骤的 `description` 只引引号内原文；地图节点显示 `Stated by the organizer — “<原文>”`，核实说明另起 `Our note: …`。没有前缀的写法行为不变。规则见「第四阶段第 1 层：引擎规则」与「⑤ 数据约定」。
- 2026-11-19：**截止当天不再判为可达 / 来得及（行为变化）**：`analyzeReachability` 在 today 等于截止日时原来按「剩 1 天」算，必需准备 ≤ 每周小时 / 7 时可能为 `reachable: true`；现在为 `null`，`missing_info` 新增 `opportunity.deadline.closing_time`，`summary` 为截止当天的那句提醒（「今天做不完」的未化解时间障碍照旧为 false；截止已过与截止前一天及更早的行为不变；approved 的 grant 不能把它变成 true）。`planAcrossOpportunities` 截止当天的条目 `feasible_alone` 原来可能为 true / false，现在为 `null`，`note` 与 `warnings` 加同一句提醒。`explainMatch`（time 理由为 null，截止当天不再说「放得下」）、`analyzeGaps`（一条 `unknown_info:opportunity.deadline.closing_time`）、Quest 页面的「向主办方提问」与 Journal 的缺失信息说明都给新路径加了可读文字。`scenarioReadinessProblems`（`lib/joint/scenario-template.ts`）的演示窗口检查随之把截止日落在窗口最后一天也算作「在窗口里」。类型不变；真实数据（4 档案 × 13 机会，today = 2026-11-19）没有截止日为当天的机会，结果不变。
- 2026-11-19（issue 70）：**`explainMatch` 的 format 理由不再把「附近交通可靠」当成能去外州 / 外国的线下或混合机会**：学生档案的州（或国家）与机会地点的州（或国家）都已知且不同时——有未化解的交通障碍（如需自费差旅）→ false；交通障碍都已被批准的支持化解，或主办方写明不需要自费差旅 → true；其余 → null。任一方没写州时行为不变。`analyzeReachability` 不变（它在「是否自费差旅」未写明时本来就不给 true）。
- 2026-11-30（上线版 L1）：**新增「⑧ 上线版契约」**（全部向后兼容）：`lib/types.ts` 末尾新增 `AgeBand`、`AccountRole`、`ConsentRecord`、`Account`、`OpportunityStatus`、`IntakeFieldState`、`IntakeDraft`、`OrganizerImportRow`、`OutcomeStage`、`OutcomeRecord` 及取值常量；`lib/data.ts` 新增 `isDemoMode`、`filterCatalogForMode`，`catalogOpportunities` / `findCatalogOpportunity` 新增可选参数 `{ demo }`，正式模式（`NEXT_PUBLIC_DEMO_MODE=0`）下不返回示例机会，没设置时按演示模式，现有行为不变；Map 页一键示例入口只在演示模式出现。目录归属、分支规则（一项任务一个分支，PR 由 Zerune0 合并）、数据约定同步更新；后端表结构为草案，等用户确认选型。
- 2026-11-30（上线版 L2）：**后端选型 Supabase**（用户确认）。新增 `supabase/migrations/0001_accounts_and_student_store.sql`（`accounts`、`consents`、`student_store` + RLS + `delete_my_account()`）、`lib/auth/`（`supabase.ts`、`age.ts`、`legal.ts`）、`lib/sync/`（`plan.ts`、`sensitive.ts`、`client.ts`）、`/account`、`/legal/terms`、`/legal/privacy`（草稿）、`.env.example`、`docs/backend-setup.md`。`lib/store.ts`：新增存储键 `sync_meta`、`loadSyncMeta` / `saveSyncMeta`、`TRACKED_SYNC_KEYS`；`writeJSON` / `removeKey` 新增可选参数 `{ track }`（向后兼容）。「⑧」里的后端草案按实际实现改写：学生数据按存储键存在一张表里，不再按实体分表。没配置 Supabase 变量时网站行为不变。
- 2026-11-30（上线版 L2，按审查修订，同一分支）：同步改用数据库发的 `revision` 判断云端改动（不比较设备时钟）；本机删除会同步；同步记录绑定账号，换账号必须先选择合并或替换，退出可清除本机数据；规划快照只在敏感数据同意后同步；建账号改为 `create_my_account()` 一次事务完成，缺当前版本同意时要求补签；同意记录只能撤回、日期由数据库填；本人不能改年龄段和角色；未满 13 岁删除刚建的登录记录并在本机记住提示。第二轮审查：上传改为按 revision 有条件写入；退出并清除前先同步并提示未同步内容；13 岁以下提示 24 小时后失效；读取同意记录或删除登录记录失败时提示。迁移文件尚未在任何环境运行过，直接修订 `0001`。
- 2026-11-30（上线版 L4）：新增 `lib/security/headers.ts`（安全响应头）、`app/error.tsx`、`app/global-error.tsx`、`app/not-found.tsx`、`.github/dependabot.yml`、`docs/operations.md`（出事怎么恢复）；`next.config.ts` 加 `headers()`。规则见「⑧ 安全响应头」。
- 2026-11-30（上线版 L4，错误监控）：用户选定 Sentry。新增 `lib/monitoring/`（`scrub.ts`、`client.ts`）、`components/MonitoringStart.tsx`，`app/layout.tsx` 引用；错误页面调用 `reportError`；`lib/security/headers.ts` 新增 `sentryOrigin`；新增依赖 `@sentry/browser`（固定 11.12.0）；`.env.example` 新增 `NEXT_PUBLIC_SENTRY_DSN`；隐私政策草稿新增「Error reports」。
- 2026-11-30（上线版 L5，端到端测试与自动检查）：新增 `e2e/`（Playwright：演示主线、数据导出 / 删除 / 导入、账号页未开启、全部页面 × 4 个示例学生 × 390/1280px × 两种视图的排版检查、正式模式不出现示例机会）、`playwright.config.ts`、`.github/workflows/ci.yml`（PR 和推送到 `main` 时跑 lint、typecheck、单元测试、build、e2e、正式模式 e2e；不用任何 secret）；`.github/dependabot.yml` 新增 `github-actions`。新增开发依赖 `@playwright/test`（固定 1.65.1）；`package.json` 新增脚本 `typecheck`、`e2e`、`e2e:production-mode`；`next.config.ts` 的 `distDir` 可由 `NEXT_DIST_DIR` 改（只给正式模式 e2e 用，默认仍是 `.next`），`tsconfig.json` 相应加入 `.next-production-mode/types`。e2e 只按角色 / 标签 / 可见文字找元素，不加 `data-testid`；改了主线上的按钮文字或标题要同步改 `e2e/`。排版检查发现、需要页面负责人修的问题列在 `e2e/layout.spec.ts` 的 `KNOWN_ISSUES`（修好后删掉对应条目）。
- 2026-11-30（上线版 L6，自愿结果汇总数据层）：新增 `lib/outcomes/`（`summarizeOutcomes`、`anonymizeOutcomeSummary`、`aggregateOutcomeSummaries`、`hasShareOutcomesConsent`、`isAnonymizedOutcomeSummary`、`entryReachedStage` 及常量），规则见「⑧ 自愿结果汇总」。`lib/types.ts` 不变；匿名汇总用本目录的 `AnonymizedOutcomeSummary`，不用 `OutcomeRecord`（原因见该节）。
- 2026-11-30（上线版 L6 评审修正）：`aggregateOutcomeSummaries` 的最小组规模不能调到 10 以下；新增 `OUTCOME_CELL_CAP`（每条记录每格最多计 5）；年月范围只在每个月份都够 10 条时给出；`OUTCOME_DISCLAIMER` 拆成 `OUTCOME_PERSONAL_DISCLAIMER` 和 `OUTCOME_AGGREGATE_DISCLAIMER`；不存在的日期（如 2027-02-31）不给年月；写明云端汇总只能按固定周期、重复提交由服务端去重。
- 2026-12-01（上线版 C1 / C2 契约，Charles 提出、用户批准）：**`Scenario.is_sample` 从字面量 `true` 放宽为 `boolean`**（依赖字面量类型的代码——如把 `scenario.is_sample` 赋给 `true` 类型的字段——可能需要加判断）；新增可选字段 `Scenario.origin?: 'sample' | 'imported'`（缺省 = `'sample'`）和 `scenarioOrigin()`；新增类型 `OrganizerImportRecord`；`lib/store.ts` 新增存储键 `organizer_import` 及 `loadOrganizerImport` / `saveOrganizerImport` / `clearOrganizerImport`（不同步、不进备份、`clearAll` 会清掉）；`OrganizerImportRow.row` 的注释写明是电子表格行号（表头 = 第 1 行）。首页 /organizer 链接在正式模式下改为「Organizer: import a student list」。规则见「⑧ 主办方导入的名单」。
- 2026-12-07（C6 隐私修正，用户批准，PR #140）：`OutcomeAggregate` 的数字改为档位（新增类型 `BandedCount`，`MaybeSuppressed` 保留）：`aggregateOutcomeSummaries` 的记录数、`rejected`、每个给出的格子都是 `bandCount` 档位，并加互补规则（1–9 条记录没有贡献的格子压制）；`organizer_0002` 同样改，并新增每月只算一次的快照表 `organizer_outcome_month_snapshots`、只计入月初之前建立且月初之前同意分享的账号。云端汇总的标题只有主人读得到（`organizer_summaries.title` 不给客户端列权限，新增 `organizer_my_summary_titles()`），队友看到固定字段生成的标签；成员离开或失去主办方身份时自动换邀请码。目录归属补记 `lib/organizer-cloud/` 归 Charles。`PRIVACY_VERSION` 改为 `2026-11-30-draft-4`。规则见「⑧ 主办方导入的名单」「⑧ 自愿结果汇总」。
- 2026-12-07（B6 证据审核后端契约，Charles 提出、用户批准，**待实现**）：新增「⑧ 证据审核」一节——一张表 `evidence_review_requests`、八个函数、`lib/evidence-review/` 的纯函数和客户端；只对 `18_plus` 开放；指纹只认服务端算的；学生端只显示固定标签「Opportunity Compass reviewer」，审核人 id 和备注只在审核日志，`evidence_request` 日志行只能经 `evidence_review_log()` 读且排除读取者自己的申请；快照只在 `pending` 时存在。`lib/types.ts` 不变。目录归属补记 `lib/evidence-review/`、`supabase/migrations/evidence_review_*` 归 Charles。
- 2026-12-07（Connect `connect_0004` 契约，Charles 提出、用户批准，**待实现**）：新增「⑧ Connect：原因与防护」一节——发布者 / 任务的固定原因（`status_reason` / `review_reason`，发布者本人可见）、`connect_review_publisher` / `connect_review_quest` 改为 5 参数（多 `p_reason`，旧版本 drop）、批准时拒绝过期任务、卡片消失（关掉分享或被锁定）时拒绝待处理邀请、被暂停的发布者不能直接写任务表、每个发布者最多 20 条草稿；新错误码 `reason_required`、`draft_limit`。证据审核的迁移改为排在 `connect_0004` 之后。**调用 `connect_review_*` 的代码需要改**（同一个 PR 里由 Charles 改）。
- 2026-12-08（`connect_0004` 第二轮，用户批准）：按 #153 的实现和评审修订——锁用 `for no key update`；拒绝邀请的触发器挂在 `connect_talent_cards` 的删除上，同样写 `responded_at`，并补数据处理迁移前遗留的待处理邀请；批准的检查顺序把原因 / 备注排在 `stale` 之后；reinstate 备注仍必填；任务原因新增审核人可选的 `deadline_passed`；草稿上限只数从未提交过审核的草稿；新建时在锁后再查暂停状态；非本人新建时触发器放行。仍未上线，调用方无需改动。
- 2026-12-08（B6 证据审核后端实现，用户批准）：「⑧ 证据审核」后端已实现（主导代 Charles 做）。细化三处：停止分享撤回只在学生自己关掉分享或清空设置时触发；技能不检查是否像联系方式；学生可读当天提交次数（`fetchUsedToday`）。另加两项保护：账号变成未成年时撤回其待审申请；审核人队列不显示提交人已不是成年账号的申请。签名见 `lib/evidence-review`。
