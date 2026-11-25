Component({
  properties: {
    loading: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
    loadingLabel: { type: String, value: "正在理解..." },
  },
  methods: {
    onTap() {
      if (this.data.loading || this.data.disabled) return;
      this.triggerEvent("generate");
    },
  },
});
