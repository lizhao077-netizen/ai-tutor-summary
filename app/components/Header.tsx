"use client";

import { Settings, ChevronLeft } from "lucide-react";
import { Button } from "./ui/Button";

interface Props {
  onSettingsClick: () => void;
  showBack?: boolean;
  onBack?: () => void;
}

export default function Header({ onSettingsClick, showBack, onBack }: Props) {
  return (
    <header className="grid h-16 grid-cols-[40px_1fr_40px] items-center border-b border-border/50 px-4">
      <div>
        {showBack && (
          <Button variant="ghost" size="icon" onClick={onBack} aria-label="返回首页">
            <ChevronLeft className="h-6 w-6" />
          </Button>
        )}
      </div>
      <h1 className="text-center text-xl font-semibold tracking-normal">阿力课后反馈</h1>
      <div>
        {!showBack && (
        <Button
          variant="ghost"
          size="icon"
          onClick={onSettingsClick}
          aria-label="设置"
        >
          <Settings className="h-5 w-5" />
        </Button>
        )}
      </div>
    </header>
  );
}
