import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, StyleSheet, Text, View } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { CameraView, useCameraPermissions } from "expo-camera";
import { DeviceMotion, type DeviceMotionMeasurement } from "expo-sensors";
import * as ImageManipulator from "expo-image-manipulator";
import * as Speech from "expo-speech";
import * as FileSystem from "expo-file-system/legacy";
import { toByteArray } from "base64-js";
import { decode } from "jpeg-js";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { angularCell, assessFrame, assessMotion, GUIDE_BANDS, GUIDE_SECTORS, imageChange,
  nextGuideHint, type GuideCell } from "./captureGuideCore";

type Props = { visible: boolean; onClose: () => void;
  onVideo: (uri: string, durationSeconds: number) => Promise<void> };
const emptyCells = () => Array<GuideCell>(GUIDE_BANDS * GUIDE_SECTORS).fill("pending");
const guideError = (reason: "dark" | "bright" | "blur" | null) => reason === "dark"
  ? "Falta luz. Enciende una lámpara y evita las zonas oscuras."
  : reason === "bright" ? "Hay demasiada luz directa. Evita apuntar a la ventana."
    : "La imagen está poco definida. Detente un momento y vuelve a comprobar.";

/** Local capture guide. It samples stills and motion, never claims to reconstruct geometry. */
export function GuidedRoomCapture({ visible, onClose, onVideo }: Props) {
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [motionAllowed, setMotionAllowed] = useState(false);
  const [ready, setReady] = useState(false);
  const [cells, setCells] = useState<GuideCell[]>(emptyCells);
  const [hint, setHint] = useState("Mueve el móvil despacio por la estancia. GO comprobará imágenes reales.");
  const [voice, setVoice] = useState(false);
  const [checking, setChecking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingStats, setRecordingStats] = useState({ seconds: 0, bytes: 0 });
  const [recordingImageSamples, setRecordingImageSamples] = useState(0);
  const [motionGuidance, setMotionGuidance] = useState<"stable" | "moving" | "unavailable">("unavailable");
  const [stableMilliseconds, setStableMilliseconds] = useState(0);
  const [observedDirections, setObservedDirections] = useState<number[]>([]);
  const [cameraMode, setCameraMode] = useState<"picture" | "video">("picture");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [activeCell, setActiveCell] = useState<number | null>(null);
  const pose = useRef<DeviceMotionMeasurement | null>(null);
  const origin = useRef<{ yaw: number; pitch: number } | null>(null);
  const last = useRef<{ signature: number[]; yaw: number; cell: number } | null>(null);
  const inFlight = useRef(false);
  const startedAt = useRef(0);
  const recordingActive = useRef(false);
  const stableSince = useRef<number | null>(null);
  const stableCell = useRef<number | null>(null);
  const spokenMotion = useRef<string>("");
  const pendingRecording = useRef(false);
  const latestHint = useRef("");

  const announce = (message: string) => {
    setHint(message);
    if (voice && message !== latestHint.current) {
      void Speech.stop().then(() => Speech.speak(message, { language: "es-ES", rate: 0.96 }))
        .catch(() => {});
    }
    latestHint.current = message;
  };

  useEffect(() => {
    if (!visible || !motionAllowed) return;
    DeviceMotion.setUpdateInterval(150);
    const subscription = DeviceMotion.addListener(value => {
      pose.current = value;
      if (!origin.current && Number.isFinite(value.rotation.alpha) && Number.isFinite(value.rotation.beta))
        origin.current = { yaw: value.rotation.alpha, pitch: value.rotation.beta };
      if (!origin.current || !Number.isFinite(value.rotation.alpha) || !Number.isFinite(value.rotation.beta)) {
        setMotionGuidance("unavailable"); return;
      }
      const cell = angularCell(value.rotation.alpha, value.rotation.beta, origin.current.yaw, origin.current.pitch);
      setActiveCell(cell);
      const motion = assessMotion(value.rotationRate, value.acceleration);
      setMotionGuidance(motion);
      if (!recordingActive.current) return;
      if (motion !== "stable") {
        stableSince.current = null; stableCell.current = null; setStableMilliseconds(0);
      } else {
        const now = Date.now();
        if (stableSince.current === null || stableCell.current !== cell) {
          stableSince.current = now; stableCell.current = cell;
        }
        const held = now - stableSince.current;
        setStableMilliseconds(held);
        if (held >= 1_000) setObservedDirections(previous => previous.includes(cell) ? previous : [...previous, cell]);
      }
      if (voice && motion !== "stable" && spokenMotion.current !== motion) {
        announce(motion === "moving" ? "Más despacio y camina alrededor de la estancia."
          : "No se puede medir el movimiento ahora.");
        spokenMotion.current = motion;
      } else if (voice && motion === "stable" && spokenMotion.current !== "stable") {
        announce("Movimiento estable. Mantén esta vista un segundo."); spokenMotion.current = "stable";
      }
    });
    return () => subscription.remove();
  }, [visible, motionAllowed, voice]);

  useEffect(() => {
    if (visible) return;
    void Speech.stop().catch(() => {});
    pose.current = null; origin.current = null; last.current = null; inFlight.current = false;
    setCells(emptyCells()); setActiveCell(null); setReady(false); setMotionAllowed(false);
    setChecking(false); setRecording(false); setSaving(false); setError("");
    recordingActive.current = false; stableSince.current = null; stableCell.current = null;
    setRecordingStats({ seconds: 0, bytes: 0 }); setRecordingImageSamples(0);
    setMotionGuidance("unavailable");
    setStableMilliseconds(0); setObservedDirections([]); spokenMotion.current = "";
    setCameraMode("picture"); pendingRecording.current = false;
  }, [visible]);

  const begin = async () => {
    setError("");
    if (Platform.OS === "web") { setError("La captura guiada requiere la cámara del dispositivo."); return; }
    const cameraPermission = permission?.granted ? permission : await requestPermission();
    if (!cameraPermission?.granted) { setError("Permite el acceso a la cámara para revisar la estancia."); return; }
    if (!await DeviceMotion.isAvailableAsync()) {
      setError("Este dispositivo no ofrece datos de orientación para guiar la captura."); return;
    }
    const sensorPermission = await DeviceMotion.requestPermissionsAsync();
    if (!sensorPermission.granted) {
      setError("Permite el acceso al movimiento del dispositivo para guiar la captura."); return;
    }
    setMotionAllowed(true);
    announce("Apunta al centro de una pared y gira despacio. GO comprobará la vista.");
  };

  const checkView = async (duringRecording = false) => {
    if (inFlight.current || !ready || !camera.current || !pose.current || !origin.current
      || (recording && !duringRecording) || (duringRecording && !recording)) return;
    inFlight.current = true; setChecking(true); setError("");
    let temporaryPhoto: string | null = null, scaledPhoto: string | null = null;
    try {
      const current = pose.current;
      if (assessMotion(current.rotationRate, current.acceleration) !== "stable") {
        announce("Reduce la velocidad y mantén el móvil estable."); return;
      }
      const cell = angularCell(current.rotation.alpha, current.rotation.beta,
        origin.current.yaw, origin.current.pitch);
      const picture = await camera.current.takePictureAsync({ quality: 0.86, skipProcessing: false });
      if (!picture?.uri) throw Error("No se pudo obtener la imagen de comprobación.");
      temporaryPhoto = picture.uri;
      const scaled = await ImageManipulator.manipulateAsync(picture.uri,
        [{ resize: { width: 256 } }], { base64: true, compress: 0.85,
          format: ImageManipulator.SaveFormat.JPEG });
      scaledPhoto = scaled.uri;
      if (!scaled.base64) throw Error("No se pudo analizar la imagen de comprobación.");
      const pixels = decode(toByteArray(scaled.base64), { useTArray: true });
      const quality = assessFrame({ width: pixels.width, height: pixels.height, data: pixels.data });
      if (!quality.valid) {
        setCells(previous => previous.map((state, index) => index === cell && state !== "validated"
          ? "insufficient" : state));
        announce(guideError(quality.reason)); return;
      }
      const previous = last.current;
      const angularGap = previous ? Math.abs(Math.atan2(Math.sin(current.rotation.alpha - previous.yaw),
        Math.cos(current.rotation.alpha - previous.yaw))) : Infinity;
      const visualChange = previous ? imageChange(previous.signature, quality.signature) : 1;
      // These are measured overlap hints, not proof of geometric correspondence.
      const overlaps = !!previous && angularGap < Math.PI / 4 && visualChange > 0.015
        && visualChange < 0.36 && previous.cell !== cell;
      setRecordingImageSamples(count => count + (duringRecording ? 1 : 0));
      setCells(states => states.map((state, index) => {
        if (index === cell) return overlaps ? "validated" : "insufficient";
        if (overlaps && index === previous!.cell) return "validated";
        return state;
      }));
      last.current = { signature: quality.signature, yaw: current.rotation.alpha, cell };
      announce(overlaps ? "Vista nítida y con continuidad visual estimada. Avanza lateralmente y revisa otra zona."
        : visualChange <= 0.015 && previous
          ? "La vista casi no ha cambiado. Acércate a otra zona o desplázate de lado."
          : "Vista nítida. Gira un poco menos y comprueba otra perspectiva para revisar continuidad.");
    } catch (cause) {
      setError(duringRecording
        ? "No se pudo analizar una imagen en directo. La grabación sigue, pero esta vista queda sin validar."
        : cause instanceof Error ? cause.message : "No se pudo comprobar esta vista.");
    } finally {
      if (temporaryPhoto) await FileSystem.deleteAsync(temporaryPhoto, { idempotent: true }).catch(() => {});
      if (scaledPhoto) await FileSystem.deleteAsync(scaledPhoto, { idempotent: true }).catch(() => {});
      inFlight.current = false; setChecking(false);
    }
  };

  useEffect(() => {
    if (!visible || !motionAllowed || !ready || saving) return;
    const timer = setInterval(() => {
      if (activeCell !== null && cells[activeCell] !== "validated" && !inFlight.current)
        void checkView(recording);
    }, recording ? 5_000 : 3_000);
    return () => clearInterval(timer);
  }, [visible, motionAllowed, ready, recording, saving, activeCell, cells]);

  const runVideo = async () => {
    if (!camera.current || !pendingRecording.current) return;
    pendingRecording.current = false; startedAt.current = Date.now();
    recordingActive.current = true; stableSince.current = null; stableCell.current = null;
    setRecordingStats({ seconds: 0, bytes: 0 }); setRecordingImageSamples(0);
    setStableMilliseconds(0); setObservedDirections([]); last.current = null; setCells(emptyCells());
    try {
      const result = await camera.current.recordAsync({ maxDuration: 180, maxFileSize: 120_000_000,
        progressUpdateInterval: 0.5 });
      recordingActive.current = false;
      if (!result?.uri) throw Error("La grabación se interrumpió. Puedes volver a intentarlo.");
      setSaving(true);
      await onVideo(result.uri, Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)));
      announce("Vídeo guardado en GO privado. Revísalo antes de autorizar una reconstrucción.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el vídeo."); }
    finally { recordingActive.current = false; setRecording(false); setSaving(false); setReady(false);
      setCameraMode("picture"); }
  };

  const startVideo = () => {
    if (!camera.current || recording || saving || !ready) return;
    setError(""); setRecording(true); setReady(false); pendingRecording.current = true;
    announce("Camina despacio alrededor de la estancia. Mantén paredes y muebles solapados entre vistas.");
    setCameraMode("video");
  };

  const validated = cells.filter(cell => cell === "validated").length;
  useEffect(() => {
    if (visible && validated === cells.length)
      announce("Las vistas de referencia han pasado las comprobaciones. Puedes grabar; no se han verificado todas las superficies.");
  }, [visible, validated, cells.length]);
  return <Modal visible={visible} animationType="slide" onRequestClose={() => {
    if (!recording && !saving) onClose();
  }}>
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {motionAllowed && permission?.granted ? <CameraView key={cameraMode} ref={camera} style={StyleSheet.absoluteFill}
        facing="back" mode={cameraMode} mute onCameraReady={() => {
          setReady(true);
          if (cameraMode === "video") void runVideo();
        }}
        onMountError={() => {
          pendingRecording.current = false; setRecording(false); setSaving(false);
          recordingActive.current = false;
          setError("La cámara no se pudo abrir. Cierra y vuelve a entrar.");
        }} onRecordingProgress={event => setRecordingStats({ seconds: event.duration, bytes: event.fileSize })} /> : null}
      <View style={styles.top}>
        <Text style={styles.title}>Captura guiada</Text>
        <Pressable accessibilityRole="button" disabled={recording || saving} onPress={onClose}
          style={styles.topButton}><Text style={styles.topText}>Cerrar</Text></Pressable>
      </View>
      <View style={styles.spacer} />
      <View style={styles.panel}>
        <Text accessibilityLiveRegion="polite" style={styles.hint}>{hint}</Text>
        <Text style={styles.caption}>{recording
          ? `Muestras visuales capturadas durante el vídeo · ${recordingImageSamples} · vistas con continuidad visual estimada ${validated}/${cells.length}`
          : `Vistas de referencia medidas · ${validated}/${cells.length}. No es una cobertura de superficies.`}</Text>
        {recording && checking && <View style={styles.checking}>
          <ActivityIndicator size="small" color="#d8e6f4" />
          <Text style={styles.caption}>Analizando una imagen actual…</Text>
        </View>}
        {Array.from({ length: GUIDE_BANDS }, (_, band) => <View key={band} style={styles.cells}>
          {cells.slice(band * GUIDE_SECTORS, (band + 1) * GUIDE_SECTORS).map((state, sector) => {
            const index = band * GUIDE_SECTORS + sector;
            return <View key={index} accessibilityLabel={`Vista ${index + 1}: ${state === "validated"
              ? "comprobada" : state === "insufficient" ? "insuficiente" : "pendiente"}`}
              style={[styles.cell, state === "validated" ? styles.green : state === "insufficient"
                ? styles.yellow : styles.red, activeCell === index && styles.active]} />;
          })}
        </View>)}
        <Text style={styles.caption}>{nextGuideHint(cells)}</Text>
        {recording && <>
          <View style={[styles.motionStatus, motionGuidance === "stable" && stableMilliseconds >= 1_000
            ? styles.motionStable : motionGuidance === "moving" ? styles.motionSlow : styles.motionUnknown]}>
            <View style={[styles.statusDot, motionGuidance === "stable" && stableMilliseconds >= 1_000
              ? styles.statusGreen : motionGuidance === "moving" ? styles.statusYellow : styles.statusRed]} />
            <Text style={styles.motionText}>{motionGuidance === "moving" ? "Más despacio · movimiento alto"
              : motionGuidance === "stable" && stableMilliseconds >= 1_000
                ? `Movimiento estable · ${Math.floor(stableMilliseconds / 100) / 10} s`
                : motionGuidance === "stable" ? `Mantén la vista ${Math.max(0, 1 - stableMilliseconds / 1_000).toFixed(1)} s`
                  : "Movimiento sin medir"}</Text>
          </View>
          <Text style={styles.caption}>{activeCell === null ? "Orientación pendiente"
            : `Vista de orientación ${activeCell + 1}/${cells.length} · vistas observadas ${observedDirections.length}/${cells.length}`}
            {" · La orientación no confirma cobertura espacial."}</Text>
          <Text style={styles.caption}>{`Grabando ${Math.floor(recordingStats.seconds)} s · ${(recordingStats.bytes / 1_000_000).toFixed(1)} MB`}</Text>
        </>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {!motionAllowed ? <Pressable accessibilityRole="button" onPress={begin} style={styles.action}>
          <Text style={styles.actionText}>Iniciar guía</Text></Pressable> : <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => setVoice(value => !value)} style={styles.secondary}>
            <Text style={styles.actionText}>{voice ? "Voz activada" : "Activar voz"}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={!ready || checking || recording || saving}
            onPress={() => checkView(false)} style={styles.action}>
            <Text style={styles.actionText}>{checking ? "Comprobando…" : "Comprobar vista"}</Text></Pressable>
        </View>}
        {motionAllowed && <Pressable accessibilityRole="button" disabled={!ready || checking || saving}
          onPress={() => recording ? camera.current?.stopRecording() : startVideo()} style={styles.action}>
          {saving && <ActivityIndicator color="#fff" />}
          <Text style={styles.actionText}>{saving ? "Guardando en GO…" : recording
            ? "Terminar grabación" : "Grabar vídeo privado"}</Text></Pressable>}
        <Text style={styles.caption}>Durante el vídeo se mide el movimiento y se analizan imágenes reales cada cinco segundos. La continuidad es una estimación visual; la cobertura de cada superficie requiere revisión.</Text>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#12223a" },
  top: { paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: "#fff", fontSize: 23, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5 },
  topButton: { backgroundColor: "#e8eef5", minHeight: 44, paddingHorizontal: 15,
    alignItems: "center", justifyContent: "center", borderRadius: 12 },
  topText: { color: "#172d51", fontWeight: "700" },
  spacer: { flex: 1 },
  panel: { padding: 16, margin: 12, marginBottom: 8, gap: 9, backgroundColor: "rgba(9,24,44,0.93)",
    borderRadius: 16 },
  checking: { minHeight: 28, flexDirection: "row", alignItems: "center", gap: 8 },
  hint: { color: "#fff", fontSize: 17, fontWeight: "700", lineHeight: 23 },
  caption: { color: "#d8e6f4", fontSize: 12, lineHeight: 17 },
  cells: { flexDirection: "row", gap: 3 },
  cell: { flex: 1, height: 12, borderRadius: 4 },
  red: { backgroundColor: "#c84755" }, yellow: { backgroundColor: "#edba44" },
  green: { backgroundColor: "#39ae74" }, active: { borderWidth: 2, borderColor: "#fff" },
  motionStatus: { minHeight: 36, borderRadius: 10, paddingHorizontal: 10, flexDirection: "row",
    alignItems: "center", gap: 8 },
  motionStable: { backgroundColor: "rgba(24,118,74,0.58)" },
  motionSlow: { backgroundColor: "rgba(170,116,8,0.58)" },
  motionUnknown: { backgroundColor: "rgba(145,42,52,0.58)" },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusGreen: { backgroundColor: "#39ae74" },
  statusYellow: { backgroundColor: "#edba44" },
  statusRed: { backgroundColor: "#c84755" },
  motionText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  error: { color: "#ffb4bc", fontSize: 13 },
  actions: { flexDirection: "row", gap: 8 },
  action: { flexGrow: 1, minHeight: 48, borderRadius: 11, backgroundColor: "#087def",
    paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  secondary: { minHeight: 48, borderRadius: 11, backgroundColor: "#31506f",
    paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  actionText: { color: "#fff", fontSize: 14, fontWeight: "700" },
});
