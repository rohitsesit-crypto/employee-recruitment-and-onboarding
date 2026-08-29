"use client";

// =============================================================================
// app/components/OfferLetterForm.tsx
// Step 16 form. Three categories with different field sets:
//
//  PF SES        -> CTC, BONUS, LCA, TRAVEL EXPENSES, PROFESSIONAL TAX  (textboxes)
//  NON PF SES    -> CTC, PROFESSIONAL TAX (textboxes)
//                   + Bonus / LCA / Travel Expense as checkboxes; ticking one
//                     reveals its textbox and then the amount becomes mandatory.
//  NON PF NISHU  -> CTC, BONUS, PROFESSIONAL TAX (textboxes)
//
// On submit, the backend builds the PDF offer letter (logo only for PF SES and
// NON PF SES) and e-mails it to the candidate's e-mail from the primary form.
// =============================================================================

import { useMemo, useState } from "react";
import { OFFER_TYPES, type OfferData, type OfferTypeKey } from "../lib/fms";

interface Props {
  candidateName: string;
  candidateEmail: string;
  defaultDesignation: string;
  /** Pre-filled from the candidate's Location captured in the primary form. */
  defaultPlaceOfPosting: string;
  onSubmit: (offer: OfferData) => Promise<void>;
  onCancel: () => void;
}

const FIELD_STYLE: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  color: "var(--text)",
};

const TYPE_ORDER: OfferTypeKey[] = ["PF_SES", "NON_PF_SES", "NON_PF_NISHU"];

export default function OfferLetterForm({
  candidateName,
  candidateEmail,
  defaultDesignation,
  defaultPlaceOfPosting,
  onSubmit,
  onCancel,
}: Props) {
  const [type, setType] = useState<OfferTypeKey | "">("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [designation, setDesignation] = useState(defaultDesignation);
  const [dateOfJoining, setDateOfJoining] = useState("");
  const [placeOfPosting, setPlaceOfPosting] = useState(defaultPlaceOfPosting);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const def = useMemo(() => (type ? OFFER_TYPES[type] : null), [type]);

  const setValue = (key: string, v: string) => setValues((p) => ({ ...p, [key]: v }));

  const toggleOptional = (key: string) =>
    setEnabled((p) => {
      const next = { ...p, [key]: !p[key] };
      if (!next[key]) setValues((pv) => ({ ...pv, [key]: "" }));
      return next;
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!type || !def) return setError("Please choose PF SES, NON PF SES or NON PF NISHU.");
    if (!candidateEmail) return setError("Candidate e-mail id is empty. Update the primary form first.");

    for (const key of def.required) {
      if (!String(values[key] || "").trim()) return setError(`${key} is required.`);
    }
    for (const key of def.optional) {
      if (enabled[key] && !String(values[key] || "").trim()) {
        return setError(`${key} is ticked, so please enter its amount.`);
      }
    }

    setBusy(true);
    try {
      await onSubmit({
        type,
        values,
        enabled,
        designation: designation.trim(),
        dateOfJoining,
        placeOfPosting: placeOfPosting.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-2.5 rounded-md text-[11px] font-semibold"
          style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", color: "var(--danger)" }}>
          {error}
        </div>
      )}

      <div className="p-3 rounded-lg text-[11px]"
        style={{ background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text-muted)" }}>
        Offer letter will be e-mailed as a PDF to{" "}
        <strong style={{ color: "var(--text)" }}>{candidateEmail || "— no e-mail on file —"}</strong>{" "}
        for <strong style={{ color: "var(--text)" }}>{candidateName}</strong>.
        {def && (
          <span className="block mt-1">
            Letterhead: <strong style={{ color: "var(--text)" }}>{def.company}</strong> · Category{" "}
            <strong style={{ color: "var(--text)" }}>{def.category}</strong> ·{" "}
            {def.logo ? "logo printed at top" : "no logo"}
          </span>
        )}
      </div>

      {/* ---------- category ---------- */}
      <div>
        <label className="block text-[11px] font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
          Offer Category <span style={{ color: "var(--danger)" }}>*</span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {TYPE_ORDER.map((key) => {
            const active = type === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => { setType(key); setValues({}); setEnabled({}); setError(""); }}
                className="px-3 py-2.5 rounded-lg text-[11px] font-bold cursor-pointer text-left"
                style={{
                  background: active ? "var(--primary)" : "var(--surface-2)",
                  color: active ? "#ffffff" : "var(--text)",
                  border: `1px solid ${active ? "var(--primary)" : "var(--border)"}`,
                }}
              >
                {OFFER_TYPES[key].label}
                <span className="block text-[9px] font-semibold mt-0.5" style={{ opacity: 0.8 }}>
                  {OFFER_TYPES[key].logo ? "With logo" : "Without logo"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {def && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                Designation
              </label>
              <input value={designation} onChange={(e) => setDesignation(e.target.value)}
                placeholder="Post offered"
                className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                Expected Date of Joining
              </label>
              <input type="date" value={dateOfJoining} onChange={(e) => setDateOfJoining(e.target.value)}
                className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                Initial Place of Posting
              </label>
              <input value={placeOfPosting} onChange={(e) => setPlaceOfPosting(e.target.value)}
                placeholder="e.g. Mumbai"
                className="w-full px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
              <p className="text-[10px] mt-1" style={{ color: "var(--text-faint)" }}>
                Printed in the letter as &quot;... place of posting will be at <em>this</em> Office&quot;.
              </p>
            </div>
          </div>

          {/* mandatory amounts */}
          <div className="space-y-2.5">
            <h4 className="text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--text-secondary)" }}>
              Compensation Details
            </h4>
            {def.required.map((key) => (
              <div key={key} className="flex items-center gap-3">
                <label className="text-[11px] font-semibold shrink-0" style={{ color: "var(--text)", width: "168px" }}>
                  {key} <span style={{ color: "var(--danger)" }}>*</span>
                </label>
                <input value={values[key] || ""} onChange={(e) => setValue(key, e.target.value)}
                  placeholder="Enter amount"
                  className="flex-1 min-w-0 px-3 py-2 rounded-md text-xs outline-none" style={FIELD_STYLE} />
              </div>
            ))}
          </div>

          {/* optional (checkbox reveals textbox) */}
          {def.optional.length > 0 && (
            <div className="space-y-2.5 p-3 rounded-lg" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
              <h4 className="text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--text-secondary)" }}>
                Optional Components — tick to include
              </h4>
              {def.optional.map((key) => (
                <div key={key}>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={!!enabled[key]} onChange={() => toggleOptional(key)}
                      className="w-4 h-4 cursor-pointer shrink-0" style={{ accentColor: "var(--primary)" }} />
                    <span className="text-[11px] font-semibold" style={{ color: "var(--text)" }}>{key}</span>
                  </label>
                  {enabled[key] && (
                    <input value={values[key] || ""} onChange={(e) => setValue(key, e.target.value)}
                      placeholder={`Enter ${key} amount`}
                      className="w-full mt-1.5 ml-6 px-3 py-2 rounded-md text-xs outline-none"
                      style={{ ...FIELD_STYLE, width: "calc(100% - 24px)" }} />
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} disabled={busy}
          className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
          style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
          Cancel
        </button>
        <button type="submit" disabled={busy || !type}
          className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer flex items-center gap-2"
          style={{ background: "var(--success)", opacity: busy || !type ? 0.7 : 1 }}>
          {busy && <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
          {busy ? "Sending offer letter..." : "Submit & Send Offer Letter"}
        </button>
      </div>
    </form>
  );
}