"use client";

import { X } from "lucide-react";
import { Button } from "./ui/Button";

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function TranscriptHelpSheet({ open, onClose }: Props) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/35" role="presentation" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="transcript-help-title"
        className="w-full rounded-t-lg bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto max-w-2xl">
          <div className="flex items-center justify-between">
            <h2 id="transcript-help-title" className="text-base font-semibold">怎么获取课堂转写？</h2>
            <button type="button" onClick={onClose} className="p-1 text-muted-foreground" aria-label="关闭">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-5 space-y-5 text-sm leading-6">
            <div>
              <h3 className="font-medium">先看看手机录音机</h3>
              <p className="mt-1 text-muted-foreground">
                很多手机自带的录音机支持转文字。上课时录音，下课后生成文字，再复制全文粘贴到这里。
              </p>
            </div>
            <div>
              <h3 className="font-medium">也可以使用其他转写工具</h3>
              <ol className="mt-1 space-y-1 text-muted-foreground">
                <li>1. 使用飞书妙记等工具开始录音</li>
                <li>2. 下课后生成课堂转写</li>
                <li>3. 复制全文，回到阿力粘贴</li>
              </ol>
              <p className="mt-2 text-xs text-muted-foreground">讯飞听见等其他转写工具也可以。</p>
            </div>
          </div>

          <Button type="button" onClick={onClose} size="xl" className="mt-6 w-full">知道了</Button>
        </div>
      </section>
    </div>
  );
}
