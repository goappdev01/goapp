import React, { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '@/contexts/LanguageContext';
import { GoNavigationHand } from '@/components/ui/GoNavigationHand';
import { GoPressable } from '@/components/ui/GoPressable';
import type { BookableItem } from '@/data/booking';
import { loadRestaurantMenu, restaurantMenuSections, estimateRestaurantMenu, type RestaurantMenuEstimate as Estimate } from '@/data/restaurantMenu';
import { onSessionChanged } from '@/lib/sessionEvents';
import { CatalogItemPhoto } from './CatalogPhotoView';

/** Independent read/estimate surface. The parent owns navigation and persistence.
 * It must never treat onContinue as confirmation of an order or payment. */
export function RestaurantMenuEstimate({ businessId, estimateEnabled = false, initialEstimate = null, onContinue, onSkipEmptyMenu, onMenuLoaded }: {
  businessId: string; estimateEnabled?: boolean; initialEstimate?: Estimate | null;
  onContinue: (estimate: Estimate | null) => Promise<void> | void; onSkipEmptyMenu?: () => void; onMenuLoaded?: (available: boolean) => void;
}) {
  const { lang } = useLanguage(), hand = useContext(GoNavigationHand);
  const label = (es: string, en: string) => lang === 'en' ? en : es;
  const [products, setProducts] = useState<BookableItem[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]), [estimate, setEstimate] = useState<Estimate | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const generation = useRef(0), locked = useRef(false), alive = useRef(true);
  const previousSelectionPermission = useRef(estimateEnabled);
  const initial = useRef(initialEstimate); initial.current = initialEstimate;
  const inheritInitial = useRef(true);
  const skipEmpty = useRef(onSkipEmptyMenu); skipEmpty.current = onSkipEmptyMenu;
  const menuLoaded = useRef(onMenuLoaded); menuLoaded.current = onMenuLoaded;
  async function load() {
    const revision = ++generation.current; setLoading(true); setProducts(null); setError(''); setSelected([]); setEstimate(null);
    try {
      const rows = await loadRestaurantMenu(businessId);
      if (!alive.current || revision !== generation.current) return;
      setProducts(rows); menuLoaded.current?.(rows.length > 0); if (!rows.length) skipEmpty.current?.();
      const previous = inheritInitial.current ? initial.current : null;
      if (rows.length && estimateEnabled && previous) {
        const ids = previous.quote.rootIds;
        if (ids.some(id => !rows.some(row => row.id === id))) {
          setError(label('La carta ha cambiado. Revisa los platos.', 'The menu has changed. Review the dishes.'));
        } else {
          setSelected(ids); locked.current = true; setBusy(true);
          try { const result = await estimateRestaurantMenu(businessId, rows, ids); if (alive.current && revision === generation.current) setEstimate(result); }
          catch { if (alive.current && revision === generation.current) setError(label('No se pudo actualizar el presupuesto. Reintenta o continúa sin platos.', 'Could not refresh the estimate. Retry or continue without dishes.')); }
          finally { if (alive.current && revision === generation.current) { locked.current = false; setBusy(false); } }
        }
      }
    } catch (cause) {
      if (alive.current && revision === generation.current) {
        setProducts(null); menuLoaded.current?.(false); setError(cause instanceof Error ? cause.message : label('No se pudo cargar la carta.', 'The menu could not be loaded.'));
      }
    } finally { if (alive.current && revision === generation.current) setLoading(false); }
  }
  useEffect(() => {
    alive.current = true; void load();
    const unsubscribe = onSessionChanged(() => { inheritInitial.current = false; locked.current = false; setBusy(false); setProducts(null); void load(); });
    return () => { alive.current = false; generation.current++; unsubscribe(); };
  }, [businessId]);
  useEffect(() => {
    if (previousSelectionPermission.current && !estimateEnabled) {
      if (locked.current) { generation.current++; locked.current = false; setBusy(false); }
      setSelected([]); setEstimate(null);
    }
    previousSelectionPermission.current = estimateEnabled;
  }, [estimateEnabled]);
  async function calculate(next: string[]) {
    if (!estimateEnabled || locked.current || loading || !products) return;
    const revision = ++generation.current; locked.current = true; setBusy(true); setError(''); setSelected(next); setEstimate(null);
    try { if (next.length) { const result = await estimateRestaurantMenu(businessId, products, next); if (alive.current && generation.current === revision) setEstimate(result); } }
    catch (cause) { if (alive.current && generation.current === revision) setError(cause instanceof Error ? cause.message : label('No se pudo calcular el presupuesto.', 'The estimate could not be calculated.')); }
    finally { if (alive.current && generation.current === revision) { locked.current = false; setBusy(false); } }
  }
  function toggle(id: string) { return calculate(selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id]); }
  async function proceed(withSelection: boolean) {
    if (locked.current || withSelection && (!estimate || !estimateEnabled)) return;
    locked.current = true; setBusy(true); setError(''); const revision = generation.current;
    try { await onContinue(withSelection ? estimate : null); }
    catch (cause) { if (alive.current && generation.current === revision) setError(cause instanceof Error ? cause.message : label('No se pudo continuar. Reintenta.', 'Could not continue. Retry.')); }
    finally { if (alive.current && generation.current === revision) { locked.current = false; setBusy(false); } }
  }
  const money = (value: number | undefined, currency?: string) => {
    const unknown=label('Consultar precio', 'Ask for the price');
    if (value === undefined || !Number.isFinite(value) || !currency) return unknown;
    try { return new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'es-ES', {style:'currency',currency}).format(value); } catch { return unknown; }
  };
  return <View style={s.root} testID="restaurant-menu-estimate">
    <Text style={s.title}>{label('Carta · opcional', 'Menu · optional')}</Text>
    <ScrollView contentContainerStyle={s.list}>
      {loading && <ActivityIndicator testID="restaurant-menu-loading" color="#e87518" />}
      {products && restaurantMenuSections(products).map(section => <View key={section.order + ':' + section.category} style={s.section}>
        <Text style={s.title}>{section.category}</Text>
        {section.items.map(item => <GoPressable key={item.id} testID={'restaurant-menu-' + item.id}
          disabled={!estimateEnabled || busy || loading} onPress={() => toggle(item.id)}
          accessibilityRole={estimateEnabled?'checkbox':undefined} accessibilityState={{checked:selected.includes(item.id)}}
          style={[s.row, selected.includes(item.id) && s.selected]}>
          <CatalogItemPhoto item={item} enabled size={48}/>
          <View style={s.detail}><Text style={s.text}>{selected.includes(item.id) ? '✓ ' : ''}{item.title}</Text>
            {!!item.description && <Text style={s.description}>{item.description}</Text>}</View>
          <Text style={s.price}>{money(item.price,item.currency)}</Text>
        </GoPressable>)}
      </View>)}
      {products?.length === 0 && <Text style={s.text}>{label('Sin carta publicada.', 'No published menu.')}</Text>}
      {!!error && <View><Text accessibilityRole="alert" testID="restaurant-menu-error" style={s.error}>{error}</Text>
        {!products && <GoPressable testID="restaurant-menu-retry" onPress={load} busy={loading} style={s.row}><Text style={[s.text,s.actionText]}>{label('Reintentar', 'Retry')}</Text></GoPressable>}</View>}
    </ScrollView>
    <View style={[s.actions,{marginRight:hand === 'right' ? 82 : 12,marginLeft:hand === 'left' ? 82 : 12}]}>
      {estimate && <Text testID="restaurant-menu-total" style={s.text}>{label('Presupuesto estimado', 'Estimated budget')}: {money(estimate.quote.totalPrice,estimate.quote.currency)}</Text>}
      <Text style={s.description}>{label('No es un pedido confirmado ni un pago.', 'This is not a confirmed order or a payment.')}</Text>
      {selected.length > 0 && !estimate && !loading && <GoPressable testID="restaurant-menu-refresh" disabled={busy} busy={busy} onPress={() => calculate(selected)} style={s.row}>
        <Text style={[s.text,s.actionText]}>{label('Actualizar presupuesto', 'Refresh estimate')}</Text></GoPressable>}
      {selected.length > 0 && <GoPressable testID="restaurant-menu-continue" disabled={!estimate || busy} busy={busy} onPress={() => proceed(true)} style={s.primary}>
        <Text style={s.text}>{label('Revisar presupuesto', 'Review estimate')}</Text></GoPressable>}
      <GoPressable testID="restaurant-menu-skip" busy={busy} disabled={busy} onPress={() => proceed(false)} style={s.row}>
        <Text style={[s.text,s.actionText]}>{label('Continuar sin elegir platos', 'Continue without dishes')}</Text></GoPressable>
    </View>
  </View>;
}
const s = StyleSheet.create({root:{flex:1},title:{color:'#fff',fontSize:19,fontWeight:'700',textAlign:'center'},
  list:{padding:12,gap:12,flexGrow:1,justifyContent:'flex-end'},section:{gap:6},row:{minHeight:48,padding:10,borderWidth:1,borderColor:'#9bacae',borderRadius:12,flexDirection:'row',alignItems:'center',gap:8},
  selected:{borderColor:'#e87518',borderWidth:2},detail:{flex:1,minWidth:0},text:{color:'#fff',fontSize:17},price:{color:'#fff',fontSize:17,maxWidth:'35%',textAlign:'right'},
  description:{color:'#e4e6ea',fontSize:14},error:{color:'#ffb8ac',fontSize:16},actions:{gap:8,paddingVertical:8},actionText:{flex:1,textAlign:'center'},primary:{minHeight:48,padding:12,borderRadius:18,backgroundColor:'#e87518',alignItems:'center'}});
