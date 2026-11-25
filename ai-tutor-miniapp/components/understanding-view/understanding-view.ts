Component({
  properties: {
    inputSummary: { type: String, value: "" },
    lessonDate: { type: String, value: "" },
    lessonDateLabel: { type: String, value: "" },
    lessonDateIsToday: { type: Boolean, value: false },
    subject: { type: String, value: "" },
    understanding: { type: Object, value: {} },
    focusIndex: { type: Number, value: 0 },
    supplement: { type: String, value: "" },
    styleLabel: { type: String, value: "" },
    performanceSelections: { type: Object, value: {} },
    performanceCustom: { type: String, value: "" },
    isTranscript: { type: Boolean, value: false },
  },
  data: {
    supplementOpen: false,
  },
  methods: {
    onFieldChange(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("fieldchange", e.detail);
    },
    onFocusChange(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("focuschange", e.detail);
    },
    onPerformanceSelect(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("performanceselect", e.detail);
    },
    onPerformanceNoteChange(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("fieldchange", { field: "performanceNote", value: e.detail.value });
    },
    onPerformanceCustom(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("performancecustom", e.detail);
    },
    onAudienceChange(e: WechatMiniprogram.TouchEvent) {
      this.triggerEvent("audiencechange", e.currentTarget.dataset.value);
    },
    onLessonDateChange(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("datechange", e.detail.value);
    },
    toggleSupplement() {
      this.setData({ supplementOpen: !this.data.supplementOpen });
    },
    onSupplementInput(e: WechatMiniprogram.TextareaInput) {
      this.triggerEvent("supplementchange", { value: e.detail.value });
    },
    onEditOriginal() {
      this.triggerEvent("editoriginal");
    },
    onStyleChange() {
      this.triggerEvent("stylechange");
    },
    onSubmit() {
      this.triggerEvent("submit");
    },
  },
});
