"use client";

import { useEffect, useState, type FormEvent } from "react";
import { MedosPage, Panel, PanelHeader } from "../_components/medos-ui";
import { useWorkspaceUser } from "../_components/user-session-context";

type Directory = { patients: { id: string; name: string }[]; nextPage: number | null };
export default function PatientsPage() {
  const { role } = useWorkspaceUser();
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [failure, setFailure] = useState(false);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setDirectory(null); setFailure(false);
    async function load() {
      try {
        const res = await fetch("/api/patients?page=" + page, { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!controller.signal.aborted) setDirectory(data);
      } catch { if (!controller.signal.aborted) setFailure(true); }
    }
    void load();
    return () => controller.abort();
  }, [page, revision]);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    setSaving(true); setNotice("");
    try {
      const res = await fetch("/api/patients", {method: "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify(Object.fromEntries(new FormData(form)))});
      if (!res.ok) { setNotice((await res.json()).error || "Registration failed."); return; }
      form.reset(); setPage(1); refresh(n => n + 1); setNotice("Patient registered. The directory is sorted by name.");
    } catch { setNotice("Could not confirm registration. Check the directory before retrying."); }
    finally { setSaving(false); }
  }
  return <MedosPage sectionNumber="03" sectionTitle="Patient Records" title="Patients" description="Patients registered at your hospital.">
    <Panel><PanelHeader title="Patient directory" subtitle="Sorted by name. Only records from your hospital are shown."/>
      <div className="space-y-4 p-5" aria-live="polite">
        {failure ? <p>Directory unavailable. <button onClick={() => refresh(n => n+1)}>Retry</button></p>
         : !directory ? <p>Loading patients…</p> : directory.patients.length ? <ul className="divide-y">{directory.patients.map(p =>
           <li className="py-3" key={p.id}>{p.name} <small className="block">{p.id}</small></li>)}</ul> : <p>No registered patients on this page.</p>}
        <nav aria-label="Patient directory pages" className="flex items-center gap-4">
          <button disabled={page === 1} onClick={() => setPage(p => p-1)}>Previous</button>Page {page}
          <button disabled={!directory?.nextPage} onClick={() => directory?.nextPage && setPage(directory.nextPage)}>Next</button>
        </nav>
      </div></Panel>
    {role && ["admin","nurse","receptionist"].includes(role) && <Panel>
      <PanelHeader title="Register patient" subtitle="All fields except address are required."/>
      <form className="grid gap-4 p-5 md:grid-cols-2" onSubmit={register}>
        <label>Full name<input className="med-input" name="name" maxLength={160} required /></label>
        <label>Phone<input className="med-input" type="tel" name="phone" maxLength={40} required /></label>
        <label>Gender<input className="med-input" name="gender" maxLength={40} required /></label>
        <label>Date of birth<input className="med-input" type="date" name="birthDate" required /></label>
        <label>Address (optional)<input className="med-input" name="address" maxLength={500} /></label>
        <button className="med-input" type="submit" disabled={saving}>{saving ? "Saving…" : "Register patient"}</button>
        <p role="status">{notice}</p>
      </form></Panel>}
  </MedosPage>;
}
