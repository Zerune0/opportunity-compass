/** 障碍汇总页（./page.tsx）的 ?scenario=：选中的示例场景；缺省、不止一个值或认不出时是第一个。 */
export function selectedScenarioId(ids: readonly string[], param: string | string[] | undefined): string | null {
  const value = typeof param === "string" ? param : undefined;
  return value !== undefined && ids.includes(value) ? value : (ids[0] ?? null);
}
