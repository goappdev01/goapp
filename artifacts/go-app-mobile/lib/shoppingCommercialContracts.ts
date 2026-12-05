/** Optional verified links, never prerequisites for a manual private shopping list. */
export type ShoppingCommercialReference={
 establishmentId?:string;branchId?:string;commercialProductId?:string;variantId?:string;presentationId?:string;catalogId?:string;
 mapId?:string;mapVersion?:string;floor?:string;zone?:string;aisle?:string;segment?:string;shelf?:string;
 coordinates?:{x:number;y:number;z?:number;frameId:string};verifiedAt?:string;source?:string;
 confidence?:"declared"|"verified"|"pending";marketplaceOfferId?:string;
};
export type ShoppingIndoorPlanningContract={mapId:string;mapVersion:string;entranceId:string;checkoutId:string;
 planningDirection:"backward_from_cold_final";coldFinalItemIds:string[];verifiedReferenceIds:string[]};
export type ShoppingPickupDraftContract={sourceListId:string;sourceItemIds:string[];establishmentId:string;
 authorization:"explicit_confirmation_required";priceBasis:"merchant_confirmation_required";orderId?:string};
