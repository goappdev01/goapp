import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import React, { useEffect, useRef, useState } from "react";
import {ActivityIndicator, Platform, StyleSheet, Text, View, useWindowDimensions} from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { useNavigation } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { DeviceMotion, type DeviceMotionMeasurement } from "expo-sensors";
import * as ImageManipulator from "expo-image-manipulator";
import * as Speech from "expo-speech";
import * as FileSystem from "expo-file-system/legacy";
import { Feather } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toByteArray } from "base64-js";
import { decode } from "jpeg-js";
import { assessFrame, assessMotion, GUIDE_SECTORS,
  type GuideCell } from "./captureGuideCore";
import { acceptGuideEvidence, directionSector, GUIDE_HOLD_SECONDS, newGuideSession, nextGuideDirection, permitGuideVoice,
  sustainedQualityCorrection, type GuideEvidence, type GuidePose, type QualitySignal, type VoiceLedger } from "./captureGuideSession";
import type { CapturedVideoReview } from "./videoCaptureReview";
import { nativeFrameAnalysisProps, type NativeQualityEvent } from "../../modules/go-space-capture-native/src";
import { nativeGuideEvidence, newNativeEvidenceClock } from "./nativeCaptureGuideEvidence";

export type GuidedVideoContext = { poses: GuidePose[];
  onReview: (review: CapturedVideoReview) => void; onProgress: (done: number, total: number) => void };
type Props = { visible: boolean; onClose: () => void;
  maxOriginalBytes?: number;
  onVideo: (uri: string, durationSeconds: number, context?: GuidedVideoContext) => Promise<void> };
const emptyCells = () => Array<GuideCell>(GUIDE_SECTORS).fill("pending");
const guideError = (reason: "dark" | "bright" | "blur" | null) => reason === "dark"
  ? "Falta luz. Enciende una lámpara y evita las zonas oscuras."
  : reason === "bright" ? "Evita apuntar directamente a una ventana."
    : "Muestra una esquina u objeto con detalle y mantén el móvil quieto un momento.";
function GuideRing({ cells, active, size = 132 }: {
  cells: GuideCell[]; active: number | null; size?: number;
}) {
  const color: Record<GuideCell, string> = {
    pending: "#ed5361", insufficient: "#f1bc45",
    validated: "#43c783", failed: "#f1bc45",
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
      stroke={color[state]}
      strokeWidth={active === index ? 8 : 6} strokeLinecap="round" />)}
    <Path d="M60 2v8" stroke="rgba(255,255,255,0.75)" strokeWidth={2} strokeLinecap="round" />
  </Svg>;
}

