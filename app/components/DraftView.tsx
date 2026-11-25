"use client";

import { useEffect, useRef, useState, type UIEvent } from "react";
import { Check, Copy, Pencil } from "lucide-react";
import { Button } from "./ui/Button";
import UnderstandingFields, { type UnderstandingFieldKey } from "./UnderstandingFields";
import LessonDatePicker from "./LessonDatePicker";
import { type UnderstandingResult, type FocusId } from "@/lib/understanding";
import {
  getFeedbackSectionText,
  splitFeedbackDraft,
  updateFeedbackDraftSection,
} from "@/lib/feedback-format";

interface Props {
  draftText: string;
  loading: boolean;
  copied: boolean;
  factsDirty: boolean;
  summaryOpen: boolean;
  inputSummary: string;
  lessonDate: string;
  subject: string | null;
  understanding: UnderstandingResult;
  focus: FocusId | null;
  styleLabel: string;
  onDraftChange: (value: string) => void;
  onLessonDateChange: (value: string) => void;
  onToggleSummary: () => void;
  onFieldChange: (field: UnderstandingFieldKey, value: string) => void;
  onFocusChange: (value: FocusId | null) => void;
  onStyleChange: () => void;
  onRegenerate: () => void;
  onCopy: () => void;
  onCopySection: (text: string, heading: string) => void;
}

/** State C：可编辑的成品草稿。草稿占主导，快捷修改（由父级渲染）保持安静。 */
export default function DraftView(props: Props) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const draftParts = splitFeedbackDraft(props.draftText);

  useEffect(() => {
    if (activeIndex >= draftParts.sections.length) {
      setActiveIndex(Math.max(0, draftParts.sections.length - 1));
    }
  }, [activeIndex, draftParts.sections.length]);

  const handleCardScroll = (event: UIEvent<HTMLDivElement>) => {
    const container = event.currentTarget;
    const cards = Array.from(container.children) as HTMLElement[];
    if (!cards.length) return;
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    const firstOffset = cards[0].offsetLeft;
    cards.forEach((card, index) => {
      const distance = Math.abs(card.offsetLeft - firstOffset - container.scrollLeft);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    setActiveIndex(nearestIndex);
  };

  const scrollToCard = (index: number) => {
    const container = cardsRef.current;
    const card = container?.children.item(index) as HTMLElement | null;
    if (!container || !card) return;
    const firstCard = container.children.item(0) as HTMLElement | null;
    container.scrollTo({ left: card.offsetLeft - (firstCard?.offsetLeft ?? 0), behavior: "smooth" });
  };

  return (
    <section className="px-4 pb-32">
      {/* 折叠的课堂记录与理解结果 */}
      <button
        type="button"
        onClick={props.onToggleSummary}
        className="flex items-center gap-1 text-sm text-muted-foreground"
      >
        <span>课堂记录与理解结果</span>
        <span className="text-muted-foreground/70">{props.summaryOpen ? "收起 ‹" : "查看 ›"}</span>
      </button>

      {props.summaryOpen && (
        <div className="mt-1.5 rounded-lg bg-muted/40 px-3 py-2">
          <LessonDatePicker
            value={props.lessonDate}
            onChange={props.onLessonDateChange}
            subject={props.subject}
            compact
            className="pb-1"
          />
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{props.inputSummary}</p>
          <div className="mt-1">
            <UnderstandingFields
              understanding={props.understanding}
              focus={props.focus}
              onChange={props.onFieldChange}
              onFocusChange={props.onFocusChange}
            />
          </div>
          {props.styleLabel && (
            <div className="flex items-center gap-3 pb-1 text-[13px]">
              <span className="text-muted-foreground">写法　{props.styleLabel}</span>
              <button type="button" onClick={props.onStyleChange} className="text-primary">
                更换
              </button>
            </div>
          )}
        </div>
      )}

      {/* 标题 + 提示 */}
      <div className="mt-4">
        <h2 className="text-base font-semibold">准备发给家长的内容</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">可以直接改成你平时会说的话</p>
      </div>

      {/* 事实变更提示 */}
      {props.factsDirty && (
        <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-600">
          课堂信息有修改，下面这段还是修改前的版本。
        </div>
      )}

      {draftParts.preamble && (
        <p className="mt-3 text-sm font-medium text-foreground">{draftParts.preamble}</p>
      )}

      {/* 分模块卡片默认只读，点击编辑后才切换为文本框。 */}
      <div ref={cardsRef} onScroll={handleCardScroll} className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 pr-[12%]">
        {draftParts.sections.map((section, index) => (
          <article key={`${section.heading}-${index}`} className="min-w-[88%] snap-start rounded-lg border border-input bg-white p-4">
            <div className="flex h-9 items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">{section.heading}</h3>
              <div className="flex shrink-0 items-center gap-4">
                <button
                  type="button"
                  onClick={() => setEditingIndex(editingIndex === index ? null : index)}
                  disabled={props.loading}
                  className="flex items-center gap-1 text-xs font-medium text-primary disabled:opacity-40"
                >
                  {editingIndex === index ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                  {editingIndex === index ? "完成" : "编辑"}
                </button>
                <button
                  type="button"
                  onClick={() => props.onCopySection(getFeedbackSectionText(section), section.heading)}
                  disabled={!section.body || props.loading}
                  className="flex items-center gap-1 text-xs font-medium text-primary disabled:opacity-40"
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制
                </button>
              </div>
            </div>
            {editingIndex === index ? (
              <textarea
                autoFocus
                value={section.body}
                onChange={(e) => props.onDraftChange(updateFeedbackDraftSection(props.draftText, index, e.target.value))}
                className="mt-2 h-[min(45vh,350px)] min-h-[240px] w-full resize-none overflow-y-auto overscroll-contain border-0 p-0 text-[15px] leading-relaxed focus:outline-none"
              />
            ) : (
              <div className="mt-2 h-[min(45vh,350px)] min-h-[240px] overflow-y-auto whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">
                {section.body || (props.loading ? "正在生成…" : "")}
              </div>
            )}
          </article>
        ))}
      </div>

      <div className="mt-1 flex items-center justify-center gap-3" aria-label={`第 ${activeIndex + 1} 张，共 ${draftParts.sections.length} 张`}>
        <span className="flex items-center gap-1.5">
          {draftParts.sections.map((section, index) => (
            <button
              type="button"
              key={`${section.heading}-dot-${index}`}
              onClick={() => scrollToCard(index)}
              aria-label={`查看第 ${index + 1} 张：${section.heading}`}
              className={`h-1.5 rounded-full transition-all ${activeIndex === index ? "w-5 bg-primary" : "w-1.5 bg-border"}`}
            />
          ))}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">{activeIndex + 1} / {draftParts.sections.length}</span>
      </div>

      {/* 主操作栏 */}
      <div className="fixed bottom-0 left-0 right-0 border-t border-border bg-white px-4 py-4">
        <div className="mx-auto max-w-2xl">
          {props.factsDirty ? (
            <Button onClick={props.onRegenerate} size="xl" className="w-full">
              重新写一版
            </Button>
          ) : (
            <Button
              onClick={props.onCopy}
              disabled={!props.draftText || props.loading}
              size="xl"
              className="w-full"
              variant={props.copied ? "secondary" : "default"}
            >
              {props.copied ? (
                <>
                  <Check className="h-4 w-4" />
                  已复制
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  一键复制全部
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
