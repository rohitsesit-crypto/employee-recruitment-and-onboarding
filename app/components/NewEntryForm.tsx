"use client";

// =============================================================================
// app/components/NewEntryForm.tsx
// The primary candidate form (opened by the "New Entry" button on the user page).
// Fields exactly as specified: Candidate name, Mobile No, Post applied for,
// Education, Experience, Location, E-mail Id, Resume upload, Remark.
// The resume is converted to base64 here and stored in Google Drive by the
// Apps Script backend.
// =============================================================================

import { useState } from "react";
import { fileToBase64 } from "../lib/fms";
import type { NewEntryPayload } from "../lib/api";

interface Props {
  onSubmit: (payload: Omit<NewEntryPayload, "createdBy">) => Promise<void>;
  onCancel: () => void;
}

const FIELD_STYLE: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  color: "var(--text)",
};

export default function NewEntryForm({ onSubmit, onCancel }: Props) {
  const [form, setForm] = useState({
    name: "",
    mobile: "",
    post: "",
    education: "",
    experience: "",
    location: "",
    email: "",
    remark: "",
  });
  const [resume, setResume] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!form.name.trim()) return setError("Candidate name is required.");
    if (!/^\d{7,15}$/.test(form.mobile.replace(/\D/g, ""))) return setError("Enter a valid mobile number.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError("Enter a valid e-mail id.");
    if (!form.post.trim()) return setError("Post applied for is required.");
    if (resume && resume.size > 8 * 1024 * 1024) return setError("Resume must be 8 MB or smaller.");

    setBusy(true);
    try {
      let extra: Partial<NewEntryPayload> = {};
      if (resume) {
        const f = await fileToBase64(resume);
        extra = { resumeBase64: f.base64, resumeMime: f.mime, resumeName: f.name };
      }
      await onSubmit({ ...form, ...extra });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {error && (
        <div className="p-2.5 rounded-md text-[11px] font-semibold"
          style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", color: "var(--danger)" }}>
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Field label="Candidate Name" required>
          <input value={form.name} onChange={set("name")} placeholder="Full name"
            className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
        </Field>

        <Field label="Mobile No" required>
          <input value={form.mobile} onChange={set("mobile")} inputMode="tel" placeholder="10 digit number"
            className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
        </Field>

        <Field label="Post Applied For" required>
          <input value={form.post} onChange={set("post")} placeholder="e.g. Site Engineer"
            className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
        </Field>

        <Field label="Education">
          <input value={form.education} onChange={set("education")} placeholder="e.g. B.E. Mechanical"
            className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
        </Field>

        <Field label="Experience">
          <input value={form.experience} onChange={set("experience")} placeholder="e.g. 3 years"
            className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
        </Field>

        <Field label="Location">
          <input value={form.location} onChange={set("location")} placeholder="City"
            className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
        </Field>

        <Field label="E-mail Id" required>
          <input value={form.email} onChange={set("email")} type="email" placeholder="candidate@email.com"
            className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
        </Field>

        <Field label="Resume Upload">
          <input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            onChange={(e) => setResume(e.target.files?.[0] || null)}
            className="w-full px-3 py-1.5 rounded-md text-[11px] outline-none" style={FIELD_STYLE} />
          {resume && (
            <p className="text-[10px] mt-1" style={{ color: "var(--text-faint)" }}>
              {resume.name} ({(resume.size / 1024).toFixed(0)} KB)
            </p>
          )}
        </Field>
      </div>

      <Field label="Remark">
        <textarea value={form.remark} onChange={set("remark")} rows={3} placeholder="Any additional note"
          className="w-full px-3 py-2 rounded-md text-xs outline-none resize-y" style={FIELD_STYLE} />
      </Field>

      <p className="text-[10px]" style={{ color: "var(--text-faint)" }}>
        After submission, Step 1 starts automatically. Its planned date is 1 working day later
        (Sundays and holidays are skipped).
      </p>

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} disabled={busy}
          className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
          style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
          Cancel
        </button>
        <button type="submit" disabled={busy}
          className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer flex items-center gap-2"
          style={{ background: "var(--primary)", opacity: busy ? 0.7 : 1 }}>
          {busy && <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
          {busy ? "Submitting..." : "Submit Entry"}
        </button>
      </div>
    </form>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
        {label} {required && <span style={{ color: "var(--danger)" }}>*</span>}
      </label>
      {children}
    </div>
  );
}