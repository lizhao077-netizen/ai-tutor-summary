"use client";

import { useState, useEffect, useRef } from "react";
import { Textarea } from "./ui/Textarea";

const PASSWORD_KEY = "admin_access_password";

const ALL_SUBJECTS = ["数学", "物理", "化学", "英语", "语文", "历史", "地理", "生物", "政治"];

interface Subject {
  id: number;
  subject: string;
  terms: string;
}

export default function SubjectTermsManager() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [current, setCurrent] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState("");
  const [showPasswordInput, setShowPasswordInput] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const missingSubjects = useRef<string[]>([]);

  const selected = subjects.find((s) => s.subject === current);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      setLoading(true);
      try {
        const savedPw = localStorage.getItem(PASSWORD_KEY) || "";
        if (savedPw) setPassword(savedPw);

        const res = await fetch("/api/subject-terms");
        if (!res.ok) throw new Error("加载失败");
        const data = await res.json();
        if (cancelled) return;
        const existing: Subject[] = data.subjects || [];
        const existingNames = existing.map((s) => s.subject);
        const missing = ALL_SUBJECTS.filter((s) => !existingNames.includes(s));

        if (missing.length > 0) {
          if (savedPw) {
            for (const name of missing) {
              await fetch("/api/subject-terms", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-access-password": savedPw,
                },
                body: JSON.stringify({ subject: name, terms: "" }),
              });
            }
            const res2 = await fetch("/api/subject-terms");
            const data2 = await res2.json();
            if (!cancelled) {
              setSubjects(data2.subjects || []);
              setCurrent(missing[0]);
            }
          } else {
            missingSubjects.current = missing;
            if (!cancelled) {
              setSubjects(existing);
              setCurrent(existing[0]?.subject || "");
              setShowPasswordInput(true);
            }
          }
        } else {
          if (!cancelled) {
            setSubjects(existing);
            setCurrent(existing[0]?.subject || "");
          }
        }
      } catch { /* silent */ }
      if (!cancelled) setLoading(false);
    };
    init();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createMissingSubjects = async (pw: string) => {
    if (missingSubjects.current.length === 0) return;
    const missing = [...missingSubjects.current];
    try {
      for (const name of missing) {
        await fetch("/api/subject-terms", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-access-password": pw,
          },
          body: JSON.stringify({ subject: name, terms: "" }),
        });
      }
      const res = await fetch("/api/subject-terms");
      const data = await res.json();
      setSubjects(data.subjects || []);
      setCurrent(missing[0]);
      missingSubjects.current = [];
    } catch { /* missing subject creation failed but terms viewing continues */ }
  };

  const handleTermsChange = (value: string) => {
    if (!selected) return;
    setSubjects((prev) => prev.map((s) => (s.id === selected.id ? { ...s, terms: value } : s)));
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveSubject(selected.id, value), 800);
  };

  const saveSubject = async (id: number, terms: string) => {
    const s = subjects.find((sub) => sub.id === id);
    if (!s || s.terms === terms) return;

    if (!password) {
      setShowPasswordInput(true);
      setSaveError("请先输入管理密码以保存术语");
      return;
    }

    setSaving(true);
    setSaveError("");
    try {
      const res = await fetch("/api/subject-terms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-access-password": password,
        },
        body: JSON.stringify({ id, subject: s.subject, terms }),
      });
      if (res.status === 401) {
        setSaveError("密码错误，请重新输入管理密码");
        setShowPasswordInput(true);
        setPassword("");
        localStorage.removeItem(PASSWORD_KEY);
        setSaving(false);
        return;
      }
      if (!res.ok) {
        setSaveError(`保存失败（${res.status}），请重试`);
        setSaving(false);
        return;
      }
      setSaveError("");
    } catch {
      setSaveError("网络错误，保存失败，请检查网络后重试");
    }
    setSaving(false);
  };

  const handlePasswordSubmit = () => {
    if (!password.trim()) {
      setPasswordError("请输入密码");
      return;
    }
    setPasswordError("");
    localStorage.setItem(PASSWORD_KEY, password);
    setShowPasswordInput(false);
    setSaveError("");
    createMissingSubjects(password);
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground">加载中...</div>;
  }

  return (
    <div className="space-y-3">
      {/* 密码输入 */}
      {showPasswordInput && (
        <div className="p-3 bg-blue-50 rounded-lg space-y-2">
          <p className="text-xs text-blue-700">
            {saveError || "请输入管理密码以编辑术语"}
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setPasswordError("");
              }}
              placeholder="管理密码"
              className="flex-1 py-1.5 px-3 border border-blue-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-300"
            />
            <button
              onClick={handlePasswordSubmit}
              className="px-3 py-1.5 text-sm bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
            >
              确认
            </button>
          </div>
          {passwordError && (
            <p className="text-xs text-red-500">{passwordError}</p>
          )}
        </div>
      )}

      {/* 保存错误提示（密码已提供但保存因非401原因失败时显示） */}
      {saveError && !showPasswordInput && (
        <div className="p-2 bg-red-50 text-red-500 text-xs rounded-lg">{saveError}</div>
      )}

      {/* 学科下拉 */}
      <select
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        className="w-full py-2 px-3 border border-input rounded-lg text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {ALL_SUBJECTS.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>

      {/* 术语输入 */}
      {selected && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs text-muted-foreground">{current}术语（每行一个）</label>
            {saving && <span className="text-xs text-muted-foreground">已保存</span>}
          </div>
          <Textarea
            value={selected.terms}
            onChange={(e) => handleTermsChange(e.target.value)}
            placeholder={`输入${current}相关术语，每行一个&#10;如：二次函数&#10;顶点式&#10;判别式`}
            rows={5}
          />
        </div>
      )}
    </div>
  );
}
