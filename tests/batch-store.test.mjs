import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";

const source = await readFile("lib/batch-store.ts","utf8");
const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const store = await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));

test("batch survives navigation and rejects duplicate runs", () => {
  const unsubscribe=store.subscribeBatch(()=>{});
  store.updateItems(()=>[{id:"a"}]);
  const signal=store.beginBatch();
  unsubscribe();
  assert.equal(store.getBatch().items.length,1);
  assert.equal(store.beginBatch(),undefined);
  store.cancelBatch();
  assert.ok(signal.aborted);
  store.endBatch(signal);
  store.clearBatch();
});

test("clearing a batch revokes downloads and stale completion cannot unlock a new run", context=>{
  const revoke=context.mock.method(URL,"revokeObjectURL",()=>{});
  store.updateItems(()=>[{id:"file",url:"blob:test"}]);
  const first=store.beginBatch();
  store.clearBatch();
  assert.equal(revoke.mock.callCount(),1);
  assert.ok(first.aborted);
  const next=store.beginBatch();
  store.endBatch(first);
  assert.ok(store.getBatch().busy);
  store.endBatch(next);
  store.clearBatch();
});

test("idle results expire but an active batch can finish", context=>{
  context.mock.timers.enable({apis:["setTimeout"]});
  store.updateItems(()=>[{id:"file"}]);
  const signal=store.beginBatch();
  context.mock.timers.tick(3600000);
  assert.equal(store.getBatch().items.length,1);
  store.endBatch(signal);
  context.mock.timers.tick(3600000);
  assert.equal(store.getBatch().items.length,0);
});
