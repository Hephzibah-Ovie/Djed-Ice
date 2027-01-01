"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { BookingPicker } from "./booking-picker";
import { useWorkspaceUser } from "../_components/user-session-context";
import { MedosPage, Panel, PanelHeader } from "../_components/medos-ui";

type Appointment = {id:string;date:string|null;priority:string;status:string;patientName:string;clinicianName:string};
type Directory = {appointments:Appointment[]; nextPage:number|null};

export default function AppointmentsPage() {
  const {role} = useWorkspaceUser();
  const [page,setPage] = useState(1);
  const [revision,refresh] = useState(0);
  const [data,setData] = useState<Directory|null>(null);
  const [listError,setListError] = useState(false);
  const [notice,setNotice] = useState("");
  const [saving,setSaving] = useState(false);
  const canChange = role === "admin" || role === "doctor";
  useEffect(() => {
    const c = new AbortController();
    setData(null); setListError(false);
    async function load() {
      try {
        const res = await fetch("/api/appointments?page="+page,{cache:"no-store",signal:c.signal});
        if (!res.ok) throw new Error();
        const next = await res.json();
        if (!c.signal.aborted) setData(next);
      } catch { if (!c.signal.aborted) setListError(true); }
    }
    void load();
    return () => c.abort();
  },[page,revision]);
  async function save(url:string, method:string, body:object) {
    setSaving(true); setNotice("");
    try {
      const res = await fetch(url,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const result = await res.json();
      if (!res.ok) { setNotice(result.error || "Save failed."); if(res.status===409) refresh(n=>n+1); return false; }
      setNotice(method === "POST" ? "Appointment booked." : "Appointment change saved.");
      refresh(n=>n+1); return true;
    } catch { setNotice("Could not confirm the change. Refresh before retrying."); return false; }
    finally { setSaving(false); }
  }
  async function book(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form=e.currentTarget;
    if (await save("/api/appointments","POST",Object.fromEntries(new FormData(form)))) form.reset();
  }
  return <MedosPage sectionNumber="02" sectionTitle="Queue management" title="Appointments" description="Bookings visible to your staff account.">
    {(canChange || role === "receptionist") && <Panel><PanelHeader title="Book a visit" subtitle="Choose a registered patient and an eligible clinician at your hospital."/>
      <form className="grid gap-3 p-5 sm:grid-cols-2" onSubmit={book}>
        <BookingPicker kind="patients"/><BookingPicker kind="clinicians"/>
        <label>Visit date<input className="med-input" type="date" name="date" required/></label>
        <label>Priority<select className="med-select" name="priority">{(role==="receptionist"?["Routine"]:["Routine","Urgent","Emergency"]).map(p=><option key={p}>{p}</option>)}</select></label>
        <label>Visit reason<input className="med-input" name="visitReason" maxLength={1000} required/></label>
        <button disabled={saving}>Book appointment</button><Link href="/patients">Find or register a patient</Link>
      </form></Panel>}
    <p role="status">{notice}</p>
    <Panel><PanelHeader title="Appointment queue" subtitle="Ordered by visit date."/>
      <div className="space-y-4 p-5">
        <button onClick={()=>refresh(n=>n+1)}>Refresh queue</button>
        {listError ? <p role="alert">Queue unavailable. Refresh to retry.</p> : !data ? <p>Loading queue…</p> :
          data.appointments.length===0 ? <p>No appointments on this page.</p> :
          data.appointments.map(a=><section className="space-y-2 border-t py-3" key={a.id}>
            <h2>{a.patientName} · {a.clinicianName}</h2><p>{a.date || "No date"} · {a.priority} · {a.status}</p><small>Appointment {a.id}</small>
            {canChange && ["Pending","Confirmed"].includes(a.status) && <form className="flex flex-wrap gap-3" onSubmit={e=>{
              e.preventDefault(); const date=new FormData(e.currentTarget).get("date");
              void save("/api/appointments/"+a.id,"PATCH",{action:"reschedule",date});
            }}><label>New date <input type="date" name="date" defaultValue={a.date || ""} required/></label>
              <button disabled={saving}>Reschedule</button>
              {a.status==="Pending" && <button type="button" disabled={saving} onClick={()=>void save("/api/appointments/"+a.id,"PATCH",{action:"confirm"})}>Confirm visit</button>}
              {role==="doctor" && a.status==="Confirmed" && <button type="button" disabled={saving} onClick={()=>{if(window.confirm("Mark this visit completed?")) void save("/api/appointments/"+a.id,"PATCH",{action:"complete"});}}>Complete visit</button>}
              <button type="button" disabled={saving} onClick={()=>{if(window.confirm("Cancel this appointment? The record will be retained.")) void save("/api/appointments/"+a.id,"PATCH",{action:"cancel"});}}>Cancel appointment</button>
            </form>}
          </section>)}
        <nav className="flex gap-4"><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button>
          Page {page}<button disabled={!data?.nextPage} onClick={()=>data?.nextPage && setPage(data.nextPage)}>Next</button></nav>
      </div></Panel>
  </MedosPage>;
}
