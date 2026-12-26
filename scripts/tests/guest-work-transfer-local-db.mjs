/** Local-only integration test. Uses a cached image; never pulls or contacts Supabase.
 * Run: node scripts/tests/guest-work-transfer-local-db.mjs
 *
 * Replays every migration, builds a guest with one row in every table a guest
 * can own, signs them in to an account with a different user id, and proves the
 * account can read the work through RLS only after transfer_guest_work.
 * Same scaffold as pricing-v2-local-db.mjs.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const MIGRATION = '20261226090000_transfer_guest_work.sql';
const FN = 'public.transfer_guest_work(uuid,uuid)';
// Every public table keyed by user_id must be in exactly one list. A new table
// fails this test until someone decides whether a guest's rows follow them.
const MOVED = [
  'ai_threads', 'anonymous_ats_scores', 'application_expert_reports', 'applications', 'chat_sessions',
  'content_modifications', 'design_assignments', 'expert_workflow_runs', 'export_unlocks', 'job_descriptions',
  'optimization_review_runs', 'optimizations', 'resume_design_assignments', 'resumes', 'saved_resumes',
  'style_customization_history',
];
const LEFT = [
  // Money and entitlements never move between accounts.
  'credit_transactions', 'subscription_export_usage', 'subscriptions', 'welcome_grants',
  // Consent belongs to the identity that gave it; an account is asked again.
  'ai_consent_records',
  // The account has its own profile and registers its own device.
  'device_tokens', 'profiles',
  // Logs, not the user's work.
  'agent_shadow_logs', 'events',
];
const root = new URL('../../', import.meta.url);
const migrationsDir = new URL('supabase/migrations/', root);
const image = 'public.ecr.aws/supabase/postgres:17.6.1.158';
const name = `resumely-guest-transfer-test-${process.pid}`;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
let admin;
let pool;
let checks = 0;
const check = (label) => { checks++; console.log(`PASS ${label}`); };

try {
  docker('run', '--pull=never', '--name', name, '-e', 'POSTGRES_PASSWORD=local-test-only', '-p', '127.0.0.1::5432', '-d', image);
  const port = Number(docker('port', name, '5432/tcp').split(':').at(-1));
  const config = { host: '127.0.0.1', port, user: 'postgres', password: 'local-test-only', database: 'postgres', connectionTimeoutMillis: 2000 };
  for (let i = 0; i < 40; i++) {
    admin = new pg.Client(config);
    try { await admin.connect(); break; } catch (e) {
      await admin.end().catch(() => {});
      if (i === 39) throw e;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  pool = new pg.Pool({ ...config, max: 25 });
  execFileSync('docker', ['exec', '-i', name, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input: `
    create or replace function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    alter table storage.buckets owner to postgres;
    alter table storage.objects owner to postgres;
    alter table auth.users add column if not exists is_anonymous boolean not null default false;
  `, stdio: ['pipe', 'pipe', 'pipe'] });

  const files = readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  for (const file of files) {
    await admin.query('reset all');
    await admin.query(readFileSync(new URL(file, migrationsDir), 'utf8'));
  }
  await admin.query('reset all');
  await admin.query('set search_path to public');

  async function asRole(role, sql, params = [], uid) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${role}`); // fixed test role names only
      if (uid) await client.query("select set_config('request.jwt.claim.sub',$1,true)", [uid]);
      const result = await client.query(sql, params);
      await client.query('commit');
      return result;
    } catch (error) { await client.query('rollback'); throw error; }
    finally { client.release(); }
  }
  const newUser = async (anonymous) => {
    const id = randomUUID();
    await admin.query('insert into auth.users(id, is_anonymous) values ($1,$2)', [id, anonymous]);
    return id;
  };
  const template = randomUUID();
  const templateColumns = (await admin.query(`select column_name, data_type from information_schema.columns
    where table_schema='public' and table_name='design_templates' and is_nullable='NO' and column_default is null`)).rows;
  const filler = ({ column_name, data_type }) => column_name === 'id' ? template
    : data_type === 'jsonb' ? '{}' : data_type === 'integer' ? 1 : data_type === 'boolean' ? false
    : column_name === 'category' ? 'modern' : `test-${column_name}`;
  const cols = [...new Set(['id', ...templateColumns.map(c => c.column_name)])];
  await admin.query(`insert into design_templates(${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`,
    cols.map(c => filler(templateColumns.find(t => t.column_name === c) ?? { column_name: c, data_type: 'uuid' })));

  // One row in every table that moves, all owned by `user`.
  async function guestWork(user) {
    const w = { resume: randomUUID(), jd: randomUUID(), opt: randomUUID(), review: randomUUID(), app: randomUUID(), run: randomUUID(), chat: randomUUID() };
    const q = (sql, params) => admin.query(sql, params);
    await q("insert into resumes(id,user_id,filename) values ($1,$2,'cv.pdf')", [w.resume, user]);
    await q("insert into job_descriptions(id,user_id,title,company,raw_text,clean_text) values ($1,$2,'t','c','r','r')", [w.jd, user]);
    await q("insert into optimizations(id,user_id,resume_id,jd_id,match_score,template_key,status) values ($1,$2,$3,$4,80,'t','completed')", [w.opt, user, w.resume, w.jd]);
    await q('insert into optimization_review_runs(id,user_id,resume_id,jd_id) values ($1,$2,$3,$4)', [w.review, user, w.resume, w.jd]);
    await q('insert into applications(id,user_id,optimization_id) values ($1,$2,$3)', [w.app, user, w.opt]);
    await q("insert into expert_workflow_runs(id,user_id,optimization_id,workflow_type) values ($1,$2,$3,'full_resume_rewrite')", [w.run, user, w.opt]);
    await q("insert into application_expert_reports(application_id,run_id,user_id,optimization_id,workflow_type) values ($1,$2,$3,$4,'full_resume_rewrite')", [w.app, w.run, user, w.opt]);
    await q('insert into chat_sessions(id,user_id,optimization_id) values ($1,$2,$3)', [w.chat, user, w.opt]);
    await q("insert into chat_messages(session_id,sender,content) values ($1,'user','hi')", [w.chat]);
    await q('insert into ai_threads(user_id,optimization_id,openai_thread_id) values ($1,$2,$3)', [user, w.opt, `thread-${w.opt}`]);
    await q("insert into content_modifications(user_id,optimization_id,operation,field_path) values ($1,$2,'replace','summary')", [user, w.opt]);
    await q('insert into design_assignments(user_id,optimization_id) values ($1,$2) on conflict (optimization_id) do nothing', [user, w.opt]);
    await q('insert into resume_design_assignments(user_id,optimization_id,template_id,original_template_id) values ($1,$2,$3,$3) on conflict (optimization_id) do nothing', [user, w.opt, template]);
    await q("insert into style_customization_history(user_id,optimization_id,customization_type,changes) values ($1,$2,'color','{}')", [user, w.opt]);
    await q("insert into saved_resumes(user_id,optimization_id,filename) values ($1,$2,'cv.pdf')", [user, w.opt]);
    await q("insert into export_unlocks(user_id,optimization_id,source) values ($1,$2,'ungated')", [user, w.opt]);
    await q("insert into anonymous_ats_scores(session_id,ip_address,ats_score,ats_subscores,ats_suggestions,resume_hash,job_description_hash,user_id) values ($1,'127.0.0.1',50,'{}','[]','a','b',$2)", [randomUUID(), user]);
    return w;
  }
  const owned = async (table, user) => (await admin.query(`select count(*)::int n from ${table} where user_id=$1`, [user])).rows[0].n;
  const canRead = async (user, opt) => (await asRole('authenticated', 'select id from optimizations where id=$1', [opt], user)).rows.length === 1;
  const transfer = async (guest, account) => (await asRole('service_role', 'select public.transfer_guest_work($1,$2) result', [guest, account])).rows[0].result;

  const guest = await newUser(true), account = await newUser(false);
  const work = await guestWork(guest);
  assert.equal(await canRead(guest, work.opt), true);
  assert.equal(await canRead(account, work.opt), false);
  check('the bug: after signing in, the account cannot read the guest optimization');

  assert.ok(files.includes(MIGRATION), `${MIGRATION} is missing: nothing moves a guest's work`);

  const tables = (await admin.query(`select c.table_name from information_schema.columns c
    join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name and t.table_type='BASE TABLE'
    where c.table_schema='public' and c.column_name='user_id' order by 1`)).rows.map(r => r.table_name);
  assert.deepEqual(tables, [...MOVED, ...LEFT].sort());
  check(`every one of the ${tables.length} user-owned tables is either moved or deliberately left`);

  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(asRole(role, 'select public.transfer_guest_work($1,$2)', [guest, account], account), { code: '42501' });
  }
  const grantees = (await admin.query(`select coalesce(r.rolname,'PUBLIC') grantee from pg_proc p,
    lateral aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a left join pg_roles r on r.oid=a.grantee
    where p.oid=$1::regprocedure and a.privilege_type='EXECUTE'`, [FN])).rows.map(r => r.grantee);
  assert.ok(!grantees.includes('PUBLIC') && grantees.includes('service_role'));
  check('clients cannot call the function; service_role can');

  // The account must not need an existing profile: one table references it.
  await admin.query('delete from profiles where user_id=$1', [account]);
  await admin.query('update profiles set credit_balance=2 where user_id=$1', [guest]);
  await admin.query("insert into ai_consent_records(user_id,consent_version,action) values ($1,'v1','grant')", [guest]);
  assert.deepEqual(await transfer(guest, account), { status: 'transferred', optimizations: 1 });
  for (const table of MOVED) {
    assert.equal(await owned(table, guest), 0, `${table} still has guest rows`);
    assert.equal(await owned(table, account), 1, `${table} did not reach the account`);
  }
  assert.equal(await canRead(account, work.opt), true);
  assert.equal(await canRead(guest, work.opt), false);
  assert.equal((await asRole('authenticated', 'select id from chat_messages where session_id=$1', [work.chat], account)).rows.length, 1);
  check('all work moves; the account reads it through RLS and the guest no longer can');

  assert.equal((await admin.query('select credit_balance b from profiles where user_id=$1', [account])).rows[0].b, 0);
  assert.equal(await owned('ai_consent_records', account), 0);
  assert.equal(await owned('welcome_grants', account), 0);
  check('credits, grants and consent stay behind');

  assert.deepEqual(await transfer(guest, account), { status: 'nothing_to_transfer', optimizations: 0 });
  assert.equal(await owned('optimizations', account), 1);
  check('a repeated call changes nothing');

  const second = await newUser(true);
  await guestWork(second);
  assert.equal((await transfer(second, account)).status, 'transferred');
  assert.equal(await owned('optimizations', account), 2);
  check('an account that already has work keeps it and gains the new work');

  const other = await newUser(false), victimWork = await guestWork(other), anon = await newUser(true);
  assert.deepEqual(await transfer(other, account), { status: 'not_a_guest', optimizations: 0 });
  assert.deepEqual(await transfer(randomUUID(), account), { status: 'not_a_guest', optimizations: 0 });
  assert.equal(await canRead(other, victimWork.opt), true);
  const kept = await newUser(true), keptWork = await guestWork(kept);
  assert.deepEqual(await transfer(kept, anon), { status: 'account_required', optimizations: 0 });
  assert.deepEqual(await transfer(kept, randomUUID()), { status: 'account_required', optimizations: 0 });
  assert.deepEqual(await transfer(kept, kept), { status: 'account_required', optimizations: 0 });
  assert.equal(await canRead(kept, keptWork.opt), true);
  check('never takes work from a real account, and never gives it to a guest or a missing user');

  const raced = await newUser(true), a = await newUser(false), b = await newUser(false);
  await guestWork(raced);
  const results = await Promise.all([transfer(raced, a), transfer(raced, b), transfer(raced, a), transfer(raced, b)]);
  assert.equal(results.filter(r => r.status === 'transferred').length, 1);
  const winner = (await owned('optimizations', a)) === 1 ? a : b, loser = winner === a ? b : a;
  for (const table of MOVED) {
    assert.equal(await owned(table, winner), 1, `${table} split between accounts`);
    assert.equal(await owned(table, loser), 0, `${table} split between accounts`);
  }
  check('parallel calls to two accounts never split one guest');

  await admin.query(`create function public.reject_test_move() returns trigger language plpgsql as $$ begin raise exception 'injected failure'; end $$;
    create trigger reject_test_move before update on anonymous_ats_scores for each row execute function public.reject_test_move()`);
  await assert.rejects(transfer(kept, account), /injected failure/);
  for (const table of MOVED) assert.equal(await owned(table, kept), 1, `${table} moved in a failed transfer`);
  check('a failure part way moves nothing');

  console.log(`SUCCESS ${checks} checks; no hosted resources touched.`);
} finally {
  await pool?.end(); await admin?.end().catch(() => {});
  try { docker('rm', '-f', '-v', name); } catch { /* preserve original test failure */ }
}
