"use client";

import { useEffect, useState } from "react";

interface FeedbackItem {
  id: number;
  createdAt: string;
  message: string;
  contact: string | null;
  page: string | null;
  clientId: string | null;
  source: string | null;
}

export default function AdminFeedback({ password }: { password: string }) {
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<number | null>(null);

  const remove = async (id: number) => {
    setDeleting(id);
    try {
      const res = await fetch(`/api/admin/feedback?id=${id}`, {
        method: "DELETE",
        headers: { "x-access-password": password },
      });
      if (!res.ok) throw new Error("删除失败");
      setItems((prev) => (prev ? prev.filter((item) => item.id !== id) : prev));
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/feedback", { headers: { "x-access-password": password } })
      .then((res) => res.json().then((body) => ({ ok: res.ok, body })))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (!ok) throw new Error(body?.error || "读取失败");
        setItems(body.items || []);
      })
      .catch((e) => !cancelled && setError(e.message || "读取失败"));
    return () => { cancelled = true; };
  }, [password]);

  if (error) return <div className="p-3 bg-red-50 text-red-500 rounded-xl text-sm">{error}</div>;
  if (!items) return <div className="text-center text-gray-300 py-12">加载中...</div>;
  if (items.length === 0) return <div className="text-center text-gray-300 py-12">还没有人提意见</div>;

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-400">共 {items.length} 条，最新在上。留了联系方式的需要回复。</p>
      {items.map((item) => (
        <div key={item.id} className="rounded-xl border border-gray-100 p-3">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{new Date(item.createdAt).toLocaleString("zh-CN")}</span>
            <span className="flex items-center gap-2">
              <span>
                {item.page ? `${item.page} · ` : ""}
                {item.source || "web"}
              </span>
              <button
                type="button"
                onClick={() => remove(item.id)}
                disabled={deleting === item.id}
                className="text-gray-300 underline-offset-2 hover:text-red-500 hover:underline disabled:opacity-50"
              >
                {deleting === item.id ? "删除中" : "删除"}
              </button>
            </span>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-800">{item.message}</p>
          {item.contact && (
            <p className="mt-2 text-xs text-gray-600">
              联系方式：<span className="font-medium">{item.contact}</span>
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
