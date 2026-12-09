"use client";

import { getInstallationId } from "@/lib/identity";

const CARD_KEY = "ali_credit_code";

export type CreditStatusResponse = {
  enabled: boolean;
  freeCredits?: number;
  trialDaysLeft?: number;
  card?: { kind: "credits" | "days"; remaining: number; expiresAt: string | null; active: boolean } | null;
};

export function getStoredCreditCode(): string {
  try { return localStorage.getItem(CARD_KEY) || ""; } catch { return ""; }
}

export function setStoredCreditCode(value: string): void {
  localStorage.setItem(CARD_KEY, value.trim().toUpperCase());
}

export function creditHeaders(): Record<string, string> {
  const code = getStoredCreditCode();
  return {
    "x-client-id": getInstallationId(),
    ...(code ? { "x-credit-code": code } : {}),
  };
}

export async function fetchCreditStatus(): Promise<CreditStatusResponse> {
  const res = await fetch("/api/credits", { headers: creditHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error("额度暂时无法查询");
  return res.json();
}

export async function redeemCreditCode(code: string): Promise<CreditStatusResponse> {
  const res = await fetch("/api/redeem", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-client-id": getInstallationId() },
    body: JSON.stringify({ code }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || "兑换失败，请稍后重试");
  }
  const status = await res.json() as CreditStatusResponse;
  setStoredCreditCode(code);
  return status;
}
