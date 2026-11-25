import { get, set } from "../../utils/storage";
import { getContentConsent, setContentConsent } from "../../services/analytics";

Page({
  data: {
    studentNames: "",
    contentConsent: false,
  },

  onLoad() {
    this.setData({
      studentNames: get("studentNames"),
      contentConsent: getContentConsent(),
    });
  },

  onStudentNamesInput(e: WechatMiniprogram.TextareaInput) {
    const val = e.detail.value;
    this.setData({ studentNames: val });
    set("studentNames", val);
  },

  onConsentToggle(e: WechatMiniprogram.CustomEvent) {
    const next = !!e.detail.value;
    setContentConsent(next);
    this.setData({ contentConsent: next });
  },

  onBack() {
    wx.navigateBack();
  },
});
