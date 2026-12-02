import {requireOptionalNativeModule,isRunningInExpoGo} from "expo";
import {Platform} from "react-native";
export type TorchPort={available:()=>Promise<boolean>;setEnabled:(enabled:boolean)=>Promise<boolean>};
/** Missing native capabilities never become a visual success or a screen-light substitute. */
export function createGoTorchController(port:TorchPort|null){
  let active=false,epoch=0,queue=Promise.resolve();
  return {get active(){return active;},async toggle(){
    const request=++epoch;let result=false;
    const task=queue.then(async()=>{
      if(request!==epoch)return;
      if(!port||!await port.available())throw Error(isRunningInExpoGo()?"La linterna directa no está disponible en Expo Go. Utiliza el Centro de control del dispositivo.":"Linterna no disponible en esta compilación o dispositivo.");
      const target=!active,confirmed=await port.setEnabled(target);
      if(request!==epoch){active=await port.setEnabled(false);if(active)throw Error("No se ha confirmado el apagado de la linterna.");return;}
      if(typeof confirmed!=="boolean")throw Error("No se pudo verificar el estado de la linterna.");
      if(confirmed!==target){active=confirmed;throw Error("El dispositivo no ha confirmado el cambio de la linterna.");}
      active=confirmed;result=active;
    });queue=task.catch(()=>{});await task;return result;
  },async stop(){++epoch;const task=queue.then(async()=>{if(port){active=await port.setEnabled(false);if(active)throw Error("No se ha confirmado el apagado de la linterna.");}else active=false;});queue=task.catch(()=>{});await task;}};
}
export function deviceTorchPort():TorchPort|null {return requireOptionalNativeModule<TorchPort>("GoDeviceTorch");}
/** Expo's already compiled Android launcher; no undocumented iOS URL schemes or fixed vendor packages. */
export async function openNativeGoCalculator():Promise<boolean>{
  if(Platform.OS!=="android")return false;
  const launcher=requireOptionalNativeModule<{startActivity:(action:string,params:{category:string})=>Promise<unknown>}>("ExpoIntentLauncher");
  if(!launcher)return false;
  try{await launcher.startActivity("android.intent.action.MAIN",{category:"android.intent.category.APP_CALCULATOR"});return true;}catch{return false;}
}

/** Same optional native Expo dispatcher used by Calculator; no package enumeration or permissions. */
export async function openNativeGoApplication(packageName:string):Promise<boolean>{
 if(Platform.OS!=="android"||!/^\w+(?:\.\w+)+$/.test(packageName))return false;
 const launcher=requireOptionalNativeModule<{openApplication?:(name:string)=>void|Promise<void>}>("ExpoIntentLauncher");
 if(!launcher?.openApplication)return false;
 try{await launcher.openApplication(packageName);return true;}catch{return false;}
}
