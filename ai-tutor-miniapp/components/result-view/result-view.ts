import { parseSections } from "../../utils/parser";
import { CONFIG } from "../../utils/config";

Component({
  properties: {
    text: { type: String, value: "" },
    loading: { type: Boolean, value: false },
    copied: { type: Boolean, value: false },
    versions: { type: Array, value: [] },
  },
  computed: {
    sections(data: { text: string }) {
      return parseSections(data.text);
    },
  },
  data: {
    sections: [] as ReturnType<typeof parseSections>,
    icons: {
      "课堂内容": "📖",
      "课堂表现": "✨",
      "课后作业": "📋",
      "下节课计划": "📅",
    } as Record<string, string>,
  },
  observers: {
    text(text: string) {
      this.setData({ sections: parseSections(text) });
    },
  },
  methods: {
    onCopy() {
      if (!this.data.text) return;
      wx.setClipboardData({
        data: this.data.text,
        success: () => this.triggerEvent("copy"),
      });
    },
  },
});
