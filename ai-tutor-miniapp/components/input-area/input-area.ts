import { CONFIG } from "../../utils/config";

Component({
  properties: {
    value: { type: String, value: "" },
    maxLength: { type: Number, value: CONFIG.MAX_INPUT_LENGTH },
  },
  methods: {
    onInput(e: WechatMiniprogram.TextareaInput) {
      const rawValue = e.detail.value;
      const exceeded = rawValue.length > this.properties.maxLength;
      if (exceeded && !(this as any)._limitNotified) {
        (this as any)._limitNotified = true;
        wx.showToast({ title: "最多支持5万字，已自动截取", icon: "none" });
      } else if (!exceeded) {
        (this as any)._limitNotified = false;
      }
      const value = rawValue.slice(0, this.properties.maxLength);
      this.triggerEvent("change", value);
      return value;
    },
  },
});
