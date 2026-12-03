import React, { useRef } from "react";
import { Text, View, useWindowDimensions, type ViewInstance } from "react-native";
import Animated, { LinearTransition } from "react-native-reanimated";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { catalogStructureTree, type CatalogStructure } from "@workspace/api-zod";
import type { BookableItem } from "@/data/booking";
import { catalogEditorGrid } from "@/data/catalogEditorLayout";
import { useCatalogPhotoSource } from "@/components/booking/CatalogPhotoView";
import { GoPressable } from "@/components/ui/GoPressable";
import { CatalogDragPiece } from "./CatalogCategoryOrganizer";

export type CatalogStructureDragBindings = {
  start: (kind: "product" | "category", id: string, x: number, y: number) => void;
  move: (x: number, y: number) => void; end: (success: boolean) => void;
  register: (id: string, kind: "group" | "subgroup" | "membership", node: ViewInstance | null) => void;
  onLayout: () => void; draggedId?: string; beforeMembershipId?: string; emptySubgroupId?: string; beforeContainerId?:string;
};
type Props = {
  graph: CatalogStructure; items: readonly BookableItem[]; width: number; disabled?: boolean;
  collapsed: ReadonlySet<string>; onToggle: (id: string) => void;
  onEditItem: (itemId: string, membershipId: string) => void;
  onRename: (kind: "group" | "subgroup", id: string) => void;
  onAddSubgroup: (groupId: string) => void; onAddItem: (subgroupId: string) => void;
  drag: CatalogStructureDragBindings;
};
const colors = ["#BC6518", "#39814D", "#3E75AF", "#9254A4", "#B9635D", "#2E827C"];

/** Presentation over canonical item IDs. It owns no catalogue, storage, permissions or booking engine. */
export function CatalogStructureGrid({ graph, items, width, disabled = false, collapsed, onToggle, onEditItem, onRename, onAddSubgroup, onAddItem, drag }: Props) {
  const { fontScale } = useWindowDimensions(), dimensions = catalogEditorGrid(Math.max(0, width - 36), fontScale);
  const live = useRef(drag); live.current = drag;
  const refs = useRef(new Map<string, (node: ViewInstance | null) => void>());
  const lastTap=useRef({id:"",at:0});
  const activate=(id:string,work:()=>void)=>{if(disabled||drag.draggedId)return;
    const now=Date.now();if(lastTap.current.id===id&&now-lastTap.current.at<250)return;lastTap.current={id,at:now};work();};
  const refFor = (id: string, kind: "group" | "subgroup" | "membership") => {
    const key = `${kind}:${id}`;
    if (!refs.current.has(key)) refs.current.set(key, node => live.current.register(id, kind, node));
    return refs.current.get(key)!;
  };
  const itemById = new Map(items.filter(item => item.businessId === graph.scope.businessId).map(item => [item.id, item]));
  const usage = new Map<string, number>();
  for (const membership of graph.memberships.filter(value => !value.archived)) usage.set(membership.itemId, (usage.get(membership.itemId) ?? 0) + 1);
  const tree = catalogStructureTree(graph);
  const header = (kind: "group" | "subgroup", id: string, title: string, color: string) => <View style={{ flexDirection: "row", alignItems: "center", minHeight: 48 }}>
    <GoPressable accessibilityRole="button" accessibilityLabel={`${collapsed.has(id) ? "Desplegar" : "Plegar"} ${title}`} disabled={disabled || !!drag.draggedId}
      accessibilityState={{ expanded: !collapsed.has(id) }} onPress={() => onToggle(id)} style={{ width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Feather name={collapsed.has(id) ? "chevron-right" : "chevron-down"} size={22} color={color} />
    </GoPressable>
    <CatalogDragPiece id={id} kind="category" disabled={disabled} start={drag.start} move={drag.move} end={drag.end} onTap={()=>activate(id,()=>onRename(kind,id))}>
      <View collapsable={false} style={{ flex: 1 }}><GoPressable accessibilityRole="button" accessibilityLabel={`Renombrar ${title}`} disabled={disabled || !!drag.draggedId}
        onPress={() => activate(id,()=>onRename(kind, id))} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color, textAlign: "center", fontSize: kind === "group" ? 19 : 16, fontWeight: "800" }}>{title}</Text>
      </GoPressable></View>
    </CatalogDragPiece>
    <GoPressable accessibilityRole="button" accessibilityLabel={kind === "group" ? `Añadir subgrupo a ${title}` : `Añadir producto o servicio a ${title}`} disabled={disabled || !!drag.draggedId}
      onPress={() => kind === "group" ? onAddSubgroup(id) : onAddItem(id)} style={{ width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Feather name="plus" size={22} color={color} />
    </GoPressable>
  </View>;
  return <View testID="universal-catalog-grid" style={{ gap: 14, width }}>
    {tree.map((group, index) => {
      const color = colors[index % colors.length];
      return <Animated.View key={group.id} layout={LinearTransition.duration(180)} collapsable={false} onLayout={drag.onLayout}
        ref={refFor(group.id, "group")} style={{ borderWidth: 2, borderColor: color, borderRadius: 18, padding: 6, backgroundColor: "#FFFFFF" }}>
        {drag.beforeContainerId===group.id&&<View style={{height:8,backgroundColor:color,borderRadius:4}}/>}
        {header("group", group.id, group.name, color)}
        {!collapsed.has(group.id) && <View style={{ gap: 10 }}>{group.subgroups.map(subgroup => <Animated.View key={subgroup.id} layout={LinearTransition.duration(180)}
          collapsable={false} onLayout={drag.onLayout} ref={refFor(subgroup.id, "subgroup")}
          style={{ borderWidth: 1, borderColor: color, borderRadius: 13, padding: 6, backgroundColor: color + "10" }}>
          {drag.beforeContainerId===subgroup.id&&<View style={{height:8,backgroundColor:color,borderRadius:4}}/>}
          {header("subgroup", subgroup.id, subgroup.name, color)}
          {!collapsed.has(subgroup.id) && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: dimensions.gap }}>
            {subgroup.memberships.map(member => {
              const item = itemById.get(member.itemId);
              return <React.Fragment key={member.id}>
                {drag.beforeMembershipId === member.id && <View testID="universal-catalog-drop-slot" style={{ width: dimensions.cardWidth, height: dimensions.cardHeight, borderWidth: 2, borderStyle: "dashed", borderColor: color, borderRadius: 12, backgroundColor: color + "20" }} />}
                {item ? <CatalogDragPiece id={member.id} kind="product" disabled={disabled} start={drag.start} move={drag.move} end={drag.end} onTap={()=>activate(member.id,()=>onEditItem(item.id,member.id))}>
                  <Animated.View layout={LinearTransition.duration(180)} collapsable={false} onLayout={drag.onLayout} ref={refFor(member.id, "membership")}
                    style={{ width: dimensions.cardWidth, height: dimensions.cardHeight, opacity: drag.draggedId === member.id ? 0.18 : 1 }}>
                    <CatalogItemTile item={item} offerId={member.id} priceOverride={member.priceOverride} shared={(usage.get(item.id) ?? 0) > 1} dimensions={dimensions}
                      disabled={disabled || !!drag.draggedId} onPress={() => activate(member.id,()=>onEditItem(item.id, member.id))} />
                  </Animated.View>
                </CatalogDragPiece> : <View testID="universal-catalog-missing-item" style={{ width: dimensions.cardWidth, height: dimensions.cardHeight, padding: 10, borderWidth: 1, borderColor: "#A33" }}>
                  <Text accessibilityRole="alert" style={{ color: "#932525" }}>La referencia cambió. Vuelve a cargar el catálogo.</Text>
                </View>}
              </React.Fragment>;
            })}
            {drag.emptySubgroupId === subgroup.id && <View testID="universal-catalog-empty-drop-slot" style={{ width: dimensions.cardWidth, height: dimensions.cardHeight, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: color }} />}
            {!subgroup.memberships.length && <Text style={{ color: "#526173", padding: 10 }}>Añade o arrastra una ficha</Text>}
          </View>}
        </Animated.View>)}</View>}
      </Animated.View>;
    })}
  </View>;
}

