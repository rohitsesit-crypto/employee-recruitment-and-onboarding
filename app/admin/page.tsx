"use client";

// =============================================================================
// app/admin/page.tsx
// ADMIN PAGE  ->  /admin
//
// TABS
//  1. Users        — Add user, Form Access (who can fill the form),
//                    Step Access (which user performs which steps),
//                    Generate user link (opens that user's dashboard).
//  2. Holidays     — Holiday & Sunday list, read from / written to the
//                    "Holiday&Sunday" tab of the Google Sheet. Planned dates
//                    always skip these dates and every Sunday.
//  3. Candidates   — Live view of all candidates with their 16-step
//                    planned / actual / delay values straight from the sheet.
//  4. Settings     — Company details + logo used in the offer letter PDF.
//
// LOGIN: username / password from the "Users" tab (default admin / admin123).
// TWO-WAY SYNC: everything is re-read from the sheet every 15s and on focus.
// =============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deleteHoliday,
  deleteUser,
  getCandidates,
  getHolidays,
  getSettings,
  getUsers,
  login as apiLogin,
  saveHoliday,
  saveSetting,
  saveUser,
} from "../lib/api";
import {
  cn,
  formatDate,
  getStepStatus,
  isCompleted,
  isStopped,
  readUserAccess,
  STEP_DEFS,
  STEP_TITLES,
  stepAccessToText,
  TOTAL_STEPS,
  type AppUser,
  type Candidate,
  type Holiday,
} from "../lib/fms";

type Tab = "users" | "holidays" | "candidates" | "settings";

const FIELD: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  color: "var(--text)",
};

const SETTING_KEYS = [
  "Company Name",
  "Nishu Company Name",
  "Company Address",
  "Company Email",
  "Company Phone",
  "Logo URL or Drive File Id",
  "HR Name",
  "HR Designation",
  "Offer Email Subject",
];

