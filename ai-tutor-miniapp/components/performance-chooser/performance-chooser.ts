import { PERFORMANCE_GROUPS, PERFORMANCE_COMMON_GROUP_COUNT } from "../../utils/performance";

interface OptionRow {
  groupKey: string;
  label: string;
  active: boolean;
}

interface GroupRow {
  key: string;
  label: string;
  options: OptionRow[];
}

Component({
  properties: {
    note: { type: String, value: "" },
    tags: { type: Array, value: [] },
    /** group key → 选中的选项标签（每组单选、跨组组合）。 */
    selections: { type: Object, value: {} },
    /** 其他表现（自定义文本）。 */
    customValue: { type: String, value: "" },
  },
  data: {
    commonCount: PERFORMANCE_COMMON_GROUP_COUNT,
    expanded: false,
    commonOptions: [] as OptionRow[],
    advancedGroups: [] as GroupRow[],
  },
  observers: {
    selections() {
      this.rebuild();
    },
  },
  lifetimes: {
    attached() {
      this.rebuild();
    },
  },
  methods: {
    rebuild() {
      const selections = (this.data.selections || {}) as Record<string, string>;
      const groups: GroupRow[] = PERFORMANCE_GROUPS.map((g) => ({
        key: g.key,
        label: g.label,
        options: g.options.map((o) => ({ groupKey: g.key, label: o.label, active: selections[g.key] === o.label })),
      }));
      this.setData({
        commonOptions: groups.slice(0, this.data.commonCount).flatMap((group) => group.options),
        advancedGroups: this.data.expanded ? groups.slice(this.data.commonCount) : [],
      });
    },
    onToggleExpand() {
      this.setData({ expanded: !this.data.expanded }, () => this.rebuild());
    },
    onSelectOption(e: WechatMiniprogram.BaseEvent) {
      const ds = e.currentTarget.dataset as { group: string; label: string };
      const selections = (this.data.selections || {}) as Record<string, string>;
      const active = selections[ds.group] === ds.label;
      this.triggerEvent("select", { group: ds.group, label: active ? null : ds.label });
    },
    onNoteInput(e: WechatMiniprogram.Input) {
      this.triggerEvent("notechange", { value: e.detail.value });
    },
    onCustomInput(e: WechatMiniprogram.Input) {
      this.triggerEvent("custom", { value: e.detail.value });
    },
  },
});
