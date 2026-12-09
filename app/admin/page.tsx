"use client";

import { useState, useEffect } from "react";
import AdminStats from "../components/AdminStats";
import AdminRecords from "../components/AdminRecords";
import CreditCodesPanel from "../components/CreditCodesPanel";
import AdminFeedback from "../components/AdminFeedback";
import PasswordGate from "../components/PasswordGate";

interface StatsData {
  genCount: number;
  copyCount: number;
  directCopyCount: number;
  copyRate: number;
  directCopyRate: number;
  avgIterations: number;
  avgGenMs: number;
  actionCounts: Record<string, number>;
  voiceCount: number;
  correctCount: number;
}

type Tab = "overview" | "records" | "codes" | "feedback";

const PASSWORD_KEY = "admin_access_password";

export default function AdminPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [data, setData] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("overview");

  // 从 localStorage 恢复密码
  useEffect(() => {
    const saved = localStorage.getItem(PASSWORD_KEY);
    if (saved) {
      setPassword(saved);
      setAuthenticated(true);
    }
  }, []);

  const handleLogin = () => {
    if (!password.trim()) {
      setPasswordError("请输入密码");
      return;
    }
    // 通过尝试请求验证密码
    setPasswordError("");
    setAuthenticated(true);
  };

  const fetchStats = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/stats", {
        headers: { "x-access-password": password },
      });
      if (res.status === 401) {
        setAuthenticated(false);
        localStorage.removeItem(PASSWORD_KEY);
        setPasswordError("密码错误，请重新输入");
        setLoading(false);
        return;
      }
      if (!res.ok) throw new Error("获取数据失败");
      const json = await res.json();
      setData(json);
      localStorage.setItem(PASSWORD_KEY, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "未知错误");
    }
    setLoading(false);
  };

  useEffect(() => {
    if (authenticated) {
      fetchStats();
      const timer = setInterval(() => fetchStats(), 30000);
      return () => clearInterval(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated]);

  if (!authenticated) {
    return (
      <PasswordGate
        password={password}
        onPasswordChange={(v) => {
          setPassword(v);
          setPasswordError("");
        }}
        onSubmit={handleLogin}
      />
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-2xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-bold">数据后台</h1>
            <p className="text-xs text-gray-400 mt-0.5">
              {tab === "overview" ? "今日数据概览（30 秒自动刷新）" : tab === "records" ? "详细生成记录" : tab === "codes" ? "卡密管理" : "用户意见"}
            </p>
          </div>
          {tab === "overview" && (
            <button
              onClick={() => fetchStats()}
              className="px-3 py-1.5 text-sm text-gray-400 hover:text-gray-600 hover:bg-gray-50 rounded-lg transition-colors"
            >
              {loading ? "刷新中..." : "刷新"}
            </button>
          )}
        </div>

        {/* 标签页切换 */}
        <div className="flex gap-1 mb-4 bg-gray-100 rounded-lg p-1">
          <button
            onClick={() => setTab("overview")}
            className={`flex-1 py-2 text-sm rounded-md transition-colors ${
              tab === "overview"
                ? "bg-white text-gray-800 shadow-sm"
                : "text-gray-400 hover:text-gray-600"
            }`}
          >
            数据概览
          </button>
          <button
            onClick={() => setTab("records")}
            className={`flex-1 py-2 text-sm rounded-md transition-colors ${
              tab === "records"
                ? "bg-white text-gray-800 shadow-sm"
                : "text-gray-400 hover:text-gray-600"
            }`}
          >
            详细记录
          </button>
          <button
            onClick={() => setTab("codes")}
            className={`flex-1 py-2 text-sm rounded-md transition-colors ${
              tab === "codes"
                ? "bg-white text-gray-800 shadow-sm"
                : "text-gray-400 hover:text-gray-600"
            }`}
          >
            卡密管理
          </button>
          <button
            onClick={() => setTab("feedback")}
            className={`flex-1 py-2 text-sm rounded-md transition-colors ${
              tab === "feedback"
                ? "bg-white text-gray-800 shadow-sm"
                : "text-gray-400 hover:text-gray-600"
            }`}
          >
            意见
          </button>
        </div>

        {passwordError && (
          <div className="mb-4 p-3 bg-red-50 text-red-500 rounded-xl text-sm">{passwordError}</div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-500 rounded-xl text-sm">{error}</div>
        )}

        {tab === "overview" ? (
          data ? (
            <AdminStats data={data} />
          ) : loading ? (
            <div className="text-center text-gray-300 py-12">加载中...</div>
          ) : null
        ) : tab === "records" ? (
          <AdminRecords password={password} />
        ) : tab === "codes" ? (
          <CreditCodesPanel password={password} />
        ) : (
          <AdminFeedback password={password} />
        )}
      </div>
    </div>
  );
}
