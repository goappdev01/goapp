import React from 'react';
import {View,Text} from 'react-native';
import {GoPressable} from '../ui/GoPressable';
import {incidentPresentation} from './incidentPresentation';
export type IncidentStage='pending'|'active'|'solved';
export const incidentStage=(status:string):IncidentStage=>status==='resuelta'?'solved':['asignada','en_proceso'].includes(status)?'active':'pending';
export function SpaceIncidentStages({statuses,value,onChange}:{statuses:readonly string[];value:IncidentStage|null;onChange:(value:IncidentStage|null)=>void}){
 return <View style={{flexDirection:'row',gap:6}}>{([{id:'pending',label:'Pendientes',status:'pendiente'},{id:'active',label:'En gestión',status:'en_proceso'},{id:'solved',label:'Solucionadas',status:'resuelta'}] as const).map(item=>{
 const count=statuses.filter(s=>incidentStage(s)===item.id).length,color=incidentPresentation(item.status).color;
 return <GoPressable key={item.id} testID={'space-stage-'+item.id} accessibilityRole="button" accessibilityState={{selected:value===item.id}}
 onPress={()=>onChange(value===item.id?null:item.id)} style={{flex:1,minHeight:52,justifyContent:'center',alignItems:'center',paddingHorizontal:4,borderRadius:12,borderWidth:value===item.id?2:1,borderColor:color,backgroundColor:'#fff'}}>
 <Text style={{color,fontSize:18,fontWeight:'800'}}>{count}</Text><Text style={{color:'#17365f',fontSize:12,fontWeight:'700',textAlign:'center'}}>{item.label}</Text></GoPressable>;})}</View>;
}
