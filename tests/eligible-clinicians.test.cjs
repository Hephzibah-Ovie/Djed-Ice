const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

test('booking options are bounded by verified membership and staff linkage', async () => {
  let staff=null, calls=0;
  const deps={
    'next/headers': {cookies:async()=>({get:()=>({value:'user-token'})})},
    '@/server/staff-session': {sessionCookie:'test',staffSession:async()=>staff,
      provider:async(path,token)=>{
        calls++;
        const {pathname,searchParams:q}=new URL(path,'https://test.invalid');
        assert.equal(pathname,'/rest/v1/doctors');
        assert.equal(token,'user-token');
        assert.equal(q.get('hospital_id'),'eq.A');
        assert.equal(q.get('select'),'id,full_name');
        assert.equal(q.get('doctor_user_id'),staff.user.user_metadata.role==='admin'?null:'eq.staff');
        return Response.json([{id:'record',full_name:'Synthetic staff',email:'not-for-output'}]);
      }}
  };
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/appointments/eligible-clinicians/route.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText,{exports,require:key=>deps[key],URL,URLSearchParams,Response});
  const get=(search='')=>exports.GET(new Request('https://test.invalid/api/appointments/eligible-clinicians'+search));
  assert.equal((await get()).status,401);
  staff={hospitalId:null,user:{id:'staff',user_metadata:{role:'doctor'}}};
  assert.equal((await get()).status,403);
  staff.hospitalId='A';staff.user.user_metadata.role='nurse';
  assert.equal((await get()).status,403);
  staff.user.user_metadata.role='doctor';
  assert.equal((await get('?hospital_id=B')).status,400);
  assert.equal(calls,0);
  for(const role of ['admin','doctor','receptionist']){
    staff.user.user_metadata.role=role;
    const r=await get();
    assert.equal(r.status,200);
    assert.deepEqual(await r.json(),{clinicians:[{id:'record',name:'Synthetic staff'}],nextPage:null});
  }
});
