import React, { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Image, PanResponder, ScrollView, Text, TextInput, View, type ImageSourcePropType } from "react-native";
import Svg, { Ellipse, Polygon, Rect } from "react-native-svg";
import { GoPressable } from "@/components/ui/GoPressable";
import { useLanguage } from "@/contexts/LanguageContext";
import { cloneGoVisualSelection, goVisualQuoteIntent, hitGoVisualZone, inspectGoVisualSelection,
  setGoVisualOffer, visualGroupOffers, visualSurfaceLayout, editGoVisualGeometry,
  type GoVisualGeometryCommand,
  type CatalogEditorItem, type CatalogStructure, type GoVisualDocument, type GoVisualSelection } from "@workspace/api-zod";

export type GoVisualCanvasProps = {
  document: GoVisualDocument; catalog: CatalogStructure; items: readonly CatalogEditorItem[];
  selection: GoVisualSelection; imageSource?: ImageSourcePropType; height?: number;
  /** Host artwork inside the contained surface; the wrapper cannot intercept target presses. */
  renderSurface?: (layout: ReturnType<typeof visualSurfaceLayout>) => React.ReactNode;
  /** Acknowledge the applied draft. Resolving does not imply a remote save or booking. */
  onSelectionChange: (selection: GoVisualSelection) => Promise<GoVisualSelection>;
  onReview?: (intent: ReturnType<typeof goVisualQuoteIntent>) => Promise<void>;
  mode?: "client" | "editor";
  /** Only provided by an authorized editor host. This component grants no editing permission. */
  onDocumentChange?: (document: GoVisualDocument) => Promise<void>;
  /** Existing host supplies stable IDs and its standard confirmation dialog. */
  createZoneId?: () => string;
  confirmRemoveZones?: (zoneIds: readonly string[]) => Promise<boolean>;
};
const ink = "#172B4D", gold = "#F4CA52";
const labelStyle = { color: ink, fontSize: 15 } as const;
const button = { minHeight: 48, minWidth: 48, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "#CBD5E1", justifyContent: "center" as const };

