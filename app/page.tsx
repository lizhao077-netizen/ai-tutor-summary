"use client";

import { useState, useRef, useEffect } from "react";
import { Trash2 } from "lucide-react";
import Header from "./components/Header";
import InputArea from "./components/InputArea";
import VoiceAIButtons from "./components/VoiceAIButtons";
import GenerateButton from "./components/GenerateButton";
import UnderstandingView from "./components/UnderstandingView";
import DraftView from "./components/DraftView";
import QuickActions from "./components/QuickActions";
import SettingsPage from "./components/SettingsPage";
import TranscriptHelpSheet from "./components/TranscriptHelpSheet";
import FeedbackSheet from "./components/FeedbackSheet";
import CreditPanel from "./components/CreditPanel";
import Toast from "./components/Toast";
import { type WritingStyleId, getStyleLabel } from "@/lib/writing-styles";
import { getFeedbackSectionText, normalizeWechatFeedback, splitFeedbackDraft } from "@/lib/feedback-format";
import { getTodayDateString, normalizeFeedbackSubject, withFeedbackDate } from "@/lib/feedback-date";
import { sanitizeUnderstanding, type UnderstandingResult, type FocusId, type AudienceScope } from "@/lib/understanding";
import {
  TRANSCRIPT_INPUT_MAX_CHARS,
  detectInputMode,
  getInputCharBucket,
  shouldWarnIncompleteTranscript,
} from "@/lib/input-mode";
import {
  resolvePerformance,
  updatePerformanceSelection,
  type PerformanceSelections,
  type PerformanceGroupKey,
} from "@/lib/performance";
import { type UnderstandingFieldKey } from "./components/UnderstandingFields";
import { creditHeaders } from "@/lib/credit-client";
import { newOperationId } from "@/lib/identity";
import { Card, CardContent } from "./components/ui/Card";
import { Separator } from "./components/ui/Separator";
import {
  trackGenerate,
  trackGenerateComplete,
  trackGenerateError,
  trackCopy,
  trackQuickAction,
  trackVoiceStart,
  trackVoiceEnd,
  trackAICorrect,
  beginVoiceSession,
  endVoiceSession,
  getVoiceWasUsed,
  resetVoiceUsed,
  markVoiceSessionUsed,
  trackTemplateSelect,
  trackValidInputStart,
  trackUnderstandingSubmit,
  trackUnderstandingSuccess,
  trackUnderstandingFailed,
  trackUnderstandingRetry,
  trackGenerateWithoutUnderstanding,
  trackUnderstandingCorrected,
  trackPerformanceEdit,
  trackTranscriptDetected,
  trackTranscriptHelpOpen,
  getContentConsent,
  setContentConsent,
} from "@/lib/analytics";

type View = "home" | "understand" | "result" | "settings";

/** Typed error for discriminating failure modes in analytics. */
class GenerateError extends Error {
  status: string;
  constructor(message: string, status: string) {
    super(message);
    this.name = "GenerateError";
    this.status = status;
  }
}

interface CopyRequest {
  text: string;
  generatedReference: string;
  scope: "all" | "section";
  sectionTitle?: string;
}

/** 原始记录的紧凑摘要（1~2 行）。 */
function noteSummary(text: string): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length > 60 ? `${collapsed.slice(0, 60)}…` : collapsed;
}

const NEXT_CLASS_KEY = "ali_next_class";

