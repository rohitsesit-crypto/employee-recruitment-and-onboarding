// =============================================================================
// app/lib/fms.ts
// Shared types, step definitions, date helpers and access control for the
// Employee Recruitment & Onboarding FMS.
// (Single source of truth used by both the Admin page and the User page.)
// =============================================================================

/* ------------------------------- TYPES ---------------------------------- */

export type StepUi =
  | "CHECKBOX"   // one "Yes" checkbox + Submit
  | "YES_NO"     // Yes -> next step, No -> process stopped
  | "SELECTED"   // Selected -> next step, Not Selected -> process stopped
  | "DATE"       // calendar (interview date) -> becomes step 8 planned date
  | "DOCUMENTS"  // 9 mandatory checkboxes
  | "OFFER";     // offer letter form -> PDF e-mail

export interface StepRow {
  step: number;
  name: string;
  ui: StepUi;
  planned: string;
  plannedIso: string | null;
  actual: string;
  actualIso: string | null;
  delay: number | string;
}

export interface Candidate {
  row: number;
  id: string;
  timestamp: string;
  timestampIso: string | null;
  name: string;
  mobile: string;
  post: string;
  education: string;
  experience: string;
  location: string;
  email: string;
  resumeUrl: string;
  remark: string;
  /** 1..16 = active step | 17 = completed | 0 = stopped */
  currentStep: number;
  status: string;
  createdBy: string;
  steps: StepRow[];
  stepData: Record<string, StepPayload>;
}

export interface StepPayload {
  submittedAt?: string;
  by?: string;
  data?: Record<string, unknown>;
  email?: { sent: boolean; to: string; info: string };
}

export interface AppUser {
  id: string;
  name: string;
  username: string;
  role: string;
  formAccess: boolean;
  stepAccess: number[];
  stepAccessRaw: string;
  /** Unique, permanent part of this user's dashboard URL: /user/<linkCode> */
  linkCode: string;
  active: boolean;
  createdAt: string;
}

export interface Holiday {
  row: number;
  date: string;
  iso: string;
  day: string;
  description: string;
}

export interface ApiResult<T> {
  ok: boolean;
  data?: T;
  message?: string;
  error?: string;
  emailSent?: boolean;
}

export type OfferTypeKey = "PF_SES" | "NON_PF_SES" | "NON_PF_NISHU";

export interface OfferData {
  type: OfferTypeKey | "";
  values: Record<string, string>;
  enabled: Record<string, boolean>;
  designation: string;
  dateOfJoining: string;
  /** Initial place of posting printed in the letter ("... at <X> Office"). */
  placeOfPosting: string;
}

/* --------------------------- STEP DEFINITIONS --------------------------- */

export interface StepDef {
  n: number;
  name: string;
  ui: StepUi;
  /** How the planned date of this step is derived (for on-screen help text). */
  rule: string;
}

export const STEP_DEFS: StepDef[] = [
  { n: 1,  name: "Received details of employee from job portals",    ui: "CHECKBOX",  rule: "1 day after form submission" },
  { n: 2,  name: "Selected candidate follow up 1",                    ui: "CHECKBOX",  rule: "1 day after Step 1 actual date" },
  { n: 3,  name: "Selected candidate follow up 2",                    ui: "CHECKBOX",  rule: "1 day after Step 2 actual date" },
  { n: 4,  name: "Shortlisting CV",                                   ui: "YES_NO",    rule: "1 day after Step 3 actual date" },
  { n: 5,  name: "Send pre-interview form",                           ui: "CHECKBOX",  rule: "1 day after Step 4 actual date" },
  { n: 6,  name: "Shortlisting from pre-interview form",              ui: "CHECKBOX",  rule: "1 day after Step 5 actual date" },
  { n: 7,  name: "Schedule Interview",                                ui: "DATE",      rule: "1 day after Step 6 actual date" },
  { n: 8,  name: "Interview",                                         ui: "SELECTED",  rule: "Interview date picked in Step 7" },
  { n: 9,  name: "Induction",                                         ui: "CHECKBOX",  rule: "1 day after Step 8 actual date" },
  { n: 10, name: "Checking documents",                                ui: "DOCUMENTS", rule: "1 day after Step 9 actual date" },
  { n: 11, name: "Meet Intro",                                        ui: "CHECKBOX",  rule: "1 day after Step 10 actual date" },
  { n: 12, name: "Adding WhatsApp",                                   ui: "CHECKBOX",  rule: "1 day after Step 11 actual date" },
  { n: 13, name: "Adding in PF, ESIC according to the requirement",   ui: "CHECKBOX",  rule: "1 day after Step 12 actual date" },
  { n: 14, name: "Add name in attendance",                            ui: "CHECKBOX",  rule: "1 day after Step 13 actual date" },
  { n: 15, name: "Provide attendance system",                         ui: "CHECKBOX",  rule: "1 day after Step 14 actual date" },
  { n: 16, name: "Offer Letter",                                      ui: "OFFER",     rule: "30 days after Step 14 actual date" },
];

export const TOTAL_STEPS = STEP_DEFS.length;

