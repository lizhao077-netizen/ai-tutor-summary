"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCUS_LABELS, type FocusId } from "@/lib/understanding";

interface Props {
  value: FocusId | null;
  onChange: (value: FocusId | null) => void;
}

const OPTIONS: { id: FocusId | null; label: string }[] = [
  { id: null, label: "按实际内容写" },
  { id: "daily", label: "日常课堂" },
  { id: "exam", label: "试卷与错题" },
  { id: "progress", label: "近期进步" },
  { id: "communication", label: "重点沟通" },
];

/** 紧凑的反馈重点选择器：默认「按实际内容写」，轻量下拉，不占大面积。 */
export default function FocusPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const currentLabel = value ? FOCUS_LABELS[value] : "按实际内容写";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 text-sm text-foreground"
      >
        <span className={cn(value ? "text-primary font-medium" : "text-muted-foreground")}>
          {currentLabel}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>

      {open && (
        <>
          {/* 透明遮罩：点击外部关闭 */}
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 w-40 rounded-xl border border-border bg-white p-1 shadow-md">
            {OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={cn(
                  "w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-accent",
                  value === opt.id && "text-primary font-medium",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