function CatalogItemTile({ item, offerId, priceOverride, shared, dimensions, disabled, onPress }: {
  item: BookableItem; offerId: string; priceOverride?: { amountCents: number; currency: string }; shared: boolean;
  dimensions: ReturnType<typeof catalogEditorGrid>; disabled: boolean; onPress: () => void;
}) {
  const source = useCatalogPhotoSource(item), price = priceOverride ? priceOverride.amountCents / 100 : item.price;
  const known = priceOverride !== undefined || item.priceKnown !== false && Number.isFinite(price);
  const money = known ? `${price.toFixed(2).replace(".", ",")} ${priceOverride?.currency ?? item.currency ?? ""}`.trim() : "Revisar precio";
  return <GoPressable testID={`universal-catalog-item-${offerId}`} accessibilityRole="button" accessibilityLabel={`${item.title}. ${money}${shared ? ". Compartido entre grupos" : ""}`}
    accessibilityHint="Toca para editar. Mantén pulsado para arrastrar." disabled={disabled} onPress={onPress}
    style={{ flex: 1, borderWidth: 1, borderColor: "#BBC5D1", borderRadius: 12, overflow: "hidden", backgroundColor: "#FFFFFF" }}>
    {source ? <Image source={source} contentFit="cover" style={{ height: dimensions.imageHeight, width: "100%" }} />
      : <View style={{ height: dimensions.imageHeight, backgroundColor: "#EDF1F5", alignItems: "center", justifyContent: "center" }}><Feather name="image" size={32} color="#66798E" /></View>}
    <View style={{ padding: 8 }}>
      <Text numberOfLines={2} style={{ height: dimensions.nameHeight, color: "#172B4D", fontWeight: "700", fontSize: 14, lineHeight: 19 }}>{item.title}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Text numberOfLines={1} style={{ minHeight: dimensions.priceHeight, color: known ? "#172B4D" : "#932525", fontWeight: "700", fontSize: 14 }}>{money}</Text>
        {shared && <Feather name="link" size={16} color="#526173" />}</View>
    </View>
  </GoPressable>;
}
