import React,{useState} from 'react';
import {View,Text,useWindowDimensions} from 'react-native';
import {useSpaceSingleLineText} from './SpaceSingleLineText';
import {GoPressable} from '../ui/GoPressable';
import {incidentPresentation} from './incidentPresentation';
export type IncidentStage='pending'|'active'|'solved';
export const incidentStage=(status:string):IncidentStage=>status==='resuelta'?'solved':['asignada','en_proceso'].includes(status)?'active':'pending';
export function SpaceIncidentStages({statuses,value,onChange}:{statuses:readonly string[];value:IncidentStage|null;onChange:(value:IncidentStage|null)=>void}){
 const viewport=useWindowDimensions(),[width,setWidth]=useState(0);
 const fit=useSpaceSingleLineText(['Pendientes','En gestión','Solucionadas'],11,Math.max(1,((width||viewport.width-32)-12)/3-12));
 return <View onLayout={event=>setWidth(event.nativeEvent.layout.width)} style={{flexDirection:'row',gap:6}}>{fit.probes}{([{id:'pending',label:'Pendientes',status:'pendiente'},{id:'active',label:'En gestión',status:'en_proceso'},{id:'solved',label:'Solucionadas',status:'resuelta'}] as const).map(item=>{
 const count=statuses.filter(s=>incidentStage(s)===item.id).length,color=incidentPresentation(item.status).color;
 return <GoPressable key={item.id} testID={'space-stage-'+item.id} accessibilityRole="button" accessibilityState={{selected:value===item.id}}
 onPress={()=>onChange(value===item.id?null:item.id)} style={{flex:1,minWidth:0,minHeight:52,justifyContent:'center',alignItems:'center',paddingHorizontal:4,borderRadius:12,borderWidth:value===item.id?2:1,borderColor:color,backgroundColor:value===item.id?color+'14':'#fff'}}>
 <Text style={{color,fontSize:18,fontWeight:'800'}}>{count}</Text><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5} style={{width:'100%',color:'#17365f',fontSize:fit.fontSize,fontWeight:'700',textAlign:'center'}}>{item.label}</Text></GoPressable>;})}</View>;
}
