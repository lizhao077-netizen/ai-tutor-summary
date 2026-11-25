"use client";

import { Mic, MicOff, Pencil } from "lucide-react";
import { Button } from "./ui/Button";

interface Props {
  isRecording: boolean;
  correcting: boolean;
  hasInput: boolean;
  onVoiceStart: () => void;
  onVoiceStop: () => void;
  onCorrect: () => void;
}

export default function VoiceAIButtons({
  isRecording,
  correcting,
  hasInput,
  onVoiceStart,
  onVoiceStop,
  onCorrect,
}: Props) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      {/* 语音输入 */}
      <Button
        type="button"
        variant={isRecording ? "destructive" : "ghost"}
        size="sm"
        onClick={isRecording ? onVoiceStop : onVoiceStart}
        className="gap-2 px-2 text-sm text-foreground hover:bg-transparent"
      >
        {isRecording ? (
          <MicOff className="h-3.5 w-3.5 animate-gentle-pulse" />
        ) : (
          <Mic className="h-3.5 w-3.5" />
        )}
        {isRecording ? "停止录音" : "语音说一说"}
      </Button>

      {/* 语音修正 */}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onCorrect}
        disabled={!hasInput || correcting}
        className="gap-1.5 px-2 text-muted-foreground hover:bg-transparent"
      >
        <Pencil className={`h-3.5 w-3.5 ${correcting ? "animate-gentle-pulse" : ""}`} />
        {correcting ? "修正中" : "修正"}
      </Button>
    </div>
  );
}