/** Local capture guide. The camera stays visible; color marks checked views, never room coverage. */
export function GuidedRoomCapture({ visible, onClose, onVideo, maxOriginalBytes = 120_000_000 }: Props) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const navigation = useNavigation();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraActive, setCameraActive] = useState(false);
  const [motionAllowed, setMotionAllowed] = useState(false);
  const [ready, setReady] = useState(false);
  const [cells, setCells] = useState<GuideCell[]>(emptyCells);
  const cellsRef = useRef<GuideCell[]>(emptyCells());
  const session = useRef(newGuideSession());
  const poses = useRef<GuidePose[]>([]);
  const nativePoses = useRef<GuidePose[]>([]);
  const nativeClock = useRef(newNativeEvidenceClock());
  const [liveAnalysis, setLiveAnalysis] = useState(false);
  const recordedSectors = useRef<number[]>([]);
  const dwell = useRef<{ sector: number; since: number } | null>(null);
  const progressWall = useRef(0);
  const movingSince = useRef(0);
  const voiceLedger = useRef<VoiceLedger>({ lastAt: -Infinity, spoken: {} });
  const qualitySignal = useRef<QualitySignal>({ reason: null, since: 0, lastAt: 0 });
  const [reviewProgress, setReviewProgress] = useState({ done: 0, total: 0 });
  const [saved, setSaved] = useState(false);
  const [hint, setHint] = useState("Camina despacio alrededor de la estancia y muestra cada zona.");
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

  const announce = (message: string, voiceKey?: string) => {
    if (latestHint.current !== message) { latestHint.current = message; setHint(message); }
    if (voice && voiceKey && permitGuideVoice(voiceLedger.current, voiceKey, Date.now()))
      void Speech.isSpeakingAsync().then(speaking => {
        if (!speaking) Speech.speak(message, { language: "es-ES", rate: 0.92 });
      }).catch(() => {});
  };

  const addEvidence = (evidence: GuideEvidence) => {
    const wasComplete = session.current.every(cell => cell.state === "validated");
    session.current = acceptGuideEvidence(session.current, evidence);
    const next = session.current.map(cell => cell.state);
    cellsRef.current = next; setCells(next);
    if (!wasComplete && next.every(cell => cell === "validated"))
      announce("Las vistas de referencia están comprobadas.", "complete");
  };

  const onNativeQuality = (event: NativeQualityEvent) => {
    if (!recordingActive.current) return;
    if (event.status === "unavailable") {
      setLiveAnalysis(false);
      announce("La grabación continúa. Las imágenes se revisarán al terminar."); return;
    }
    const evidence = nativeGuideEvidence(event, nativePoses.current, nativeClock.current, Date.now() / 1000);
    if (!evidence) return;
    setLiveAnalysis(true); addEvidence(evidence);
    const needsVoice = sustainedQualityCorrection(qualitySignal.current, evidence.frame.reason, Date.now());
    if (!evidence.frame.valid) announce(guideError(evidence.frame.reason),
      needsVoice ? evidence.frame.reason ?? "detail" : undefined);
  };

  useEffect(() => {
    if (!visible) return;
    // `default` permits portrait and both landscapes on iOS, but excludes upside-down portrait.
    navigation.setOptions({ orientation: "default" });
    return () => navigation.setOptions({ orientation: "portrait" });
  }, [visible, navigation]);

  useEffect(() => {
    if (!visible || !motionAllowed) return;
    DeviceMotion.setUpdateInterval(180);
    const subscription = DeviceMotion.addListener(value => {
      pose.current = value;
      if (!origin.current && Number.isFinite(value.rotation.alpha) && Number.isFinite(value.rotation.beta))
        origin.current = { yaw: value.rotation.alpha, pitch: value.rotation.beta };
      if (!origin.current || !Number.isFinite(value.rotation.alpha) || !Number.isFinite(value.rotation.beta)) {
        setMotionGuidance("unavailable"); return;
      }
      const sector = directionSector(value.rotation.alpha, origin.current.yaw);
      setActiveCell(sector);
      const motion = assessMotion(value.rotationRate, value.acceleration);
      setMotionGuidance(motion);
      const now = Date.now();
      if (Number.isFinite(value.rotation.timestamp)) {
        nativePoses.current.push({ at: value.rotation.timestamp, sector, motion });
        nativePoses.current = nativePoses.current.filter(p => value.rotation.timestamp - p.at <= 3).slice(-24);
      }
      if (recordingActive.current && progressWall.current > 0) {
        const at = recordingStatsRef.current.seconds + (now - progressWall.current) / 1000;
        poses.current.push({ at, sector, motion });
        if (motion !== "stable") dwell.current = null;
        else if (dwell.current?.sector !== sector) dwell.current = { sector, since: at };
        else if (at - dwell.current.since >= GUIDE_HOLD_SECONDS && !recordedSectors.current.includes(sector)) {
          recordedSectors.current.push(sector);
          // A recorded direction is yellow until image evidence passes. Time never makes it green.
          session.current = session.current.map((cell, index) => index === sector && cell.state === "pending"
            ? { ...cell, state: "insufficient", attempted: true } : cell);
          const next = session.current.map(cell => cell.state); cellsRef.current = next; setCells(next);
        }
      }
      if (motion === "moving") {
        if (!movingSince.current) movingSince.current = now;
        if (now - movingSince.current > 2000) announce("Más despacio. Camina suavemente.", "motion");
      } else movingSince.current = 0;
    });
    return () => subscription.remove();
  }, [visible, motionAllowed, voice]);

  useEffect(() => {
    if (visible) return;
    void Speech.stop().catch(() => {});
    pose.current = null; origin.current = null; inFlight.current = false;
    cellsRef.current = emptyCells(); setCells(cellsRef.current); setActiveCell(null);
    session.current = newGuideSession(); poses.current = []; progressWall.current = 0;
    nativePoses.current = []; nativeClock.current = newNativeEvidenceClock(); setLiveAnalysis(false);
    recordedSectors.current = []; dwell.current = null;
    movingSince.current = 0; voiceLedger.current = { lastAt: -Infinity, spoken: {} };
    qualitySignal.current = { reason: null, since: 0, lastAt: 0 };
    setSaved(false); setReviewProgress({ done: 0, total: 0 });
    setCameraActive(false); setMotionAllowed(false); setReady(false);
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
      else announce("Sigue las flechas y camina despacio alrededor de la estancia.", "start");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo preparar la cámara.");
    } finally {
      setStartingVideo(false);
    }
  };

  const checkView = async () => {
    if (inFlight.current || !ready || !camera.current || !pose.current || !origin.current || recording
      || startingVideo || saving || !motionAllowed || cameraModeRef.current !== "picture") return;
    inFlight.current = true; setChecking(true); setError("");
    let temporaryPhoto: string | null = null, scaledPhoto: string | null = null;
    try {
      const current = pose.current;
      const sector = directionSector(current.rotation.alpha, origin.current.yaw);
      const motion = assessMotion(current.rotationRate, current.acceleration);
      if (motion !== "stable") {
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
      // Discard a sample if the phone changed direction while the still was being captured.
      const after = pose.current;
      if (!after || !origin.current || directionSector(after.rotation.alpha, origin.current.yaw) !== sector) return;
      const afterMotion = assessMotion(after.rotationRate, after.acceleration);
      addEvidence({ at: Date.now() / 1000, sector,
        motion: afterMotion === "stable" ? motion : afterMotion, frame: quality });
      const needsVoice = sustainedQualityCorrection(qualitySignal.current, quality.reason, Date.now());
      if (!quality.valid) announce(guideError(quality.reason), needsVoice ? quality.reason ?? "detail" : undefined);
      else if (session.current[sector].state === "validated") announce("Vista comprobada. Sigue la flecha.");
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
  const setMode = (mode: "picture" | "video") => {
    nativeClock.current = newNativeEvidenceClock(); setLiveAnalysis(false);
    cameraModeRef.current = mode; setCameraMode(mode);
  };

  const checkViewRef = useRef(checkView);
  checkViewRef.current = checkView;
  useEffect(() => {
    if (!visible || !cameraActive || !motionAllowed || !ready || recording || startingVideo || saving || saved) return;
    const timer = setInterval(() => { if (!inFlight.current) void checkViewRef.current(); }, 1_500);
    return () => clearInterval(timer);
  }, [visible, cameraActive, motionAllowed, ready, recording, startingVideo, saving, saved]);

  const runVideo = async () => {
    if (!camera.current || !pendingRecording.current || recordingActive.current) return;
    pendingRecording.current = false;
    startedAt.current = Date.now();
    recordingActive.current = true;
    setStartingVideo(false); setRecording(true); setStoppingVideo(false);
    recordingStatsRef.current = { seconds: 0, bytes: 0 };
    setRecordingStats(recordingStatsRef.current);
    poses.current = []; progressWall.current = 0; recordedSectors.current = []; dwell.current = null; setSaved(false);
    setReviewProgress({ done: 0, total: 0 });
    try {
      const result = await camera.current.recordAsync({ maxDuration: 180, maxFileSize: maxOriginalBytes,
        progressUpdateInterval: 0.5 });
      recordingActive.current = false;
      if (!result?.uri) throw Error("La grabación se interrumpió. Puedes volver a intentarlo.");
      setSaving(true);
      const file = await FileSystem.getInfoAsync(result.uri);
      if (!file.exists || typeof file.size !== "number" || file.size < 1)
        throw Error("El vídeo no se pudo leer; no se ha enviado.");
      const duration = recordingStatsRef.current.seconds > 0
        ? recordingStatsRef.current.seconds : (Date.now() - startedAt.current) / 1_000;
      const evidenceOffset = Date.now() / 1000 - duration;
      let reviewed = false;
      await onVideo(result.uri, Math.max(1, Math.round(duration)), {
        poses: poses.current,
        onProgress: (done, total) => setReviewProgress({ done, total }),
        onReview: review => {
          reviewed = true;
          for (const evidence of review.evidence) addEvidence({ ...evidence, at: evidenceOffset + evidence.at });
          setReviewProgress({ done: 0, total: 0 });
        },
      });
      setSaved(true);
      announce(reviewed ? "Vídeo guardado y revisado." : "Vídeo guardado. Revisión de imágenes pendiente.", "saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el vídeo.");
    } finally {
      recordingActive.current = false; setRecording(false); setStartingVideo(false); setStoppingVideo(false);
      setSaving(false); setReady(false); setMode("picture");
    }
  };

  const startVideo = async () => {
    if (!camera.current || recording || startingVideo || saving || !ready || inFlight.current) return;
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
  const direction = nextGuideDirection(session.current, activeCell, recording ? recordedSectors.current : []);
  const directionIcon = direction.direction === "left" ? "arrow-left" : direction.direction === "right"
    ? "arrow-right" : direction.direction === "complete" ? "check-circle" : "pause-circle";
  const directionText = direction.direction === "complete" ? "Vistas de referencia comprobadas"
    : direction.direction === "unknown" ? recording && motionAllowed
      ? "Termina la toma para comprobar sus imágenes" : "Orientación no disponible"
      : direction.direction === "hold" ? `Dirección ${(direction.target ?? 0) + 1} · mantén ${GUIDE_HOLD_SECONDS} s`
        : `Camina suavemente hacia la ${direction.direction === "left" ? "izquierda" : "derecha"}`;
  const landscapeLayout = screenWidth > screenHeight;
  const ringSize = landscapeLayout ? Math.min(108, Math.max(84, screenHeight * 0.22)) : 132;
  const guideTop = landscapeLayout ? Math.max(insets.top + 64, screenHeight * 0.18) : "31%";
  const recordTop = landscapeLayout ? Math.max(insets.top + 58, screenHeight * 0.14) : "19%";
  const closeDisabled = recording || startingVideo || saving;

  return <Modal closeGestureEnabled={!closeDisabled} visible={visible} animationType="slide" supportedOrientations={["portrait", "landscape-left", "landscape-right"]}
    onRequestClose={() => { if (!closeDisabled) onClose(); }}>
    <View style={[styles.root, { paddingTop: cameraActive ? 0 : insets.top,
      paddingBottom: cameraActive ? 0 : insets.bottom }]}>
      {cameraActive && permission?.granted ? <CameraView key={cameraModeRef.current} ref={camera}
        {...nativeFrameAnalysisProps(cameraModeRef.current === "video", onNativeQuality)}
        style={StyleSheet.absoluteFill} facing="back" mirror={false}
        selectedLens={Platform.OS === "ios" ? "AVCaptureDeviceTypeBuiltInUltraWideCamera" : undefined}
        videoQuality="2160p" mode={cameraModeRef.current} mute
        onCameraReady={() => { setReady(true); if (cameraModeRef.current === "video") void runVideo(); }}
        onMountError={() => {
          pendingRecording.current = false; setRecording(false); setStartingVideo(false); setSaving(false);
          recordingActive.current = false; setError("La cámara no se pudo abrir. Cierra y vuelve a entrar.");
        }} onRecordingProgress={event => {
          const next = { seconds: event.duration, bytes: event.fileSize };
          recordingStatsRef.current = next; setRecordingStats(next);
          progressWall.current = Date.now();
        }} /> : null}

      {!cameraActive ? <>
        <View style={[styles.introTop, { paddingTop: insets.top + 10,
          paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar captura" disabled={closeDisabled}
            onPress={onClose} style={styles.iconButton}><Feather name="x" size={24} color="#fff" /></Pressable>
          <Text style={styles.title}>Captura guiada</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.introCenter}>
          <Feather name="video" size={42} color="#b9d8fa" />
          <Text style={styles.introTitle}>Recorre la estancia</Text>
          <Text style={styles.introText}>Graba en vertical o en horizontal. Camina despacio alrededor y muestra paredes, esquinas y muebles.</Text>
          <Text style={styles.introNote}>GO comprobará luz y nitidez; la cobertura se revisa en el vídeo.</Text>
        </View>
        <View style={[styles.introBottom, { paddingBottom: insets.bottom + 18,
          paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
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
          paddingLeft: Math.max(16, insets.left + 12), paddingRight: Math.max(16, insets.right + 12) }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar captura" disabled={closeDisabled}
            onPress={onClose} style={styles.iconButton}><Feather name="x" size={22} color="#fff" /></Pressable>
          <View style={styles.cameraTopStatus}>
            <View style={[styles.statusDot, recording ? styles.recordingDot : styles.readyDot]} />
            <Text style={styles.cameraTopText}>{saving ? "Guardando vídeo" : recording ? "Grabando estancia"
              : startingVideo ? "Preparando cámara" : ready ? "Déjate guiar" : "Abriendo cámara"}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={voice ? "Desactivar voz" : "Activar voz"}
            onPress={() => {
              setVoice(value => !value);
              if (voice) return Speech.stop().catch(() => {
                setError("No se pudo detener la voz. Puedes volver a intentarlo.");
              });
            }} style={styles.iconButton}>
            <Feather name={voice ? "volume-2" : "volume-x"} size={19} color="#fff" />
          </Pressable>
        </View>

        {!recording && !saving && <View pointerEvents="none" style={[styles.guideCenter, { top: guideTop }]}>
          <GuideRing cells={cells} active={activeCell} size={ringSize} />
          <Feather name={directionIcon} size={30} color="#fff" />
          <Text style={styles.centerLabel}>{directionText}</Text>
          <Text style={styles.centerLabel}>{checking ? "Comprobando vista" : motionAllowed
            ? `${validated}/${GUIDE_SECTORS} vistas medidas` : "Luz y nitidez se revisarán al terminar"}</Text>
          <Text style={styles.centerNote}>Rojo: pendiente · amarillo: revisar · verde: vista medida</Text>
          <Text style={styles.centerNote}>Verde no garantiza cobertura 3D</Text>
        </View>}
        {recording && <View pointerEvents="none" style={[styles.recordCenter, { top: recordTop }]}>
          <GuideRing cells={cells} active={activeCell} size={76} />
          <Feather name={directionIcon} size={28} color="#fff" />
          <Text style={styles.centerNote}>{directionText}</Text>
          <Text style={styles.centerNote}>{validated}/{GUIDE_SECTORS} vistas medidas · {liveAnalysis
            ? "comprobando imágenes en directo" : "vídeo se revisa al terminar"}</Text>
        </View>}

        <View style={[styles.bottomBar, { paddingBottom: Math.max(14, insets.bottom + 10),
          paddingLeft: Math.max(18, insets.left + 12), paddingRight: Math.max(18, insets.right + 12) }]}>
          {!recording && !saving && <Text accessibilityLiveRegion="polite" style={styles.hint} numberOfLines={2}>
            {motionGuidance === "moving" ? "Más despacio. Camina; no gires desde un punto fijo." : hint}
          </Text>}
          {recording && <Text style={styles.recordStats}>
            {stoppingVideo ? "Finalizando vídeo…" : `Grabando ${Math.floor(recordingStats.seconds)} s · ${(recordingStats.bytes / 1_000_000).toFixed(1)} MB`}
          </Text>}
          {saving && <View style={styles.savingRow}><ActivityIndicator color="#fff" />
            <Text style={styles.recordStats}>{reviewProgress.total > 0
              ? `Revisando vídeo · ${reviewProgress.done}/${reviewProgress.total}` : "Guardando vídeo en GO privado…"}</Text></View>}
          {!ready && !saving && <View style={styles.savingRow}><ActivityIndicator color="#fff" />
            <Text style={styles.recordStats}>Preparando cámara…</Text></View>}
          {ready && !recording && !startingVideo && !saving && <Pressable accessibilityRole="button"
            busy={startingVideo} disabled={checking}
            accessibilityLabel="Empezar a grabar la estancia" onPress={() => startVideo()}
            style={styles.recordButton}>
            <View style={styles.recordButtonInner} />
          </Pressable>}
          {recording && <Pressable accessibilityRole="button" disabled={stoppingVideo} busy={stoppingVideo}
            accessibilityLabel="Terminar grabación" onPress={() => stopVideo()} style={styles.stopButton}>
            <View style={styles.stopButtonInner} />
          </Pressable>}
          {saved && !recording && !saving && <Pressable accessibilityRole="button" onPress={onClose}
            style={styles.startGuide}><Feather name="check" size={22} color="#17365f" />
            <Text style={styles.startGuideText}>VÍDEO GUARDADO · LISTO</Text></Pressable>}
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
  recordButtonInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#ed5361" },
  stopButton: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "#fff",
    alignItems: "center", justifyContent: "center", backgroundColor: "rgba(237,83,97,0.86)" },
  stopButtonInner: { width: 28, height: 28, borderRadius: 5, backgroundColor: "#fff" },
  footerNote: { maxWidth: 520, color: "#e7f0fb", fontSize: 10, lineHeight: 14, textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.95)", textShadowRadius: 5 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  readyDot: { backgroundColor: "#43c783" }, recordingDot: { backgroundColor: "#ed5361" },
  error: { maxWidth: 520, color: "#ffe2e2", fontSize: 12, fontWeight: "700", textAlign: "center",
    backgroundColor: "rgba(75,12,22,0.78)", paddingVertical: 6, paddingHorizontal: 9, borderRadius: 8 },
});
