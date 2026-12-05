import React, { useMemo } from "react";
import { Text, View } from "react-native";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import { GoVisualCanvas } from "@/components/catalog/GoVisualCanvas";
import {
  inspectGoVisualSelection,
  type CatalogEditorItem,
  type CatalogStructure,
  type GoVisualDocument,
  type GoVisualSelection,
} from "@workspace/api-zod";
import type { Workspace } from "./spaceOperations";
import { SectorButton, ui } from "./SectorUI";
export function finishVisualModel(w: Workspace, unitId: string) {
  const scope = {
    kind: "owner-document" as const,
    businessId: "rh-test-finishes",
    ownerUserId: w.scope.userId,
    documentKey: "legacy" as const,
  };
  const items: CatalogEditorItem[] = w.finishes.map((f) => ({
    id: f.id,
    businessId: scope.businessId,
    kind: "product",
    name: f.name,
    price: f.priceCents / 100,
    currency: f.currency,
    duration: 1,
    active: true,
    private: true,
    photos: [],
    description: "Importe ficticio para prueba de selección.",
  }));
  const catalog: CatalogStructure = {
    version: 1,
    revision: 1,
    scope,
    groups: [{ id: "finishes", name: "Acabados", order: 0, archived: false }],
    subgroups: [
      {
        id: "materials",
        name: "Materiales",
        groupId: "finishes",
        order: 0,
        archived: false,
      },
    ],
    memberships: items.map((f, i) => ({
      id: "offer-" + f.id,
      itemId: f.id,
      subgroupId: "materials",
      order: i,
      archived: false,
    })),
  };
  const document: GoVisualDocument = {
    version: 1,
    id: "finishes-" + unitId,
    revision: 1,
    scope,
    catalogRevision: 1,
    state: "draft",
    surface: { kind: "plan", name: "Vivienda " + unitId, aspectRatio: 1.6 },
    groups: [
      {
        id: "options",
        name: "Acabados",
        offerMembershipIds: catalog.memberships.map((x) => x.id),
        childGroupIds: [],
        min: 0,
        max: 1,
      },
    ],
    zones: [
      {
        id: "floor-salon",
        name: "Suelo del salón",
        box: { x: 0.04, y: 0.05, width: 0.52, height: 0.9 },
        shape: "rectangle",
        groupIds: ["options"],
      },
      {
        id: "floor-kitchen",
        name: "Suelo de cocina",
        box: { x: 0.6, y: 0.05, width: 0.36, height: 0.9 },
        shape: "rectangle",
        groupIds: ["options"],
      },
    ],
    rules: [],
  };
  return { items, catalog, document };
}
export default function SectorFinishes({
  workspace,
  unitId,
  canSelect,
  onSave,
  onPropose,
}: {
  workspace: Workspace;
  unitId: string;
  canSelect: boolean;
  onSave: (selection: GoVisualSelection) => Promise<void>;
  onPropose: (target: string, optionId: string) => Promise<boolean>;
}) {
  const model = useMemo(
    () => finishVisualModel(workspace, unitId),
    [workspace.scope.userId, workspace.finishes, unitId],
  );
  const selection = (workspace.visualSelections[unitId] ?? {
    documentId: model.document.id,
    revision: 1,
    zones: [],
  }) as GoVisualSelection;
  return (
    <View style={{ gap: 10 }}>
      <Text style={ui.badge}>
        Catálogo e importes de prueba · sin compra ni contratación
      </Text>
      <GoVisualCanvas
        {...model}
        mode="client"
        height={270}
        selection={selection}
        renderSurface={() => (
          <Svg width="100%" height="100%" viewBox="0 0 160 100">
            <Rect x="0" y="0" width="160" height="100" fill="#edf5fa" />
            <Rect
              x="5"
              y="5"
              width="84"
              height="90"
              fill="#dfc9a7"
              stroke="#17365f"
            />
            <Rect
              x="96"
              y="5"
              width="58"
              height="90"
              fill="#dddcd4"
              stroke="#17365f"
            />
            <SvgText x="46" y="50" textAnchor="middle" fontSize="10">
              Salón
            </SvgText>
            <SvgText x="125" y="50" textAnchor="middle" fontSize="10">
              Cocina
            </SvgText>
          </Svg>
        )}
        onSelectionChange={async (next) => {
          if (!canSelect)
            throw Error("La selección corresponde al comprador o promotora.");
          inspectGoVisualSelection(model.document, next, model.catalog);
          await onSave(next);
          return next;
        }}
        onReview={async () => {
          if (!canSelect)
            throw Error("Esta elección corresponde al comprador.");
          for (const zone of selection.zones) {
            if (!zone.offerMembershipIds.length) continue;
            const target = model.document.zones.find(
              (x) => x.id === zone.zoneId,
            )!.name;
            const option = model.catalog.memberships.find(
              (x) => x.id === zone.offerMembershipIds[0],
            )!.itemId;
            if (!(await onPropose(target, option))) return;
          }
        }}
      />
    </View>
  );
}
