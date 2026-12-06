import { PickupError, pickupDecimal, pricePickupLines, validatePickupLine, type PickupActor, type PickupBusiness, type PickupConfig, type PickupOrder } from '@workspace/api-zod';
import type { PickupRepository, PickupTransaction, PickupUsual } from './pickupService';

/** DEV-only adapter, default disabled until the versioned schema and activation are approved.
 * One real connection/transaction runs the existing pickupService callback.
 * No SQL business-rule clone, REST transaction emulation or process-wide mutex.
 */
export interface PickupSqlConnection {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, any>[]; rowCount: number | null }>;
  release(destroy?: boolean): void;
}
export interface PickupSqlPool { connect(): Promise<PickupSqlConnection> }
export type PickupBusinessResolver = (
  connection: PickupSqlConnection, actor: PickupActor, businessId?: string,
) => Promise<PickupBusiness[]>;
const denied = (): never => { throw new PickupError('FORBIDDEN', 'No tienes acceso a este encargo.'); };
const uuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function createPostgresPickupRepository({ pool, verifyBearer, resolveBusinesses }: {
  pool: PickupSqlPool;
  /** Existing official auth verifier must validate the ORIGINAL bearer, never decode claims locally. */
  verifyBearer: (authorization: string) => Promise<{ userId: string }>;
  /** Canonical catalogue/opening/publication resolver, using THIS transaction connection.
   * Must not substitute mobile/local data, other connections or a parallel catalogue.
   * Runtime supplies the existing canonical catalogue resolver, never a mobile copy.
   */
  resolveBusinesses: PickupBusinessResolver;
}): PickupRepository {
  const credentials = new WeakMap<PickupActor, string>();
  async function connection<T>(authorization: string, work: (db: PickupSqlConnection, userId: string) => Promise<T>) {
    if (!/^Bearer \S+$/.test(authorization)) denied();
    const identity = await verifyBearer(authorization);
    if (!uuid(identity.userId)) denied();
    const db = await pool.connect(); let destroy = false;
    try {
      await db.query('begin isolation level read committed');
      await db.query("set local role go_pickup_executor; set local lock_timeout='5s'; set local statement_timeout='15s'");
      await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
        [identity.userId, JSON.stringify({ sub: identity.userId, role: 'authenticated' })]);
      await db.query('select go_pickup_private.assert_context()');
      const result = await work(db, identity.userId);
      await db.query('commit');
      return result;
    } catch (error) {
      try { await db.query('rollback'); } catch { destroy = true; }
      if (error instanceof PickupError) throw error;
      const code = (error as { code?: string })?.code;
      if (code === '42501') denied();
      if (code === '23505') throw new PickupError('ORDER_EXISTS', 'El identificador ya existe. Recupera el resultado.');
      if(code==='40001'||code==='40P01')throw new PickupError('REVISION_CONFLICT','Otro dispositivo ha cambiado los datos. Revisa y reintenta.');
      if(/^PT4\d\d$/.test(code??'')||code==='22P02'){
        const reason=String((error as Error).message);throw new PickupError(/^CATALOG_[A-Z_]+$/.test(reason)?reason:'INVALID_SELECTION','Revisa los productos, opciones y condiciones de recogida.');
      }
      // No automatic retries: a lost COMMIT response may already be durable.
      throw new PickupError('PICKUP_SAVE_UNCONFIRMED', 'No se pudo confirmar la operación. Reintenta con la misma referencia.');
    } finally { db.release(destroy); }
  }
  function token(actor: PickupActor) { const value = credentials.get(actor); if (!value) return denied(); return value; }
  async function liveScope(db: PickupSqlConnection, actor: PickupActor) {
    const owned: string[] = (await db.query('select go_pickup_private.owned_businesses() ids')).rows[0].ids;
    const held = actor.businessScopes.map(scope => {
      if (scope.branchId !== scope.businessId) denied(); return scope.businessId;
    }).sort();
    if (JSON.stringify(owned) !== JSON.stringify(held)) denied();
  }
  function transaction(db: PickupSqlConnection, actor: PickupActor, writing: boolean): PickupTransaction {
    const documents = async <T>(sql: string, values: unknown[] = []): Promise<T[]> =>
      (await db.query(sql, values)).rows.map(row => row.document as T);
    async function sources(businessId?: string) {
      const rows = await resolveBusinesses(db, actor, businessId);
      const out: PickupBusiness[] = [];
      for (const b of rows) {
        if (!uuid(b.id) || b.branchId !== b.id || b.config.businessId !== b.id || b.config.branchId !== b.id
          || businessId && b.id !== businessId) throw new PickupError('BUSINESS_UNAVAILABLE', 'El establecimiento no está disponible.');
        const visible = (await db.query('select go_pickup_private.business_visible($1) allowed', [b.id])).rows[0]?.allowed;
        if (!visible) continue;
        const saved = await documents<PickupConfig>('select document from go_pickup_private.configurations where business_id=$1', [b.id]);
        // A missing configuration is only a disabled, unsaved default from the resolver.
        const config = saved[0] ?? { ...b.config, enabled: false, revision: 0 };
        out.push({ ...b, config });
      }
      return out;
    }
    return {
      businesses: () => sources(),
      async business(id, branchId) {
        if (!uuid(id) || branchId !== id) return null;
        if (writing) {await db.query('select go_pickup_private.lock_business($1)', [id]);await liveScope(db,actor);}
        return (await sources(id))[0] ?? null;
      },
      orders: () => documents<PickupOrder>('select document from go_pickup_private.orders order by id'),
      async order(id) {
        const row=(await documents<PickupOrder>('select document from go_pickup_private.orders where id=$1' + (writing ? ' for update' : ''), [id]))[0] ?? null;
        if(writing&&row){if(row.erased)throw new PickupError('PICKUP_DATA_ERASED','Este encargo pertenece al historial anonimizado.');
          await db.query('select go_pickup_private.lock_business($1)',[row.businessId]);await liveScope(db,actor);}
        return row;
      },
      async quoteLines(draft,business){
        const base=pricePickupLines(draft.lines,business.config,business.products),out=[];
        for(const line of base){
          if(!line.productId){out.push(line);continue;}
          const product=business.products.find(p=>p.id===line.productId)!;
          if(product.requiresQuote===false&&product.priceMinor===null&&!line.selectedAssociationIds?.length&&!line.offerMembershipIds?.length){out.push(line);continue;}
          const q=(await db.query('select go_pickup_private.catalog_quote($1,$2,$3) data',[business.id,line,draft.window.startsAt])).rows[0].data;
          if(q.ready!==true||q.currency!=='EUR'||!Number.isFinite(q.totalPrice))throw new PickupError('CATALOG_SELECTION_REQUIRED','Completa las opciones del catálogo antes de enviar.');
          const root=q.lines.find((item:{itemId:string})=>item.itemId===line.productId);
          if(!root)throw new PickupError('PRODUCT_UNAVAILABLE','El producto no está disponible.');
          out.push({...line,title:root.name,estimateMinor:Math.round(q.totalPrice*100*pickupDecimal(line.quantity)/1000),catalogQuote:q});
        }return out;
      },
      async activeOrders(businessId, branchId) {
        if (branchId !== businessId) return [];
        return (await db.query('select go_pickup_private.capacity_claims($1) claims', [businessId])).rows[0].claims;
      },
      async save(order) {
        if (!writing) denied();
        if (order.revision === 1) {
          await db.query(`insert into go_pickup_private.orders(id,business_id,branch_id,customer_id,revision,document,status,starts_at,ends_at)
            values($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [order.id, order.businessId, order.branchId, order.customerId,
            order.revision, order, order.status, order.window.startsAt, order.window.endsAt]);
        } else {
          const result = await db.query(`update go_pickup_private.orders set revision=$2,document=$3,status=$4,starts_at=$5,ends_at=$6
            where id=$1 and revision=$7`, [order.id, order.revision, order, order.status,
            order.window.startsAt, order.window.endsAt, order.revision - 1]);
          if (result.rowCount !== 1) throw new PickupError('REVISION_CONFLICT', 'El encargo ha cambiado. Recupera su última versión.');
        }
      },
      async saveConfig(config) {
        if (!writing) denied();
        if (config.revision === 1) {
          await db.query(`insert into go_pickup_private.configurations(business_id,branch_id,revision,document)
            values($1,$2,$3,$4)`, [config.businessId, config.branchId, config.revision, config]);
        } else {
          const changed = await db.query(`update go_pickup_private.configurations set revision=$2,document=$3
            where business_id=$1 and revision=$4`, [config.businessId, config.revision, config, config.revision - 1]);
          if (changed.rowCount !== 1) throw new PickupError('REVISION_CONFLICT', 'La configuración ha cambiado.');
        }
      },
      usuals: () => documents<PickupUsual>("select document from go_pickup_private.usuals where jsonb_typeof(document->'draft')='object' and coalesce(document->>'erased','false')<>'true' order by id"),
      async saveUsual(value) {
        if (!writing) denied();
        await db.query(`insert into go_pickup_private.usuals(id,customer_id,document) values($1,$2,$3)
          on conflict(id) do update set document=excluded.document where go_pickup_private.usuals.customer_id=excluded.customer_id`,
          [value.id, value.customerId, value]);
      },
      async project(value, revision) {
        if (!writing) denied();
        await db.query('insert into go_pickup_private.outbox(order_id,revision,projection) values($1,$2,$3)', [value.sourceId, revision, value]);
      },
    };
  }
  return {
    async quote(actor,businessId,line,startsAt){
      validatePickupLine(line);
      if(!line.productId||startsAt!==undefined&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(startsAt)||!Number.isFinite(Date.parse(startsAt))))
        throw new PickupError('INVALID_SELECTION','Revisa el producto y la fecha.');
      return connection(token(actor),async(db,userId)=>{
        if(userId!==actor.userId)denied();await liveScope(db,actor);
        const business=await transaction(db,actor,false).business(businessId,businessId);
        if(!business||!business.config.enabled)throw new PickupError('PICKUP_DISABLED','El establecimiento no admite recogida.');
        pricePickupLines([line],business.config,business.products);
        return (await db.query('select go_pickup_private.catalog_quote($1,$2,$3) data',[businessId,line,startsAt??null])).rows[0].data;
      });
    },
    async ready(authorization){
      try{return await connection(authorization,async db=>(await db.query('select go_pickup_private.protocol() version')).rows[0].version===2);}
      catch{return false;}
    },
    async actor(authorization) {
      const actor = await connection(authorization, async (db, userId) => {
        const owned: string[] = (await db.query('select go_pickup_private.owned_businesses() ids')).rows[0].ids;
        return Object.freeze({ userId, businessScopes: Object.freeze(owned.map(id => Object.freeze({ businessId: id, branchId: id }))) });
      });
      credentials.set(actor, authorization); return actor;
    },
    async read(actor, work) {
      return connection(token(actor), async (db, userId) => {
        if (userId !== actor.userId) denied();
        await liveScope(db, actor);
        return work(transaction(db, actor, false));
      });
    },
    async transact(actor, requestId, fingerprint, work) {
      return connection(token(actor), async (db, userId) => {
        if (userId !== actor.userId) denied();
        await liveScope(db, actor);
        await db.query("select pg_advisory_xact_lock(hashtextextended('go-pickup-request:'||$1||':'||$2,0))", [userId, requestId]);
        const prior = (await db.query('select fingerprint,result,erased from go_pickup_private.receipts where actor_id=$1 and request_id=$2', [userId, requestId])).rows[0];
        if (prior) {
          if(prior.erased)throw new PickupError('PICKUP_DATA_ERASED','Los datos personales de esta operación se han eliminado.');
          if (prior.fingerprint !== fingerprint) throw new PickupError('IDEMPOTENCY_CONFLICT', 'Esta referencia ya tiene otras condiciones.');
          // A receipt is not a permanent permission grant after business ownership changes.
          if (prior.result.customerId !== userId && !(prior.result.businessId
            && (await db.query('select go_pickup_private.manages($1) allowed', [prior.result.businessId])).rows[0].allowed)) denied();
          return prior.result;
        }
        const result = await work(transaction(db, actor, true));
        await db.query('insert into go_pickup_private.receipts(actor_id,request_id,fingerprint,result) values($1,$2,$3,$4)', [userId, requestId, fingerprint, result]);
        return result;
      });
    },
  };
}