export default function AdminPage() {
  /* ------------------------------- AUTH ------------------------------- */
  const [authed, setAuthed] = useState(false);
  const [adminName, setAdminName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  /* ------------------------------- DATA ------------------------------- */
  const [tab, setTab] = useState<Tab>("users");
  const [users, setUsers] = useState<AppUser[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  /* ------------------------------ EDITORS ----------------------------- */
  const [editor, setEditor] = useState<{
    id?: string;
    name: string;
    username: string;
    password: string;
    role: string;
    formAccess: boolean;
    steps: number[];
    active: boolean;
  } | null>(null);
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayDesc, setHolidayDesc] = useState("");
  const [linkFor, setLinkFor] = useState<AppUser | null>(null);
  const [detail, setDetail] = useState<Candidate | null>(null);
  const [savingSetting, setSavingSetting] = useState("");

  const showToast = (message: string, type: "success" | "error") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    const [u, h, c, s] = await Promise.all([getUsers(), getHolidays(), getCandidates(), getSettings()]);
    if (u.ok && u.data) setUsers(u.data);
    if (h.ok && h.data) setHolidays(h.data);
    if (c.ok && c.data) setCandidates(c.data);
    if (s.ok && s.data) setSettings(s.data);
    setLastSync(new Date());
    const failed = [u, h, c, s].find((r) => !r.ok);
    if (failed?.error) showToast(failed.error, "error");
  }, []);

  useEffect(() => {
    if (!authed) return;
    void loadAll();
    const timer = setInterval(loadAll, 15000);
    const onFocus = () => void loadAll();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [authed, loadAll]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoggingIn(true);
    const res = await apiLogin(username, password);
    setLoggingIn(false);
    if (res.ok && res.data) {
      const acc = readUserAccess(res.data);
      if (!acc.isAdmin) {
        setLoginError("This account is not an administrator. Use your user link instead.");
        return;
      }
      setAdminName(acc.name || acc.username);
      setAuthed(true);
    } else {
      setLoginError(res.error || "Invalid username or password.");
    }
  };

  /* ------------------------------ ACTIONS ----------------------------- */

  const openNewUser = () =>
    setEditor({
      name: "", username: "", password: "", role: "user",
      formAccess: true, steps: [], active: true,
    });

  const openEditUser = (u: AppUser) =>
    setEditor({
      id: u.id, name: u.name, username: u.username, password: "",
      role: u.role, formAccess: u.formAccess, steps: u.stepAccess, active: u.active,
    });

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    if (!editor.name.trim() || !editor.username.trim()) {
      showToast("Name and username are required.", "error");
      return;
    }
    if (!editor.id && !editor.password.trim()) {
      showToast("Please set a password for the new user.", "error");
      return;
    }
    const res = await saveUser({
      id: editor.id,
      name: editor.name.trim(),
      username: editor.username.trim(),
      password: editor.password.trim() || undefined,
      role: editor.role,
      formAccess: editor.formAccess,
      stepAccess: stepAccessToText(editor.steps),
      active: editor.active,
    });
    if (res.ok) {
      showToast(res.message || "Saved.", "success");
      setEditor(null);
      await loadAll();
      if (res.data && !editor.id) setLinkFor(res.data);
    } else {
      showToast(res.error || "Could not save the user.", "error");
    }
  };

  const handleDeleteUser = async (u: AppUser) => {
    if (!window.confirm(`Delete user "${u.name}" (${u.username})?`)) return;
    const res = await deleteUser(u.id);
    if (res.ok) {
      showToast("User deleted.", "success");
      await loadAll();
    } else {
      showToast(res.error || "Could not delete.", "error");
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holidayDate) return showToast("Pick a date first.", "error");
    const res = await saveHoliday(holidayDate, holidayDesc);
    if (res.ok) {
      showToast("Holiday added.", "success");
      setHolidayDate("");
      setHolidayDesc("");
      await loadAll();
    } else {
      showToast(res.error || "Could not add holiday.", "error");
    }
  };

  const handleDeleteHoliday = async (h: Holiday) => {
    const res = await deleteHoliday(h.iso);
    if (res.ok) {
      showToast("Holiday removed.", "success");
      await loadAll();
    } else {
      showToast(res.error || "Could not remove.", "error");
    }
  };

  const handleSaveSetting = async (key: string, value: string) => {
    setSavingSetting(key);
    const res = await saveSetting(key, value);
    setSavingSetting("");
    showToast(res.ok ? `${key} saved.` : res.error || "Could not save.", res.ok ? "success" : "error");
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  /** Every user has their own permanent URL: /user/<linkCode> — no login needed. */
  const userLink = (u: AppUser) =>
    typeof window === "undefined" ? "" : `${window.location.origin}/user/${u.linkCode}`;

  const copyLink = async (u: AppUser) => {
    try {
      await navigator.clipboard.writeText(userLink(u));
      showToast("User link copied to clipboard.", "success");
    } catch {
      showToast("Could not copy. Please copy the link manually.", "error");
    }
  };

  const stats = useMemo(() => {
    const stopped = candidates.filter(isStopped).length;
    const done = candidates.filter(isCompleted).length;
    return { total: candidates.length, active: candidates.length - stopped - done, stopped, done };
  }, [candidates]);

  /* ------------------------------- LOGIN ------------------------------ */

  if (!authed) {
    return (
      <div className="flex items-center justify-center min-h-screen p-5" style={{ background: "var(--bg)" }}>
        <form onSubmit={handleLogin} className="w-full max-w-sm p-7 rounded-2xl shadow-xl"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
          <h1 className="text-lg font-bold mb-1" style={{ color: "var(--text)" }}>Admin Login</h1>
          <p className="text-[11px] mb-5" style={{ color: "var(--text-muted)" }}>
            Recruitment &amp; Onboarding FMS
          </p>

          {loginError && (
            <div className="mb-3 p-2.5 rounded-md text-[11px] font-semibold"
              style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", color: "var(--danger)" }}>
              {loginError}
            </div>
          )}

          <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>Username</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username"
            className="w-full px-3 py-2 rounded-md text-xs outline-none mb-3" style={FIELD} />

          <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>Password</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password"
            className="w-full px-3 py-2 rounded-md text-xs outline-none mb-4" style={FIELD} />

          <button type="submit" disabled={loggingIn}
            className="w-full py-2.5 rounded-md text-xs font-bold text-white cursor-pointer flex items-center justify-center gap-2"
            style={{ background: "var(--primary)", opacity: loggingIn ? 0.7 : 1 }}>
            {loggingIn && <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
            {loggingIn ? "Signing in..." : "Sign In"}
          </button>

          <p className="text-[10px] mt-4 text-center" style={{ color: "var(--text-faint)" }}>
            Default login after running setup: admin / admin123
          </p>
        </form>
      </div>
    );
  }

  /* -------------------------------- VIEW ------------------------------ */

  return (
    <div className="flex flex-col min-h-screen" style={{ background: "var(--bg)" }}>
      <header className="flex items-center gap-3.5 px-6 py-2.5"
        style={{ background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="Logo" className="w-9 h-9 rounded-lg object-contain shrink-0" />
        <div className="min-w-0">
          <h1 className="text-sm font-bold truncate" style={{ color: "var(--text)" }}>Admin Panel</h1>
          <p className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
            Signed in as {adminName}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-md"
            style={{ color: "var(--text-faint)", background: "var(--surface-2)", border: "1px solid var(--border-light)" }}>
            <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "var(--success)" }} />
            {lastSync ? `Synced ${formatDate(lastSync).split(" ").slice(-2).join(" ")}` : "Live"}
          </span>
          <button onClick={handleRefresh} disabled={refreshing}
            className="px-3 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer"
            style={{ background: "var(--surface-2)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </header>

      {/* stats */}
      <div className="px-6 py-4 grid grid-cols-2 md:grid-cols-4 gap-3"
        style={{ background: "linear-gradient(135deg,#1e3a5f 0%,#1e40af 50%,#2563eb 100%)" }}>
        {[
          { label: "Total Candidates", value: stats.total },
          { label: "In Progress", value: stats.active },
          { label: "Completed", value: stats.done },
          { label: "Stopped", value: stats.stopped },
        ].map((s) => (
          <div key={s.label} className="px-3.5 py-2.5 rounded-lg text-white"
            style={{ background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.18)" }}>
            <div className="text-xl font-bold leading-tight">{s.value}</div>
            <div className="text-[10px] opacity-85">{s.label}</div>
          </div>
        ))}
      </div>

      {/* tabs */}
      <div className="flex gap-1 px-6 pt-4 flex-wrap" style={{ borderBottom: "1px solid var(--border)" }}>
        {([
          { key: "users", label: "Users & Access" },
          { key: "holidays", label: "Holiday & Sunday" },
          { key: "candidates", label: "Candidates" },
          { key: "settings", label: "Offer Letter Settings" },
        ] as const).map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={cn("px-4 py-2 rounded-t-lg text-xs font-semibold cursor-pointer")}
            style={{
              background: tab === t.key ? "var(--surface)" : "transparent",
              color: tab === t.key ? "var(--primary)" : "var(--text-muted)",
              border: tab === t.key ? "1px solid var(--border)" : "1px solid transparent",
              borderBottom: tab === t.key ? "1px solid var(--surface)" : "1px solid transparent",
              marginBottom: "-1px",
            }}>
            {t.label}
          </button>
        ))}
      </div>

      <main className="flex-1 p-6">
        {/* ============================== USERS ========================== */}
        {tab === "users" && (
          <>
            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <h2 className="text-base font-bold" style={{ color: "var(--text)" }}>
                Users, Form Access &amp; Step Access
              </h2>
              <button onClick={openNewUser}
                className="px-3.5 py-2 rounded-md text-xs font-semibold text-white cursor-pointer"
                style={{ background: "var(--primary)" }}>
                + Add User
              </button>
            </div>

            {users.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>No users yet.</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {users.map((u) => (
                  <div key={u.id} className="p-4 rounded-xl"
                    style={{
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      borderLeft: `4px solid ${u.active ? (u.role === "admin" ? "#7c3aed" : "var(--primary)") : "var(--border)"}`,
                    }}>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="min-w-0">
                        <h3 className="text-[13px] font-bold truncate" style={{ color: "var(--text)" }}>
                          {u.name}
                        </h3>
                        <p className="text-[10px] truncate" style={{ color: "var(--text-muted)" }}>
                          {u.id} · {u.username}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1 justify-end">
                        <Tag color={u.role === "admin" ? "#7c3aed" : "var(--primary)"}>{u.role.toUpperCase()}</Tag>
                        <Tag color={u.active ? "var(--success)" : "var(--text-faint)"}>
                          {u.active ? "ACTIVE" : "INACTIVE"}
                        </Tag>
                      </div>
                    </div>

                    <div className="text-[11px] space-y-1.5 mb-3" style={{ color: "var(--text-muted)" }}>
                      <div>
                        <span className="font-semibold">Form Access:</span>{" "}
                        <span style={{ color: u.formAccess ? "var(--success)" : "var(--danger)", fontWeight: 700 }}>
                          {u.formAccess ? "YES — can fill the form" : "NO"}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold">Step Access:</span>{" "}
                        {u.stepAccess.length === 0 ? (
                          <span style={{ color: "var(--danger)", fontWeight: 700 }}>None assigned</span>
                        ) : u.stepAccess.length === TOTAL_STEPS ? (
                          <span style={{ color: "var(--success)", fontWeight: 700 }}>ALL 16 steps</span>
                        ) : (
                          <span style={{ color: "var(--text)", fontWeight: 700 }}>{u.stepAccess.join(", ")}</span>
                        )}
                      </div>
                      {u.stepAccess.length > 0 && u.stepAccess.length < TOTAL_STEPS && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {u.stepAccess.map((s) => (
                            <span key={s} className="text-[9px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap"
                              style={{ background: "rgba(37,99,235,0.08)", color: "var(--primary)", border: "1px solid var(--primary)" }}>
                              {s}. {STEP_TITLES[s]}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => setLinkFor(u)}
                        className="px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer"
                        style={{ background: "var(--primary-bg)", color: "var(--primary)", border: "1px solid var(--primary)" }}>
                        Generate Link
                      </button>
                      <button onClick={() => openEditUser(u)}
                        className="px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer"
                        style={{ background: "var(--surface-2)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
                        Edit Access
                      </button>
                      <button onClick={() => handleDeleteUser(u)}
                        className="px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer"
                        style={{ background: "transparent", color: "var(--danger)", border: "1px solid var(--danger)" }}>
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ============================ HOLIDAYS ========================= */}
        {tab === "holidays" && (
          <>
            <h2 className="text-base font-bold mb-1" style={{ color: "var(--text)" }}>
              Holiday &amp; Sunday List
            </h2>
            <p className="text-[11px] mb-4" style={{ color: "var(--text-muted)" }}>
              Read from the <strong>Holiday&amp;Sunday</strong> tab of your Google Sheet. Every Sunday is
              automatically treated as a non-working day. If a planned date falls on any of these days,
              it is moved forward to the next working day.
            </p>

            <form onSubmit={handleAddHoliday} className="flex flex-wrap items-end gap-2.5 mb-5 p-4 rounded-xl"
              style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
              <div>
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>Date</label>
                <input type="date" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)}
                  className="px-3 py-2 rounded-md text-xs outline-none" style={FIELD} />
              </div>
              <div className="flex-1 min-w-[180px]">
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>Description</label>
                <input value={holidayDesc} onChange={(e) => setHolidayDesc(e.target.value)} placeholder="e.g. Diwali"
                  className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD} />
              </div>
              <button type="submit" className="px-3.5 py-2 rounded-md text-xs font-semibold text-white cursor-pointer"
                style={{ background: "var(--primary)" }}>
                Add Holiday
              </button>
            </form>

            {holidays.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                No holidays listed. Only Sundays are being skipped right now.
              </p>
            ) : (
              <div className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                <table className="w-full text-xs" style={{ background: "var(--surface)" }}>
                  <thead>
                    <tr style={{ background: "var(--surface-2)" }}>
                      <Th>Date</Th><Th>Day</Th><Th>Description</Th><Th>Action</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {holidays.map((h) => (
                      <tr key={h.iso} style={{ borderTop: "1px solid var(--border)" }}>
                        <Td><strong style={{ color: "var(--text)" }}>{h.date}</strong></Td>
                        <Td>{h.day}</Td>
                        <Td>{h.description || "—"}</Td>
                        <Td>
                          <button onClick={() => handleDeleteHoliday(h)}
                            className="px-2 py-1 rounded text-[10px] font-semibold cursor-pointer"
                            style={{ background: "transparent", color: "var(--danger)", border: "1px solid var(--danger)" }}>
                            Remove
                          </button>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* =========================== CANDIDATES ======================== */}
        {tab === "candidates" && (
          <>
            <h2 className="text-base font-bold mb-4" style={{ color: "var(--text)" }}>
              All Candidates ({candidates.length})
            </h2>
            {candidates.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                No entries yet. A user with Form Access can submit the first entry.
              </p>
            ) : (
              <div className="rounded-xl overflow-x-auto" style={{ border: "1px solid var(--border)" }}>
                <table className="w-full text-xs" style={{ background: "var(--surface)", minWidth: "860px" }}>
                  <thead>
                    <tr style={{ background: "var(--surface-2)" }}>
                      <Th>ID</Th><Th>Candidate</Th><Th>Post</Th><Th>Mobile</Th>
                      <Th>Form Submitted</Th><Th>Current Step</Th><Th>Status</Th><Th>Detail</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {candidates.map((c) => {
                      const stopped = isStopped(c);
                      const done = isCompleted(c);
                      const color = stopped ? "var(--danger)" : done ? "var(--success)" : "var(--primary)";
                      return (
                        <tr key={c.id} style={{ borderTop: "1px solid var(--border)" }}>
                          <Td><strong style={{ color: "var(--text)" }}>{c.id}</strong></Td>
                          <Td>{c.name}</Td>
                          <Td>{c.post}</Td>
                          <Td>{c.mobile}</Td>
                          <Td>{c.timestamp}</Td>
                          <Td>
                            {stopped ? "—" : done ? "Finished" : `Step ${c.currentStep}`}
                          </Td>
                          <Td><Tag color={color}>{c.status || "—"}</Tag></Td>
                          <Td>
                            <button onClick={() => setDetail(c)}
                              className="px-2 py-1 rounded text-[10px] font-semibold cursor-pointer"
                              style={{ background: "var(--primary-bg)", color: "var(--primary)", border: "1px solid var(--primary)" }}>
                              View 16 Steps
                            </button>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* ============================ SETTINGS ========================= */}
        {tab === "settings" && (
          <>
            <h2 className="text-base font-bold mb-1" style={{ color: "var(--text)" }}>Offer Letter Settings</h2>
            <p className="text-[11px] mb-4" style={{ color: "var(--text-muted)" }}>
              Stored in the <strong>Settings</strong> tab. The logo is printed only on PF SES and
              NON PF SES letters. NON PF NISHU letters use the Nishu Enterprises name without a logo.
            </p>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {SETTING_KEYS.map((key) => (
                <div key={key} className="p-3.5 rounded-xl" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
                  <label className="block text-[11px] font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>{key}</label>
                  <div className="flex gap-2">
                    <input value={settings[key] ?? ""} onChange={(e) => setSettings((p) => ({ ...p, [key]: e.target.value }))}
                      className="flex-1 min-w-0 px-3 py-2 rounded-md text-xs outline-none" style={FIELD} />
                    <button onClick={() => handleSaveSetting(key, settings[key] ?? "")}
                      disabled={savingSetting === key}
                      className="px-3 py-2 rounded-md text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                      style={{ background: "var(--primary)", opacity: savingSetting === key ? 0.7 : 1 }}>
                      {savingSetting === key ? "Saving..." : "Save"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {/* ============================ USER EDITOR ======================== */}
      {editor && (
        <Modal onClose={() => setEditor(null)} maxWidth="620px">
          <form onSubmit={handleSaveUser}>
            <h2 className="text-base font-bold pb-3 mb-4"
              style={{ color: "var(--text)", borderBottom: "1px solid var(--border)" }}>
              {editor.id ? "Edit User & Access" : "Add User"}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <div>
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Full Name <span style={{ color: "var(--danger)" }}>*</span>
                </label>
                <input value={editor.name} onChange={(e) => setEditor({ ...editor, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Username <span style={{ color: "var(--danger)" }}>*</span>
                </label>
                <input value={editor.username} onChange={(e) => setEditor({ ...editor, username: e.target.value })}
                  className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Password {editor.id && <span className="font-normal">(leave blank to keep)</span>}
                </label>
                <input value={editor.password} onChange={(e) => setEditor({ ...editor, password: e.target.value })}
                  className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>Role</label>
                <select value={editor.role} onChange={(e) => setEditor({ ...editor, role: e.target.value })}
                  className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD}>
                  <option value="user">user</option>
                  <option value="admin">admin</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 mb-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editor.formAccess}
                  onChange={(e) => setEditor({ ...editor, formAccess: e.target.checked })}
                  className="w-4 h-4 cursor-pointer" style={{ accentColor: "var(--primary)" }} />
                <span className="text-[11px] font-semibold" style={{ color: "var(--text)" }}>
                  Form Access — this user can fill the candidate form
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editor.active}
                  onChange={(e) => setEditor({ ...editor, active: e.target.checked })}
                  className="w-4 h-4 cursor-pointer" style={{ accentColor: "var(--success)" }} />
                <span className="text-[11px] font-semibold" style={{ color: "var(--text)" }}>Active</span>
              </label>
            </div>

            <div className="mb-4">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                <label className="text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--text-secondary)" }}>
                  Step Access — which steps this user performs
                </label>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setEditor({ ...editor, steps: STEP_DEFS.map((d) => d.n) })}
                    className="px-2 py-1 rounded text-[10px] font-semibold cursor-pointer"
                    style={{ background: "var(--primary-bg)", color: "var(--primary)", border: "1px solid var(--primary)" }}>
                    Select All
                  </button>
                  <button type="button" onClick={() => setEditor({ ...editor, steps: [] })}
                    className="px-2 py-1 rounded text-[10px] font-semibold cursor-pointer"
                    style={{ background: "var(--surface-2)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[280px] overflow-y-auto p-2 rounded-lg"
                style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                {STEP_DEFS.map((d) => {
                  const on = editor.steps.includes(d.n);
                  return (
                    <label key={d.n} className="flex items-start gap-2 p-2 rounded cursor-pointer"
                      style={{
                        background: on ? "rgba(37,99,235,0.06)" : "var(--surface)",
                        border: `1px solid ${on ? "var(--primary)" : "var(--border-light)"}`,
                      }}>
                      <input type="checkbox" checked={on}
                        onChange={() =>
                          setEditor({
                            ...editor,
                            steps: on
                              ? editor.steps.filter((x) => x !== d.n)
                              : [...editor.steps, d.n].sort((a, b) => a - b),
                          })
                        }
                        className="w-4 h-4 mt-0.5 cursor-pointer shrink-0" style={{ accentColor: "var(--primary)" }} />
                      <span className="text-[10px] font-semibold leading-snug" style={{ color: "var(--text)" }}>
                        <strong>Step {d.n}.</strong> {d.name}
                      </span>
                    </label>
                  );
                })}
              </div>

              <p className="text-[10px] mt-1.5" style={{ color: "var(--text-faint)" }}>
                Selected: {editor.steps.length === 0 ? "none" : stepAccessToText(editor.steps)} · The user
                will only see these steps on their dashboard.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditor(null)}
                className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
                style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer"
                style={{ background: "var(--primary)" }}>
                {editor.id ? "Save Changes" : "Add User"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ============================ LINK MODAL ========================= */}
      {linkFor && (
        <Modal onClose={() => setLinkFor(null)} maxWidth="560px">
          <h2 className="text-base font-bold pb-3 mb-4"
            style={{ color: "var(--text)", borderBottom: "1px solid var(--border)" }}>
            User Dashboard Link
          </h2>
          <p className="text-[11px] mb-2" style={{ color: "var(--text-muted)" }}>
            This is the personal link of <strong style={{ color: "var(--text)" }}>{linkFor.name}</strong>.
            Opening it directly loads their dashboard with only the steps assigned to them — no login
            screen and no password needed.
          </p>
          <div className="p-3 rounded-lg mb-3 break-all text-[11px] font-mono"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text)" }}>
            {userLink(linkFor)}
          </div>
          <div className="text-[11px] mb-4 space-y-1" style={{ color: "var(--text-muted)" }}>
            <div><span className="font-semibold">Link Code:</span> {linkFor.linkCode}</div>
            <div>
              <span className="font-semibold">Steps:</span>{" "}
              {linkFor.stepAccess.length === 0 ? "none assigned" : linkFor.stepAccess.join(", ")}
            </div>
            <div>
              <span className="font-semibold">Form Access:</span> {linkFor.formAccess ? "YES" : "NO"}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <a href={userLink(linkFor)} target="_blank" rel="noopener noreferrer"
              className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
              style={{ background: "var(--surface-2)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
              Open
            </a>
            <button onClick={() => copyLink(linkFor)}
              className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer"
              style={{ background: "var(--primary)" }}>
              Copy Link
            </button>
          </div>
        </Modal>
      )}

      {/* ========================= CANDIDATE DETAIL ====================== */}
      {detail && (
        <Modal onClose={() => setDetail(null)} maxWidth="760px">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate" style={{ color: "var(--text)" }}>{detail.name}</h2>
              <p className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
                {detail.id} · {detail.post} · {detail.status}
              </p>
            </div>
            <button onClick={() => setDetail(null)} className="text-lg cursor-pointer leading-none shrink-0"
              style={{ color: "var(--text-muted)" }}>✕</button>
          </div>

          <div className="mb-4 p-3.5 rounded-lg text-[11px] grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text-muted)" }}>
            <div><span className="font-semibold">Mobile:</span> {detail.mobile || "—"}</div>
            <div><span className="font-semibold">E-mail:</span> {detail.email || "—"}</div>
            <div><span className="font-semibold">Education:</span> {detail.education || "—"}</div>
            <div><span className="font-semibold">Experience:</span> {detail.experience || "—"}</div>
            <div><span className="font-semibold">Location:</span> {detail.location || "—"}</div>
            <div><span className="font-semibold">Form Submitted:</span> {detail.timestamp || "—"}</div>
            <div className="sm:col-span-2"><span className="font-semibold">Remark:</span> {detail.remark || "—"}</div>
            {detail.resumeUrl && /^https?:/i.test(detail.resumeUrl) && (
              <div className="sm:col-span-2">
                <a href={detail.resumeUrl} target="_blank" rel="noopener noreferrer"
                  className="font-semibold" style={{ color: "var(--primary)" }}>
                  Open Resume
                </a>
              </div>
            )}
          </div>

          <div className="rounded-xl overflow-x-auto" style={{ border: "1px solid var(--border)" }}>
            <table className="w-full text-[11px]" style={{ background: "var(--surface)", minWidth: "640px" }}>
              <thead>
                <tr style={{ background: "var(--surface-2)" }}>
                  <Th>#</Th><Th>Step</Th><Th>Planned Date</Th><Th>Actual Date</Th><Th>Delay</Th><Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {detail.steps.map((row) => {
                  const status = getStepStatus(detail, row.step);
                  const color =
                    status === "Completed" ? "var(--success)" :
                    status === "Pending" ? "var(--primary)" : "var(--text-faint)";
                  return (
                    <tr key={row.step} style={{ borderTop: "1px solid var(--border)" }}>
                      <Td><strong style={{ color: "var(--text)" }}>{row.step}</strong></Td>
                      <Td>{row.name}</Td>
                      <Td>{row.planned || "—"}</Td>
                      <Td>{row.actual || "—"}</Td>
                      <Td>
                        {row.delay === "" ? "—" : (
                          <span style={{ color: Number(row.delay) > 0 ? "var(--danger)" : "var(--success)", fontWeight: 700 }}>
                            {row.delay}
                          </span>
                        )}
                      </Td>
                      <Td><Tag color={color}>{status}</Tag></Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-lg text-xs font-semibold text-white z-[10000] shadow-lg max-w-[90vw] text-center"
          style={{ background: toast.type === "success" ? "var(--success)" : "var(--danger)" }}>
          {toast.message}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ SMALL PARTS ------------------------------ */

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-wide whitespace-nowrap"
      style={{ color: "var(--text-secondary)" }}>
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3 py-2.5 align-top" style={{ color: "var(--text-muted)" }}>{children}</td>;
}

function Tag({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap"
      style={{ background: `${color}1a`, color, border: `1px solid ${color}` }}>
      {children}
    </span>
  );
}

function Modal({
  children, onClose, maxWidth,
}: { children: React.ReactNode; onClose: () => void; maxWidth: string }) {
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-5"
      style={{ background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-h-[90vh] overflow-y-auto rounded-xl p-6 shadow-2xl"
        style={{ background: "var(--surface)", maxWidth }}>
        {children}
      </div>
    </div>
  );
}