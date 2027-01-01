"use client";
import { useEffect,useState } from "react";
import type { HospitalChoice } from "@/features/onboarding/hospital-choice";

export function HospitalField({value,onChange}:{value:HospitalChoice|null;onChange:(next:HospitalChoice|null)=>void}) {
  const [rows,setRows]=useState<{id:string;name:string}[]>([]);
  const [state,setState]=useState("loading");
  useEffect(()=>{
    const c=new AbortController();
    fetch("/api/onboarding/hospitals",{signal:c.signal,cache:"no-store"}).then(async r=>{
      if(!r.ok)throw new Error();
      const data=await r.json();
      if(!c.signal.aborted){setRows(data);setState("ready");}
    }).catch(()=>{if(!c.signal.aborted)setState("failed");});
    return ()=>c.abort();
  },[]);
  return <div className="space-y-2"><label>Your hospital<select required className="med-select"
    value={value?("id" in value?value.id:"new"):""} onChange={e=>onChange(!e.target.value?null:e.target.value==="new"?{name:""}:{id:e.target.value})}>
    <option value="">Choose a hospital</option>{rows.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
    <option value="new">Add a hospital that isn’t listed</option></select></label>
    {state==="loading" && <small>Loading hospitals…</small>}
    {state==="failed" && <small>The directory is unavailable. You can still enter your hospital’s name.</small>}
    {value && "name" in value && <label>Hospital name<input className="med-input" required minLength={2} maxLength={120}
      value={value.name} onChange={e=>onChange({name:e.target.value})}/></label>}
  </div>;
}

export function PendingHospitalRequest({saved}:{saved?:string}) {
  const [value,setValue]=useState<HospitalChoice|null>(null);
  const [role,setRole]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  return <form className="my-5 max-w-lg space-y-3" onSubmit={async e=>{
    e.preventDefault();setBusy(true);setNotice("");
    try {
      const r=await fetch("/api/staff-session",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"request-hospital",hospital:value,requestedRole:role})});
      if(!r.ok) throw new Error();
      setNotice("Hospital selection saved. New hospitals are added to the directory. Staff access is verified separately.");
    }catch{setNotice("Request not saved. Check your details and try again.");}
    finally{setBusy(false);}
  }}>
    {saved && <p>Saved hospital request: {saved}</p>}
    <HospitalField value={value} onChange={setValue}/>
    <label>Requested staff role<select className="med-select" value={role} required onChange={e=>setRole(e.target.value)}>
      <option value="">Choose your role</option>{["Doctor","Nurse","Receptionist","Admin"].map(r=><option key={r}>{r}</option>)}
    </select></label>
    <button disabled={busy}>{busy?"Saving…":"Save hospital selection"}</button>
    <p role="status">{notice}</p>
  </form>;
}
