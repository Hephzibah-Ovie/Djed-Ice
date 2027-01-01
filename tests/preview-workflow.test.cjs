const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {randomUUID} = require('node:crypto');
const vm = require('node:vm');
const ts = require('typescript');

// Real auth/session and appointment handlers; simulated PostgREST and cookie storage.
// This is intentionally not a hosted RLS or browser test.
test('isolated preview: two hospital workflow, membership and sign-out', async () => {
  const ref='abcdefghijklmnopqrst', origin='https://workspace.invalid';
  const env={VERCEL_ENV:'preview',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'fixture',
    NEXT_PUBLIC_SUPABASE_URL:'https://'+ref+'.supabase.co', DJED_PREVIEW_SUPABASE_PROJECT_REF:ref};
  const people={}, appointments=[], jars={};
  for(const who of ['A','B','unassigned']){
    people[who]={id:randomUUID(),hospital_id:who==='unassigned'?null:randomUUID(),role:'Doctor',
      doctor:randomUUID(), patient:randomUUID()};
    jars[who]=new Map();
  }
  let actor='unassigned', calls=0;
  const deps={'next/headers':{cookies:async()=>({get:k=>jars[actor].get(k),set:(k,value)=>jars[actor].set(k,{value}),delete:k=>jars[actor].delete(k)})}};
  async function transport(url,options){
    calls++; assert.equal(url.origin,'https://'+ref+'.supabase.co');
    const path=url.pathname, q=url.searchParams, body=options.body && JSON.parse(options.body);
    if(path==='/auth/v1/token'){assert.equal(body.email,actor+'@example.invalid');return Response.json({access_token:actor,expires_in:300});}
    assert.equal(options.headers.Authorization,'Bearer '+actor);
    const u=people[actor], eq=id=>'eq.'+id;
    if(path==='/auth/v1/user')return Response.json({id:u.id,email:actor+'@example.invalid'});
    if(path==='/auth/v1/logout')return new Response(null,{status:204});
    if(path==='/rest/v1/profiles'){assert.equal(q.get('id'),eq(u.id));return Response.json([{role:u.role,hospital_id:u.hospital_id}]);}
    assert.ok(u.hospital_id);
    if(path==='/rest/v1/doctors'||path==='/rest/v1/patients'){
      assert.equal(q.get('hospital_id'),eq(u.hospital_id));
      const doc=path.endsWith('doctors'),id=doc?u.doctor:u.patient;
      if(doc)assert.equal(q.get('doctor_user_id'),eq(u.id));
      return Response.json(!q.has('id')||q.get('id')===eq(id)?[{id,full_name:actor+' fixture'}]:[]);
    }
    assert.equal(path,'/rest/v1/appointments');
    if(options.method==='POST'){
      assert.equal(body.patient_id,u.patient);assert.equal(body.doctor_id,u.doctor);
      appointments.push({...body,id:randomUUID(),patients:{hospital_id:u.hospital_id,full_name:actor+' patient'},
        doctors:{hospital_id:u.hospital_id,full_name:actor+' doctor'}});
      return new Response(null,{status:201});
    }
    const visible=appointments.filter(r=>r.doctor_id===u.doctor&&(!q.has('id')||q.get('id')===eq(r.id)));
    if(options.method==='PATCH'){
      const row=visible.find(r=>q.get('status')===eq(r.status));
      if(row)Object.assign(row,body);
      return Response.json(row?[{id:row.id}]:[]);
    }
    assert.equal(q.get('patients.hospital_id'),eq(u.hospital_id));assert.equal(q.get('doctors.hospital_id'),eq(u.hospital_id));
    return Response.json(visible);
  }
  function load(file){
    const exports={};
    vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{
      module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
      {exports,require:n=>{assert.ok(deps[n],n);return deps[n]},URL,URLSearchParams,Response,process:{env},fetch:transport});
    return exports;
  }
  deps['@/lib/roles']=load('src/lib/roles.ts');
  deps['@/features/onboarding/hospital-choice']=load('src/features/onboarding/hospital-choice.ts');
  const server=deps['@/server/staff-session']=load('src/server/staff-session.ts');
  const auth=load('src/app/api/staff-session/route.ts'), queue=load('src/app/api/appointments/route.ts');
  const update=load('src/app/api/appointments/[id]/route.ts'),patients=load('src/app/api/patients/route.ts');
  const clinicians=load('src/app/api/appointments/eligible-clinicians/route.ts');
  const req=(path,method='GET',body)=>new Request(origin+path,{method,headers:{origin,'content-type':'application/json'},body:body&&JSON.stringify(body)});
  const login=()=>auth.POST(req('/api/staff-session','POST',{action:'login',email:actor+'@example.invalid',password:'fixture'}));
  const list=()=>queue.GET(req('/api/appointments'));
  const patch=(id,body)=>update.PATCH(req('/api/appointments/'+id,'PATCH',body),{params:Promise.resolve({id})});
  for(const bad of ['', 'ukihyzfmtfunqfbuctpl','bbbbbbbbbbbbbbbbbbbb']){
    env.DJED_PREVIEW_SUPABASE_PROJECT_REF=bad;
    await assert.rejects(server.provider('/auth/v1/user'));
  }
  env.DJED_PREVIEW_SUPABASE_PROJECT_REF=ref;
  env.NEXT_PUBLIC_SUPABASE_URL='https://ukihyzfmtfunqfbuctpl.supabase.co';
  await assert.rejects(server.provider('/auth/v1/user'));assert.equal(calls,0);
  env.NEXT_PUBLIC_SUPABASE_URL='https://'+ref+'.supabase.co';
  assert.equal((await login()).status,200);assert.equal((await list()).status,403);
  actor='A';assert.equal((await login()).status,200);
  const [{id:patientId}]=(await (await patients.GET(req('/api/patients?q=fixture'))).json()).patients;
  const [{id:doctorId}]=(await (await clinicians.GET(req('/api/appointments/eligible-clinicians'))).json()).clinicians;
  const book=()=>queue.POST(req('/api/appointments','POST',{patientId,doctorId,date:'2030-01-02',visitReason:'Synthetic',priority:'Routine'}));
  assert.equal((await book()).status,201);
  const [first]=(await (await list()).json()).appointments;
  assert.equal((await patch(first.id,{action:'confirm'})).status,200);
  assert.equal((await patch(first.id,{action:'reschedule',date:'2030-01-03'})).status,200);
  assert.equal((await patch(first.id,{action:'complete'})).status,200);
  assert.equal((await patch(first.id,{action:'cancel'})).status,409);
  assert.equal((await book()).status,201);
  const second=(await (await list()).json()).appointments.find(r=>r.id!==first.id);
  assert.equal((await patch(second.id,{action:'cancel'})).status,200);
  actor='B';assert.equal((await login()).status,200);
  assert.deepEqual((await (await list()).json()).appointments,[]);
  assert.equal((await patch(second.id,{action:'reschedule',date:'2030-01-04'})).status,404);
  assert.equal((await book()).status,403);
  actor='A';const after=(await (await list()).json()).appointments;
  assert.deepEqual(after.map(r=>[r.date,r.status]),[['2030-01-03','Completed'],['2030-01-02','Cancelled']]);
  assert.equal((await auth.POST(req('/api/staff-session','POST',{action:'logout'}))).status,200);
  assert.equal((await list()).status,401);
});
