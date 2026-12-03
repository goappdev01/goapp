import type {Router,Request,Response} from 'express';
import type {PrintRuntime} from './router';
import type {PrintAccess} from './store';
import {printIdSchema,PrintRuleError} from '@workspace/api-zod/go-print';
import {PrintResultStore} from './print-result-store';
export function mountPrintResults(router:Router,route:(fn:(req:Request,res:Response,runtime:PrintRuntime,access:PrintAccess)=>Promise<void>)=>any){
 const store=(r:PrintRuntime)=>{if(!(r.store instanceof PrintResultStore))throw new PrintRuleError('PRINT_RESULT_NOT_CONFIGURED');return r.store;};
 const ids=(r:Request)=>[printIdSchema.parse(r.params.businessId),printIdSchema.parse(r.params.orderId)] as const;
 const doc=(r:Request)=>[...ids(r),printIdSchema.parse(r.params.documentId),printIdSchema.parse(r.params.resultId)] as const;
 router.post('/businesses/:businessId/orders/:orderId/results/prepare',route(async(req,res,r,a)=>{res.json(await store(r).prepareResults(...ids(req),a));}));
 router.post('/businesses/:businessId/orders/:orderId/results/decision',route(async(req,res,r,a)=>{res.json(await store(r).resultDecision(...ids(req),req.body,a));}));
 router.get('/businesses/:businessId/orders/:orderId/documents/:documentId/results/:resultId/security',route(async(req,res,r,a)=>{res.json(await store(r).resultSecurity(...doc(req),a));}));
 router.get('/businesses/:businessId/orders/:orderId/documents/:documentId/results/:resultId/preview/:page',route(async(req,res,r,a)=>{const result=await store(r).resultPreview(r.storage,...doc(req),Number(req.params.page),a);if(result.receipt)res.setHeader('X-GO-Preview-Receipt',Buffer.from(JSON.stringify(result.receipt)).toString('base64url'));res.type('image/png').send(result.bytes);result.bytes.fill(0);}));
}
