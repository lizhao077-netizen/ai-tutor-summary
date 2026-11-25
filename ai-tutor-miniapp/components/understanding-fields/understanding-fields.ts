import { FOCUS_OPTIONS } from "../../utils/understanding";

Component({
  properties: {
    understanding: { type: Object, value: {} },
    focusIndex: { type: Number, value: 0 },
    showPerformance: { type: Boolean, value: true },
  },
  data: {
    focusOptions: FOCUS_OPTIONS,
    classText: "",
    focusLabel: "按实际内容写",
  },
  observers: {
    understanding(u: { classContent?: string[] }) {
      this.setData({ classText: (u && u.classContent ? u.classContent : []).join("\n") });
    },
    focusIndex(i: number) {
      this.setData({ focusLabel: FOCUS_OPTIONS[i] || "按实际内容写" });
    },
  },
  methods: {
    onClassInput(e: WechatMiniprogram.TextareaInput) {
      this.triggerEvent("fieldchange", { field: "classContent", value: e.detail.value });
    },
    onPerfInput(e: WechatMiniprogram.Input) {
      this.triggerEvent("fieldchange", { field: "performanceNote", value: e.detail.value });
    },
    onHomeworkInput(e: WechatMiniprogram.Input) {
      this.triggerEvent("fieldchange", { field: "homework", value: e.detail.value });
    },
    onNextClassInput(e: WechatMiniprogram.Input) {
      this.triggerEvent("fieldchange", { field: "nextClass", value: e.detail.value });
    },
    onFocusChange(e: WechatMiniprogram.CustomEvent) {
      this.triggerEvent("focuschange", { index: Number(e.detail.value) });
    },
  },
});
