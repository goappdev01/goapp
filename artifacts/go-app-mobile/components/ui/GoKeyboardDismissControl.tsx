import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useGoNoteKeyboard } from '@/hooks/useGoNoteKeyboard';
import { GoPressable } from './GoPressable';
import { GoNavigationFloating } from './GoNavigationFloating';

type Props = { enabled?: boolean; screenKey: string };
/** One shared explicit keyboard action. Does not navigate, close forms or assume dismissal succeeded. */
export function GoKeyboardDismissControl({ enabled = true, screenKey }: Props) {
  const keyboard = useGoNoteKeyboard(enabled), [error,setError] = useState('');
  const mounted=useRef(true),active=useRef(enabled);active.current=enabled;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{if(!enabled||!keyboard.visible)setError('');},[enabled,keyboard.visible]);
  const dismiss = async () => {
    setError('');
    try {
      const hidden = await keyboard.dismiss();
      if(!hidden && mounted.current && active.current)setError('No se pudo ocultar el teclado. Vuelve a pulsar Listo.');
    } catch {
      if(mounted.current && active.current)setError('No se pudo ocultar el teclado. Vuelve a pulsar Listo.');
    }
  };
  if(!enabled || !keyboard.visible)return null;
  return <GoNavigationFloating screenKey={'go-keyboard-dismiss:'+screenKey} buttonKey="keyboard-dismiss"
    testID={'go-keyboard-dismiss-host-'+screenKey} width={180} height={error?92:44}
    initialRight={8} initialBottom={160} keyboardResponsive lockToHandedSide>
    <View style={styles.content}>
      <GoPressable testID={'go-keyboard-dismiss-'+screenKey} accessibilityRole="button"
        accessibilityLabel="Listo, ocultar teclado" busy={keyboard.dismissing} onPress={dismiss} style={styles.button}>
        <Text style={styles.label}>Listo · ocultar teclado</Text>
      </GoPressable>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  </GoNavigationFloating>;
}
const styles=StyleSheet.create({
  content:{width:180,gap:5},
  button:{minHeight:44,borderRadius:12,borderWidth:1,borderColor:'#9ebad0',backgroundColor:'#edf5fc',
    paddingHorizontal:10,paddingVertical:8,alignItems:'center',justifyContent:'center',shadowColor:'#17365f',
    shadowOpacity:.12,shadowRadius:4,shadowOffset:{width:0,height:2},elevation:2},
  label:{color:'#17365f',fontSize:13,lineHeight:18,fontWeight:'700',textAlign:'center'},
  error:{color:'#a52c3b',backgroundColor:'#fff',fontSize:12,lineHeight:15,padding:4,borderRadius:6},
});
