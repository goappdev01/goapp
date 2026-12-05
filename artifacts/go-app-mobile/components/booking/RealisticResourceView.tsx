import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { WebViewMessageEvent } from 'react-native-webview';
import type { FloorElement } from '../../data/floorPlan';
import type { RealisticBookingModel, RealisticResourceBinding } from '../../data/realisticBookingContract';
import SpaceModelReview from '../espacios/SpaceModelReview.dom';
import type { SpatialAnchorV2 } from '../espacios/spaceAssetContract';
import { GoPressable } from '../ui/GoPressable';
import { activeResourceBindings, readResourceViewerMessage, resourceAvailability,
  resourceModelCanOpen, RESOURCE_AVAILABILITY, type ResourceAvailability } from './realisticResourceViewModel';

export type RealisticResourceViewProps = {
  model: RealisticBookingModel | null;
  /** Ephemeral access from the authorized gateway; never persisted with configuration. */
  sourceUrl?: string | null;
  resources: FloorElement[];
  bindings: RealisticResourceBinding[];
  mode: 'owner' | 'customer';
  /** Only the existing booking engine supplies values for the requested date and time. */
  availability?: Record<string, ResourceAvailability>;
  selectedResourceId?: string | null;
  onAnchorPicked?: (anchor: SpatialAnchorV2) => void;
  onSelectResource: (id: string) => void | Promise<unknown>;
  onRetry?: () => void | Promise<unknown>;
};

