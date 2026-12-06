import { bookingActivityEnabled, canonicalBookingActivity, defaultGoModulePublication,
 type GoModulePublication, type PickupBusiness } from '@workspace/api-zod';
import type { PickupBusinessResolver } from './pickupPostgresRepository';

/** Read projection of existing establishments/items. No copies, publication or write side effects. */
export function createPickupCatalogResolver(publication:()=>GoModulePublication=defaultGoModulePublication): PickupBusinessResolver {
 return async(db,_actor,businessId)=>{
  const rows=(await db.query('select go_pickup_private.catalog_sources($1) data',[businessId??null])).rows[0].data;
  if(!Array.isArray(rows))throw Error('PICKUP_CATALOG_UNAVAILABLE');
  return rows.filter(row=>row.owned||bookingActivityEnabled(row.category,publication(),true)).map(row=>({
   id:row.id,branchId:row.id,name:row.name,location:row.location,products:row.products,openingHours:row.openingHours,
   config:{version:1,businessId:row.id,branchId:row.id,revision:0,enabled:false,
    categories:[canonicalBookingActivity(row.category)??'sin-categoria'],timezone:row.timezone,
    freeText:canonicalBookingActivity(row.category)!=='restaurante',minimumLeadMinutes:0,windows:[]},
  } as PickupBusiness));
 };
}
