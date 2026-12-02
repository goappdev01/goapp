import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { useNavigation } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { DeviceMotion, DeviceMotionOrientation, type DeviceMotionMeasurement } from "expo-sensors";
import * as ImageManipulator from "expo-image-manipulator";
import * as Speech from "expo-speech";
import * as FileSystem from "expo-file-system/legacy";
import { Feather } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toByteArray } from "base64-js";
import { decode } from "jpeg-js";
import { angularCell, assessFrame, assessMotion, classifyGuideSample, GUIDE_SECTORS,
  type GuideCell } from "./captureGuideCore";

type Props = { visible: boolean; onClose: () => void;
  onVideo: (uri: string, durationSeconds: number) => Promise<void> };
const emptyCells = () => Array<GuideCell>(GUIDE_SECTORS).fill("pending");
const guideError = (reason: "dark" | "bright" | "blur" | null) => reason === "dark"
  ? "Falta luz. Enciende una lámpara y evita las zonas oscuras."
  : reason === "bright" ? "Evita apuntar directamente a una ventana."
    : "La imagen está poco definida. Detente un momento y vuelve a mostrar esta zona.";
const cameraOrientation = (value: DeviceMotionMeasurement | null) =>
  value?.orientation === DeviceMotionOrientation.LeftLandscape
    || value?.orientation === DeviceMotionOrientation.RightLandscape;

function GuideRing({ cells, active, muted = false, size = 132 }: {
  cells: GuideCell[]; active: number | null; muted?: boolean; size?: number;
}) {
  const color: Record<GuideCell, string> = {
    pending: "rgba(255,255,255,0.42)", insufficient: "#f1bc45",
    validated: "#43c783", failed: "#ed5361",
  };
  const arc = (index: number) => {
    const start = (-90 + index * 30 + 4) * Math.PI / 180;
    const end = (-90 + (index + 1) * 30 - 4) * Math.PI / 180;
    const point = (angle: number) => ({ x: 60 + 48 * Math.cos(angle), y: 60 + 48 * Math.sin(angle) });
    const a = point(start), b = point(end);
    return `M ${a.x} ${a.y} A 48 48 0 0 1 ${b.x} ${b.y}`;
  };
  return <Svg width={size} height={size} viewBox="0 0 120 120" accessibilityLabel="Indicador de vistas">
    {cells.map((state, index) => <Path key={index} d={arc(index)} fill="none"
      stroke={active === index ? "#55b6ff" : muted ? "rgba(255,255,255,0.38)" : color[state]}
      strokeWidth={active === index ? 8 : 6} strokeLinecap="round" />)}
    <Path d="M60 2v8" stroke="rgba(255,255,255,0.75)" strokeWidth={2} strokeLinecap="round" />
  </Svg>;
}

