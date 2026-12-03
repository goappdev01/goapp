import React,{useContext,useMemo,useState} from "react";
import {Text,View} from "react-native";
import {Feather} from "@expo/vector-icons";
import {BookingAssistantScreen} from "@/components/booking-assistant/BookingAssistantScreen";
import {GoNavigationHand} from "@/components/ui/GoNavigationHand";
import {GoPressable} from "@/components/ui/GoPressable";
import {getDeviceSpeechRecognitionSupport} from "@/lib/deviceSpeechRecognition";
import {useLanguage} from "@/contexts/LanguageContext";

/** Context adapter only: the existing GO chat, identity, composer, voice and navigation own the interaction. */
export function GoCatalogAiConversation({scope,visible,context,available,checking=false,reason,pending,error,documentSelected,
  privacyOpen,privacyContent,onPrivacy,onClose,onCamera,onGallery,onPdf,onRemove,onRefresh,onRetry,onInterpret}:{
  scope:string;visible:boolean;context?:string;available:boolean;checking?:boolean;reason?:string;pending:boolean;error?:string;documentSelected:boolean;
  privacyOpen:boolean;privacyContent:React.ReactNode;onPrivacy:()=>void;onClose:()=>void;
  onCamera?:()=>Promise<void>;onGallery?:()=>Promise<void>;onPdf?:()=>Promise<void>;onRemove?:()=>void;
  onRefresh?:()=>Promise<void>;onRetry:()=>Promise<unknown>;onInterpret:(text:string)=>Promise<boolean|undefined>;
}){
  const {lang,locale}=useLanguage(),hand=useContext(GoNavigationHand),support=useMemo(()=>getDeviceSpeechRecognitionSupport(),[]);
  const [composerPrefill,setComposerPrefill]=useState<{key:number;text:string}>();
  const label=(es:string,en:string)=>lang==="en"?en:es,locked=pending||checking||!available;
  const choice=(id:string,icon:React.ComponentProps<typeof Feather>["name"],title:string,work:()=>void|Promise<void>)=><GoPressable key={id}
    testID={id} accessibilityRole="button" accessibilityLabel={title} disabled={locked} onPress={work}
    style={{flex:1,minWidth:48,minHeight:52,alignItems:"center",justifyContent:"center",gap:4}}>
    <Feather name={icon} size={22} color="#183955"/><Text style={{fontSize:11,color:"#172B4D"}}>{title}</Text>
  </GoPressable>;
  const prefill=(text:string)=>{onRemove?.();setComposerPrefill(v=>({key:(v?.key??0)+1,text}));};
  const unavailable=reason==="account"?label("Esta cuenta necesita autorización para GO IA.","This account needs GO IA authorisation.")
    :reason==="budget"?label("GO IA no está disponible en este momento.","GO IA is unavailable at the moment.")
    :label("GO IA no está disponible. Inténtalo más tarde.","GO IA is unavailable. Try again later.");
  return <BookingAssistantScreen key={scope} embedded visible={visible} handedness={hand==="left"?"left":"right"} onClose={onClose} onBack={onClose}
    consultation={{scopeKey:scope,title:"GO IA",sourceText:"",navigationKey:"catalog-ai",compactConversation:true,noticeVisible:false,
      pending,inputMaxLength:4000,composerPrefill,introduction:context??label("Tu catálogo","Your catalogue"),
      voiceEnabled:support.available&&!locked,voiceOptions:{directRecognition:{locale:locale??(lang==="en"?"en-GB":"es-ES")}},reviewVoiceText:true,
      respond:available&&!pending?async text=>{
        if(!await onInterpret(text))throw Error(label("No se pudo interpretar. No se guardó nada.","Could not interpret. Nothing was saved."));
        return {answer:label("Revisa las entradas detectadas antes de guardar.","Review the detected entries before saving.")};
      }:undefined,
      controls:<View style={{gap:6}}>
        {(checking||pending)&&<Text testID="catalog-menu-processing" accessibilityLiveRegion="polite" style={{color:"#172B4D"}}>
          {checking?label("Conectando…","Connecting…"):label("GO IA está interpretando tu catálogo…","GO IA is interpreting your catalogue…")}</Text>}
        {!!error&&<Text accessibilityRole="alert" style={{color:"#B91C1C"}}>{error}</Text>}
        {!available&&!checking&&<View><Text accessibilityRole="alert" style={{color:"#172B4D"}}>{unavailable}</Text>
          {onRefresh&&<GoPressable testID="catalog-ai-check-retry" onPress={onRefresh} style={{minHeight:44,justifyContent:"center"}}><Text>{label("Reintentar","Retry")}</Text></GoPressable>}</View>}
        {!!error&&documentSelected&&<GoPressable testID="catalog-menu-retry" disabled={pending} onPress={onRetry} style={{minHeight:44,justifyContent:"center"}}>
          <Text>{label("Reintentar con el documento seleccionado","Retry selected document")}</Text></GoPressable>}
        {privacyOpen&&privacyContent}
      </View>,
      conversationActions:<View style={{paddingHorizontal:12,gap:2}}>
        <View style={{flexDirection:hand==="left"?"row-reverse":"row",gap:4}}>
          {choice("catalog-ai-camera","camera",label("Cámara","Camera"),()=>onCamera?.())}
          {choice("catalog-ai-photo","image",label("Galería","Gallery"),()=>onGallery?.())}
          {choice("catalog-ai-pdf","file-text","PDF",()=>onPdf?.())}
          {choice("catalog-ai-web","globe",label("Enlace","Link"),()=>prefill("https://"))}
          {choice("catalog-ai-instructions","edit-3",label("Escribir","Write"),()=>prefill(""))}
        </View>
        <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
          <Text testID="catalog-menu-consent" style={{flex:1,fontSize:12,lineHeight:16,color:"#172B4D"}}>
            {label("Los adjuntos aceptados se interpretan automáticamente. Al enviar, autorizas su procesamiento con GO IA.","Accepted attachments are processed automatically. Sending authorises GO IA processing.")}</Text>
          <GoPressable testID="catalog-ai-privacy" accessibilityLabel={label("Privacidad","Privacy")} onPress={onPrivacy}
            style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Feather name="shield" size={21} color="#183955"/></GoPressable>
        </View>
      </View>,
    }}/>;
}
