import AsyncStorage from "@react-native-async-storage/async-storage";
import type { GoEntry } from "@/components/AgendaOperativa";
import type { TaskScope } from "./goTaskReminders";
import { readGoLog, updateGoLog } from "./goLogStore";
import { noteInScope } from "./unifiedNotes";
import { validateShopping } from "./shoppingNote";
import { readShoppingRemote, writeShoppingRemote, type ShoppingRemoteSnapshot } from "./shoppingRemoteStore";
import { buildShoppingRecovery, resolveShoppingRecovery, sameShoppingValue as same, type ShoppingRecoveryReview, type ShoppingRecoveryChoices } from "./shoppingRecovery";

const key = (scope: TaskScope) => "shopping_note:" + encodeURIComponent(scope.userId) + ":" + encodeURIComponent(scope.context);
const syncKey = (scope: TaskScope) => key(scope) + ":supabase_sync";
const activeKey = (scope: TaskScope) => key(scope) + ":active_list";
export const shoppingRecoveryKey = (scope: TaskScope) => key(scope) + ":recovery";
const snapshots = new Map<string, ShoppingRemoteSnapshot>();
const queues = new Map<string, Promise<void>>();
const scoped = (rows: GoEntry[], scope: TaskScope) => rows.filter(row => noteInScope(row, scope) && row.note?.shopping !== undefined);
function assertActive(active:()=>boolean) { if(!active())throw Error("La cuenta cambió durante la sincronización de Compras."); }
function serialized<T>(scope:TaskScope,work:()=>Promise<T>):Promise<T>{
  const id=key(scope),next=(queues.get(id)??Promise.resolve()).then(work),tail=next.then(()=>undefined,()=>undefined);
  queues.set(id,tail);void tail.finally(()=>{if(queues.get(id)===tail)queues.delete(id);});return next;
}
export class ShoppingSyncConflictError extends Error {
  readonly code="SHOPPING_SYNC_CONFLICT";
  constructor(readonly review:ShoppingRecoveryReview,message="Esta lista cambió en dos dispositivos. Revisa las copias conservadas y elige los cambios antes de guardar."){
    super(message);this.name="ShoppingSyncConflictError";
  }
}
function valid(rows: GoEntry[], scope: TaskScope) {
  if (rows.length > 100 || new Set(rows.map(row => row.id)).size !== rows.length
    || rows.some(row => !noteInScope(row, scope) || !row.note?.shopping)) throw Error("Las listas de Compras no pertenecen a esta cuenta.");
  rows.forEach(row => validateShopping(row.note!.shopping!));
}
async function marker(scope:TaskScope):Promise<ShoppingRemoteSnapshot|null>{
  const raw=await AsyncStorage.getItem(syncKey(scope)),value=raw?JSON.parse(raw) as ShoppingRemoteSnapshot:null;
  if(value&&(!Number.isSafeInteger(value.revision)||value.revision<0||!Array.isArray(value.lists)))
    throw Error("La referencia local de sincronización es inválida; se conservan las listas.");
  if(value)valid(value.lists,scope);return value;
}
/** Append-only checkpoints; never overwrite a prior local, remote or baseline version. */
async function checkpoint(scope:TaskScope,review:ShoppingRecoveryReview,active:()=>boolean,choices?:ShoppingRecoveryChoices,result?:GoEntry[]){
  assertActive(active);
  const raw=await AsyncStorage.getItem(shoppingRecoveryKey(scope)),saved=raw?JSON.parse(raw) as unknown:[];
  if(!Array.isArray(saved))throw Error("No se pudo leer la recuperación de Compras. Las listas se conservan.");
  const value={review,...(choices?{choices,result}: {})};
  if(!saved.some(row=>same(row?.value,value))){
    const serialized=JSON.stringify([...saved,{at:Date.now(),value}]);
    await AsyncStorage.setItem(shoppingRecoveryKey(scope),serialized);
    const confirmed=await AsyncStorage.getItem(shoppingRecoveryKey(scope));
    if(confirmed!==serialized)throw Error("No se pudo verificar la copia completa de recuperación.");
  }
  assertActive(active);
}
function selectedList(lists:GoEntry[],remoteId:string|null,localId:string|null){
  const exists=(id:string|null)=>!!id&&lists.some(row=>row.id===id);
  return exists(remoteId)?remoteId:exists(localId)?localId:null;
}
async function remember(scope:TaskScope,current:ShoppingRemoteSnapshot,active:()=>boolean){
  assertActive(active);
  if(current.activeListId)await AsyncStorage.setItem(activeKey(scope),current.activeListId);else await AsyncStorage.removeItem(activeKey(scope));
  await AsyncStorage.setItem(syncKey(scope),JSON.stringify(current));assertActive(active);snapshots.set(key(scope),current);
}

