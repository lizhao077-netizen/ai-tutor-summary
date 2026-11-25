"use client";

/**
 * Anonymous analytics identity for the web client.
 *
 * Generates privacy-minimized identifiers: an installation_id (persisted in
 * localStorage) and a session_id (per-tab, persisted in sessionStorage).
 * No fingerprinting, no IP-derived identity, no personal data.
 */

function uuid4(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Fallback for environments without crypto.randomUUID
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const INSTALLATION_KEY = "ai_tutor_installation_id";
const SESSION_KEY = "ai_tutor_session_id";

export function getInstallationId(): string {
  try {
    let id = localStorage.getItem(INSTALLATION_KEY);
    if (!id) {
      id = uuid4();
      localStorage.setItem(INSTALLATION_KEY, id);
    }
    return id;
  } catch {
    // localStorage unavailable (private browsing, etc.) — return ephemeral id
    return uuid4();
  }
}

export function getSessionId(): string {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = uuid4();
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return uuid4();
  }
}

export function newOperationId(): string {
  return uuid4();
}

export const SOURCE = "web" as const;

export interface AnalyticsIdentity {
  installation_id: string;
  session_id: string;
  source: "web";
}

export function getIdentity(): AnalyticsIdentity {
  return {
    installation_id: getInstallationId(),
    session_id: getSessionId(),
    source: SOURCE,
  };
}
