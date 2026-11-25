"use client";

import { ChevronLeft } from "lucide-react";
import SettingsPanel from "./SettingsPanel";
import SubjectTermsManager from "./SubjectTermsManager";
import { Textarea } from "./ui/Textarea";
import { Button } from "./ui/Button";

interface Props {
  studentNames: string;
  onStudentNamesChange: (v: string) => void;
  contentConsent: boolean;
  onContentConsentChange: (v: boolean) => void;
  onBack: () => void;
}

export default function SettingsPage({
  studentNames,
  onStudentNamesChange,
  contentConsent,
  onContentConsentChange,
  onBack,
}: Props) {

  return (
    <div className="pb-24 space-y-4">
      {/* 返回按钮 */}
      <div className="px-4">
        <Button variant="secondary" size="lg" onClick={onBack}>
          <ChevronLeft className="h-5 w-5" />
          返回首页
        </Button>
      </div>

      {/* 学生信息管理 */}
      <SettingsPanel
        title="学生信息管理"
        description="设置学生姓名，将在语音修正时自动识别"
      >
        <div>
          <label className="block text-xs text-muted-foreground mb-1.5">
            学生姓名（每行一个）
          </label>
          <Textarea
            value={studentNames}
            onChange={(e) => onStudentNamesChange(e.target.value)}
            placeholder="张三&#10;李四"
            rows={3}
          />
        </div>
      </SettingsPanel>

      {/* 学科术语 */}
      <SettingsPanel
        title="术语识别增强"
        description="按学科分类管理术语，将在语音修正时自动识别"
      >
        <SubjectTermsManager />
      </SettingsPanel>

      {/* 内容改进偏好 */}
      <SettingsPanel
        title="帮助改进反馈质量"
        description="保存生成稿和最终修改稿，用于优化反馈表达。关闭后不影响生成和复制。"
      >
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">{contentConsent ? "已开启" : "已关闭"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={contentConsent}
            onClick={() => onContentConsentChange(!contentConsent)}
            className={`relative h-6 w-11 rounded-full transition-colors ${contentConsent ? "bg-primary" : "bg-muted"}`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${contentConsent ? "left-[22px]" : "left-0.5"}`}
            />
          </button>
        </div>
      </SettingsPanel>

      {/* 历史记录（占位） */}
      <SettingsPanel
        title="历史记录"
        description="查看之前生成的课后反馈"
      >
        <p className="text-sm text-muted-foreground">即将上线</p>
      </SettingsPanel>

    </div>
  );
}