/** Shared image/plan canvas. Uses the same selection/clone rules for every sector and editor. */
export function GoVisualCanvas({ document: doc, catalog, items, selection, imageSource, renderSurface, height = 340,
  onSelectionChange, onDocumentChange, onReview, createZoneId, confirmRemoveZones, mode = "client" }: GoVisualCanvasProps) {
  const { lang } = useLanguage(), label = (es: string, en: string) => lang === "en" ? en : es;
  const [width, setWidth] = useState(0), [targets, setTargets] = useState<string[]>([]), [multiple, setMultiple] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [zoneName, setZoneName] = useState("");
  const [groupsOpen, setGroupsOpen] = useState(false), [groupQuery, setGroupQuery] = useState("");
  const [cloneGroupsOpen, setCloneGroupsOpen] = useState(false), [cloneGroupIds, setCloneGroupIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ zoneId: string; x: number; y: number } | null>(null);
  const previewRef = useRef<typeof preview>(null);
  const pending = useRef(false), epoch = useRef(0), history = useRef<GoVisualSelection[]>([]);
  const drag = useRef<{ zoneId: string; x: number; y: number; moved: boolean } | null>(null);
  const cancelled = useRef(false);
  const scope = JSON.stringify([doc.scope, doc.id, doc.revision]);
  useEffect(() => { epoch.current++; pending.current = false; history.current = []; drag.current = null; previewRef.current = null; cancelled.current = false;
    setTargets([]); setPreview(null); setBusy(false); setError(""); setGroupsOpen(false); setGroupQuery(""); }, [scope]);
  useEffect(() => () => { epoch.current++; }, []);
  useEffect(() => { setCloneGroupsOpen(false); setCloneGroupIds([]); }, [scope, targets.join("|")]);
  const layout = useMemo(() => width > 0 ? visualSurfaceLayout(width, height, doc.surface.aspectRatio) : null, [width, height, doc.surface.aspectRatio]);
  const inspection = useMemo(() => {
    try { return { ...inspectGoVisualSelection(doc, selection, catalog), invalid: false }; }
    catch { return { readyForQuote: false, issues: [], invalid: true }; }
  }, [doc, selection, catalog]);
  const selectedZones = doc.zones.filter(z => targets.includes(z.id));
  const targetsHaveChoices = selection.zones.some(z => targets.includes(z.zoneId) && z.offerMembershipIds.length > 0);
  const editing = mode === "editor" && !!onDocumentChange && doc.state === "draft" && !inspection.invalid;
  useEffect(() => { setZoneName(selectedZones.length === 1 ? selectedZones[0].name : ""); }, [targets.join("|"), doc]);
  const offers = selectedZones.length ? visualGroupOffers(doc, selectedZones[0].groupIds)
    .filter(id => selectedZones.every(z => visualGroupOffers(doc, z.groupIds).includes(id))) : [];
  const cloneGroups = useMemo(() => {
    const source = doc.zones.find(zone => zone.id === targets[0]);
    const reachable = new Set<string>(), pending = [...(source?.groupIds ?? [])];
    while (pending.length) {
      const id = pending.pop()!; if (reachable.has(id)) continue;
      const group = doc.groups.find(group => group.id === id); if (!group) continue;
      reachable.add(id); pending.push(...group.childGroupIds);
    }
    return doc.groups.filter(group => reachable.has(group.id));
  }, [doc, targets[0]]);
  const fail = () => setError(label("No se pudo aplicar el cambio. Tu selección se conserva; vuelve a intentarlo.", "The change could not be applied. Your selection is retained; try again."));
  const execute = async (work: () => Promise<void>) => {
    if (pending.current) return;
    const ticket = epoch.current; pending.current = true; setBusy(true); setError("");
    try { await work(); } catch { if (ticket === epoch.current) fail(); }
    finally { if (ticket === epoch.current) { pending.current = false; setBusy(false); } }
  };
  const apply = (next: GoVisualSelection, undo = false) => execute(async () => {
    const previous = selection, ticket = epoch.current;
    const acknowledgement = await onSelectionChange(next);
    if (ticket !== epoch.current) return;
    if (JSON.stringify(acknowledgement) !== JSON.stringify(next)) throw Error("VISUAL_DRAFT_NOT_ACKNOWLEDGED");
    if (undo) history.current.pop(); else history.current.push(previous);
  });
  const clone = (groupIds?: readonly string[]) => {
    try { return apply(cloneGoVisualSelection(doc, selection, catalog, targets[0], targets.slice(1), groupIds)); }
    catch { fail(); }
  };
  const editGeometry = (command: GoVisualGeometryCommand) => execute(async () => {
    if (!editing) return;
    const ticket = epoch.current;
    await onDocumentChange!(editGoVisualGeometry(doc, command));
    if (ticket === epoch.current && command.operation === "remove") {
      history.current = []; setTargets(previous => previous.filter(id => !command.zoneIds.includes(id)));
    }
  });
  const resize = (axis: "width" | "height", delta: number) => {
    const zone = selectedZones[0]; if (!zone) return;
    const value = Math.min(1 - zone.box[axis === "width" ? "x" : "y"], zone.box[axis] * (1 + delta));
    return editGeometry({ operation: "geometry", zoneId: zone.id, box: { ...zone.box, [axis]: value } });
  };
  const choose = (zoneId: string) => {
    if (busy) return;
    setTargets(previous => multiple ? previous.includes(zoneId) ? previous.filter(id => id !== zoneId) : [...previous, zoneId] : [zoneId]);
  };
  const handlers = PanResponder.create({
    onMoveShouldSetPanResponder: (event, gesture) => editing && !busy
      && targets.length === 1 && event.nativeEvent.touches.length === 1 && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 6,
    onPanResponderGrant: () => {
      const z = selectedZones[0]; cancelled.current = false;
      drag.current = z ? { zoneId: z.id, x: z.box.x, y: z.box.y, moved: false } : null;
    },
    onPanResponderMove: (event, gesture) => {
      const start = drag.current; if (!start || !layout) return;
      if (event.nativeEvent.touches.length !== 1) { cancelled.current = true; previewRef.current = null; setPreview(null); return; }
      if (cancelled.current) return;
      const z = doc.zones.find(z => z.id === start.zoneId)!; start.moved = true;
      previewRef.current = { zoneId: z.id, x: Math.max(0, Math.min(1 - z.box.width, start.x + gesture.dx / layout.width)),
        y: Math.max(0, Math.min(1 - z.box.height, start.y + gesture.dy / layout.height)) };
      setPreview(previewRef.current);
    },
    onPanResponderRelease: () => {
      const start = drag.current; drag.current = null;
      const position = previewRef.current; previewRef.current = null;
      if (start?.moved && position && !cancelled.current && editing) {
        const zone = doc.zones.find(z => z.id === position.zoneId)!;
        void editGeometry({ operation: "geometry", zoneId: zone.id, box: { ...zone.box, x: position.x, y: position.y } });
      }
      setPreview(null);
    },
    onPanResponderTerminate: () => { drag.current = null; cancelled.current = true; previewRef.current = null; setPreview(null); },
  });
  return <View testID="go-visual-canvas" style={{ gap: 10 }}>
    <Text accessibilityRole="header" style={[labelStyle, { fontSize: 20, fontWeight: "800" }]}>{doc.surface.name}</Text>
    <View testID="go-visual-surface" onLayout={event => setWidth(event.nativeEvent.layout.width)}
      style={{ height, backgroundColor: "#F1F5F9", overflow: "hidden", borderRadius: 16 }} {...handlers.panHandlers}>
      {imageSource && <Image source={imageSource} resizeMode="contain" pointerEvents="none" style={{ width: "100%", height: "100%" }} />}
      {layout && renderSurface && <View testID="visual-custom-surface" pointerEvents="none"
        style={{ position: "absolute", left: layout.x, top: layout.y, width: layout.width, height: layout.height }}>
        {renderSurface(layout)}
      </View>}
      {layout && doc.zones.map(zone => {
        const box = preview?.zoneId === zone.id ? { ...zone.box, x: preview.x, y: preview.y } : zone.box;
        const left = layout.x + box.x * layout.width, top = layout.y + box.y * layout.height;
        const w = box.width * layout.width, h = box.height * layout.height, active = targets.includes(zone.id);
        return <GoPressable key={zone.id} testID={"visual-zone-" + zone.id} accessibilityRole="button" accessibilityLabel={zone.name}
          accessibilityState={{ selected: active }} disabled={busy || inspection.invalid}
          onTouchStart={() => { if (!drag.current) cancelled.current = false; }}
          onPress={event => {
            if (drag.current?.moved || cancelled.current) { cancelled.current = false; return; }
            const { locationX: x, locationY: y } = event.nativeEvent;
            if (typeof x !== "number" || typeof y !== "number" || hitGoVisualZone(doc, layout, left + x, top + y) === zone.id) choose(zone.id);
          }} style={{ position: "absolute", left, top, width: w, height: h }}>
          <Svg width={w} height={h} pointerEvents="none" viewBox="0 0 1 1" preserveAspectRatio="none">
            {zone.shape === "ellipse" ? <Ellipse cx=".5" cy=".5" rx=".48" ry=".48" fill={active ? gold : "rgba(255,255,255,.25)"} stroke={ink} strokeWidth=".02" />
              : zone.shape === "polygon" ? <Polygon points={zone.polygon!.map(p => p.x + "," + p.y).join(" ")} fill={active ? gold : "rgba(255,255,255,.25)"} stroke={ink} strokeWidth=".02" />
                : <Rect x=".01" y=".01" width=".98" height=".98" fill={active ? gold : "rgba(255,255,255,.25)"} stroke={ink} strokeWidth=".02" />}
          </Svg>
        </GoPressable>;
      })}
    </View>
    {!!error && <Text testID="visual-action-error" accessibilityRole="alert" style={{ color: "#A32323" }}>{error}</Text>}
    {inspection.invalid && <Text accessibilityRole="alert" style={{ color: "#A32323" }}>{label("El catálogo ha cambiado. Conserva tu selección y vuelve a abrirlo.", "The catalogue changed. Keep your selection and reopen it.")}</Text>}
    <Text style={labelStyle}>{selectedZones.length ? selectedZones.map(z => z.name).join(" · ") : label("Selecciona una zona", "Choose a target")}</Text>
    <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>
      {doc.zones.map(z => <GoPressable key={z.id} testID={"visual-target-" + z.id} accessibilityRole="button" accessibilityState={{ selected: targets.includes(z.id) }}
        disabled={busy || inspection.invalid} onPress={() => choose(z.id)} style={[button, { backgroundColor: targets.includes(z.id) ? gold : "#FFFFFF" }]}><Text style={labelStyle}>{z.name}</Text></GoPressable>)}
    </ScrollView>
    {editing && <View testID="visual-editor-tools" style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {selectedZones.length > 0 && <GoPressable testID="visual-groups-toggle" disabled={busy}
          accessibilityRole="button" accessibilityState={{ expanded: groupsOpen }} onPress={() => setGroupsOpen(v => !v)} style={button}>
          <Text style={labelStyle}>{label("Grupos de opciones", "Option groups")}</Text></GoPressable>}
        {createZoneId && <GoPressable testID="visual-add-zone" disabled={busy} onActionError={fail} onPress={() => editGeometry({ operation: "add", id: createZoneId(),
          name: label("Zona ", "Target ") + (doc.zones.length + 1), shape: "rectangle", box: { x: .3, y: .3, width: .25, height: .25 }, groupIds: [] })}
          style={button}><Text style={labelStyle}>{label("Nueva zona", "New target")}</Text></GoPressable>}
        {selectedZones.length === 1 && createZoneId && <GoPressable testID="visual-duplicate-zone" disabled={busy} onActionError={fail} onPress={() => {
          const zone = selectedZones[0]; return editGeometry({ operation: "duplicate", zoneId: zone.id, newId: createZoneId(), name: zone.name,
            box: { ...zone.box, x: Math.min(1 - zone.box.width, zone.box.x + .03), y: Math.min(1 - zone.box.height, zone.box.y + .03) } });
        }} style={button}><Text style={labelStyle}>{label("Duplicar zona", "Duplicate target")}</Text></GoPressable>}
        {selectedZones.length > 0 && confirmRemoveZones && <GoPressable testID="visual-remove-zones" disabled={busy || targetsHaveChoices} onPress={() => execute(async () => {
          if (targetsHaveChoices) return;
          const ids = [...targets], ticket = epoch.current;
          if (!await confirmRemoveZones(ids) || ticket !== epoch.current) return;
          // Remove only empty preview rows first. A failed geometry edit cannot erase selected offers.
          if (selection.zones.some(z => ids.includes(z.zoneId))) {
            const nextSelection = { ...selection, zones: selection.zones.filter(z => !ids.includes(z.zoneId)) };
            const acknowledgement = await onSelectionChange(nextSelection);
            if (ticket !== epoch.current) return;
            if (JSON.stringify(acknowledgement) !== JSON.stringify(nextSelection)) throw Error("VISUAL_DRAFT_NOT_ACKNOWLEDGED");
          }
          await onDocumentChange!(editGoVisualGeometry(doc, { operation: "remove", zoneIds: ids }));
          if (ticket === epoch.current) { history.current = []; setTargets([]); }
        })} style={button}><Text style={labelStyle}>{label("Eliminar zonas", "Remove targets")}</Text></GoPressable>}
      </View>
      {targetsHaveChoices && <Text style={labelStyle}>{label("Retira las opciones elegidas antes de eliminar zonas o cambiar sus grupos.", "Remove the selected options before deleting targets or changing their groups.")}</Text>}
      {groupsOpen && selectedZones.length > 0 && <View style={{ gap: 6 }}>
        <TextInput testID="visual-groups-search" value={groupQuery} onChangeText={setGroupQuery} editable={!busy}
          accessibilityLabel={label("Buscar grupo de opciones", "Search option groups")} placeholder={label("Buscar grupo", "Search groups")}
          style={[button, labelStyle, { backgroundColor: "#FFFFFF" }]} />
        <FlatList testID="visual-groups-list" horizontal style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled"
          data={doc.groups.filter(g => g.name.normalize("NFKC").toLocaleLowerCase().includes(groupQuery.trim().normalize("NFKC").toLocaleLowerCase()))}
          keyExtractor={group => group.id} initialNumToRender={8} windowSize={5}
          renderItem={({ item: group }) => {
            const checked = selectedZones.every(zone => zone.groupIds.includes(group.id));
            return <GoPressable testID={"visual-group-" + group.id} accessibilityRole="checkbox" accessibilityState={{ checked }}
              disabled={busy || targetsHaveChoices} onPress={() => editGeometry({ operation: "groups", zoneIds: targets, groupIds: [group.id], mode: checked ? "remove" : "append" })}
              style={[button, { marginRight: 6, maxWidth: Math.max(160, width * .8), alignSelf: "flex-start", backgroundColor: checked ? gold : "#FFFFFF" }]}><Text style={labelStyle}>{group.name}</Text></GoPressable>;
          }} />
      </View>}
      {selectedZones.length === 1 && <>
        <TextInput testID="visual-zone-name" accessibilityLabel={label("Nombre de la zona", "Target name")} value={zoneName} onChangeText={setZoneName}
          editable={!busy} multiline style={[button, labelStyle, { backgroundColor: "#FFFFFF" }]} />
        <GoPressable testID="visual-rename-zone" disabled={busy || zoneName.trim() === selectedZones[0].name || !zoneName.trim()}
          onPress={() => editGeometry({ operation: "rename", zoneId: selectedZones[0].id, name: zoneName })} style={button}>
          <Text style={labelStyle}>{label("Aplicar nombre", "Apply name")}</Text></GoPressable>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {([ ["width", .1, "Más ancho", "Wider"], ["width", -.1, "Menos ancho", "Narrower"],
            ["height", .1, "Más alto", "Taller"], ["height", -.1, "Menos alto", "Shorter"] ] as const).map(([axis, delta, es, en]) =>
            <GoPressable key={axis + delta} testID={"visual-size-" + axis + (delta > 0 ? "-plus" : "-minus")} disabled={busy}
              onPress={() => resize(axis, delta)} style={button}><Text style={labelStyle}>{label(es, en)}</Text></GoPressable>)}
        </View>
      </>}
    </View>}
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      <GoPressable testID="visual-multiple" accessibilityRole="checkbox" accessibilityState={{ checked: multiple }} disabled={busy}
        onPress={() => { setMultiple(v => !v); setTargets([]); }} style={button}><Text style={labelStyle}>{label("Seleccionar varias", "Select several")}</Text></GoPressable>
      {history.current.length > 0 && <GoPressable testID="visual-undo" disabled={busy} onPress={() => apply(history.current.at(-1)!, true)} style={button}><Text style={labelStyle}>{label("Deshacer selección", "Undo selection")}</Text></GoPressable>}
      {targets.length > 1 && <>
        <GoPressable testID="visual-clone" disabled={busy || inspection.invalid} onPress={() => clone()} style={button}>
          <Text style={labelStyle}>{label("Copiar primera a las demás", "Copy first to the others")}</Text></GoPressable>
        {cloneGroups.length > 0 && <GoPressable testID="visual-clone-partial-open" accessibilityRole="button"
          accessibilityState={{ expanded: cloneGroupsOpen }} disabled={busy || inspection.invalid}
          onPress={() => { setCloneGroupsOpen(open => !open); setCloneGroupIds([]); }} style={button}>
          <Text style={labelStyle}>{label("Copiar por grupos", "Copy by groups")}</Text></GoPressable>}
      </>}
    </View>
    {targets.length > 1 && cloneGroupsOpen && <View testID="visual-clone-groups" style={{ gap: 8 }}>
      <Text style={labelStyle}>{label("Elige los grupos de la primera zona que quieres copiar. Las demás opciones se conservan.", "Choose the first target's groups to copy. Other choices are retained.")}</Text>
      <FlatList testID="visual-clone-groups-list" horizontal style={{ flexGrow: 0 }} data={cloneGroups}
        keyExtractor={group => group.id} initialNumToRender={8} windowSize={5}
        renderItem={({ item: group }) => {
          const checked = cloneGroupIds.includes(group.id);
          return <GoPressable testID={"visual-clone-group-" + group.id} accessibilityRole="checkbox" accessibilityState={{ checked }}
            disabled={busy || inspection.invalid} onPress={() => setCloneGroupIds(ids => checked ? ids.filter(id => id !== group.id) : [...ids, group.id])}
            style={[button, { marginRight: 6, maxWidth: Math.max(160, width * .8), backgroundColor: checked ? gold : "#FFFFFF" }]}>
            <Text style={labelStyle}>{group.name}</Text>
          </GoPressable>;
        }} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <GoPressable testID="visual-clone-cancel" disabled={busy} onPress={() => { setCloneGroupsOpen(false); setCloneGroupIds([]); }} style={button}>
          <Text style={labelStyle}>{label("Cancelar copia", "Cancel copy")}</Text>
        </GoPressable>
        <GoPressable testID="visual-clone-apply" disabled={busy || inspection.invalid || cloneGroupIds.length === 0}
          onPress={() => clone(cloneGroupIds)} style={[button, { backgroundColor: gold }]}>
          <Text style={labelStyle}>{label("Copiar grupos elegidos", "Copy selected groups")}</Text>
        </GoPressable>
      </View>
    </View>}
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {offers.map(offer => {
        const member = catalog.memberships.find(m => m.id === offer), item = items.find(i => i.id === member?.itemId);
        if (!item) return null;
        const checked = targets.every(id => selection.zones.find(z => z.zoneId === id)?.offerMembershipIds.includes(offer));
        return <GoPressable key={offer} testID={"visual-offer-" + offer} accessibilityRole="checkbox" accessibilityState={{ checked }} disabled={busy || inspection.invalid}
          onPress={() => { try { return apply(setGoVisualOffer(doc, selection, catalog, targets, offer, !checked)); } catch { fail(); } }}
          style={[button, { flexBasis: "45%", flexGrow: 1, backgroundColor: checked ? gold : "#FFFFFF" }]}>
          {item.photos[0] && <Image source={{ uri: item.photos[0] }} style={{ height: 72, width: "100%", marginBottom: 6 }} resizeMode="contain" />}
          <Text style={[labelStyle, { fontWeight: "700" }]}>{item.name}</Text>
          {item.price !== null && <Text style={labelStyle}>{new Intl.NumberFormat(lang, { style: "currency", currency: item.currency }).format(member?.priceOverride ? member.priceOverride.amountCents / 100 : item.price)}</Text>}
        </GoPressable>;
      })}
    </View>
    {inspection.issues.length > 0 && !inspection.invalid && <Text accessibilityLiveRegion="polite" style={labelStyle}>
      {label("Completa o revisa las opciones antes de pedir el presupuesto.", "Complete or review the options before requesting a quote.")}</Text>}
    {onReview && <GoPressable testID="visual-review" accessibilityRole="button" disabled={busy || !inspection.readyForQuote || !selection.zones.some(z => z.offerMembershipIds.length)}
      onPress={() => execute(() => onReview(goVisualQuoteIntent(doc, selection, catalog)))} style={[button, { backgroundColor: gold }]}>
      <Text style={[labelStyle, { fontWeight: "800" }]}>{label("Revisar selección", "Review selection")}</Text>
    </GoPressable>}
  </View>;
}
