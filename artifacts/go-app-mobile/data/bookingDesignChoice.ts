import type {BookableItem,BookingDesignSelection} from "./booking";
/** Display/selection helpers only. The booking command validates ownership and the current catalogue again. */
export function catalogDesignReferences(item:Pick<BookableItem,"photoUri"|"photoUris">):string[]{
  const refs=item.photoUris?.length?item.photoUris:item.photoUri&&item.photoUri!=="none"?[item.photoUri]:[];
  return [...new Set(refs.filter(ref=>typeof ref==="string"&&(ref.startsWith("go-storage:")||/^demo-catalog:[a-z0-9-]+$/.test(ref))))];
}
export function chooseCatalogDesign(current:readonly BookingDesignSelection[],item:Pick<BookableItem,"id"|"photoUri"|"photoUris">,photoRef?:string):BookingDesignSelection[]{
  if(photoRef&&!catalogDesignReferences(item).includes(photoRef))throw Error("El diseño ya no está disponible. Elige otra foto o continúa sin diseño.");
  return [...current.filter(choice=>choice.serviceId!==item.id),...(photoRef?[{serviceId:item.id,photoRef}]:[])];
}
export function reviewCatalogDesigns(choices:readonly BookingDesignSelection[],items:readonly BookableItem[],serviceIds:readonly string[]):BookingDesignSelection[]{
  return choices.filter(choice=>serviceIds.includes(choice.serviceId)).map(choice=>{
    const item=items.find(item=>item.id===choice.serviceId);
    if(!item||!catalogDesignReferences(item).includes(choice.photoRef))throw Error("El diseño ya no está disponible. Elige otra foto o continúa sin diseño.");
    return {...choice};
  });
}
