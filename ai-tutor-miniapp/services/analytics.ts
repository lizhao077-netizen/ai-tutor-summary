/**
 * 埋点上报 — 小程序版
 * 通过 /api/log 记录用户行为到 Supabase
 *
 * 与 Web 版 lib/analytics.ts 保持语义一致：
 * - 匿名身份 (installation_id / session_id / source)
 * - 事件幂等 (event_id)
 * - 语音会话生命周期 (voice_session_id)
 * - 学科跟踪 (subject)
 * - 生成错误上报 (generate_error)
 */

import { log } from "./api";
import { getIdentity } from "../utils/identity";
import { get as storageGet, set as storageSet } from "../utils/storage";
import { type InputCharBucket, type InputMode } from "../utils/input-mode";

// ─── UUID v4 (inline, no external dependency) ───

function uuid4(): string {
  const chars = "0123456789abcdef";
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return chars[v];
  });
}

// ─── Session-scoped state ───

let _generationId = 0;
let _generationStart = 0;
let _voiceSessionId = "";
let _voiceWasUsed = false;

export function beginVoiceSession(): string {
  _voiceSessionId = uuid4();
  return _voiceSessionId;
}

export function endVoiceSession() {
  /* no-op: keep _voiceSessionId for generate linkage */
}

export function markVoiceSessionUsed() {
  _voiceWasUsed = true;
}

export function getVoiceWasUsed(): boolean {
  return _voiceWasUsed;
}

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
  const v = storageGet(CONTENT_CONSENT_KEY);
  if (v === "") return "unset"; // storage.get 对缺失键返回 ""
  return v === "true" ? "true" : "false";
}

export function getContentConsent(): boolean {
  // 未设置视为开启（默认保存）；用户显式关闭后才停止保存正文。
  return getContentConsentState() !== "false";
}

export function setContentConsent(value: boolean): void {
  storageSet(CONTENT_CONSENT_KEY, value ? "true" : "false");
}

// ─── Helpers ───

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

// ─── Public API ───

export async function trackGenerate(
  inputText: string,
  inputLength: number,
  usedVoice: boolean,
  subject?: string,
  templateId?: string | null,
  opts?: { focus?: string | null; flow?: "understood" | "direct"; inputMode?: InputMode; charBucket?: InputCharBucket },
) {
  try {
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
    const res = await log(buildBody("generate", meta) as Parameters<typeof log>[0]);
    _generationId = res.id ?? 0;
  } catch { /* 埋点失败不影响核心功能 */ }
}

