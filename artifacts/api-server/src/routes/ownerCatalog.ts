import type { IRouter, RequestHandler, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { bearerHeader, supabaseRequest, supabaseStorageRequest } from "../lib/supabase";
import { catalogCapabilities, catalogExtraction } from "../lib/catalogPipeline";
import { organizeCatalogCategories } from "../lib/catalogAi";
import { catalogKindForActivity } from "@workspace/api-zod";
import { catalogEditorAction } from "../lib/catalogEditor";

const documentKey=/^(legacy|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** Same private, versioned business document. No catalogue copy, public business, enrollment or role is created. */
export function registerOwnerCatalog(router: IRouter, owner: RequestHandler) {
  const document: RequestHandler=async(req,res,next)=>{
    const key=String(req.params.document).toLowerCase();
    if(!documentKey.test(key)){res.status(400).json({error:"Empresa no válida."});return;}
    try{
      const query=new URLSearchParams({owner_id:`eq.${res.locals.adminUserId}`,document_key:`eq.${key}`,select:"payload",limit:"1"});
      const response=await supabaseRequest(`/rest/v1/go_owner_business_documents?${query}`,{headers:bearerHeader(req.header("authorization"))});
      const rows=await response.json();
      if(!response.ok||!Array.isArray(rows))throw Error("Unavailable");
      if(!rows[0]?.payload?.config){res.status(404).json({error:"Guarda primero la empresa seleccionada."});return;}
      res.locals.catalogDocument=rows[0].payload;
      res.locals.catalogKind=catalogKindForActivity(rows[0].payload.config.sectorId, rows[0].payload.config.subId);next();
    }catch{res.status(503).json({error:"No se pudo comprobar la empresa central."});}
  };
  const path="/business-documents/:document/catalog-import";
  for(const action of ["read","save","organize"] as const) {
    const handler:RequestHandler=async(req,res)=>{await catalogEditorAction(req,res,{kind:"owner-document",ownerUserId:String(res.locals.adminUserId),
      documentKey:String(req.params.document).toLowerCase(),businessId:String(res.locals.catalogDocument.config.businessId)},action);};
    const route="/business-documents/:document/catalog-editor"+(action==="read"?"":"/"+action);
    if(action==="read")router.get(route,owner,document,handler);else router.post(route,owner,document,handler);
  }
  router.get(path+"/capabilities",owner,document,async(req,res)=>{res.json(await catalogCapabilities(req.header("authorization"),req.query.aiOnly==="true"));});
  router.post(path+"/extract",owner,document,async(req,res)=>{await catalogExtraction(req,res,String(res.locals.adminUserId));});
  router.post(path+"/ai/interpret",owner,document,async(req,res)=>{await catalogExtraction(req,res,String(res.locals.adminUserId),true);});
  router.post(path+"/ai/organize",owner,document,async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    try { res.json({ok:true,items:await organizeCatalogCategories(req.header("authorization"),req.body??{})}); }
    catch(error) {
      const known=error instanceof Error&&"status" in error?error as Error&{code?:unknown;status?:unknown}:null;
      const status=Number.isInteger(known?.status)?Number(known!.status):503;
      res.status(status).json({code:typeof known?.code==="string"?known.code:"CATALOG_AI_UNAVAILABLE",error:known?.message??"GO IA no pudo proponer categorías. No se guardó nada."});
    }
  });
  const photos="/business-documents/:document/catalog-photos";
  router.post(photos,owner,document,async(req,res)=>{
    const {mime_type,content_base64}=req.body??{};
    if(!["image/jpeg","image/png"].includes(mime_type)||typeof content_base64!=="string"||content_base64.length>1398104
      ||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content_base64)){
      res.status(400).json({error:"Selecciona una fotografía JPEG o PNG de hasta 1 MB."});return;
    }
    const content=Buffer.from(content_base64,"base64"),png=content.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    if(content.length<100||content.length>1048576||!(mime_type==="image/png"?png:content[0]===255&&content[1]===216&&content.at(-2)===255&&content.at(-1)===217)){
      res.status(400).json({error:"La fotografía no es válida."});return;
    }
    const path=`owner/${res.locals.adminUserId}/${String(req.params.document).toLowerCase()}/${randomUUID()}.${mime_type==="image/png"?"png":"jpg"}`;
    try{
      const result=await supabaseStorageRequest(`/storage/v1/object/go-catalog-photos/${path}`,req.header("authorization"),{method:"POST",contentType:mime_type,body:new Uint8Array(content)});
      if(!result.ok)throw Error("Upload unavailable");
      res.status(201).json({photoUri:`go-storage:${path}`});
    }catch{res.status(503).json({error:"No se pudo guardar la fotografía privada. Puedes reintentarlo."});}
  });
  router.get(photos+"/url",owner,document,async(req,res)=>{
    const reference=req.query.ref,prefix=`go-storage:owner/${res.locals.adminUserId}/${String(req.params.document).toLowerCase()}/`;
    if(typeof reference!=="string"||!reference.startsWith(prefix)||!/^[0-9a-f-]{36}\.(jpg|png)$/i.test(reference.slice(prefix.length))){res.status(400).json({error:"Fotografía de otra empresa o no válida."});return;}
    const path=reference.slice("go-storage:".length);
    try{
      const signed=await supabaseRequest(`/storage/v1/object/sign/go-catalog-photos/${path}`,{method:"POST",headers:{...bearerHeader(req.header("authorization")),"Content-Type":"application/json"},body:JSON.stringify({expiresIn:120})});
      const value=await signed.json() as {signedURL?:unknown};if(!signed.ok||typeof value.signedURL!=="string"||!value.signedURL.startsWith("/object/sign/go-catalog-photos/"))throw Error("Signing unavailable");
      res.setHeader("Cache-Control","no-store");res.json({url:`${process.env.SUPABASE_URL?.replace(/\/$/,"")}/storage/v1${value.signedURL}`});
    }catch{res.status(503).json({error:"No se pudo recuperar la fotografía privada."});}
  });
}
