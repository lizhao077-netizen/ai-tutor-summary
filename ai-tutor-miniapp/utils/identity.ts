/**
 * 匿名分析身份 — 微信小程序版
 *
 * 生成隐私最小化的标识符:
 * - installation_id: 持久化在 wx.storage 中的匿名安装标识
 * - session_id: 每次启动重新生成的匿名会话标识 (仅存在于内存)
 * 不收集任何可定位到具体用户的信息。
 */

function uuid4(): string {
  // 微信小程序基础库 2.24.4+ 可能未提供 getRandomValues
  // 使用确定性回退方案
  const chars = "0123456789abcdef";
  const template = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx";
  return template.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return chars[v];
  });
}

const INSTALLATION_KEY = "ai_tutor_installation_id";

export function getInstallationId(): string {
  try {
    let id = wx.getStorageSync(INSTALLATION_KEY) || "";
    if (!id) {
      id = uuid4();
      wx.setStorageSync(INSTALLATION_KEY, id);
    }
    return id;
  } catch {
    return uuid4();
  }
}

let _sessionId = "";

export function getSessionId(): string {
  if (!_sessionId) {
    _sessionId = uuid4();
  }
  return _sessionId;
}

export function newOperationId(): string {
  return uuid4();
}

export const SOURCE = "miniapp" as const;

export interface AnalyticsIdentity {
  installation_id: string;
  session_id: string;
  source: "miniapp";
}

export function getIdentity(): AnalyticsIdentity {
  return {
    installation_id: getInstallationId(),
    session_id: getSessionId(),
    source: SOURCE,
  };
}
