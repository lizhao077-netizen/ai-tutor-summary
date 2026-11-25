import { getInstallationId } from "./identity";

const CODE_KEY = "ali_credit_code";

export interface CreditStatus {
  enabled: boolean;
  freeCredits?: number;
  card?: { kind: "credits" | "days"; remaining: number; expiresAt: string | null; active: boolean } | null;
}

export function getCreditCode(): string {
  try { return wx.getStorageSync(CODE_KEY) || ""; } catch { return ""; }
}

export function setCreditCode(code: string): void {
  wx.setStorageSync(CODE_KEY, code.trim().toUpperCase());
}

export function creditHeaders(includeCode = true): Record<string, string> {
  const code = includeCode ? getCreditCode() : "";
  return {
    "x-client-id": getInstallationId(),
    ...(code ? { "x-credit-code": code } : {}),
  };
}
