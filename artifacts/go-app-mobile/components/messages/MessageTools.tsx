import React, { useEffect, useRef, useState } from "react";
import { Image, ScrollView, Share, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Clipboard from "expo-clipboard";
import { Feather } from "@expo/vector-icons";
import { GoPressable } from "@/components/ui/GoPressable";
import type { GoDirectMessage } from "../MessagesScreen";
import { readLocationMessage } from "@/data/contactPlaces";
import { GoToolAction } from "@/components/ui/GoToolRail";

export type MessageAttachment = { id: string; uri: string; name: string; mimeType: string; size?: number; image: boolean };

/** Native selections stay in this editor's memory. No upload, public URL or fake receipt.
 * Account/thread changes invalidate pending native picker results before they can enter a draft. */
export function useMessageAttachments(identity: string, visible: boolean) {
  const [draft, setDraft] = useState<{identity:string;items:MessageAttachment[]}>({identity,items:[]}), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const items=draft.identity===identity?draft.items:[];
  const current = useRef({ identity, visible }); current.current = { identity, visible };
  const epoch = useRef(0), lock = useRef(false);
  useEffect(() => { epoch.current++; lock.current = false; setBusy(false); setDraft({identity,items:[]}); setError("");
    return () => { epoch.current++; };
  }, [identity]);
  useEffect(()=>{if(!visible){epoch.current++;lock.current=false;setBusy(false);}},[visible]);
  const pick = async (kind: "photo" | "document") => {
    if (lock.current || !visible) return;
    if (items.length >= 5) { setError("Puedes seleccionar hasta cinco adjuntos."); return; }
    const token = ++epoch.current, key = identity;
    const active = () => epoch.current === token && current.current.identity === key && current.current.visible;
    lock.current = true; setBusy(true); setError("");
    try {
      let attachment: Omit<MessageAttachment, "id"> | undefined;
      if (kind === "photo") {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: .8 });
        if (!active() || result.canceled) return;
        const asset = result.assets[0];
        attachment = { uri: asset.uri, name: asset.fileName || "Fotografía", mimeType: asset.mimeType || "image/*", size: asset.fileSize, image: true };
      } else {
        const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
        if (!active() || result.canceled) return;
        const asset = result.assets[0];
        attachment = { uri: asset.uri, name: asset.name || "Documento", mimeType: asset.mimeType || "application/octet-stream", size: asset.size, image: !!asset.mimeType?.startsWith("image/") };
      }
      if (active() && attachment) {
        const selected = { ...attachment, name: attachment.name.split(/[\\/]/).pop() || "Adjunto", id: String(token) };
        setDraft(previous => ({identity,items:[...(previous.identity===identity?previous.items:[]),selected]}));
      }
    } catch { if (active()) setError("No se pudo abrir el selector. Revisa el permiso en Ajustes y vuelve a intentarlo."); }
    finally { if (epoch.current === token) { lock.current = false; setBusy(false); } }
  };
  const share = async (id: string) => {
    const item = items.find(attachment => attachment.id === id);
    if (!item || !visible) return;
    const token = epoch.current;
    const active = () => epoch.current === token && current.current.identity === identity && current.current.visible;
    setError("");
    try {
      const Sharing = await import("expo-sharing");
      const available = await Sharing.isAvailableAsync();
      if (!active()) return;
      if (!available) {
        setError("Este dispositivo no puede compartir el adjunto. Puedes abrir el archivo desde su aplicación original.");
        return;
      }
      await Sharing.shareAsync(item.uri, { mimeType: item.mimeType, dialogTitle: "Compartir adjunto" });
    } catch {
      if (active()) setError("No se pudo abrir la opción de compartir. Puedes volver a intentarlo.");
    }
  };
  return { items, busy, error, pick, share, remove: (id: string) => setDraft(previous => ({...previous,items:previous.items.filter(item => item.id !== id)})) };
}

export function MessageAttachmentMenu({ lang, handedness, busy, onPick, onShare, onLocation }: {
  lang: string; handedness: "left" | "right"; busy: boolean;
  onPick: (kind: "photo" | "document") => Promise<void>; onShare: () => void; onLocation: () => void;
}) {
  const english = lang === "en";
  const { fontScale } = useWindowDimensions();
  const actions = [
    { id: "photo", label: english ? "Photo" : "Foto", icon: "image", onPress: () => onPick("photo") },
    { id: "file", label: english ? "File" : "Archivo", icon: "file-text", onPress: () => onPick("document") },
    { id: "share", label: english ? "Share" : "Compartir", icon: "share", onPress: onShare },
    { id: "location", label: english ? "Location" : "Ubicación", icon: "map-pin", onPress: onLocation },
  ] as const;
  return <ScrollView bounces={false} keyboardShouldPersistTaps="handled"
    contentContainerStyle={[s.menu, handedness === "left" ? { paddingLeft: 46 } : { paddingRight: 46 }]}>
    {actions.map(action => <GoPressable key={action.id} testID={"message-tool-" + action.id}
      accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} disabled={busy}
      style={[s.menuAction, fontScale >= 1.6 && { flexBasis: "100%" }]}>
      <Feather name={action.icon} size={19} color="#273e4b" />
      <Text style={s.menuLabel}>{action.label}</Text>
    </GoPressable>)}
  </ScrollView>;
}

