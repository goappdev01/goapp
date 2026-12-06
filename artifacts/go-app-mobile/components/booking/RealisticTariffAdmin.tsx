import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Keyboard,ScrollView,Text,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useAdminAccess} from '@/contexts/GoAdminAccessContext';
import {useGoView} from '@/contexts/GoViewContext';
import {useOwnerBusinessDemo} from '@/contexts/OwnerBusinessDemoContext';
import {GoPressable} from '@/components/ui/GoPressable';
import {createRealisticBookingStore} from '@/data/realisticBookingStore';
import type {RealisticBookingDocument} from '@/data/realisticBookingContract';
import {RealisticContractSection} from './RealisticContractSection';
/** The administration edits the SAME scoped document; it never copies company resources or contracts. */
export function RealisticTariffAdmin(){
 const admin=useAdminAccess(),view=useGoView(),owner=useOwnerBusinessDemo();
 const allowed=__DEV__&&admin.allowed&&admin.isOwner&&!admin.checking&&!admin.unavailable&&view.isAdminView&&!!admin.userId&&owner.catalog?.ownerUserId===admin.userId;
 if(!allowed)return <Text>Acceso ADMIN requerido.</Text>;
 const companies=owner.catalog!.getCompanies().filter(c=>!c.archived&&!c.placeholder);
 return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:12,gap:12,paddingBottom:96}}>
  <Text style={{fontWeight:'700',fontSize:16}}>Modo realista 3D · tarifas DEV</Text>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{companies.map(c=><GoPressable key={c.id} onPress={()=>owner.catalog!.select(c.id)} style={{padding:12,borderRadius:12,backgroundColor:'#eaf2fa'}}><Text>{c.name}</Text></GoPressable>)}</View>
  {owner.demo&&<TariffSession key={admin.userId+owner.demo.businessId} demo={owner.demo}/>}
 </ScrollView>;
}
function TariffSession({demo}:{demo:NonNullable<ReturnType<typeof useOwnerBusinessDemo>['demo']>}){
 const admin=useAdminAccess(),view=useGoView(),owner=useOwnerBusinessDemo();
 const valid=__DEV__&&admin.allowed&&admin.isOwner&&!admin.checking&&!admin.unavailable&&view.isAdminView&&demo.ownerUserId===admin.userId&&owner.demo===demo;
 const live=useRef(valid);live.current=valid;const mounted=useRef(true);
 const store=useMemo(()=>createRealisticBookingStore({scope:{ownerUserId:demo.ownerUserId,businessId:demo.businessId},storage:AsyncStorage,canUse:()=>mounted.current&&live.current,isAdmin:()=>mounted.current&&live.current}),[demo]);
 const [doc,setDoc]=useState<RealisticBookingDocument|null>(null),[error,setError]=useState(''),[keyboard,setKeyboard]=useState(false);
 useEffect(()=>{mounted.current=true;const unsub=store.subscribe(()=>{if(mounted.current&&live.current)setDoc(store.getSnapshot());});if(valid)void store.load().catch(()=>{if(mounted.current)setError('No se pudo cargar. Los datos se conservan.');});return()=>{mounted.current=false;unsub();};},[store,valid]);
 useEffect(()=>{const a=Keyboard.addListener('keyboardDidShow',()=>setKeyboard(true)),b=Keyboard.addListener('keyboardDidHide',()=>setKeyboard(false));return()=>{a.remove();b.remove();};},[]);
 if(!valid)return null;
 return <View style={{gap:10}}><Text>{demo.getSnapshot().config.businessName}</Text>{!!error&&<Text accessibilityRole="alert">{error}</Text>}{doc&&<RealisticContractSection document={doc} store={store} isAdmin mode="admin" onError={setError}/>} {keyboard&&<GoPressable onPress={Keyboard.dismiss}><Text>Ocultar teclado</Text></GoPressable>}</View>;
}
