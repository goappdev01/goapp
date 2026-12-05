import { GoAiLimitNotice } from "@/components/booking-assistant/GoAiLimitNotice";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View,
  type ScrollViewInstance, type ViewInstance } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { GoScreenModal } from "@/components/ui/GoScreenModal";
import { useLanguage } from "@/contexts/LanguageContext";
import { applyCatalogDraftSuggestions, catalogCategoryDrop, catalogDraftGroups, catalogDraftRows, catalogDragScroll,
  catalogProductDrop, moveCatalogDraftGroup, moveCatalogDraftProduct, renameCatalogDraftGroup,
  type CatalogDraftGroup, type CatalogDrop, type CatalogOrganizationRow, type CatalogRect, type CatalogTargetRect } from "@/data/catalogCategoryDraft";

type Kind = "product" | "category";
type Drag = { kind: Kind; id: string; label: string; rect: CatalogRect; grab: { x: number; y: number };
  point: { x: number; y: number }; productTarget: CatalogDrop | null; categoryTarget: string | null; hoverSince: number };
type Props = {
  rows: CatalogOrganizationRow[]; busy: boolean;
  onCancel: () => void; onSave: (rows: CatalogOrganizationRow[]) => Promise<void>;
  onOrganize: (rows: CatalogOrganizationRow[], includeConfirmed: boolean) => Promise<{ id: string; category: string }[]>;
};
const tones = [
  { fill: "#FFF1DB", border: "#BB6516", title: "#63350D" }, { fill: "#E6F3E8", border: "#39814D", title: "#204C2C" },
  { fill: "#E7F1FF", border: "#3E75AF", title: "#274B73" }, { fill: "#F4E9FA", border: "#9254A4", title: "#61346D" },
  { fill: "#FFF0EF", border: "#B9635D", title: "#793B37" }, { fill: "#E2F4F2", border: "#2E827C", title: "#20534F" },
];
const messageOf = (failure: unknown, fallback: string) => failure && typeof failure === "object" && "message" in failure && typeof failure.message === "string"
  ? failure.message.slice(0, 240) : fallback;

/** Native long-press gesture; ordinary scroll wins when the finger moves before activation. */
function DragPiece({ id, kind, disabled, start, move, end, children, onTap }: {
  id: string; kind: Kind; disabled: boolean; children: React.ReactElement;
  start: (kind: Kind, id: string, x: number, y: number) => void; move: (x: number, y: number) => void; end: (success: boolean) => void;
  onTap?:()=>void;
}) {
  const live = useRef({ start, move, end, onTap }); live.current = { start, move, end, onTap };
  const gesture = useMemo(() => {
    const pan=Gesture.Pan().enabled(!disabled).activateAfterLongPress(400).runOnJS(true)
    .onStart(event => live.current.start(kind, id, event.absoluteX, event.absoluteY))
    .onUpdate(event => live.current.move(event.absoluteX, event.absoluteY))
    .onEnd((_event, success) => live.current.end(success))
    .onFinalize(() => live.current.end(false));
    // Explicit native tap recognizer avoids RN Pressable losing a short tap to a nested Pan.
    // Existing organizer keeps its unchanged contract when onTap is absent.
    return onTap?Gesture.Exclusive(pan,Gesture.Tap().enabled(!disabled).maxDuration(350).maxDistance(8).runOnJS(true)
      .onEnd((_event,success)=>{if(success)live.current.onTap?.();})):pan;
  }, [id, kind, disabled, !!onTap]);
  return <GestureDetector gesture={gesture}>{children}</GestureDetector>;
}
// Reuse the same native activation/release contract for the nested universal view.
export { DragPiece as CatalogDragPiece };

