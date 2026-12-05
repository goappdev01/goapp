import React from "react";
import { Text, View } from "react-native";
import { incidentPresentation } from "../incidentPresentation";
import {
  INSPECTION_ITEMS,
  type Workspace,
  type OperationActor,
} from "./spaceOperations";
import { SectorButton, SectorCard, ui } from "./SectorUI";
export type SectionProps = {
  w: Workspace;
  actor: OperationActor;
  capability: string;
  unitId: string;
  nodeId: string;
  selectNode: (id: string) => void;
  run: (type: string, payload: Record<string, unknown>) => Promise<boolean>;
  edit: (kind: string, payload?: Record<string, unknown>) => void;
  openSpatial: (mode: "2d" | "3d", issueId?: string) => void;
  onGo: (id: string) => void;
  onCalendar: (id: string) => Promise<void>;
  responsibleId: string;
};
const workLabels = {
  issued: "Encargo pendiente de aceptar",
  accepted: "Aceptado",
  in_progress: "En ejecución",
  completed: "Resultado presentado",
  changes_requested: "Requiere rectificación",
  verified: "Comprobado",
};
const finishLabels = {
  proposed: "Solicitud pendiente",
  approved: "Aprobada · encargo creado",
  installed: "Instalación comprobada",
  rejected: "Revisar alternativa",
};
export function PromoterSections({
  w,
  actor: a,
  capability,
  unitId,
  nodeId,
  selectNode,
  run,
  edit,
  openSpatial,
  onGo,
  onCalendar,
  responsibleId,
}: SectionProps) {
  const promise = (type: string, payload: Record<string, unknown>) =>
    run(type, payload).then(() => undefined);
  const workCards = (rows: Workspace["works"]) =>
    rows.map((x) => (
      <SectorCard
        key={x.id}
        title={x.title}
        subtitle={x.unitId + " · " + workLabels[x.state]}
      >
        <Text style={ui.muted}>
          Responsable:{" "}
          {w.actors.find((a) => a.id === x.responsibleId)?.name ??
            "Constructora asignada"}
          {x.plannedFor ? " · " + x.plannedFor : ""}
        </Text>
        {x.evidence.map((e, i) => (
          <Text key={i} style={ui.muted}>
            {e.text}
          </Text>
        ))}
        <View style={ui.row}>
          {a.role === "builder" && x.state === "issued" && (
            <SectorButton
              label="Aceptar encargo"
              onPress={() => promise("work.accept", { workId: x.id })}
            />
          )}
          {a.role === "builder" &&
            ["accepted", "changes_requested"].includes(x.state) && (
              <SectorButton
                label="Iniciar trabajo"
                onPress={() => promise("work.start", { workId: x.id })}
              />
            )}
          {a.role === "builder" &&
            ["in_progress", "changes_requested"].includes(x.state) && (
              <SectorButton
                label="Aportar resultado"
                icon="camera"
                onPress={() => edit("evidence", { workId: x.id })}
              />
            )}
          {["promoter", "builder"].includes(a.role) && (
            <SectorButton
              label="Programar"
              icon="calendar"
              onPress={() => edit("schedule", { workId: x.id })}
            />
          )}
          {a.role === "promoter" && x.state === "completed" && (
            <>
              <SectorButton
                label="Comprobar conforme"
                onPress={() =>
                  promise("work.review", { workId: x.id, accepted: true })
                }
              />
              <SectorButton
                label="Pedir rectificación"
                onPress={() =>
                  promise("work.review", { workId: x.id, accepted: false })
                }
              />
            </>
          )}
          {x.plannedFor && ["promoter", "builder"].includes(a.role) && (
            <SectorButton
              label={
                x.calendarEntryId
                  ? "Actualizar calendario GO"
                  : "Añadir al calendario GO"
              }
              icon="calendar"
              onPress={() => onCalendar(x.id)}
            />
          )}
          {x.issueId && (
            <SectorButton
              label="Ir al punto"
              icon="map-pin"
              onPress={() => openSpatial("2d", x.issueId)}
            />
          )}
        </View>
      </SectorCard>
    ));
  if (capability === "P1")
    return (
      <>
        {a.role === "promoter" && (
          <SectorButton
            label="Añadir espacio"
            icon="plus"
            onPress={() => edit("node", { parentId: nodeId })}
          />
        )}
        <View style={ui.row}>
          <SectorButton
            label="Promoción"
            icon="layers"
            onPress={() =>
              selectNode(w.nodes.find((n) => n.parentId === null)!.id)
            }
          />
          {w.nodes.find((n) => n.id === nodeId)?.parentId && (
            <SectorButton
              label="Nivel anterior"
              icon="corner-up-left"
              onPress={() =>
                selectNode(w.nodes.find((n) => n.id === nodeId)!.parentId!)
              }
            />
          )}
        </View>
        <Text style={ui.title}>
          {w.nodes.find((x) => x.id === nodeId)?.name ?? w.name}
        </Text>
        {w.nodes
          .filter((x) => x.parentId === nodeId)
          .map((n) => (
            <SectorCard
              key={n.id}
              title={n.name}
              subtitle={n.phase}
              onPress={() => selectNode(n.id)}
            />
          ))}
        <View style={ui.row}>
          <SectorButton
            label="Plano 2D"
            icon="map"
            onPress={() => openSpatial("2d")}
          />
          <SectorButton
            label="Modelo 3D"
            icon="box"
            onPress={() => openSpatial("3d")}
          />
        </View>
      </>
    );
  if (capability === "P2")
    return (
      <>
        {["promoter", "builder"].includes(a.role) && (
          <SectorButton
            label="Nueva actuación de obra"
            icon="plus"
            onPress={() => edit("work")}
          />
        )}
        <SectorCard
          title="Construcción y avance"
          subtitle={`${w.works.filter((x) => x.state === "verified").length} actuaciones comprobadas · ${w.works.filter((x) => x.state === "completed").length} por revisar`}
        >
          <Text style={ui.muted}>
            Terminado, comprobado y certificado son hitos diferentes.
          </Text>
        </SectorCard>
        {workCards(w.works)}
        {!w.works.length && (
          <Text style={ui.muted}>
            Las actuaciones aprobadas aparecerán aquí.
          </Text>
        )}
      </>
    );
  if (capability === "P3")
    return (
      <>
        {w.companies.map((c) => (
          <SectorCard key={c.id} title={c.name} subtitle={c.trade}>
            <Text style={ui.muted}>
              Participación de prueba vinculada a {w.name}
            </Text>
          </SectorCard>
        ))}
        <SectorButton
          label="Registrar encargo"
          icon="plus"
          onPress={() => edit("work")}
        />
        {w.records
          .filter((x) => x.capabilityId === "P3")
          .map((x) => (
            <SectorCard key={x.id} title={x.title} subtitle={x.notes} />
          ))}
      </>
    );
  if (capability === "P4")
    return (
      <>
        {w.nodes
          .filter((x) => x.kind === "unit")
          .map((n) => {
            const reserved = w.commercial.some(
              (x) =>
                x.unitId === n.id &&
                x.kind === "reservation" &&
                x.state === "confirmed",
            );
            return (
              <SectorCard
                key={n.id}
                title={n.name}
                subtitle={
                  n.phase === "entregada"
                    ? "Entregada"
                    : reserved
                      ? "Reserva confirmada de prueba"
                      : "Disponible para consulta"
                }
              >
                <View style={ui.row}>
                  <SectorButton
                    label="Ver vivienda"
                    icon="map"
                    onPress={() => {
                      selectNode(n.id);
                      openSpatial("2d");
                    }}
                  />
                  {n.phase !== "entregada" && (
                    <>
                      <SectorButton
                        label="Solicitar reserva"
                        icon="key"
                        onPress={() =>
                          promise("commercial.request", {
                            unitId: n.id,
                            kind: "reservation",
                          })
                        }
                      />
                      <SectorButton
                        label="Proponer visita"
                        icon="calendar"
                        onPress={() => edit("visit", { unitId: n.id })}
                      />
                    </>
                  )}
                </View>
              </SectorCard>
            );
          })}
        {w.commercial.map((r) => (
          <SectorCard
            key={r.id}
            title={
              (r.kind === "visit" ? "Visita" : "Reserva") + " · " + r.unitId
            }
            subtitle={`${r.state === "requested" ? "Solicitada" : r.state === "confirmed" ? "Confirmada en desarrollo" : "Retirada"}${r.date ? " · " + r.date : ""}`}
          >
            <View style={ui.row}>
              {a.role === "promoter" && r.state === "requested" && (
                <SectorButton
                  label="Confirmar en desarrollo"
                  onPress={() =>
                    promise("commercial.confirm", { requestId: r.id })
                  }
                />
              )}
              {r.state !== "cancelled" && (
                <SectorButton
                  label="Retirar solicitud"
                  icon="x"
                  onPress={() =>
                    promise("commercial.cancel", { requestId: r.id })
                  }
                />
              )}
            </View>
            <Text style={ui.muted}>
              Sin contrato ni cobro. La solicitud no equivale a compraventa.
            </Text>
          </SectorCard>
        ))}
      </>
    );
  if (capability === "P5")
    return (
      <>
        {w.finishRequests
          .filter((x) => x.unitId === unitId)
          .map((f) => (
            <SectorCard
              key={f.id}
              title={f.target}
              subtitle={w.finishes.find((x) => x.id === f.optionId)?.name}
            >
              <Text style={ui.tag}>{finishLabels[f.state]}</Text>
              <View style={ui.row}>
                {a.role === "promoter" && f.state === "proposed" && (
                  <>
                    <SectorButton
                      label="Aprobar y encargar"
                      onPress={() =>
                        promise("finish.approve", {
                          finishId: f.id,
                          responsibleId: responsibleId ?? "builder",
                        })
                      }
                    />
                    <SectorButton
                      label="Solicitar alternativa"
                      onPress={() =>
                        promise("finish.reject", { finishId: f.id })
                      }
                    />
                  </>
                )}
              </View>
            </SectorCard>
          ))}
        {workCards(w.works.filter((x) => x.finishId && x.unitId === unitId))}
      </>
    );
  if (capability === "P6")
    return (
      <>
        {w.actors
          .filter((x) => x.role === "buyer")
          .map((b) => (
            <SectorCard
              key={b.id}
              title={b.name}
              subtitle={b.unitIds.join(" · ")}
            >
              <Text style={ui.muted}>
                {
                  w.finishRequests.filter(
                    (x) =>
                      b.unitIds.includes(x.unitId) && x.state === "proposed",
                  ).length
                }{" "}
                selecciones por revisar
              </Text>
              <SectorButton
                label="Consultar vivienda"
                icon="home"
                onPress={() => {
                  selectNode(b.unitIds[0]);
                  openSpatial("2d");
                }}
              />
            </SectorCard>
          ))}
        {a.role === "agency" && (
          <Text style={ui.muted}>
            La cartera de compradores pertenece a su canal autorizado.
          </Text>
        )}
      </>
    );
  if (capability === "P7")
    return (
      <>
        <View style={ui.row}>
          {["promoter", "builder"].includes(a.role) && (
            <SectorButton
              label="Nueva inspección"
              icon="check-square"
              onPress={() => promise("inspection.create", { unitId })}
            />
          )}
          <SectorButton
            label="Localizar incidencia"
            icon="map-pin"
            onPress={() => openSpatial("2d")}
          />
        </View>
        {w.inspections
          .filter((x) => x.unitId === unitId)
          .map((i) => (
            <SectorCard
              key={i.id}
              title={"Inspección · " + i.unitId}
              subtitle={
                i.state === "open" ? "En curso" : "Resultado presentado"
              }
            >
              {INSPECTION_ITEMS.map((item) => (
                <View key={item} style={{ gap: 6 }}>
                  <Text style={ui.title}>{item}</Text>
                  <View style={ui.row}>
                    {i.state === "open" &&
                    ["promoter", "builder"].includes(a.role) ? (
                      <>
                        <SectorButton
                          label="Conforme"
                          selected={i.checks[item] === "pass"}
                          onPress={() =>
                            promise("inspection.check", {
                              inspectionId: i.id,
                              item,
                              passed: true,
                            })
                          }
                        />
                        <SectorButton
                          label="Revisar"
                          selected={i.checks[item] === "fail"}
                          onPress={() =>
                            promise("inspection.check", {
                              inspectionId: i.id,
                              item,
                              passed: false,
                            })
                          }
                        />
                      </>
                    ) : (
                      <Text style={ui.muted}>
                        {i.checks[item] === "pass"
                          ? "Conforme"
                          : i.checks[item] === "fail"
                            ? "Requiere revisión"
                            : "No comprobado"}
                      </Text>
                    )}
                  </View>
                </View>
              ))}
              {i.state === "open" &&
                ["promoter", "builder"].includes(a.role) && (
                  <SectorButton
                    label="Presentar inspección"
                    onPress={() =>
                      promise("inspection.submit", { inspectionId: i.id })
                    }
                  />
                )}
            </SectorCard>
          ))}
        {w.incidents
          .filter((x) => w.issueUnits[x.id] === unitId)
          .map((i) => {
            const visual = incidentPresentation(i.status);
            return (
              <SectorCard
                key={i.id}
                title={i.title}
                subtitle={visual.label}
                color={visual.color}
                onPress={() => edit("issueDetail", { issueId: i.id })}
              />
            );
          })}
      </>
    );
  if (capability === "P8")
    return (
      <>
        {a.role === "promoter" &&
          !w.deliveries.some((x) => x.unitId === unitId) && (
            <SectorButton
              label="Preparar entrega"
              icon="package"
              onPress={() => promise("delivery.prepare", { unitId })}
            />
          )}
        {w.deliveries
          .filter((x) => x.unitId === unitId)
          .map((d) => (
            <SectorCard
              key={d.id}
              title={"Entrega · " + d.unitId}
              subtitle={
                d.state === "preparing"
                  ? "Documentación preparada"
                  : d.state === "delivered"
                    ? "Entrega registrada"
                    : "Recepción del comprador registrada"
              }
            >
              {d.documentIds.map((id) => {
                const doc = w.documents.find((x) => x.id === id);
                return doc ? (
                  <SectorButton
                    key={id}
                    label={doc.title}
                    icon="file-text"
                    onPress={() => edit("document", { documentId: id })}
                  />
                ) : null;
              })}
              {d.observations && <Text style={ui.muted}>{d.observations}</Text>}
              {a.role === "promoter" && d.state === "preparing" && (
                <SectorButton
                  label="Registrar entrega"
                  onPress={() =>
                    promise("delivery.deliver", { deliveryId: d.id })
                  }
                />
              )}
              {a.role === "buyer" && d.state === "delivered" && (
                <SectorButton
                  label="Confirmar recepción"
                  onPress={() => edit("receive", { deliveryId: d.id })}
                />
              )}
            </SectorCard>
          ))}
        <Text style={ui.muted}>
          Documentos y actos de prueba. Recepción de obra, ocupación y entrega
          son independientes.
        </Text>
      </>
    );
  if (capability === "P9")
    return (
      <>
        <SectorButton
          label="Comunicar problema"
          icon="map-pin"
          onPress={() => openSpatial("2d")}
        />
        {w.incidents.map((i) => {
          const visual = incidentPresentation(i.status);
          return (
            <SectorCard
              key={i.id}
              title={i.title}
              subtitle={w.issueUnits[i.id] + " · " + visual.label}
              color={visual.color}
              onPress={() => edit("issueDetail", { issueId: i.id })}
            />
          );
        })}
        {workCards(w.works.filter((x) => !!x.issueId))}
      </>
    );
  return null;
}