/** Same mesh renderer, navigation and exact resource identities as the conventional plan. */
export function RealisticResourceView({ model, sourceUrl, resources, bindings, mode, availability,
  selectedResourceId, onAnchorPicked, onSelectResource, onRetry }: RealisticResourceViewProps) {
  const { height } = useWindowDimensions();
  const owner = mode === 'owner';
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<{ key: string; state: 'loading' | 'ready' | 'error'; fraction: number | null }>(
    { key: '', state: 'loading', fraction: null });
  const [focus, setFocus] = useState<{ token: number; anchor: SpatialAnchorV2 } | null>(null);
  const focusToken = useRef(0);
  const resourceIds = useMemo(() => resources.map(resource => resource.id), [resources]);
  const activeBindings = useMemo(() => activeResourceBindings(model, bindings, resourceIds, owner),
    [model, bindings, resourceIds, owner]);
  const markers = useMemo(() => activeBindings.map(binding => {
    const resource = resources.find(item => item.id === binding.resourceId)!;
    return { id: resource.id, anchor: binding.anchor,
      color: RESOURCE_AVAILABILITY[resourceAvailability(resource.reservable, availability?.[resource.id])].color };
  }), [activeBindings, resources, availability]);
  const canOpen = resourceModelCanOpen(model, sourceUrl, owner);
  const loadKey = `${model?.spaceId}:${model?.versionId}:${sourceUrl}:${attempt}:${mode}`;
  const currentLoad = load.key === loadKey ? load : { key: loadKey, state: 'loading' as const, fraction: null };
  const viewportHeight = Math.max(260, Math.min(520, height * 0.48));

  useEffect(() => {
    setLoad({ key: loadKey, state: 'loading', fraction: null }); setFocus(null);
  }, [loadKey]);
  const selectedBinding = activeBindings.find(item => item.resourceId === selectedResourceId);
  const selectedAnchorKey = selectedBinding ? JSON.stringify(selectedBinding.anchor) : '';
  useEffect(() => {
    if (selectedBinding) setFocus({ token: ++focusToken.current, anchor: selectedBinding.anchor });
    // Compare the anchor value, not fresh parent arrays, so availability refreshes do not move the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedResourceId, selectedAnchorKey, loadKey]);
  const selectResource = (id: string) => {
    // The parent may reject a change (for example while a hold is pending).
    // Only its accepted selectedResourceId may move the camera.
    return onSelectResource(id);
  };
  const onMessage = (event: WebViewMessageEvent) => {
    if (!model || !canOpen) return;
    const message = readResourceViewerMessage(event.nativeEvent.data, model, activeBindings, owner);
    if (!message) return;
    if (message.kind === 'ready') setLoad({ key: loadKey, state: 'ready', fraction: 1 });
    else if (message.kind === 'error') setLoad({ key: loadKey, state: 'error', fraction: null });
    else if (message.kind === 'progress') setLoad({ key: loadKey, state: 'loading', fraction: message.fraction });
    else if (message.kind === 'selection') onAnchorPicked?.(message.anchor);
    else if (message.kind === 'resource') void selectResource(message.resourceId);
  };
  return <View style={styles.container}>
    {model?.assetRef === 'test-room-v1' && <Text style={styles.fixture}>Datos de prueba DEV · no es una reconstrucción</Text>}
    {canOpen && model && sourceUrl ? <View style={[styles.viewport, { height: viewportHeight }]}>
      <SpaceModelReview key={loadKey} sourceUrl={sourceUrl} spaceId={model.spaceId} versionId={model.versionId}
        clearSelectionToken={attempt} savedIncidents={[]} resourceMarkers={markers} selectionEnabled={owner}
        focusRequest={focus} dom={{ useExpoDOMWebView: false, scrollEnabled: false, bounces: false, onMessage,
          style: { width: '100%', height: viewportHeight }, containerStyle: { width: '100%', height: viewportHeight } }} />
      {currentLoad.state !== 'ready' && <View style={styles.load} accessibilityLiveRegion="polite">
        {currentLoad.state === 'loading' ? <>
          <ActivityIndicator size="small" color="#fff" />
          <Text style={styles.loadText}>{currentLoad.fraction === null ? 'Abriendo espacio…'
            : `Cargando espacio · ${Math.round(currentLoad.fraction * 100)} %`}</Text>
        </> : <>
          <Text style={styles.loadText}>No se pudo abrir esta versión. Los recursos siguen disponibles debajo.</Text>
          <GoPressable style={styles.retry} onPress={async () => { await onRetry?.(); setAttempt(value => value + 1); }}>
            <Text style={styles.retryText}>Reintentar</Text>
          </GoPressable>
        </>}
      </View>}
    </View> : <View style={styles.fallback}>
      <Text style={styles.hint}>{owner ? 'Selecciona una versión autorizada para situar los recursos.'
        : 'El espacio realista todavía no está disponible. Puedes consultar los recursos.'}</Text>
    </View>}
    {canOpen && owner && <Text style={styles.hint}>Selecciona un recurso y mantén pulsada su superficie para situarlo.</Text>}
    {canOpen && !owner && <Text style={styles.hint}>Toca un punto o elige un recurso. La disponibilidad se comprueba para tu fecha y hora.</Text>}
    <ScrollView style={styles.resources} contentContainerStyle={styles.resourceContent} nestedScrollEnabled>
      {resources.map(resource => {
        const status = resourceAvailability(resource.reservable, availability?.[resource.id]);
        const display = RESOURCE_AVAILABILITY[status];
        const anchored = activeBindings.some(item => item.resourceId === resource.id);
        const selected = selectedResourceId === resource.id;
        return <GoPressable key={resource.id} accessibilityRole="button" accessibilityState={{ selected }}
          accessibilityLabel={`${resource.label}. ${display.label}${anchored ? '. Situado en el modelo' : ''}`}
          style={[styles.resource, selected && styles.selected]} onPress={() => selectResource(resource.id)}>
          <View style={[styles.dot, { backgroundColor: display.color }]} />
          <View style={styles.label}>
            <Text style={styles.resourceTitle}>{resource.label}</Text>
            <Text style={styles.resourceDetail}>{display.label}{owner && !anchored ? ' · Sin situar' : ''}</Text>
          </View>
          {resource.capacity != null && <Text style={styles.capacity}>{resource.capacity} plazas</Text>}
        </GoPressable>;
      })}
      {!resources.length && <Text style={styles.hint}>Configura primero los recursos en el plano del negocio.</Text>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 10, width: '100%' },
  viewport: { width: '100%', overflow: 'hidden', borderRadius: 16, backgroundColor: '#132139' },
  fixture: { fontSize: 12, color: '#92400e', backgroundColor: '#fef3c7', padding: 8, borderRadius: 8 },
  load: { position: 'absolute', top: 52, left: 12, right: 12, padding: 12, borderRadius: 12,
    backgroundColor: 'rgba(5,20,40,.92)', alignItems: 'center', gap: 8 },
  loadText: { color: '#fff', fontSize: 13, textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center', borderRadius: 10, paddingHorizontal: 20, backgroundColor: '#fff' },
  retryText: { color: '#075985', fontWeight: '700' },
  fallback: { backgroundColor: '#f1f5f9', padding: 16, borderRadius: 12 },
  hint: { fontSize: 12, color: '#475569', lineHeight: 18 },
  resources: { maxHeight: 230 },
  resourceContent: { gap: 8 },
  resource: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56,
    padding: 10, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, backgroundColor: '#fff' },
  selected: { borderWidth: 2, borderColor: '#087deb', backgroundColor: '#eff6ff' },
  dot: { width: 14, height: 14, borderRadius: 7 },
  label: { flex: 1 },
  resourceTitle: { fontSize: 15, fontWeight: '700', color: '#102d4f' },
  resourceDetail: { fontSize: 12, color: '#475569', marginTop: 3 },
  capacity: { fontSize: 12, color: '#475569' },
});
