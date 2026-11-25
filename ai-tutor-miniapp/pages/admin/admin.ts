import { getAdminStats, getAdminRecords, type StatsData, type RecordsData } from "../../services/api";
import { get, set } from "../../utils/storage";

Page({
  data: {
    authenticated: false,
    password: "",
    tab: "overview" as "overview" | "records",
    stats: null as StatsData | null,
    recordsData: null as RecordsData | null,
    loading: false,
    error: "",
    page: 1,
    expandedIds: {} as Record<number, boolean>,
  },

  onLoad() {
    const saved = get("adminPassword");
    if (saved) {
      this.setData({ password: saved, authenticated: true });
      this.fetchStats();
    }
  },

  // ─── 密码输入 ───

  onPasswordInput(e: WechatMiniprogram.CustomEvent) {
    this.setData({ password: e.detail as string });
  },

  onLogin() {
    if (!this.data.password.trim()) {
      wx.showToast({ title: "请输入密码", icon: "none" });
      return;
    }
    this.setData({ authenticated: true });
    this.fetchStats();
  },

  // ─── 数据概览 ───

  async fetchStats() {
    this.setData({ loading: true, error: "" });
    try {
      const stats = await getAdminStats(this.data.password);
      this.setData({ stats });
      set("adminPassword", this.data.password);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("401") || msg.includes("密码")) {
        this.setData({ authenticated: false });
        set("adminPassword", "");
        wx.showToast({ title: "密码错误", icon: "none" });
      } else {
        this.setData({ error: msg || "获取失败" });
      }
    }
    this.setData({ loading: false });
  },

  // ─── 详细记录 ───

  async fetchRecords() {
    this.setData({ loading: true, error: "" });
    try {
      const recordsData = await getAdminRecords(this.data.page, 50, this.data.password);
      this.setData({ recordsData });
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("401") || msg.includes("密码")) {
        this.setData({ authenticated: false });
        set("adminPassword", "");
        wx.showToast({ title: "密码错误", icon: "none" });
      } else {
        this.setData({ error: msg || "获取失败" });
      }
    }
    this.setData({ loading: false });
  },

  onTabChange(e: WechatMiniprogram.BaseEvent) {
    const tab = e.currentTarget.dataset.tab as "overview" | "records";
    this.setData({ tab });
    if (tab === "records" && !this.data.recordsData) {
      this.fetchRecords();
    } else if (tab === "overview") {
      this.fetchStats();
    }
  },

  onPrevPage() {
    if (this.data.page <= 1) return;
    this.setData({ page: this.data.page - 1 });
    this.fetchRecords();
  },

  onNextPage() {
    if (!this.data.recordsData) return;
    const totalPages = Math.ceil(this.data.recordsData.total / this.data.recordsData.limit);
    if (this.data.page >= totalPages) return;
    this.setData({ page: this.data.page + 1 });
    this.fetchRecords();
  },

  onToggleExpand(e: WechatMiniprogram.BaseEvent) {
    const id = e.currentTarget.dataset.id as number;
    const expandedIds = { ...this.data.expandedIds };
    if (expandedIds[id]) {
      delete expandedIds[id];
    } else {
      expandedIds[id] = true;
    }
    this.setData({ expandedIds });
  },

  onRefresh() {
    if (this.data.tab === "overview") {
      this.fetchStats();
    } else {
      this.fetchRecords();
    }
  },
});
