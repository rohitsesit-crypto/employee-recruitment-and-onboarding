"use client";

// =============================================================================
// app/user/[link]/page.tsx
// USER DASHBOARD — every user has their OWN unique permanent URL:
//
//        https://your-app.com/user/ramesh-7f2a9c
//        https://your-app.com/user/suresh-1b8d40
//
// There is NO login page and NO token query string. The last part of the URL is
// the user's "Link Code" stored in the Users tab of the Google Sheet. Opening
// the link resolves that user and loads their dashboard directly.
//
// WHAT THE USER SEES
//  - "My Access" bar: exactly which of the 16 steps are assigned to them.
//  - ONLY the assigned steps. An unassigned step is never listed and can never
//    be opened (hard guard inside openStepSubmit).
//  - New Entry button (only when Form Access = YES in the Users tab).
//  - Pending steps grouped into planned-date columns (Overdue / Today / ...),
//    plus Completed and All Candidates.
//
// TWO-WAY SYNC: data is re-read from the Google Sheet every 15 seconds and on
// window focus, so anything typed directly into the sheet appears here too.
// =============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  createCandidate,
  getCandidates,
  getUserByLink,
  submitStep,
  type NewEntryPayload,
  type StepSubmitData,
} from "../../lib/api";
import {
  cn,
  formatDate,
  formatDateOnly,
  getDateLabel,
  getStepStatus,
  getVisibleSteps,
  isCompleted,
  isOverdue,
  isStopped,
  isToday,
  readUserAccess,
  STEP_TITLES,
  toInputDate,
  TOTAL_STEPS,
  type Candidate,
  type UserAccess,
} from "../../lib/fms";
import NewEntryForm from "../../components/NewEntryForm";
import StepWorkflow from "../../components/StepWorkflow";

interface TaskItem {
  candidate: Candidate;
  step: number;
  planned: string;
  actual: string;
  delay: number | string;
  canSubmit: boolean;
}

