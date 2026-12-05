import { isShoppingQuantity, localShoppingDate, sameShoppingPresentation, type ShoppingDocument, type ShoppingItem } from "./shoppingNote";
export type ShoppingSuggestion={key:string;item:ShoppingItem;sourceListId:string;quantity:number;intervalDays:number;lastDate:string;dueDate:string;purchasesCount:number};
const matches=(a:ShoppingItem,b:ShoppingItem)=>sameShoppingPresentation({...a,id:"history"},{...b,id:"current"});
const day=(date:string)=>Date.parse(date+"T12:00:00Z")/86400000;
/** Only finalized snapshots are evidence. Reading, suggestions and rejection never add a product. */
export function shoppingRecommendations(lists:{id:string;doc:ShoppingDocument}[],active:ShoppingDocument,today=localShoppingDate()):ShoppingSuggestion[]{
 if(active.preferences?.recommendations===false)return [];
 const currentDay=day(today);if(!Number.isFinite(currentDay))return [];
 const purchases=new Map<string,NonNullable<ShoppingDocument["purchases"]>[number]>();
 for(const row of lists)for(const purchase of row.doc.purchases||[])if(!purchases.has(purchase.id)&&Number.isFinite(day(purchase.date))&&day(purchase.date)<=currentDay)purchases.set(purchase.id,purchase);
 const candidates=new Map<string,{item:ShoppingItem;sourceListId:string}>();
 for(const row of lists)for(const item of row.doc.items)if(!item.catalogHidden&&isShoppingQuantity(item.quantity)&&!candidates.has(item.id))candidates.set(item.id,{item,sourceListId:row.id});
 const result:ShoppingSuggestion[]=[];
 for(const {item,sourceListId}of candidates.values()){
  if(active.items.some(i=>i.selected&&sameShoppingPresentation(i,item)))continue;
  const history=[...purchases.values()].flatMap(p=>{const found=p.items.find(i=>matches(i,item)&&i.selected&&i.bought&&isShoppingQuantity(i.quantity));return found?[{id:p.id,date:p.date,quantity:found.quantity}]:[];}).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const distinct=[...new Map(history.map(p=>[p.date,p])).values()];if(distinct.length<3)continue;
  const recent=distinct.slice(-6),intervals=recent.slice(1).map((p,i)=>day(p.date)-day(recent[i].date)).sort((a,b)=>a-b);
  const intervalDays=intervals[Math.floor(intervals.length/2)];if(intervalDays<1||intervals.some(n=>Math.abs(n-intervalDays)>Math.max(2,intervalDays*.5)))continue;
  const last=recent.at(-1)!,dueDay=day(last.date)+intervalDays;if(dueDay>currentDay+2)continue;
  const key=item.id+":"+last.id;if(active.dismissedSuggestions?.includes(key))continue;
  const frequency=new Map<number,number>();for(const p of recent)frequency.set(p.quantity,(frequency.get(p.quantity)||0)+1);
  const quantity=[...recent].reverse().sort((a,b)=>(frequency.get(b.quantity)||0)-(frequency.get(a.quantity)||0))[0].quantity;
  if(result.some(value=>matches(value.item,item)))continue;
  result.push({key,item,sourceListId,quantity,intervalDays,lastDate:last.date,dueDate:new Date(dueDay*86400000).toISOString().slice(0,10),purchasesCount:recent.length});
 }
 return result.sort((a,b)=>Number(!!b.item.favorite)-Number(!!a.item.favorite)||a.dueDate.localeCompare(b.dueDate)||a.item.name.localeCompare(b.item.name));
}
