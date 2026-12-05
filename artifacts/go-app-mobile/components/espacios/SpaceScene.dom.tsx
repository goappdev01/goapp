'use dom';
import { incidentPresentation, INCIDENT_MARKER_SCALE } from './incidentPresentation';

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { buildHouse } from "./houseScene";
import { ROOM_LABELS, ROOM_SPAWNS, ROOM_VIEW_YAW } from "./rooms";
import { DEMO_MODEL_VERSION, type CameraPose, type RoomId, type SpaceIncident,
  type SpaceSceneMetrics, type SpatialSelectionEvent, type SurfaceAnchor } from "./spatialTypes";

type Props = {
  dom?: import("expo/dom").DOMProps;
  incidents: SpaceIncident[];
  provisionalAnchor: SurfaceAnchor | null;
  focusRequest: { key: number; camera: CameraPose } | null;
  overviewToken: number;
  active: boolean;
};

const rooms = Object.keys(ROOM_LABELS) as RoomId[];
const vector = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
const OVERVIEW_CENTER = new THREE.Vector3(6, 0.7, 5);

export default function SpaceScene({ incidents, provisionalAnchor, focusRequest, overviewToken, active }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<ReturnType<typeof buildHouse> | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const markerRef = useRef<THREE.Object3D[]>([]);
  const movementRef = useRef(new Set<string>());
  const anglesRef = useRef({ yaw: ROOM_VIEW_YAW.salon, pitch: 0 });
  const overviewRef = useRef({ yaw: -0.3, elevation: 0.95, distance: 24 });
  const modeRef = useRef<"overview" | "room" | "inspection">("overview");
  const activeRef = useRef(active); activeRef.current = active;
  const inspectTargetRef = useRef<(() => void) | null>(null);
  const jumpToRoomRef = useRef<(id: RoomId | "overview") => void>(() => {});
  const [location, setLocation] = useState<RoomId | "overview">("overview");
  const [inspecting, setInspecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notifyNative = (kind: "event" | "metrics" | "status" | "location", data: SpatialSelectionEvent | SpaceSceneMetrics | { roomId: RoomId | "overview" } | { kind: "ready" | "error"; message?: string }) => {
    try {
      const bridge = (window as Window & { ReactNativeWebView?: { postMessage: (message: string) => void } }).ReactNativeWebView;
      if (bridge) bridge.postMessage(JSON.stringify({ type: "GO_ESPACIOS", data: { kind, value: data } }));
    } catch (cause) {
      const details = cause instanceof Error ? cause.stack ?? cause.message : String(cause);
      console.warn(`[GO Espacios · mensaje ${kind}] ${details}`);
      setError(`No se pudo comunicar el visor: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  };
  const reportError = (message: string) => {
    setError(message); notifyNative("status", { kind: "error", message });
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    // The DOM view owns the whole native viewport: page scrolling must not move the route beneath it.
    const html = document.documentElement, body = document.body;
    const previous = { htmlOverflow: html.style.overflow, bodyOverflow: body.style.overflow,
      bodyMargin: body.style.margin, bodyTouchAction: body.style.touchAction };
    const restoreDocument = () => {
      html.style.overflow = previous.htmlOverflow; body.style.overflow = previous.bodyOverflow;
      body.style.margin = previous.bodyMargin; body.style.touchAction = previous.bodyTouchAction;
    };
    html.style.overflow = "hidden"; body.style.overflow = "hidden";
    body.style.margin = "0"; body.style.touchAction = "none";
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" }); }
    catch { restoreDocument(); reportError("No se pudo iniciar WebGL en este dispositivo. Comprueba que Expo Go esté actualizado."); return; }
    const buildStarted = performance.now();
    let world: ReturnType<typeof buildHouse>;
    try { world = buildHouse(); }
    catch { renderer.dispose(); restoreDocument(); reportError("No se pudo abrir la casa."); return; }
    worldRef.current = world;
    const ceilings = world.surfaces.filter(mesh => mesh.userData.surfaceId.endsWith(".techo"));
    ceilings.forEach(mesh => { mesh.visible = false; });
    const geometries = new Set(world.surfaces.map(mesh => mesh.geometry));
    const modelBytes = [...geometries].reduce((sum, geometry) => {
      let bytes = geometry.index?.array.byteLength ?? 0;
      for (const attribute of Object.values(geometry.attributes)) bytes += attribute.array.byteLength;
      return sum + bytes;
    }, 0);
    const textures = new Set<THREE.Texture>();
    world.scene.traverse(item => {
      if (!(item instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(item.material) ? item.material : [item.material]) {
        if (material instanceof THREE.MeshStandardMaterial && material.map) textures.add(material.map);
      }
    });
    // Estimated uncompressed texture pixels; actual GPU allocation is device-dependent.
    const textureBytes = [...textures].reduce((sum, texture) => {
      const image = texture.image as { width?: number; height?: number } | undefined;
      return sum + (image?.width ?? 0) * (image?.height ?? 0) * 4;
    }, 0);
    notifyNative("metrics", { modelBytes, textureBytes,
      processingMs: Math.round(performance.now() - buildStarted) });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(Math.max(1, root.clientWidth), Math.max(1, root.clientHeight));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.32;
    root.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(68, Math.max(1, root.clientWidth) / Math.max(1, root.clientHeight), 0.04, 80);
    camera.rotation.order = "YXZ";
    cameraRef.current = camera;

    const resize = () => {
      const width = Math.max(1, root.clientWidth), height = Math.max(1, root.clientHeight);
      camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize); observer.observe(root);

    let down: { pointerId: number; startX: number; startY: number; x: number; y: number; moved: boolean } | null = null;
    let longPressTimer: ReturnType<typeof setTimeout> | null = null;
    let longPressFired = false;
    const cancelLongPress = () => { if (longPressTimer) clearTimeout(longPressTimer); longPressTimer = null; };
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchDistance = 0;
    const distanceBetweenPointers = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const canvas = renderer.domElement;
    canvas.style.width = "100%"; canvas.style.height = "100%"; canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", event => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) down = { pointerId: event.pointerId,
        startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, moved: false };
      else { cancelLongPress(); if (down) down.moved = true; pinchDistance = distanceBetweenPointers(); }
      if (pointers.size === 1) {
        longPressFired = false;
        const { clientX, clientY } = event;
        longPressTimer = setTimeout(() => {
          longPressTimer = null;
          if (down && !down.moved && pointers.size === 1) {
            longPressFired = true;
            selectAt(clientX, clientY);
          }
        }, 550);
      }
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size > 1) {
        const nextDistance = distanceBetweenPointers();
        if (pinchDistance > 0 && nextDistance > 0) {
          const ratio = pinchDistance / nextDistance;
          if (modeRef.current === "overview") overviewRef.current.distance = THREE.MathUtils.clamp(overviewRef.current.distance * ratio, 10, 38);
          else { camera.fov = THREE.MathUtils.clamp(camera.fov * ratio, 12, 90); camera.updateProjectionMatrix(); }
        }
        pinchDistance = nextDistance;
        if (down) down.moved = true;
        return;
      }
      if (!down || down.pointerId !== event.pointerId) return;
      const dx = event.clientX - down.x, dy = event.clientY - down.y;
      if (Math.hypot(event.clientX - down.startX, event.clientY - down.startY) > 6) {
        down.moved = true; cancelLongPress();
      }
      if (down.moved) {
        if (modeRef.current === "overview") {
          overviewRef.current.yaw -= dx * 0.005;
          overviewRef.current.elevation = THREE.MathUtils.clamp(overviewRef.current.elevation + dy * 0.004, 0.38, 1.42);
        } else {
          anglesRef.current.yaw -= dx * 0.0045;
          anglesRef.current.pitch = THREE.MathUtils.clamp(anglesRef.current.pitch - dy * 0.0045, -1.3, 1.3);
        }
      }
      down.x = event.clientX; down.y = event.clientY;
    });
    const selectAt = (clientX: number, clientY: number, allowSurface = true) => {
      if (!worldRef.current) return;
      const rect = canvas.getBoundingClientRect();
      const mouse = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1,
        -(clientY - rect.top) / rect.height * 2 + 1);
      const raycaster = new THREE.Raycaster(); raycaster.setFromCamera(mouse, camera);
      // Inspection always targets the underlying surface, even beside an existing marker.
      const markers = modeRef.current === "inspection" ? []
        : markerRef.current.filter(item => item.userData.incidentId);
      const intersections = raycaster.intersectObjects([...markers, ...world.surfaces.filter(mesh => mesh.visible)], false);
      const hit = intersections[0]; if (!hit) return;
      if (typeof hit.object.userData.incidentId === "string") {
        notifyNative("event", { kind: "incident", id: hit.object.userData.incidentId }); return;
      }
      const metadata = hit.object.userData as { roomId?: RoomId; surfaceId?: string };
      if (!metadata.roomId || !metadata.surfaceId || !hit.face) return;
      // In the dollhouse view a tap enters the room; inspection takes place inside it.
      if (modeRef.current === "overview") { jumpToRoomRef.current(metadata.roomId); return; }
      if (!allowSurface) return;
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
      const anchor: SurfaceAnchor = {
        homeId: "go-espacios-demo-home", roomId: metadata.roomId, surfaceId: metadata.surfaceId,
        point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        normal: { x: normal.x, y: normal.y, z: normal.z },
        camera: { position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          yaw: anglesRef.current.yaw, pitch: anglesRef.current.pitch },
        modelVersion: DEMO_MODEL_VERSION,
      };
      notifyNative("event", { kind: "surface", anchor });
    };
    inspectTargetRef.current = () => {
      const rect = canvas.getBoundingClientRect();
      selectAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
    };
    canvas.addEventListener("pointerup", event => {
      cancelLongPress();
      pointers.delete(event.pointerId); pinchDistance = distanceBetweenPointers();
      const tapped = !!down && down.pointerId === event.pointerId && !down.moved && !longPressFired && pointers.size === 0;
      if (down?.pointerId === event.pointerId || pointers.size === 0) down = null;
      if (tapped) selectAt(event.clientX, event.clientY, false);
    });
    canvas.addEventListener("pointercancel", event => { cancelLongPress(); pointers.delete(event.pointerId); down = null; pinchDistance = 0; });
    canvas.addEventListener("wheel", event => {
      event.preventDefault();
      if (modeRef.current === "overview") overviewRef.current.distance = THREE.MathUtils.clamp(
        overviewRef.current.distance + Math.sign(event.deltaY) * 1.2, 10, 38);
      else { camera.fov = THREE.MathUtils.clamp(camera.fov + Math.sign(event.deltaY) * 4, 12, 90);
        camera.updateProjectionMatrix(); }
    }, { passive: false });

    const key = (event: KeyboardEvent, pressed: boolean) => {
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
        event.preventDefault();
        if (pressed) movementRef.current.add(event.code); else movementRef.current.delete(event.code);
      }
    };
    const keydown = (event: KeyboardEvent) => key(event, true);
    const keyup = (event: KeyboardEvent) => key(event, false);
    window.addEventListener("keydown", keydown); window.addEventListener("keyup", keyup);
    let frame = 0, last = performance.now(), previousRoom = "salon", reportedReady = false;
    const render = (now: number) => {
      const delta = Math.min(0.045, (now - last) / 1000); last = now;
      if (!activeRef.current) { frame = requestAnimationFrame(render); return; }
      try {
        if (modeRef.current === "overview") {
          const orbit = overviewRef.current, horizontal = Math.cos(orbit.elevation) * orbit.distance;
          camera.position.set(OVERVIEW_CENTER.x + Math.sin(orbit.yaw) * horizontal,
            OVERVIEW_CENTER.y + Math.sin(orbit.elevation) * orbit.distance,
            OVERVIEW_CENTER.z + Math.cos(orbit.yaw) * horizontal);
          camera.lookAt(OVERVIEW_CENTER);
        } else {
          camera.rotation.y = anglesRef.current.yaw; camera.rotation.x = anglesRef.current.pitch;
          const pressed = movementRef.current;
          const forward = (pressed.has("forward") || pressed.has("KeyW") || pressed.has("ArrowUp") ? 1 : 0)
            - (pressed.has("back") || pressed.has("KeyS") || pressed.has("ArrowDown") ? 1 : 0);
          const lateral = (pressed.has("right") || pressed.has("KeyD") || pressed.has("ArrowRight") ? 1 : 0)
            - (pressed.has("left") || pressed.has("KeyA") || pressed.has("ArrowLeft") ? 1 : 0);
          if (forward || lateral) {
            const yaw = anglesRef.current.yaw, speed = modeRef.current === "inspection" ? 0.48 : 1.9;
            const scale = delta * speed / Math.max(1, Math.hypot(forward, lateral));
            const clearance = modeRef.current === "inspection" ? 0.08 : 0.21;
            const nextX = camera.position.x + (-Math.sin(yaw) * forward + Math.cos(yaw) * lateral) * scale;
            const nextZ = camera.position.z + (-Math.cos(yaw) * forward - Math.sin(yaw) * lateral) * scale;
            const xStep = camera.position.clone(); xStep.x = nextX;
            if (world.isWalkable(xStep, clearance)) camera.position.x = nextX;
            const zStep = camera.position.clone(); zStep.z = nextZ;
            if (world.isWalkable(zStep, clearance)) camera.position.z = nextZ;
          }
          const currentRoom = world.roomAt(camera.position);
          if (currentRoom !== previousRoom) { previousRoom = currentRoom; setLocation(currentRoom); notifyNative("location", { roomId: currentRoom }); }
        }
        renderer.render(world.scene, camera);
        if (!reportedReady && root.clientWidth > 1 && root.clientHeight > 1) {
          reportedReady = true; notifyNative("status", { kind: "ready" });
        }
        frame = requestAnimationFrame(render);
      } catch {
        reportError("El visor 3D se detuvo al dibujar la vivienda. Puedes reintentarlo.");
      }
    };
    frame = requestAnimationFrame(render);
    return () => {
      cancelLongPress();
      cancelAnimationFrame(frame); observer.disconnect();
      inspectTargetRef.current = null;
      restoreDocument();
      window.removeEventListener("keydown", keydown); window.removeEventListener("keyup", keyup);
      movementRef.current.clear(); worldRef.current = null; cameraRef.current = null;
      renderer.dispose(); root.removeChild(canvas);
      const sceneGeometries = new Set<THREE.BufferGeometry>();
      const sceneMaterials = new Set<THREE.Material>();
      world.scene.traverse(item => {
        if (item instanceof THREE.Mesh) {
          sceneGeometries.add(item.geometry);
          const mats = Array.isArray(item.material) ? item.material : [item.material];
          mats.forEach(mat => sceneMaterials.add(mat));
        }
      });
      sceneGeometries.forEach(geometry => geometry.dispose());
      sceneMaterials.forEach(material => material.dispose());
      textures.forEach(texture => texture.dispose());
    };
  }, []);

  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    for (const marker of markerRef.current) {
      world.scene.remove(marker);
      if (marker instanceof THREE.Mesh) {
        marker.geometry.dispose(); (marker.material as THREE.Material).dispose();
      }
    }
    const markers: THREE.Object3D[] = [];
    const addMarker = (anchor: SurfaceAnchor, color: number, incidentId?: string) => {
      if (anchor.modelVersion !== DEMO_MODEL_VERSION) return;
      const point = vector(anchor.point), normal = vector(anchor.normal).normalize();
      const ring = new THREE.Mesh(new THREE.SphereGeometry(0.042 * INCIDENT_MARKER_SCALE, 12, 10),
        new THREE.MeshBasicMaterial({ color, depthTest: true }));
      ring.position.copy(point.addScaledVector(normal, 0.045));
      ring.userData = { incidentId }; world.scene.add(ring); markers.push(ring);
    };
    incidents.forEach(incident => addMarker(incident.anchor, incidentPresentation(incident.status).numeric, incident.id));
    if (provisionalAnchor) addMarker(provisionalAnchor, 0x5aaaff);
    markerRef.current = markers;
    return () => {
      markers.forEach(marker => {
        world.scene.remove(marker);
        if (marker instanceof THREE.Mesh) { marker.geometry.dispose(); (marker.material as THREE.Material).dispose(); }
      });
      if (markerRef.current === markers) markerRef.current = [];
    };
  }, [incidents, provisionalAnchor]);

  useEffect(() => {
    if (!focusRequest || !cameraRef.current) return;
    const camera = cameraRef.current;
    modeRef.current = "room";
    setInspecting(false);
    camera.near = 0.04;
    camera.fov = 68;
    camera.updateProjectionMatrix();
    worldRef.current?.surfaces.filter(mesh => mesh.userData.surfaceId.endsWith(".techo"))
      .forEach(mesh => { mesh.visible = true; });
    camera.position.copy(vector(focusRequest.camera.position));
    anglesRef.current = { yaw: focusRequest.camera.yaw, pitch: focusRequest.camera.pitch };
    if (worldRef.current) { const roomId = worldRef.current.roomAt(camera.position); setLocation(roomId); notifyNative("location", { roomId }); }
  }, [focusRequest]);

  const move = (direction: string, down: boolean) => {
    if (down) movementRef.current.add(direction); else movementRef.current.delete(direction);
  };
  const jumpToRoom = (id: RoomId | "overview") => {
    const overview = id === "overview";
    modeRef.current = overview ? "overview" : "room";
    setInspecting(false);
    movementRef.current.clear();
    worldRef.current?.surfaces.filter(mesh => mesh.userData.surfaceId.endsWith(".techo"))
      .forEach(mesh => { mesh.visible = !overview; });
    if (!overview) cameraRef.current?.position.copy(vector(ROOM_SPAWNS[id]));
    if (cameraRef.current) {
      cameraRef.current.near = 0.04;
      cameraRef.current.fov = overview ? 68 : id.startsWith("bano") ? 88 : 74;
      cameraRef.current.updateProjectionMatrix();
    }
    if (!overview) anglesRef.current = { yaw: ROOM_VIEW_YAW[id], pitch: 0 };
    setLocation(id); notifyNative("location", { roomId: id });
  };
  jumpToRoomRef.current = jumpToRoom;
  useEffect(() => { if (overviewToken > 0) jumpToRoomRef.current("overview"); }, [overviewToken]);
  const toggleInspection = () => {
    if (modeRef.current === "overview") return;
    const next = modeRef.current !== "inspection";
    modeRef.current = next ? "inspection" : "room";
    setInspecting(next);
    if (cameraRef.current) {
      cameraRef.current.near = next ? 0.012 : 0.04;
      cameraRef.current.fov = next ? Math.min(cameraRef.current.fov, 32) : Math.max(cameraRef.current.fov, 62);
      cameraRef.current.updateProjectionMatrix();
    }
  };
  const zoomBy = (direction: -1 | 1) => {
    if (modeRef.current === "overview") {
      overviewRef.current.distance = THREE.MathUtils.clamp(overviewRef.current.distance * (direction < 0 ? 0.82 : 1.22), 10, 38);
    } else if (cameraRef.current) {
      cameraRef.current.fov = THREE.MathUtils.clamp(cameraRef.current.fov * (direction < 0 ? 0.82 : 1.22), 12, 90);
      cameraRef.current.updateProjectionMatrix();
    }
  };
  const control = (symbol: string, direction: string, label: string) =>
    <button aria-label={label} onPointerDown={event => { event.preventDefault(); move(direction, true); }}
      onPointerUp={() => move(direction, false)} onPointerCancel={() => move(direction, false)}
      onPointerLeave={() => move(direction, false)} style={styles.move}>{symbol}</button>;

  return <div className="go-space-viewer" style={styles.root}>
    <style>{'.go-space-viewer button:active { filter: brightness(1.35); }'}</style>
    <div ref={rootRef} style={styles.canvas} aria-label="Vivienda tridimensional interactiva" />
    {error && <div role="alert" style={styles.error}>{error}</div>}
    <div style={styles.top}>
      <span style={styles.room}>{location === "overview" ? "Casa DEMO · 88 m²" : `DEMO · ${ROOM_LABELS[location]}`}</span>
      <select aria-label="Vista general o estancia" value={location}
        onChange={event => jumpToRoom(event.target.value as RoomId | "overview")} style={styles.select}>
        <option value="overview">Vista general · 88 m²</option>
        {rooms.map(id => <option key={id} value={id}>{ROOM_LABELS[id]}</option>)}
      </select>
    </div>
    {location !== "overview" && <div style={styles.actions}>
      <button aria-label="Volver a vista general" onClick={() => jumpToRoom("overview")} style={styles.action}>Vista general</button>
      <button aria-label={inspecting ? "Salir de inspección" : "Inspeccionar con precisión"}
        onClick={toggleInspection} style={styles.action}>{inspecting ? "Salir de inspección" : "Inspeccionar"}</button>
    </div>}
    <div style={styles.zoomControls}>
      <button aria-label="Acercar vista" onClick={() => zoomBy(-1)} style={styles.zoomButton}>＋</button>
      <button aria-label="Alejar vista" onClick={() => zoomBy(1)} style={styles.zoomButton}>−</button>
    </div>
    {inspecting && <>
      <div aria-hidden="true" style={styles.reticle}>＋</div>
      <button aria-label="Marcar punto central de la retícula" onClick={() => inspectTargetRef.current?.()}
        style={styles.markPoint}>Marcar punto central</button>
    </>}
    <div style={styles.hint}>{location === "overview"
      ? "Arrastra para girar · toca una estancia para entrar"
      : inspecting ? "Acércate despacio · apunta con la retícula · marca el punto"
      : "Arrastra para mirar · pellizca para acercar · mantén pulsado para marcar"}</div>
    {location !== "overview" && <div style={styles.pad}>
      <div>{control("↑", "forward", "Avanzar")}</div>
      <div style={{ display: "flex", gap: 5 }}>
        {control("←", "left", "Izquierda")}{control("↓", "back", "Retroceder")}{control("→", "right", "Derecha")}
      </div>
    </div>}
  </div>;
}

const styles: Record<string, React.CSSProperties> = {
  root: { width: "100%", height: "100vh", position: "relative", overflow: "hidden", background: "#172235", fontFamily: "system-ui, sans-serif", color: "white" },
  canvas: { position: "absolute", inset: 0 },
  top: { position: "absolute", left: 12, right: 68, top: 12, display: "flex", justifyContent: "space-between", gap: 8, pointerEvents: "none" },
  room: { background: "rgba(7,12,24,.78)", border: "1px solid #83b8ed", padding: "7px 11px", borderRadius: 12, fontWeight: 700, fontSize: 13 },
  select: { pointerEvents: "auto", background: "#111b2b", color: "white", border: "1px solid #83b8ed", borderRadius: 12, padding: "7px", maxWidth: "48%" },
  actions: { position: "absolute", left: 12, right: 68, top: 56, display: "flex", gap: 8, justifyContent: "space-between" },
  action: { minHeight: 38, padding: "6px 10px", borderRadius: 10, border: "1px solid #83b8ed", background: "rgba(7,12,24,.82)", color: "white", fontWeight: 700 },
  zoomControls: { position: "absolute", right: 12, top: 174, display: "flex", flexDirection: "column", gap: 7 },
  zoomButton: { width: 44, height: 44, borderRadius: 11, border: "1px solid #83b8ed", background: "rgba(7,12,24,.82)", color: "white", fontSize: 27, lineHeight: "30px" },
  reticle: { position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", color: "#7ad8ff", fontSize: 32, fontWeight: 300, textShadow: "0 1px 4px #000", pointerEvents: "none" },
  markPoint: { position: "absolute", right: 12, bottom: 18, minHeight: 44, padding: "8px 12px", borderRadius: 10, border: "1px solid #7ad8ff", background: "rgba(7,30,49,.9)", color: "white", fontWeight: 700 },
  hint: { position: "absolute", bottom: 126, left: 12, right: 12, textAlign: "center", fontSize: 12, textShadow: "0 1px 4px #000" },
  pad: { position: "absolute", bottom: 14, left: 14, display: "flex", flexDirection: "column", alignItems: "center", gap: 5, touchAction: "none" },
  move: { width: 46, height: 42, borderRadius: 12, border: "1px solid #93bce9", background: "rgba(12,24,39,.82)", color: "white", fontSize: 24, fontWeight: 700, touchAction: "none" },
  error: { position: "absolute", top: "40%", left: 18, right: 18, padding: 20, background: "#211b26", border: "1px solid #f58e8e", borderRadius: 12 },
};