/** 读取上一次的「下节课」内容，超过 14 天视为过期。 */
function readNextClassHint(): { text: string; subject: string } | null {
  try {
    const raw = localStorage.getItem(NEXT_CLASS_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { text?: string; subject?: string; savedAt?: number };
    if (!value?.text) return null;
    if (Date.now() - (value.savedAt ?? 0) > 14 * 24 * 60 * 60 * 1000) return null;
    return { text: value.text.slice(0, 60), subject: value.subject ?? "" };
  } catch { return null; }
}

function writeNextClassHint(text: string, subject: string) {
  try {
    const trimmed = text.trim();
    if (!trimmed) return;
    localStorage.setItem(NEXT_CLASS_KEY, JSON.stringify({ text: trimmed.slice(0, 60), subject, savedAt: Date.now() }));
  } catch { /* ignore */ }
}

export default function Home() {
  // 视图
  const [currentView, setCurrentView] = useState<View>("home");

  // 输入
  const [input, setInput] = useState("");
  const inputMode = detectInputMode(input);
  const inputCharBucket = getInputCharBucket(input.trim().length);
  const isTranscript = inputMode === "transcript";
  const [lessonDate, setLessonDate] = useState(getTodayDateString);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef(false);
  const iterationRef = useRef(0);

  // 语音
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const baseInputRef = useRef("");
  const finalTextRef = useRef("");
  const manualStopRef = useRef(false);

  // 修正
  const [correcting, setCorrecting] = useState(false);

  // 复制
  const [copied, setCopied] = useState(false);

  // Toast
  const [toast, setToast] = useState("");
  const [creditPromptOpen, setCreditPromptOpen] = useState(false);
  const [creditRefreshKey, setCreditRefreshKey] = useState(0);
  const operationIdRef = useRef(newOperationId());

  // 学科检测（点击「整理成家长反馈」时判断一次）
  const [detectedSubject, setDetectedSubject] = useState("");

  // 上次课说好的「下节课」内容，下次打开自动带出
  const [nextClassHint, setNextClassHint] = useState<{ text: string; subject: string } | null>(null);
  const [hintDismissed, setHintDismissed] = useState(false);

  // 设置
  const [studentNames, setStudentNames] = useState("");

  // 内容保存需由用户在设置中主动开启。
  const [contentConsent, setContentConsentUI] = useState(false);
  const [transcriptHelpOpen, setTranscriptHelpOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // 参考写法
  const [selectedStyle, setSelectedStyle] = useState<WritingStyleId | null>(null);
  const pageOpenTsRef = useRef(Date.now());
  const transcriptDetectedRef = useRef(false);
  const pastedTranscriptRef = useRef(false);
  const confirmedShortTranscriptRef = useRef("");

  // 三态流程：理解结果 / 反馈重点 / 补充说明
  const [understanding, setUnderstanding] = useState<UnderstandingResult | null>(null);
  const [focus, setFocus] = useState<FocusId | null>(null);
  const [supplement, setSupplement] = useState("");
  const [performanceSelections, setPerformanceSelections] = useState<PerformanceSelections>({});
  const [performanceCustom, setPerformanceCustom] = useState("");
  const [understandingLoading, setUnderstandingLoading] = useState(false);
  const [understandingFailed, setUnderstandingFailed] = useState(false);
  const originalUnderstandingRef = useRef<UnderstandingResult | null>(null);
  const understoodSigRef = useRef("");
  const feedbackSubject =
    normalizeFeedbackSubject(understanding?.subject) || normalizeFeedbackSubject(detectedSubject);

  // 三态流程：成品草稿
  const [generatedText, setGeneratedText] = useState("");
  const [draftText, setDraftText] = useState("");
  const [factsDirty, setFactsDirty] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);

  // 初始化
  useEffect(() => {
    setStudentNames(localStorage.getItem("studentNames") || "");
    setContentConsentUI(getContentConsent());
    setNextClassHint(readNextClassHint());
  }, []);

  // 学科判断：只在点击「整理成家长反馈」时判断一次；输入过程中不发请求。
  // 返回判断到的学科，便于调用方立刻用在标题里（state 更新是异步的）。
  const detectSubjectOnce = async (text: string): Promise<string> => {
    const trimmed = text.trim();
    if (trimmed.length < 3) { setDetectedSubject(""); return ""; }
    try {
      const res = await fetch("/api/detect-subject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      if (!res.ok) return "";
      const data = await res.json();
      const subject = normalizeFeedbackSubject(data.subject) || "";
      setDetectedSubject(subject);
      return subject;
    } catch { return ""; }
  };

  // 输入变化后清空旧学科，避免拿到上一次内容的判断结果。
  useEffect(() => { setDetectedSubject(""); }, [input]);

  useEffect(() => {
    if (isTranscript && !transcriptDetectedRef.current) {
      transcriptDetectedRef.current = true;
      trackTranscriptDetected(inputCharBucket);
    } else if (!input.trim()) {
      transcriptDetectedRef.current = false;
    }
  }, [input, inputCharBucket, isTranscript]);

  // localStorage 持久化
  const saveStudentNames = (v: string) => { setStudentNames(v); localStorage.setItem("studentNames", v); };
  const saveContentConsent = (v: boolean) => { setContentConsent(v); setContentConsentUI(v); };
  const openTranscriptHelp = () => {
    trackTranscriptHelpOpen();
    setTranscriptHelpOpen(true);
  };
  const pasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard?.readText) throw new Error("clipboard unavailable");
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText.trim()) {
        setToast("剪贴板里没有可粘贴的文字");
        return;
      }

      const separator = input && !input.endsWith("\n") ? "\n" : "";
      const combined = `${input}${separator}${clipboardText}`;
      pastedTranscriptRef.current = true;
      confirmedShortTranscriptRef.current = "";
      setInput(combined.slice(0, TRANSCRIPT_INPUT_MAX_CHARS));
      setToast(
        combined.length > TRANSCRIPT_INPUT_MAX_CHARS
          ? "内容超过 5 万字，已保留前 5 万字"
          : "已粘贴到课堂记录",
      );
    } catch {
      setToast("无法读取剪贴板，请长按输入框粘贴");
    }
  };
  const clearInput = () => {
    operationIdRef.current = newOperationId();
    setInput("");
    setUnderstanding(null);
    setError("");
    understoodSigRef.current = "";
    originalUnderstandingRef.current = null;
    pastedTranscriptRef.current = false;
    confirmedShortTranscriptRef.current = "";
    setToast("已清空课堂记录");
  };
  const handleInputChange = (value: string) => {
    setInput(value);
    if (!value.trim()) {
      pastedTranscriptRef.current = false;
      confirmedShortTranscriptRef.current = "";
    }
  };

  // 语音
  const startRecognitionSession = (): boolean => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor || manualStopRef.current) return false;

    const recognition = new Ctor();
    recognition.lang = "zh-CN";
    recognition.interimResults = true;
    recognition.continuous = true;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        if (r.isFinal) {
          finalTextRef.current += r[0].transcript;
        } else {
          interim += r[0].transcript;
        }
      }
      setInput((baseInputRef.current + finalTextRef.current + interim).slice(0, TRANSCRIPT_INPUT_MAX_CHARS));
    };

    recognition.onend = () => {
      if (manualStopRef.current) {
        setIsRecording(false);
        trackVoiceEnd();
        endVoiceSession();
        recognitionRef.current = null;
      } else {
        baseInputRef.current = baseInputRef.current + finalTextRef.current;
        finalTextRef.current = "";
        if (!startRecognitionSession()) {
          setIsRecording(false);
          trackVoiceEnd();
          recognitionRef.current = null;
          setToast("语音会话中断，请点击语音按钮重新开始");
        }
      }
    };

    recognition.onerror = (event: Event) => {
      const e = event as Event & { error?: string };
      if (e.error === "no-speech" || e.error === "aborted") return;
      setIsRecording(false);
      trackVoiceEnd();
      recognitionRef.current = null;
      setToast("语音识别出错，请重试");
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      return true;
    } catch {
      recognitionRef.current = null;
      return false;
    }
  };

  const startRecording = () => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      setToast("当前浏览器不支持语音输入");
      return;
    }

    manualStopRef.current = false;
    baseInputRef.current = input;
    finalTextRef.current = "";

    beginVoiceSession(); // generate voice_session_id for this recording cycle
    if (startRecognitionSession()) {
      setIsRecording(true);
      trackVoiceStart();
      markVoiceSessionUsed(); // only mark after successful recognition start
    } else {
      setToast("语音引擎加载中...");
      setTimeout(() => {
        if (manualStopRef.current) {
          resetVoiceUsed(); // user manually stopped while waiting for retry
          return;
        }
        if (startRecognitionSession()) {
          setIsRecording(true);
          trackVoiceStart();
          markVoiceSessionUsed(); // only mark after successful recognition start (retry)
        } else {
          resetVoiceUsed(); // retry failed — discard the unused voice session
          setToast("语音启动失败，请稍后重试");
        }
      }, 1500);
    }
  };

  const stopRecording = () => {
    manualStopRef.current = true;
    setIsRecording(false);
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    recognitionRef.current = null;
  };

  // 语音修正
  const handleCorrect = async () => {
    if (!input.trim()) return;
    trackAICorrect(input.trim().length);
    setCorrecting(true);
    setError("");
    try {
      const res = await fetch("/api/correct", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: input.trim(), names: studentNames, subject: detectedSubject }),
      });
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || "修正失败");
      }
      const data = await res.json();
      setInput(data.text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "修正失败，请重试");
    }
    setCorrecting(false);
  };

  // 流式请求
  const streamFetch = async (body: Record<string, unknown>, onChunk: (text: string) => void) => {
    // AbortController timeout for reliable timeout detection (2 min)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120_000);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...creditHeaders() },
        body: JSON.stringify({ ...body, operationId: operationIdRef.current }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const msg = await res.text();
        if (res.status === 422) {
          operationIdRef.current = newOperationId();
          throw new GenerateError("课堂事实已修改，再次点击生成将按新反馈计次", "error");
        }
        throw new GenerateError(msg || "请求失败", res.status === 402 ? "credits_exhausted" : res.status === 429 ? "quota_rejected" : "error");
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error("浏览器不支持流式读取");
      const decoder = new TextDecoder();
      let buffer = "";
      let text = "";
      let sawDone = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done || abortRef.current) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          if (data === "[DONE]") { sawDone = true; continue; }
          let parsed: { type?: string; content?: string; message?: string };
          try { parsed = JSON.parse(data); } catch { continue; }
          if (parsed.type === "error") {
            throw new GenerateError(parsed.message || "生成中断，请重试", "error");
          } else if (typeof parsed.content === "string") {
            text += parsed.content;
            onChunk(text);
          }
        }
      }
      if (!sawDone || !text.trim()) throw new GenerateError("生成中断，请重试", "error");
      return text;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        throw new GenerateError("请求超时", "timeout");
      }
      throw e;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  // ==================== 三态：理解 ====================

  const runUnderstanding = async (opts: { isRetry: boolean }) => {
    const inputTrim = input.trim();
    if (!inputTrim) return;
    const understandingStart = Date.now();

    // 点击「整理成家长反馈」时判断一次学科；理解结果自带学科时以理解结果为准。
    // （具体在拿到理解结果后再决定是否需要补一次判断，见下方）

    if (!opts.isRetry) {
      trackValidInputStart({
        inputLength: inputTrim.length,
        inputMode,
        charBucket: inputCharBucket,
        usedVoice: getVoiceWasUsed(),
        subject: detectedSubject || undefined,
        templateId: selectedStyle,
      });
    }
    trackUnderstandingSubmit({
      inputLength: inputTrim.length,
      inputMode,
      charBucket: inputCharBucket,
      templateId: selectedStyle,
    });
    resetVoiceUsed();

    setUnderstandingLoading(true);
    setUnderstandingFailed(false);
    setError("");

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 105_000);
    try {
      const res = await fetch("/api/understand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: inputTrim }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const msg = await res.text();
        throw new GenerateError(msg || "理解失败", res.status === 429 ? "quota_rejected" : "error");
      }
      const data = await res.json();
      const sanitized = sanitizeUnderstanding(data, true);
      if (!sanitized) throw new GenerateError("理解结果格式异常", "error");
      const result: UnderstandingResult = { ...sanitized, audience: understanding?.audience ?? "individual" };

      originalUnderstandingRef.current = result;
      setUnderstanding(result);
      setFocus(null);
      setSupplement("");
      setPerformanceSelections({});
      setPerformanceCustom("");
      understoodSigRef.current = inputTrim;
      // 简化流程：理解完成直接生成，不再强制停在「我理解到」确认页。
      // 需要核对时，结果页顶部有折叠摘要可展开修改。
      // 标题学科：优先用理解结果；理解没给出时补一次判断（关键词命中零成本）。
      let titleSubject = normalizeFeedbackSubject(result.subject) || "";
      if (!titleSubject) titleSubject = await detectSubjectOnce(inputTrim);
      setCurrentView("result");
      runGeneration(
        {
          style: selectedStyle ?? undefined,
          understanding: result,
          supplement: undefined,
        },
        { flow: "understood" },
        titleSubject,
      );

      const fieldCount = [
        result.classContent.length > 0,
        !!result.performanceNote,
        !!result.homework,
        !!result.nextClass,
      ].filter(Boolean).length;
      trackUnderstandingSuccess({
        templateId: selectedStyle,
        hasHomework: !!result.homework,
        hasNextClass: !!result.nextClass,
        focus: null,
        fieldCount,
        inputMode,
        charBucket: inputCharBucket,
        durationMs: Date.now() - understandingStart,
      });
    } catch (e) {
      setUnderstandingFailed(true);
      let status: string | undefined;
      if (e instanceof GenerateError) status = e.status;
      if (e instanceof DOMException && e.name === "AbortError") status = "timeout";
      trackUnderstandingFailed({
        templateId: selectedStyle,
        status,
        inputMode,
        charBucket: inputCharBucket,
        durationMs: Date.now() - understandingStart,
      });
      setCurrentView("understand");
    } finally {
      clearTimeout(timeoutId);
    }
    setUnderstandingLoading(false);
  };

  const handleUnderstand = async () => {
    const inputTrim = input.trim();
    if (!inputTrim) return;
    if (
      confirmedShortTranscriptRef.current !== inputTrim &&
      shouldWarnIncompleteTranscript(inputTrim, pastedTranscriptRef.current)
    ) {
      const shouldContinue = window.confirm(
        `当前粘贴内容只有 ${inputTrim.length} 字，可能录音转写还没有完成。\n\n确定继续整理吗？`,
      );
      if (!shouldContinue) return;
      confirmedShortTranscriptRef.current = inputTrim;
    }
    // 相同输入已理解过（例如从结果页返回仅更换写法）→ 直接回到结果，不重复调用模型。
    if (understanding && understoodSigRef.current === inputTrim) {
      setCurrentView("result");
      return;
    }
    await runUnderstanding({ isRetry: false });
  };

  const handleUnderstandRetry = async () => {
    trackUnderstandingRetry({ templateId: selectedStyle });
    await runUnderstanding({ isRetry: true });
  };

  // ==================== 三态：生成 ====================

  const runGeneration = async (body: Record<string, unknown>, opts: { flow: "understood" | "direct" }, titleSubjectOverride?: string) => {
    const inputTrim = input.trim();
    if (!inputTrim) return;
    const effectiveSubject = titleSubjectOverride ?? feedbackSubject;

    setLoading(true);
    setError("");
    setCopied(false);
    setFactsDirty(false);
    setSummaryOpen(false);
    abortRef.current = false;

    const genId = await trackGenerate(
      inputTrim,
      inputTrim.length,
      getVoiceWasUsed(),
      detectedSubject || undefined,
      selectedStyle,
      { focus, flow: opts.flow, inputMode, charBucket: inputCharBucket },
    );
    resetVoiceUsed();
    if (!genId) console.warn("trackGenerate did not return an ID — analytics may be incomplete");

    try {
      setGeneratedText("");
      setDraftText(withFeedbackDate("", lessonDate, effectiveSubject));
      setCurrentView("result");
      let finalText = "";
      await streamFetch(body, (text) => {
        finalText = text;
        setDraftText(withFeedbackDate(text, lessonDate, effectiveSubject));
      });
      const formattedText = withFeedbackDate(normalizeWechatFeedback(finalText), lessonDate, effectiveSubject);
      setGeneratedText(formattedText);
      setDraftText(formattedText);
      if (abortRef.current) {
        await trackGenerateError("用户取消", "cancelled");
      } else {
        trackGenerateComplete(formattedText, iterationRef.current, selectedStyle);
        // 记住这次说的「下节课」，下次打开自动带出
        const factsForHint = (body as { understanding?: UnderstandingResult }).understanding;
        if (factsForHint?.nextClass) {
          writeNextClassHint(factsForHint.nextClass, effectiveSubject);
          setNextClassHint(readNextClassHint());
        }
        setCreditRefreshKey((key) => key + 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "网络错误，请检查网络后重试");
      if (e instanceof GenerateError && e.status === "credits_exhausted") setCreditPromptOpen(true);
      setCurrentView("understand");
      let errorStatus: string | undefined;
      if (e instanceof GenerateError) { errorStatus = e.status; }
      await trackGenerateError(e instanceof Error ? e.message : "网络错误", errorStatus);
    }
    setLoading(false);
  };

  const fireUnderstandingCorrectedIfChanged = () => {
    const orig = originalUnderstandingRef.current;
    if (!orig || !understanding) return;
    const changed: string[] = [];
    if (JSON.stringify(orig.classContent) !== JSON.stringify(understanding.classContent)) changed.push("classContent");
    if (orig.performanceNote !== understanding.performanceNote) changed.push("performanceNote");
    if (orig.homework !== understanding.homework) changed.push("homework");
    if (orig.nextClass !== understanding.nextClass) changed.push("nextClass");
    if (orig.audience !== understanding.audience) changed.push("audience");
    if (changed.length > 0) {
      trackUnderstandingCorrected(changed, {
        templateId: selectedStyle,
        inputMode,
        charBucket: inputCharBucket,
      });
    }
  };

  // 将模型确认、课堂表现选项和老师补充合并为同一个「课堂表现」事实。
  const resolveUnderstandingForGenerate = (): UnderstandingResult | null => {
    if (!understanding) return null;
    const resolved = resolvePerformance({
      modelNote: understanding.performanceNote,
      modelTags: understanding.performanceTags,
      selections: performanceSelections,
      custom: performanceCustom,
    });
    return { ...understanding, performanceNote: resolved.note, performanceTags: resolved.tags };
  };

  const handleAudienceChange = (audience: AudienceScope) => {
    setUnderstanding((current) => current ? { ...current, audience } : current);
    if (currentView === "result") setFactsDirty(true);
  };

  const handleGenerateFromUnderstanding = () => {
    if (!understanding) return;
    fireUnderstandingCorrectedIfChanged();
    const body: Record<string, unknown> = {
      style: selectedStyle ?? undefined,
      understanding: resolveUnderstandingForGenerate(),
      focus: focus ?? undefined,
      supplement: supplement.trim() || undefined,
    };
    runGeneration(body, { flow: "understood" });
  };

  const handleDirectGenerate = () => {
    if (isTranscript) {
      setError("课堂转写需要先整理并确认课堂事实");
      return;
    }
    trackGenerateWithoutUnderstanding({ templateId: selectedStyle });
    const body: Record<string, unknown> = {
      input: input.trim(),
      style: selectedStyle ?? undefined,
    };
    runGeneration(body, { flow: "direct" });
  };

  // ==================== 三态：快捷修改 / 重新写一版 ====================

  const handleQuickAction = async (action: string) => {
    const current = draftText.trim();
    if (!current) return;

    await trackGenerate(
      input.trim(),
      input.trim().length,
      false,
      detectedSubject || undefined,
      selectedStyle,
      { focus, inputMode, charBucket: inputCharBucket },
    );
    trackQuickAction(action, action, selectedStyle);

    setLoading(true);
    setError("");
    abortRef.current = false;
    iterationRef.current += 1;

    const body: Record<string, unknown> = {
      ...(understanding ? {} : { input: input.trim() }),
      previousOutput: current,
      revision: action,
      style: selectedStyle ?? undefined,
      understanding: resolveUnderstandingForGenerate(),
      focus: focus ?? undefined,
    };

    try {
      let finalText = "";
      await streamFetch(body, (text) => {
        finalText = text;
        setDraftText(withFeedbackDate(text, lessonDate, feedbackSubject));
      });
      const formattedText = withFeedbackDate(normalizeWechatFeedback(finalText), lessonDate, feedbackSubject);
      setGeneratedText(formattedText);
      setDraftText(formattedText);
      if (abortRef.current) {
        await trackGenerateError("用户取消", "cancelled");
      } else {
        trackGenerateComplete(formattedText, iterationRef.current, selectedStyle);
        setCreditRefreshKey((key) => key + 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "网络错误，请检查网络后重试");
      if (e instanceof GenerateError && e.status === "credits_exhausted") setCreditPromptOpen(true);
      let errorStatus: string | undefined;
      if (e instanceof GenerateError) { errorStatus = e.status; }
      await trackGenerateError(e instanceof Error ? e.message : "网络错误", errorStatus);
    }
    setLoading(false);
  };

  const handleRegenerate = () => {
    handleGenerateFromUnderstanding();
  };

  // ==================== 三态：复制 ====================

  const doCopy = async (request: CopyRequest) => {
    try {
      await navigator.clipboard.writeText(request.text);
      const edited = request.generatedReference ? request.text !== request.generatedReference : false;
      const lengthDelta = request.generatedReference ? request.text.length - request.generatedReference.length : 0;
      trackCopy(selectedStyle, {
        generatedText: request.generatedReference,
        copiedText: request.text,
        edited,
        lengthDelta,
        copyScope: request.scope,
        sectionTitle: request.sectionTitle,
      });
      if (request.scope === "all") {
        setCopied(true);
        setToast("已复制全部内容，可以发给家长了");
        setTimeout(() => setCopied(false), 2500);
      } else {
        setToast(`已复制【${request.sectionTitle || "当前模块"}】`);
      }
    } catch { /* ignore */ }
  };

  const requestCopy = async (request: CopyRequest) => {
    await doCopy(request);
  };

  const handleCopy = async () => {
    const text = draftText;
    if (!text) return;
    await requestCopy({ text, generatedReference: generatedText, scope: "all" });
  };

  const handleCopySection = async (text: string, heading: string) => {
    const generatedSection = splitFeedbackDraft(generatedText).sections.find((section) => section.heading === heading);
    await requestCopy({
      text,
      generatedReference: generatedSection ? getFeedbackSectionText(generatedSection) : "",
      scope: "section",
      sectionTitle: heading,
    });
  };

  // ==================== 三态：理解字段编辑 ====================

  const markFactsDirtyIfInResult = () => {
    if (currentView === "result") setFactsDirty(true);
  };

  const handleUnderstandingFieldChange = (field: UnderstandingFieldKey, value: string) => {
    if (!understanding) return;
    setUnderstanding((prev) => {
      if (!prev) return prev;
      if (field === "classContent") {
        const arr = value.split("\n").map((s) => s.trim()).filter(Boolean);
        return { ...prev, classContent: arr };
      }
      const patch =
        field === "performanceNote"
          ? { performanceNote: value.trim() || null }
          : field === "homework"
            ? { homework: value.trim() || null }
            : { nextClass: value.trim() || null };
      return { ...prev, ...patch };
    });
    markFactsDirtyIfInResult();
  };

  const handleFocusChange = (v: FocusId | null) => {
    setFocus(v);
    markFactsDirtyIfInResult();
  };

  const handleSupplementChange = (v: string) => {
    setSupplement(v);
    markFactsDirtyIfInResult();
  };

  const handlePerformanceSelect = (group: PerformanceGroupKey, label: string | null) => {
    setPerformanceSelections((prev) => updatePerformanceSelection(prev, group, label));
    trackPerformanceEdit({ group, selected: !!label });
    markFactsDirtyIfInResult();
  };

  const handlePerformanceCustom = (v: string) => {
    setPerformanceCustom(v);
    markFactsDirtyIfInResult();
  };

  const handleLessonDateChange = (value: string) => {
    setLessonDate(value);
    markFactsDirtyIfInResult();
  };

  // ==================== 导航 ====================

  const handleNew = () => {
    operationIdRef.current = newOperationId();
    setDraftText("");
    setGeneratedText("");
    setUnderstanding(null);
    setFocus(null);
    setSupplement("");
    setPerformanceSelections({});
    setPerformanceCustom("");
    setFactsDirty(false);
    setSummaryOpen(false);
    setUnderstandingFailed(false);
    setError("");
    setCopied(false);
    understoodSigRef.current = "";
    originalUnderstandingRef.current = null;
    iterationRef.current = 0;
    setLessonDate(getTodayDateString());
    setCurrentView("home");
  };

  // 从理解页返回首页：保留输入与已理解事实（便于修改输入或更换写法）。
  const goHomePreserving = () => {
    setError("");
    setCurrentView("home");
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  // 把上次说好的「下节课」带进输入框
  const useNextClassHint = () => {
    if (!nextClassHint) return;
    const seed = `上次课说好这节课${nextClassHint.text.replace(/^(下次课?|下节课?|下回)\s*/, "")}`;
    setInput((prev) => (prev.trim() ? prev : `${seed}。`));
    setHintDismissed(true);
  };

  // 复制后「再写一份」：清空本次、保留学科与日期习惯，回到首页并带出下节课内容
  const handleWriteAnother = () => {
    setInput("");
    handleNew();
    setHintDismissed(false);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  // ==================== 参考写法（结果页 chips 使用） ====================

  // 结果页：换一种说法（写法选择后置，选完立即按新写法重写）
  const STYLE_CHIPS: { id: WritingStyleId; text: string }[] = [
    { id: "natural", text: "自然亲切" },
    { id: "concise", text: "更简短" },
    { id: "detailed", text: "更详细" },
    { id: "structured", text: "分条列清" },
  ];

  const handleResultStyle = (id: WritingStyleId) => {
    if (selectedStyle === id || loading) return;
    setSelectedStyle(id);
    trackTemplateSelect(id, Date.now() - pageOpenTsRef.current);
    const facts = resolveUnderstandingForGenerate();
    if (!facts) return;
    runGeneration(
      { style: id, understanding: facts, focus: focus ?? undefined, supplement: supplement.trim() || undefined },
      { flow: "understood" },
    );
  };

  const scrollToStyles = () => {
    document.getElementById("result-styles")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  // ==================== 设置页 ====================
  if (currentView === "settings") {
    return (
      <div className="min-h-screen bg-white">
        <div className="max-w-2xl mx-auto">
          <SettingsPage
            studentNames={studentNames}
            onStudentNamesChange={saveStudentNames}
            contentConsent={contentConsent}
            onContentConsentChange={saveContentConsent}
            onBack={() => setCurrentView("home")}
          />
        </div>
        <Toast message={toast} visible={!!toast} onClose={() => setToast("")} />
      </div>
    );
  }

  const styleLabel = getStyleLabel(selectedStyle) ?? "";

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-2xl mx-auto">
        {/* 顶部 */}
        <Header
          onSettingsClick={() => setCurrentView("settings")}
          showBack={currentView === "understand" || currentView === "result"}
          onBack={currentView === "result" ? handleNew : goHomePreserving}
        />
        <CreditPanel forceOpen={creditPromptOpen} onClose={() => setCreditPromptOpen(false)} refreshKey={creditRefreshKey} />

        {currentView === "home" ? (
          <>
            {/* 输入卡片 */}
            <Card className="mx-5 mt-6 rounded-lg border-border bg-white shadow-none">
              <CardContent className="p-5 pb-0">
                <InputArea
                  value={input}
                  onChange={handleInputChange}
                  maxLength={TRANSCRIPT_INPUT_MAX_CHARS}
                  onLimitExceeded={() => setToast("课堂记录最多支持 5 万字，已保留前 5 万字")}
                />
              </CardContent>
              <Separator className="mx-5 w-auto" />
              <div className="flex min-h-16 items-center justify-between gap-3 px-4 py-2">
                <VoiceAIButtons
                  isRecording={isRecording}
                  correcting={correcting}
                  hasInput={!!input.trim() && !isTranscript}
                  onVoiceStart={startRecording}
                  onVoiceStop={stopRecording}
                  onCorrect={handleCorrect}
                />
                <span className="flex shrink-0 items-center">
                  <button type="button" onClick={clearInput} disabled={!input} className="flex items-center gap-1 text-sm font-medium text-red-500 disabled:opacity-35">
                    <Trash2 className="h-4 w-4" />
                    清空
                  </button>
                </span>
              </div>
            </Card>

            {/* 上次课说好的下节课：自动带出，一键填入 */}
            {nextClassHint && !hintDismissed && !input.trim() && (
              <div className="mx-5 mt-3 flex items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/[0.05] px-3 py-2">
                <span className="min-w-0 truncate text-xs text-muted-foreground">
                  上次说好这节课<span className="font-medium text-foreground">{nextClassHint.text.replace(/^(下次课?|下节课?|下回)\s*/, "")}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={useNextClassHint} className="text-xs font-semibold text-primary">
                    带进输入
                  </button>
                  <button type="button" onClick={() => setHintDismissed(true)} aria-label="忽略" className="text-xs text-muted-foreground/60">
                    ✕
                  </button>
                </span>
              </div>
            )}

            {/* 录音总结：一句话轻提示，不再占一张卡 */}
            <div className="mx-5 mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>有课堂录音总结？</span>
              <span className="flex items-center gap-3">
                <button type="button" onClick={pasteFromClipboard} className="font-medium text-primary">
                  粘贴
                </button>
                <button type="button" onClick={openTranscriptHelp} className="text-primary/80">
                  怎么获取
                </button>
              </span>
            </div>

            {/* 错误提示 */}
            {error && (
              <div className="px-4 mt-4">
                <div className="p-3 bg-red-50 text-red-500 rounded-xl text-sm">{error}</div>
              </div>
            )}

            {/* 底部主按钮：一次点击 = 理解 + 生成 */}
            <GenerateButton
              loading={understandingLoading}
              disabled={understandingLoading || loading || !input.trim()}
              onClick={handleUnderstand}
              label="整理成家长反馈"
              loadingLabel={isTranscript ? "正在整理这节课..." : "正在整理..."}
            />

            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => setFeedbackOpen(true)}
                className="text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                用着有不顺的地方？跟我说
              </button>
            </div>

          </>
        ) : currentView === "understand" ? (
          <>
            {error && (
              <div className="px-4 mt-3">
                <div className="p-3 bg-red-50 text-red-500 rounded-xl text-sm">{error}</div>
              </div>
            )}

            {understandingLoading ? (
              <div className="px-4 py-16 text-center">
                <p className="text-sm text-foreground">{isTranscript ? "正在整理这节课…" : "正在理解课堂记录…"}</p>
                {isTranscript && (
                  <p className="mt-2 text-xs text-muted-foreground">会从课堂转写中找出适合写给家长的信息。</p>
                )}
              </div>
            ) : understandingFailed ? (
              <div className="px-4 pb-28">
                <h2 className="text-sm font-semibold">我理解到</h2>
                <div className="mt-2 rounded-lg bg-muted/50 px-3 py-2">
                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{noteSummary(input)}</p>
                </div>
                <div className="mt-6 text-center">
                  <p className="text-sm font-medium">这次没整理好</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {isTranscript
                      ? "刚才的课堂转写还在，可以返回修改或再整理一次。"
                      : "刚才的课堂记录还在，可以再试一次，也可以直接写给家长。"}
                  </p>
                </div>
                <div className="mt-6 flex gap-2">
                  <button
                    type="button"
                    onClick={handleUnderstandRetry}
                    className="h-11 flex-1 rounded-xl border border-input bg-white text-sm font-medium hover:bg-accent"
                  >
                    重新整理
                  </button>
                  {isTranscript ? (
                    <button
                      type="button"
                      onClick={goHomePreserving}
                      className="h-11 flex-1 rounded-xl bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
                    >
                      返回修改
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleDirectGenerate}
                      className="h-11 flex-1 rounded-xl bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
                    >
                      直接写给家长
                    </button>
                  )}
                </div>
              </div>
            ) : understanding ? (
              <UnderstandingView
                inputSummary={noteSummary(input)}
                lessonDate={lessonDate}
                subject={feedbackSubject}
                understanding={understanding}
                focus={focus}
                supplement={supplement}
                styleLabel={styleLabel}
                performanceSelections={performanceSelections}
                performanceCustom={performanceCustom}
                isTranscript={understanding.sourceMode === "transcript"}
                onFieldChange={handleUnderstandingFieldChange}
                onFocusChange={handleFocusChange}
                onSupplementChange={handleSupplementChange}
                onPerformanceSelect={handlePerformanceSelect}
                onPerformanceCustom={handlePerformanceCustom}
                onAudienceChange={handleAudienceChange}
                onLessonDateChange={handleLessonDateChange}
                onEditOriginal={goHomePreserving}
                onStyleChange={goHomePreserving}
                onSubmit={handleGenerateFromUnderstanding}
              />
            ) : null}
          </>
        ) : (
          <>
            {/* 结果页：可编辑草稿 */}
            {error && (
              <div className="px-4 mb-3">
                <div className="p-3 bg-red-50 text-red-500 rounded-xl text-sm">{error}</div>
              </div>
            )}

            <DraftView
              draftText={draftText}
              loading={loading}
              copied={copied}
              factsDirty={factsDirty}
              summaryOpen={summaryOpen}
              inputSummary={noteSummary(input)}
              lessonDate={lessonDate}
              subject={feedbackSubject}
              understanding={understanding ?? { subject: null, classContent: [], performanceTags: [], performanceNote: null, homework: null, nextClass: null, focus: null }}
              focus={focus}
              styleLabel={styleLabel}
              onDraftChange={setDraftText}
              onLessonDateChange={handleLessonDateChange}
              onToggleSummary={() => setSummaryOpen((o) => !o)}
              onFieldChange={handleUnderstandingFieldChange}
              onFocusChange={handleFocusChange}
              onStyleChange={scrollToStyles}
              onRegenerate={handleRegenerate}
              onCopy={handleCopy}
              onCopySection={handleCopySection}
            />

            {/* 换一种说法：写法选择放在结果之后，选完立即重写 */}
            {draftText && !loading && !factsDirty && (
              <div id="result-styles" className="px-4 pb-1 pt-4">
                <p className="mb-2 text-xs text-muted-foreground">换一种说法</p>
                <div className="flex flex-wrap gap-2">
                  {STYLE_CHIPS.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => handleResultStyle(chip.id)}
                      className={
                        selectedStyle === chip.id
                          ? "rounded-full border border-primary/40 bg-primary/[0.08] px-3 py-1.5 text-[13px] font-medium text-primary"
                          : "rounded-full border border-border px-3 py-1.5 text-[13px] text-muted-foreground hover:border-primary/30 hover:text-foreground"
                      }
                    >
                      {chip.text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 复制后：直接开下一份 */}
            {copied && !loading && (
              <div className="px-4 pt-4">
                <button
                  type="button"
                  onClick={handleWriteAnother}
                  className="w-full rounded-xl border border-primary/30 bg-primary/[0.06] py-3 text-sm font-medium text-primary"
                >
                  再写一份（下一个学生 / 下一节课）
                </button>
              </div>
            )}

            <div className="px-4 pb-2 pt-5 text-center">
              <button
                type="button"
                onClick={() => setFeedbackOpen(true)}
                className="text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                这次写得不准？跟我说
              </button>
            </div>

            {/* 快捷修改：作用于当前编辑后的草稿 */}
            {draftText && !loading && !factsDirty && (
              <QuickActions onAction={handleQuickAction} loading={loading} />
            )}
          </>
        )}
      </div>

      <TranscriptHelpSheet open={transcriptHelpOpen} onClose={() => setTranscriptHelpOpen(false)} />

      <FeedbackSheet
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        page={currentView === "result" ? "result" : "home"}
      />

      {/* Toast */}
      <Toast message={toast} visible={!!toast} onClose={() => setToast("")} />
    </div>
  );
}
