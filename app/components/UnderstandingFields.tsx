"use client";

import FocusPicker from "./FocusPicker";
import { type UnderstandingResult, type FocusId } from "@/lib/understanding";

export type UnderstandingFieldKey = "classContent" | "performanceNote" | "homework" | "nextClass";

interface Props {
  understanding: UnderstandingResult;
  focus: FocusId | null;
  onChange: (field: UnderstandingFieldKey, value: string) => void;
  onFocusChange: (value: FocusId | null) => void;
  showPerformance?: boolean;
}

/**
 * 五个理解字段的轻量就地编辑：直接的行、淡分隔线，无大卡片/无五张独立卡片。
 * 没有从课堂记录中提取到的事实行直接隐藏，避免让老师逐项检查「未提及」。
 */
export default function UnderstandingFields({ understanding, focus, onChange, onFocusChange, showPerformance = true }: Props) {
  const classText = understanding.classContent.join("\n");

  return (
    <div className="divide-y divide-border/60">
      {/* 今天讲了 */}
      {classText && (
        <div className="py-2.5">
          <div className="mb-1 text-xs text-muted-foreground">今天讲了</div>
          <textarea
            value={classText}
            onChange={(e) => onChange("classContent", e.target.value)}
            rows={Math.max(2, classText.split("\n").length)}
            className="w-full resize-none border-0 bg-transparent p-0 text-sm leading-relaxed focus:outline-none"
          />
        </div>
      )}

      {showPerformance && (!!understanding.performanceNote || understanding.performanceTags.length > 0) && (
        <div className="py-2.5">
          <div className="mb-1 text-xs text-muted-foreground">课堂表现</div>
          <input
            value={understanding.performanceNote ?? ""}
            onChange={(e) => onChange("performanceNote", e.target.value)}
            maxLength={300}
            className="w-full border-0 bg-transparent p-0 text-sm focus:outline-none"
          />
          {understanding.performanceTags.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {understanding.performanceTags.map((tag) => (
                <span key={tag} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 作业安排 */}
      {understanding.homework && (
        <div className="py-2.5">
          <div className="mb-1 text-xs text-muted-foreground">作业安排</div>
          <input
            value={understanding.homework}
            onChange={(e) => onChange("homework", e.target.value)}
            maxLength={300}
            className="w-full border-0 bg-transparent p-0 text-sm focus:outline-none"
          />
        </div>
      )}

      {/* 下节课 */}
      {understanding.nextClass && (
        <div className="py-2.5">
          <div className="mb-1 text-xs text-muted-foreground">下节课</div>
          <input
            value={understanding.nextClass}
            onChange={(e) => onChange("nextClass", e.target.value)}
            maxLength={200}
            className="w-full border-0 bg-transparent p-0 text-sm focus:outline-none"
          />
        </div>
      )}

      {/* 反馈重点 */}
      <div className="flex items-center justify-between py-2.5">
        <div className="text-xs text-muted-foreground">反馈重点</div>
        <FocusPicker value={focus} onChange={onFocusChange} />
      </div>
    </div>
  );
}
