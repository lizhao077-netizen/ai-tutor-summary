import { streamGenerate, correctText, detectSubject, understand, fetchCreditStatus, redeemCreditCode, type GenerateParams, ApiError } from "../../services/api";
import { newOperationId } from "../../utils/identity";
import { type CreditStatus } from "../../utils/credits";
import {
  trackGenerate,
  trackGenerateComplete,
  trackGenerateError,
  trackCopy,
  trackQuickAction,
  trackAICorrect,
  trackVoiceStart,
  trackVoiceEnd,
  beginVoiceSession,
  endVoiceSession,
  getVoiceWasUsed,
  resetVoiceUsed,
  markVoiceSessionUsed,
  trackTemplateSectionView,
  trackTemplateSwipe,
  trackTemplateSelect,
  trackTemplateChange,
  trackTemplateCancel,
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
} from "../../services/analytics";
import { get } from "../../utils/storage";
import { getStyleLabel } from "../../utils/writing-styles";
import { focusIdFromIndex, type UnderstandingResult, type FocusId } from "../../utils/understanding";
import { resolvePerformance, updatePerformanceSelection, type PerformanceSelections, type PerformanceGroupKey } from "../../utils/performance";
import { getFeedbackSectionText, normalizeWechatFeedback, splitFeedbackDraft } from "../../utils/feedback-format";
import { formatFeedbackDate, getTodayDateString, normalizeFeedbackSubject, withFeedbackDate } from "../../utils/feedback-date";
import {
  TRANSCRIPT_INPUT_MAX_CHARS,
  detectInputMode,
  getInputCharBucket,
  shouldWarnIncompleteTranscript,
  type InputMode,
  type InputCharBucket,
} from "../../utils/input-mode";

type View = "home" | "understand" | "result";

function noteSummary(text: string): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length > 60 ? `${collapsed.slice(0, 60)}…` : collapsed;
}

