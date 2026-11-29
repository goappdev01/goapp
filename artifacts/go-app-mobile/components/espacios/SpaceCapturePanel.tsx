import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cacheHostedMedia, createPrivateCaptureSpace, deleteHostedMedia, loadHostedCaptureMedia,
  loadPrivateCaptureSpaces, uploadHostedMedia, type PrivateCaptureSpace } from "./goSpaceGateway";
import { copySpaceMedia, deleteSpaceMedia, spaceMediaExists, spaceMediaUri } from "./localMediaStore";
import { spaceCaptureDraftStore } from "./spaceCaptureDraftStore";
import { pendingCaptureItems } from "./spaceCaptureQueue";
import type { SpaceAttachment } from "./spatialTypes";

const newId = () => globalThis.crypto?.randomUUID?.() ?? "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
  const n = Math.random() * 16 | 0; return (c === "x" ? n : (n & 3) | 8).toString(16);
});
const errorText = (value: unknown) => value instanceof Error ? value.message : "No se pudo completar la operación.";

type Props = { visible: boolean; userId: string; onClose: () => void };

/** Private capture input library. Reconstruction and publication remain unavailable until authorized. */
export function SpaceCapturePanel({ visible, userId, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [spaces, setSpaces] = useState<PrivateCaptureSpace[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [remote, setRemote] = useState<SpaceAttachment[]>([]);
  const [pending, setPending] = useState<SpaceAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ id: string; name: string } | null>(null);
  const selected = spaces.find(row => row.id === selectedId) ?? null;

  useEffect(() => {
    if (!visible || !userId) return;
    let live = true;
    request.current = null;
    setLoading(true); setError(""); setSpaces([]); setSelectedId(null); setRemote([]); setPending([]);
    void loadPrivateCaptureSpaces(userId).then(rows => {
      if (!live) return;
      setSpaces(rows); setSelectedId(rows[0]?.id ?? null);
    }).catch(cause => { if (live) setError(errorText(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [visible, userId]);

  useEffect(() => {
    if (!visible || !userId || !selectedId) return;
    let live = true;
    setLoading(true); setError(""); setRemote([]); setPending([]);
    void Promise.all([loadHostedCaptureMedia(userId, selectedId),
      spaceCaptureDraftStore.load(userId, selectedId)]).then(async ([hosted, local]) => {
      const queue = pendingCaptureItems(local, hosted);
      if (queue.length !== local.length) await spaceCaptureDraftStore.save(userId, selectedId, queue);
      if (live) { setRemote(hosted); setPending(queue); }
    }).catch(cause => { if (live) setError(errorText(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [visible, userId, selectedId]);

  const create = async () => {
    const clean = name.trim();
    if (!clean || busy) return;
    setBusy(true); setError("");
    const sameRequest = request.current?.name === clean ? request.current : { id: newId(), name: clean };
    request.current = sameRequest;
    try {
      const saved = await createPrivateCaptureSpace(userId, clean, sameRequest.id);
      setSpaces(current => [saved, ...current.filter(row => row.id !== saved.id)]);
      setSelectedId(saved.id); setName(""); request.current = null;
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const upload = async (item: SpaceAttachment, spaceId: string, queue: SpaceAttachment[]) => {
    await uploadHostedMedia(userId, spaceId, item, "capture");
    const next = queue.filter(row => row.id !== item.id);
    await spaceCaptureDraftStore.save(userId, spaceId, next);
    setPending(next);
    setRemote(current => current.some(row => row.id === item.id) ? current : [...current, item]);
    return next;
  };

  const pick = async (camera: boolean) => {
    if (!selected || busy) return;
    if (Platform.OS === "web") { setError("La cámara y galería de esta captura se prueban en Expo Go móvil."); return; }
    setBusy(true); setError("");
    try {
      const permission = camera ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw Error("GO necesita el permiso de cámara o galería para elegir el vídeo.");
      const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ["videos"], videoMaxDuration: 30 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], allowsMultipleSelection: true });
      if (result.canceled) return;
      let queue = await spaceCaptureDraftStore.load(userId, selected.id);
      for (const asset of result.assets) {
        if (queue.length + remote.length >= 12) throw Error("Máximo 12 vídeos por espacio en esta prueba.");
        const mime = asset.mimeType ?? (asset.fileName?.toLowerCase().endsWith(".mov")
          ? "video/quicktime" : "video/mp4");
        const copied = await copySpaceMedia(userId, asset.uri, asset.fileName ?? `captura-${Date.now()}`,
          mime, null);
        const next = [...queue, copied];
        try { await spaceCaptureDraftStore.save(userId, selected.id, next); }
        catch (cause) { await deleteSpaceMedia(userId, copied).catch(() => {}); throw cause; }
        queue = next;
        setPending(queue);
        try { queue = await upload(copied, selected.id, queue); }
        catch (cause) { setError(`El vídeo se conservó en este dispositivo. Reintenta la carga: ${errorText(cause)}`); }
      }
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const retry = async () => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      let queue = await spaceCaptureDraftStore.load(userId, selected.id);
      for (const item of [...queue]) queue = await upload(item, selected.id, queue);
    } catch (cause) { setError(`La carga sigue pendiente: ${errorText(cause)}`); }
    finally { setBusy(false); }
  };

  const open = async (item: SpaceAttachment) => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      if (!await spaceMediaExists(userId, item)) await cacheHostedMedia(userId, selected.id, item);
      const uri = spaceMediaUri(userId, item);
      if (!uri || !await Sharing.isAvailableAsync()) throw Error("No hay un visor de vídeo disponible.");
      await Sharing.shareAsync(uri, { mimeType: item.mimeType, dialogTitle: item.name });
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const remove = async (item: SpaceAttachment, uploaded: boolean) => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      if (uploaded) {
        await deleteHostedMedia(userId, selected.id, item);
        setRemote(current => current.filter(row => row.id !== item.id));
      } else {
        const next = pending.filter(row => row.id !== item.id);
        await spaceCaptureDraftStore.save(userId, selected.id, next);
        setPending(next);
      }
      await deleteSpaceMedia(userId, item).catch(() => {});
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.row}><Text style={styles.title}>Capturar espacio</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar captura" onPress={onClose} style={styles.button}>
          <Text style={styles.buttonText}>Cerrar</Text></Pressable></View>
      <Text style={styles.note}>Espacios privados de prueba ADMIN. Ningún vídeo se envía a un proveedor ni se publica.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <View style={styles.row}><TextInput value={name} onChangeText={setName} maxLength={160}
          accessibilityLabel="Nombre del nuevo espacio" placeholder="Nombre del espacio" placeholderTextColor="#9CACBF"
          style={styles.input} />
        <Pressable accessibilityRole="button" disabled={busy || !name.trim()} onPress={() => { void create(); }}
          style={styles.button}><Text style={styles.buttonText}>Crear</Text></Pressable></View>
      <ScrollView horizontal style={{ flexGrow: 0, marginVertical: 10 }} contentContainerStyle={{ gap: 8 }}>
        {spaces.map(space => <Pressable key={space.id} accessibilityRole="button"
          accessibilityLabel={`Abrir espacio privado ${space.name}`} onPress={() => setSelectedId(space.id)}
          style={[styles.tab, space.id === selectedId && styles.selectedTab]}>
          <Text style={styles.buttonText} numberOfLines={1}>{space.name}</Text></Pressable>)}
      </ScrollView>
      {loading && <ActivityIndicator color="#8DC5FF" />}
      {selected ? <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        <Text style={styles.heading}>{selected.name} · privado</Text>
        <Text style={styles.note}>Graba una habitación por recorrido corto o sube varios vídeos. Límite actual: 40 MB por archivo. Conserva zonas de unión entre estancias.</Text>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => { void pick(true); }} style={styles.button}>
            <Text style={styles.buttonText}>Grabar vídeo</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => { void pick(false); }} style={styles.button}>
            <Text style={styles.buttonText}>Subir vídeos</Text></Pressable>
        </View>
        {pending.length > 0 && <Pressable accessibilityRole="button" disabled={busy}
          onPress={() => { void retry(); }} style={styles.button}><Text style={styles.buttonText}>
            Reintentar carga · {pending.length}</Text></Pressable>}
        {[...remote.map(item => ({ item, uploaded: true })), ...pending.map(item => ({ item, uploaded: false }))]
          .map(({ item, uploaded }) => <View key={item.id} style={styles.file}>
            <View style={{ flex: 1 }}><Text style={styles.buttonText} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.note}>{(item.bytes / 1_000_000).toFixed(1)} MB · {uploaded ? "En GO privado" : "Pendiente de subir"}</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${item.name}`} disabled={busy}
              onPress={() => { void open(item); }} style={styles.small}><Text style={styles.buttonText}>Ver</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Eliminar ${item.name}`} disabled={busy}
              onPress={() => Alert.alert("Eliminar captura", `¿Eliminar ${item.name}?`, [
                { text: "Cancelar", style: "cancel" }, { text: "Eliminar", style: "destructive",
                  onPress: () => { void remove(item, uploaded); } }])} style={styles.small}>
              <Text style={styles.buttonText}>Quitar</Text></Pressable>
          </View>)}
        <Text style={styles.note}>La reconstrucción automática y la publicación requieren un proveedor autorizado y revisión del resultado. Este espacio permanece privado.</Text>
      </ScrollView> : <Text style={styles.note}>Crea un espacio privado para comenzar la captura.</Text>}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0B1423", paddingHorizontal: 16, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  title: { flex: 1, color: "#FFFFFF", fontSize: 23, fontWeight: "800" },
  heading: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  note: { color: "#C6D4E6", fontSize: 13, lineHeight: 19 },
  error: { color: "#FFD38A", fontSize: 13 },
  input: { flex: 1, minWidth: 150, minHeight: 44, borderRadius: 10, borderColor: "#537398",
    borderWidth: 1, paddingHorizontal: 12, color: "#FFFFFF" },
  button: { minHeight: 44, borderRadius: 11, paddingHorizontal: 13, justifyContent: "center",
    alignItems: "center", backgroundColor: "#174B7E" },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  tab: { minHeight: 42, maxWidth: 180, paddingHorizontal: 13, borderRadius: 12, backgroundColor: "#1A293B",
    justifyContent: "center" },
  selectedTab: { backgroundColor: "#174B7E", borderColor: "#8DC5FF", borderWidth: 1 },
  file: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12,
    backgroundColor: "#14253A" },
  small: { minHeight: 40, paddingHorizontal: 8, justifyContent: "center" },
});
