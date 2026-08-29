// =============================================================================
// app/page.tsx  —  Landing page
// Admin goes to /admin, creates users and generates each user's personal link.
// Users never come here; they open their own /user/<their-code> link directly.
// =============================================================================

import Link from "next/link";

const STEPS = [
  "Received details of employee from job portals",
  "Selected candidate follow up 1",
  "Selected candidate follow up 2",
  "Shortlisting CV",
  "Send pre-interview form",
  "Shortlisting from pre-interview form",
  "Schedule Interview",
  "Interview",
  "Induction",
  "Checking documents",
  "Meet Intro",
  "Adding WhatsApp",
  "Adding in PF, ESIC according to the requirement",
  "Add name in attendance",
  "Provide attendance system",
  "Offer Letter",
];

export default function Home() {
  return (
    <main className="min-h-screen" style={{ background: "var(--bg)" }}>
      <div className="px-7 py-14 text-white"
        style={{ background: "linear-gradient(135deg,#1e3a5f 0%,#1e40af 50%,#2563eb 100%)" }}>
        <div className="max-w-5xl mx-auto">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-80 mb-2">
            Saraswat Engineering Services
          </p>
          <h1 className="text-3xl font-bold mb-2">Employee Recruitment &amp; Onboarding FMS</h1>
          <p className="text-sm opacity-85 max-w-2xl">
            A 16-step flow monitoring system running entirely on Google Sheets, with Apps Script
            handling every operation — resume uploads, working-day planned dates and the offer
            letter PDF e-mail.
          </p>
          <div className="flex flex-wrap gap-2.5 mt-6">
            <Link href="/admin"
              className="px-4 py-2.5 rounded-lg text-xs font-bold"
              style={{ background: "#ffffff", color: "#1e40af" }}>
              Open Admin Page
            </Link>
            <a href="/user"
              className="px-4 py-2.5 rounded-lg text-xs font-bold text-white"
              style={{ background: "rgba(255,255,255,0.14)", border: "1px solid rgba(255,255,255,0.28)" }}>
              About User Links
            </a>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-7 py-10 grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            title: "Admin Page",
            body: "Add users, set Form Access, assign which steps each user performs, generate every user's personal dashboard link and manage the Holiday & Sunday list.",
          },
          {
            title: "User Page",
            body: "Opened with a personal link — no login. The user only sees the steps assigned to them, grouped by planned date, and can submit each step in turn.",
          },
          {
            title: "Google Sheets",
            body: "Candidates, Users, Holiday&Sunday and Settings tabs. Edit anything by hand and the UI reflects it within 15 seconds — it truly works from both sides.",
          },
        ].map((c) => (
          <div key={c.title} className="p-5 rounded-xl"
            style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
            <h2 className="text-sm font-bold mb-1.5" style={{ color: "var(--text)" }}>{c.title}</h2>
            <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>{c.body}</p>
          </div>
        ))}
      </div>

      <div className="max-w-5xl mx-auto px-7 pb-16">
        <h2 className="text-base font-bold mb-3" style={{ color: "var(--text)" }}>The 16 Steps</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {STEPS.map((name, i) => (
            <div key={name} className="p-3 rounded-lg flex items-start gap-2.5"
              style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
              <span className="w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                style={{ background: i === 15 ? "var(--success)" : "var(--primary)" }}>
                {i + 1}
              </span>
              <span className="text-[11px] font-medium leading-snug" style={{ color: "var(--text)" }}>{name}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] mt-4" style={{ color: "var(--text-muted)" }}>
          Planned dates always skip Sundays and every date listed in the Holiday&amp;Sunday tab. Step 4
          and Step 8 can stop the whole process. Step 16 e-mails the offer letter as a PDF.
        </p>
      </div>
    </main>
  );
}