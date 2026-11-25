// API 基础地址
const API_BASE = "https://aikehou.top";

export const CONFIG = {
  API_BASE,
  API: {
    generate: `${API_BASE}/api/generate`,
    understand: `${API_BASE}/api/understand`,
    correct: `${API_BASE}/api/correct`,
    detectSubject: `${API_BASE}/api/detect-subject`,
    log: `${API_BASE}/api/log`,
    subjectTerms: `${API_BASE}/api/subject-terms`,
    adminStats: `${API_BASE}/api/admin/stats`,
    adminRecords: `${API_BASE}/api/admin/records`,
    credits: `${API_BASE}/api/credits`,
    redeem: `${API_BASE}/api/redeem`,
  },
  MAX_INPUT_LENGTH: 50000,
  MAX_VERSIONS: 5,
};
