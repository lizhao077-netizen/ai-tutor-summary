/**
 * wx.getStorageSync / setStorageSync 封装
 */

export function get(key: string): string {
  try {
    return wx.getStorageSync(key) || "";
  } catch {
    return "";
  }
}

export function set(key: string, value: string): void {
  try {
    wx.setStorageSync(key, value);
  } catch { /* 忽略 */ }
}

export function remove(key: string): void {
  try {
    wx.removeStorageSync(key);
  } catch { /* 忽略 */ }
}
