import { createHash, randomInt } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase";

export type CreditCard = {
  kind: "credits" | "days";
  remaining: number;
  expiresAt: string | null;
  active: boolean;
};

export type CreditStatus = {
  enabled: true;
  freeCredits: number;
  /** 试用期剩余天数；0 表示试用已结束或未开始。 */
  trialDaysLeft: number;
  card: CreditCard | null;
};

export const creditsEnabled = () => process.env.CREDITS_ENABLED === "true";

export function getClientId(req: Request): string | null {
  const id = req.headers.get("x-client-id")?.trim() || "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ? id.toLowerCase()
    : null;
}

const CODE_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function normalizeCreditCode(value: string): string | null {
  const compact = value.toUpperCase().replace(/[\s-]/g, "");
  return /^AK[2-9A-HJKMNP-Z]{20}$/.test(compact) ? compact : null;
}

export function hashCreditCode(value: string): string | null {
  const normalized = normalizeCreditCode(value);
  return normalized ? createHash("sha256").update(normalized).digest("hex") : null;
}

export function hashGenerationFacts(facts: unknown): string {
  return createHash("sha256").update(JSON.stringify(facts)).digest("hex");
}

export function getCodeHash(req: Request): string | null {
  const value = req.headers.get("x-credit-code");
  return value ? hashCreditCode(value) : null;
}

function newCode(): string {
  let symbols = "";
  while (symbols.length < 20) {
    symbols += CODE_CHARS[randomInt(CODE_CHARS.length)];
  }
  return `AK-${symbols.match(/.{5}/g)!.join("-")}`;
}

export function isOperationId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function getCreditStatus(clientId: string, codeHash: string | null): Promise<CreditStatus> {
  const db = getSupabaseAdmin();
  const { data: deviceData, error: deviceError } = await db.from("credit_devices")
    .select("credits,trial_ends_at").eq("client_id", clientId).maybeSingle();
  if (deviceError) throw deviceError;
  const device = deviceData as unknown as { credits: number; trial_ends_at: string | null } | null;

  let card: CreditCard | null = null;
  if (codeHash) {
    const { data: cardData, error } = await db.from("credit_codes")
      .select("reward_type,remaining_credits,activated_at,expires_at")
      .eq("code_hash", codeHash).maybeSingle();
    if (error) throw error;
    const data = cardData as unknown as {
      reward_type: CreditCard["kind"];
      remaining_credits: number;
      activated_at: string | null;
      expires_at: string | null;
    } | null;
    if (data?.activated_at) {
      card = {
        kind: data.reward_type,
        remaining: data.remaining_credits,
        expiresAt: data.expires_at,
        active: data.reward_type === "credits"
          ? data.remaining_credits > 0
          : Boolean(data.expires_at && new Date(data.expires_at).getTime() > Date.now()),
      };
    }
  }
  const trialEndsAt = device?.trial_ends_at ? new Date(device.trial_ends_at).getTime() : 0;
  const trialDaysLeft = trialEndsAt > Date.now()
    ? Math.max(1, Math.ceil((trialEndsAt - Date.now()) / (24 * 60 * 60 * 1000)))
    : 0;
  return { enabled: true, freeCredits: device?.credits ?? 5, trialDaysLeft, card };
}

export async function activateCreditCode(code: string): Promise<CreditCard | null> {
  const hash = hashCreditCode(code);
  if (!hash) return null;
  const { data, error } = await getSupabaseAdmin().rpc("activate_credit_code", { p_hash: hash } as never).single();
  if (error) throw error;
  const row = data as { valid: boolean; kind: CreditCard["kind"]; remaining: number; expires_at: string | null } | null;
  if (!row?.valid) return null;
  return {
    kind: row.kind,
    remaining: row.remaining,
    expiresAt: row.expires_at,
    active: row.kind === "credits" ? row.remaining > 0
      : Boolean(row.expires_at && new Date(row.expires_at).getTime() > Date.now()),
  };
}

export async function reserveCredit(operationId: string, clientId: string, codeHash: string | null, factsHash: string) {
  const { data, error } = await getSupabaseAdmin().rpc("reserve_generation_credit", {
    p_operation_id: operationId,
    p_client_id: clientId,
    p_code_hash: codeHash,
    p_facts_hash: factsHash,
  } as never).single();
  if (error) throw error;
  return data as { allowed: boolean; reason: string; payment_source: string };
}

export async function finishCredit(operationId: string, clientId: string, success: boolean): Promise<void> {
  const { data, error } = await getSupabaseAdmin().rpc("finish_generation_credit", {
    p_operation_id: operationId,
    p_client_id: clientId,
    p_success: success,
  } as never);
  if (error || data !== true) throw error || new Error("Credit settlement did not complete");
}

export async function createCreditCodes(params: {
  count: number;
  kind: "credits" | "days";
  value: number;
  note: string;
}): Promise<string[]> {
  const codes = Array.from({ length: params.count }, () => newCode());
  const rows = codes.map((code) => ({
    code_hash: hashCreditCode(code),
    reward_type: params.kind,
    reward_value: params.value,
    remaining_credits: params.kind === "credits" ? params.value : 0,
    batch_note: params.note.slice(0, 120),
  }));
  const { error } = await getSupabaseAdmin().from("credit_codes").insert(rows as never);
  if (error) throw error;
  return codes;
}

export async function listCreditCodes() {
  const { data, error } = await getSupabaseAdmin().from("credit_codes")
    .select("code_hash,reward_type,reward_value,remaining_credits,batch_note,activated_at,expires_at,created_at")
    .order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  const rows = (data || []) as unknown as Array<{
    code_hash: string;
    reward_type: CreditCard["kind"];
    reward_value: number;
    remaining_credits: number;
    batch_note: string;
    activated_at: string | null;
    expires_at: string | null;
    created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.code_hash.slice(0, 10),
    kind: row.reward_type,
    value: row.reward_value,
    remaining: row.remaining_credits,
    note: row.batch_note,
    activatedAt: row.activated_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  }));
}
