"use client";

import { useState } from "react";
import { Button } from "./ui/Button";
import UnderstandingFields, { type UnderstandingFieldKey } from "./UnderstandingFields";
import PerformanceChooser from "./PerformanceChooser";
import LessonDatePicker from "./LessonDatePicker";
import { type UnderstandingResult, type FocusId, type AudienceScope } from "@/lib/understanding";
import { type PerformanceSelections, type PerformanceGroupKey } from "@/lib/performance";

interface Props {
  inputSummary: string;
  lessonDate: string;
  subject: string | null;
  understanding: UnderstandingResult;
  focus: FocusId | null;
  supplement: string;
  styleLabel: string;
  performanceSelections: PerformanceSelections;
  performanceCustom: string;
  isTranscript?: boolean;
  onFieldChange: (field: UnderstandingFieldKey, value: string) => void;
  onFocusChange: (value: FocusId | null) => void;
  onSupplementChange: (value: string) => void;
  onPerformanceSelect: (group: PerformanceGroupKey, label: string | null) => void;
  onPerformanceCustom: (value: string) => void;
  onAudienceChange: (value: AudienceScope) => void;
  onLessonDateChange: (value: string) => void;
  onEditOriginal: () => void;
  onStyleChange: () => void;
  onSubmit: () => void;
}

/** State B：阿力理解到 — 事实核对确认。轻量标题、紧凑原始记录摘要、五行就地编辑、课堂表现选择、补充说明与写法状态行。 */
export default function UnderstandingView(props: Props) {
  const [supplementOpen, setSupplementOpen] = useState(false);

  return (
    <section className="px-4 pb-28">
      <h2 className="text-sm font-semibold">阿力理解到</h2>
      {props.isTranscript && (
        <p className="mt-1 text-xs text-muted-foreground">根据课堂转写整理</p>
      )}

      <LessonDatePicker
        value={props.lessonDate}
        onChange={props.onLessonDateChange}
        subject={props.subject}
        compact
        className="mt-2"
      />

      {/* 原始记录紧凑摘要 + 修改 */}
      <div className="mt-2 flex items-start justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2">
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{props.inputSummary}</p>
        <button type="button" onClick={props.onEditOriginal} className="shrink-0 text-xs text-primary">
          修改
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">这份反馈写给</span>
        <div className="flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="选择授课形式">
          {(["individual", "group"] as const).map((value) => {
            const selected = (props.understanding.audience ?? "individual") === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => props.onAudienceChange(value)}
                className={`min-w-16 rounded-md px-3 py-1.5 text-xs transition-colors ${selected ? "bg-white font-medium text-primary shadow-sm" : "text-muted-foreground"}`}
              >
                {value === "individual" ? "一对一" : "班课"}
              </button>
            );
          })}
        </div>
      </div>

      {/* 五个理解字段 */}
      <UnderstandingFields
        understanding={props.understanding}
        focus={props.focus}
        onChange={props.onFieldChange}
        onFocusChange={props.onFocusChange}
        showPerformance={false}
      />

      {/* 课堂表现选择器 */}
      <PerformanceChooser
        note={props.understanding.performanceNote ?? ""}
        tags={props.understanding.performanceTags}
        selections={props.performanceSelections}
        custom={props.performanceCustom}
        onNoteChange={(value) => props.onFieldChange("performanceNote", value)}
        onSelect={props.onPerformanceSelect}
        onCustom={props.onPerformanceCustom}
      />

      {/* 补充更多（低强调） */}
      <div className="mt-1">
        <button
          type="button"
          onClick={() => setSupplementOpen((o) => !o)}
          className="text-xs text-muted-foreground"
        >
          ＋ 补充更多
        </button>
        {supplementOpen && (
          <textarea
            value={props.supplement}
            onChange={(e) => props.onSupplementChange(e.target.value)}
            placeholder="还有想补充的课堂细节…"
            maxLength={300}
            rows={2}
            className="mt-1.5 w-full resize-none rounded-lg border border-input px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
        )}
      </div>

      {/* 已选写法状态行（无卡片/箭头/分隔线） */}
      {props.styleLabel && (
        <div className="mt-3 flex items-center gap-3 text-[13px]">
          <span className="text-muted-foreground">写法　{props.styleLabel}</span>
          <button type="button" onClick={props.onStyleChange} className="text-primary">
            更换
          </button>
        </div>
      )}

      {/* 主按钮：写给家长 */}
      <div className="fixed bottom-0 left-0 right-0 border-t border-border bg-white px-4 py-4">
        <div className="mx-auto max-w-2xl">
          <Button onClick={props.onSubmit} size="xl" className="w-full">
            写给家长
          </Button>
        </div>
      </div>
    </section>
  );
}
