"use client";

import { Loader2 } from "lucide-react";
import { Button } from "./ui/Button";

interface Props {
  loading: boolean;
  disabled: boolean;
  onClick: () => void;
  loadingLabel?: string;
  label?: string;
}

export default function GenerateButton({ loading, disabled, onClick, loadingLabel = "正在理解...", label = "帮我整理" }: Props) {
  return (
    <>
      <div aria-hidden="true" className="h-[calc(7.5rem+env(safe-area-inset-bottom))]" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-white/95 px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-sm">
        <div className="mx-auto max-w-2xl">
        <Button
          onClick={onClick}
          disabled={disabled}
          size="xl"
          className="w-full rounded-lg text-lg font-semibold shadow-none"
        >
          {loading ? (
            <>
              <Loader2 className="animate-spin" />
              {loadingLabel}
            </>
          ) : (
            label
          )}
        </Button>
        </div>
      </div>
    </>
  );
}