export function trackGenerateComplete(outputText: string, iterationCount: number, templateId?: string | null) {
  if (!_generationId) return;
  const generationMs = Date.now() - _generationStart;
  log(buildBody("generate_complete", {
    generationId: _generationId,
    // 生成文本属内容数据：仅在内容偏好开启时持久化；关闭时仍标记完成状态与耗时。
    outputText: getContentConsent() ? outputText : "",
    generationMs,
    iterationCount,
    templateId: templateId ?? null,
  }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackGenerateError(errorMsg?: string, status?: string) {
  if (!_generationId) return;
  log(buildBody("generate_error", {
    generationId: _generationId,
    error: errorMsg || "未知错误",
    status: status || "error",
  }) as Parameters<typeof log>[0]).catch(() => {});
}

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
  if (!_generationId) return;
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
  log(buildBody("copy", meta) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackQuickAction(label: string, revisionText?: string, templateId?: string | null) {
  if (!_generationId) return;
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
  log(buildBody(actionType, meta) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackVoiceStart() {
  log(buildBody("voice_start") as Parameters<typeof log>[0]).catch(() => {});
}

export function trackVoiceEnd(durationMs?: number) {
  log(buildBody("voice_end", durationMs ? { durationMs } : undefined) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackAICorrect(inputLength: number) {
  log(buildBody("ai_correct", { inputLength }) as Parameters<typeof log>[0]).catch(() => {});
}

// ─── 参考写法（writing styles）埋点 ───

export function trackTemplateSectionView() {
  log(buildBody("template_section_view") as Parameters<typeof log>[0]).catch(() => {});
}

export function trackTemplateSwipe(templateId: string) {
  log(buildBody("template_swipe", { templateId }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackTemplateSelect(templateId: string, elapsedMs: number) {
  log(buildBody("template_select", { templateId, elapsedMs }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackTemplateChange(fromTemplate: string, toTemplate: string) {
  log(buildBody("template_change", { fromTemplate, toTemplate }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackTemplateCancel(previousTemplateId: string) {
  log(buildBody("template_cancel", { previousTemplateId }) as Parameters<typeof log>[0]).catch(() => {});
}

// ─── 三态流程埋点（理解 / 成品生成 / 编辑摘要） ───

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

export function trackValidInputStart(meta: InputAnalyticsMeta & { usedVoice: boolean; subject?: string; templateId?: string | null }) {
  const m: Record<string, unknown> = { ...privacySafeInputMeta(meta), usedVoice: meta.usedVoice, templateId: meta.templateId ?? null };
  if (meta.subject) m.subject = meta.subject;
  log(buildBody("valid_input_start", m) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackUnderstandingSubmit(meta: InputAnalyticsMeta & { templateId?: string | null }) {
  log(buildBody("understanding_submit", { ...privacySafeInputMeta(meta), templateId: meta.templateId ?? null }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackUnderstandingSuccess(meta: { templateId?: string | null; hasHomework?: boolean; hasNextClass?: boolean; focus?: string | null; fieldCount?: number; inputMode?: InputMode; charBucket?: InputCharBucket; durationMs?: number }) {
  log(buildBody("understanding_success", {
    templateId: meta.templateId ?? null,
    hasHomework: meta.hasHomework ?? false,
    hasNextClass: meta.hasNextClass ?? false,
    focus: meta.focus ?? null,
    fieldCount: meta.fieldCount ?? 0,
    inputMode: meta.inputMode ?? "quick",
    charBucket: meta.charBucket ?? "lt_3k",
    durationMs: meta.durationMs ?? 0,
  }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackUnderstandingFailed(meta: { templateId?: string | null; status?: string; inputMode?: InputMode; charBucket?: InputCharBucket; durationMs?: number }) {
  log(buildBody("understanding_failed", {
    templateId: meta.templateId ?? null,
    status: meta.status || "error",
    inputMode: meta.inputMode ?? "quick",
    charBucket: meta.charBucket ?? "lt_3k",
    durationMs: meta.durationMs ?? 0,
  }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackUnderstandingRetry(meta: { templateId?: string | null }) {
  log(buildBody("understanding_retry", { templateId: meta.templateId ?? null }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackGenerateWithoutUnderstanding(meta: { templateId?: string | null }) {
  log(buildBody("generate_without_understanding", { templateId: meta.templateId ?? null }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackUnderstandingCorrected(changedFields: string[], meta?: { templateId?: string | null; inputMode?: InputMode; charBucket?: InputCharBucket }) {
  log(buildBody("understanding_corrected", {
    changedFields,
    templateId: meta?.templateId ?? null,
    inputMode: meta?.inputMode ?? "quick",
    charBucket: meta?.charBucket ?? "lt_3k",
  }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackTranscriptDetected(charBucket: InputCharBucket) {
  log(buildBody("transcript_detected", { inputMode: "transcript", charBucket }) as Parameters<typeof log>[0]).catch(() => {});
}

export function trackTranscriptHelpOpen() {
  log(buildBody("transcript_help_open") as Parameters<typeof log>[0]).catch(() => {});
}

/** 老师通过课堂表现选择器选中/取消某个选项（只上报分组键与是否选中，绝不携带任何文本）。 */
export function trackPerformanceEdit(meta: { group?: string; selected: boolean }) {
  log(buildBody("performance_edit", { group: meta.group ?? null, selected: meta.selected }) as Parameters<typeof log>[0]).catch(() => {});
}
