"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MedosPage, Panel, PanelHeader } from "@/app/_components/medos-ui";
import type { StaffDirectoryPage } from "@/features/staff/types";
import { EligibilityCheck } from "./eligibility-check";

export function StaffDirectory() {
  const [page, setPage] = useState(1);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<StaffDirectoryPage | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setResult(null); setError("");
    async function load() {
      try {
        const res = await fetch("/api/staff?page=" + page, {cache:"no-store", signal:controller.signal});
        if (!res.ok) {
          if (!controller.signal.aborted) setError(res.status === 401 ? "Please sign in again." :
            res.status === 403 ? "Hospital administrator access is required." : "Staff directory unavailable.");
          return;
        }
        const data: StaffDirectoryPage = await res.json();
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setError("Staff directory unavailable.");
      }
    }
    void load();
    return () => controller.abort();
  }, [page, attempt]);

  return <MedosPage sectionNumber="06" sectionTitle="Settings" title="Staff directory"
    description="Staff records for your hospital. A recorded role is not proof of account permissions."
    action={<Link href="/settings">Back to settings</Link>}>
    <Panel><PanelHeader title="Hospital staff" subtitle="Read-only · sorted by name"/>
      <div className="space-y-4 p-5">
        {error ? <p role="alert">{error} <button onClick={() => retry(n => n + 1)}>Retry</button></p>
          : !result ? <p role="status">Loading staff…</p>
          : !result.staff.length ? <p>No staff records on this page.</p>
          : <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>
            <th scope="col">Name</th><th scope="col">Recorded role</th><th scope="col">Account link</th><th scope="col">Eligibility</th>
          </tr></thead><tbody>{result.staff.map(entry => <tr key={entry.id} className="border-t">
            <td className="py-3">{entry.name}</td><td>{entry.recordedRole}</td>
            <td>{entry.accountLinked ? "Linked to an account" : "Not linked to an account"}</td>
            <td>{!entry.accountLinked && <EligibilityCheck staffId={entry.id} />}</td>
          </tr>)}</tbody></table></div>}
        <nav aria-label="Staff directory pages" className="flex gap-4">
          <button disabled={page === 1} onClick={() => setPage(n => n - 1)}>Previous</button>
          <span>Page {page}</span>
          <button disabled={!result?.nextPage} onClick={() => result?.nextPage && setPage(result.nextPage)}>Next</button>
        </nav>
      </div>
    </Panel>
  </MedosPage>;
}
