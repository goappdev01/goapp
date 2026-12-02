import React,{useEffect,useRef,useState} from "react";
import {AppState,Image,Linking,StyleSheet,Text,View} from "react-native";
import {CameraView,useCameraPermissions} from "expo-camera";
import {GoPressable} from "@/components/ui/GoPressable";
import {useLanguage} from "@/contexts/LanguageContext";
import type {CatalogPhotoAsset} from "@/hooks/useCatalogSources";

let captureOwner:object|undefined;
/** Reuses Expo's installed CameraView inside the existing import modal, without a second UIKit presentation. */
export function CatalogCameraCapture({onClose,onCaptured,confirmPhoto=false}:{onClose:()=>void;onCaptured:(asset:CatalogPhotoAsset)=>Promise<void>;confirmPhoto?:boolean}){
  const {lang}=useLanguage(),[permission,requestPermission]=useCameraPermissions();
  const camera=useRef<CameraView>(null),token=useRef({}),alive=useRef(true),pending=useRef(false),callbacks=useRef({onClose,onCaptured});callbacks.current={onClose,onCaptured};
  const [owned,setOwned]=useState(false),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[photo,setPhoto]=useState<CatalogPhotoAsset>();
  const closed=useRef(false),permissionRequested=useRef(false),permissionPending=useRef(false);
  const close=()=>{if(closed.current)return;closed.current=true;setOwned(false);callbacks.current.onClose();};
  useEffect(()=>{
    alive.current=true;closed.current=false;
    if(captureOwner){setError(lang==="en"?"Another camera is open. Close it first.":"Hay otra cámara abierta. Ciérrala primero.");}
    else {captureOwner=token.current;setOwned(true);}
    // The native permission sheet briefly makes iOS inactive; it must not cancel its own request.
    const subscription=AppState.addEventListener("change",state=>{if(state==="background" || state==="inactive"&&!permissionPending.current)close();});
    return()=>{alive.current=false;closed.current=true;subscription.remove();if(captureOwner===token.current)captureOwner=undefined;};
  },[]);
  useEffect(()=>{if(!owned||!permission||permission.granted||permissionRequested.current)return;
    permissionRequested.current=true;
    if(permission.canAskAgain){permissionPending.current=true;void requestPermission()
      .catch(()=>{if(alive.current&&!closed.current){setError("No se pudo autorizar la cámara.");setOwned(false);}})
      .finally(()=>{permissionPending.current=false;});}
  },[owned,permission,requestPermission]);
  useEffect(()=>{if(!owned||ready||!permission?.granted)return;const timeout=setTimeout(()=>{if(alive.current){setError("La cámara no está lista. Cierra y vuelve a intentarlo.");setOwned(false);}},15000);return()=>clearTimeout(timeout);},[owned,ready,permission?.granted]);
  // CameraView has been unmounted by this render BEFORE image processing or any OCR request starts.
  useEffect(()=>{if(photo&&!confirmPhoto&&!closed.current)void callbacks.current.onCaptured(photo).catch(()=>{if(alive.current&&!closed.current)setError("No se pudo preparar la fotografía. Cierra y reintenta.");});},[photo,confirmPhoto]);
  const capture=async()=>{
    if(!ready||pending.current||!camera.current||closed.current)return;
    pending.current=true;setBusy(true);
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const image=await Promise.race([camera.current.takePictureAsync({quality:0.95,skipProcessing:false}),
        new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("La captura tardó demasiado. Cierra la cámara y reintenta.")),20000);})]);
      if(!alive.current||closed.current)return;
      if(!image?.uri)throw Error("No se pudo capturar la fotografía.");
      setOwned(false);setPhoto(image);
    }catch(e){if(alive.current&&!closed.current){setOwned(false);setError(e instanceof Error?e.message:"No se pudo capturar.");}}
    finally{if(timer)clearTimeout(timer);pending.current=false;if(alive.current)setBusy(false);}
  };
  return <View style={styles.root} testID="catalog-camera-screen">
    {photo&&confirmPhoto&&<Image testID="catalog-camera-photo" source={{uri:photo.uri}} resizeMode="contain" style={StyleSheet.absoluteFill} accessibilityLabel={lang==="en"?"Captured menu":"Carta fotografiada"}/>}
    {owned&&permission?.granted&&!photo&&!error&&<CameraView ref={camera} testID="catalog-camera-preview" style={StyleSheet.absoluteFill} facing="back" mode="picture" mute autofocus="on"
      onCameraReady={()=>{if(alive.current&&!closed.current)setReady(true);}}
      onMountError={()=>{if(alive.current){setOwned(false);setError("No se pudo iniciar la cámara. Puedes utilizar Galería.");}}}/>}
    <View style={styles.top}><Text style={styles.title}>{lang==="en"?"Photograph catalogue":"Fotografiar catálogo"}</Text>
      <GoPressable testID="catalog-camera-close" accessibilityRole="button" onPress={close} accessibilityLabel={lang==="en"?"Close camera":"Cerrar cámara"} style={styles.button}><Text style={styles.white}>×</Text></GoPressable></View>
    <View style={styles.bottom}>
      {!!error&&<Text accessibilityRole="alert" style={styles.message}>{error}</Text>}
      {permission&&!permission.granted&&<><Text style={styles.message}>{lang==="en"?"Allow camera access, or cancel and use Gallery.":"Permite la cámara o cancela y utiliza Galería."}</Text>
        {!permission.canAskAgain&&<GoPressable onPress={()=>Linking.openSettings()} style={styles.button}><Text style={styles.white}>{lang==="en"?"Device settings":"Ajustes del dispositivo"}</Text></GoPressable>}</>}
      <View style={styles.actions}>
        <GoPressable testID="catalog-camera-cancel" accessibilityRole="button" onPress={close} style={styles.button}><Text style={styles.white}>{lang==="en"?"Cancel":"Cancelar"}</Text></GoPressable>
        {photo&&confirmPhoto ? <>
          <GoPressable testID="catalog-camera-retake" accessibilityRole="button" onPress={()=>{setPhoto(undefined);setReady(false);setError("");setOwned(true);}} style={styles.button}><Text style={styles.white}>{lang==="en"?"Retake":"Repetir"}</Text></GoPressable>
          <GoPressable testID="catalog-camera-use" accessibilityRole="button" onPress={()=>callbacks.current.onCaptured(photo)} style={styles.button}><Text style={styles.white}>{lang==="en"?"Use photo":"Usar foto"}</Text></GoPressable>
        </> : <GoPressable testID="catalog-camera-shutter" accessibilityRole="button" onPress={capture} busy={busy} disabled={!ready||!!error||!!photo} style={styles.button}><Text style={styles.white}>{lang==="en"?"Take photo":"Fotografiar"}</Text></GoPressable>}
      </View>
    </View>
  </View>;
}
const styles=StyleSheet.create({root:{flex:1,backgroundColor:"#111827"},top:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",backgroundColor:"#111827",padding:12},
  title:{fontSize:18,fontWeight:"700",color:"#fff",flex:1},bottom:{marginTop:"auto",padding:16,backgroundColor:"#111827",gap:10},actions:{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",gap:8},
  button:{minHeight:48,minWidth:48,paddingHorizontal:16,justifyContent:"center",alignItems:"center",borderRadius:24,borderWidth:1,borderColor:"#fff"},white:{color:"#fff",fontSize:16,fontWeight:"700"},message:{fontSize:15,color:"#fff"}});
