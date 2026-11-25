"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, ListChecks, MessageCircle, Rows3, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { WRITING_STYLES, type WritingStyleId, type WritingStyle } from "@/lib/writing-styles";

interface Props {
  selectedId: WritingStyleId | null;
  onSelect: (id: WritingStyleId) => void;
  onCancel: () => void;
  /** 参考写法区域进入视口时触发（每页/每会话一次，由父级去重）。 */
  onSectionView: () => void;
  /** 横向滚动导致有效卡片变化时触发一次。 */
  onSwipe: (id: WritingStyleId) => void;
}

const CARD_GAP = 16;

const STYLE_VISUALS: Record<WritingStyleId, { title: string; icon: LucideIcon; iconClass: string }> = {
  concise: { title: "简洁直接", icon: MessageCircle, iconClass: "bg-emerald-600 text-white" },
  detailed: { title: "细致说明", icon: Rows3, iconClass: "bg-amber-500 text-white" },
  natural: { title: "自然亲切", icon: Sparkles, iconClass: "bg-emerald-600 text-white" },
  structured: { title: "条理清楚", icon: ListChecks, iconClass: "bg-blue-500 text-white" },
};

const DISPLAY_STYLES = ["natural", "structured", "concise", "detailed"].map(
  (id) => WRITING_STYLES.find((style) => style.id === id)!,
);

export default function WritingStyles({ selectedId, onSelect, onCancel, onSectionView, onSwipe }: Props) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const viewedRef = useRef(false);
  const lastIndexRef = useRef(0);
  const [detailStyle, setDetailStyle] = useState<WritingStyle | null>(null);

  // 区域进入视口 → template_section_view（一次性）
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !viewedRef.current) {
          viewedRef.current = true;
          onSectionView();
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [onSectionView]);

  // 详情弹层 Esc 关闭，并锁定背景滚动。
  useEffect(() => {
    if (!detailStyle) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailStyle(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [detailStyle]);

  // 横向滚动 → template_swipe（有效卡片变化才触发）+ 分页高亮
  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const cardWidth = el.firstElementChild?.getBoundingClientRect().width ?? 1;
    const index = Math.max(
      0,
      Math.min(DISPLAY_STYLES.length - 1, Math.round(el.scrollLeft / (cardWidth + CARD_GAP))),
    );
    if (index !== lastIndexRef.current) {
      lastIndexRef.current = index;
      onSwipe(DISPLAY_STYLES[index].id);
    }
  };

  return (
    <section ref={sectionRef} className="mt-9">
      {/* 标题 + 可选（纯灰字，非徽章） */}
      <div className="flex items-baseline gap-3 px-5">
        <h2 className="text-lg font-semibold tracking-normal">看看不同的反馈写法</h2>
        <span className="text-sm text-muted-foreground">可选</span>
      </div>

      {/* 四卡横向滚动：主卡完整、下一张约露出 16px */}
      <div
        ref={scrollerRef}
        tabIndex={-1}
        onScroll={handleScroll}
        className="mt-4 flex gap-4 overflow-x-auto px-5 pb-1 scroll-pl-5 snap-x snap-mandatory outline-none no-scrollbar"
      >
        {DISPLAY_STYLES.map((style, index) => {
          const isSelected = style.id === selectedId;
          const isRecommended = index === 0;
          const visual = STYLE_VISUALS[style.id];
          const Icon = visual.icon;
          const isEmphasized = isSelected || (!selectedId && isRecommended);
          return (
            <div
              key={style.id}
              className={cn(
                "flex h-[214px] w-[292px] shrink-0 snap-start flex-col rounded-lg border bg-white p-5 text-left transition-colors sm:w-[320px]",
                isEmphasized ? "border-emerald-600 bg-emerald-50/20" : "border-border hover:border-gray-300",
              )}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className={cn("flex h-9 w-9 items-center justify-center rounded-full", visual.iconClass)}>
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="text-lg font-semibold">{visual.title}</span>
                </div>
                {isRecommended && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700">推荐</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailStyle(style)}
                className="mt-5 line-clamp-3 text-left text-[15px] leading-7 text-foreground/80"
                aria-label={`查看${visual.title}完整示例`}
              >
                {style.full.replace(/\s+/g, " ")}
              </button>
              <button
                type="button"
                onClick={() => (isSelected ? onCancel() : onSelect(style.id))}
                className="mt-auto flex items-center text-base font-medium text-primary"
              >
                {isSelected ? "✓ 已选这种写法" : "用这种写法"}
                {!isSelected && <ChevronRight className="ml-1 h-4 w-4" />}
              </button>
            </div>
          );
        })}
      </div>

      {/* 完整示例底部弹层 */}
      {detailStyle && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
          onClick={() => setDetailStyle(null)}
          role="dialog"
          aria-modal="true"
          aria-label="完整示例"
        >
          <div
            className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-t-lg bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-semibold">{STYLE_VISUALS[detailStyle.id].title}</span>
                <span className="text-xs text-muted-foreground">{detailStyle.approxLength}</span>
              </div>
              <button
                type="button"
                onClick={() => setDetailStyle(null)}
                aria-label="关闭"
                className="text-lg leading-none text-muted-foreground hover:text-foreground"
              >
                ×
              </button>
            </div>
            <div className="overflow-y-auto px-4 py-3">
              <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">{detailStyle.full}</p>
            </div>
            <div className="border-t border-border px-4 py-3">
              <button
                type="button"
                onClick={() => { onSelect(detailStyle.id); setDetailStyle(null); }}
                className={cn(
                  "w-full rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors",
                  selectedId === detailStyle.id
                    ? "border-teal-300 bg-teal-50 text-teal-700"
                    : "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                )}
              >
                {selectedId === detailStyle.id ? "✓ 已选这种写法" : "用这种写法"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
