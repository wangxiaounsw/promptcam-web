/**
 * 这台浏览器上次进 /admin 时是谁：'admin' 管理员、'member' 客户。外壳每次进门成功时写，进不去或登出时清。
 * 只用来「少等一步」：首页据此直接跳 /admin，/admin 据此不等服务端回话就先去「管理」。
 * 真正的权限仍然由服务端判断 —— 这个值错了，最多是多跳一次。
 */
const KEY = 'fordexa-admin-home';
export type HomeHint = 'admin' | 'member';

export function readHomeHint(): HomeHint | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'admin' || v === 'member' ? v : null;
  } catch {
    return null;
  }
}

export function writeHomeHint(v: HomeHint | null): void {
  try {
    if (v) window.localStorage.setItem(KEY, v);
    else window.localStorage.removeItem(KEY);
  } catch {
    // 存不了就每次多等一步，不影响使用
  }
}
