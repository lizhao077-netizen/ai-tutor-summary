export const SUBJECT_OPTIONS = ["数学", "物理", "化学", "英语", "语文", "历史", "地理", "生物", "政治"] as const;

export type SupportedSubject = (typeof SUBJECT_OPTIONS)[number];

const SUBJECT_KEYWORDS: Record<SupportedSubject, string[]> = {
  数学: ["函数", "导数", "数列", "圆锥曲线", "解析几何", "立体几何", "三角函数", "概率", "不等式", "韦达定理"],
  物理: ["牛顿", "受力分析", "力学", "动量", "机械波", "圆周运动", "电场", "磁场", "电路", "加速度", "动能定理"],
  化学: ["化学方程式", "有机推断", "元素化合物", "离子反应", "氧化还原", "摩尔", "滴定", "化学平衡", "电化学"],
  英语: ["完形填空", "七选五", "语法填空", "阅读理解", "英语作文", "单词", "词汇", "时态", "从句"],
  语文: ["文言文", "古诗词", "现代文阅读", "语文作文", "病句", "成语", "议论文", "记叙文"],
  历史: ["历史", "朝代", "近代史", "古代史", "世界史", "辛亥革命", "工业革命"],
  地理: ["地理", "经纬度", "等高线", "气候", "洋流", "地貌", "人口迁移", "区域地理"],
  生物: ["生物", "遗传", "细胞", "基因", "生态系统", "光合作用", "呼吸作用", "减数分裂"],
  政治: ["政治", "哲学", "经济生活", "政治生活", "文化生活", "唯物论", "辩证法", "时事"],
};

/** Fast deterministic recognition for common terms observed in real lesson feedback. */
export function detectSubjectByKeywords(text: string): SupportedSubject | null {
  const normalized = text.trim();
  if (!normalized) return null;

  const scored = SUBJECT_OPTIONS.map((subject) => ({
    subject,
    score: SUBJECT_KEYWORDS[subject].reduce(
      (total, keyword) => total + (normalized.includes(keyword) ? keyword.length : 0),
      0,
    ),
  })).sort((a, b) => b.score - a.score);

  if (scored[0].score === 0 || scored[0].score === scored[1].score) return null;
  return scored[0].subject;
}
