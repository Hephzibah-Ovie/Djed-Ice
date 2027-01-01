const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

test('appointment booking and directory read-back under the same staff session', async () => {
  const patientId='11111111-1111-4111-8111-111111111111', doctorId='22222222-2222-4222-8222-222222222222';
  const booking={patientId,doctorId,date:'2027-04-01',visitReason:' Synthetic visit ',priority:'Routine'};
  const origin='https://demo.invalid', rows=[];
  let staff=null, foreignTable='', denyInsert=false;
  const provider=async(path,token,body)=>{
    assert.equal(token,'user-token');
    const {pathname,searchParams:q}=new URL(path,origin);
    if(pathname==='/rest/v1/appointments'){
      if(!body)return Response.json(rows);
      if(denyInsert)return new Response(null,{status:403});
      assert.equal(body.status,'Pending');
      assert.equal(body.visit_reason,'Synthetic visit');
      assert.equal(body.patient_id,patientId);
      assert.equal(body.doctor_id,doctorId);
      rows.push({...body,id:'stored',patients:{hospital_id:'A',full_name:'Patient'},doctors:{hospital_id:'A',full_name:'Doctor'}});
      return new Response(null,{status:201});
    }
    assert.equal(q.get('hospital_id'),'eq.A');
    const table=pathname.split('/').pop(),id=table==='patients'?patientId:doctorId;
    assert.equal(q.get('id'),'eq.'+id);
    if(table==='doctors')assert.equal(q.get('doctor_user_id'),staff.user.user_metadata.role==='admin'?null:'eq.staff');
    return Response.json(table===foreignTable?[]:[{id}]);
  };
  const deps={'next/headers':{cookies:async()=>({get:()=>({value:'user-token'})})},
    '@/server/staff-session':{staffSession:async()=>staff,sessionCookie:'test',provider}};
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/appointments/route.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText,{exports,require:n=>deps[n],URL,URLSearchParams,Response});
  const post=(data=booking,source=origin)=>exports.POST(new Request(origin+'/api/appointments',{
    method:'POST',headers:{origin:source},body:JSON.stringify(data)}));
  assert.equal((await post()).status,401);
  staff={hospitalId:null,user:{id:'staff',user_metadata:{role:'doctor'}}};
  assert.equal((await post()).status,403);
  staff.hospitalId='A';staff.user.user_metadata.role='nurse';
  assert.equal((await post()).status,403);
  staff.user.user_metadata.role='receptionist';
  assert.equal((await post({...booking,priority:'Emergency'})).status,403);
  staff.user.user_metadata.role='doctor';
  assert.equal((await post(booking,'https://other.invalid')).status,403);
  for(const extra of [{hospitalId:'B'},{role:'admin'},{status:'Confirmed'},{date:'2027-02-30'},{priority:'Unknown'},{visitReason:' '}])
    assert.equal((await post({...booking,...extra})).status,400);
  for(foreignTable of ['patients','doctors'])assert.equal((await post()).status,403);
  foreignTable='';denyInsert=true;assert.equal((await post()).status,403);
  assert.equal(rows.length,0);
  denyInsert=false;assert.equal((await post()).status,201);
  const read=await exports.GET(new Request(origin+'/api/appointments'));
  assert.equal(read.status,200);
  assert.deepEqual((await read.json()).appointments,[{id:'stored',date:booking.date,priority:'Routine',status:'Pending',patientName:'Patient',clinicianName:'Doctor'}]);
});
