const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');

test('appointment transitions preserve identity, tenant scope and terminal states',async()=>{
  const id='11111111-1111-4111-8111-111111111111',origin='https://test.invalid';
  let row={id,status:'Confirmed',appointment_date:'2027-02-01',patients:{hospital_id:'A'},doctors:{hospital_id:'A'}};
  let role='doctor', writes=0, race=false, fail=false;
  const deps={'next/headers':{cookies:async()=>({get:()=>({value:'caller'})})},
    '@/server/staff-session':{sessionCookie:'test',staffSession:async()=>({hospitalId:'A',user:{id:'staff',user_metadata:{role}}}),
    provider:async(path,token,patch,method)=>{
      assert.equal(token,'caller'); const q=new URL(path,origin).searchParams;
      assert.equal(q.get('id'),'eq.'+id);
      if(!method){
        assert.equal(q.get('patients.hospital_id'),'eq.A');assert.equal(q.get('doctors.hospital_id'),'eq.A');
        assert.equal(q.get('doctors.doctor_user_id'),role==='doctor'?'eq.staff':null);
        return Response.json([row]);
      }
      assert.equal(method,'PATCH');assert.equal(q.get('status'),'eq.'+row.status);
      if(race)return Response.json([]);
      if(fail)return new Response(null,{status:403});
      writes++;Object.assign(row,patch);return Response.json([{id}]);
    }}};
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/appointments/[id]/route.ts','utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {exports,require:n=>deps[n],URL,URLSearchParams,Response});
  const send=body=>exports.PATCH(new Request(origin+'/api/appointments/'+id,{method:'PATCH',headers:{origin},body:JSON.stringify(body)}),{params:Promise.resolve({id})});
  const change={action:'reschedule',date:'2027-02-12'},cancel={action:'cancel'};
  for(role of ['nurse','receptionist'])assert.equal((await send(change)).status,403);
  role='doctor';assert.equal((await send({...change,patientId:'other'})).status,400);
  assert.equal((await send({...change,date:'2027-02-30'})).status,400);
  row.patients.hospital_id='B';assert.equal((await send(change)).status,404);row.patients.hospital_id='A';
  assert.equal(writes,0);assert.equal((await send(change)).status,200);
  assert.equal(row.appointment_date,change.date);assert.equal(row.status,'Confirmed');
  race=true;assert.equal((await send(cancel)).status,409);race=false;
  fail=true;assert.equal((await send(cancel)).status,403);fail=false;
  role='admin';assert.equal((await send(cancel)).status,200);
  assert.equal(row.status,'Cancelled');assert.equal((await send(cancel)).status,200);
  assert.equal((await send(change)).status,409);
  row.status='Pending';role='doctor';
  assert.equal((await send({action:'complete'})).status,409);
  assert.equal((await send({action:'confirm'})).status,200);
  assert.equal((await send({action:'confirm'})).status,200);
  role='admin';assert.equal((await send({action:'complete'})).status,403);
  role='doctor';assert.equal((await send({action:'complete'})).status,200);
  assert.equal((await send({action:'complete'})).status,200);
  assert.equal(row.status,'Completed');assert.equal((await send(cancel)).status,409);
  assert.equal((await send({action:'confirm'})).status,409);
  assert.equal((await send(change)).status,409);assert.equal(writes,4);
});
