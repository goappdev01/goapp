import React, { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { instructionReviewResultSchema, type InstructionReview } from "@workspace/api-zod";
import { GoPressable } from "@/components/ui/GoPressable";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { getAdminAccess } from "@/data/adminAccess";
import { captureAuthIdentity, isAuthIdentityCurrent } from "@/lib/authSession";
import { centralAssistantApi } from "@/lib/centralAssistant";
import { onSessionChanged } from "@/lib/sessionEvents";

type Props = { owner: string; instructions: string };
type Preview = { source: string; result: InstructionReview };

export function BoardInstructionReview(props: Props) {
  const admin = useAdminAccess();
  if (!admin.allowed || admin.checking || admin.userId !== props.owner) return null;
  return <AuthorizedReview key={props.owner} {...props} />;
}

function AuthorizedReview({ owner, instructions }: Props) {
  const [preview, setPreview] = useState<Preview>();
  const [status, setStatus] = useState("");
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const currentSource = useRef(instructions);
  currentSource.current = instructions;
  const result = preview?.source === instructions ? preview.result : undefined;
  const active = (epoch: number) => epoch === revision.current && currentSource.current === instructions
    && AppState.currentState === "active";

  useEffect(() => {
    const invalidate = () => {
      revision.current++;
      request.current?.abort();
      request.current = null;
    };
    const off = onSessionChanged(() => { invalidate(); setPreview(undefined); setStatus(""); });
    return () => { off(); invalidate(); };
  }, [instructions]);

  async function review() {
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    const epoch = ++revision.current;
    setPreview(undefined);
    setStatus("");
    try {
      const response = await centralAssistantApi<unknown>(owner, "/instructions/review", { instructions }, controller.signal);
      const next = instructionReviewResultSchema.parse(response);
      if (next.charactersSaved !== instructions.length - next.instructions.length) throw Error("Respuesta inválida");
      if (active(epoch)) setPreview({ source: instructions, result: next });
    } catch (error) {
      if (active(epoch)) setStatus(error instanceof Error && "status" in error && error.status === 503
        ? "La revisión de instrucciones no está habilitada."
        : "No se pudo revisar esta versión. Comprueba el acceso y vuelve a intentarlo.");
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  async function copy() {
    if (!result?.instructions.trim() || result.privacyReview === "credential") return;
    const epoch = revision.current;
    setStatus("");
    try {
      const identity = await captureAuthIdentity();
      const access = await getAdminAccess();
      if (!identity || identity.userId !== owner || access.userId !== owner || !access.allowed
        || !await isAuthIdentityCurrent(identity)) throw Error("Acceso no disponible");
      if (!active(epoch)) return;
      if (!await Clipboard.setStringAsync(result.instructions)) throw Error("No se pudo copiar");
      if (active(epoch)) setStatus("Versión revisada copiada al portapapeles.");
    } catch {
      if (active(epoch)) setStatus("No se pudo copiar la versión revisada. Comprueba el acceso y vuelve a intentarlo.");
    }
  }

  return <View style={styles.group}>
    <GoPressable accessibilityRole="button" onPress={review} disabled={!instructions.trim()} style={styles.button}>
      <Text style={styles.text}>Revisar instrucciones para copiar</Text>
    </GoPressable>
    {result && <>
      <Text accessibilityLiveRegion="polite" style={styles.detail}>{result.removed
        ? `${result.charactersSaved} caracteres menos. Revisa el resultado antes de copiar.`
        : "Se conserva el texto completo. Revísalo antes de copiar."}</Text>
      {!!result.instructions.trim() && <Text selectable={result.privacyReview !== "credential"} style={styles.text}>{result.instructions}</Text>}
      {result.privacyReview === "credential" && <Text accessibilityRole="alert" style={styles.detail}>
        El texto podría contener una credencial. Sustituye el valor por una referencia a su variable de entorno en una nueva versión.
      </Text>}
      {result.privacyReview === "contact" && <Text accessibilityRole="alert" style={styles.detail}>
        Revisa que los datos de contacto sean necesarios y estén autorizados para el destinatario.
      </Text>}
      {!result.instructions.trim() && <Text style={styles.detail}>Esta versión no contiene instrucciones operativas.</Text>}
      {!!result.instructions.trim() && result.privacyReview !== "credential" &&
        <GoPressable accessibilityRole="button" onPress={copy} style={styles.button}>
          <Text style={styles.text}>{result.privacyReview === "contact" ? "Confirmar revisión y copiar" : "Copiar texto revisado"}</Text>
        </GoPressable>}
    </>}
    {!!status && <Text accessibilityLiveRegion="polite" style={styles.detail}>{status}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  button: { minHeight: 44, padding: 12, borderWidth: 1, borderColor: "#5b6b86", borderRadius: 12 },
  text: { color: "#fff" },
  detail: { color: "#ffe0a5" },
});