export const STEP_TITLES: Record<number, string> = STEP_DEFS.reduce(
  (acc, d) => {
    acc[d.n] = d.name;
    return acc;
  },
  {} as Record<number, string>
);

export function getStepDef(n: number): StepDef | undefined {
  return STEP_DEFS.find((d) => d.n === n);
}

/** Step 10 — every item must be ticked before the step can be submitted. */
export const DOC_ITEMS: string[] = [
  "Photocopy of Aadhaar Card",
  "5 passport size photographs",
  "Photocopy of Qualification Certificates",
  "Photocopy of Pan Card",
  "Bank Details - Cancelled Cheque or Second copy of Bank Passbook",
  "Residence Proof",
  "Two References with Name, Address and contact Numbers",
  "References of Two to Three close relatives in case of Emergency with Name, Address and contact numbers",
  "Police Verification Report",
];

/**
 * Step 16 — the three offer letter categories.
 * `company` / `category` mirror the approved DOCX templates:
 *   PF SES       -> Saraswat Engineering Services, category "PF",     with logo
 *   NON PF SES   -> Saraswat Engineering Services, category "Non-PF", with logo
 *   NON PF NISHU -> Nishu Enterprises,             category "Non-PF", no logo
 */
export const OFFER_TYPES: Record<
  OfferTypeKey,
  {
    label: string;
    logo: boolean;
    company: string;
    category: string;
    required: string[];
    optional: string[];
  }
> = {
  PF_SES: {
    label: "PF SES",
    logo: true,
    company: "Saraswat Engineering Services",
    category: "PF",
    required: ["CTC", "BONUS", "LCA", "TRAVEL EXPENSES", "PROFESSIONAL TAX"],
    optional: [],
  },
  NON_PF_SES: {
    label: "NON PF SES",
    logo: true,
    company: "Saraswat Engineering Services",
    category: "Non-PF",
    required: ["CTC", "PROFESSIONAL TAX"],
    optional: ["BONUS", "LCA", "TRAVEL EXPENSES"],
  },
  NON_PF_NISHU: {
    label: "NON PF NISHU",
    logo: false,
    company: "Nishu Enterprises",
    category: "Non-PF",
    required: ["CTC", "BONUS", "PROFESSIONAL TAX"],
    optional: [],
  },
};

/* ----------------------------- DATE HELPERS ----------------------------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Parses every shape the sheet / backend can produce:
 *   "1 Jul 2026 03:04:05 PM" | ISO string | Date | ''
 */
export function parseDateString(value: unknown): Date {
  if (value instanceof Date) return value;
  const raw = String(value ?? "").trim();
  if (!raw) return new Date(NaN);

  // 1 Jul 2026 03:04:05 PM   /   1 Jul 2026
  const m = raw.match(
    /^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?$/
  );
  if (m) {
    const day = Number(m[1]);
    const monIdx = MONTHS.findIndex((x) => x.toLowerCase() === m[2].slice(0, 3).toLowerCase());
    const year = Number(m[3]);
    let hh = m[4] ? Number(m[4]) : 0;
    const mm = m[5] ? Number(m[5]) : 0;
    const ss = m[6] ? Number(m[6]) : 0;
    const ap = (m[7] || "").toLowerCase();
    if (ap === "pm" && hh < 12) hh += 12;
    if (ap === "am" && hh === 12) hh = 0;
    if (monIdx >= 0) return new Date(year, monIdx, day, hh, mm, ss);
  }

  const d = new Date(raw);
  return isNaN(d.getTime()) ? new Date(NaN) : d;
}

