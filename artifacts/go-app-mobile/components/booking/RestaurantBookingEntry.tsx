import React, { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAdminAccess } from '@/contexts/GoAdminAccessContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { GoPressable } from '@/components/ui/GoPressable';
import { GoNavigationFloating } from '@/components/ui/GoNavigationFloating';
import { GoNavigationHand } from '@/components/ui/GoNavigationHand';
import { GoCloseButton } from '@/components/ui/GoCloseButton';
import { readAuthSession } from '@/lib/authSession';
import { onSessionChanged } from '@/lib/sessionEvents';
import { pickupClient, scopePickupSnapshot, type PickupClient } from '@/data/pickup';
import type { Business } from '@/data/booking';
import { RestaurantTableFlow } from './RestaurantTableFlow';
import { PickupScreen } from './PickupScreen';

/** Compose the two existing flows; never infer enabled pickup from a local preference. */
export function RestaurantBookingEntry({ business, onBack, onClose }: {business: Business; onBack:()=>void; onClose:()=>void}) {
  const {lang}=useLanguage(),admin=useAdminAccess(),hand=useContext(GoNavigationHand),insets=useSafeAreaInsets();
  const text=(es:string,en:string)=>lang==='en'?en:es;
  const [mode,setMode]=useState<'checking'|'choice'|'table'|'pickup'|'error'>('checking');
  const [hasPickup,setHasPickup]=useState(false),[error,setError]=useState(''),[sessionRevision,setSessionRevision]=useState(0);
  const [client,setClient]=useState<PickupClient>(),[userId,setUserId]=useState('');
  const generation=useRef(0),running=useRef(false),mounted=useRef(true);
  async function check() {
    if(running.current||!admin.allowed||admin.checking)return;
    running.current=true;const revision=++generation.current;setMode('checking');setError('');setHasPickup(false);setClient(undefined);setUserId('');
    try {
      const session=await readAuthSession();if(!session)throw Error(text('Inicia sesión.','Sign in.'));
      const api=pickupClient(session.user.id),cap=await api.capabilities();
      if(!mounted.current||generation.current!==revision)return;
      if(cap.version!==1)throw Error(text('No se pudo comprobar la recogida.','Pickup could not be checked.'));
      if(!cap.available){setMode('table');return;}
      const data=scopePickupSnapshot(await api.read(),business.id);
      if(!mounted.current||generation.current!==revision)return;
      const enabled=data.businesses.some(b=>b.config.enabled&&b.config.categories.includes('restaurante'));
      setClient(api);setUserId(session.user.id);setHasPickup(enabled);setMode(enabled?'choice':'table');
    }catch(cause){if(mounted.current&&generation.current===revision){setError(cause instanceof Error?cause.message:text('No se pudo consultar la recogida. Puedes reservar mesa o reintentar.','Pickup could not be loaded. Book a table or retry.'));setMode('error');}}
    finally{if(generation.current===revision)running.current=false;}
  }
  useEffect(()=>{mounted.current=true;void check();return()=>{mounted.current=false;generation.current++;running.current=false;};},[business.id,admin.allowed,admin.checking,sessionRevision]);
  useEffect(()=>onSessionChanged(()=>{generation.current++;running.current=false;setClient(undefined);setUserId('');setHasPickup(false);setMode('checking');setSessionRevision(value=>value+1);}),[]);
  if(admin.allowed&&!admin.checking&&mode==='table')return <RestaurantTableFlow business={business} onClose={onClose} onBack={hasPickup?()=>{void check();}:onBack}/>;
  if(admin.allowed&&!admin.checking&&mode==='pickup'&&client&&userId)return <PickupScreen key={business.id+':'+userId} businessScope={business.id} client={client} userId={userId} onBack={()=>{void check();}} onClose={onClose}/>;
  return <View style={[s.root,{paddingTop:insets.top+12,paddingBottom:insets.bottom}]} testID="restaurant-booking-entry">
    <Text style={s.title}>{business.name}</Text>
    <View style={[s.actions,{paddingRight:hand==='right'?82:16,paddingLeft:hand==='left'?82:16}]}>
      {!admin.allowed||admin.checking?<Text accessibilityRole="alert" style={s.text}>{text('Acceso reservado a ADMIN autorizado.','Authorized ADMIN access is required.')}</Text>:<>
        {mode==='checking'&&<ActivityIndicator testID="restaurant-pickup-checking" color="#e87518"/>}
        {!!error&&<Text accessibilityRole="alert" style={s.text}>{error}</Text>}
        {(mode==='choice'||mode==='error')&&<GoPressable testID="restaurant-choice-table" onPress={()=>setMode('table')} style={s.button}><Text style={s.text}>{text('Reserva de mesa','Table booking')}</Text></GoPressable>}
        {mode==='choice'&&hasPickup&&<GoPressable testID="restaurant-choice-pickup" onPress={()=>setMode('pickup')} style={s.button}><Text style={s.text}>{text('Pedido para recoger','Order for pickup')}</Text></GoPressable>}
        {mode==='error'&&<GoPressable testID="restaurant-pickup-retry" onPress={check} style={s.button}><Text style={s.text}>{text('Reintentar','Retry')}</Text></GoPressable>}
      </>}
    </View>
    <GoNavigationFloating screenKey="booking" buttonKey="navigation" vertical width={64} height={136}>
      <GoCloseButton testID="restaurant-entry-back" level="panel" accessibilityLabel={text('Atrás','Back')} onPress={onBack}/>
      <GoCloseButton testID="restaurant-entry-close" level="container" accessibilityLabel={text('Cerrar','Close')} onPress={onClose}/>
    </GoNavigationFloating>
  </View>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:'#101c2c'},title:{color:'#fff',fontSize:21,fontWeight:'700',textAlign:'center'},actions:{flex:1,justifyContent:'flex-end',gap:12,paddingBottom:12},text:{color:'#fff',fontSize:18,textAlign:'center'},button:{minHeight:50,padding:14,borderWidth:1,borderColor:'#e87518',borderRadius:20}});
