/**
 * wx.request 封装 + SSE 流式请求
 */
import { CONFIG } from "../utils/config";
import { type UnderstandingResult } from "../utils/understanding";
import { creditHeaders, setCreditCode, type CreditStatus } from "../utils/credits";

/** Typed error carrying HTTP status code for analytics error discrimination. */
export class ApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
  }
}

interface RequestOptions {
  showLoading?: boolean;
  timeout?: number;
  credit?: boolean;
  includeCode?: boolean;
}

function request<T>(url: string, method: string, data?: unknown, opts: RequestOptions & { password?: string } = {}): Promise<T> {
  if (opts.showLoading) {
    wx.showLoading({ title: "加载中...", mask: true });
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.credit) Object.assign(headers, creditHeaders(opts.includeCode !== false));
  if (opts.password) {
    headers["x-access-password"] = opts.password;
  }
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method: method as any,
      header: headers,
      data,
      timeout: opts.timeout,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data as T);
        } else {
          const msg = (res.data as any)?.error || (res.data as any)?.message || String(res.data) || "请求失败";
          reject(new ApiError(msg, res.statusCode));
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || "网络错误"));
      },
      complete() {
        if (opts.showLoading) {
          wx.hideLoading();
        }
      },
    });
  });
}

// ─── SSE 流式请求 ───

export interface GenerateParams {
  operationId?: string;
  input?: string;
  homework?: string;
  nextClass?: string;
  revision?: string;
  previousOutput?: string;
  wordCount?: string;
  style?: string;
  understanding?: UnderstandingResult | null;
  focus?: string;
  supplement?: string;
}

export function streamGenerate(
  params: GenerateParams,
  onChunk: (text: string) => void,
  signal?: { aborted: boolean },
): Promise<string> {
  return new Promise((resolve, reject) => {
    let fullText = "";
    let buffer = "";
    let utf8Remainder: Uint8Array = new Uint8Array(0);
    let sawDone = false;

    const req = wx.request({
      url: CONFIG.API.generate,
      method: "POST",
      enableChunked: true,
      header: { "Content-Type": "application/json", ...creditHeaders() },
      data: params,
      success(res: WechatMiniprogram.RequestSuccessCallbackResult) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          if (sawDone && fullText.trim()) resolve(fullText);
          else reject(new Error("生成中断，请重试"));
        } else {
          const msg = (res.data as any)?.error || "请求失败";
          reject(new ApiError(msg, res.statusCode));
        }
      },
      fail(err) {
        if (signal?.aborted) {
          resolve(fullText);
        } else {
          reject(new Error(err.errMsg || "网络错误"));
        }
      },
    });

    req.onChunkReceived((res: { data: ArrayBuffer }) => {
      if (signal?.aborted) { req.abort(); return; }
      const decoded = arrayBufferToString(res.data, utf8Remainder);
      utf8Remainder = decoded.remainder;
      const chunk = decoded.text;
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) continue;
        const data = trimmed.slice(6);
        if (data === "[DONE]") { sawDone = true; continue; }
        try {
          const parsed = JSON.parse(data);
          if (parsed.type === "error") {
            reject(new Error(parsed.message || "生成中断，请重试"));
            req.abort();
            return;
          } else if (typeof parsed.content === "string") {
            fullText += parsed.content;
            onChunk(fullText);
          }
        } catch { /* 忽略解析错误 */ }
      }
    });
  });
}

function arrayBufferToString(buffer: ArrayBuffer, pending: Uint8Array): { text: string; remainder: Uint8Array } {
  const incoming = new Uint8Array(buffer);
  const uint8 = new Uint8Array(pending.length + incoming.length);
  uint8.set(pending);
  uint8.set(incoming, pending.length);
  let completeLength = uint8.length;
  let lead = completeLength - 1;
  while (lead >= 0 && (uint8[lead] & 0xc0) === 0x80) lead--;
  if (lead >= 0) {
    const first = uint8[lead];
    const required = first < 0x80 ? 1 : first < 0xe0 ? 2 : first < 0xf0 ? 3 : 4;
    if (uint8.length - lead < required) completeLength = lead;
  }
  let str = "";
  for (let i = 0; i < completeLength; i++) {
    str += String.fromCharCode(uint8[i]);
  }
  return { text: decodeURIComponent(escape(str)), remainder: uint8.slice(completeLength) };
}

// ─── API 方法 ───

export interface CorrectParams {
  text: string;
  names: string;
  subject?: string;
}

export function correctText(params: CorrectParams): Promise<{ text: string }> {
  return request(CONFIG.API.correct, "POST", params);
}

export function detectSubject(text: string): Promise<{ subject: string }> {
  return request(CONFIG.API.detectSubject, "POST", { text });
}

export interface UnderstandParams {
  input: string;
  homework?: string;
  nextClass?: string;
}

export function understand(params: UnderstandParams): Promise<UnderstandingResult> {
  return request(CONFIG.API.understand, "POST", params, { timeout: 105_000 });
}

export function fetchCreditStatus(): Promise<CreditStatus> {
  return request(CONFIG.API.credits, "GET", undefined, { credit: true });
}

export async function redeemCreditCode(code: string): Promise<CreditStatus> {
  const status = await request<CreditStatus>(CONFIG.API.redeem, "POST", { code }, { credit: true, includeCode: false });
  setCreditCode(code);
  return status;
}

export interface LogParams {
  generationId?: number;
  actionType: string;
  contentConsent?: boolean;
  metadata?: Record<string, unknown>;
  installation_id?: string;
  session_id?: string;
  source?: string;
  event_id?: string;
  voice_session_id?: string;
}

export function log(params: LogParams): Promise<{ id?: number; ok: boolean }> {
  return request(CONFIG.API.log, "POST", params);
}

// ─── 学科词条（仅读取） ───

export interface SubjectTerms {
  id: number;
  subject: string;
  terms: string;
}

export function getSubjectTerms(): Promise<{ subjects: SubjectTerms[] }> {
  return request(CONFIG.API.subjectTerms, "GET");
}

// ─── 管理后台 ───

export interface StatsData {
  genCount: number;
  copyCount: number;
  directCopyCount: number;
  copyRate: number;
  directCopyRate: number;
  avgIterations: number;
  avgGenMs: number;
  actionCounts: Record<string, number>;
  voiceCount: number;
  correctCount: number;
}

export function getAdminStats(password?: string): Promise<StatsData> {
  return request(CONFIG.API.adminStats, "GET", undefined, { password });
}

export interface GenRecord {
  id: number;
  input_text: string;
  input_length: number;
  used_voice: boolean;
  output_text: string | null;
  generation_ms: number | null;
  iteration_count: number | null;
  copied: boolean;
  completed: boolean;
  created_at: string;
  updated_at: string | null;
  actions: ActionLog[];
}

export interface ActionLog {
  generation_id: number;
  action_type: string;
  metadata: unknown;
}

export interface RecordsData {
  records: GenRecord[];
  total: number;
  page: number;
  limit: number;
}

export function getAdminRecords(page = 1, limit = 50, password?: string): Promise<RecordsData> {
  return request(`${CONFIG.API.adminRecords}?page=${page}&limit=${limit}`, "GET", undefined, { password });
}
