const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

// Compile the actual server modules in memory. No .env, network, or live users.
test('staff sign-in lifecycle and workspace access', async (t) => {
  const jar = new Map();
  let assigned = false;
  let loggedOut = false;
  let cookieOptions;
  const deps = {
    'next/headers': { cookies: async () => ({
      get: k => jar.has(k) ? { value: jar.get(k) } : undefined,
      set: (k,v,o) => { jar.set(k,v); cookieOptions = o; },
      delete: k => jar.delete(k),
    }) },
    'next/navigation': { redirect: path => { throw Error('redirect:' + path); } },
    'react/jsx-runtime': require('react/jsx-runtime'),
  };
  const origin = 'https://workspace.invalid';
  async function fakeFetch(url, options) {
    assert.equal(url.origin, 'https://provider.invalid');
    if (url.pathname === '/auth/v1/token') {
      assert.equal(url.searchParams.get('grant_type'), 'password');
      assert.deepEqual(JSON.parse(options.body), {email:'staff@example.invalid', password:'synthetic'});
      return Response.json({ access_token:'test-token', expires_in:300 });
    }
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    if (url.pathname === '/auth/v1/user') return Response.json({id:'test-user',user_metadata:{role:'Admin'}});
    if (url.pathname === '/rest/v1/profiles') {
      assert.equal(url.searchParams.get('id'), 'eq.test-user');
      return Response.json([{role:'Nurse', hospital_id: assigned ? 'test-hospital' : null}]);
    }
    assert.equal(url.pathname + url.search, '/auth/v1/logout?scope=local');
    loggedOut = true;
    return new Response(null,{status:204});
  }
  function load(file) {
    const code = ts.transpileModule(fs.readFileSync(file,'utf8'), {compilerOptions:{
      module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX
    }}).outputText;
    const exports = {};
    vm.runInNewContext(code, { exports, require: name => {
      if (!(name in deps)) throw Error('Unexpected dependency: '+name);
      return deps[name];
    }, URL, Response, fetch:fakeFetch, process:{env:{NODE_ENV:'production',
      NEXT_PUBLIC_SUPABASE_URL:'https://provider.invalid', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'test'}} }, {filename:file});
    return exports;
  }
  // Resolve implementation imports explicitly rather than loading Next's runtime.
  deps['@/lib/roles'] = load('src/lib/roles.ts');
  deps['@/features/onboarding/hospital-choice'] = load('src/features/onboarding/hospital-choice.ts');
  deps['@/server/staff-session'] = deps['./staff-session'] = load('src/server/staff-session.ts');
  const {GET,POST} = load('src/app/api/staff-session/route.ts');
  const {WorkspaceGate} = load('src/server/workspace-gate.tsx');
  const gate = (path='/patients') => WorkspaceGate({path,children:'clinical content'});
  const post = body => POST(new Request(origin+'/api/staff-session',{method:'POST',headers:{origin},body:JSON.stringify(body)}));
  await t.test('signed out: no session or workspace', async () => {
    assert.equal(await (await GET()).json(),null);
    await assert.rejects(gate(),/redirect:\/login/);
  });
  await t.test('signed in without membership: pending, not clinical content', async () => {
    assert.equal((await post({action:'login',email:'staff@example.invalid',password:'synthetic'})).status,200);
    assert.equal(cookieOptions.httpOnly,true);
    assert.equal(cookieOptions.secure,true);
    assert.equal((await gate()).props.children,'Hospital assignment pending');
  });
  await t.test('assigned nurse: patient workspace allowed, doctor-only reports denied', async () => {
    assigned = true;
    const session = await (await GET()).json();
    assert.equal(session.user.user_metadata.role,'nurse');
    assert.equal(session.hospitalId,'test-hospital');
    assert.equal(await gate(),'clinical content');
    await assert.rejects(gate('/reports'),/redirect:\/dashboard/);
  });
  await t.test('signed out again: old client snapshot cannot reopen workspace', async () => {
    const stale = await (await GET()).json();
    assert.equal((await post({action:'logout'})).status,200);
    assert.equal(loggedOut,true);
    assert.equal(await (await GET()).json(),null);
    await assert.rejects(WorkspaceGate({path:'/patients',children:'clinical content',session:stale}),/redirect:\/login/);
  });
});
