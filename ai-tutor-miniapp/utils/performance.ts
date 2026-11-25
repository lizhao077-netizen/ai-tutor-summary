/**
 * 课堂表现选择器（performance chooser）— 小程序端单一事实源，与 Web 端 lib/performance.ts 保持一致。
 *
 * 老师选择的课堂表现是「事实」，不是「推断」。每组单选、跨组可组合；选择后以面向家长的
 * 软化表达并入「孩子状态」字段参与生成。软化只调整语气，不改变事实（例如「抗拒上课」
 * 表达为「今天进入学习状态花了一些时间，前半段需要比较多的引导」，而不是人格判断）。
 *
 * 模型理解、老师补充和点选事实会合并到同一个「课堂表现」字段。
 * 三者都未提供时该字段省略，绝不从模板示例合成表现。
 */

export type PerformanceGroupKey = "state" | "interaction" | "understanding" | "independence" | "detail";

export interface PerformanceOption {
  /** 老师可见的直白标签。 */
  label: string;
  /** 面向家长的软化表达（不改变事实，仅避免贴人格/能力标签）。 */
  soft: string;
}

export interface PerformanceGroup {
  key: PerformanceGroupKey;
  label: string;
  options: PerformanceOption[];
}

export const PERFORMANCE_GROUPS: PerformanceGroup[] = [
  {
    key: "state",
    label: "课堂状态",
    options: [
      { label: "上课认真", soft: "上课认真" },
      { label: "积极活跃", soft: "课堂积极活跃" },
      { label: "偶尔走神", soft: "偶尔有些走神，需要适当提醒" },
      { label: "进入状态较慢", soft: "进入状态花了一些时间，前半段需要较多引导" },
      { label: "抗拒上课", soft: "今天进入学习状态花了一些时间，前半段需要比较多的引导" },
    ],
  },
  {
    key: "interaction",
    label: "互动表现",
    options: [
      { label: "主动提问", soft: "能够主动提问" },
      { label: "积极互动", soft: "课堂上积极互动" },
      { label: "愿意表达疑问", soft: "愿意表达自己的疑问" },
      { label: "需要引导", soft: "需要老师引导才更愿意表达" },
    ],
  },
  {
    key: "understanding",
    label: "理解情况",
    options: [
      { label: "思路跟得上", soft: "思路能够跟上课堂节奏" },
      { label: "接受较快", soft: "对新内容接受较快" },
      { label: "需要多讲一遍", soft: "部分内容需要多讲一遍才能跟上" },
      { label: "复杂内容容易卡住", soft: "遇到复杂内容时容易卡住，需要拆分讲解" },
    ],
  },
  {
    key: "independence",
    label: "独立完成",
    options: [
      { label: "能独立完成", soft: "能够独立完成" },
      { label: "提示后能完成", soft: "在老师提示后能够完成" },
      { label: "变式容易卡住", soft: "遇到变式题时容易卡住" },
    ],
  },
  {
    key: "detail",
    label: "细节习惯",
    options: [
      { label: "审题漏条件", soft: "审题时容易遗漏条件" },
      { label: "计算容易出错", soft: "计算时容易出错" },
      { label: "书写不规范", soft: "书写还不够规范" },
      { label: "会主动检查", soft: "做完后能够主动检查" },
    ],
  },
];

/** 默认展示的「常见子集」分组数，其余通过「更多」展开。 */
export const PERFORMANCE_COMMON_GROUP_COUNT = 2;

/** 每组单选：group key → 选中的选项标签。 */
export type PerformanceSelections = Partial<Record<PerformanceGroupKey, string>>;

/**
 * 同组单选、跨组组合。传入 null 表示取消该组选择。
 * 保持为纯函数，供页面状态与本地验证共用。
 */
export function updatePerformanceSelection(
  current: PerformanceSelections,
  group: PerformanceGroupKey,
  label: string | null,
): PerformanceSelections {
  const next = { ...current };
  if (label) next[group] = label;
  else delete next[group];
  return next;
}

export interface PerformanceResolution {
  /** 并入「课堂表现」的最终事实文本（软化表达）。 */
  note: string | null;
  /** 并入的标签；当老师显式选择或填写时清空模型标签，避免矛盾。 */
  tags: string[];
  /** 老师选择的直白标签（结构化，供埋点/展示）。 */
  labels: string[];
  usedCustom: boolean;
  usedSelections: boolean;
}

function selectedOptions(selections: PerformanceSelections): PerformanceOption[] {
  const out: PerformanceOption[] = [];
  for (const group of PERFORMANCE_GROUPS) {
    const label = selections[group.key];
    if (!label) continue;
    const opt = group.options.find((o) => o.label === label);
    if (opt) out.push(opt);
  }
  return out;
}

/**
 * 将老师可编辑的模型理解、其他表现和所选事实依次合并；完全相同的内容只保留一次。
 * 均未提供时 note 为 null（最终反馈省略「课堂表现」）。
 */
export function resolvePerformance(opts: {
  modelNote: string | null;
  modelTags: string[];
  selections: PerformanceSelections;
  custom: string;
}): PerformanceResolution {
  const custom = opts.custom.trim();
  const selected = selectedOptions(opts.selections);
  const parts = [opts.modelNote?.trim() ?? "", custom, ...selected.map((s) => s.soft)]
    .filter(Boolean)
    .filter((part, index, all) => all.indexOf(part) === index);
  return {
    note: parts.length ? parts.join("；") : null,
    tags: custom || selected.length ? [] : opts.modelTags,
    labels: selected.map((s) => s.label),
    usedCustom: !!custom,
    usedSelections: selected.length > 0,
  };
}