/** Local capture guide. The camera stays visible; color marks checked views, never room coverage. */
export function GuidedRoomCapture({ visible, onClose, onVideo }: Props) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const navigation = useNavigation();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraActive, setCameraActive] = useState(false);
  const [motionAllowed, setMotionAllowed] = useState(false);
  const [ready, setReady] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [cells, setCells] = useState<GuideCell[]>(emptyCells);
  const cellsRef = useRef<GuideCell[]>(emptyCells());
  const [hint, setHint] = useState("Pon el móvil en horizontal para grabar el vídeo.");
  const [voice, setVoice] = useState(true);
  const [checking, setChecking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [startingVideo, setStartingVideo] = useState(false);
  const [stoppingVideo, setStoppingVideo] = useState(false);
  const [recordingStats, setRecordingStats] = useState({ seconds: 0, bytes: 0 });
  const recordingStatsRef = useRef({ seconds: 0, bytes: 0 });
  const [cameraMode, setCameraMode] = useState<"picture" | "video">("picture");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [activeCell, setActiveCell] = useState<number | null>(null);
  const [motionGuidance, setMotionGuidance] = useState<"stable" | "moving" | "unavailable">("unavailable");
  const pose = useRef<DeviceMotionMeasurement | null>(null);
  const origin = useRef<{ yaw: number; pitch: number } | null>(null);
  const inFlight = useRef(false);
  const startedAt = useRef(0);
  const recordingActive = useRef(false);
  const pendingRecording = useRef(false);
  const latestHint = useRef("");

  const announce = (message: string) => {
    if (latestHint.current === message) return;
    latestHint.current = message;
    setHint(message);
    if (voice) {
      void Speech.stop().then(() => Speech.speak(message, { language: "es-ES", rate: 0.96 }))
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (!visible) return;
    navigation.setOptions({ orientation: "all" });
    return () => navigation.setOptions({ orientation: "portrait" });
  }, [visible, navigation]);

  useEffect(() => {
    if (!visible || !motionAllowed) return;
    DeviceMotion.setUpdateInterval(180);
    const subscription = DeviceMotion.addListener(value => {
      pose.current = value;
      const horizontal = cameraOrientation(value);
      setLandscape(horizontal);
      if (!origin.current && Number.isFinite(value.rotation.alpha) && Number.isFinite(value.rotation.beta))
        origin.current = { yaw: value.rotation.alpha, pitch: value.rotation.beta };
      if (!origin.current || !Number.isFinite(value.rotation.alpha) || !Number.isFinite(value.rotation.beta)) {
        setMotionGuidance("unavailable"); return;
      }
      const sector = angularCell(value.rotation.alpha, value.rotation.beta, origin.current.yaw, origin.current.pitch)
        % GUIDE_SECTORS;
      setActiveCell(sector);
      const motion = assessMotion(value.rotationRate, value.acceleration);
      setMotionGuidance(motion);
      if (!recordingActive.current) {
        if (!horizontal) announce("Gira el móvil a horizontal para empezar.");
        else if (motion === "moving") announce("Más despacio. Camina alrededor de la estancia; no gires desde un solo punto.");
        else if (cellsRef.current.some(cell => cell !== "validated"))
          announce("Sigue la marca azul y camina despacio alrededor de la estancia.");
        return;
      }
      if (motion === "moving") announce("Más despacio y camina alrededor de la estancia.");
      else if (motion === "stable") announce("Movimiento estable. Avanza alrededor de la habitación y muestra sus esquinas.");
    });
    return () => subscription.remove();
  }, [visible, motionAllowed, voice]);

  useEffect(() => {
    if (visible) return;
    void Speech.stop().catch(() => {});
    pose.current = null; origin.current = null; inFlight.current = false;
    cellsRef.current = emptyCells(); setCells(cellsRef.current); setActiveCell(null);
    setCameraActive(false); setMotionAllowed(false); setReady(false); setLandscape(false);
    setChecking(false); setRecording(false); setStartingVideo(false); setStoppingVideo(false);
    setSaving(false); setError(""); recordingActive.current = false; pendingRecording.current = false;
    setRecordingStats({ seconds: 0, bytes: 0 }); recordingStatsRef.current = { seconds: 0, bytes: 0 };
    setMotionGuidance("unavailable"); latestHint.current = "";
  }, [visible]);

  const begin = async () => {
    setError(""); setStartingVideo(true);
    try {
      if (Platform.OS === "web") throw Error("Abre la captura guiada desde Expo Go en un dispositivo móvil.");
      const cameraPermission = permission?.granted ? permission : await requestPermission();
      if (!cameraPermission?.granted) throw Error("Permite el acceso a la cámara para grabar la estancia.");
      let sensorReady = false;
      try {
        if (await DeviceMotion.isAvailableAsync()) {
          const sensorPermission = await DeviceMotion.requestPermissionsAsync();
          sensorReady = sensorPermission.granted;
        }
      } catch { sensorReady = false; }
      setMotionAllowed(sensorReady);
      setCameraActive(true);
      if (!sensorReady) announce("La orientación no está disponible. GO revisará las imágenes al terminar; puedes grabar.");
      else announce("Pon el móvil en horizontal y camina despacio alrededor de la estancia.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo preparar la cámara.");
    } finally {
      setStartingVideo(false);
    }
  };

  const setCellStates = (update: (previous: GuideCell[]) => GuideCell[]) => {
    const next = update(cellsRef.current);
    cellsRef.current = next;
    setCells(next);
  };

  const checkView = async () => {
    if (inFlight.current || !ready || !camera.current || !pose.current || !origin.current || recording
      || startingVideo || saving || !motionAllowed || cameraModeRef.current !== "picture") return;
    inFlight.current = true; setChecking(true); setError("");
    let temporaryPhoto: string | null = null, scaledPhoto: string | null = null;
    try {
      const current = pose.current;
      const sector = angularCell(current.rotation.alpha, current.rotation.beta,
        origin.current.yaw, origin.current.pitch) % GUIDE_SECTORS;
      const motion = assessMotion(current.rotationRate, current.acceleration);
      if (motion !== "stable") {
        setCellStates(previous => previous.map((state, index) => index === sector
          ? "insufficient" : state));
        announce("Mantén el móvil un momento y vuelve a mostrar esta dirección."); return;
      }
      const picture = await camera.current.takePictureAsync({ quality: 0.84, skipProcessing: false,
        shutterSound: false });
      if (!picture?.uri) throw Error("No se obtuvo una imagen de comprobación.");
      temporaryPhoto = picture.uri;
      const scaled = await ImageManipulator.manipulateAsync(picture.uri,
        [{ resize: { width: 256 } }], { base64: true, compress: 0.82,
          format: ImageManipulator.SaveFormat.JPEG });
      scaledPhoto = scaled.uri;
      if (!scaled.base64) throw Error("No se pudo analizar la imagen de comprobación.");
      const pixels = decode(toByteArray(scaled.base64), { useTArray: true });
      const quality = assessFrame({ width: pixels.width, height: pixels.height, data: pixels.data });
      const state = classifyGuideSample(quality, motion);
      setCellStates(previous => previous.map((currentState, index) => index === sector ? state : currentState));
      if (state === "failed") announce(guideError(quality.reason));
      else announce("Luz y detalle comprobados en esta vista. Camina hacia la siguiente marca.");
    } catch {
      // A missed live still is not a failed video. The actual recorded clip is reviewed before reconstruction.
      setError("Esta vista no se pudo comprobar en directo. La grabación sigue disponible para revisar.");
    } finally {
      if (temporaryPhoto) await FileSystem.deleteAsync(temporaryPhoto, { idempotent: true }).catch(() => {});
      if (scaledPhoto) await FileSystem.deleteAsync(scaledPhoto, { idempotent: true }).catch(() => {});
      inFlight.current = false; setChecking(false);
    }
  };

  const cameraModeRef = useRef<"picture" | "video">("picture");
  const setMode = (mode: "picture" | "video") => { cameraModeRef.current = mode; setCameraMode(mode); };

  useEffect(() => {
    if (!visible || !cameraActive || !motionAllowed || !ready || recording || startingVideo || saving) return;
    const timer = setInterval(() => { if (!inFlight.current) void checkView(); }, 3_500);
    return () => clearInterval(timer);
  }, [visible, cameraActive, motionAllowed, ready, recording, startingVideo, saving, activeCell]);

  const runVideo = async () => {
    if (!camera.current || !pendingRecording.current || recordingActive.current) return;
    pendingRecording.current = false;
    startedAt.current = Date.now();
    recordingActive.current = true;
    setStartingVideo(false); setRecording(true); setStoppingVideo(false);
    recordingStatsRef.current = { seconds: 0, bytes: 0 };
    setRecordingStats(recordingStatsRef.current);
    cellsRef.current = emptyCells(); setCells(cellsRef.current);
    try {
      const result = await camera.current.recordAsync({ maxDuration: 180, maxFileSize: 120_000_000,
        progressUpdateInterval: 0.5 });
      recordingActive.current = false;
      if (!result?.uri) throw Error("La grabación se interrumpió. Puedes volver a intentarlo.");
      setSaving(true);
      const file = await FileSystem.getInfoAsync(result.uri);
      if (!file.exists || typeof file.size !== "number" || file.size < 1)
        throw Error("El vídeo no se pudo leer; no se ha enviado.");
      const duration = recordingStatsRef.current.seconds > 0
        ? recordingStatsRef.current.seconds : (Date.now() - startedAt.current) / 1_000;
      await onVideo(result.uri, Math.max(1, Math.round(duration)));
      announce("Vídeo guardado en GO privado. Revísalo antes de autorizar una reconstrucción.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el vídeo.");
    } finally {
      recordingActive.current = false; setRecording(false); setStartingVideo(false); setStoppingVideo(false);
      setSaving(false); setReady(false); setMode("picture");
    }
  };

  const startVideo = async () => {
    if (!camera.current || recording || startingVideo || saving || !ready) return;
    const isLandscape = motionAllowed ? cameraOrientation(pose.current) : screenWidth > screenHeight;
    if (!isLandscape) { announce("Pon el móvil en horizontal para empezar a grabar."); return; }
    setError(""); setStartingVideo(true); setReady(false); pendingRecording.current = true;
    announce("Graba mientras caminas despacio alrededor de la estancia. GO revisará el vídeo al terminar.");
    setMode("video");
  };

  const stopVideo = () => {
    if (!recording || stoppingVideo || !camera.current) return;
    setStoppingVideo(true);
    camera.current.stopRecording();
  };

  const validated = cells.filter(cell => cell === "validated").length;
  const isLandscape = motionAllowed ? landscape : screenWidth > screenHeight;
  const closeDisabled = recording || startingVideo || saving;

  return <Modal visible={visible} animationType="slide" supportedOrientations={["portrait", "landscape-left", "landscape-right"]}
    onRequestClose={() => { if (!closeDisabled) onClose(); }}>
    <View style={[styles.root, { paddingTop: cameraActive ? 0 : insets.top,
      paddingBottom: cameraActive ? 0 : insets.bottom }]}>
      {cameraActive && permission?.granted ? <CameraView key={cameraModeRef.current} ref={camera}
        style={StyleSheet.absoluteFill} facing="back" mode={cameraModeRef.current} mute
        onCameraReady={() => { setReady(true); if (cameraModeRef.current === "video") void runVideo(); }}
        onMountError={() => {
          pendingRecording.current = false; setRecording(false); setStartingVideo(false); setSaving(false);
          recordingActive.current = false; setError("La cámara no se pudo abrir. Cierra y vuelve a entrar.");
        }} onRecordingProgress={event => {
          const next = { seconds: event.duration, bytes: event.fileSize };
          recordingStatsRef.current = next; setRecordingStats(next);
        }} /> : null}

      {!cameraActive ? <>
        <View style={[styles.introTop, { paddingTop: insets.top + 10, paddingHorizontal: insets.left + 18 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar captura" disabled={closeDisabled}
            onPress={onClose} style={styles.iconButton}><Feather name="x" size={24} color="#fff" /></Pressable>
          <Text style={styles.title}>Captura guiada</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.introCenter}>
          <Feather name="video" size={42} color="#b9d8fa" />
          <Text style={styles.introTitle}>Pon el móvil en horizontal</Text>
          <Text style={styles.introText}>Déjate guiar. Camina despacio alrededor de la estancia y muestra paredes, esquinas y muebles.</Text>
          <Text style={styles.introNote}>GO comprobará luz y nitidez; la cobertura se revisa en el vídeo.</Text>
        </View>
        <View style={[styles.introBottom, { paddingBottom: insets.bottom + 18,
          paddingHorizontal: insets.left + 18 }]}>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Pressable accessibilityRole="button" busy={startingVideo || saving} onPress={() => begin()}
            style={styles.startGuide}>
            {(startingVideo || saving) ? <ActivityIndicator color="#17365f" />
              : <Feather name="camera" size={22} color="#17365f" />}
            <Text style={styles.startGuideText}>INICIAR GUÍA</Text>
          </Pressable>
        </View>
      </> : <>
        <View style={[styles.cameraTop, { paddingTop: insets.top + 8,
          paddingHorizontal: Math.max(16, insets.left + 12) }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar captura" disabled={closeDisabled}
            onPress={onClose} style={styles.iconButton}><Feather name="x" size={22} color="#fff" /></Pressable>
          <View style={styles.cameraTopStatus}>
            <View style={[styles.statusDot, recording ? styles.recordingDot : styles.readyDot]} />
            <Text style={styles.cameraTopText}>{saving ? "Guardando vídeo" : recording ? "Grabando estancia"
              : startingVideo ? "Preparando cámara" : ready ? "Déjate guiar" : "Abriendo cámara"}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={voice ? "Desactivar voz" : "Activar voz"}
            onPress={() => setVoice(value => !value)} style={styles.iconButton}>
            <Feather name={voice ? "volume-2" : "volume-x"} size={19} color="#fff" />
          </Pressable>
        </View>

        {!recording && !saving && <View pointerEvents="none" style={styles.guideCenter}>
          <GuideRing cells={cells} active={activeCell} />
          <Text style={styles.centerLabel}>{checking ? "Comprobando vista" : motionAllowed
            ? `${validated}/${GUIDE_SECTORS} vistas medidas` : "Luz y nitidez se revisarán al terminar"}</Text>
          <Text style={styles.centerNote}>Marca azul: dirección actual · no indica cobertura</Text>
        </View>}
        {recording && <View pointerEvents="none" style={styles.recordCenter}>
          <GuideRing cells={cells} active={activeCell} muted size={76} />
          <Text style={styles.centerNote}>Azul: dirección actual · cobertura pendiente</Text>
          <Text style={styles.centerNote}>Camina despacio; la luz y nitidez se revisan al terminar</Text>
        </View>}

        <View style={[styles.bottomBar, { paddingBottom: Math.max(14, insets.bottom + 10),
          paddingHorizontal: Math.max(18, insets.left + 12) }]}>
          {!recording && !saving && <Text accessibilityLiveRegion="polite" style={styles.hint} numberOfLines={2}>
            {!isLandscape ? "Gira el móvil a horizontal para grabar."
              : motionGuidance === "moving" ? "Más despacio. Camina; no gires desde un punto fijo."
                : hint}
          </Text>}
          {recording && <Text style={styles.recordStats}>
            {stoppingVideo ? "Finalizando vídeo…" : `Grabando ${Math.floor(recordingStats.seconds)} s · ${(recordingStats.bytes / 1_000_000).toFixed(1)} MB`}
          </Text>}
          {saving && <View style={styles.savingRow}><ActivityIndicator color="#fff" />
            <Text style={styles.recordStats}>Guardando vídeo en GO privado…</Text></View>}
          {!ready && !saving && <View style={styles.savingRow}><ActivityIndicator color="#fff" />
            <Text style={styles.recordStats}>Preparando cámara…</Text></View>}
          {ready && !recording && !startingVideo && !saving && <Pressable accessibilityRole="button"
            disabled={!isLandscape} busy={startingVideo}
            accessibilityLabel="Empezar a grabar la estancia" onPress={() => startVideo()}
            style={[styles.recordButton, !isLandscape && styles.recordButtonDisabled]}>
            <View style={styles.recordButtonInner} />
          </Pressable>}
          {recording && <Pressable accessibilityRole="button" disabled={stoppingVideo} busy={stoppingVideo}
            accessibilityLabel="Terminar grabación" onPress={() => stopVideo()} style={styles.stopButton}>
            <View style={styles.stopButtonInner} />
          </Pressable>}
          {ready && !recording && !isLandscape && <Text style={styles.orientationPrompt}>
            {motionAllowed ? "Gira el iPhone para iniciar la grabación" : "Sujeta el iPhone en horizontal"}
          </Text>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {!recording && !saving && <Text style={styles.footerNote}>
            Las marcas solo validan una imagen y estabilidad; GO revisará el vídeo antes de reconstruir.
          </Text>}
        </View>
      </>}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0d1828" },
  introTop: { minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: "#fff", fontSize: 19, fontWeight: "800" },
  introCenter: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28, gap: 16 },
  introTitle: { color: "#fff", fontSize: 24, fontWeight: "800", textAlign: "center" },
  introText: { maxWidth: 450, color: "#e9f2fc", fontSize: 17, fontWeight: "600", lineHeight: 24, textAlign: "center" },
  introNote: { maxWidth: 420, color: "#b8cce1", fontSize: 13, lineHeight: 19, textAlign: "center" },
  introBottom: { alignItems: "center", gap: 12 },
  startGuide: { minWidth: 172, height: 66, borderRadius: 33, paddingHorizontal: 22, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#f4cf58", borderWidth: 3,
    borderColor: "#fff4c4", elevation: 8, shadowColor: "#000", shadowOpacity: 0.28, shadowRadius: 9 },
  startGuideText: { color: "#17365f", fontSize: 15, fontWeight: "900", letterSpacing: 0.4 },
  cameraTop: { position: "absolute", zIndex: 2, left: 0, right: 0, flexDirection: "row",
    alignItems: "center", justifyContent: "space-between" },
  cameraTopStatus: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 18,
    paddingVertical: 8, paddingHorizontal: 12, backgroundColor: "rgba(0,0,0,0.42)" },
  cameraTopText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(13,24,40,0.58)", borderWidth: 1, borderColor: "rgba(255,255,255,0.48)" },
  guideCenter: { position: "absolute", top: "31%", alignSelf: "center", alignItems: "center", gap: 3 },
  centerLabel: { color: "#fff", fontSize: 14, fontWeight: "800", textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.88)", textShadowRadius: 6, paddingHorizontal: 12 },
  centerNote: { color: "#fff", fontSize: 11, fontWeight: "600", textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.88)", textShadowRadius: 6, paddingHorizontal: 12 },
  recordCenter: { position: "absolute", top: "19%", alignSelf: "center", alignItems: "center", gap: 4 },
  bottomBar: { position: "absolute", zIndex: 2, left: 0, right: 0, bottom: 0, alignItems: "center",
    gap: 10, backgroundColor: "rgba(8,18,31,0.30)" },
  hint: { alignSelf: "stretch", color: "#fff", fontSize: 14, fontWeight: "700", textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.92)", textShadowRadius: 6, minHeight: 38 },
  recordStats: { color: "#fff", fontSize: 13, fontWeight: "800", textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5 },
  savingRow: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 9 },
  recordButton: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "#fff",
    alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)" },
  recordButtonDisabled: { opacity: 0.48 },
  recordButtonInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#ed5361" },
  stopButton: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "#fff",
    alignItems: "center", justifyContent: "center", backgroundColor: "rgba(237,83,97,0.86)" },
  stopButtonInner: { width: 28, height: 28, borderRadius: 5, backgroundColor: "#fff" },
  orientationPrompt: { color: "#fff", fontSize: 12, fontWeight: "700", textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5 },
  footerNote: { maxWidth: 520, color: "#e7f0fb", fontSize: 10, lineHeight: 14, textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.95)", textShadowRadius: 5 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  readyDot: { backgroundColor: "#43c783" }, recordingDot: { backgroundColor: "#ed5361" },
  error: { maxWidth: 520, color: "#ffe2e2", fontSize: 12, fontWeight: "700", textAlign: "center",
    backgroundColor: "rgba(75,12,22,0.78)", paddingVertical: 6, paddingHorizontal: 9, borderRadius: 8 },
});