/** Reconcile inside the GO log queue so an intervening local edit cannot be overwritten. */
async function reconcile(scope: TaskScope, active: () => boolean) {
  assertActive(active);
  let remote: ShoppingRemoteSnapshot;
  try { remote = await readShoppingRemote(scope); }
  catch (error) {
    if ((error as { code?: string })?.code === "AUTH_REQUIRED" || (error as { code?: string })?.code === "SHOPPING_ACCESS_DENIED") throw error;
    const cached=await marker(scope),local=scoped(await readGoLog(),scope);
    if(!cached||cached.revision<1||!same(local,cached.lists)||!active())throw error;
    valid(local,scope);snapshots.set(key(scope),cached);return;
  }
  assertActive(active);valid(remote.lists,scope);
  const baseline=await marker(scope);
  if(remote.revision===0&&baseline&&baseline.revision>0)throw Error("No aparece el historial remoto de Compras; se conservan las listas locales para revisión.");
  let confirmed:ShoppingRemoteSnapshot|undefined;
  await updateGoLog(async rows=>{
    assertActive(active);
    const local=scoped(rows,scope);valid(local,scope);
    const localActive=await AsyncStorage.getItem(activeKey(scope));
    const review=buildShoppingRecovery(local,remote,baseline,localActive);
    const divergent=local.some(row=>{const server=remote.lists.find(item=>item.id===row.id);return server&&!same(row,server)&&!same(row,baseline?.lists.find(item=>item.id===row.id));});
    if(review.conflicts.length){await checkpoint(scope,review,active);throw new ShoppingSyncConflictError(review);}
    const lists=review.merged;valid(lists,scope);
    const activeListId=selectedList(lists,remote.activeListId,localActive);
    let revision=remote.revision;
    if(!same(lists,remote.lists)||activeListId!==remote.activeListId){
      if(divergent)await checkpoint(scope,review,active,{},lists);
      revision=await writeShoppingRemote(scope,remote.revision,lists,activeListId);assertActive(active);
    }
    confirmed={revision,lists,activeListId};
    return {entries:[...lists,...rows.filter(row=>!scoped([row],scope).length)],result:undefined};
  },()=>assertActive(active));
  if(confirmed)await remember(scope,confirmed,active);
}

