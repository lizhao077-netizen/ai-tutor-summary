"use client";

import { Textarea } from "./ui/Textarea";

interface Props {
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  onLimitExceeded?: () => void;
}

export default function InputArea({ value, onChange, maxLength, onLimitExceeded }: Props) {
  return (
    <>
      <Textarea
        value={value}
        onChange={(e) => {
          const nextValue = e.target.value;
          if (nextValue.length > maxLength) onLimitExceeded?.();
          onChange(nextValue.slice(0, maxLength));
        }}
        placeholder={
          "今天这节课怎么样？随便说就行，比如讲了什么、课堂表现怎么样、留了什么作业……"
        }
        rows={6}
        className="h-[190px] min-h-[170px] resize-none overflow-y-auto overscroll-contain border-0 px-1 text-base leading-[1.8] shadow-none focus-visible:ring-0"
      />
    </>
  );
}
