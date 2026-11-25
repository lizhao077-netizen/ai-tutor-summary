"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  PERFORMANCE_GROUPS,
  PERFORMANCE_COMMON_GROUP_COUNT,
  type PerformanceSelections,
  type PerformanceGroupKey,
} from "@/lib/performance";

interface Props {
  note: string;
  tags: string[];
  selections: PerformanceSelections;
  custom: string;
  onNoteChange: (value: string) => void;
  onSelect: (group: PerformanceGroupKey, label: string | null) => void;
  onCustom: (value: string) => void;
}

/**
 * 轻量课堂表现选择器：按语义分组、同组单选、跨组可组合；默认只展示常见子集，
 * 「更多」展开其余分组。已选选项用浅绿描边/背景，不占大面积、不像表单。
 */
export default function PerformanceChooser({ note, tags, selections, custom, onNoteChange, onSelect, onCustom }: Props) {
  const [expanded, setExpanded] = useState(false);
  const commonGroups = PERFORMANCE_GROUPS.slice(0, PERFORMANCE_COMMON_GROUP_COUNT);
  const advancedGroups = PERFORMANCE_GROUPS.slice(PERFORMANCE_COMMON_GROUP_COUNT);

  return (
    <div className="mt-2 border-t border-border/60 pt-2">
      <div className="mb-1 text-xs text-muted-foreground">课堂表现</div>
      <input
        value={note}
        onChange={(e) => onNoteChange(e.target.value)}
        placeholder="未提及，可直接修改"
        maxLength={300}
        className="w-full border-0 bg-transparent p-0 text-sm focus:outline-none placeholder:text-muted-foreground/60"
      />
      {tags.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {tags.map((tag) => (
            <span key={tag} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 py-2">
        {commonGroups.flatMap((group) => group.options.map((opt) => {
          const active = selections[group.key] === opt.label;
          return (
            <button
              key={`${group.key}-${opt.label}`}
              type="button"
              onClick={() => onSelect(group.key, active ? null : opt.label)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs transition-colors",
                active
                  ? "border-teal-300 bg-teal-50/70 text-teal-700"
                  : "border-border bg-white text-muted-foreground hover:border-gray-300",
              )}
            >
              {opt.label}
            </button>
          );
        }))}
      </div>

      {expanded && advancedGroups.map((group) => (
        <div key={group.key} className="py-1.5">
          <div className="mb-1 text-xs text-muted-foreground/80">{group.label}</div>
          <div className="flex flex-wrap gap-1.5">
            {group.options.map((opt) => {
              const active = selections[group.key] === opt.label;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onSelect(group.key, active ? null : opt.label)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs transition-colors",
                    active
                      ? "border-teal-300 bg-teal-50/70 text-teal-700"
                      : "border-border bg-white text-muted-foreground hover:border-gray-300",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <button type="button" onClick={() => setExpanded((o) => !o)} className="mt-1 text-xs text-muted-foreground">
        {expanded ? "收起" : "更多"}
      </button>

      <input
        value={custom}
        onChange={(e) => onCustom(e.target.value)}
        placeholder="其他课堂表现（可选）"
        maxLength={200}
        className="mt-2 w-full rounded-lg border border-input px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
      />
    </div>
  );
}
