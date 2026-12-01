/**
 * 已登录账号在 /account 能做什么（上线版 L3）。纯函数。
 * 没有同意当前版本的条款和隐私政策（条款更新后，或注册中途失败）时：不同步、不能打开敏感信息同步；
 * 但退出登录（两种）、关闭敏感信息同步、导出、删除账号始终可用——不同意新条款的人也必须能随时离开、删除自己的数据。
 */
export interface AccountActions {
  /** 同步本浏览器与账号（包括「退出并清除」之前的最后一次同步）。 */
  sync: boolean;
  /** 打开敏感信息同步（13–17 岁另有确认，见 ./minors）。 */
  turnOnSensitiveSync: boolean;
  turnOffSensitiveSync: true;
  signOut: true;
  exportData: true;
  deleteAccount: true;
}

export function accountActions(hasCurrentConsent: boolean): AccountActions {
  const agreed = hasCurrentConsent === true;
  return { sync: agreed, turnOnSensitiveSync: agreed, turnOffSensitiveSync: true, signOut: true, exportData: true, deleteAccount: true };
}