Page({
  data: {
    view: "home" as View,
    input: "",
    lessonDate: getTodayDateString(),
    lessonDateLabel: formatFeedbackDate(getTodayDateString()),
    lessonDateIsToday: true,
    inputHasContent: false,
    inputMode: "quick" as InputMode,
    inputCharBucket: "lt_3k" as InputCharBucket,
    isTranscript: false,
    loading: false,
    error: "",
    correcting: false,
    copied: false,
    toast: "",
    toastVisible: false,
    creditEnabled: false,
    creditLabel: "",
    creditExhausted: false,
    contactWechat: "thuzl011659",
    creditDialogOpen: false,
    creditInput: "",
    creditError: "",
    creditBusy: false,
    detectedSubject: "",
    feedbackSubject: "",
    studentNames: "",
    isRecording: false,
    transcriptHelpOpen: false,
    selectedStyle: "",
    styleLabel: "",
    inputSummary: "",
    // 三态：理解
    understanding: null as UnderstandingResult | null,
    focusIndex: 0,
    supplement: "",
    performanceSelections: {} as PerformanceSelections,
    performanceCustom: "",
    understandingLoading: false,
    understandingFailed: false,
    // 三态：成品草稿
    draftText: "",
    generatedText: "",
    factsDirty: false,
    summaryOpen: false,
    _detectTimer: 0,
  },

  // ═══════════ 生命周期 ═══════════

  onLoad() {
    const today = getTodayDateString();
    (this as any)._pageOpenTs = Date.now();
    (this as any)._iteration = 0;
    (this as any)._understoodSig = "";
    (this as any)._originalUnderstanding = null;
    (this as any)._operationId = newOperationId();
    (this as any)._transcriptDetected = false;
    this.setData({
      studentNames: get("studentNames"),
      lessonDate: today,
      lessonDateLabel: formatFeedbackDate(today),
      lessonDateIsToday: true,
    });
    this.startSubjectDetection();
    wx.showShareMenu({
      withShareTicket: false,
      menus: ["shareAppMessage", "shareTimeline"],
    });
    // 参考写法区域位于首页顶部，页面加载即进入视口 → 每页/每会话一次
    trackTemplateSectionView();
    this.refreshCreditStatus();
  },

  async refreshCreditStatus() {
    try {
      const status = await fetchCreditStatus();
      if (!status.enabled) return;
      this.setData({
        creditEnabled: true,
        creditLabel: this.creditStatusLabel(status),
        creditExhausted: !status.card?.active && (status.freeCredits || 0) === 0,
      });
    } catch { /* Billing is optional until the server enables it. */ }
  },

  creditStatusLabel(status: CreditStatus): string {
    const card = status.card;
    const free = status.freeCredits || 0;
    if (card?.active && card.kind === "days" && card.expiresAt) {
      return `有效至 ${card.expiresAt.slice(0, 10)}`;
    }
    // 免费额度优先扣，两种余额并存时都要显示，避免看起来像在扣卡。
    if (card?.active && card.kind === "credits") {
      return free > 0 ? `免费剩余 ${free} 次 · 卡密剩余 ${card.remaining} 次` : `卡密剩余 ${card.remaining} 次`;
    }
    return `免费剩余 ${free} 次`;
  },

  onCreditOpen() { this.setData({ creditDialogOpen: true, creditError: "" }); },
  onCreditClose() { this.setData({ creditDialogOpen: false, creditError: "", creditInput: "" }); },
  onContactCopy() {
    wx.setClipboardData({ data: this.data.contactWechat });
  },
  onCreditInput(e: WechatMiniprogram.Input) { this.setData({ creditInput: e.detail.value }); },
  async onCreditSubmit() {
    const code = this.data.creditInput.trim();
    if (!code || this.data.creditBusy) return;
    this.setData({ creditBusy: true, creditError: "" });
    try {
      const status = await redeemCreditCode(code);
      this.setData({ creditLabel: this.creditStatusLabel(status), creditExhausted: false, creditDialogOpen: false, creditInput: "", toast: "兑换成功", toastVisible: true });
    } catch (e) {
      this.setData({ creditError: (e as Error).message || "兑换失败" });
    }
    this.setData({ creditBusy: false });
  },

  onShareAppMessage() {
    return {
      title: "阿力课后反馈",
      path: "/pages/index/index",
    };
  },

  onShareTimeline() {
    return {
      title: "阿力课后反馈",
      query: "",
    };
  },

  onUnload() {
    if (this.data._detectTimer) clearTimeout(this.data._detectTimer);
  },

  // ═══════════ 输入处理 ═══════════

  onInputChange(e: WechatMiniprogram.CustomEvent) {
    this.updateInput(e.detail as string);
  },

  updateInput(input: string) {
    if (!input.trim()) {
      (this as any)._pastedTranscript = false;
      (this as any)._confirmedShortTranscript = "";
    }
    const inputMode = detectInputMode(input);
    const inputCharBucket = getInputCharBucket(input.trim().length);
    if (inputMode === "transcript" && !(this as any)._transcriptDetected) {
      (this as any)._transcriptDetected = true;
      trackTranscriptDetected(inputCharBucket);
    } else if (!input.trim()) {
      (this as any)._transcriptDetected = false;
    }
    this.setData({
      input,
      inputHasContent: !!input.trim(),
      inputMode,
      inputCharBucket,
      isTranscript: inputMode === "transcript",
    });
  },

  onPasteClipboard() {
    wx.getClipboardData({
      success: (res) => {
        const clipboardText = String(res.data || "");
        if (!clipboardText.trim()) {
          wx.showToast({ title: "剪贴板里没有文字", icon: "none" });
          return;
        }

        const current = this.data.input;
        const separator = current && !current.endsWith("\n") ? "\n" : "";
        const combined = `${current}${separator}${clipboardText}`;
        (this as any)._pastedTranscript = true;
        (this as any)._confirmedShortTranscript = "";
        this.updateInput(combined.slice(0, TRANSCRIPT_INPUT_MAX_CHARS));
        wx.showToast({
          title: combined.length > TRANSCRIPT_INPUT_MAX_CHARS ? "已保留前5万字" : "已粘贴",
          icon: "none",
        });
      },
      fail: () => wx.showToast({ title: "请长按输入框粘贴", icon: "none" }),
    });
  },

  onClearInput() {
    (this as any)._operationId = newOperationId();
    this.updateInput("");
    this.setData({ error: "", understanding: null, understandingFailed: false });
    (this as any)._understoodSig = "";
    (this as any)._originalUnderstanding = null;
    (this as any)._pastedTranscript = false;
    (this as any)._confirmedShortTranscript = "";
    wx.showToast({ title: "已清空课堂记录", icon: "none" });
  },

  onLessonDateChange(e: WechatMiniprogram.CustomEvent) {
    const detail = e.detail as { value?: string } | string;
    const value = typeof detail === "string" ? detail : detail.value;
    if (!value) return;
    this.setData({
      lessonDate: value,
      lessonDateLabel: formatFeedbackDate(value),
      lessonDateIsToday: value === getTodayDateString(),
    });
    if (this.data.view === "result") this.setData({ factsDirty: true });
  },

  onTranscriptHelpOpen() {
    trackTranscriptHelpOpen();
    this.setData({ transcriptHelpOpen: true });
  },

  onTranscriptHelpClose() {
    this.setData({ transcriptHelpOpen: false });
  },

  // ─── 学科自动检测 ───

  startSubjectDetection() {
    let lastInput = "";
    const check = () => {
      const input = this.data.input.trim();
      if (input !== lastInput) {
        lastInput = input;
        if (input.length >= 3) {
          this.detectSubject(input);
        } else {
          this.setData({ detectedSubject: "", feedbackSubject: "" });
        }
      }
      this.data._detectTimer = setTimeout(check, 800) as unknown as number;
    };
    this.data._detectTimer = setTimeout(check, 800) as unknown as number;
  },

  async detectSubject(text: string) {
    try {
      const res = await detectSubject(text.slice(0, 200));
      const subject = normalizeFeedbackSubject(res.subject);
      this.setData({ detectedSubject: subject, feedbackSubject: subject });
    } catch { /* silent */ }
  },

  // ═══════════ 语音识别 ═══════════

  _recognition: null as WechatMiniprogram.RecognitionManager | null,
  _manualStop: false,

  onVoiceStart() {
    (this as any)._manualStop = false;
    beginVoiceSession();
    const recognition = wx.createRecognition({
      lang: "zh_CN",
      interimResults: true,
      continuous: true,
    });
    (this as any)._recognition = recognition;
    const baseInput = this.data.input;

    recognition.onResult = (res: { result: string }) => {
      const input = (baseInput + res.result).slice(0, TRANSCRIPT_INPUT_MAX_CHARS);
      const inputMode = detectInputMode(input);
      this.setData({
        input,
        inputHasContent: !!input.trim(),
        inputMode,
        inputCharBucket: getInputCharBucket(input.trim().length),
        isTranscript: inputMode === "transcript",
      });
    };
    recognition.onEnd = () => {
      if ((this as any)._manualStop) {
        this.setData({ isRecording: false });
      } else {
        try { recognition.start(); } catch { this.setData({ isRecording: false }); }
      }
    };
    recognition.onError = () => {
      if ((this as any)._manualStop) {
        this.setData({ isRecording: false });
      } else {
        try { recognition.start(); } catch { this.setData({ isRecording: false }); }
      }
    };

    try {
      recognition.start();
      this.setData({ isRecording: true });
      trackVoiceStart();
      markVoiceSessionUsed();
    } catch {
      resetVoiceUsed();
      (this as any)._recognition = null;
      this.setData({ isRecording: false });
    }
  },

  onVoiceStop() {
    (this as any)._manualStop = true;
    (this as any)._recognition?.stop();
    this.setData({ isRecording: false });
    trackVoiceEnd();
    endVoiceSession();
  },

  // ═══════════ 语音修正 ═══════════

  async onCorrect() {
    const input = this.data.input.trim();
    if (!input || this.data.isTranscript) return;

    trackAICorrect(input.length);
    this.setData({ correcting: true, error: "" });

    try {
      const res = await correctText({
        text: input,
        names: this.data.studentNames,
        subject: this.data.detectedSubject,
      });
      this.setData({ input: res.text, inputHasContent: !!res.text.trim() });
    } catch (e) {
      this.setData({ error: (e as Error).message || "修正失败，请重试" });
    }
    this.setData({ correcting: false });
  },

  // ═══════════ 三态：理解 ═══════════

  getFocus(): FocusId | null {
    return focusIdFromIndex(this.data.focusIndex);
  },

  onUnderstand() {
    const input = this.data.input.trim();
    if (!input) return;
    if (
      (this as any)._confirmedShortTranscript !== input &&
      shouldWarnIncompleteTranscript(input, !!(this as any)._pastedTranscript)
    ) {
      wx.showModal({
        title: "转写内容较少",
        content: `当前粘贴内容只有${input.length}字，可能录音转写还没有完成。`,
        confirmText: "继续整理",
        cancelText: "再检查",
        success: (res) => {
          if (!res.confirm) return;
          (this as any)._confirmedShortTranscript = input;
          this.continueUnderstand(input);
        },
      });
      return;
    }
    this.continueUnderstand(input);
  },

  continueUnderstand(input: string) {
    // 相同输入已理解过（例如从 State B 返回仅更换写法）→ 直接回到理解确认，不重复调用模型。
    if (this.data.understanding && (this as any)._understoodSig === input) {
      this.setData({ view: "understand" });
      return;
    }
    this.runUnderstanding(false);
  },

  onUnderstandRetry() {
    trackUnderstandingRetry({ templateId: this.data.selectedStyle || null });
    this.runUnderstanding(true);
  },

  async runUnderstanding(isRetry: boolean) {
    const input = this.data.input.trim();
    if (!input) return;
    const understandingStart = Date.now();

    if (!isRetry) {
      trackValidInputStart({
        inputLength: input.length,
        inputMode: this.data.inputMode,
        charBucket: this.data.inputCharBucket,
        usedVoice: getVoiceWasUsed(),
        subject: this.data.detectedSubject || undefined,
        templateId: this.data.selectedStyle || null,
      });
    }
    trackUnderstandingSubmit({
      inputLength: input.length,
      inputMode: this.data.inputMode,
      charBucket: this.data.inputCharBucket,
      templateId: this.data.selectedStyle || null,
    });
    resetVoiceUsed();

    this.setData({ understandingLoading: true, understandingFailed: false, error: "" });

    try {
      const res = await understand({ input });
      const result: UnderstandingResult = { ...res, audience: this.data.understanding?.audience ?? "individual" };
      (this as any)._originalUnderstanding = result;
      (this as any)._understoodSig = input;
      const fieldCount = [
        (result.classContent || []).length > 0,
        !!result.performanceNote,
        !!result.homework,
        !!result.nextClass,
      ].filter(Boolean).length;
      this.setData({
        understanding: result,
        isTranscript: result.sourceMode === "transcript",
        focusIndex: 0,
        supplement: "",
        performanceSelections: {},
        performanceCustom: "",
        feedbackSubject:
          normalizeFeedbackSubject(result.subject) || normalizeFeedbackSubject(this.data.detectedSubject),
        inputSummary: noteSummary(input),
        view: "understand",
      });
      trackUnderstandingSuccess({
        templateId: this.data.selectedStyle || null,
        hasHomework: !!result.homework,
        hasNextClass: !!result.nextClass,
        focus: null,
        fieldCount,
        inputMode: this.data.inputMode,
        charBucket: this.data.inputCharBucket,
        durationMs: Date.now() - understandingStart,
      });
    } catch (e) {
      this.setData({
        understandingFailed: true,
        inputSummary: noteSummary(input),
        view: "understand",
      });
      let status: string | undefined;
      if (e instanceof ApiError && e.statusCode === 429) { status = "quota_rejected"; }
      trackUnderstandingFailed({
        templateId: this.data.selectedStyle || null,
        status,
        inputMode: this.data.inputMode,
        charBucket: this.data.inputCharBucket,
        durationMs: Date.now() - understandingStart,
      });
    }
    this.setData({ understandingLoading: false });
  },

  // ═══════════ 三态：生成 ═══════════

  fireCorrectedIfChanged() {
    const orig = (this as any)._originalUnderstanding as UnderstandingResult | null;
    const cur = this.data.understanding as UnderstandingResult | null;
    if (!orig || !cur) return;
    const changed: string[] = [];
    if (JSON.stringify(orig.classContent) !== JSON.stringify(cur.classContent)) changed.push("classContent");
    if (orig.performanceNote !== cur.performanceNote) changed.push("performanceNote");
    if (orig.homework !== cur.homework) changed.push("homework");
    if (orig.nextClass !== cur.nextClass) changed.push("nextClass");
    if (orig.audience !== cur.audience) changed.push("audience");
    if (changed.length > 0) {
      trackUnderstandingCorrected(changed, {
        templateId: this.data.selectedStyle || null,
        inputMode: this.data.inputMode,
        charBucket: this.data.inputCharBucket,
      });
    }
  },

  // 将模型确认、课堂表现选项和老师补充合并为同一个「课堂表现」事实。
  resolveUnderstandingForGenerate(): UnderstandingResult | null {
    const cur = this.data.understanding;
    if (!cur) return null;
    const resolved = resolvePerformance({
      modelNote: cur.performanceNote,
      modelTags: cur.performanceTags,
      selections: this.data.performanceSelections,
      custom: this.data.performanceCustom,
    });
    return { ...cur, performanceNote: resolved.note, performanceTags: resolved.tags };
  },

  onAudienceChange(e: WechatMiniprogram.CustomEvent) {
    const audience = e.detail as "individual" | "group";
    const understanding = this.data.understanding;
    if (!understanding || (audience !== "individual" && audience !== "group")) return;
    this.setData({ understanding: { ...understanding, audience } });
    if (this.data.view === "result") this.setData({ factsDirty: true });
  },

  async runGeneration(body: GenerateParams, flow: "understood" | "direct") {
    const input = this.data.input.trim();
    if (!input) return;

    this.setData({
      loading: true,
      error: "",
      copied: false,
      factsDirty: false,
      summaryOpen: false,
      inputSummary: noteSummary(input),
    });

    await trackGenerate(
      input,
      input.length,
      getVoiceWasUsed(),
      this.data.detectedSubject || undefined,
      this.data.selectedStyle || null,
      {
        focus: this.getFocus(),
        flow,
        inputMode: this.data.inputMode,
        charBucket: this.data.inputCharBucket,
      },
    );
    resetVoiceUsed();

    try {
      this.setData({ generatedText: "", draftText: withFeedbackDate("", this.data.lessonDate, this.data.feedbackSubject), view: "result" });
      let finalText = "";
      await streamGenerate(
        { ...body, operationId: (this as any)._operationId },
        (text) => {
          finalText = text;
          this.setData({ draftText: withFeedbackDate(text, this.data.lessonDate, this.data.feedbackSubject) });
        },
        { aborted: false },
      );
      const formattedText = withFeedbackDate(normalizeWechatFeedback(finalText), this.data.lessonDate, this.data.feedbackSubject);
      this.setData({ generatedText: formattedText, draftText: formattedText });
      trackGenerateComplete(formattedText, (this as any)._iteration || 0, this.data.selectedStyle || null);
      this.refreshCreditStatus();
    } catch (e) {
      if (e instanceof ApiError && e.statusCode === 422) {
        (this as any)._operationId = newOperationId();
      }
      this.setData({
        error: e instanceof ApiError && e.statusCode === 422
          ? "课堂事实已修改，再次点击生成将按新反馈计次"
          : (e as Error).message || "网络错误，请检查网络后重试",
        view: "understand",
      });
      let status: string | undefined;
      if (e instanceof ApiError && e.statusCode === 429) { status = "quota_rejected"; }
      if (e instanceof ApiError && e.statusCode === 402) this.onCreditOpen();
      await trackGenerateError((e as Error).message || "网络错误", status);
    }
    this.setData({ loading: false });
  },

  onWriteToParent() {
    const understanding = this.data.understanding;
    if (!understanding) return;
    this.fireCorrectedIfChanged();
    const params: GenerateParams = {
      style: this.data.selectedStyle || undefined,
      understanding: this.resolveUnderstandingForGenerate(),
      focus: this.getFocus() || undefined,
      supplement: this.data.supplement.trim() || undefined,
    };
    this.runGeneration(params, "understood");
  },

  onDirectGenerate() {
    if (this.data.isTranscript) {
      this.setData({ error: "课堂转写需要先整理并确认课堂事实" });
      return;
    }
    trackGenerateWithoutUnderstanding({ templateId: this.data.selectedStyle || null });
    const params: GenerateParams = {
      input: this.data.input.trim(),
      style: this.data.selectedStyle || undefined,
    };
    this.runGeneration(params, "direct");
  },

  // ═══════════ 三态：快捷修改 / 重新写一版 ═══════════

  async onQuickAction(e: WechatMiniprogram.CustomEvent) {
    const action = e.detail as string;
    const current = this.data.draftText.trim();
    if (!current) return;

    await trackGenerate(
      this.data.input.trim(),
      this.data.input.trim().length,
      false,
      this.data.detectedSubject || undefined,
      this.data.selectedStyle || null,
      {
        focus: this.getFocus(),
        inputMode: this.data.inputMode,
        charBucket: this.data.inputCharBucket,
      },
    );
    trackQuickAction(action, action, this.data.selectedStyle || null);

    this.setData({ loading: true, error: "" });
    (this as any)._iteration = ((this as any)._iteration || 0) + 1;

    const params: GenerateParams = {
      ...(this.data.understanding ? {} : { input: this.data.input.trim() }),
      previousOutput: current,
      revision: action,
      style: this.data.selectedStyle || undefined,
      understanding: this.resolveUnderstandingForGenerate(),
      focus: this.getFocus() || undefined,
    };

    try {
      let finalText = "";
      await streamGenerate(
        { ...params, operationId: (this as any)._operationId },
        (text) => {
          finalText = text;
          this.setData({ draftText: withFeedbackDate(text, this.data.lessonDate, this.data.feedbackSubject) });
        },
        { aborted: false },
      );
      const formattedText = withFeedbackDate(normalizeWechatFeedback(finalText), this.data.lessonDate, this.data.feedbackSubject);
      this.setData({ generatedText: formattedText, draftText: formattedText });
      trackGenerateComplete(formattedText, (this as any)._iteration || 0, this.data.selectedStyle || null);
      this.refreshCreditStatus();
    } catch (e) {
      if (e instanceof ApiError && e.statusCode === 422) {
        (this as any)._operationId = newOperationId();
      }
      this.setData({ error: e instanceof ApiError && e.statusCode === 422
        ? "课堂事实已修改，再次点击生成将按新反馈计次"
        : (e as Error).message || "网络错误，请检查网络后重试" });
      let status: string | undefined;
      if (e instanceof ApiError && e.statusCode === 429) { status = "quota_rejected"; }
      if (e instanceof ApiError && e.statusCode === 402) this.onCreditOpen();
      await trackGenerateError((e as Error).message || "网络错误", status);
    }
    this.setData({ loading: false });
  },

  onRegenerate() {
    this.onWriteToParent();
  },

  // ═══════════ 三态：复制 ═══════════

  onCopy() {
    const text = this.data.draftText;
    if (!text) return;
    this.requestCopy({ text, generatedReference: this.data.generatedText, scope: "all" });
  },

  onCopySection(e: WechatMiniprogram.CustomEvent) {
    const detail = e.detail as { text: string; heading: string };
    const generatedSection = splitFeedbackDraft(this.data.generatedText).sections.find(
      (section) => section.heading === detail.heading,
    );
    this.requestCopy({
      text: detail.text,
      generatedReference: generatedSection ? getFeedbackSectionText(generatedSection) : "",
      scope: "section",
      sectionTitle: detail.heading,
    });
  },

  requestCopy(request: { text: string; generatedReference: string; scope: "all" | "section"; sectionTitle?: string }) {
    this.doCopy(request);
  },

  doCopy(request: { text: string; generatedReference: string; scope: "all" | "section"; sectionTitle?: string }) {
    const edited = request.generatedReference ? request.text !== request.generatedReference : false;
    const lengthDelta = request.generatedReference ? request.text.length - request.generatedReference.length : 0;
    wx.setClipboardData({
      data: request.text,
      success: () => {
        trackCopy(this.data.selectedStyle || null, {
          generatedText: request.generatedReference,
          copiedText: request.text,
          edited,
          lengthDelta,
          copyScope: request.scope,
          sectionTitle: request.sectionTitle,
        });
        if (request.scope === "all") {
          this.setData({ copied: true, toast: "已复制全部内容，可以发给家长了", toastVisible: true });
          setTimeout(() => this.setData({ copied: false }), 2500);
        } else {
          this.setData({ toast: `已复制【${request.sectionTitle || "当前模块"}】`, toastVisible: true });
        }
      },
    });
  },

  // ═══════════ 三态：理解字段编辑 ═══════════

  onUnderstandingFieldChange(e: WechatMiniprogram.CustomEvent) {
    const detail = e.detail as { field: string; value: string };
    const cur = this.data.understanding;
    if (!cur) return;
    let next = cur;
    if (detail.field === "classContent") {
      next = { ...cur, classContent: detail.value.split("\n").map((s) => s.trim()).filter(Boolean) };
    } else if (detail.field === "performanceNote") {
      next = { ...cur, performanceNote: detail.value.trim() || null };
    } else if (detail.field === "homework") {
      next = { ...cur, homework: detail.value.trim() || null };
    } else if (detail.field === "nextClass") {
      next = { ...cur, nextClass: detail.value.trim() || null };
    }
    this.setData({ understanding: next });
    if (this.data.view === "result") this.setData({ factsDirty: true });
  },

  onFocusChange(e: WechatMiniprogram.CustomEvent) {
    const detail = e.detail as { index: number };
    this.setData({ focusIndex: detail.index });
    if (this.data.view === "result") this.setData({ factsDirty: true });
  },

  onSupplementChange(e: WechatMiniprogram.CustomEvent) {
    const detail = e.detail as { value: string };
    this.setData({ supplement: detail.value });
    if (this.data.view === "result") this.setData({ factsDirty: true });
  },

  onPerformanceSelect(e: WechatMiniprogram.CustomEvent) {
    const detail = e.detail as { group: PerformanceGroupKey; label: string | null };
    this.setData({
      performanceSelections: updatePerformanceSelection(this.data.performanceSelections, detail.group, detail.label),
    });
    trackPerformanceEdit({ group: detail.group, selected: !!detail.label });
    if (this.data.view === "result") this.setData({ factsDirty: true });
  },

  onPerformanceCustom(e: WechatMiniprogram.CustomEvent) {
    const detail = e.detail as { value: string };
    this.setData({ performanceCustom: detail.value });
    if (this.data.view === "result") this.setData({ factsDirty: true });
  },

  onDraftInput(e: WechatMiniprogram.CustomEvent) {
    const detail = e.detail as { value: string };
    this.setData({ draftText: detail.value });
  },

  onToggleSummary() {
    this.setData({ summaryOpen: !this.data.summaryOpen });
  },

  // ═══════════ 导航 ═══════════

  onBack() {
    if (this.data.view === "result") {
      this.onNew();
    } else {
      this.setData({ error: "", view: "home" });
    }
  },

  onNew() {
    (this as any)._operationId = newOperationId();
    const today = getTodayDateString();
    this.setData({
      view: "home",
      error: "",
      understanding: null,
      focusIndex: 0,
      supplement: "",
      performanceSelections: {},
      performanceCustom: "",
      draftText: "",
      generatedText: "",
      factsDirty: false,
      summaryOpen: false,
      understandingFailed: false,
      copied: false,
      lessonDate: today,
      lessonDateLabel: formatFeedbackDate(today),
      lessonDateIsToday: true,
      feedbackSubject: normalizeFeedbackSubject(this.data.detectedSubject),
    });
    (this as any)._originalUnderstanding = null;
    (this as any)._understoodSig = "";
    (this as any)._iteration = 0;
  },

  onEditOriginal() {
    this.setData({ error: "", view: "home" });
  },

  onStyleChangeFromUnderstanding() {
    this.setData({ error: "", view: "home" });
  },

  // ═══════════ 参考写法 ═══════════

  onSelectStyle(e: WechatMiniprogram.CustomEvent) {
    const id = e.detail as string;
    if (!id || id === this.data.selectedStyle) return;
    if (this.data.selectedStyle) {
      trackTemplateChange(this.data.selectedStyle, id);
    }
    const elapsed = Date.now() - ((this as any)._pageOpenTs || Date.now());
    trackTemplateSelect(id, elapsed);
    this.setData({ selectedStyle: id, styleLabel: getStyleLabel(id) });
  },

  onCancelStyle() {
    if (!this.data.selectedStyle) return;
    trackTemplateCancel(this.data.selectedStyle);
    this.setData({ selectedStyle: "", styleLabel: "" });
  },

  onStyleSwipe(e: WechatMiniprogram.CustomEvent) {
    trackTemplateSwipe(e.detail as string);
  },

  // ═══════════ 设置 ═══════════

  onSettings() {
    wx.navigateTo({ url: "/pages/settings/settings" });
  },

  onManageTerms() {
    wx.navigateTo({ url: "/pages/settings/settings" });
  },

  onAdmin() {
    wx.navigateTo({ url: "/pages/admin/admin" });
  },

  // ═══════════ Toast ═══════════

  onToastClose() {
    this.setData({ toastVisible: false });
  },
});
