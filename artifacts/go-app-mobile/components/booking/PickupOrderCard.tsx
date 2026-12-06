import React, { useEffect, useRef, useState } from "react";
import { Text, TextInput, View, StyleSheet } from "react-native";
import { GoPressable } from "@/components/ui/GoPressable";
import {
  PICKUP_STATUS_LABELS,
  pickupLocalWindow,
  type PickupOrder,
  type PickupCommand,
} from "@workspace/api-zod";
import { newPickupId, pickupErrorMessage } from "@/data/pickup";
export function PickupOrderCard({
  order,
  merchant,
  onAction,
  onRepeat,
  onSaveUsual,
  timezone = "UTC",
}: {
  order: PickupOrder;
  merchant: boolean;
  timezone?: string;
  onAction: (command: PickupCommand, key: string) => Promise<void>;
  onRepeat?: () => void | Promise<void>;
  onSaveUsual?: () => void | Promise<void>;
}) {
  const [error, setError] = useState("");
  const [message, setMessage] = useState(""),
    [proposal, setProposal] = useState(false),
    [day, setDay] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [amount, setAmount] = useState("");
  const [lines, setLines] = useState(() =>
    order.lines.map(({ estimateMinor, ...l }) => l),
  );
  const keys = useRef(new Map<string, string>());
  useEffect(() => {
    keys.current.clear();
    setProposal(false);
    setLines(order.lines.map(({ estimateMinor, ...l }) => l));
  }, [order.id, order.revision]);
  const act = (command: PickupCommand) => {
    const signature = JSON.stringify(command);
    let key = keys.current.get(signature);
    if (!key) {
      key = newPickupId();
      keys.current.set(signature, key);
    }
    return onAction(command, key);
  };
  const button = (
    label: string,
    run: () => void | Promise<void>,
    key: string,
  ) => (
    <GoPressable
      testID={"pickup-order-" + key}
      key={key}
      style={s.button}
      onActionError={(e) => setError(pickupErrorMessage(e))}
      onPress={run}
    >
      <Text style={s.text}>{label}</Text>
    </GoPressable>
  );
  const terminal = ["delivered", "rejected", "cancelled"].includes(
    order.status,
  );
  const money = (minor: number | null) =>
    minor === null
      ? "Por confirmar"
      : (minor / 100).toLocaleString("es-ES", {
          style: "currency",
          currency: "EUR",
        });
  if(order.erased)return <View style={s.card} testID="pickup-erased-history"><Text style={s.title}>Historial anonimizado</Text>
    <Text selectable style={s.small}>{order.id}</Text><Text style={s.text}>{PICKUP_STATUS_LABELS[order.status]}</Text>
    <Text style={s.small}>Los datos personales se han eliminado. Este registro no admite cambios.</Text></View>;
  return (
    <View style={s.card}>
      {!!error && (
        <Text accessibilityRole="alert" style={[s.text, { color: "#FCA5A5" }]}>
          {error}
        </Text>
      )}
      <Text accessibilityRole="header" style={s.title}>
        {PICKUP_STATUS_LABELS[order.status]}
      </Text>
      <Text selectable style={s.small}>
        {order.id}
      </Text>
      <Text style={s.text}>
        {new Date(order.window.startsAt).toLocaleString("es-ES", {
          timeZone: timezone,
        })}{" "}
        –{" "}
        {new Date(order.window.endsAt).toLocaleTimeString("es-ES", {
          timeZone: timezone,
          hour: "2-digit",
          minute: "2-digit",
        })}
      </Text>
      {order.lines.map((l) => (
        <Text key={l.id} style={s.text}>
          {l.quantity} {l.unit} · {l.title}
          {l.preparation ? " · " + l.preparation : ""}
        </Text>
      ))}
      <Text style={s.text}>Importe final: {money(order.totalMinor)}</Text>
      <Text style={s.small}>
        Presupuesto máximo: {money(order.maxBudgetMinor)} · Pago en el
        establecimiento
      </Text>
      {!!order.notes && <Text style={s.text}>{order.notes}</Text>}
      {!!order.proposal && (
        <View style={s.proposal}>
          <Text style={s.title}>
            Cambio propuesto · pendiente de tu aceptación
          </Text>
          <Text style={s.text}>{order.proposal.message}</Text>
          {order.proposal.lines.map((l) => (
            <Text key={l.id} style={s.text}>
              {l.quantity} {l.unit} · {l.title}
            </Text>
          ))}
          <Text style={s.text}>
            {new Date(order.proposal.window.startsAt).toLocaleString("es-ES", {
              timeZone: timezone,
            })}{" "}
            –{" "}
            {new Date(order.proposal.window.endsAt).toLocaleTimeString(
              "es-ES",
              { timeZone: timezone, hour: "2-digit", minute: "2-digit" },
            )}
          </Text>
          <Text style={s.text}>
            Importe propuesto: {money(order.proposal.totalMinor)}
          </Text>
          {!merchant && (
            <View style={s.row}>
              {button(
                "Aceptar cambio",
                () =>
                  act({
                    type: "accept_proposal",
                    proposalId: order.proposal!.id,
                  }),
                "accept-proposal",
              )}
              {button(
                "Rechazar cambio",
                () =>
                  act({
                    type: "reject_proposal",
                    proposalId: order.proposal!.id,
                  }),
                "reject-proposal",
              )}
            </View>
          )}
        </View>
      )}
      {!terminal && (
        <>
          {merchant && !order.proposal && (
            <View style={s.row}>
              {order.status === "pending" &&
                button(
                  "Confirmar",
                  () => act({ type: "status", status: "confirmed" }),
                  "confirm",
                )}
              {order.status === "pending" &&
                button(
                  "Rechazar",
                  () => act({ type: "status", status: "rejected", message }),
                  "reject",
                )}
              {order.status === "confirmed" &&
                button(
                  "En preparación",
                  () => act({ type: "status", status: "preparing" }),
                  "prepare",
                )}
              {order.status === "preparing" &&
                button(
                  "Listo para recoger",
                  () => act({ type: "status", status: "ready" }),
                  "ready",
                )}
              {order.status === "ready" &&
                button(
                  "Entregado",
                  () => act({ type: "status", status: "delivered" }),
                  "deliver",
                )}
              {button(
                "Proponer cambios / importe",
                () => setProposal(!proposal),
                "proposal",
              )}
            </View>
          )}
          {proposal && (
            <View style={s.proposal}>
              <Text style={s.small}>
                Los cambios no se aplican hasta que el cliente los acepte. En
                blanco se conserva la franja actual.
              </Text>
              {lines.map((l, i) => (
                <View key={l.id} style={s.row}>
                  <TextInput
                    accessibilityLabel={"Producto propuesto " + (i + 1)}
                    value={l.title}
                    editable={!l.productId}
                    onChangeText={(title) =>
                      setLines(
                        lines.map((v, j) => (j === i ? { ...v, title } : v)),
                      )
                    }
                    style={[s.input, { flex: 1 }]}
                  />
                  <TextInput
                    accessibilityLabel={"Cantidad propuesta " + (i + 1)}
                    keyboardType="decimal-pad"
                    value={l.quantity}
                    onChangeText={(quantity) =>
                      setLines(
                        lines.map((v, j) => (j === i ? { ...v, quantity } : v)),
                      )
                    }
                    style={[s.input, { width: 80 }]}
                  />
                  {button(
                    "No disponible",
                    () => setLines(lines.filter((_, j) => j !== i)),
                    "unavailable-" + l.id,
                  )}
                </View>
              ))}
              {button(
                "Añadir sustitución",
                () =>
                  setLines([
                    ...lines,
                    {
                      id: newPickupId(),
                      title: "",
                      quantity: "1",
                      unit: "unit",
                      approximate: false,
                      preparation: "",
                    },
                  ]),
                "substitute",
              )}
              <TextInput
                accessibilityLabel="Nueva fecha de recogida"
                placeholder="AAAA-MM-DD (opcional)"
                placeholderTextColor="#CBD5E1"
                value={day}
                onChangeText={setDay}
                style={s.input}
              />
              <View style={s.row}>
                <TextInput
                  accessibilityLabel="Nueva hora desde"
                  placeholder="HH:MM"
                  placeholderTextColor="#CBD5E1"
                  value={from}
                  onChangeText={setFrom}
                  style={s.input}
                />
                <TextInput
                  accessibilityLabel="Nueva hora hasta"
                  placeholder="HH:MM"
                  placeholderTextColor="#CBD5E1"
                  value={to}
                  onChangeText={setTo}
                  style={s.input}
                />
              </View>
              <TextInput
                accessibilityLabel="Importe final propuesto en euros"
                placeholder="Importe (opcional)"
                placeholderTextColor="#CBD5E1"
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={setAmount}
                style={s.input}
              />
              {button(
                "Enviar propuesta",
                () => {
                  const input = amount.trim().replace(",", ".");
                  if (input && !/^\d{1,6}(?:\.\d{1,2})?$/.test(input))
                    return Promise.reject(
                      Error("Revisa el importe propuesto."),
                    );
                  // The request key includes this proposal ID and is stable after a failed response.
                  const signature = JSON.stringify([
                    lines,
                    day,
                    from,
                    to,
                    input,
                    message,
                  ]);
                  let proposalId = keys.current.get("proposal:" + signature);
                  if (!proposalId) {
                    proposalId = newPickupId();
                    keys.current.set("proposal:" + signature, proposalId);
                  }
                  return act({
                    type: "propose",
                    proposalId,
                    lines,
                    window:
                      day || from || to
                        ? pickupLocalWindow(day, from, to, timezone)
                        : order.window,
                    totalMinor: input
                      ? Math.round(Number(input) * 100)
                      : order.totalMinor,
                    message,
                  });
                },
                "send-proposal",
              )}
            </View>
          )}
          <TextInput
            accessibilityLabel="Mensaje del encargo"
            placeholder="Consulta, preparación o falta de existencias"
            placeholderTextColor="#CBD5E1"
            value={message}
            onChangeText={setMessage}
            multiline
            style={s.input}
          />
          <View style={s.row}>
            {button(
              "Enviar mensaje",
              () => act({ type: "message", message }),
              "message",
            )}
            {["pending", "confirmed"].includes(order.status) &&
              button(
                "Cancelar encargo",
                () =>
                  new Promise<void>((resolve) => {
                    const { Alert } = require("react-native");
                    Alert.alert(
                      "Cancelar encargo",
                      "¿Quieres cancelar este encargo?",
                      [
                        { text: "Volver", style: "cancel", onPress: resolve },
                        {
                          text: "Cancelar encargo",
                          style: "destructive",
                          onPress: () => {
                            void act({
                              type: "status",
                              status: "cancelled",
                            }).finally(resolve);
                          },
                        },
                      ],
                      { cancelable: true, onDismiss: resolve },
                    );
                  }),
                "cancel",
              )}
          </View>
        </>
      )}
      {order.history
        .filter((e) => !!e.message)
        .map((e) => (
          <Text key={e.revision} style={s.small}>
            {e.actorId === order.customerId ? "Cliente" : "Comercio"} ·{" "}
            {e.message}
          </Text>
        ))}
      {!merchant && (
        <View style={s.row}>
          {onSaveUsual &&
            button("Guardar pedido habitual", onSaveUsual, "usual")}
          {onRepeat && button("Repetir pedido", onRepeat, "repeat")}
        </View>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    borderColor: "#6FA186",
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  title: { color: "#FFF", fontSize: 18, fontWeight: "700" },
  text: { color: "#FFF", fontSize: 16 },
  small: { color: "#CBD5E1", fontSize: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: {
    minHeight: 48,
    padding: 10,
    borderRadius: 12,
    borderColor: "#9AC6AA",
    borderWidth: 1,
    justifyContent: "center",
  },
  input: {
    padding: 10,
    borderRadius: 10,
    borderColor: "#CBD5E1",
    borderWidth: 1,
    fontSize: 16,
    color: "#FFF",
    minHeight: 48,
  },
  proposal: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#253A35",
    gap: 8,
  },
});
