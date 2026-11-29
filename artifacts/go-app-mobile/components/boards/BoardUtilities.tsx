import React, { useState } from "react";
import { Alert, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import type { BoardDocument } from "@workspace/api-zod";
import type { BoardsStore } from "@/lib/goBoardsStore";
import { exportBoards, previewBoardImport, type BoardImportPreview } from "@/lib/goBoardsExchange";
import { BoardImage } from "./BoardAppearance";
type Origin = { id: string; parent_id: string | null; name: string; description: string; module: string; source_version: string };
type History = { version: number; created_at: string; actor_user_id: string; document?: BoardDocument };
const uuid = () => globalThis.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==="x"?n:(n&3)|8).toString(16);});
export function BoardUtilities({ store, owner, board, onClose, onRefresh }: { store: BoardsStore; owner: string; board: BoardDocument | null; onClose: () => void; onRefresh: () => Promise<void> }) {
  const [tab, setTab] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const lock = React.useRef(false);
  const [origins, setOrigins] = useState<Origin[]>([]), [selected, setSelected] = useState<string[]>([]), [filter, setFilter] = useState("");
  const [preview, setPreview] = useState<BoardImportPreview | null>(null), [history, setHistory] = useState<History[]>([]), [snapshot, setSnapshot] = useState<BoardDocument | null>(null);
  const [trash,setTrash]=useState<Array<{id:string;name:string;version:number}>>([]),[recoveryId,setRecoveryId]=useState<string|null>(null);
  const [restoreBase,setRestoreBase]=useState<BoardDocument|null>(null);
  const [importSelection,setImportSelection]=useState<string[]>([]);
  const run = async (fn: () => Promise<void>) => { if (lock.current) return; lock.current = true; setBusy(true); setMessage("");
    try { await fn(); } catch (e) { setMessage((e as Error).message); } finally { lock.current = false; setBusy(false); } };
  const button = (label: string, fn: () => void, danger = false) => <TouchableOpacity key={label} accessibilityRole="button" disabled={busy} onPress={fn}
    style={{ minHeight: 44, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: danger ? "#ef9595" : "#58708d", backgroundColor: "#18263a", justifyContent: "center" }}><Text style={{ color: danger ? "#ffb2b2" : "#f1f5ff", fontSize: 15 }}>{label}</Text></TouchableOpacity>;
  const confirm = (title: string, effect: string, action: () => Promise<void>) => Alert.alert(title, effect, [{ text: "Cancelar", style: "cancel" }, { text: "Confirmar", onPress: () => void run(action) }]);
  const ensureSynced = async () => { await store.sync(); if (store.snapshot().pending) throw new Error("Sincroniza o resuelve los cambios locales antes de importar o recuperar."); };
  const loadHistory = async (offset = 0, id=board?.id||recoveryId) => { if (!id) return; const rows = await store.request<History[]>(`/${id}/history?offset=${offset}`); setHistory(offset ? [...history,...rows] : rows); };
  const loadTrash = async(offset=0)=>{const rows=await store.request<Array<{id:string;name:string;version:number}>>(`/trash?offset=${offset}`);setTrash(offset?[...trash,...rows]:rows);};
  const exportFile = async () => {
    await ensureSynced(); await store.loadCalendar();
    const docs = board ? [store.cached(board.id)!] : store.allCached();
    const data = exportBoards(docs); if (!docs.length) throw new Error("No hay tableros para exportar.");
    if (Platform.OS === "web") { const url = URL.createObjectURL(new Blob([data], { type: "application/json" })); const a = document.createElement("a"); a.href = url; a.download = "go-tableros.json"; a.click(); URL.revokeObjectURL(url); }
    else { if (!FileSystem.cacheDirectory || !await Sharing.isAvailableAsync()) throw new Error("La hoja de archivos no está disponible en este dispositivo.");
      const file = FileSystem.cacheDirectory + "go-tableros-" + Date.now() + ".json"; await FileSystem.writeAsStringAsync(file,data); await Sharing.shareAsync(file, { mimeType: "application/json", dialogTitle: "Guardar copia privada de Tableros" }); }
    setMessage(`Exportación preparada: ${docs.length} tablero(s). Las referencias a fotos privadas requieren la misma cuenta; no se publican las imágenes.`);
  };
  const importFile = async () => {
    const file = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain"], copyToCacheDirectory: true, multiple: false }); if (file.canceled) return;
    const asset = file.assets[0]; if ((asset.size || 0) > 8000000) throw new Error("Selecciona un archivo menor de 8 MB.");
    const text = Platform.OS === "web" && asset.file ? await asset.file.text() : await FileSystem.readAsStringAsync(asset.uri);
    await ensureSynced(); await store.loadCalendar();
    const now = new Date(), day = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
    const reviewed=previewBoardImport(text,owner,store.allCached(),uuid,day);setPreview(reviewed);setImportSelection(reviewed.documents.map(d=>d.id));setTab("import");
  };
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }}>
    {button("Volver a Tableros", onClose)}
    <Text style={{ color: "#fff", fontSize: 20, fontWeight: "700" }}>Organización y recuperación</Text>
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: "#ffdda8", fontSize: 15 }}>{message}</Text>}
    {button("Vista previa del roadmap", () => void run(async () => { setOrigins(await store.request<Origin[]>("/roadmap")); setTab("roadmap"); setSelected([]); }))}
    {button(board ? "Exportar este tablero" : "Exportar mis tableros", () => confirm("Guardar copia privada", "El archivo contiene tus tareas y comentarios. Elige un destino de confianza. No se enviará a Trello ni a IA automáticamente.",exportFile))}
    {button("Revisar importación GO / Trello JSON", () => void run(importFile))}
    {button("Papelera de tableros",()=>void run(async()=>{setTab("trash");await loadTrash();}))}
    {board && button("Historial y recuperación", () => void run(async () => { setRecoveryId(null);setTab("history"); setSnapshot(null); await loadHistory(0,board.id); }))}
    {tab==="trash"&&<><Text style={{color:"#c6d3e5"}}>Eliminación lógica, sin borrar historial. Revisa una versión para recuperarla.</Text>
      {trash.map(t=>button(t.name,()=>void run(async()=>{await store.loadCalendar();setRecoveryId(t.id);setSnapshot(null);setTab("history");await loadHistory(0,t.id);}))) }
      {trash.length>0&&trash.length%30===0&&button("Más tableros eliminados",()=>void run(()=>loadTrash(trash.length)))}
    </>}
    {tab === "roadmap" && <>
      <Text style={{ color: "#c6d3e5" }}>Fuente canónica: {origins[0]?.source_version.slice(0,8)}. Contenedores de planificación, sin tareas ni estados de avance inventados. Los existentes se reutilizan, incluso si están eliminados; no se restauran sin tu decisión.</Text>
      <TextInput accessibilityLabel="Filtrar roadmap por nombre o bloque" placeholder="Nombre, bloque o jerarquía" placeholderTextColor="#9faec3" value={filter} onChangeText={setFilter} style={{ color: "white", minHeight: 46, borderWidth: 1, borderColor: "#58708d", borderRadius: 12, padding: 10 }} />
      {button("Seleccionar los resultados visibles", () => setSelected(origins.filter(o => `${o.name} ${o.id}`.toLowerCase().includes(filter.toLowerCase())).map(o=>o.id)))}
      {button("Quitar selección", () => setSelected([]))}
      {origins.filter(o => `${o.name} ${o.id}`.toLowerCase().includes(filter.toLowerCase())).map(o => button(`${selected.includes(o.id) ? "✓ " : "○ "}${o.name}\n${o.id}`, () => setSelected(selected.includes(o.id) ? selected.filter(x=>x!==o.id) : [...selected,o.id])))}
      {!!selected.length && button(`Crear / reutilizar ${selected.length} tableros`, () => confirm("Confirmar generación", `Se procesarán ${selected.length} nodos canónicos. No se sobrescriben nombres, fotos, columnas ni contenido existente.`,async()=>{
        await ensureSynced(); const rows = await store.request<Array<{ created: boolean }>>("/roadmap","POST",{ids:selected,confirmed:true}); await onRefresh(); setSelected([]);
        setMessage(`${rows.filter(r=>r.created).length} creados · ${rows.filter(r=>!r.created).length} reutilizados. No se han generado tareas.`);
      }))}
    </>}
    {tab === "import" && preview && <>
      <Text style={{ color: "#fff" }}>Vista previa {preview.source.toUpperCase()}: {preview.documents.length} tableros · {preview.documents.reduce((n,d)=>n+d.cards.length,0)} fichas.</Text>
      {preview.documents.map(d=><TouchableOpacity key={d.id} accessibilityRole="checkbox" accessibilityState={{checked:importSelection.includes(d.id)}} onPress={()=>setImportSelection(importSelection.includes(d.id)?importSelection.filter(x=>x!==d.id):[...importSelection,d.id])} style={{ padding: 12, minHeight:44,backgroundColor: "#1b2a40", borderRadius: 12 }}><Text style={{ color: "white" }}>{importSelection.includes(d.id)?"✓ ":"○ "}{d.name} · {d.columns.length} columnas · {d.cards.length} fichas{store.cached(d.id) ? " · RECUPERACIÓN de existente" : " · nuevo"}</Text></TouchableOpacity>)}
      {!!preview.reused.length && <Text style={{ color: "#b9d9c9" }}>Ya importados, sin duplicar: {preview.reused.join(", ")}</Text>}
      {preview.omitted.map((text,i)=><Text key={i} style={{ color: "#d8c8a9" }}>{text}</Text>)}
      {!!importSelection.length && button("Confirmar importación revisada", () => confirm("Importar selección", "Se guardarán únicamente los tableros marcados. Una recuperación añade una nueva versión y conserva la anterior en el historial. No se modifica Trello.",async()=>{
        await ensureSynced(); const documents=preview.documents.filter(d=>importSelection.includes(d.id));const saved = await store.request<BoardDocument[]>("/import","POST",{documents,confirmed:true}); await onRefresh(); setPreview(null);setImportSelection([]);setMessage(`Guardados ${saved.length} tableros · omitidos por selección ${preview.documents.length-documents.length} · ya importados ${preview.reused.length}. Consulta el historial para verificar o recuperar versiones.`);
      }))}
      {button("Descartar importación",()=>{setPreview(null);setTab("");})}
    </>}
    {tab === "history" && <>
      <Text style={{ color: "#c6d3e5" }}>Versiones guardadas en servidor; la autoría y el momento proceden de la operación autenticada.</Text>
      {history.map(h=>button(`Versión ${h.version} · ${new Date(h.created_at).toLocaleString()}`,()=>void run(async()=>{
        const rows=await store.request<History[]>(`/${recoveryId||board!.id}/history?version=${h.version}`);if(!rows[0]?.document)throw Error("Versión no disponible.");setSnapshot(rows[0].document);setRestoreBase(store.cached(rows[0].document.id)||null);
      })))}
      {history.length>0 && history.length%30===0 && button("Más versiones",()=>void run(()=>loadHistory(history.length)))}
      {snapshot && <View style={{ gap: 10, padding: 12, backgroundColor: "#1b2a40", borderRadius: 14 }}>
        <Text style={{ color: "#fff", fontWeight: "700" }}>{snapshot.name} · versión {snapshot.version}</Text><Text style={{ color: "#ccd8eb" }}>{snapshot.description}</Text>
        <BoardImage value={snapshot.cover} style={{ width: "100%", height: 120 }} />
        {snapshot.columns.map(c=><View key={c.id}><Text style={{ color: "#fff" }}>{c.title}{c.archived ? " · Archivada" : ""}</Text>
          {snapshot.cards.filter(t=>t.columnId===c.id).map(t=><Text key={t.entry.id} style={{ color: "#ccd8eb" }}>{t.entry.notes} · {t.entry.dateISO || "Sin fecha"} {t.entry.time}{t.entry.detail ? `\n${t.entry.detail}` : ""}{t.entry.messages?.map(m=>`\n${m.text}`).join("")}</Text>)}</View>)}
        {button("Recuperar esta versión",()=>confirm("Recuperar versión", "Se guardará como una revisión nueva. Las versiones anteriores se conservan. Si hubo cambios en otro dispositivo, se abrirá un conflicto.",async()=>{
          await ensureSynced(); const current=store.cached(snapshot.id);if(!current)throw Error("Abre el tablero actual antes de recuperarlo.");
          if(!restoreBase)throw Error("Vuelve a revisar la versión antes de recuperarla.");await store.restore({...snapshot,version:restoreBase.version,removed:false},restoreBase);await store.sync();if(store.hasPending(snapshot.id))throw Error("La recuperación local se conserva; revisa la sincronización antes de darla por completada.");
          await onRefresh();setMessage("Versión recuperada y confirmada en servidor.");setSnapshot(null);
        }))}
      </View>}
    </>}
    <Text style={{ color: "#aebed4", fontSize: 13 }}>Galería local disponible desde Editar tablero. Google Fotos requiere una conexión OAuth/Picker autorizada. ChatGPT externo y envío a Codex requieren un conector real; no se simula su conexión. Mover o completar una ficha nunca ejecuta código ni activa la fábrica.</Text>
  </ScrollView>;
}
