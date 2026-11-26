"use client";

import { getIdentity } from "./identity";
import { type InputCharBucket, type InputMode } from "./input-mode";

// ─── UUID v4 generator (inline to avoid extra dependency) ───

function uuid4(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ─── Session-scoped state ───

let _generationId = 0;
let _generationStart = 0;
let _voiceSessionId = "";
let _voiceWasUsed = false;

export function getGenerationId() {
  return _generationId;
}

/** Start a new voice recording session. Returns the voice_session_id. */
export function beginVoiceSession(): string {
  _voiceSessionId = uuid4();
  return _voiceSessionId;
}

/** End the current voice recording session. No longer clears the ID — it must persist
 *  until trackGenerate carries it to the server for voice-action backfill. */
export function endVoiceSession() {
  /* no-op: keep _voiceSessionId for generate linkage */
}

/** Mark the voice session as having been used for the current input cycle.
 *  Only call after recognition.start() succeeds. */
export function markVoiceSessionUsed() {
  _voiceWasUsed = true;
}

/** Returns whether voice was ever used during this input session. */
export function getVoiceWasUsed(): boolean {
  return _voiceWasUsed;
}

/** Reset voice-used flag and clear pending voice session ID for a new input cycle. */
export function resetVoiceUsed() {
  _voiceWasUsed = false;
  _voiceSessionId = "";
}

export function getVoiceSessionId() {
  return _voiceSessionId;
}

// ─── 内容改进偏好（content consent） ───
// 默认保存反馈正文；用户可在设置页显式关闭。

const CONTENT_CONSENT_KEY = "feedbackContentConsent";

export type ContentConsentState = "unset" | "true" | "false";

export function getContentConsentState(): ContentConsentState {
  try {
    if (typeof localStorage === "undefined") return "unset";
    const v = localStorage.getItem(CONTENT_CONSENT_KEY);
    if (v === null) return "unset";
    return v === "true" ? "true" : "false";
  } catch {
    return "unset";
  }
}

export function getContentConsent(): boolean {
  // 未设置视为开启（默认保存）；用户显式关闭后才停止保存正文。
  return getContentConsentState() !== "false";
}

export function setContentConsent(value: boolean): void {
  try {
    localStorage.setItem(CONTENT_CONSENT_KEY, value ? "true" : "false");
  } catch { /* ignore */ }
}

// ─── Core helpers ───

function buildBody(actionType: string, meta?: Record<string, unknown>): Record<string, unknown> {
  const identity = getIdentity();
  const body: Record<string, unknown> = {
    actionType,
    contentConsent: getContentConsent(),
    installation_id: identity.installation_id,
    session_id: identity.session_id,
    source: identity.source,
    event_id: uuid4(),
  };
  if (_generationId) body.generationId = _generationId;
  if (_voiceSessionId) body.voice_session_id = _voiceSessionId;
  if (meta) body.metadata = meta;
  return body;
}

/** POST and await the response. Returns parsed JSON or null. */
async function post(actionType: string, meta?: Record<string, unknown>) {
  try {
    const res = await fetch("/api/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildBody(actionType, meta)),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** POST without awaiting — fire-and-forget for non-critical events. */
function fire(actionType: string, meta?: Record<string, unknown>) {
  fetch("/api/log", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildBody(actionType, meta)),
  }).catch(() => {});
}

// ─── Public analytics API ───

/**
 * Called at the start of generation.
 * Creates a generation_logs row on the server.
 * @param usedVoice — true if voice was ever used for this input (not whether recording is active right now)
 */
export async function trackGenerate(
  inputText: string,
  inputLength: number,
  usedVoice: boolean,
  subject?: string,
  templateId?: string | null,
  opts?: {
    focus?: string | null;
    flow?: "understood" | "direct";
    inputMode?: InputMode;
    charBucket?: InputCharBucket;
  },
): Promise<number> {
  _generationStart = Date.now();
  const isTranscript = opts?.inputMode === "transcript";
  const meta: Record<string, unknown> = {
    // 整节课转写永不进入分析内容存储，即使用户曾开启内容改进。
    inputText: "",
    inputLength: isTranscript ? 0 : inputLength,
    usedVoice,
    templateId: templateId ?? null,
  };
  if (opts?.inputMode) meta.inputMode = opts.inputMode;
  if (opts?.charBucket) meta.charBucket = opts.charBucket;
  if (subject) meta.subject = subject;
  if (opts?.flow) meta.flow = opts.flow;
  if (opts?.focus) meta.focus = opts.focus;
  const result = await post("generate", meta);
  if (result && result.id) {
    _generationId = result.id;
    return result.id;
  }
  return 0;
}

/** Called when generation completes successfully. */
export async function trackGenerateComplete(
  outputText: string,
  iterationCount: number,
  templateId?: string | null,
) {
  const ms = Date.now() - _generationStart;
  await post("generate_complete", {
    generationId: _generationId,
    // 生成文本属内容数据：仅在内容偏好开启时持久化；关闭时仍标记完成状态与耗时。
    outputText: getContentConsent() ? outputText : "",
    generationMs: ms,
    iterationCount,
    templateId: templateId ?? null,
  });
}

/** Called when generation fails or terminates abnormally. Reports terminal status. */
export async function trackGenerateError(errorMsg?: string, status?: string) {
  await post("generate_error", {
    generationId: _generationId,
    error: errorMsg || "未知错误",
    status: status || "error",
  });
}

/** Called when the user copies generated text. copy_delay_ms is computed server-side. */
export function trackCopy(
  templateId?: string | null,
  opts?: {
    generatedText?: string;
    copiedText?: string;
    edited?: boolean;
    lengthDelta?: number;
    copyScope?: "all" | "section";
    sectionTitle?: string;
  },
) {
  const meta: Record<string, unknown> = { templateId: templateId ?? null };
  // 生成文本与最终复制文本均为内容数据：仅在内容偏好开启时持久化，且同时携带两者以便关联。
  if (getContentConsent()) {
    if (opts?.generatedText !== undefined) meta.generatedText = opts.generatedText;
    if (opts?.copiedText !== undefined) meta.copiedText = opts.copiedText;
  }
  // 编辑量级（是否编辑、长度差）属行为指标，始终上报，不携带任何文本。
  meta.edited = opts?.edited ?? false;
  meta.lengthDelta = opts?.lengthDelta ?? 0;
  meta.copyScope = opts?.copyScope ?? "all";
  if (opts?.sectionTitle) meta.sectionTitle = opts.sectionTitle;
  fire("copy", meta);
}

/** Called when the user uses a quick-action button. */
export function trackQuickAction(label: string, revisionText?: string, templateId?: string | null) {
  const map: Record<string, string> = {
    "简短一点": "shorter",
    "更委婉一点": "softer",
    "多一点鼓励": "encourage",
    "更自然一点": "natural",
  };
  const actionType = map[label] || label;
  const meta: Record<string, unknown> = { templateId: templateId ?? null };
  // 动作标签属行为字符串，非课堂/成品内容，可始终上报。
  if (revisionText) meta.revisionText = revisionText;
  fire(actionType, meta);
}

/** Called when voice recording starts. */
export function trackVoiceStart() {
  fire("voice_start");
}

/** Called when voice recording ends. */
export function trackVoiceEnd(durationMs?: number) {
  fire("voice_end", durationMs ? { durationMs } : undefined);
}

/** Called when AI terminology correction is used. */
export function trackAICorrect(inputLength: number) {
  fire("ai_correct", { inputLength });
}

// ─── 参考写法（writing styles）埋点 ───

/** 参考写法区域实际进入视口时触发，每页/每会话一次。 */
export function trackTemplateSectionView() {
  fire("template_section_view");
}

/** 横向滚动导致有效卡片变化时触发一次（非逐像素）。 */
export function trackTemplateSwipe(templateId: string) {
  fire("template_swipe", { templateId });
}

/** 选中某个参考写法。elapsedMs 为距页面打开的时间。 */
export function trackTemplateSelect(templateId: string, elapsedMs: number) {
  fire("template_select", { templateId, elapsedMs });
}

/** 从一种写法切换到另一种写法。 */
export function trackTemplateChange(fromTemplate: string, toTemplate: string) {
  fire("template_change", { fromTemplate, toTemplate });
}

/** 取消当前已选写法。 */
export function trackTemplateCancel(previousTemplateId: string) {
  fire("template_cancel", { previousTemplateId });
}

// ─── 三态流程埋点（理解 / 成品生成 / 编辑摘要） ───
// 所有事件均为「行为事件」，不携带课堂文本；输入长度等非敏感量级可携带。

type InputAnalyticsMeta = {
  inputLength: number;
  inputMode: InputMode;
  charBucket: InputCharBucket;
};

function privacySafeInputMeta(meta: InputAnalyticsMeta): Record<string, unknown> {
  return {
    inputLength: meta.inputMode === "transcript" ? 0 : meta.inputLength,
    inputMode: meta.inputMode,
    charBucket: meta.charBucket,
  };
}

/** 有效输入开始（点击「帮我整理」且输入合法）。替代旧的两态 input-start 语义，不重复计数。 */
export function trackValidInputStart(meta: InputAnalyticsMeta & { usedVoice: boolean; subject?: string; templateId?: string | null }) {
  const m: Record<string, unknown> = {
    ...privacySafeInputMeta(meta),
    usedVoice: meta.usedVoice,
    templateId: meta.templateId ?? null,
  };
  if (meta.subject) m.subject = meta.subject;
  fire("valid_input_start", m);
}

/** 提交理解请求。 */
export function trackUnderstandingSubmit(meta: InputAnalyticsMeta & { templateId?: string | null }) {
  fire("understanding_submit", { ...privacySafeInputMeta(meta), templateId: meta.templateId ?? null });
}

/** 理解成功。fieldCount 为已确认字段数；不携带任何课堂文本。 */
export function trackUnderstandingSuccess(meta: { templateId?: string | null; hasHomework?: boolean; hasNextClass?: boolean; focus?: string | null; fieldCount?: number; inputMode?: InputMode; charBucket?: InputCharBucket; durationMs?: number }) {
  fire("understanding_success", {
    templateId: meta.templateId ?? null,
    hasHomework: meta.hasHomework ?? false,
    hasNextClass: meta.hasNextClass ?? false,
    focus: meta.focus ?? null,
    fieldCount: meta.fieldCount ?? 0,
    inputMode: meta.inputMode ?? "quick",
    charBucket: meta.charBucket ?? "lt_3k",
    durationMs: meta.durationMs ?? 0,
  });
}

/** 理解失败（含 5xx / 解析失败 / 超时）。 */
export function trackUnderstandingFailed(meta: { templateId?: string | null; status?: string; inputMode?: InputMode; charBucket?: InputCharBucket; durationMs?: number }) {
  fire("understanding_failed", {
    templateId: meta.templateId ?? null,
    status: meta.status || "error",
    inputMode: meta.inputMode ?? "quick",
    charBucket: meta.charBucket ?? "lt_3k",
    durationMs: meta.durationMs ?? 0,
  });
}

/** 理解失败后重试。 */
export function trackUnderstandingRetry(meta: { templateId?: string | null }) {
  fire("understanding_retry", { templateId: meta.templateId ?? null });
}

/** 跳过理解、直接生成成品（失败兜底路径）。 */
export function trackGenerateWithoutUnderstanding(meta: { templateId?: string | null }) {
  fire("generate_without_understanding", { templateId: meta.templateId ?? null });
}

/** 老师修改了理解字段（只上报字段名列表，绝不携带字段文本）。 */
export function trackUnderstandingCorrected(changedFields: string[], meta?: { templateId?: string | null; inputMode?: InputMode; charBucket?: InputCharBucket }) {
  fire("understanding_corrected", {
    changedFields,
    templateId: meta?.templateId ?? null,
    inputMode: meta?.inputMode ?? "quick",
    charBucket: meta?.charBucket ?? "lt_3k",
  });
}

export function trackTranscriptDetected(charBucket: InputCharBucket) {
  fire("transcript_detected", { inputMode: "transcript", charBucket });
}

export function trackTranscriptHelpOpen() {
  fire("transcript_help_open");
}

/** 老师通过课堂表现选择器选中/取消某个选项（只上报分组键与是否选中，绝不携带任何文本）。 */
export function trackPerformanceEdit(meta: { group?: string; selected: boolean }) {
  fire("performance_edit", { group: meta.group ?? null, selected: meta.selected });
}
