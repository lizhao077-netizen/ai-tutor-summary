"use client";

import { useEffect, useState } from "react";

type CodeRow = {
  id: string;
  kind: "credits" | "days";
  value: number;
  remaining: number;
  note: string;
  activatedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
};

export default function CreditCodesPanel({ password }: { password: string }) {
  const [enabled, setEnabled] = useState(false);
  const [rows, setRows] = useState<CodeRow[]>([]);
  const [kind, setKind] = useState<"credits" | "days">("credits");
  const [value, setValue] = useState(10);
  const [count, setCount] = useState(1);
  const [note, setNote] = useState("");
  const [created, setCreated] = useState<string[]>([]);
  const [createdGrant, setCreatedGrant] = useState<{ kind: "credits" | "days"; value: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    const response = await fetch("/api/admin/codes", {
      headers: { "x-access-password": password },
      cache: "no-store",
    });
    if (!response.ok) throw new Error("卡密列表暂时不可用");
    const result = await response.json();
    setEnabled(result.enabled === true);
    setRows(result.codes);
  };

  useEffect(() => {
    load().catch((cause) => setError(cause instanceof Error ? cause.message : "读取失败"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [password]);

  const create = async () => {
    setBusy(true);
    setError("");
    setCreated([]);
    try {
      const response = await fetch("/api/admin/codes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-access-password": password },
        body: JSON.stringify({ kind, value, count, note }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "生成失败");
      setCreated(result.codes);
      setCreatedGrant({ kind, value });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "生成失败");
    } finally {
      setBusy(false);
    }
  };

  const copyCreated = async () => {
    try {
      await navigator.clipboard.writeText(created.join("\n"));
    } catch {
      setError("复制失败，请手动选中卡密复制");
    }
  };

  const copyForTeacher = async (code: string) => {
    const grant = createdGrant;
    if (!grant) return;
    const benefit = grant.kind === "credits" ? `${grant.value} 次反馈生成` : `${grant.value} 天使用期（首次兑换开始计算）`;
    try {
      await navigator.clipboard.writeText(`课后反馈助手卡密：${code}\n可用额度：${benefit}\n打开 https://aikehou.top，点击首页的卡密入口兑换。卡密可在网页和小程序共用，请妥善保管。`);
    } catch {
      setError("复制失败，请手动选中卡密复制");
    }
  };

  return (
    <div className="space-y-6 text-sm">
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-gray-900">生成卡密</h2>
        {!enabled && <p role="status" className="text-amber-700">计费尚未启用，暂不能生成可兑换的卡密。</p>}
        <div className="flex gap-2">
          <button type="button" onClick={() => setKind("credits")}
            className={`px-3 py-2 border rounded ${kind === "credits" ? "border-green-600 text-green-700" : "border-gray-200"}`}>次数卡</button>
          <button type="button" onClick={() => setKind("days")}
            className={`px-3 py-2 border rounded ${kind === "days" ? "border-green-600 text-green-700" : "border-gray-200"}`}>天数卡</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-gray-600">{kind === "credits" ? "可生成次数" : "有效天数"}
            <input type="number" min="1" max="3650" value={value} onChange={(event) => setValue(Number(event.target.value))}
              className="block w-full border border-gray-200 rounded px-3 py-2 text-gray-900" />
          </label>
          <label className="space-y-1 text-gray-600">生成张数
            <input type="number" min="1" max="100" value={count} onChange={(event) => setCount(Number(event.target.value))}
              className="block w-full border border-gray-200 rounded px-3 py-2 text-gray-900" />
          </label>
        </div>
        <label className="block space-y-1 text-gray-600">批次备注
          <input value={note} maxLength={120} onChange={(event) => setNote(event.target.value)}
            className="block w-full border border-gray-200 rounded px-3 py-2 text-gray-900" />
        </label>
        <button type="button" disabled={!enabled || busy || !Number.isInteger(count) || count < 1 || count > 100 || !Number.isInteger(value) || value < 1 || value > 3650}
          onClick={create} className="px-4 py-2 bg-green-700 text-white rounded disabled:opacity-50">
          {busy ? "生成中..." : "生成卡密"}
        </button>
      </div>

      {error && <p role="alert" className="text-red-600">{error}</p>}
      {created.length > 0 && (
        <div className="border border-amber-300 bg-amber-50 p-3 space-y-2">
          <p className="font-medium">本批卡密只在这里显示一次，请妥善保管。</p>
          <div className="max-h-64 overflow-y-auto divide-y divide-amber-200">
            {created.map((code) => (
              <div key={code} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <code className="break-all text-xs">{code}</code>
                <button type="button" onClick={() => copyForTeacher(code)} className="text-green-700 font-medium">复制给老师</button>
              </div>
            ))}
          </div>
          <button type="button" onClick={copyCreated} className="text-green-700 font-medium">复制本批卡密</button>
        </div>
      )}

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-gray-900">最近卡密</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[500px] text-left text-xs">
            <thead><tr className="border-b text-gray-500"><th className="py-2">编号</th><th>类型</th><th>面值</th><th>剩余</th><th>状态</th><th>备注</th></tr></thead>
            <tbody>{rows.map((row) => (
              <tr key={row.id} className="border-b border-gray-100">
                <td className="py-2 font-mono">{row.id}</td>
                <td>{row.kind === "credits" ? "次数" : "天数"}</td>
                <td>{row.value}</td>
                <td>{row.kind === "credits" ? row.remaining : "-"}</td>
                <td>{!row.activatedAt ? "未激活" : row.expiresAt ? (new Date(row.expiresAt) > new Date() ? "有效" : "已过期") : "已激活"}</td>
                <td>{row.note}</td>
              </tr>
            ))}</tbody>
          </table>
          {rows.length === 0 && <p className="py-6 text-gray-400">暂无卡密</p>}
        </div>
      </div>
    </div>
  );
}
