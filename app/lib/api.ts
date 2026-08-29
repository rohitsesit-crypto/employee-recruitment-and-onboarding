// =============================================================================
// app/lib/api.ts
// Typed client for every FMS operation. All calls go through /api/fms,
// which forwards them to the Google Apps Script Web App.
// =============================================================================

import type {
  ApiResult,
  AppUser,
  Candidate,
  Holiday,
  OfferData,
} from "./fms";

async function call<T>(action: string, payload: unknown = {}): Promise<ApiResult<T>> {
  try {
    const res = await fetch("/api/fms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload }),
      cache: "no-store",
    });
    const json = (await res.json()) as ApiResult<T>;
    if (typeof json.ok !== "boolean") {
      return { ok: false, error: "Unexpected response from server." };
    }
    return json;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: "Connection error: " + message };
  }
}

/* ------------------------------- AUTH ---------------------------------- */

export function login(username: string, password: string) {
  return call<AppUser>("login", { username, password });
}

/**
 * Resolves the user straight from their unique link — /user/<linkCode>.
 * No login screen and no token query string is involved.
 */
export function getUserByLink(link: string) {
  return call<AppUser>("getUserByLink", { link });
}

/* ------------------------------- USERS --------------------------------- */

export function getUsers() {
  return call<AppUser[]>("getUsers");
}

export function saveUser(user: {
  id?: string;
  name: string;
  username: string;
  password?: string;
  role?: string;
  formAccess: boolean;
  /** "ALL" | "1,2,3" | "1-6,10" */
  stepAccess: string;
  active?: boolean;
}) {
  return call<AppUser>("saveUser", user);
}

export function deleteUser(id: string) {
  return call<null>("deleteUser", { id });
}

/* ----------------------------- HOLIDAYS -------------------------------- */

export function getHolidays() {
  return call<Holiday[]>("getHolidays");
}

export function saveHoliday(date: string, description: string) {
  return call<null>("saveHoliday", { date, description });
}

export function deleteHoliday(iso: string) {
  return call<null>("deleteHoliday", { iso });
}

/* ---------------------------- CANDIDATES ------------------------------- */

export function getCandidates() {
  return call<Candidate[]>("getCandidates");
}

export function getCandidate(id: string) {
  return call<Candidate>("getCandidate", { id });
}

export interface NewEntryPayload {
  name: string;
  mobile: string;
  post: string;
  education: string;
  experience: string;
  location: string;
  email: string;
  remark: string;
  createdBy: string;
  resumeBase64?: string;
  resumeMime?: string;
  resumeName?: string;
}

export function createCandidate(payload: NewEntryPayload) {
  return call<Candidate>("createCandidate", payload);
}

/* ------------------------- STEP SUBMISSION ----------------------------- */

export type StepSubmitData =
  | { confirmed: true }
  | { decision: "YES" | "NO" }
  | { decision: "SELECTED" | "NOT_SELECTED" }
  | { interviewDate: string }
  | { documents: Record<string, boolean> }
  | { offer: OfferData };

export function submitStep(id: string, step: number, by: string, data: StepSubmitData) {
  return call<Candidate>("submitStep", { id, step, by, data });
}

/* ------------------------------ SETTINGS ------------------------------- */

export function getSettings() {
  return call<Record<string, string>>("getSettings");
}

export function saveSetting(key: string, value: string) {
  return call<null>("saveSetting", { key, value });
}