"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatFeedbackDate, getTodayDateString, normalizeFeedbackSubject } from "@/lib/feedback-date";

interface Props {
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
  subject?: string | null;
  className?: string;
}

export default function LessonDatePicker({ value, onChange, compact = false, subject, className }: Props) {
  const isToday = value === getTodayDateString();
  const safeSubject = normalizeFeedbackSubject(subject);
  const handleInput = (nextValue: string) => {
    if (nextValue && nextValue !== value) onChange(nextValue);
  };

  return (
    <label
      className={cn(
        "relative flex cursor-pointer items-center text-sm",
        compact
          ? "gap-2 py-1 text-muted-foreground"
          : "h-11 gap-2 rounded-lg border border-border/70 bg-white px-3",
        className,
      )}
    >
      <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className={compact ? "text-xs" : "text-sm text-muted-foreground"}>上课日期</span>
      {safeSubject && (
        <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{safeSubject}</span>
      )}
      <span className="ml-auto font-medium text-foreground">{formatFeedbackDate(value)}</span>
      {isToday && <span className="text-xs text-muted-foreground">今天</span>}
      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      <input
        type="date"
        value={value}
        onChange={(event) => handleInput(event.target.value)}
        onInput={(event) => handleInput(event.currentTarget.value)}
        aria-label="选择上课日期"
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
}
