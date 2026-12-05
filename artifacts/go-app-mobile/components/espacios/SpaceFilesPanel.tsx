import { SpaceIncidentImage } from './SpaceIncidentImage';
import type { ImageIncident } from './incidentImageProjection';
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, Image, ScrollView, Text, View } from 'react-native';
import { GoPressable } from '@/components/ui/GoPressable';
import { GoNavigationHand } from '@/components/ui/GoNavigationHand';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { cacheHostedMedia, loadHostedReferences, uploadHostedMedia } from './goSpaceGateway';
import { copySpaceMedia } from './localMediaStore';
import type { SpaceReference } from './spaceReferenceStoreCore';
import { createSpaceReferenceStore } from './spaceReferenceStoreCore';

/** Existing private reference API, scoped to the real selected space, never to the sample house. */
export function SpaceFilesPanel({ userId, spaceId, usage, onOpen, onLayer, onDemo, incidents = [], onIncident = () => {} }: {
  incidents?: readonly ImageIncident[]; onIncident?: (id: string) => void;
  userId: string; spaceId: string; usage: SpaceReference['usage'];
  onOpen: (item: SpaceReference) => Promise<void>;
  onLayer: (back: (() => void) | null) => void;
  onDemo?: (mode: '2d' | '3d') => void;
}) {
  const hand = useContext(GoNavigationHand);
  const [rows, setRows] = useState<SpaceReference[]>([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [preview, setPreview] = useState<{uri:string;assetId:string} | null>(null);
  const pending = useRef<SpaceReference | null>(null);
  const drafts = useRef<SpaceReference[]>([]);
  const draftStore = useMemo(() => createSpaceReferenceStore({
    getItem: key => AsyncStorage.getItem(`go_spaces_reference_pending:${spaceId}:${key}`),
    setItem: (key, value) => AsyncStorage.setItem(`go_spaces_reference_pending:${spaceId}:${key}`, value),
  }), [spaceId]);
  const generation = useRef(0);
  useEffect(() => {
    const token = ++generation.current; setRows([]); setPreview(null); setLoading(true); setError(''); pending.current = null;
    Promise.all([loadHostedReferences(userId, spaceId), draftStore.load(userId)]).then(([value, saved]) => {
      if (token !== generation.current) return;
      drafts.current = saved.filter(item => !value.some(row => row.attachment.id === item.attachment.id));
      pending.current = drafts.current.find(item => item.usage === usage) ?? null;
      setRows(value);
    })
      .catch(() => { if (token === generation.current) setError('No se pudieron abrir los archivos. Vuelve a entrar para reintentar.'); })
      .finally(() => { if (token === generation.current) setLoading(false); });
    return () => { generation.current++; };
  }, [userId, spaceId, usage, draftStore]);
  useEffect(() => { onLayer(preview ? () => setPreview(null) : null); return () => onLayer(null); }, [preview, onLayer]);
  const importFile = async () => {
    const token = generation.current; setError('');
    try {
      if (!pending.current) {
        if (usage === 'photo') {
          const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!permission.granted) throw Error('Permite el acceso a Fotos para elegir una imagen.');
          const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
          if (result.canceled || token !== generation.current) return;
          const asset = result.assets[0];
          pending.current = { usage, attachment: await copySpaceMedia(userId, asset.uri,
            asset.fileName ?? 'foto.jpg', asset.mimeType ?? 'image/jpeg', null) };
        } else {
          const result = await DocumentPicker.getDocumentAsync({ type: usage === 'plan' ? ['application/pdf', 'image/*'] : 'application/pdf', copyToCacheDirectory: true });
          if (result.canceled || token !== generation.current) return;
          const asset = result.assets[0], mime = asset.mimeType ?? 'application/pdf';
          pending.current = { usage, ...(usage === 'document' ? { documentType: 'other' as const } : {}),
            attachment: await copySpaceMedia(userId, asset.uri, asset.name, mime, null) };
        }
      }
      const item = pending.current;
      if (!item || token !== generation.current) return;
      drafts.current = [...drafts.current.filter(row => row.attachment.id !== item.attachment.id), item];
      await draftStore.save(userId, drafts.current);
      const confirmed = await uploadHostedMedia(userId, spaceId, item.attachment, usage, item.documentType);
      if (token !== generation.current) return;
      drafts.current = drafts.current.filter(row => row.attachment.id !== item.attachment.id);
      await draftStore.save(userId, drafts.current);
      pending.current = null;
      setRows(current => [...current.filter(row => row.attachment.id !== item.attachment.id), { ...item, attachment: confirmed }]);
    } catch (failure) { if (token === generation.current) setError(failure instanceof Error ? failure.message : 'No se pudo guardar. La copia local se conserva.'); }
  };
  const open = async (item: SpaceReference) => {
    setError(''); const token = generation.current;
    try {
      if (item.attachment.kind === 'photo') {
        const uri = await cacheHostedMedia(userId, spaceId, item.attachment);
        if (token === generation.current) setPreview({uri,assetId:item.attachment.id});
      } else await onOpen(item);
    } catch { if (token === generation.current) setError('No se pudo abrir el archivo. Se conserva en tu espacio.'); }
  };
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, gap: 12, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
    <Text style={{ color: '#17365f', fontSize: 22, fontWeight: '800' }}>
      {usage === 'plan' ? 'Planos' : usage === 'photo' ? 'Fotografías' : 'Documentos'}</Text>
    {loading && <ActivityIndicator color="#087deb" />}
    {!!error && <Text accessibilityRole="alert" style={{ color: '#a32932' }}>{error}</Text>}
    {preview && <SpaceIncidentImage uri={preview.uri} assetId={preview.assetId} spaceId={spaceId} mode={usage === 'plan' ? 'plan2d' : 'photograph'} incidents={incidents} onIncident={onIncident}/>}
    <View style={{ marginTop: 'auto', gap: 12, paddingBottom: 8 }}>
    {!preview && rows.filter(row => row.usage === usage).map(row => <GoPressable key={row.attachment.id} onPress={() => open(row)}
        style={{ minHeight: 58, borderRadius: 16, borderWidth: 1, borderColor: '#dce7f2', padding: 14, backgroundColor: '#fff' }}>
        <Text style={{ color: '#17365f', fontWeight: '700' }}>{row.attachment.name}</Text>
        {row.documentType && <Text style={{ color: '#416b8d' }}>{{ manual: 'Manual', certificate: 'Certificado', warranty: 'Garantía', other: 'Documento' }[row.documentType]}</Text>}
      </GoPressable>)}
    <View style={{ gap: 10, ...(hand === 'left' ? { paddingLeft: 80 } : { paddingRight: 80 }) }}>
    {usage === 'plan' && onDemo && <View style={{ flexDirection: 'row', gap: 10 }}>
      {(['2d','3d'] as const).map(mode => <GoPressable key={mode} testID={`space-demo-plan-${mode}`} onPress={() => onDemo(mode)}
        style={{ flex: 1, minHeight: 56, borderRadius: 14, padding: 12, backgroundColor: '#eaf4fd' }}>
        <Text style={{ color: '#17365f', fontWeight: '800', textAlign: 'center' }}>{mode === '2d' ? 'Plano DEMO 2D' : 'DEMO 3D'}</Text>
        <Text style={{ color: '#416b8d', textAlign: 'center' }}>Casa · 88 m²</Text>
      </GoPressable>)}
    </View>}
    <GoPressable onPress={importFile} style={{ minHeight: 48, padding: 14, borderRadius: 14, backgroundColor: '#087deb' }}>
      <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '800' }}>{pending.current ? 'Reintentar guardado' : usage === 'plan' ? 'Importar plano' : usage === 'photo' ? 'Añadir fotografía' : 'Añadir documento'}</Text>
    </GoPressable>
    </View>
    </View>
  </ScrollView>;
}