/** A catalogue read never creates/restores lists or commits a projected merge. Writes keep reconcile's guards. */
export async function inspectShopping(scope:TaskScope,active:()=>boolean){
  return serialized(scope,async()=>{
    assertActive(active);const remote=await readShoppingRemote(scope);assertActive(active);valid(remote.lists,scope);
    const baseline=await marker(scope),local=scoped(await readGoLog(),scope);valid(local,scope);
    const localActive=await AsyncStorage.getItem(activeKey(scope));assertActive(active);
    const review=buildShoppingRecovery(local,remote,baseline,localActive);valid(review.merged,scope);
    return {lists:review.merged,recovery:review.conflicts.length?review:null,activeListId:localActive||remote.activeListId||undefined};
  });
}
export async function syncShopping(scope: TaskScope, active: () => boolean) {
  return serialized(scope,()=>reconcile(scope,active));
}
/** Supabase must acknowledge every shopping mutation before the local cache changes. */
export async function updateShoppingLog<T>(scope: TaskScope, active: () => boolean,
  update: (rows: GoEntry[]) => { entries: GoEntry[]; result: T } | Promise<{ entries: GoEntry[]; result: T }>): Promise<T> {
  return serialized(scope,async()=>{
    await reconcile(scope,active);
    let confirmed:ShoppingRemoteSnapshot|null=null;
    const result=await updateGoLog(update,()=>assertActive(active),async next=>{
      const previous=snapshots.get(key(scope));if(!previous)throw Error("Compras no tiene una versión remota verificada.");
      const lists=scoped(next,scope);valid(lists,scope);
      const activeListId=selectedList(lists,null,await AsyncStorage.getItem(activeKey(scope)));
      const revision=await writeShoppingRemote(scope,previous.revision,lists,activeListId);assertActive(active);
      confirmed={revision,lists,activeListId};
    });
    if(confirmed)await remember(scope,confirmed,active);return result;
  });
}
export async function selectShoppingList(scope: TaskScope, active: () => boolean, listId: string | null) {
  return serialized(scope,async()=>{
    await reconcile(scope,active);
    const previous=snapshots.get(key(scope));
    if(!previous||listId&&!previous.lists.some(row=>row.id===listId&&!row.deleted&&row.estado!=="rechazado"))
      throw Error("La lista activa no está disponible en esta cuenta.");
    if(previous.activeListId===listId)return;
    const revision=await writeShoppingRemote(scope,previous.revision,previous.lists,listId);assertActive(active);
    await remember(scope,{...previous,revision,activeListId:listId},active);
  });
}
/** A reviewed resolution is rejected if either copy, baseline or server revision changed. */
export async function applyShoppingRecovery(scope:TaskScope,active:()=>boolean,review:ShoppingRecoveryReview,choices:ShoppingRecoveryChoices){
  return serialized(scope,async()=>{
    assertActive(active);valid(review.local,scope);valid(review.remote.lists,scope);
    const remote=await readShoppingRemote(scope);assertActive(active);valid(remote.lists,scope);
    const baseline=await marker(scope);
    let confirmed:ShoppingRemoteSnapshot|undefined;
    await updateGoLog(async rows=>{
      assertActive(active);
      const local=scoped(rows,scope);valid(local,scope);
      const localActive=await AsyncStorage.getItem(activeKey(scope));
      if(!same(local,review.local)||!same(remote,review.remote)||!same(baseline,review.baseline)||localActive!==review.localActiveListId){
        const current=buildShoppingRecovery(local,remote,baseline,localActive);await checkpoint(scope,current,active);
        throw new ShoppingSyncConflictError(current,"Una de las copias cambió. Revisa de nuevo los valores antes de confirmar.");
      }
      const lists=resolveShoppingRecovery(review,choices);valid(lists,scope);
      await checkpoint(scope,review,active,choices,lists);
      const activeListId=selectedList(lists,remote.activeListId,localActive);
      const revision=await writeShoppingRemote(scope,remote.revision,lists,activeListId);assertActive(active);
      confirmed={revision,lists,activeListId};
      return {entries:[...lists,...rows.filter(row=>!scoped([row],scope).length)],result:undefined};
    },()=>assertActive(active));
    if(confirmed)await remember(scope,confirmed,active);
  });
}

/** Read-only access to retained checkpoints for the currently authenticated scope. */
export async function readShoppingRecoveryHistory(scope:TaskScope,active:()=>boolean){
  assertActive(active);const raw=await AsyncStorage.getItem(shoppingRecoveryKey(scope));
  const history=raw?JSON.parse(raw):[];
  if(!Array.isArray(history))throw Error("No se pudieron leer las copias conservadas de Compras.");
  for(const record of history){
    const review=record?.value?.review as ShoppingRecoveryReview|undefined;
    if(review?.version!==1||!Array.isArray(review.local)||!Array.isArray(review.remote?.lists))throw Error("Una copia conservada de Compras no es válida.");
    valid(review.local,scope);valid(review.remote.lists,scope);
    if(review.baseline)valid(review.baseline.lists,scope);
    if(record.value.result)valid(record.value.result,scope);
  }
  assertActive(active);return history;
}
