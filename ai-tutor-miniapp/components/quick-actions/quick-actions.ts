Component({
  properties: {
    loading: { type: Boolean, value: false },
  },
  data: {
    actions: ["简短一点", "更委婉一点", "多一点鼓励", "更自然一点"],
  },
  methods: {
    onAction(e: WechatMiniprogram.BaseEvent) {
      if (this.data.loading) return;
      this.triggerEvent("action", e.currentTarget.dataset.label);
    },
  },
});
