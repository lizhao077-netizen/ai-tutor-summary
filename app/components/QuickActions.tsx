"use client";

interface Props {
  onAction: (label: string) => void;
  loading: boolean;
}

const QUICK_ACTIONS = ["简短一点", "更委婉一点", "多一点鼓励", "更自然一点"];

/**
 * 四个安静的快捷修改操作：纯文本、轻 2 列布局，无图标、无边框、无标题、无自定义输入，
 * 视觉上次要于可编辑草稿与复制。
 */
export default function QuickActions({ onAction, loading }: Props) {
  return (
    <div className="px-4 pb-24">
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action}
            type="button"
            onClick={() => onAction(action)}
            disabled={loading}
            className="py-1.5 text-left text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            {action}
          </button>
        ))}
      </div>
    </div>
  );
}
