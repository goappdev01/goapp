import type {Router,Request,Response} from "express";
import type {PrintRuntime} from "./router";
import type {PrintAccess} from "./store";
import {PrintReviewStore} from "./review-store";
import {printIdSchema,PrintRuleError} from "@workspace/api-zod/go-print";
type Handler=(req:Request,res:Response,r:PrintRuntime,a:PrintAccess)=>Promise<void>;
export function mountPrintReview(router:Router,route:(h:Handler)=>any){
 const store=(r:PrintRuntime)=>{if(!(r.store instanceof PrintReviewStore))throw new PrintRuleError("DOCUMENT_REVIEW_NOT_CONFIGURED");return r.store;};
 const ids=(req:Request)=>[printIdSchema.parse(req.params.businessId),printIdSchema.parse(req.params.orderId)] as const;
 router.get('/businesses/:businessId/orders/:orderId/review',route(async(req,res,r,a)=>{res.json(await store(r).orderReview(...ids(req),a,req.query.history==='1'));}));
 router.post('/businesses/:businessId/orders/:orderId/review/accept',route(async(req,res,r,a)=>{res.json(await store(r).acceptDocumentSet(...ids(req),req.body,a));}));
 router.post('/businesses/:businessId/immediate/:orderId/documents',route(async(req,res,r,a)=>{res.json(await store(r).reviseDocuments(...ids(req),req.body,a));}));
 router.post('/businesses/:businessId/orders/:orderId/documents/:documentId/configuration/accept',route(async(req,res,r,a)=>{res.json(await store(r).acceptConfiguration(...ids(req),printIdSchema.parse(req.params.documentId),req.body,a));}));
 router.post('/businesses/:businessId/orders/:orderId/documents/:documentId/visual/accept',route(async(req,res,r,a)=>{res.json(await store(r).acceptVisual(...ids(req),printIdSchema.parse(req.params.documentId),req.body,a));}));
}
