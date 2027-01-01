"use client";

import { useState, type FormEvent } from "react";
import { eligibilityMessages, isEligibility } from "@/features/staff/link-eligibility";

export function EligibilityCheck({staffId}:{staffId:string}) {
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  async function check(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const profileId = String(new FormData(form).get("reference") ?? "").trim();
    if (!profileId) { setMessage("Identity verification required."); return; }
    setBusy(true); setMessage("");
    try {
      const res = await fetch("/api/staff/link-eligibility",{method:"POST",cache:"no-store",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({staffId, profileId})});
      const result: unknown = (await res.json())?.result;
      setMessage(res.ok && isEligibility(result) ? eligibilityMessages[result] :
        res.status === 400 ? "Enter a valid onboarding profile reference." : "Eligibility verification unavailable.");
    } catch { setMessage("Eligibility verification unavailable."); }
    finally { setBusy(false); }
  }
  return <details><summary>Check eligibility</summary>
    <form className="space-y-2 py-2" onSubmit={check}>
      <p>Identity verification required. Use only a profile reference independently confirmed during onboarding.</p>
      <label>Verified profile reference<input name="reference" autoComplete="off" className="med-input"
        maxLength={36} readOnly={busy} onChange={()=>setMessage("")}/></label>
      <button type="submit" disabled={busy}>{busy ? "Checking…" : "Check eligibility"}</button>
      <p role="status">{message}</p>
    </form>
  </details>;
}
