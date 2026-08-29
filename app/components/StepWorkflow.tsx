"use client";

// =============================================================================
// app/components/StepWorkflow.tsx
// Renders the correct submit UI for whichever of the 16 steps is active:
//
//  CHECKBOX  (1,2,3,5,6,9,11,12,13,14,15) -> single "Yes" tick + Submit
//  YES_NO    (4)   -> Yes goes to step 5, No stops the whole process
//  DATE      (7)   -> calendar; the picked date becomes step 8 planned date
//  SELECTED  (8)   -> Selected goes to step 9, Not Selected stops the process
//  DOCUMENTS (10)  -> 9 mandatory checkboxes, Submit stays disabled until all
//  OFFER     (16)  -> OfferLetterForm -> PDF offer letter e-mail
// =============================================================================

import { useState } from "react";
import {
  DOC_ITEMS,
  formatDate,
  getStepDef,
  type Candidate,
  type OfferData,
} from "../lib/fms";
import type { StepSubmitData } from "../lib/api";
import OfferLetterForm from "./OfferLetterForm";

interface Props {
  candidate: Candidate;
  stepNum: number;
  onSubmit: (data: StepSubmitData) => Promise<void>;
  onCancel: () => void;
}

export default function StepWorkflow({ candidate, stepNum, onSubmit, onCancel }: Props) {
  const def = getStepDef(stepNum);
  const row = candidate.steps[stepNum - 1];

  const [confirmed, setConfirmed] = useState(false);
  const [interviewDate, setInterviewDate] = useState("");
  const [docs, setDocs] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!def) return <p className="text-xs" style={{ color: "var(--danger)" }}>Unknown step.</p>;

  const allDocsTicked = DOC_ITEMS.every((item) => docs[item] === true);
  const tickedCount = DOC_ITEMS.filter((item) => docs[item]).length;

  const send = async (data: StepSubmitData) => {
    setBusy(true);
    setError("");
    try {
      await onSubmit(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const Header = (
    <div className="mb-4 pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold truncate" style={{ color: "var(--text)" }}>
            Step {stepNum}: {def.name}
          </h2>
          <p className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
            {candidate.id} · {candidate.name} · {candidate.post}
          </p>
        </div>
        <button type="button" onClick={onCancel} className="text-lg cursor-pointer leading-none shrink-0"
          style={{ color: "var(--text-muted)" }}>
          ✕
        </button>
      </div>
      {row?.planned && (
        <p className="text-[10px] mt-1.5" style={{ color: "var(--text-faint)" }}>
          Planned date: <strong style={{ color: "var(--text-secondary)" }}>{formatDate(row.planned)}</strong> · {def.rule}
        </p>
      )}
    </div>
  );

  const ErrorBox = error ? (
    <div className="mb-3 p-2.5 rounded-md text-[11px] font-semibold"
      style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", color: "var(--danger)" }}>
      {error}
    </div>
  ) : null;

  const Spinner = <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />;

  /* ----------------------------- OFFER (16) ----------------------------- */
  if (def.ui === "OFFER") {
    return (
      <div>
        {Header}
        {ErrorBox}
        <OfferLetterForm
          candidateName={candidate.name}
          candidateEmail={candidate.email}
          defaultDesignation={candidate.post}
          defaultPlaceOfPosting={candidate.location}
          onSubmit={(offer: OfferData) => send({ offer })}
          onCancel={onCancel}
        />
      </div>
    );
  }

  /* --------------------------- DOCUMENTS (10) --------------------------- */
  if (def.ui === "DOCUMENTS") {
    return (
      <div>
        {Header}
        {ErrorBox}
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--text-secondary)" }}>
            Document Checklist
          </h4>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded"
            style={{
              background: allDocsTicked ? "rgba(5,150,105,0.10)" : "rgba(217,119,6,0.12)",
              color: allDocsTicked ? "var(--success)" : "#b45309",
            }}>
            {tickedCount} / {DOC_ITEMS.length} ticked
          </span>
        </div>

        <div className="space-y-1.5 mb-3">
          {DOC_ITEMS.map((item) => (
            <label key={item} className="flex items-start gap-2.5 p-2.5 rounded-lg cursor-pointer"
              style={{
                background: docs[item] ? "rgba(5,150,105,0.05)" : "var(--surface-2)",
                border: `1px solid ${docs[item] ? "rgba(5,150,105,0.25)" : "var(--border)"}`,
              }}>
              <input type="checkbox" checked={!!docs[item]}
                onChange={() => setDocs((p) => ({ ...p, [item]: !p[item] }))}
                className="w-4 h-4 mt-0.5 cursor-pointer shrink-0" style={{ accentColor: "var(--success)" }} />
              <span className="text-[11px] font-medium" style={{ color: "var(--text)" }}>{item}</span>
            </label>
          ))}
        </div>

        {!allDocsTicked && (
          <p className="text-[10px] mb-3 font-semibold" style={{ color: "#b45309" }}>
            All documents must be ticked before this step can be submitted.
          </p>
        )}

        <Actions
          onCancel={onCancel}
          busy={busy}
          primary={{
            label: "Submit Step 10",
            disabled: !allDocsTicked,
            background: "var(--success)",
            onClick: () => send({ documents: docs }),
          }}
        />
      </div>
    );
  }

  /* ------------------------ INTERVIEW DATE (7) ------------------------- */
  if (def.ui === "DATE") {
    return (
      <div>
        {Header}
        {ErrorBox}
        <label className="block text-[11px] font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
          Select Interview Date <span style={{ color: "var(--danger)" }}>*</span>
        </label>
        <input type="date" value={interviewDate} onChange={(e) => setInterviewDate(e.target.value)}
          min={new Date().toISOString().slice(0, 10)}
          className="w-full px-3 py-2 rounded-md text-xs outline-none mb-2"
          style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }} />
        <p className="text-[10px] mb-4" style={{ color: "var(--text-faint)" }}>
          This date becomes the planned date of Step 8 (Interview). If it falls on a Sunday or a
          listed holiday, it is automatically moved to the next working day.
        </p>
        <Actions
          onCancel={onCancel}
          busy={busy}
          primary={{
            label: "Submit & Schedule",
            disabled: !interviewDate,
            background: "var(--success)",
            onClick: () => send({ interviewDate }),
          }}
        />
      </div>
    );
  }

  /* --------------------------- YES / NO (4) ---------------------------- */
  if (def.ui === "YES_NO") {
    return (
      <div>
        {Header}
        {ErrorBox}
        <p className="text-xs mb-1" style={{ color: "var(--text)" }}>Is the CV shortlisted?</p>
        <p className="text-[10px] mb-4" style={{ color: "var(--text-faint)" }}>
          Yes → moves to Step 5. No → the whole process is stopped permanently.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy}
            className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
            style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => send({ decision: "NO" })}
            className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer"
            style={{ background: "var(--danger)", opacity: busy ? 0.7 : 1 }}>
            No — Stop Process
          </button>
          <button type="button" disabled={busy} onClick={() => send({ decision: "YES" })}
            className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer flex items-center gap-2"
            style={{ background: "var(--success)", opacity: busy ? 0.7 : 1 }}>
            {busy && Spinner} Yes — Continue
          </button>
        </div>
      </div>
    );
  }

  /* --------------------- SELECTED / NOT SELECTED (8) ------------------- */
  if (def.ui === "SELECTED") {
    return (
      <div>
        {Header}
        {ErrorBox}
        <p className="text-xs mb-1" style={{ color: "var(--text)" }}>Interview outcome</p>
        <p className="text-[10px] mb-4" style={{ color: "var(--text-faint)" }}>
          Selected → moves to Step 9. Not Selected → the whole process is stopped permanently.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy}
            className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
            style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => send({ decision: "NOT_SELECTED" })}
            className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer"
            style={{ background: "var(--danger)", opacity: busy ? 0.7 : 1 }}>
            Not Selected — Stop
          </button>
          <button type="button" disabled={busy} onClick={() => send({ decision: "SELECTED" })}
            className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer flex items-center gap-2"
            style={{ background: "var(--success)", opacity: busy ? 0.7 : 1 }}>
            {busy && Spinner} Selected — Continue
          </button>
        </div>
      </div>
    );
  }

  /* ---------------------------- CHECKBOX ------------------------------- */
  return (
    <div>
      {Header}
      {ErrorBox}
      <label className="flex items-start gap-2.5 p-3 rounded-lg cursor-pointer mb-4"
        style={{
          background: confirmed ? "rgba(5,150,105,0.05)" : "var(--surface-2)",
          border: `1px solid ${confirmed ? "rgba(5,150,105,0.25)" : "var(--border)"}`,
        }}>
        <input type="checkbox" checked={confirmed} onChange={() => setConfirmed(!confirmed)}
          className="w-4 h-4 mt-0.5 cursor-pointer shrink-0" style={{ accentColor: "var(--success)" }} />
        <span className="text-xs font-semibold" style={{ color: "var(--text)" }}>
          Yes — {def.name} is completed
        </span>
      </label>

      <Actions
        onCancel={onCancel}
        busy={busy}
        primary={{
          label: `Submit Step ${stepNum}`,
          disabled: !confirmed,
          background: "var(--success)",
          onClick: () => send({ confirmed: true }),
        }}
      />
    </div>
  );
}

function Actions({
  onCancel,
  busy,
  primary,
}: {
  onCancel: () => void;
  busy: boolean;
  primary: { label: string; disabled: boolean; background: string; onClick: () => void };
}) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onCancel} disabled={busy}
        className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
        style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
        Cancel
      </button>
      <button type="button" onClick={primary.onClick} disabled={busy || primary.disabled}
        className="px-4 py-2 rounded-md text-xs font-semibold text-white cursor-pointer flex items-center gap-2"
        style={{ background: primary.background, opacity: busy || primary.disabled ? 0.6 : 1 }}>
        {busy && <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
        {busy ? "Submitting..." : primary.label}
      </button>
    </div>
  );
}