// Tab-local memory only. Never persist file contents or worker tickets in browser storage.
export type BatchItem = {
  id:string; file:File; format:string; status:string; url?:string; blob?:Blob;
  formats:readonly string[]; tool:string;
};
type Snapshot = { items:BatchItem[]; busy:boolean };
const initial:Snapshot = {items:[],busy:false};
let state = initial;
let active:AbortController | undefined;
let expiry:ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<()=>void>();

function publish(next:Snapshot) {
  state = next;
  clearTimeout(expiry);
  if (!state.busy && state.items.length) expiry = setTimeout(clearBatch, 60*60*1000);
  listeners.forEach(listener=>listener());
}

export const getBatch = () => state;
export const emptyBatch = () => initial;
export function subscribeBatch(listener:()=>void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function updateItems(update:(items:BatchItem[])=>BatchItem[]) {
  publish({...state,items:update(state.items)});
}
export function clearBatch() {
  active?.abort();
  active = undefined;
  state.items.forEach(item=>{if(item.url) URL.revokeObjectURL(item.url);});
  publish(initial);
}
export function cancelBatch() { active?.abort(); }
export function beginBatch() {
  if (active) return;
  active = new AbortController();
  publish({...state,busy:true});
  return active.signal;
}
export function endBatch(signal:AbortSignal) {
  if (active?.signal !== signal) return;
  active = undefined;
  publish({...state,busy:false});
}