/** Full-screen review only. No product, photo, price or association is written until Save. */
export function CatalogCategoryOrganizer({ rows, busy, onCancel, onSave, onOrganize }: Props) {
  const insets = useSafeAreaInsets(), hand = useContext(GoNavigationHand), { lang } = useLanguage();
  const label = (es: string, en: string) => lang === "en" ? en : es;
  const [groups, setGroups] = useState(() => catalogDraftGroups(rows));
  const [undo, setUndo] = useState<CatalogDraftGroup[] | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState(""), [organizing, setOrganizing] = useState(false), [saving, setSaving] = useState(false);
  const [aiPrompt, setAiPrompt] = useState(false), [moveChoice, setMoveChoice] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const root = useRef<ViewInstance>(null), viewportNode = useRef<ViewInstance>(null), scroll = useRef<ScrollViewInstance>(null);
  const nodes = useRef(new Map<string, { node: ViewInstance; kind: Kind; categoryId: string }>());
  const nodeRefs = useRef(new Map<string, (node: ViewInstance | null) => void>());
  const rects = useRef<CatalogTargetRect[]>([]), rootOrigin = useRef({ x: 0, y: 0 });
  const viewport = useRef({ top: 0, height: 0, offset: 0, content: 0 });
  const categoryDragGeometry = useRef<{ rects: CatalogTargetRect[]; offset: number }>({ rects: [], offset: 0 });
  const active = useRef<Drag | null>(null), latest = useRef(groups), mounted = useRef(true);
  const suppressPress = useRef(0), layoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLocked = busy || saving || organizing;
  latest.current = groups;

  const commit = (next: CatalogDraftGroup[]) => {
    if (next === latest.current) return;
    setUndo(latest.current); latest.current = next; setGroups(next); setError("");
  };
  const measure = () => {
    root.current?.measureInWindow((x, y) => { rootOrigin.current = { x, y }; });
    viewportNode.current?.measureInWindow((_x, y, _w, height) => { viewport.current.top = y; viewport.current.height = height; });
    for (const [id, entry] of nodes.current) entry.node.measureInWindow((x, y, width, height) => {
      if (!mounted.current || nodes.current.get(id) !== entry) return;
      const current = rects.current.filter(rect => rect.id !== id);
      if (width > 0 && height > 0) current.push({ id, kind: entry.kind, categoryId: entry.categoryId, x, y, width, height });
      rects.current = current;
    });
  };
  const scheduleMeasure = () => {
    if (layoutTimer.current) clearTimeout(layoutTimer.current);
    layoutTimer.current = setTimeout(() => { layoutTimer.current = null; measure(); }, 24);
  };
  const refFor = (id: string, kind: Kind, categoryId: string) => {
    const key = `${kind}:${id}:${categoryId}`;
    if (!nodeRefs.current.has(key)) {
      let previous: ViewInstance | null = null;
      nodeRefs.current.set(key, node => {
        if (node) nodes.current.set(id, { node, kind, categoryId });
        else if (nodes.current.get(id)?.node === previous) { nodes.current.delete(id); rects.current = rects.current.filter(rect => rect.id !== id); }
        previous = node;
      });
    }
    return nodeRefs.current.get(key)!;
  };
  const move = (x: number, y: number) => {
    const current = active.current;
    if (!current) return;
    const target = current.kind === "product" ? catalogProductDrop(rects.current, x, y, current.id) : null;
    const changed = target?.categoryId !== current.productTarget?.categoryId;
    const next = { ...current, point: { x, y }, productTarget: target,
      categoryTarget: current.kind === "category" ? catalogCategoryDrop(categoryDragGeometry.current.rects.map(rect => ({ ...rect,
        y: rect.y - viewport.current.offset + categoryDragGeometry.current.offset })), y, current.id) : null,
      hoverSince: changed ? Date.now() : current.hoverSince };
    active.current = next; setDrag(next);
  };
  const start = (kind: Kind, id: string, x: number, y: number) => {
    if (isLocked || active.current || editing) return;
    const rect = rects.current.find(value => value.id === id);
    if (!rect) { measure(); return; }
    const text = kind === "category" ? latest.current.find(group => group.id === id)?.name
      : latest.current.flatMap(group => group.rows).find(row => row.id === id)?.name;
    suppressPress.current = Date.now() + 800;
    categoryDragGeometry.current = { rects: rects.current.filter(value => value.kind === "category"), offset: viewport.current.offset };
    const next: Drag = { kind, id, label: text ?? "", rect,
      grab: { x: Math.min(rect.width, x - rect.x), y: Math.min(60, y - rect.y) }, point: { x, y },
      productTarget: null, categoryTarget: null, hoverSince: Date.now() };
    active.current = next; setDrag(next); measure(); move(x, y);
  };
  const end = (success: boolean) => {
    const current = active.current;
    if (!current) return;
    active.current = null; setDrag(null); suppressPress.current = Date.now() + 350;
    if (success) {
      if (current.kind === "product" && current.productTarget) commit(moveCatalogDraftProduct(latest.current, current.id, current.productTarget));
      if (current.kind === "category" && current.point.y >= viewport.current.top && current.point.y <= viewport.current.top + viewport.current.height)
        commit(moveCatalogDraftGroup(latest.current, current.id, current.categoryTarget));
    }
    scheduleMeasure();
  };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; active.current = null; if (layoutTimer.current) clearTimeout(layoutTimer.current); };
  }, []);
  useEffect(() => {
    if (!drag) return;
    const timer = setInterval(() => {
      const current = active.current; if (!current) return;
      const view = viewport.current;
      const next = catalogDragScroll(current.point.y, view.top, view.height, view.offset, view.content);
      if (Math.abs(next - view.offset) > 0.1) {
        view.offset = next; scroll.current?.scrollTo({ y: next, animated: false }); measure(); move(current.point.x, current.point.y);
      }
      const target = current.productTarget?.categoryId;
      if (target && Date.now() - current.hoverSince > 650) setCollapsed(previous => {
        if (!previous.has(target)) return previous;
        const values = new Set(previous); values.delete(target); return values;
      });
    }, 32);
    return () => clearInterval(timer);
  }, [!!drag]);

  const preview = drag?.kind === "category" ? moveCatalogDraftGroup(groups, drag.id, drag.categoryTarget) : groups;
  const proposed = drag?.kind === "product" && drag.productTarget ? moveCatalogDraftProduct(groups, drag.id, drag.productTarget) : groups;
  const count = groups.reduce((sum, group) => sum + group.rows.length, 0);
  const renaming = () => {
    if (!editing) return;
    if (editing.id === "new") {
      const id = `new:${Date.now()}:${Math.random()}`;
      const next = [...latest.current, { id, name: "", tone: latest.current.length % 6, rows: [] }];
      commit(renameCatalogDraftGroup(next, id, editing.name));
    } else commit(renameCatalogDraftGroup(latest.current, editing.id, editing.name));
    setEditing(null); scheduleMeasure();
  };
  const save = async () => {
    if (isLocked || active.current) return;
    setSaving(true); setError("");
    try { if (editing) renaming(); await onSave(catalogDraftRows(latest.current)); }
    catch (failure) { if (mounted.current) setError(messageOf(failure, label("No se guardó. Puedes reintentar.", "Not saved. You can retry."))); }
    finally { if (mounted.current) setSaving(false); }
  };
  const organize = async (includeConfirmed: boolean) => {
    if (isLocked || active.current) return;
    setAiPrompt(false); setOrganizing(true); setError("");
    try {
      const result = await onOrganize(catalogDraftRows(latest.current), includeConfirmed);
      if (mounted.current) commit(applyCatalogDraftSuggestions(latest.current, result));
    } catch (failure) { if (mounted.current) setError(messageOf(failure, label("GO IA no pudo organizar la carta.", "GO IA could not organize the menu."))); }
    finally { if (mounted.current) setOrganizing(false); }
  };
  const cancel = () => { if (!isLocked) { if (active.current) end(false); else if (aiPrompt || moveChoice || editing) { setAiPrompt(false); setMoveChoice(null); setEditing(null); } else onCancel(); } };
  const icon = (name: React.ComponentProps<typeof Feather>["name"], color = "#172B4D", size = 21) => <Feather name={name} color={color} size={size} />;
  return <GoScreenModal visible animationType="slide" onRequestClose={cancel} presentationStyle="fullScreen">
    <GestureHandlerRootView style={s.root}>
      <View ref={root} testID="catalog-category-root" style={[s.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}
        onLayout={() => { end(false); scheduleMeasure(); }}
        {...(Platform.OS === "web" ? { onPointerCancel: () => end(false), onPointerUp: (event: { nativeEvent: { pageX: number; pageY: number } }) => {
          if (active.current) { move(event.nativeEvent.pageX, event.nativeEvent.pageY); end(true); }
        } } : {})}>
        <KeyboardAvoidingView style={s.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={s.heading}>
            <Text accessibilityRole="header" style={s.title}>{label("Organizar carta", "Organize menu")} · {count}</Text>
            <GoPressable accessibilityRole="button" testID="catalog-category-add" accessibilityLabel={label("Crear categoría", "Create category")} disabled={isLocked || !!drag}
              onPress={() => setEditing({ id: "new", name: "" })} style={s.square}>{icon("folder-plus")}</GoPressable>
          </View>
          {editing && <View style={s.rename}>
            <TextInput testID="catalog-category-name" accessibilityLabel={label("Nombre de categoría", "Category name")} value={editing.name}
              onChangeText={name => setEditing(current => current && { ...current, name })} autoFocus selectTextOnFocus maxLength={80}
              placeholder={label("Nueva categoría", "New category")} placeholderTextColor="#657080" returnKeyType="done"
              onSubmitEditing={() => { try { renaming(); } catch (failure) { setError((failure as Error).message); } }} style={s.nameInput} />
            <GoPressable accessibilityRole="button" accessibilityLabel={label("Confirmar nombre", "Confirm name")} onPress={renaming} onActionError={failure => setError((failure as Error).message)} style={s.square}>{icon("check")}</GoPressable>
            <GoPressable accessibilityRole="button" accessibilityLabel={label("Cancelar nombre", "Cancel name")} onPress={() => setEditing(null)} style={s.square}>{icon("x")}</GoPressable>
          </View>}
          <View ref={viewportNode} testID="catalog-category-viewport" style={s.content} onLayout={scheduleMeasure}>
            <ScrollView ref={scroll} testID="catalog-category-scroll" scrollEnabled={!drag} keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.groups} scrollEventThrottle={16}
              onScroll={event => { viewport.current.offset = event.nativeEvent.contentOffset.y; if (active.current) measure(); }}
              onContentSizeChange={(_width, height) => { viewport.current.content = height; scheduleMeasure(); }}>
              {preview.map((group, index) => {
                const tone = tones[group.tone % tones.length], closed = collapsed.has(group.id), categoryGhost = drag?.kind === "category" && drag.id === group.id;
                const targetRows = proposed.find(value => value.id === group.id)?.rows ?? group.rows;
                const entries: Array<{ row: CatalogOrganizationRow; placeholder?: boolean; hidden?: boolean }> = [];
                // Never collapse or reparent the active native gesture view. Its original
                // slot stays occupied while a separate destination slot previews the drop.
                for (const row of group.rows) {
                  const targetIndex = targetRows.findIndex(value => value.id === drag?.id);
                  const beforeId = targetIndex >= 0 ? targetRows[targetIndex + 1]?.id ?? null : null;
                  if (drag?.kind === "product" && drag.productTarget?.categoryId === group.id && beforeId === row.id)
                    entries.push({ row: groups.flatMap(value => value.rows).find(value => value.id === drag.id)!, placeholder: true });
                  entries.push({ row, hidden: drag?.kind === "product" && drag.id === row.id });
                }
                if (drag?.kind === "product" && drag.productTarget?.categoryId === group.id && targetRows.at(-1)?.id === drag.id)
                  entries.push({ row: groups.flatMap(value => value.rows).find(value => value.id === drag.id)!, placeholder: true });
                return <View key={group.id} testID={`catalog-proposal-group-${index}`} ref={refFor(group.id, "category", group.id)} collapsable={false}
                  onLayout={scheduleMeasure} style={[s.group, { borderColor: tone.border, backgroundColor: tone.fill }, categoryGhost && [s.categoryGhost, { minHeight: drag.rect.height }],
                    drag?.productTarget?.categoryId === group.id && { borderWidth: 3 }]}>
                  <View style={s.groupHeader}>
                    <GoPressable accessibilityRole="button" testID={`catalog-category-collapse-${group.id}`} accessibilityLabel={`${closed ? label("Desplegar", "Expand") : label("Plegar", "Collapse")} ${group.name}`}
                      accessibilityState={{ expanded: !closed }} disabled={isLocked || !!drag} onPress={() => setCollapsed(previous => { const next = new Set(previous); if (next.has(group.id)) next.delete(group.id); else next.add(group.id); return next; })}
                      style={s.square}>{icon(closed ? "chevron-right" : "chevron-down", tone.title)}</GoPressable>
                    <DragPiece id={group.id} kind="category" disabled={isLocked || !!editing} start={start} move={move} end={end}>
                      <View testID={`catalog-category-handle-${group.id}`} collapsable={false} style={s.groupHandle}>
                        <GoPressable accessibilityRole="button" testID={`catalog-category-title-${group.id}`} accessibilityLabel={group.name}
                          accessibilityHint={label("Mantén pulsado para mover; toca para renombrar", "Hold to move; tap to rename")}
                          accessibilityActions={[{ name: "increment", label: label("Mover después", "Move later") }, { name: "decrement", label: label("Mover antes", "Move earlier") }]}
                          onAccessibilityAction={event => { const to = index + (event.nativeEvent.actionName === "increment" ? 2 : -1); commit(moveCatalogDraftGroup(groups, group.id, to < 0 ? preview[0]?.id ?? null : preview[to]?.id ?? null)); }}
                          onPress={() => { if (Date.now() > suppressPress.current) setEditing({ id: group.id, name: group.name }); }} disabled={isLocked}
                          style={s.categoryTitle}><Text style={[s.categoryText, { color: tone.title }]}>{group.name}</Text></GoPressable>
                      </View>
                    </DragPiece>
                    <Text style={[s.count, { color: tone.title }]}>{group.rows.length}</Text>
                  </View>
                  {!closed && !categoryGhost && <View style={s.chips}>
                    {entries.map(({ row, placeholder, hidden }) => placeholder
                      ? <View key={`slot:${row.id}`} testID="catalog-drop-placeholder" pointerEvents="none" style={[s.placeholder, { width: Math.min(drag!.rect.width, Math.max(100, (rects.current.find(rect => rect.id === group.id)?.width ?? 320) - 24)), minHeight: drag!.rect.height, borderColor: tone.border }]} />
                      : <DragPiece key={row.id} id={row.id} kind="product" disabled={isLocked || !!editing} start={start} move={move} end={end}>
                        <View testID={`catalog-product-target-${row.id}`} ref={refFor(row.id, "product", group.id)} collapsable={false} onLayout={scheduleMeasure} style={[s.chipHost, hidden && s.hiddenSource]}>
                          <GoPressable accessibilityRole="button" testID={`catalog-product-chip-${row.id}`} accessibilityLabel={`${row.name} · ${Number.isFinite(row.price) ? row.price.toFixed(2) + " €" : label("Revisar precio", "Review price")}`}
                            accessibilityHint={label("Mantén pulsado para arrastrar; toca para elegir categoría", "Hold to drag; tap to choose category")}
                            onPress={() => { if (Date.now() > suppressPress.current) setMoveChoice(row.id); }} disabled={isLocked}
                            style={[s.chip, { borderColor: tone.border }]}>
                            <Text style={s.productName}>{row.name}</Text><Text style={s.price}>{Number.isFinite(row.price) ? row.price.toFixed(2).replace(".", ",") + " €" : "— €"}</Text>
                          </GoPressable>
                        </View>
                      </DragPiece>)}
                    {!entries.length && <Text style={[s.empty, { color: tone.title }]}>{label("Suelta aquí", "Drop here")}</Text>}
                  </View>}
                </View>;
              })}
            </ScrollView>
          </View>
          {!!error && <View style={s.error}><Text accessibilityRole="alert" style={s.errorText}>{error}</Text><GoPressable accessibilityRole="button" accessibilityLabel={label("Cerrar aviso", "Dismiss message")} onPress={() => setError("")} style={s.square}>{icon("x", "#9A2525", 18)}</GoPressable></View>}
          <View testID="catalog-category-toolbar" style={[s.toolbar, { paddingBottom: Math.max(8, insets.bottom), flexDirection: hand === "left" ? "row-reverse" : "row" }]}>
            <GoPressable accessibilityRole="button" testID="catalog-proposal-cancel" disabled={isLocked} onPress={cancel} style={s.cancel}><Text style={s.controlText}>{label("Cancelar", "Cancel")}</Text></GoPressable>
            <GoPressable accessibilityRole="button" testID="catalog-category-undo" accessibilityLabel={label("Deshacer último movimiento", "Undo last move")} disabled={!undo || isLocked || !!drag}
              onPress={() => { if (undo) { latest.current = undo; setGroups(undo); setUndo(null); setError(""); } }} style={[s.square, !undo && { opacity: 0.35 }]}>{icon("rotate-ccw")}</GoPressable>
            <GoPressable accessibilityRole="button" testID="catalog-organize-ai" accessibilityLabel={label("Organizar con GO IA", "Organize with GO IA")} busy={organizing} disabled={isLocked || !!drag || !!editing}
              onPress={() => setAiPrompt(true)} style={s.go}><GoAiIdentity size={54} activity={organizing?"processing":"available"}/></GoPressable>
            <GoPressable accessibilityRole="button" testID="catalog-proposal-apply" busy={saving || busy} disabled={isLocked || !!drag} onPress={save} style={s.save}><Text style={s.saveText}>{label("Guardar", "Save")}</Text></GoPressable>
          </View>
        </KeyboardAvoidingView>
        {drag && <View pointerEvents="none" testID="catalog-drag-ghost" style={[s.ghost, { width: drag.rect.width, left: drag.point.x - drag.grab.x - rootOrigin.current.x, top: drag.point.y - drag.grab.y - rootOrigin.current.y }]}><Text style={s.productName}>{drag.label}</Text></View>}
        {(aiPrompt || moveChoice) && <View style={[s.shade, { justifyContent: "flex-end" }]}>
          <View style={[s.prompt, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            {aiPrompt ? <GoAiLimitNotice visible={aiPrompt} appearance="light">
              {({ indicator, notice }) => <>
              <View style={{flexDirection:hand==="left"?"row-reverse":"row",alignItems:"center"}}>
                <Text accessibilityRole="header" style={[s.promptTitle,{flex:1}]}>{label("Organizar con GO IA", "Organize with GO IA")}</Text>
                {indicator}
              </View>
              <Text style={s.promptText}>{label("Autorizas el procesamiento de nombres y descripciones. Revisarás la propuesta antes de guardar.", "You authorize processing names and descriptions. Review the proposal before saving.")}</Text>
              <View style={{gap:8}}>
              {notice}
              <GoPressable accessibilityRole="button" testID="catalog-ai-all" onPress={() => organize(true)} style={s.promptAction}><Text style={s.controlText}>{label("Todo el catálogo", "Entire catalogue")} · {count}</Text></GoPressable>
              {groups.some(group => group.rows.some(row => !row.confirmed)) && <GoPressable accessibilityRole="button" testID="catalog-ai-pending" onPress={() => organize(false)} style={s.promptAction}><Text style={s.controlText}>{label("Solo productos pendientes", "Only unclassified products")}</Text></GoPressable>}
              </View>
              </>}
            </GoAiLimitNotice> : <>
              <Text style={s.promptTitle}>{label("Mover producto", "Move product")}</Text>
              <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled">{groups.map(group => <GoPressable accessibilityRole="button" key={group.id} testID={`catalog-move-to-${group.id}`}
                onPress={() => { commit(moveCatalogDraftProduct(groups, moveChoice!, { categoryId: group.id, beforeId: null })); setMoveChoice(null); }} style={s.promptAction}>
                <Text style={s.controlText}>{group.name}</Text></GoPressable>)}</ScrollView>
            </>}
            <GoPressable accessibilityRole="button" onPress={() => { setAiPrompt(false); setMoveChoice(null); }} style={s.promptAction}><Text style={s.controlText}>{label("Cancelar", "Cancel")}</Text></GoPressable>
          </View>
        </View>}
      </View>
    </GestureHandlerRootView>
  </GoScreenModal>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" }, content: { flex: 1, minHeight: 0 },
  heading: { minHeight: 52, paddingLeft: 52, paddingRight: 6, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: "#D7DFE7" },
  title: { flex: 1, textAlign: "center", color: "#172B4D", fontSize: 18, fontWeight: "800" },
  groups: { gap: 12, padding: 10, paddingBottom: 20 },
  group: { borderWidth: 2, borderRadius: 16, paddingHorizontal: 8, paddingBottom: 10, minHeight: 58 },
  groupHeader: { flexDirection: "row", alignItems: "center", minHeight: 48 }, groupHandle: { flex: 1 },
  categoryTitle: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingVertical: 4 },
  categoryText: { textAlign: "center", fontSize: 17, fontWeight: "800" }, count: { width: 44, textAlign: "center", fontSize: 13, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  chipHost: { maxWidth: "100%", flexShrink: 1 }, chip: { maxWidth: "100%", minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#FFFFFF", gap: 2 },
  productName: { color: "#172B4D", fontSize: 14, fontWeight: "600", flexShrink: 1 }, price: { color: "#34445A", fontSize: 12, fontWeight: "700" },
  hiddenSource: { opacity: 0.18 },
  categoryGhost: { borderStyle: "dashed", opacity: 0.6 }, placeholder: { borderWidth: 2, borderStyle: "dashed", borderRadius: 12, backgroundColor: "#FFFFFF99", maxWidth: "100%" },
  empty: { minHeight: 48, paddingVertical: 12, fontSize: 13, textAlign: "center", width: "100%" },
  square: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  toolbar: { gap: 6, flexWrap: "wrap", paddingTop: 8, paddingHorizontal: 10, alignItems: "center", justifyContent: "flex-end", borderTopWidth: 1, borderColor: "#D7DFE7", backgroundColor: "#FFFFFF" },
  cancel: { minHeight: 48, justifyContent: "center", paddingHorizontal: 5 }, controlText: { color: "#172B4D", fontWeight: "700", fontSize: 14 },
  go: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: "#E5B300", backgroundColor: "#FFD52A", justifyContent: "center", alignItems: "center" },
  goText: { color: "#172B4D", fontWeight: "900", fontSize: 23, lineHeight: 26 },
  save: { minHeight: 48, minWidth: 84, paddingHorizontal: 16, borderRadius: 14, backgroundColor: "#C96316", alignItems: "center", justifyContent: "center", flexShrink: 1 },
  saveText: { color: "#FFFFFF", fontWeight: "800", fontSize: 16 },
  rename: { padding: 8, flexDirection: "row", alignItems: "center", backgroundColor: "#FFFFFF" }, nameInput: { flex: 1, minWidth: 40, minHeight: 44, borderWidth: 1, borderColor: "#8999AD", borderRadius: 9, paddingHorizontal: 10, color: "#172B4D", fontSize: 16 },
  error: { paddingLeft: 12, flexDirection: "row", alignItems: "center", backgroundColor: "#FFF2EF" }, errorText: { color: "#9A2525", flex: 1, fontSize: 13 },
  ghost: { position: "absolute", maxWidth: "95%", minHeight: 48, padding: 12, borderWidth: 2, borderColor: "#B27706", borderRadius: 12, backgroundColor: "#FFF6CF", zIndex: 100, elevation: 18, shadowColor: "#000", shadowOffset: { width: 0, height: 5 }, shadowRadius: 8, shadowOpacity: 0.22 },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: "#0006" }, prompt: { backgroundColor: "#FFFFFF", borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, gap: 8 },
  promptTitle: { color: "#172B4D", fontSize: 18, fontWeight: "800" }, promptText: { color: "#465365", fontSize: 13 }, promptAction: { padding: 12, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: "#D7DFE7" },
});
