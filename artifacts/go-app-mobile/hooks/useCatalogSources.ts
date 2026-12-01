import { useEffect, useRef, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { prepareCatalogImage } from "@/data/catalogImage";
export type CatalogSourceFile = { source:"image"|"pdf"; mime:string; content_base64:string };
export type CatalogPhotoAsset = {uri:string;width:number;height:number};

/** One source operation per import session. Results from a closed screen or former company never reopen it. */
export function useCatalogSources(scope:string, options:{
  check:(source:"image"|"pdf",forAi:boolean)=>Promise<void>;
  onFile:(file:CatalogSourceFile,forAi:boolean)=>void;
  onCameraOpen:(forAi:boolean)=>void;
  onCameraCancel:(forAi:boolean)=>void;
}) {
  const [camera,setCamera]=useState<{forAi:boolean;ticket:number}>();
  const [preparing,setPreparing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const epoch=useRef(0),active=useRef<number|undefined>(undefined),mounted=useRef(true),callbacks=useRef(options);callbacks.current=options;
  const current=(ticket:number)=>mounted.current&&active.current===ticket&&epoch.current===ticket;
  const finish=(ticket:number)=>{if(current(ticket)){active.current=undefined;setBusy(false);setPreparing(false);}};
  const cancel=()=>{epoch.current++;active.current=undefined;if(mounted.current){setCamera(undefined);setPreparing(false);setBusy(false);}};
  useEffect(()=>{mounted.current=true;cancel();return()=>{mounted.current=false;epoch.current++;active.current=undefined;};},[scope]);
  const begin=()=>{if(active.current!==undefined)return;const ticket=++epoch.current;active.current=ticket;setBusy(true);setError("");return ticket;};
  const prepare=async(asset:CatalogPhotoAsset,forAi:boolean,ticket:number)=>{
    if(!current(ticket))return;setCamera(undefined);setPreparing(true);
    try {const file=await prepareCatalogImage(asset);if(current(ticket))callbacks.current.onFile(file,forAi);}
    catch(e){if(current(ticket))setError(e instanceof Error?e.message:"No se pudo preparar la fotografía.");}
    finally{finish(ticket);}
  };
  const image=async(useCamera:boolean,forAi=false)=>{
    const ticket=begin();if(ticket===undefined)return;
    try {
      await callbacks.current.check("image",forAi);if(!current(ticket))return;
      if(useCamera){setCamera({forAi,ticket});callbacks.current.onCameraOpen(forAi);return;}
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],quality:1});
      if(!current(ticket))return;
      if(!result.canceled&&result.assets?.[0])await prepare(result.assets[0],forAi,ticket);
      else finish(ticket);
    }catch(e){if(current(ticket)){setError(e instanceof Error?e.message:"No se pudo abrir la fotografía.");finish(ticket);}}
  };
  const pdf=async(forAi=false)=>{
    const ticket=begin();if(ticket===undefined)return;
    try{
      await callbacks.current.check("pdf",forAi);if(!current(ticket))return;
      const result=await DocumentPicker.getDocumentAsync({type:"application/pdf",copyToCacheDirectory:true,multiple:false});
      if(!current(ticket)||result.canceled||!result.assets?.[0])return;
      setPreparing(true);const asset=result.assets[0];
      if(asset.size&&asset.size>5*1024*1024)throw Error("El PDF supera 5 MB.");
      const content_base64=await FileSystem.readAsStringAsync(asset.uri,{encoding:FileSystem.EncodingType.Base64});
      if(content_base64.length>7_000_000)throw Error("El PDF supera 5 MB.");
      if(current(ticket))callbacks.current.onFile({source:"pdf",mime:"application/pdf",content_base64},forAi);
    }catch(e){if(current(ticket))setError(e instanceof Error?e.message:"No se pudo abrir el PDF.");}
    finally{finish(ticket);}
  };
  return {camera:!!camera,preparing,busy,error,cancel,image,pdf,
    capture:(asset:CatalogPhotoAsset)=>camera?prepare(asset,camera.forAi,camera.ticket):Promise.resolve(),
    closeCamera:()=>{const was=camera;cancel();if(was)callbacks.current.onCameraCancel(was.forAi);},
  };
}
