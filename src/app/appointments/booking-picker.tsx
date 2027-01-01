"use client";
import { useEffect, useState } from "react";

type Choice = {id:string;name:string};
export function BookingPicker({kind}:{kind:"patients"|"clinicians"}) {
  const patient = kind==="patients";
  const label = patient ? "Patient" : "Clinician";
  const [term,setTerm]=useState("");
  const [page,setPage]=useState(1);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<{url:string;items:Choice[];next:number|null;failed?:boolean}|null>(null);
  const url=(patient?"/api/patients":"/api/appointments/eligible-clinicians")+"?page="+page+(patient?"&q="+encodeURIComponent(term.trim()):"");
  useEffect(()=>{
    const c=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const res=await fetch(url,{cache:"no-store",signal:c.signal});
        if(!res.ok) throw new Error();
        const data=await res.json();
        if(!c.signal.aborted) setResult({url,items:data[kind],next:data.nextPage});
      } catch {if(!c.signal.aborted)setResult({url,items:[],next:null,failed:true});}
    },patient?200:0);
    return ()=>{clearTimeout(timer);c.abort();};
  },[url,kind,patient,retry]);
  const current=result?.url===url ? result : null;
  return <div>{patient && <label>Search by patient name<input className="med-input" value={term} maxLength={100} onChange={e=>{setTerm(e.target.value);setPage(1);}}/></label>}
    <label>{label}<select key={url} required name={patient?"patientId":"doctorId"} defaultValue="" className="med-select">
      <option value="">Select {label.toLowerCase()}</option>
      {current?.items.map(item=><option key={item.id} value={item.id}>{item.name} · {item.id.slice(-8)}</option>)}
    </select></label>
    <small aria-live="polite">{!current?"Loading…":current.failed?"Lookup unavailable.":!current.items.length?
      (patient?"No matching patients.":"No eligible clinician record. Ask your hospital administrator to verify staff linkage."):""}</small>
    {current?.failed && <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry lookup</button>}
    {page>1 && <button type="button" onClick={()=>setPage(page-1)}>Previous {kind}</button>}
    {current?.next && <button type="button" onClick={()=>setPage(current.next!)}>More {kind}</button>}
  </div>;
}
