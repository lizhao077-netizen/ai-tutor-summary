import { WRITING_STYLES, getStyleLabel, type WritingStyle } from "../../utils/writing-styles";

type DisplayWritingStyle = WritingStyle & {
  displayTitle: string;
  icon: string;
  tone: string;
  recommended: boolean;
};

const VISUALS: Record<string, Pick<DisplayWritingStyle, "displayTitle" | "icon" | "tone">> = {
  concise: { displayTitle: "简洁直接", icon: "●", tone: "green" },
  detailed: { displayTitle: "细致说明", icon: "≣", tone: "amber" },
  natural: { displayTitle: "自然亲切", icon: "✦", tone: "green" },
  structured: { displayTitle: "条理清楚", icon: "≡", tone: "blue" },
};

const DISPLAY_ORDER = ["natural", "structured", "concise", "detailed"];
const DISPLAY_STYLES: DisplayWritingStyle[] = DISPLAY_ORDER.map((id, index) => {
  const style = WRITING_STYLES.find((item) => item.id === id)!;
  return { ...style, ...VISUALS[id], recommended: index === 0 };
});

const CARD_RPX = 520;
const GAP_RPX = 28;

Component({
  properties: {
    selectedId: { type: String, value: "" },
  },
  data: {
    styles: DISPLAY_STYLES,
    selectedLabel: "",
    scrollTarget: "",
    activeIndex: 0,
    detailStyle: null as DisplayWritingStyle | null,
  },
  observers: {
    selectedId(id: string) {
      this.setData({ selectedLabel: getStyleLabel(id || "") });
    },
  },
  lifetimes: {
    attached() {
      let windowWidth = 375;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        windowWidth = info.windowWidth || 375;
      } catch { /* 回退默认宽度 */ }
      (this as any)._step = ((CARD_RPX + GAP_RPX) * windowWidth) / 750;
      (this as any)._lastIndex = 0;
    },
  },
  methods: {
    onSelectCard(e: WechatMiniprogram.BaseEvent) {
      const id = e.currentTarget.dataset.id as string;
      if (!id) return;
      if (id === this.data.selectedId) {
        this.triggerEvent("cancel");
      } else {
        this.triggerEvent("select", id);
      }
    },
    onShowDetail(e: WechatMiniprogram.BaseEvent) {
      const id = e.currentTarget.dataset.id as string;
      const style = DISPLAY_STYLES.find((s) => s.id === id);
      if (style) this.setData({ detailStyle: style });
    },
    onCloseDetail() {
      this.setData({ detailStyle: null });
    },
    noop() {
      // 阻止弹层内容点击冒泡到遮罩
    },
    onSelectDetail() {
      const style = this.data.detailStyle;
      if (style) {
        this.triggerEvent("select", style.id);
        this.setData({ detailStyle: null });
      }
    },
    onChange() {
      // 「更换」→ 回到/聚焦已选写法卡片，不丢弃输入或事实
      const selected = this.data.selectedId;
      if (selected) this.setData({ scrollTarget: `ws-${selected}` });
    },
    onCancel() {
      this.triggerEvent("cancel");
    },
    onScroll(e: WechatMiniprogram.CustomEvent) {
      const detail = e.detail as { scrollLeft?: number };
      const scrollLeft = detail.scrollLeft || 0;
      const step = (this as any)._step || 335;
      const index = Math.max(0, Math.min(DISPLAY_STYLES.length - 1, Math.round(scrollLeft / step)));
      if (index !== this.data.activeIndex) this.setData({ activeIndex: index });
      if (index !== (this as any)._lastIndex) {
        (this as any)._lastIndex = index;
        this.triggerEvent("swipe", DISPLAY_STYLES[index].id);
      }
    },
  },
});
