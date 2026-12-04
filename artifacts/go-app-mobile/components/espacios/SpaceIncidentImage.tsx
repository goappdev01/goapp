import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { GoPressable } from '@/components/ui/GoPressable';
import { containedImageRect, imageIncidentPoints, INCIDENT_IMAGE_DIAMETER, type ImageIncident } from './incidentImageProjection';
export function SpaceImageIncidentOverlay({ width, height, imageWidth, imageHeight, incidents, spaceId, assetId, mode = 'photograph', timeSeconds, onIncident }: {
  width:number;height:number;imageWidth:number;imageHeight:number;incidents:readonly ImageIncident[];spaceId:string;assetId:string;
  mode?:'photograph'|'plan2d'|'video';timeSeconds?:number;onIncident:(id:string)=>void;
}) {
  const rect=containedImageRect(width,height,imageWidth,imageHeight);
  if(!rect)return null;
  return <View pointerEvents="box-none" style={{position:'absolute',left:0,top:0,width,height}}>
    {imageIncidentPoints(incidents,spaceId,assetId,mode,timeSeconds).map(point=><GoPressable key={point.id}
      testID={'space-media-incident-'+point.id} accessibilityRole="button" accessibilityLabel={'Abrir incidencia · '+point.label}
      onPress={()=>onIncident(point.id)} hitSlop={12} style={{position:'absolute',left:rect.x+point.u*rect.width-INCIDENT_IMAGE_DIAMETER/2,
        top:rect.y+point.v*rect.height-INCIDENT_IMAGE_DIAMETER/2,width:INCIDENT_IMAGE_DIAMETER,height:INCIDENT_IMAGE_DIAMETER,
        borderRadius:INCIDENT_IMAGE_DIAMETER/2,borderWidth:2,borderColor:'#fff',backgroundColor:point.color}}/>)}
  </View>;
}
export function SpaceIncidentImage({uri,...props}:{uri:string;incidents:readonly ImageIncident[];spaceId:string;assetId:string;mode?:'photograph'|'plan2d';onIncident:(id:string)=>void}) {
  const [size,setSize]=useState({width:0,height:0}),[image,setImage]=useState({width:0,height:0});
  return <View style={{width:'100%',height:420}} onLayout={e=>setSize(e.nativeEvent.layout)}>
    <Image source={{uri}} resizeMode="contain" style={{width:'100%',height:'100%'}} onLoad={e=>setImage(e.nativeEvent.source)}/>
    <SpaceImageIncidentOverlay {...props} {...size} imageWidth={image.width} imageHeight={image.height}/>
  </View>;
}
