"use client";

import { useEffect, useState } from "react";
import { Copy, Ticket, X } from "lucide-react";
import { fetchCreditStatus, redeemCreditCode, type CreditStatusResponse } from "@/lib/credit-client";

interface Props {
  forceOpen: boolean;
  onClose: () => void;
  refreshKey: number;
}

export default function CreditPanel({ forceOpen, onClose, refreshKey }: Props) {
  const [status, setStatus] = useState<CreditStatusResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedContact, setCopiedContact] = useState(false);
  const contactWechat = "thuzl011659";

  useEffect(() => {
    fetchCreditStatus().then(setStatus).catch(() => {});
  }, [refreshKey]);

  useEffect(() => { if (forceOpen) setOpen(true); }, [forceOpen]);

  if (!status?.enabled && !forceOpen) return null;
  const card = status?.card;
  const free = status?.freeCredits ?? 0;
  const trialDays = status?.trialDaysLeft ?? 0;
  const exhausted = status?.enabled && !card?.active && free === 0 && trialDays === 0;
  const label = trialDays > 0
    ? `试用中 · 还剩 ${trialDays} 天`
    : card?.kind === "days" && card.active
      ? `有效至 ${new Date(card.expiresAt!).toLocaleDateString("zh-CN")}`
      : card?.kind === "credits" && card.active
        // 免费额度优先扣，两种余额并存时都显示，避免看起来像在扣卡
        ? (free > 0 ? `免费剩余 ${free} 次 · 卡密剩余 ${card.remaining} 次` : `卡密剩余 ${card.remaining} 次`)
        : `免费剩余 ${free} 次`;

  const close = () => { setOpen(false); setError(""); setCopiedContact(false); onClose(); };
  const copyContact = async () => {
    try {
      await navigator.clipboard.writeText(contactWechat);
      setCopiedContact(true);
    } catch {
      setError("复制失败，请手动复制下方微信号");
    }
  };
  const redeem = async () => {
    if (!code.trim()) { setError("请输入卡密"); return; }
    setBusy(true);
    setError("");
    try {
      setStatus(await redeemCreditCode(code));
      setCode("");
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "兑换失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mx-5 mt-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 font-medium text-primary">
          <Ticket className="h-4 w-4" />{exhausted ? "获取卡密" : "兑换卡密"}
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/35 sm:items-center sm:justify-center" onClick={close}>
          <div className="w-full rounded-t-lg bg-white p-5 sm:max-w-sm sm:rounded-lg" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="兑换卡密">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{exhausted ? "获取或兑换卡密" : "兑换卡密"}</h2>
              <button type="button" onClick={close} aria-label="关闭"><X className="h-5 w-5" /></button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">没有卡密？加微信联系我获取。卡密可在网页和小程序共用，请妥善保存。</p>
            <div className="mt-4 flex items-center justify-between gap-3 border-b border-gray-100 pb-4">
              <span className="min-w-0 break-all font-medium">微信号：{contactWechat}</span>
              <button type="button" onClick={copyContact} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary">
                <Copy className="h-4 w-4" />{copiedContact ? "已复制" : "复制微信号"}
              </button>
            </div>
            <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="输入卡密" autoComplete="off" className="mt-4 h-11 w-full rounded-md border border-input px-3 text-sm" />
            {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
            <button type="button" disabled={busy} onClick={redeem} className="mt-4 h-11 w-full rounded-md bg-primary font-medium text-primary-foreground disabled:opacity-50">
              {busy ? "正在兑换..." : "确认兑换"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
