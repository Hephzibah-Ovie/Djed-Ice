const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

test('directory enforces session scope and returns only the requested page', async () => {
  let session = null, calls = 0, fail = false;
  const rows = Array.from({length:26}, (_,i) => ({id:String(i),full_name:'Synthetic '+i,extra:'private'}));
  const deps = {
    'next/headers': { cookies: async () => ({get:() => ({value:'staff-token'})}) },
    '@/server/staff-session': { sessionCookie:'test', staffSession:async () => session,
      provider:async (path,token) => {
        calls++;
        const url = new URL(path,'https://example.invalid');
        assert.equal(token,'staff-token');
        assert.equal(url.pathname,'/rest/v1/patients');
        assert.equal(url.searchParams.get('hospital_id'),'eq.hospital-A');
        if (!fail) assert.equal(url.searchParams.get('full_name'),'ilike.*Alex*');
        assert.equal(url.searchParams.get('select'),'id,full_name');
        assert.equal(url.searchParams.get('limit'),'26');
        assert.equal(url.searchParams.get('offset'),'25');
        return fail ? new Response('sensitive upstream error',{status:500}) : Response.json(rows);
      } },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync('src/app/api/patients/route.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText,{exports,require:n=>deps[n],URL,URLSearchParams,Response});
  const read = (query='') => exports.GET(new Request('https://workspace.invalid/api/patients'+query));
  assert.equal((await read()).status,401);
  session={hospitalId:null};
  assert.equal((await read()).status,403);
  session={hospitalId:'hospital-A'};
  assert.equal((await read('?hospital_id=hospital-B')).status,400);
  assert.equal((await read('?page=0')).status,400);
  assert.equal(calls,0);
  assert.equal((await read('?q=%25')).status,400);
  const response = await read('?page=2&q=Alex');
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const page = await response.json();
  assert.equal(page.patients.length,25);
  assert.equal(page.nextPage,3);
  assert.deepEqual(page.patients[0],{id:'0',name:'Synthetic 0'});
  fail=true;
  const unavailable=await read('?page=2');
  assert.equal(unavailable.status,503);
  assert.doesNotMatch(await unavailable.text(),/sensitive upstream/);
  const origin='https://workspace.invalid';
  const register=(data,source=origin)=>exports.POST(new Request(origin+'/api/patients',{
    method:'POST',headers:{origin:source},body:JSON.stringify(data)}));
  const input={name:' Synthetic ',gender:'Other',phone:'000',birthDate:'2001-01-01'};
  session=null;
  assert.equal((await register(input)).status,401);
  session={hospitalId:'hospital-A',user:{user_metadata:{role:'doctor'}}};
  assert.equal((await register(input)).status,403);
  session.user.user_metadata.role='nurse';
  assert.equal((await register(input,'https://other.invalid')).status,403);
  assert.equal((await register({...input,hospital_id:'hospital-B'})).status,400);
  assert.equal((await register({...input,birthDate:'2001-02-30'})).status,400);
  let inserted;
  deps['@/server/staff-session'].provider=async(path,token,row)=>{
    assert.equal(path,'/rest/v1/patients');
    assert.equal(token,'staff-token');
    inserted=row;
    return new Response(null,{status:201});
  };
  assert.equal((await register(input)).status,201);
  assert.equal(inserted.hospital_id,'hospital-A');
  assert.equal(inserted.full_name,'Synthetic');
});
