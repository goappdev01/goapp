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
export function RestaurantMenuEstimate({ businessId, advanceSelectionAllowed = false, onContinue, onSkipEmptyMenu }: {
  businessId: string; advanceSelectionAllowed?: boolean;
  onContinue: (estimate: Estimate | null) => Promise<void> | void; onSkipEmptyMenu?: () => void;
}) {
  const { lang } = useLanguage(), hand = useContext(GoNavigationHand);
  const label = (es: string, en: string) => lang === 'en' ? en : es;
  const [products, setProducts] = useState<BookableItem[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]), [estimate, setEstimate] = useState<Estimate | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const generation = useRef(0), locked = useRef(false), alive = useRef(true);
  const previousSelectionPermission = useRef(advanceSelectionAllowed);
  const skipEmpty = useRef(onSkipEmptyMenu); skipEmpty.current = onSkipEmptyMenu;
  async function load() {
    const revision = ++generation.current; setLoading(true); setProducts(null); setError(''); setSelected([]); setEstimate(null);
    try {
      const rows = await loadRestaurantMenu(businessId);
      if (!alive.current || revision !== generation.current) return;
      setProducts(rows); if (!rows.length) skipEmpty.current?.();
    } catch (cause) {
      if (alive.current && revision === generation.current) {
        setProducts(null); setError(cause instanceof Error ? cause.message : label('No se pudo cargar la carta.', 'The menu could not be loaded.'));
      }
    } finally { if (alive.current && revision === generation.current) setLoading(false); }
  }
  useEffect(() => {
    alive.current = true; void load();
    const unsubscribe = onSessionChanged(() => { locked.current = false; setBusy(false); setProducts(null); void load(); });
    return () => { alive.current = false; generation.current++; unsubscribe(); };
  }, [businessId]);
  useEffect(() => {
    if (previousSelectionPermission.current && !advanceSelectionAllowed) {
      if (locked.current) { generation.current++; locked.current = false; setBusy(false); }
      setSelected([]); setEstimate(null);
    }
    previousSelectionPermission.current = advanceSelectionAllowed;
  }, [advanceSelectionAllowed]);
  async function toggle(id: string) {
    if (!advanceSelectionAllowed || locked.current || loading || !products) return;
    const next = selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id];
    const revision = ++generation.current; locked.current = true; setBusy(true); setError(''); setSelected(next); setEstimate(null);
    try { if (next.length) { const result = await estimateRestaurantMenu(businessId, products, next); if (alive.current && generation.current === revision) setEstimate(result); } }
    catch (cause) { if (alive.current && generation.current === revision) setError(cause instanceof Error ? cause.message : label('No se pudo calcular el presupuesto.', 'The estimate could not be calculated.')); }
    finally { if (alive.current && generation.current === revision) { locked.current = false; setBusy(false); } }
  }
  async function proceed(withSelection: boolean) {
    if (locked.current || withSelection && (!estimate || !advanceSelectionAllowed)) return;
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
          disabled={!advanceSelectionAllowed || busy || loading} onPress={() => toggle(item.id)}
          accessibilityRole="checkbox" accessibilityState={{checked:selected.includes(item.id)}}
          style={[s.row, selected.includes(item.id) && s.selected]}>
          <CatalogItemPhoto item={item} enabled size={48}/>
          <View style={s.detail}><Text style={s.text}>{selected.includes(item.id) ? '✓ ' : ''}{item.title}</Text>
            {!!item.description && <Text style={s.description}>{item.description}</Text>}</View>
          <Text style={s.price}>{money(item.price,item.currency)}</Text>
        </GoPressable>)}
      </View>)}
      {products?.length === 0 && <Text style={s.text}>{label('Sin carta publicada.', 'No published menu.')}</Text>}
      {!!error && <View><Text accessibilityRole="alert" testID="restaurant-menu-error" style={s.error}>{error}</Text>
        {!products && <GoPressable testID="restaurant-menu-retry" onPress={load} busy={loading} style={s.row}><Text style={s.text}>{label('Reintentar', 'Retry')}</Text></GoPressable>}</View>}
    </ScrollView>
    <View style={[s.actions,{marginRight:hand === 'right' ? 82 : 12,marginLeft:hand === 'left' ? 82 : 12}]}>
      {estimate && <Text testID="restaurant-menu-total" style={s.text}>{label('Presupuesto estimado', 'Estimated budget')}: {money(estimate.quote.totalPrice,estimate.quote.currency)}</Text>}
      <Text style={s.description}>{label('No es un pedido confirmado ni un pago.', 'This is not a confirmed order or a payment.')}</Text>
      {selected.length > 0 && <GoPressable testID="restaurant-menu-continue" disabled={!estimate || busy} busy={busy} onPress={() => proceed(true)} style={s.primary}>
        <Text style={s.text}>{label('Revisar presupuesto', 'Review estimate')}</Text></GoPressable>}
      <GoPressable testID="restaurant-menu-skip" busy={busy} disabled={busy} onPress={() => proceed(false)} style={s.row}>
        <Text style={s.text}>{label('Continuar sin elegir platos', 'Continue without dishes')}</Text></GoPressable>
    </View>
  </View>;
}
const s = StyleSheet.create({root:{flex:1},title:{color:'#fff',fontSize:19,fontWeight:'700',textAlign:'center'},
  list:{padding:12,gap:12,flexGrow:1,justifyContent:'flex-end'},section:{gap:6},row:{minHeight:48,padding:10,borderWidth:1,borderColor:'#9bacae',borderRadius:12,flexDirection:'row',alignItems:'center',gap:8},
  selected:{borderColor:'#e87518',borderWidth:2},detail:{flex:1,minWidth:0},text:{color:'#fff',fontSize:17},price:{color:'#fff',fontSize:17,maxWidth:'35%',textAlign:'right'},
  description:{color:'#e4e6ea',fontSize:14},error:{color:'#ffb8ac',fontSize:16},actions:{gap:8,paddingVertical:8},primary:{minHeight:48,padding:12,borderRadius:18,backgroundColor:'#e87518',alignItems:'center'}});
