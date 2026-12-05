import { SpaceImageIncidentOverlay } from './SpaceIncidentImage';
import type { ImageIncident } from './incidentImageProjection';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { GoPressable } from '@/components/ui/GoPressable';

/** In-app playback of the already authorized local copy; sharing is a separate action. */
export function SpaceVideoPlayer({ uri, name, assetId = '', spaceId = '', incidents = [], onIncident = () => {} }: { uri: string; name: string; assetId?:string;spaceId?:string;incidents?:readonly ImageIncident[];onIncident?:(id:string)=>void }) {
  const [size,setSize]=useState({width:0,height:0}),[time,setTime]=useState(0);
  const [status, setStatus] = useState('loading');
  const player = useVideoPlayer(uri, instance => { instance.loop = false; instance.timeUpdateEventInterval = .1; });
  useEffect(() => {
    setStatus(player.status);
    const subscription = player.addListener('statusChange', event => setStatus(event.status));
    const clock = player.addListener('timeUpdate', event => setTime(event.currentTime));
    return () => { subscription.remove(); clock.remove(); };
  }, [player]);
  return <View style={{ flex: 1, gap: 12 }} testID="space-video-player">
    <Text style={{ color: '#17365f', fontSize: 17, fontWeight: '700' }}>{name}</Text>
    <View style={{flex:1,minHeight:220}} onLayout={e=>setSize(e.nativeEvent.layout)}>
      <VideoView player={player} nativeControls contentFit="contain" style={{width:'100%',height:'100%',backgroundColor:'#0d1522'}} />
      <SpaceImageIncidentOverlay {...size} imageWidth={player.videoTrack?.size.width ?? 0} imageHeight={player.videoTrack?.size.height ?? 0}
        mode="video" timeSeconds={time} spaceId={spaceId} assetId={assetId} incidents={incidents} onIncident={onIncident}/>
    </View>
    {(status === 'loading' || status === 'idle') && <ActivityIndicator accessibilityLabel="Abriendo vídeo" color="#087deb" />}
    {status === 'error' && <View accessibilityRole="alert"><Text style={{ color: '#a32932' }}>
      No se pudo reproducir el vídeo. El archivo se conserva.</Text>
      <GoPressable onPress={async () => { setStatus('loading'); try { await player.replaceAsync(uri); }
        catch { setStatus('error'); } }} style={{ padding: 14 }}><Text>Reintentar</Text></GoPressable></View>}
  </View>;
}
