import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { GoPressable } from '@/components/ui/GoPressable';

/** In-app playback of the already authorized local copy; sharing is a separate action. */
export function SpaceVideoPlayer({ uri, name }: { uri: string; name: string }) {
  const [status, setStatus] = useState('loading');
  const player = useVideoPlayer(uri, instance => { instance.loop = false; });
  useEffect(() => {
    setStatus(player.status);
    const subscription = player.addListener('statusChange', event => setStatus(event.status));
    return () => subscription.remove();
  }, [player]);
  return <View style={{ flex: 1, gap: 12 }} testID="space-video-player">
    <Text style={{ color: '#17365f', fontSize: 17, fontWeight: '700' }}>{name}</Text>
    <VideoView player={player} nativeControls contentFit="contain" style={{ flex: 1, minHeight: 220, backgroundColor: '#0d1522' }} />
    {(status === 'loading' || status === 'idle') && <ActivityIndicator accessibilityLabel="Abriendo vídeo" color="#087deb" />}
    {status === 'error' && <View accessibilityRole="alert"><Text style={{ color: '#a32932' }}>
      No se pudo reproducir el vídeo. El archivo se conserva.</Text>
      <GoPressable onPress={async () => { setStatus('loading'); try { await player.replaceAsync(uri); }
        catch { setStatus('error'); } }} style={{ padding: 14 }}><Text>Reintentar</Text></GoPressable></View>}
  </View>;
}
