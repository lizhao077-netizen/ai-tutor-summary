import {
  getFeedbackSectionText,
  splitFeedbackDraft,
  updateFeedbackDraftSection,
  type FeedbackDraftSection,
} from "../../utils/feedback-format";

Component({
  properties: {
    draftText: { type: String, value: "" },
    loading: { type: Boolean, value: false },
    copied: { type: Boolean, value: false },
    factsDirty: { type: Boolean, value: false },
    summaryOpen: { type: Boolean, value: false },
    inputSummary: { type: String, value: "" },
    lessonDate: { type: String, value: "" },
    lessonDateLabel: { type: String, value: "" },
    lessonDateIsToday: { type: Boolean, value: false },
    subject: { type: String, value: "" },
    understanding: { type: Object, value: {} },
    focusIndex: { type: Number, value: 0 },
    styleLabel: { type: String, value: "" },
  },
  data: {
    preamble: "",
    sections: [] as FeedbackDraftSection[],
    activeIndex: 0,
    editingIndex: -1,
  },
  observers: {
    draftText(value: string) {
      const parts = splitFeedbackDraft(value || "");
      this.setData({
        preamble: parts.preamble,
        sections: parts.sections,
        activeIndex: Math.min(this.data.activeIndex, Math.max(0, parts.sections.length - 1)),
        editingIndex: this.data.editingIndex >= parts.sections.length ? -1 : this.data.editingIndex,
      });
    },
  },
  methods: {
    onToggleSummary() {
      this.triggerEvent("togglesummary");
    },
    onLessonDateChange(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("datechange", e.detail.value);
    },
    onFieldChange(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("fieldchange", e.detail);
    },
    onFocusChange(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("focuschange", e.detail);
    },
    onStyleChange() {
      this.triggerEvent("stylechange");
    },
    onSectionInput(e: WechatMiniprogram.TextareaInput) {
      const index = Number((e.currentTarget as any).dataset.index);
      const value = updateFeedbackDraftSection(this.data.draftText, index, e.detail.value);
      this.triggerEvent("draftinput", { value });
    },
    onEditSection(e: WechatMiniprogram.TouchEvent) {
      if (this.data.loading) return;
      const index = Number((e.currentTarget as any).dataset.index);
      this.setData({ editingIndex: this.data.editingIndex === index ? -1 : index });
    },
    onSwiperChange(e: WechatMiniprogram.CustomEvent) {
      this.setData({ activeIndex: Number(e.detail.current) || 0, editingIndex: -1 });
    },
    onCopySection(e: WechatMiniprogram.TouchEvent) {
      const index = Number((e.currentTarget as any).dataset.index);
      const section = this.data.sections[index];
      if (!section || !section.body || this.data.loading) return;
      this.triggerEvent("sectioncopy", {
        text: getFeedbackSectionText(section),
        heading: section.heading,
      });
    },
    onRegenerate() {
      this.triggerEvent("regenerate");
    },
    onCopy() {
      if (!this.data.draftText || this.data.loading) return;
      // 复制动作（含授权判断与剪贴板写入）由父页面统一处理。
      this.triggerEvent("copy");
    },
  },
});