export function MessageAttachmentPreview({ items, onRemove, onShare }: {
  items: MessageAttachment[]; onRemove: (id: string) => void; onShare: (id: string) => Promise<void>;
}) {
  if (!items.length) return null;
  return <View testID="message-attachment-preview" style={s.preview}>
    <Text style={s.notice} accessibilityLiveRegion="polite">Adjuntos sin enviar. Puedes compartirlos desde el dispositivo.</Text>
    {items.map(item => <View key={item.id} style={s.attachment}>
      {item.image && <Image accessibilityLabel="Previsualización de fotografía" source={{ uri: item.uri }} style={{ width: 40, height: 40, borderRadius: 6 }} />}
      <Text style={[s.text, { flex: 1 }]}>{item.name}</Text>
      <GoPressable accessibilityRole="button" accessibilityLabel={"Compartir " + item.name} onPress={() => onShare(item.id)} style={s.remove}>
        <Feather name="share" size={18} color="#273e4b" />
      </GoPressable>
      <GoPressable accessibilityRole="button" accessibilityLabel={"Retirar " + item.name} onPress={() => onRemove(item.id)} style={s.remove}>
        <Feather name="x" size={18} color="#273e4b" />
      </GoPressable>
    </View>)}
  </View>;
}

/** The parent supplies only the current authenticated conversation's messages. */
export function MessageSharePicker({ messages, canShare, onBack }: { messages: GoDirectMessage[]; canShare: boolean; onBack: () => void }) {
  const [selected, setSelected] = useState<string>(), [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false), mounted = useRef(true), sharing = useRef(false);
  const current = useRef({ messages, canShare }); current.current = { messages, canShare };
  useEffect(() => () => { mounted.current = false; }, []);
  // Location payloads are private structured attachments; never export them as ordinary text.
  const available = canShare ? messages.filter(message => message.text.trim() && !readLocationMessage(message.text)) : [];
  const message = available.find(item => item.senderId + ":" + item.id === selected);
  const share = async (copy: boolean) => {
    const active = current.current;
    const target = active.canShare && active.messages.find(item => item.senderId + ":" + item.id === selected && !readLocationMessage(item.text));
    if (!target || sharing.current) return;
    sharing.current = true; setBusy(true); setNotice("");
    try { if (copy) await Clipboard.setStringAsync(target.text); else await Share.share({ message: target.text });
      if (mounted.current && copy) setNotice("Texto seleccionado copiado.");
    } catch { if (mounted.current) setNotice("No se pudo compartir el mensaje. Puedes volver a intentarlo."); }
    finally { sharing.current = false; if (mounted.current) setBusy(false); }
  };
  return <View testID="message-share-picker" style={{ gap: 8 }}>
    <GoToolAction label="Volver a herramientas" icon="arrow-left" onPress={onBack}/>
    <Text style={s.text}>Selecciona un mensaje concreto. Revisa su contenido; solo se compartirá ese texto.</Text>
    {!available.length && <Text style={s.notice}>No hay mensajes confirmados para compartir.</Text>}
    {message ? <>
      <Text testID="message-share-selection" selectable style={s.text}>{message.text}</Text>
      <GoToolAction label="Compartir este mensaje" icon="share" disabled={busy} onPress={() => void share(false)}/>
      <GoToolAction label="Copiar este mensaje" icon="copy" disabled={busy} onPress={() => void share(true)}/>
      <GoToolAction label="Elegir otro mensaje" icon="message-square" disabled={busy} onPress={() => setSelected(undefined)}/>
    </> : available.map((item, index) => <TouchableOpacity key={item.senderId + ":" + item.id} accessibilityRole="button"
      accessibilityLabel={"Seleccionar mensaje " + (index + 1)} onPress={() => setSelected(item.senderId + ":" + item.id)} style={s.selection}>
      <Text style={s.text}>{item.text}</Text></TouchableOpacity>)}
    {!!notice && <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text>}
  </View>;
}

const s = StyleSheet.create({
  menu: { flexDirection: "row", flexWrap: "wrap", gap: 4, padding: 6 },
  menuAction: { flexBasis: "47%", flexGrow: 1, minHeight: 54, gap: 3, padding: 4, alignItems: "center", justifyContent: "center" },
  menuLabel: { color: "#273e4b", fontSize: 13, fontWeight: "700", textAlign: "center" },
  text: { color: "#273e4b", fontSize: 13 }, notice: { color: "#4d5f69", fontSize: 12 },
  preview: { paddingHorizontal: 10, paddingTop: 6, gap: 5 },
  attachment: { flexDirection: "row", alignItems: "center", gap: 6, padding: 6, borderWidth: 1, borderColor: "#b2bdc5", borderRadius: 12 },
  remove: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", padding: 6 },
  selection: { minHeight: 48, padding: 10, borderWidth: 1, borderColor: "#b2bdc5", borderRadius: 10 },
});
