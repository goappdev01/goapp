import React,{useState} from 'react';
import {Text,View,useWindowDimensions,type TextStyle} from 'react-native';
/** Measure the real native font (including system text scaling); one size for the entire label group. */
export function useSpaceSingleLineText(texts:readonly string[],size:number,width:number,weight:TextStyle['fontWeight']='700'){
 const [measurements,setMeasurements]=useState<Record<string,number>>({});
 const widest=Math.max(0,...texts.map(text=>measurements[text]??0));
 const fontSize=widest>0?Math.min(size,size*Math.max(1,width)/widest*.98):size;
 const probes=<View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:'absolute',width:0,height:0,opacity:0}}>
 {texts.map(text=><Text key={text} onTextLayout={event=>{const measured=event.nativeEvent.lines[0]?.width??0;if(measured>0)setMeasurements(current=>current[text]===measured?current:{...current,[text]:measured});}}
  style={{position:'absolute',width:1000,height:100,fontSize:size,fontWeight:weight}}>{text}</Text>)}</View>;
 return {fontSize,probes};
}
const heading='Incidencias / Soluciones';
export function SpaceSolutionsHeading({gearClearance=true,compact=false}:{gearClearance?:boolean;compact?:boolean}){
 const viewport=useWindowDimensions(),[measured,setMeasured]=useState(0),clearance=gearClearance?56:0;
 const fit=useSpaceSingleLineText([heading],compact?17:20,measured||Math.max(1,viewport.width-32-clearance),'800');
 return <View style={{width:'100%',flexShrink:1,minHeight:gearClearance?48:24,paddingLeft:clearance,justifyContent:'center'}}>
  <View onLayout={event=>setMeasured(event.nativeEvent.layout.width)} style={{width:'100%'}}>{fit.probes}
   <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5}
    style={{width:'100%',color:'#17365f',fontSize:fit.fontSize,fontWeight:'800'}}>{heading}</Text>
  </View>
 </View>;
}
