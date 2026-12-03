import React, { useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { GoPressable } from '@/components/ui/GoPressable';

export function SpaceDocumentPreview({ uri, name, onShare }: { uri: string; name: string; onShare: () => Promise<void> }) {
  const [failed, setFailed] = useState(false);
  return <View style={{ flex: 1, gap: 10, paddingBottom: 150 }}>
    <Text style={{ color: '#17365f', fontSize: 17, fontWeight: '700' }}>{name}</Text>
    {Platform.OS === 'ios' && !failed ? <WebView source={{ uri }} originWhitelist={['file://*']}
      allowingReadAccessToURL={uri} style={{ flex: 1, minHeight: 240 }} javaScriptEnabled={false}
      startInLoadingState renderLoading={() => <ActivityIndicator color="#087deb" />}
      onShouldStartLoadWithRequest={request => request.url === uri || request.url === 'about:blank'}
      onError={() => setFailed(true)} /> : <Text style={{ color: '#416b8d' }}>
      Puedes abrir el PDF con una aplicación compatible de tu dispositivo.</Text>}
    <GoPressable onPress={onShare} style={{ minHeight: 48, padding: 14, borderRadius: 12, backgroundColor: '#eaf4fd' }}>
      <Text style={{ color: '#17365f', textAlign: 'center', fontWeight: '700' }}>Compartir o abrir PDF</Text></GoPressable>
  </View>;
}
