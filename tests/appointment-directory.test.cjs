const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');

test('appointment reads require membership and both hospital relationships', async () => {
  let staff = null, calls = 0;
  const row = {id:'fixture', appointment_date:null, priority:'Normal', status:'Scheduled',
    patients:{hospital_id:'A',full_name:'Patient'}, doctors:{hospital_id:'A',full_name:'Doctor'}, visit_reason:'not for response'};
  const deps = {
    'next/headers': {cookies:async()=>({get:()=>({value:'user-token'})})},
    '@/server/staff-session': {sessionCookie:'test', staffSession:async()=>staff, provider:async(path,token)=>{
      calls++;
      assert.equal(token,'user-token');
      const url = new URL(path,'https://example.invalid');
      assert.equal(url.pathname,'/rest/v1/appointments');
      for (const relation of ['patients','doctors']) {
        assert.equal(url.searchParams.get(relation+'.hospital_id'),'eq.A');
        assert.ok(url.searchParams.get('select').includes(relation+'!inner(hospital_id,full_name)'));
      }
      return Response.json([row]);
    }},
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/appointments/route.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText,{exports,require:key=>deps[key],URL,URLSearchParams,Response});
  const read = (query='') => exports.GET(new Request('https://workspace.invalid/api/appointments'+query));
  assert.equal((await read()).status,401);
  staff={hospitalId:null}; assert.equal((await read()).status,403);
  staff={hospitalId:'A'}; assert.equal((await read('?hospital_id=B')).status,400);
  assert.equal(calls,0);
  const response=await read();
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await response.json(),{appointments:[{id:'fixture',date:null,status:'Scheduled',priority:'Normal',patientName:'Patient',clinicianName:'Doctor'}],nextPage:null});
  for (const relation of ['patients','doctors']) {
    row[relation].hospital_id='B';
    const denied=await read();
    assert.equal(denied.status,503);
    assert.doesNotMatch(await denied.text(),/fixture/);
    row[relation].hospital_id='A';
  }
});