export default function UserDashboardPage() {
  // The unique part of this user's personal link: /user/<link>
  const routeParams = useParams<{ link: string | string[] }>();
  const linkCode = useMemo(() => {
    const raw = routeParams?.link;
    return Array.isArray(raw) ? String(raw[0] ?? "") : String(raw ?? "");
  }, [routeParams]);

  const [loading, setLoading] = useState(true);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const [access, setAccess] = useState<UserAccess | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [section, setSection] = useState<"pending" | "completed" | "all">("pending");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [darkMode, setDarkMode] = useState(false);

  const [showNewEntry, setShowNewEntry] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [stepModal, setStepModal] = useState<{ candidate: Candidate; step: number } | null>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showToast = (message: string, type: "success" | "error") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };

  /* ------------------------------ LOADING ------------------------------ */

  const loadCandidates = useCallback(async () => {
    const res = await getCandidates();
    if (res.ok && res.data) {
      setCandidates(res.data);
      setLastSync(new Date());
    }
  }, []);

  useEffect(() => {
    if (!linkCode) {
      setLoading(false);
      setError("This link is incomplete. Please open the full link shared by your administrator.");
      return;
    }
    (async () => {
      const res = await getUserByLink(linkCode);
      if (res.ok && res.data) {
        setAccess(readUserAccess(res.data));
        setVerified(true);
        await loadCandidates();
      } else {
        setError(res.error || "This link is not recognised.");
      }
      setLoading(false);
    })();
  }, [linkCode, loadCandidates]);

  // Poll every 15s + refresh on focus so manual Google Sheet edits show up.
  useEffect(() => {
    if (!verified) return;
    const timer = setInterval(loadCandidates, 15000);
    const onFocus = () => loadCandidates();
    const onVisible = () => {
      if (document.visibilityState === "visible") loadCandidates();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [verified, loadCandidates]);

  useEffect(() => {
    if (localStorage.getItem("fms-theme") === "dark") {
      setDarkMode(true);
      document.documentElement.classList.add("dark");
    }
  }, []);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("fms-theme", next ? "dark" : "light");
  };

  /* ------------------------------ ACTIONS ------------------------------ */

  const visibleSteps = useMemo(() => (access ? getVisibleSteps(access) : []), [access]);

  /** HARD GUARD: a step that is not assigned can never be opened. */
  const openStepSubmit = useCallback(
    (candidate: Candidate, step: number) => {
      if (!access || !access.assignedSteps.includes(step)) {
        showToast(`You are not authorized to submit Step ${step}.`, "error");
        return;
      }
      if (isStopped(candidate)) {
        showToast("This process has been stopped.", "error");
        return;
      }
      if (candidate.currentStep !== step) {
        showToast(`Step ${step} is not the active step for this candidate.`, "error");
        return;
      }
      setStepModal({ candidate, step });
    },
    [access]
  );

  const handleNewEntry = async (payload: Omit<NewEntryPayload, "createdBy">) => {
    const res = await createCandidate({ ...payload, createdBy: access?.name || access?.username || "" });
    if (res.ok) {
      setShowNewEntry(false);
      showToast(res.message || "Entry saved. Step 1 has started.", "success");
      await loadCandidates();
    } else {
      showToast(res.error || "Could not save the entry.", "error");
    }
  };

  const handleStepSubmit = async (data: StepSubmitData) => {
    if (!stepModal || !access) return;
    const { candidate, step } = stepModal;
    const res = await submitStep(candidate.id, step, access.name || access.username, data);
    if (res.ok) {
      setStepModal(null);
      setDetailId(null);
      showToast(
        step === TOTAL_STEPS
          ? res.message || `Offer letter e-mail sent successfully to ${candidate.email}. Flow completed.`
          : res.message || `Step ${step} submitted.`,
        "success"
      );
      await loadCandidates();
    } else {
      showToast(res.error || "Could not submit the step.", "error");
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadCandidates();
    setRefreshing(false);
  };

  /* ------------------------------- STATES ------------------------------ */

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4" style={{ background: "var(--bg)" }}>
        <div className="w-9 h-9 border-[3px] rounded-full animate-spin"
          style={{ borderColor: "var(--border)", borderTopColor: "var(--primary)" }} />
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>Loading your dashboard...</p>
      </div>
    );
  }

  if (!verified) {
    return (
      <div className="flex items-center justify-center min-h-screen p-5" style={{ background: "var(--bg)" }}>
        <div className="text-center p-10 rounded-xl max-w-md"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
          <div className="text-4xl mb-3">⚠️</div>
          <h2 className="text-base font-bold mb-2" style={{ color: "var(--danger)" }}>Link Not Valid</h2>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>{error}</p>
        </div>
      </div>
    );
  }

  const acc = access as UserAccess;

  /* ---------------------------- BUILD TASKS ---------------------------- */

  const pending: TaskItem[] = [];
  const completed: TaskItem[] = [];

  candidates.forEach((candidate) => {
    visibleSteps.forEach((step) => {
      const row = candidate.steps[step - 1];
      const status = getStepStatus(candidate, step);
      const base = {
        candidate,
        step,
        planned: row?.planned || "",
        actual: row?.actual || "",
        delay: row?.delay ?? "",
      };
      if (status === "Completed") completed.push({ ...base, canSubmit: false });
      else if (status === "Pending") pending.push({ ...base, canSubmit: !isStopped(candidate) });
    });
  });

  const matches = (t: TaskItem) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const c = t.candidate;
    return (
      [c.id, c.name, c.mobile, c.post, c.education, c.experience, c.location, c.email, c.status]
        .some((v) => String(v).toLowerCase().includes(q)) ||
      String(STEP_TITLES[t.step] || "").toLowerCase().includes(q) ||
      `step ${t.step}`.includes(q)
    );
  };

  const pendingFiltered = pending.filter(matches);
  const completedFiltered = completed.filter(matches);

  const byDate: Record<string, TaskItem[]> = {};
  pendingFiltered.forEach((t) => {
    const key = t.planned ? toInputDate(t.planned) || "No Date" : "No Date";
    (byDate[key] ||= []).push(t);
  });
  const dateKeys = Object.keys(byDate).sort((a, b) => {
    if (a === "No Date") return 1;
    if (b === "No Date") return -1;
    return a < b ? -1 : 1;
  });

  const completedGroups = Object.values(
    completedFiltered.reduce<Record<string, { candidate: Candidate; items: TaskItem[] }>>((acc2, t) => {
      (acc2[t.candidate.id] ||= { candidate: t.candidate, items: [] }).items.push(t);
      return acc2;
    }, {})
  ).map((g) => ({ ...g, items: g.items.sort((a, b) => a.step - b.step) }));

  const searchedCandidates = candidates.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [c.id, c.name, c.mobile, c.post, c.location, c.email, c.status]
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const detailCandidate = candidates.find((c) => c.id === detailId) || null;

  /* -------------------------------- VIEW ------------------------------- */

  return (
    <div className="flex flex-col min-h-screen" style={{ background: "var(--bg)" }}>
      {/* ------------------------------ HEADER ---------------------------- */}
      <header className="flex items-center gap-3.5 px-6 py-2.5"
        style={{ background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="Logo" className="w-9 h-9 rounded-lg object-contain shrink-0" />
        <div className="min-w-0">
          <h1 className="text-sm font-bold truncate" style={{ color: "var(--text)" }}>
            Recruitment &amp; Onboarding FMS
          </h1>
          <p className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
            Saraswat Engineering Services
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2.5">
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-md whitespace-nowrap"
            style={{ color: "var(--text-faint)", background: "var(--surface-2)", border: "1px solid var(--border-light)" }}>
            <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "var(--success)" }} />
            <span>{lastSync ? `Synced ${formatDate(lastSync).split(" ").slice(-2).join(" ")}` : "Live"}</span>
          </div>
          <button onClick={toggleTheme}
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text-muted)" }}>
            {darkMode ? "☀️" : "🌙"}
          </button>
        </div>
      </header>

      {/* -------------------------------- HERO ---------------------------- */}
      <div className="px-7 py-4 text-white flex items-center justify-between flex-wrap gap-3"
        style={{ background: "linear-gradient(135deg,#1e3a5f 0%,#1e40af 50%,#2563eb 100%)" }}>
        <div className="min-w-0">
          <h2 className="text-lg font-bold">Employee Recruitment &amp; Onboarding</h2>
          <p className="text-xs opacity-80 truncate">
            Welcome, <strong>{acc.name || acc.username}</strong>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {acc.canFillForm && (
            <button onClick={() => setShowNewEntry(true)}
              className="px-3 py-1.5 rounded-md text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              style={{ background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.2)" }}>
              + New Entry
            </button>
          )}
          <button onClick={handleRefresh} disabled={refreshing}
            className="px-3 py-1.5 rounded-md text-xs font-semibold text-white cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            style={{ background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.2)", opacity: refreshing ? 0.7 : 1 }}>
            {refreshing && <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      <MyAccessBar access={acc} />

      <div className="flex flex-1">
        {/* ------------------------------ SIDEBAR -------------------------- */}
        <aside className="w-60 min-w-60 hidden md:flex flex-col" style={{ background: "var(--sidebar-bg)" }}>
          <div className="text-[10px] font-semibold uppercase tracking-wider px-5 pt-5 pb-2"
            style={{ color: "rgba(255,255,255,0.3)" }}>
            Navigation
          </div>
          {([
            { key: "pending", icon: "⏱️", label: "My Pending Steps", count: pending.length, color: "var(--primary)" },
            { key: "completed", icon: "✅", label: "Completed", count: completed.length, color: "var(--success)" },
            { key: "all", icon: "📋", label: "All Candidates", count: candidates.length, color: "#7c3aed" },
          ] as const).map((item) => (
            <button key={item.key} onClick={() => setSection(item.key)}
              className={cn(
                "flex items-center gap-2.5 px-4 py-2.5 mx-2 rounded-md text-[13px] font-medium cursor-pointer transition-all",
                section === item.key && "font-semibold"
              )}
              style={{
                color: section === item.key ? "var(--sidebar-text-active)" : "var(--sidebar-text)",
                background: section === item.key ? "var(--sidebar-active-bg)" : "transparent",
              }}>
              <span className="w-4 text-center shrink-0">{item.icon}</span>
              <span className="flex-1 text-left">{item.label}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white shrink-0"
                style={{ background: item.color }}>
                {item.count}
              </span>
            </button>
          ))}

          <div className="mt-auto px-5 py-4 space-y-1.5">
            <div className="text-[9px] font-semibold uppercase tracking-wider" style={{ color: "rgba(255,255,255,0.3)" }}>
              Legend
            </div>
            {[
              { c: "var(--danger)", t: "Overdue planned date" },
              { c: "var(--warning)", t: "Planned today" },
              { c: "var(--primary)", t: "Upcoming" },
            ].map((l) => (
              <div key={l.t} className="flex items-center gap-2 text-[10px]" style={{ color: "var(--sidebar-text)" }}>
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: l.c }} /> {l.t}
              </div>
            ))}
          </div>
        </aside>

        {/* -------------------------------- MAIN --------------------------- */}
        <main className="flex-1 min-w-0">
          <div className="p-6 pb-24 md:pb-6">
            <div className="mb-5 relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base">🔍</span>
              <input value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by candidate name, ID, mobile, post, location, step..."
                className="w-full pl-10 pr-10 py-2.5 rounded-lg text-sm outline-none"
                style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }} />
              {search && (
                <button onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-xs cursor-pointer"
                  style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>
                  ✕
                </button>
              )}
            </div>

            {/* ============================ PENDING ======================== */}
            {section === "pending" && (
              <>
                <h3 className="text-base font-bold flex items-center gap-2 mb-3" style={{ color: "var(--text)" }}>
                  My Pending Steps
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full text-white"
                    style={{ background: "var(--primary)" }}>
                    {pendingFiltered.length}
                  </span>
                </h3>

                {visibleSteps.length === 0 ? (
                  <EmptyState icon="🔒" title="No Steps Assigned"
                    text="Ask your administrator to give you step access from the Admin page." />
                ) : pendingFiltered.length === 0 ? (
                  <EmptyState icon="🎉" title="All Caught Up!"
                    text="There is no pending work on the steps assigned to you." />
                ) : (
                  <div className="flex gap-4 overflow-x-auto pt-1 pb-4">
                    {dateKeys.map((key) => {
                      const tasks = byDate[key];
                      const overdue = key !== "No Date" && isOverdue(key);
                      const today = key !== "No Date" && isToday(key);
                      const accent = overdue ? "var(--danger)" : today ? "var(--warning)" : "var(--primary)";
                      return (
                        <div key={key} className="min-w-[330px] max-w-[380px] flex-1 rounded-xl overflow-hidden"
                          style={{
                            border: today ? "1.5px solid #f59e0b" : "1px solid var(--border)",
                            background: "var(--surface)",
                          }}>
                          <div className="px-4 py-3.5"
                            style={{ borderBottom: `2px solid ${accent}`, background: today ? "rgba(245,158,11,0.06)" : "transparent" }}>
                            <div className="flex items-center gap-2.5">
                              <div className="text-lg shrink-0">{overdue ? "🔴" : today ? "🟡" : "🟢"}</div>
                              <div className="flex-1 min-w-0">
                                <h4 className="text-[13px] font-bold flex items-center gap-1.5 flex-wrap" style={{ color: "var(--text)" }}>
                                  {getDateLabel(key)}
                                  {key !== "No Date" && (
                                    <span className="text-[10px] font-normal whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                                      ({formatDateOnly(key)})
                                    </span>
                                  )}
                                  {today && <Pill bg="#f59e0b" color="#fff">TODAY</Pill>}
                                  {overdue && <Pill bg="#dc2626" color="#fff">OVERDUE</Pill>}
                                </h4>
                                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{tasks.length} task(s)</p>
                              </div>
                            </div>
                          </div>

                          <div className="p-2.5 flex flex-col gap-2 max-h-[600px] overflow-y-auto">
                            {tasks.map((t) => (
                              <div key={`${t.candidate.id}-${t.step}`}
                                onClick={() => setDetailId(t.candidate.id)}
                                className="p-3 rounded-lg cursor-pointer transition-all hover:shadow-md"
                                style={{
                                  background: "var(--surface-2)",
                                  border: "1px solid var(--border-light)",
                                  borderLeft: `3px solid ${accent}`,
                                }}>
                                <div className="flex items-center gap-2.5 mb-2">
                                  <div className="w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold text-white shrink-0"
                                    style={{ background: accent }}>
                                    {t.step}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <h5 className="text-[13px] font-semibold truncate" style={{ color: "var(--text)" }}>
                                      {t.candidate.id} · {t.candidate.name}
                                    </h5>
                                    <p className="text-[10px] truncate" style={{ color: "var(--text-muted)" }}>
                                      {t.candidate.post}{t.candidate.location ? ` · ${t.candidate.location}` : ""}
                                    </p>
                                  </div>
                                </div>

                                <div className="text-[11px] flex flex-wrap items-center gap-x-2 gap-y-1"
                                  style={{ color: "var(--text-muted)" }}>
                                  <span className="font-bold whitespace-nowrap" style={{ color: "var(--text)" }}>
                                    Step {t.step}
                                  </span>
                                  <span className="truncate">{STEP_TITLES[t.step]}</span>
                                  <span className="ml-auto text-[9px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap"
                                    style={{ background: "rgba(37,99,235,0.10)", color: "var(--primary)", border: "1px solid var(--primary)" }}>
                                    ASSIGNED TO YOU
                                  </span>
                                </div>

                                {t.canSubmit && (
                                  <div className="flex justify-end mt-2.5">
                                    <button
                                      onClick={(e) => { e.stopPropagation(); openStepSubmit(t.candidate, t.step); }}
                                      className="px-3 py-1.5 rounded-md text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                                      style={{ background: "var(--success)" }}>
                                      Submit Step {t.step}
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* =========================== COMPLETED ======================= */}
            {section === "completed" && (
              <>
                <h3 className="text-base font-bold flex items-center gap-2 mb-4" style={{ color: "var(--text)" }}>
                  Completed Steps
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full text-white"
                    style={{ background: "var(--success)" }}>
                    {completedGroups.length}
                  </span>
                </h3>
                {completedGroups.length === 0 ? (
                  <EmptyState icon="📭" title="Nothing Completed Yet" text="Steps you submit will be listed here." />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {completedGroups.map((g) => (
                      <div key={g.candidate.id} onClick={() => setDetailId(g.candidate.id)}
                        className="p-4 rounded-xl cursor-pointer transition-all hover:shadow-md flex flex-col"
                        style={{ background: "var(--surface)", border: "1px solid var(--border)", borderLeft: "4px solid var(--success)" }}>
                        <div className="flex items-center gap-2.5 mb-3">
                          <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                            style={{ background: "var(--success)" }}>✓</div>
                          <div className="flex-1 min-w-0">
                            <h4 className="text-[13px] font-bold truncate" style={{ color: "var(--text)" }}>{g.candidate.name}</h4>
                            <p className="text-[10px] truncate" style={{ color: "var(--text-muted)" }}>
                              {g.candidate.id} · {g.candidate.post}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {g.items.map((t) => (
                            <span key={t.step} className="text-[9px] font-bold px-2 py-0.5 rounded whitespace-nowrap"
                              style={{ background: "rgba(5,150,105,0.08)", color: "var(--success)" }}>
                              Step {t.step}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ============================= ALL =========================== */}
            {section === "all" && (
              <>
                <h3 className="text-base font-bold flex items-center gap-2 mb-4" style={{ color: "var(--text)" }}>
                  All Candidates
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full text-white" style={{ background: "#7c3aed" }}>
                    {searchedCandidates.length}
                  </span>
                </h3>
                {searchedCandidates.length === 0 ? (
                  <EmptyState icon="📋" title="No Candidates" text="Submit a new entry to start the flow." />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {searchedCandidates.map((c) => (
                      <CandidateCard key={c.id} candidate={c} onOpen={() => setDetailId(c.id)} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* --------------------------- MOBILE NAV --------------------------- */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50"
        style={{ background: "var(--sidebar-bg)", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex justify-around items-center py-2">
          {([
            { key: "pending", icon: "⏱️", label: "Pending" },
            { key: "completed", icon: "✅", label: "Done" },
            { key: "all", icon: "📋", label: "All" },
          ] as const).map((item) => (
            <button key={item.key} onClick={() => setSection(item.key)}
              className="flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-md text-[10px] font-semibold cursor-pointer min-w-[64px]"
              style={{
                color: section === item.key ? "#fff" : "var(--sidebar-text)",
                background: section === item.key ? "var(--sidebar-active-bg)" : "transparent",
              }}>
              <span>{item.icon}</span><span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ----------------------------- MODALS ---------------------------- */}
      {showNewEntry && (
        <Modal onClose={() => setShowNewEntry(false)} maxWidth="620px">
          <h2 className="text-base font-bold pb-3.5 mb-4"
            style={{ color: "var(--text)", borderBottom: "1px solid var(--border)" }}>
            New Entry — Candidate Form
          </h2>
          <NewEntryForm onSubmit={handleNewEntry} onCancel={() => setShowNewEntry(false)} />
        </Modal>
      )}

      {detailCandidate && (
        <Modal onClose={() => setDetailId(null)} maxWidth="720px">
          <CandidateDetail candidate={detailCandidate} access={acc} visibleSteps={visibleSteps}
            onClose={() => setDetailId(null)}
            onSubmitStep={(step) => { setDetailId(null); openStepSubmit(detailCandidate, step); }} />
        </Modal>
      )}

      {stepModal && (
        <Modal onClose={() => setStepModal(null)} maxWidth="600px">
          <StepWorkflow candidate={stepModal.candidate} stepNum={stepModal.step}
            onSubmit={handleStepSubmit} onCancel={() => setStepModal(null)} />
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

/* ============================== MY ACCESS BAR ============================ */

function MyAccessBar({ access }: { access: UserAccess }) {
  const none = access.assignedSteps.length === 0;
  return (
    <div >
      

      {none && (
        <p className="text-[11px] mt-2 font-semibold" style={{ color: "var(--danger)" }}>
          No steps assigned yet. Ask your administrator to set your Step Access in the Admin page.
        </p>
      )}
    </div>
  );
}

/* ============================ CANDIDATE CARD ============================ */

function CandidateCard({ candidate, onOpen }: { candidate: Candidate; onOpen: () => void }) {
  const stopped = isStopped(candidate);
  const done = isCompleted(candidate);
  const accent = stopped ? "var(--danger)" : done ? "var(--success)" : "var(--primary)";
  const doneCount = candidate.steps.filter((s) => s.actual).length;

  return (
    <div onClick={onOpen} className="p-4 rounded-xl cursor-pointer transition-all hover:shadow-md"
      style={{ background: "var(--surface)", border: "1px solid var(--border)", borderLeft: `4px solid ${accent}` }}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <h4 className="text-[13px] font-bold truncate" style={{ color: "var(--text)" }}>{candidate.name}</h4>
          <p className="text-[10px] truncate" style={{ color: "var(--text-muted)" }}>
            {candidate.id} · {candidate.post}
          </p>
        </div>
        <Pill bg={`${accent}1a`} color={accent} border={accent}>
          {stopped ? "STOPPED" : done ? "COMPLETED" : `STEP ${candidate.currentStep}`}
        </Pill>
      </div>

      <div className="h-1.5 rounded-full overflow-hidden mb-2" style={{ background: "var(--surface-3)" }}>
        <div className="h-full rounded-full transition-all"
          style={{ width: `${(doneCount / TOTAL_STEPS) * 100}%`, background: accent }} />
      </div>

      <div className="text-[10px] space-y-0.5" style={{ color: "var(--text-muted)" }}>
        <div>{doneCount} of {TOTAL_STEPS} steps completed</div>
        {candidate.timestamp && <div>Submitted: {candidate.timestamp}</div>}
      </div>
    </div>
  );
}

/* =========================== CANDIDATE DETAIL =========================== */

function CandidateDetail({
  candidate,
  access,
  visibleSteps,
  onClose,
  onSubmitStep,
}: {
  candidate: Candidate;
  access: UserAccess;
  visibleSteps: number[];
  onClose: () => void;
  onSubmitStep: (step: number) => void;
}) {
  const stopped = isStopped(candidate);

  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold truncate" style={{ color: "var(--text)" }}>{candidate.name}</h2>
          <p className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
            {candidate.id} · {candidate.post} · {candidate.status}
          </p>
        </div>
        <button onClick={onClose} className="text-lg cursor-pointer leading-none shrink-0" style={{ color: "var(--text-muted)" }}>✕</button>
      </div>

      {stopped && (
        <div className="mb-4 p-3 rounded-lg"
          style={{ background: "rgba(220,38,38,0.06)", border: "1px solid rgba(220,38,38,0.2)" }}>
          <p className="text-[11px] font-bold" style={{ color: "var(--danger)" }}>
            This process has been STOPPED. No further steps can be submitted.
          </p>
        </div>
      )}

      <div className="mb-5 p-4 rounded-lg" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
        <InfoRow label="Entry ID" value={candidate.id} />
        <InfoRow label="Form Submitted" value={candidate.timestamp} />
        <InfoRow label="Candidate Name" value={candidate.name} />
        <InfoRow label="Mobile No" value={candidate.mobile} />
        <InfoRow label="Post Applied For" value={candidate.post} />
        <InfoRow label="Education" value={candidate.education} />
        <InfoRow label="Experience" value={candidate.experience} />
        <InfoRow label="Location" value={candidate.location} />
        <InfoRow label="E-mail Id" value={candidate.email} />
        <InfoRow label="Remark" value={candidate.remark} />
        <InfoRow label="Created By" value={candidate.createdBy} />
        {candidate.resumeUrl && /^https?:/i.test(candidate.resumeUrl) && (
          <div className="flex items-start gap-2.5 py-1.5">
            <span className="text-[11px] font-semibold shrink-0" style={{ color: "var(--text-muted)", width: "126px" }}>Resume</span>
            <a href={candidate.resumeUrl} target="_blank" rel="noopener noreferrer"
              className="text-[11px] font-semibold px-2 py-0.5 rounded"
              style={{ color: "var(--primary)", background: "var(--primary-bg)", border: "1px solid var(--primary)" }}>
              Open Resume
            </a>
          </div>
        )}
      </div>

      <h3 className="text-sm font-bold mb-3" style={{ color: "var(--text)" }}>
        Step Progress{" "}
        <span className="text-[10px] font-normal" style={{ color: "var(--text-muted)" }}>
          (only your assigned steps)
        </span>
      </h3>

      {visibleSteps.length === 0 && (
        <p className="text-xs mb-4" style={{ color: "var(--danger)" }}>
          You have no assigned steps. Contact your administrator.
        </p>
      )}

      <div>
        {visibleSteps.map((s, idx) => {
          const row = candidate.steps[s - 1];
          const status = getStepStatus(candidate, s);
          const done = status === "Completed";
          const active = status === "Pending";
          const last = idx === visibleSteps.length - 1;
          const canSubmit = active && !stopped && access.assignedSteps.includes(s);
          const payload = candidate.stepData?.[`step${s}`];
          const emailInfo = payload?.email;

          return (
            <div key={s} className="flex gap-3.5 relative pb-5 last:pb-0">
              {!last && <div className="absolute left-[15px] top-[38px] bottom-0 w-0.5" style={{ background: "var(--border)" }} />}

              <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 z-10"
                style={{
                  background: done ? "var(--success)" : active ? "var(--primary)" : "var(--surface-3)",
                  color: done || active ? "#fff" : "var(--text-faint)",
                  border: status === "Locked" ? "2px solid var(--border)" : "none",
                }}>
                {done ? "✓" : s}
              </div>

              <div className="flex-1 min-w-0 rounded-xl p-3.5"
                style={{
                  background: active ? "var(--primary-bg)" : "var(--surface-2)",
                  border: `1px solid ${active ? "var(--primary)" : "var(--border)"}`,
                }}>
                <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                  <span className="text-[13px] font-bold" style={{ color: "var(--text)" }}>
                    Step {s}: {STEP_TITLES[s]}
                  </span>
                  <Pill
                    bg={done ? "rgba(5,150,105,0.08)" : active ? "rgba(217,119,6,0.1)" : "var(--surface-3)"}
                    color={done ? "var(--success)" : active ? "#b45309" : "var(--text-faint)"}>
                    {status}
                  </Pill>
                </div>

                <div className="text-[11px] space-y-1" style={{ color: "var(--text-muted)" }}>
                  {row?.planned && <div><span className="font-semibold">Planned:</span> {row.planned}</div>}
                  {row?.actual && <div><span className="font-semibold">Actual:</span> {row.actual}</div>}
                  {row?.delay !== "" && row?.delay !== undefined && (
                    <div>
                      <span className="font-semibold">Delay:</span>{" "}
                      <span style={{ color: Number(row.delay) > 0 ? "var(--danger)" : "var(--success)" }}>
                        {row.delay} day(s)
                      </span>
                    </div>
                  )}
                  {payload?.by && <div className="truncate"><span className="font-semibold">By:</span> {payload.by}</div>}
                  {emailInfo && (
                    <div className="p-2 rounded mt-1"
                      style={{
                        background: emailInfo.sent ? "rgba(5,150,105,0.06)" : "rgba(220,38,38,0.06)",
                        border: `1px solid ${emailInfo.sent ? "rgba(5,150,105,0.25)" : "rgba(220,38,38,0.25)"}`,
                      }}>
                      <span className="font-bold" style={{ color: emailInfo.sent ? "var(--success)" : "var(--danger)" }}>
                        {emailInfo.sent ? "Offer letter e-mail sent successfully" : "E-mail failed"}
                      </span>
                      <span className="block">{emailInfo.to}</span>
                    </div>
                  )}

                  {canSubmit && (
                    <button onClick={() => onSubmitStep(s)}
                      className="mt-2 px-3 py-1.5 rounded-md text-[11px] font-semibold text-white cursor-pointer"
                      style={{ background: "var(--success)" }}>
                      Submit Step {s}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-5 text-right">
        <button onClick={onClose} className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
          style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
          Close
        </button>
      </div>
    </div>
  );
}

/* ============================== SMALL PARTS ============================== */

function InfoRow({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2.5 py-1.5">
      <span className="text-[11px] font-semibold shrink-0" style={{ color: "var(--text-muted)", width: "126px" }}>{label}</span>
      <span className="text-xs font-medium flex-1 min-w-0 break-words" style={{ color: "var(--text)" }}>{value}</span>
    </div>
  );
}

function Pill({
  children, bg, color, border,
}: { children: React.ReactNode; bg: string; color: string; border?: string }) {
  return (
    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap uppercase"
      style={{ background: bg, color, border: border ? `1px solid ${border}` : "none" }}>
      {children}
    </span>
  );
}

function EmptyState({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="text-center py-12" style={{ color: "var(--text-muted)" }}>
      <div className="text-4xl mb-3">{icon}</div>
      <h3 className="text-base font-bold mb-1" style={{ color: "var(--text)" }}>{title}</h3>
      <p className="text-xs">{text}</p>
    </div>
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