"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "./ui/Button";
import { getInstallationId } from "@/lib/identity";

const MAX = 600;

interface Props {
  open: boolean;
  onClose: () => void;
  page?: "home" | "result" | "settings";
}

export default function FeedbackSheet({ open, onClose, page = "home" }: Props) {
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  if (!open) return null;

  const close = () => {
    onClose();
    // 关闭后复位，下次打开是干净的（成功提示保留一次即可）
    setTimeout(() => {
      setMessage("");
      setContact("");
      setError("");
      setDone(false);
      setSending(false);
    }, 200);
  };

  const submit = async () => {
    const text = message.trim();
    if (text.length < 2) {
      setError("再多写几个字吧");
      return;
    }
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-client-id": getInstallationId() },
        body: JSON.stringify({ message: text, contact: contact.trim(), page }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "没能发出去，稍后再试一次");
        setSending(false);
        return;
      }
      setDone(true);
    } catch {
      setError("网络不太稳，稍后再试一次");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/35" role="presentation" onClick={close}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-title"
        className="w-full rounded-t-lg bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto max-w-2xl">
          <div className="flex items-center justify-between">
            <h2 id="feedback-title" className="text-base font-semibold">提个意见</h2>
            <button type="button" onClick={close} className="p-1 text-muted-foreground" aria-label="关闭">
              <X className="h-5 w-5" />
            </button>
          </div>

          {done ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium">收到了，谢谢你</p>
              <p className="mt-2 text-xs text-muted-foreground">我会看每一条，能改的都会改。</p>
              <Button type="button" onClick={close} size="xl" className="mt-6 w-full">知道了</Button>
            </div>
          ) : (
            <>
              <p className="mt-2 text-xs text-muted-foreground">
                哪里用着别扭、少了什么、哪里写错了，都可以说。
              </p>

              <textarea
                value={message}
                onChange={(e) => { setMessage(e.target.value.slice(0, MAX)); setError(""); }}
                rows={5}
                placeholder="比如：改完之后还要再点一次才能复制，有点麻烦。"
                className="mt-4 w-full resize-none rounded-lg border border-input bg-background px-3 py-2.5 text-sm leading-6 outline-none focus:border-foreground/30"
              />
              <div className="mt-1 text-right text-xs text-muted-foreground">{message.length}/{MAX}</div>

              <input
                value={contact}
                onChange={(e) => setContact(e.target.value.slice(0, 60))}
                placeholder="想让我回复你？留个微信或手机号（选填）"
                className="mt-3 w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-foreground/30"
              />

              {error && <p className="mt-2 text-xs text-red-500">{error}</p>}

              <Button
                type="button"
                onClick={submit}
                disabled={sending || message.trim().length < 2}
                size="xl"
                className="mt-4 w-full"
              >
                {sending ? "正在发送…" : "发送"}
              </Button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
