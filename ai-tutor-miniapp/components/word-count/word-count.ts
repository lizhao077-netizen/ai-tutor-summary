Component({
  properties: {
    value: { type: String, value: "" },
  },
  methods: {
    onPreset(e: WechatMiniprogram.BaseEvent) {
      const n = e.currentTarget.dataset.n as string;
      const newVal = this.data.value === n ? "" : n;
      this.triggerEvent("change", newVal);
    },
    onCustomInput(e: WechatMiniprogram.Input) {
      this.triggerEvent("change", e.detail.value);
    },
  },
});