/** 1 Jul 2026 03:04:05 PM  — the one and only display format. */
export function formatDate(value: unknown): string {
  const d = parseDateString(value);
  if (isNaN(d.getTime())) return "";
  const h24 = d.getHours();
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${p(h12)}:${p(d.getMinutes())}:${p(d.getSeconds())} ${ampm}`;
}

/** 1 Jul 2026 */
export function formatDateOnly(value: unknown): string {
  const d = parseDateString(value);
  if (isNaN(d.getTime())) return "";
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** yyyy-MM-dd — used for grouping and for <input type="date">. */
export function toInputDate(value: unknown): string {
  const d = parseDateString(value);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d.getTime());
  x.setHours(0, 0, 0, 0);
  return x;
}

export function isToday(value: unknown): boolean {
  const d = parseDateString(value);
  if (isNaN(d.getTime())) return false;
  return startOfDay(d).getTime() === startOfDay(new Date()).getTime();
}

export function isOverdue(value: unknown): boolean {
  const d = parseDateString(value);
  if (isNaN(d.getTime())) return false;
  return startOfDay(d).getTime() < startOfDay(new Date()).getTime();
}

export function daysBetween(from: unknown, to: unknown): number {
  const a = parseDateString(from);
  const b = parseDateString(to);
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);
}

/** Friendly column heading: Today / Tomorrow / 3 Days Ago / 1 Jul 2026 */
export function getDateLabel(dateKey: string): string {
  if (!dateKey || dateKey === "No Date") return "No Date";
  const d = parseDateString(dateKey);
  if (isNaN(d.getTime())) return dateKey;
  const diff = daysBetween(new Date(), d);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff === 2) return "Day After Tomorrow";
  if (diff > 2 && diff <= 7) return `In ${diff} Days`;
  if (diff < -1 && diff >= -7) return `${Math.abs(diff)} Days Ago`;
  return formatDateOnly(d);
}

/* ------------------- HOLIDAY / SUNDAY AWARE PLANNED DATE ----------------- */
// The backend is the authority for what is written into the sheet.
// These helpers exist so the UI can PREVIEW the same result before submitting.

export function isNonWorkingDay(d: Date, holidayIsoSet: Set<string>): boolean {
  if (d.getDay() === 0) return true;             // Sunday always off
  return holidayIsoSet.has(toInputDate(d));       // Holiday&Sunday tab
}

export function nextWorkingDay(d: Date, holidayIsoSet: Set<string>): Date {
  const out = new Date(d.getTime());
  let guard = 0;
  while (isNonWorkingDay(out, holidayIsoSet) && guard < 400) {
    out.setDate(out.getDate() + 1);
    guard++;
  }
  return out;
}

/** base + addDays, then skipped forward past Sundays / holidays. */
export function plannedFrom(base: unknown, addDays: number, holidays: Holiday[]): Date {
  const set = new Set(holidays.map((h) => h.iso));
  const d = parseDateString(base);
  if (isNaN(d.getTime())) return new Date(NaN);
  d.setDate(d.getDate() + addDays);
  return nextWorkingDay(d, set);
}

/* --------------------------- ACCESS CONTROL ----------------------------- */

export interface UserAccess {
  userId: string;
  name: string;
  username: string;
  role: string;
  isAdmin: boolean;
  canFillForm: boolean;
  /** Steps this user may SUBMIT — also the only steps they can SEE. */
  assignedSteps: number[];
  linkCode: string;
}

/** "ALL" | "1,2,3" | "1-6, 10" -> [1,2,3,...] */
export function parseStepAccess(raw: unknown): number[] {
  if (Array.isArray(raw)) {
    return raw
      .map((v) => Number(v))
      .filter((n) => n >= 1 && n <= TOTAL_STEPS)
      .sort((a, b) => a - b);
  }
  const text = String(raw ?? "").trim();
  if (!text) return [];
  if (text.toUpperCase() === "ALL") {
    return STEP_DEFS.map((d) => d.n);
  }
  const out: number[] = [];
  text.split(/[,\s;]+/).forEach((piece) => {
    if (!piece) return;
    const range = piece.match(/^(\d+)-(\d+)$/);
    if (range) {
      for (let k = Number(range[1]); k <= Number(range[2]); k++) {
        if (k >= 1 && k <= TOTAL_STEPS) out.push(k);
      }
    } else {
      const n = Number(piece);
      if (n >= 1 && n <= TOTAL_STEPS) out.push(n);
    }
  });
  return Array.from(new Set(out)).sort((a, b) => a - b);
}

export function stepAccessToText(steps: number[]): string {
  if (steps.length === TOTAL_STEPS) return "ALL";
  return steps.join(",");
}

/** Builds the access object from whatever the backend returned. */
export function readUserAccess(user: Partial<AppUser> | null | undefined): UserAccess {
  const role = String(user?.role ?? "user").toLowerCase();
  const isAdmin = role === "admin";
  const assigned = parseStepAccess(user?.stepAccess ?? user?.stepAccessRaw);
  return {
    userId: String(user?.id ?? ""),
    name: String(user?.name ?? ""),
    username: String(user?.username ?? ""),
    role,
    isAdmin,
    canFillForm: user?.formAccess === true || isAdmin,
    assignedSteps: isAdmin && assigned.length === 0 ? STEP_DEFS.map((d) => d.n) : assigned,
    linkCode: String(user?.linkCode ?? ""),
  };
}

/** A user only ever SEES the steps assigned to them. */
export function getVisibleSteps(access: UserAccess): number[] {
  return access.assignedSteps;
}

export function canEditStep(access: UserAccess, step: number): boolean {
  return access.assignedSteps.includes(step);
}

/* ------------------------------ MISC ----------------------------------- */

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export function isStopped(candidate: Candidate): boolean {
  return candidate.currentStep === 0 || /^stopped/i.test(candidate.status);
}

export function isCompleted(candidate: Candidate): boolean {
  return candidate.currentStep > TOTAL_STEPS || /^completed/i.test(candidate.status);
}

/**
 * Status of one step for a candidate.
 *  Completed -> the step has an actual date in the sheet
 *  Skipped   -> the process was stopped at step 4 or step 8
 *  Pending   -> this is the active step and can be submitted
 *  Locked    -> an earlier step must be completed first
 */
export function getStepStatus(candidate: Candidate, step: number): string {
  const row = candidate.steps[step - 1];
  if (row?.actual) return "Completed";
  if (isStopped(candidate)) return "Skipped";
  if (candidate.currentStep === step) return "Pending";
  return "Locked";
}

export function fileToBase64(file: File): Promise<{ base64: string; mime: string; name: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve({
        base64: result.split(",")[1] || "",
        mime: file.type || "application/octet-stream",
        name: file.name,
      });
    };
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}