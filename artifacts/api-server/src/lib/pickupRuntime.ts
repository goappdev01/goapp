import type { PickupRepository } from './pickupService';
import { createPostgresPickupRepository, type PickupSqlPool } from './pickupPostgresRepository';
import { createPickupCatalogResolver } from './pickupCatalogResolver';
import { bearerHeader, supabaseRequest } from './supabase';
import { serverModulePublication } from './modulePublication';

/** No credentials, URLs or project IDs embedded in code; no local/production fallback. */
export function pickupDevTargetAllowed(env:NodeJS.ProcessEnv):boolean {
 if(env.GO_PICKUP_PERSISTENCE_ENABLED!=='true'||env.RAILWAY_ENVIRONMENT_NAME!=='desarrollo'
   ||env.GO_PICKUP_ENVIRONMENT!=='development')return false;
 try{
  const project=env.GO_PICKUP_EXPECTED_SUPABASE_PROJECT_REF;
  if(!project||!/^[a-z0-9]{6,32}$/.test(project))return false;
  const api=new URL(env.SUPABASE_URL??''),database=new URL(env.DATABASE_URL??'');
  if(api.protocol!=='https:'||api.hostname!==project+'.supabase.co'||!['postgres:','postgresql:'].includes(database.protocol))return false;
  return database.hostname==='db.'+project+'.supabase.co'
   ||database.hostname.endsWith('.pooler.supabase.com')&&decodeURIComponent(database.username).endsWith('.'+project);
 }catch{return false;}
}
export function createDevPickupRepositoryProvider({env=process.env,loadPool,verifyBearer}: {
 env?:NodeJS.ProcessEnv;loadPool?:()=>Promise<PickupSqlPool>;
 verifyBearer?:(authorization:string)=>Promise<{userId:string}>;
}={}) {
 let pending:Promise<PickupRepository>|undefined;
 return async(authorization:string):Promise<PickupRepository|undefined>=>{
  if(!pickupDevTargetAllowed(env))return undefined;
  try{
   pending??=(async()=>{
    const pool=loadPool?await loadPool():(await import('@workspace/db')).pool;
    const verifier=verifyBearer??(async(header:string)=>{
     const response=await supabaseRequest('/auth/v1/user',{headers:bearerHeader(header)});
     if(!response.ok)throw Error('AUTH_REQUIRED');const user=await response.json() as {id?:unknown};
     if(typeof user?.id!=='string')throw Error('AUTH_REQUIRED');return{userId:user.id};
    });
    return createPostgresPickupRepository({pool,verifyBearer:verifier,resolveBusinesses:createPickupCatalogResolver(serverModulePublication)});
   })();
   const repository=await pending;
   if(!await repository.ready?.(authorization))return undefined;
   return repository;
  }catch{pending=undefined;return undefined;}
 };
}
