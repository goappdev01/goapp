import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import React, { useContext, useEffect, useRef, useState } from "react";
import {ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions} from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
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
  ? "Más luz"
  : reason === "bright" ? "Evita la luz directa"
    : "Muestra más detalle";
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
  const hand = useContext(GoNavigationHand);
  const [infoVisible, setInfoVisible] = useState(false);
  const [cameraOrientation, setCameraOrientation] = useState<string | null>(null);
  const landscapeLayout = screenWidth > screenHeight;
  // The iOS camera reports physical orientation even when the OS rotation lock is on.
  // Android uses the actual native window rotation; no inferred/fabricated sensor readings.
  const horizontal = cameraOrientation === null ? landscapeLayout
    : cameraOrientation === "landscapeLeft" || cameraOrientation === "landscapeRight";
  const horizontalRef = useRef(horizontal);
  horizontalRef.current = horizontal;
  const visibleRef = useRef(visible); visibleRef.current = visible;
  const permissionEpoch = useRef(0);
  const preparingGuide = useRef(false);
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
  const [hint, setHint] = useState("Avanza despacio");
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
    if (!recordingActive.current || !horizontalRef.current) return;
    if (event.status === "unavailable") {
      setLiveAnalysis(false);
      announce("Avanza despacio"); return;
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
      const motion = horizontalRef.current ? assessMotion(value.rotationRate, value.acceleration) : "unavailable";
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
        if (now - movingSince.current > 2000) announce("Más despacio", "motion");
      } else movingSince.current = 0;
    });
    return () => subscription.remove();
  }, [visible, motionAllowed, voice]);

  useEffect(() => {
    if (visible) return;
    permissionEpoch.current++; preparingGuide.current = false;
    setInfoVisible(false); setCameraOrientation(null);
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

  useEffect(() => () => {
    permissionEpoch.current++;
    pendingRecording.current = false;
    if (recordingActive.current) camera.current?.stopRecording();
    void Speech.stop().catch(() => {});
  }, []);

  const begin = async () => {
    if (preparingGuide.current || cameraActive) return;
    preparingGuide.current = true;
    const epoch = permissionEpoch.current;
    const current = () => visibleRef.current && epoch === permissionEpoch.current;
    setError(""); setStartingVideo(true);
    try {
      if (Platform.OS === "web") throw Error("Abre la captura guiada desde Expo Go en un dispositivo móvil.");
      const cameraPermission = permission?.granted ? permission : await requestPermission();
      if (!current()) return;
      if (!cameraPermission?.granted) throw Error("Permite el acceso a la cámara para grabar la estancia.");
      let sensorReady = false;
      try {
        if (await DeviceMotion.isAvailableAsync()) {
          const existing = await DeviceMotion.getPermissionsAsync();
          if (!current()) return;
          const sensorPermission = existing.granted || !existing.canAskAgain
            ? existing : await DeviceMotion.requestPermissionsAsync();
          sensorReady = sensorPermission.granted;
        }
      } catch { sensorReady = false; }
      if (!current()) return;
      setMotionAllowed(sensorReady);
      setCameraActive(true);
      if (!sensorReady) announce("Guía manual: avanza despacio", "manual");
      else announce("Déjate guiar", "start");
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : "No se pudo preparar la cámara.");
    } finally {
      if (current()) { preparingGuide.current = false; setStartingVideo(false); }
    }
  };

  const checkView = async () => {
    if (!horizontalRef.current || inFlight.current || !ready || !camera.current || !pose.current || !origin.current || recording
      || startingVideo || saving || !motionAllowed || cameraModeRef.current !== "picture") return;
    inFlight.current = true; setChecking(true); setError("");
    let temporaryPhoto: string | null = null, scaledPhoto: string | null = null;
    try {
      const current = pose.current;
      const sector = directionSector(current.rotation.alpha, origin.current.yaw);
      const motion = assessMotion(current.rotationRate, current.acceleration);
      if (motion !== "stable") {
        announce("Mantén el móvil"); return;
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
      if (!horizontalRef.current || !after || !origin.current || directionSector(after.rotation.alpha, origin.current.yaw) !== sector) return;
      const afterMotion = assessMotion(after.rotationRate, after.acceleration);
      addEvidence({ at: Date.now() / 1000, sector,
        motion: afterMotion === "stable" ? motion : afterMotion, frame: quality });
      const needsVoice = sustainedQualityCorrection(qualitySignal.current, quality.reason, Date.now());
      if (!quality.valid) announce(guideError(quality.reason), needsVoice ? quality.reason ?? "detail" : undefined);
      else if (session.current[sector].state === "validated") announce("Sigue la flecha");
    } catch {
      // A missed live still is not a failed video. The actual recorded clip is reviewed before reconstruction.
      announce("Continúa: revisaremos el vídeo al terminar");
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
    // Recheck after the native camera remount, not just when the button was pressed.
    if (!horizontalRef.current) {
      setStartingVideo(false); setReady(false); setMode("picture");
      announce("Gira el móvil", "orientation"); return;
    }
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
    if (!horizontalRef.current) { announce("Gira el móvil", "orientation"); return; }
    setError(""); setStartingVideo(true); setReady(false); pendingRecording.current = true;
    announce("Avanza despacio");
    setMode("video");
  };

  const stopVideo = () => {
    if (!recording || stoppingVideo || !camera.current) return;
    setStoppingVideo(true);
    camera.current.stopRecording();
  };

  const validated = cells.filter(cell => cell === "validated").length;
  const direction = nextGuideDirection(session.current, activeCell, recording ? recordedSectors.current : []);
  const directionIcon = !horizontal ? "rotate-cw" : !motionAllowed || direction.direction === "unknown" ? "video"
    : direction.direction === "left" ? "arrow-left" : direction.direction === "right"
      ? "arrow-right" : direction.direction === "complete" ? "check-circle" : "pause-circle";
  const directionText = !horizontal ? "Gira el móvil" : !motionAllowed ? "Guía manual"
    : direction.direction === "complete" ? "Vistas comprobadas"
      : direction.direction === "unknown" ? "Avanza despacio"
        : direction.direction === "hold" ? "Mantén el móvil" : "Gira y avanza";
  const closeDisabled = recording || startingVideo || saving;
  const actionSide = hand === "left" ? "flex-start" : "flex-end";
  const circleSize = landscapeLayout ? 108 : 128;
  const infoButton = <Pressable accessibilityRole="button" accessibilityLabel="Información de la captura" disabled={closeDisabled}
    onPress={() => setInfoVisible(true)} style={styles.iconButton}>
    <Feather name="info" size={22} color="#fff" /></Pressable>;

  return <Modal closeGestureEnabled={!closeDisabled} visible={visible} animationType="slide" supportedOrientations={["portrait", "landscape-left", "landscape-right"]}
    onRequestClose={() => { if (!closeDisabled) onClose(); }}>
    <View style={styles.root}>
      {cameraActive && permission?.granted ? <CameraView key={cameraModeRef.current} ref={camera}
        {...nativeFrameAnalysisProps(cameraModeRef.current === "video", onNativeQuality)}
        style={StyleSheet.absoluteFill} facing="back" mirror={false}
        responsiveOrientationWhenOrientationLocked={Platform.OS === "ios"}
        onResponsiveOrientationChanged={event => {
          horizontalRef.current = event.orientation === "landscapeLeft" || event.orientation === "landscapeRight";
          setCameraOrientation(event.orientation);
        }}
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
        <View style={[styles.introTop, { paddingTop: insets.top + 8,
          paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar captura" disabled={closeDisabled}
            onPress={onClose} style={styles.iconButton}><Feather name="x" size={24} color="#fff" /></Pressable>
          <Text style={styles.title}>Captura guiada</Text>
          {infoButton}
        </View>
        <ScrollView contentContainerStyle={[styles.introBody, { paddingLeft: insets.left + 22,
          paddingRight: insets.right + 22, paddingBottom: insets.bottom + 18 },
          landscapeLayout && { flexDirection: hand === "left" ? "row-reverse" : "row" }]}>
          <View style={styles.introCenter}>
            <View style={styles.rotatePhone}>
              <Feather name="smartphone" size={34} color="#b9d8fa" style={{ transform: [{ rotate: "90deg" }] }} />
              <Feather name="rotate-cw" size={22} color="#b9d8fa" style={{ position: "absolute", right: 0, top: 0 }} />
            </View>
            <Text style={styles.introTitle}>Pon el móvil en horizontal para grabar el vídeo</Text>
            <Text style={styles.introText}>Déjate guiar</Text>
          </View>
          <View testID="capture-guide-intro-actions" style={[styles.introBottom, { alignSelf: actionSide }]}>
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <Pressable accessibilityRole="button" accessibilityLabel="Iniciar guía" busy={startingVideo || saving}
              onPress={() => begin()} style={[styles.startGuide,
                { width: circleSize, height: circleSize, borderRadius: circleSize / 2 }]}>
              {(startingVideo || saving) ? <ActivityIndicator color="#17365f" />
                : <Feather name="camera" size={28} color="#17365f" />}
              <Text style={styles.startGuideText}>Iniciar guía</Text>
            </Pressable>
          </View>
        </ScrollView>
      </> : <>
        <View style={[styles.cameraTop, { paddingTop: insets.top + 8,
          paddingLeft: Math.max(12, insets.left + 8), paddingRight: Math.max(12, insets.right + 8) }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar captura" disabled={closeDisabled}
            onPress={onClose} style={styles.iconButton}><Feather name="x" size={22} color="#fff" /></Pressable>
          <Text style={styles.cameraTopText}>{saving ? "Guardando vídeo" : saved ? "Vídeo guardado" : recording ? "Grabando"
            : startingVideo ? "Preparando cámara" : ready ? "Déjate guiar" : "Abriendo cámara"}</Text>
          <View style={styles.topTools}>
            {infoButton}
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
        </View>

        {!saving && !saved && <View pointerEvents="none" style={[styles.guideCenter,
          { top: insets.top + 62 }]} accessibilityLabel={`${validated} de ${GUIDE_SECTORS} vistas comprobadas`}>
          <GuideRing cells={cells} active={activeCell} size={recording || landscapeLayout ? 76 : 96} />
          <Feather name={directionIcon} size={28} color="#fff" />
          <Text accessibilityLiveRegion="polite" style={styles.centerLabel}>{directionText}</Text>
        </View>}

        <View testID="capture-guide-record-actions" style={[styles.bottomBar, { bottom: Math.max(14, insets.bottom + 10),
          left: Math.max(18, insets.left + 12), right: Math.max(18, insets.right + 12),
          flexDirection: hand === "left" ? "row" : "row-reverse" }]}>
          {saved && !recording && !saving ? <Pressable accessibilityRole="button" accessibilityLabel="Terminar captura"
            onPress={onClose} style={styles.doneButton}><Feather name="check" size={28} color="#17365f" />
            <Text style={styles.startGuideText}>Listo</Text></Pressable>
            : recording ? <Pressable accessibilityRole="button" disabled={stoppingVideo} busy={stoppingVideo}
              accessibilityLabel="Terminar grabación" onPress={() => stopVideo()} style={styles.stopButton}>
              <View style={styles.stopButtonInner} />
            </Pressable>
              : !saving ? <Pressable accessibilityRole="button"
                disabled={checking || !horizontal || !ready} busy={startingVideo}
                accessibilityLabel={horizontal ? "Empezar a grabar la estancia" : "Gira el móvil para grabar"}
                accessibilityHint={horizontal ? undefined : "La grabación necesita el móvil en horizontal"}
                onPress={() => startVideo()} style={[styles.recordButton, !horizontal && { opacity: 0.45 }]}>
                <View style={styles.recordButtonInner} />
              </Pressable> : null}
          <View style={styles.actionMessage}>
            {(saving || startingVideo || (!ready && !saved)) && <ActivityIndicator color="#fff" />}
            <Text accessibilityLiveRegion="polite" style={styles.hint}>
              {saving ? reviewProgress.total > 0 ? "Revisando vídeo…" : "Guardando vídeo…"
                : saved ? hint : stoppingVideo ? "Finalizando vídeo…" : !ready || startingVideo ? "Preparando cámara…"
                  : !horizontal ? "Gira el móvil" : motionGuidance === "moving" ? "Más despacio" : hint}
            </Text>
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          </View>
        </View>
      </>}
      {infoVisible && <Modal visible animationType="fade" supportedOrientations={["portrait", "landscape-left", "landscape-right"]}
        onRequestClose={() => setInfoVisible(false)}>
        <View style={[styles.infoRoot, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16,
          paddingLeft: insets.left + 22, paddingRight: insets.right + 22 }]}>
          <Text style={styles.title}>Información de la captura</Text>
          <ScrollView contentContainerStyle={styles.infoTextBlock}>
            <Text style={styles.infoText}>Rojo: pendiente. Amarillo: revisar. Verde: vista comprobada con imágenes y estabilidad reales. El verde no garantiza cobertura 3D.</Text>
            <Text style={styles.infoText}>{validated} de {GUIDE_SECTORS} vistas comprobadas. {liveAnalysis
              ? "Comprobando imágenes en directo." : "El vídeo se revisa al terminar."}</Text>
            <Text style={styles.infoText}>El movimiento se solicita solo al iniciar la guía. Si lo deniegas o no está disponible, puedes grabar con guía manual, sin mediciones simuladas.</Text>
            <Text style={styles.infoText}>Grabar no autoriza reconstrucciones ni gastos. Se mantiene la confirmación existente antes de enviar el vídeo a un proveedor de reconstrucción.</Text>
          </ScrollView>
          <Pressable accessibilityRole="button" accessibilityLabel="Volver a la captura"
            onPress={() => setInfoVisible(false)} style={[styles.doneButton, { alignSelf: actionSide }]}>
            <Feather name="arrow-left" size={26} color="#17365f" /></Pressable>
        </View>
      </Modal>}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0d1828" },
  introTop: { minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { color: "#fff", fontSize: 19, fontWeight: "800", flexShrink: 1, textAlign: "center" },
  introBody: { flexGrow: 1, gap: 16, paddingTop: 16 },
  introCenter: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingVertical: 12 },
  rotatePhone: { width: 62, height: 54, alignItems: "center", justifyContent: "center" },
  introTitle: { maxWidth: 450, color: "#fff", fontSize: 24, lineHeight: 32, fontWeight: "800", textAlign: "center" },
  introText: { color: "#e9f2fc", fontSize: 18, fontWeight: "600", textAlign: "center" },
  introBottom: { alignItems: "center", gap: 12 },
  startGuide: { alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#f4cf58", borderWidth: 3,
    borderColor: "#fff4c4", elevation: 8, shadowColor: "#000", shadowOpacity: 0.28, shadowRadius: 9 },
  startGuideText: { color: "#17365f", fontSize: 16, fontWeight: "800", textAlign: "center" },
  cameraTop: { position: "absolute", zIndex: 2, left: 0, right: 0, flexDirection: "row",
    alignItems: "center", justifyContent: "space-between", gap: 8 },
  cameraTopText: { color: "#fff", fontSize: 14, fontWeight: "700", flexShrink: 1,
    backgroundColor: "rgba(0,0,0,0.42)", borderRadius: 12, padding: 8 },
  topTools: { flexDirection: "row", gap: 6 },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(13,24,40,0.58)", borderWidth: 1, borderColor: "rgba(255,255,255,0.48)" },
  guideCenter: { position: "absolute", alignSelf: "center", alignItems: "center", gap: 3 },
  centerLabel: { color: "#fff", fontSize: 15, fontWeight: "800", textAlign: "center",
    backgroundColor: "rgba(0,0,0,0.48)", borderRadius: 10, paddingVertical: 5, paddingHorizontal: 10 },
  bottomBar: { position: "absolute", zIndex: 2, alignItems: "flex-end", gap: 16 },
  actionMessage: { flex: 1, maxWidth: 380, alignItems: "center", gap: 6, alignSelf: "flex-end" },
  hint: { color: "#fff", fontSize: 15, fontWeight: "700", textAlign: "center",
    backgroundColor: "rgba(0,0,0,0.48)", padding: 8, borderRadius: 10 },
  recordButton: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "#fff",
    alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)" },
  recordButtonInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#ed5361" },
  stopButton: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "#fff",
    alignItems: "center", justifyContent: "center", backgroundColor: "rgba(237,83,97,0.86)" },
  stopButtonInner: { width: 28, height: 28, borderRadius: 5, backgroundColor: "#fff" },
  doneButton: { width: 76, height: 76, borderRadius: 38, alignItems: "center", justifyContent: "center",
    gap: 3, backgroundColor: "#f4cf58" },
  infoRoot: { flex: 1, backgroundColor: "#0d1828", gap: 20 },
  infoTextBlock: { gap: 16, paddingVertical: 12 },
  infoText: { color: "#e9f2fc", fontSize: 16, lineHeight: 24 },
  error: { maxWidth: 520, color: "#ffe2e2", fontSize: 13, fontWeight: "700", textAlign: "center",
    backgroundColor: "rgba(75,12,22,0.85)", paddingVertical: 6, paddingHorizontal: 9, borderRadius: 8 },
});
