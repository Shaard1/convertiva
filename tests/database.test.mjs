import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const schema = await readFile("supabase/setup.sql", "utf8");
const upgrade = await readFile("supabase/migrations/20261222000100_quota_and_worker_attempts.sql", "utf8");
const alice = "11111111-1111-4111-a111-111111111111";
const bob = "22222222-2222-4222-a222-222222222222";
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (...args) => (await rows(...args))[0];

before(async () => {
  // Only the platform objects referenced by setup.sql. No network or project credentials.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('request.jwt.claim.sub', true)::uuid $$;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean);
    create table storage.objects(bucket_id text, name text);
    create function storage.foldername(text) returns text[] language sql as
      $$ select string_to_array($1, '/') $$;
    insert into auth.users values ('${alice}'), ('${bob}');
  `);
  await db.exec(schema);
});
after(() => db.close());

test("setup can be reapplied without losing account state or exposing private buckets", async () => {
  await db.query("insert into test_billing values ($1,'a',true),($2,'b',false)", [alice, bob]);
  await db.exec(schema);
  assert.deepEqual(await rows("select public from storage.buckets"), [{public:false}, {public:false}]);
  await db.transaction(async tx => {
    await tx.exec(`set local role authenticated; set local request.jwt.claim.sub = '${alice}'`);
    assert.deepEqual((await tx.query("select user_id, active from test_billing")).rows, [{user_id:alice, active:true}]);
    const grants = await tx.query(`select has_function_privilege(current_user,oid,'EXECUTE') as allowed
      from pg_proc where pronamespace='public'::regnamespace and
        (proname like '%conversion%' or proname='fail_worker_attempt')`);
    assert.ok(grants.rows.length && grants.rows.every(row => !row.allowed));
  });
});

test("the upgrade recreates the expected functions and is safe to rerun", async () => {
  const definitions = () => rows(`select proname, pg_get_functiondef(oid) as definition, proacl::text as permissions
    from pg_proc where pronamespace='public'::regnamespace
    and proname in ('fail_worker_attempt','finish_conversion_attempt','reserve_conversion_api_daily_usage')
    order by proname`);
  const expected = await definitions();
  const accounts = await rows("select * from test_billing order by user_id");
  assert.equal(expected.length, 3);
  await db.exec(`drop function fail_worker_attempt(text,int);
    drop function finish_conversion_attempt(text,int,jsonb);
    drop function reserve_conversion_api_daily_usage(uuid,int);`);
  await db.exec(upgrade);
  await db.exec(upgrade);
  assert.deepEqual(await definitions(), expected);
  assert.deepEqual(await rows("select * from test_billing order by user_id"), accounts);
});

test("guest and account quotas reject excess usage and restore a released reservation", async () => {
  for (const [kind, id] of [["guest","test-guest"], ["authenticated",alice]]) {
    const reserve = () => one("select * from reserve_" + kind + "_conversion_usage($1,current_date,1,1)", [id]);
    assert.deepEqual(await reserve(), {allowed:true, conversions_used:1});
    assert.deepEqual(await reserve(), {allowed:false, conversions_used:1});
    await db.query("select release_" + kind + "_conversion_usage($1,current_date,1)", [id]);
    assert.equal((await reserve()).allowed, true);
  }
});

test("API key quotas and request limits enforce the configured boundary", async () => {
  const {id} = await one(`insert into conversion_api_keys(name,key_hash,key_prefix,rate_limit_per_minute,daily_conversion_limit)
    values('fixture','fixture','fixture',1,1) returning id`);
  const rate = () => one("select * from check_conversion_api_rate_limit($1)", [id]);
  assert.equal((await rate()).allowed, true);
  assert.equal((await rate()).allowed, false);
  const reserve = () => one("select * from reserve_conversion_api_daily_usage($1,1)", [id]);
  const first = await reserve();
  assert.equal(first.allowed, true);
  assert.equal((await reserve()).allowed, false);
  await db.query("select release_conversion_api_daily_usage($1,$2,1)", [id, first.usage_date]);
  assert.equal((await reserve()).allowed, true);
});

async function enqueue(id, engine, tool) {
  await db.query(`insert into conversion_platform_jobs(id,status,task_payload,expires_at)
    values($1,'queued',$2,now()+interval '1 hour')`, [id, JSON.stringify({engine,tool})]);
}
const claim = () => one("select * from claim_next_worker_conversion_job(array['audio'])");
const finish = async (id, attempt, files) => (await one("select finish_conversion_attempt($1,$2,$3) as ok",
  [id, attempt, JSON.stringify(files)])).ok;
const output = {id:crypto.randomUUID(),fileName:"sample.mp3",mimeType:"audio/mpeg",size:42,storagePath:"media/outputs/sample.mp3"};

test("reclaim fences late completion and output metadata commits atomically", async () => {
  await enqueue("media","ffmpeg","audio");
  assert.equal((await claim()).job_id,"media");
  assert.equal(await claim(),undefined);
  await db.exec("update conversion_platform_jobs set worker_lease_expires_at=now()-interval '1 second' where id='media'");
  assert.equal(await finish("media",1,[output]),false);
  assert.equal((await claim()).job_id,"media");
  assert.equal(await finish("media",1,[output]),false);
  assert.equal(await finish("media",2,[]),false);
  await assert.rejects(finish("media",2,[output,output]), {code:"23505"});
  assert.equal((await one("select status from conversion_platform_jobs where id='media'")).status,"processing");
  assert.equal(await finish("media",2,[output]),true);
  assert.equal(await finish("media",2,[output]),false);
  assert.deepEqual(await rows("select file_name from conversion_platform_files where job_id='media'"),[{file_name:"sample.mp3"}]);
  await db.exec("delete from conversion_platform_jobs where id='media'");
  assert.deepEqual(await rows("select id from conversion_platform_files where job_id='media'"),[]);
});

test("only a live lease can report worker failure, including before reclaim", async () => {
  await enqueue("retry","ffmpeg","audio");
  const fail = async attempt => (await one("select fail_worker_attempt('retry',$1) as ok",[attempt])).ok;
  assert.equal((await claim()).job_id,"retry");
  await db.exec("update conversion_platform_jobs set worker_lease_expires_at=now()-interval '1 second' where id='retry'");
  assert.equal(await fail(1),false);
  assert.equal((await claim()).job_id,"retry");
  assert.equal(await fail(1),false);
  assert.equal(await fail(2),true);
  assert.equal(await fail(2),false);
  assert.equal(await finish("retry",2,[output]),false);
});

test("public request throttling counts calls and resets expired windows", async () => {
  const rate = () => one("select * from check_public_request_rate_limit(repeat('a',64),1,60)");
  assert.equal((await rate()).allowed,true);
  assert.equal((await rate()).allowed,false);
  await db.exec("update public_request_rate_limits set expires_at=now()-interval '1 second'");
  assert.equal((await rate()).allowed,true);
});

test("image and media claims stay separate and cancelled jobs cannot publish", async () => {
  await enqueue("image","sharp","image");
  assert.equal(await claim(),undefined);
  assert.equal((await one("select * from claim_next_inline_conversion_job()")).job_id,"image");
  await db.exec("update conversion_platform_jobs set status='failed',error='Cancelled' where id='image'");
  assert.equal(await finish("image",1,[output]),false);
});

test("admin actions require the server role and log only committed transitions", async () => {
  const migration = await readFile("supabase/migrations/20261222000300_admin_actions.sql", "utf8");
  await db.exec(migration);
  await db.exec(migration);
  for (const role of ["anon", "authenticated", "service_role"]) {
    const permissions = await one(`select
      has_function_privilege($1::name,'manage_conversion_resource(uuid,text,text)','EXECUTE') as execute,
      has_table_privilege($1::name,'conversion_admin_events','SELECT') as read,
      has_table_privilege($1::name,'conversion_admin_events','UPDATE') as edit`, [role]);
    assert.deepEqual(permissions, {execute:role==="service_role", read:role==="service_role", edit:false});
  }
  const manage = async (action,target) => (await one(
    "select manage_conversion_resource($1,$2,$3) as changed",[alice,action,target])).changed;
  assert.equal(await manage("hold",alice),false);
  assert.equal(await manage("hold",bob),true);
  assert.equal(await manage("hold",bob),false);
  assert.equal(await manage("resume",bob),true);
  const key = await one("insert into conversion_api_keys(name,key_hash,key_prefix,user_id) values('admin','admin','admin',$1) returning id",[bob]);
  assert.equal(await manage("revoke",key.id),true);
  assert.equal(await manage("revoke",key.id),false);
  assert.equal((await one("select is_active from conversion_api_keys where id=$1",[key.id])).is_active,false);
  await enqueue("managed","ffmpeg","audio");
  assert.equal(await manage("retry","managed"),false);
  assert.equal(await manage("cancel","managed"),true);
  assert.equal(await manage("retry","managed"),false);
  await db.exec("update conversion_platform_jobs set error='Failed' where id='managed'");
  assert.equal(await manage("retry","managed"),true);
  assert.equal((await one("select count(*)::int n from conversion_admin_events where actor_id=$1",[alice])).n,5);
  await assert.rejects(db.query("select manage_conversion_resource(null,'cancel','managed')"),{code:"23502"});
  assert.equal((await one("select status from conversion_platform_jobs where id='managed'")).status,"queued");
});
