'use dom';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SpatialAnchorV2 } from './spaceAssetContract';
import { interiorLookAfterDrag, savedCameraDirection, worldSurfaceNormal } from './spaceModelCoordinates';
import { incidentPinColor } from './modelIncidentHelpers';
import { INCIDENT_MARKER_SCALE } from './incidentPresentation';
import { modelSurfaceIdentity } from './modelSurfaceIdentity';
import type { CameraPose } from './spatialTypes';

export type SpaceResourceMarker = { id: string; color: string; anchor: SpatialAnchorV2 };
const noResourceMarkers: SpaceResourceMarker[] = [];

function updateResourcePins(group: THREE.Group, markers: SpaceResourceMarker[], spaceId: string, versionId: string) {
  for (const child of [...group.children]) {
    group.remove(child);
    if (child instanceof THREE.Mesh) { child.geometry.dispose(); (child.material as THREE.Material).dispose(); }
  }
  for (const { id, color, anchor } of markers) {
    if (anchor.spaceId !== spaceId || anchor.versionId !== versionId
      || anchor.location.mode !== 'mesh3d' || anchor.location.frameId !== versionId) continue;
    const point = anchor.location.point;
    if (![point.x, point.y, point.z].every(Number.isFinite)) continue;
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12),
      new THREE.MeshBasicMaterial({ color: /^#[\da-f]{6}$/i.test(color) ? color : '#a16207', depthTest: false }));
    pin.userData.resourceId = id;
    pin.scale.setScalar(Math.max(Number(group.userData.radius) || 1, 0.1));
    pin.position.set(point.x, point.y, point.z); pin.renderOrder = 997; group.add(pin);
  }
}

type Props = { dom?: import('expo/dom').DOMProps; sourceUrl: string; spaceId: string;
  versionId: string; clearSelectionToken: number; initialCamera?: CameraPose;
  savedIncidents: { id: string; status: string; anchor: SpatialAnchorV2 }[];
  focusRequest: { token: number; anchor: SpatialAnchorV2 } | null;
  resourceMarkers?: SpaceResourceMarker[]; selectionEnabled?: boolean };

export default function SpaceModelReview({ sourceUrl, spaceId, versionId,
  clearSelectionToken, savedIncidents, focusRequest, initialCamera,
  resourceMarkers = noResourceMarkers, selectionEnabled = true }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<THREE.Mesh | null>(null);
  const clearRef = useRef<(() => void) | null>(null);
  const savedGroupRef = useRef<THREE.Group | null>(null);
  const resourceGroupRef = useRef<THREE.Group | null>(null);
  const resourceMarkersRef = useRef(resourceMarkers);
  const selectionEnabledRef = useRef(selectionEnabled);
  const focusRef = useRef<((anchor: SpatialAnchorV2) => void) | null>(null);
  const navigationRef = useRef<((mode: 'general' | 'interior') => void) | null>(null);
  const moveRef = useRef({ forward: 0, right: 0 });
  const [navigationMode, setNavigationMode] = useState<'general' | 'interior'>('general');
  const focusRequestRef = useRef(focusRequest);
  const savedAnchorsRef = useRef(savedIncidents);
  const initialCameraRef = useRef(initialCamera);
  focusRequestRef.current = focusRequest;
  savedAnchorsRef.current = savedIncidents;
  initialCameraRef.current = initialCamera;
  resourceMarkersRef.current = resourceMarkers;
  selectionEnabledRef.current = selectionEnabled;
  const [message, setMessage] = useState('Cargando malla privada…');
  const send = (kind: 'ready' | 'error' | 'progress' | 'selection' | 'incident' | 'resource', value: unknown) => {
    try {
      (window as Window & { ReactNativeWebView?: { postMessage: (message: string) => void } })
        .ReactNativeWebView?.postMessage(JSON.stringify({ type: 'GO_SPACE_MODEL', spaceId, versionId, kind, value }));
    } catch { setMessage('No se pudo comunicar el punto seleccionado.'); }
  };

  useEffect(() => { clearRef.current?.(); }, [clearSelectionToken]);
  useEffect(() => {
    if (resourceGroupRef.current) updateResourcePins(resourceGroupRef.current, resourceMarkers, spaceId, versionId);
  }, [resourceMarkers, spaceId, versionId]);
  useEffect(() => {
    const group = savedGroupRef.current;
    if (!group) return;
    for (const child of [...group.children]) {
      group.remove(child);
      if (child instanceof THREE.Mesh) { child.geometry.dispose();
        (child.material as THREE.Material).dispose(); }
    }
    for (const { id, status, anchor } of savedIncidents) {
      if (anchor.spaceId !== spaceId || anchor.versionId !== versionId
        || anchor.location.mode !== 'mesh3d') continue;
      const point = anchor.location.point;
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.008 * INCIDENT_MARKER_SCALE, 10, 10),
        new THREE.MeshBasicMaterial({ color: incidentPinColor(status), depthTest: false }));
      pin.userData.incidentId = id;
      pin.scale.setScalar(Math.max((Number(group.userData.radius) || 1) * 0.8, 0.1));
      pin.position.set(point.x, point.y, point.z); pin.renderOrder = 998; group.add(pin);
    }
  }, [savedIncidents, spaceId, versionId]);
  useEffect(() => { if (focusRequest) focusRef.current?.(focusRequest.anchor); }, [focusRequest?.token]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !sourceUrl || !spaceId || !versionId) return;
    let live = true, frame = 0, selected: THREE.Group | null = null;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' }); }
    catch { setMessage('WebGL no está disponible en este dispositivo.'); send('error', 'WEBGL_UNAVAILABLE'); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(Math.max(1, root.clientWidth), Math.max(1, root.clientHeight));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    root.appendChild(renderer.domElement);
    const canvas = renderer.domElement;
    canvas.style.touchAction = 'none';
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#132139');
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6c7482, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(4, 8, 5); scene.add(sun);
    const camera = new THREE.PerspectiveCamera(60, Math.max(1, root.clientWidth) / Math.max(1, root.clientHeight), 0.002, 10000);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.enablePan = true; controls.minDistance = 0.005;
    controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    const surfaces: THREE.Mesh[] = [];
    let loadedCenter: THREE.Vector3 | null = null;
    let loadedRadius = 1;
    let currentMode: 'general' | 'interior' = 'general';
    let yaw = 0, pitch = 0;
    const setLook = () => camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    const switchMode = (mode: 'general' | 'interior') => {
      if (!loadedCenter || currentMode === mode) return;
      currentMode = mode; moveRef.current = { forward: 0, right: 0 };
      if (mode === 'interior') {
        const recorded = initialCameraRef.current;
        const facing = recorded ? savedCameraDirection(recorded.yaw, recorded.pitch)
          : camera.getWorldDirection(new THREE.Vector3()).normalize();
        if (recorded) camera.position.set(recorded.position.x, recorded.position.y, recorded.position.z);
        else camera.position.copy(loadedCenter);
        yaw = Math.atan2(-facing.x, -facing.z);
        pitch = Math.asin(Math.max(-0.95, Math.min(0.95, facing.y)));
        setLook(); controls.enabled = false;
      } else {
        camera.position.copy(loadedCenter).add(new THREE.Vector3(loadedRadius * 1.3,
          loadedRadius * 0.8, loadedRadius * 1.3));
        controls.target.copy(loadedCenter); controls.enabled = true; controls.update();
      }
      setNavigationMode(mode);
    };
    navigationRef.current = switchMode;
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.01, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x39e6bd, depthTest: false }));
    marker.visible = false; marker.renderOrder = 999; scene.add(marker); markerRef.current = marker;
    const savedGroup = new THREE.Group(); scene.add(savedGroup); savedGroupRef.current = savedGroup;
    const resourceGroup = new THREE.Group(); scene.add(resourceGroup); resourceGroupRef.current = resourceGroup;
    updateResourcePins(resourceGroup, resourceMarkersRef.current, spaceId, versionId);
    for (const { id, status, anchor } of savedAnchorsRef.current) {
      if (anchor.spaceId !== spaceId || anchor.versionId !== versionId
        || anchor.location.mode !== 'mesh3d') continue;
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.008 * INCIDENT_MARKER_SCALE, 10, 10),
        new THREE.MeshBasicMaterial({ color: incidentPinColor(status), depthTest: false }));
      pin.userData.incidentId = id;
      pin.position.set(anchor.location.point.x, anchor.location.point.y, anchor.location.point.z);
      pin.renderOrder = 998; savedGroup.add(pin);
    }
    clearRef.current = () => { marker.visible = false; };
    focusRef.current = anchor => {
      if (anchor.spaceId !== spaceId || anchor.versionId !== versionId
        || anchor.location.mode !== 'mesh3d') return;
      const loc = anchor.location;
      if (currentMode === 'interior') switchMode('general');
      camera.position.set(loc.camera.position.x, loc.camera.position.y, loc.camera.position.z);
      // An off-centre raycast point is not the camera's look-at target. Reconstruct the
      // persisted orientation rather than turning the camera towards the marker.
      const direction = savedCameraDirection(loc.camera.yaw, loc.camera.pitch);
      const distance = Math.max(camera.position.distanceTo(new THREE.Vector3(loc.point.x, loc.point.y, loc.point.z)), 0.001);
      controls.target.copy(camera.position).addScaledVector(direction, distance);
      controls.update();
      marker.position.set(loc.point.x, loc.point.y, loc.point.z); marker.visible = true;
    };
    const resize = () => { const width = Math.max(1, root.clientWidth), height = Math.max(1, root.clientHeight);
      camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height); };
    const observer = new ResizeObserver(resize); observer.observe(root);
    let start: { id: number; x: number; y: number } | null = null;
    let navigationStart: { id: number; x: number; y: number } | null = null;
    const touches = new Map<number, { x: number; y: number }>();
    let pinchDistance: number | null = null;
    let fingers = 0, selectionFired = false, timer: ReturnType<typeof setTimeout> | null = null;
    const cancel = () => { if (timer) clearTimeout(timer); timer = null; };
    const select = (x: number, y: number) => {
      if (!selectionEnabledRef.current || !selected || !surfaces.length) return;
      const rect = canvas.getBoundingClientRect();
      const mouse = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1,
        -((y - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(mouse, camera);
      const hit = ray.intersectObjects(surfaces, false)[0];
      if (!hit?.face) return;
      const normal = worldSurfaceNormal(hit.face.normal, hit.object.matrixWorld);
      const direction = camera.getWorldDirection(new THREE.Vector3());
      const anchor: SpatialAnchorV2 = { spaceId, versionId, roomId: null,
        location: { mode: 'mesh3d', frameId: versionId,
          surfaceId: String(hit.object.userData.surfaceId ?? ''),
          point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
          normal: { x: normal.x, y: normal.y, z: normal.z },
          camera: { position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
            yaw: Math.atan2(direction.x, direction.z), pitch: Math.asin(direction.y) },
          calibratedMeters: false } };
      marker.position.copy(hit.point).addScaledVector(normal, marker.scale.x * 0.01);
      marker.visible = true;
      send('selection', anchor);
    };
    const down = (event: PointerEvent) => {
      canvas.setPointerCapture(event.pointerId);
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY }); fingers = touches.size;
      selectionFired = false;
      if (fingers !== 1) {
        cancel(); start = null; navigationStart = null;
        const [a, b] = [...touches.values()];
        pinchDistance = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
        return;
      }
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
      navigationStart = { ...start };
      if (selectionEnabledRef.current) timer = setTimeout(() => {
        if (start?.id === event.pointerId && fingers === 1) {
          selectionFired = true; select(start.x, start.y);
        }
        timer = null;
      }, 550);
    };
    const move = (event: PointerEvent) => {
      if (touches.has(event.pointerId)) touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (currentMode === 'interior' && touches.size === 2) {
        const [a, b] = [...touches.values()], distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDistance !== null) {
          const amount = THREE.MathUtils.clamp((distance - pinchDistance) * loadedRadius * 0.001,
            -loadedRadius * 0.08, loadedRadius * 0.08);
          if (Math.abs(amount) > 0) {
            const direction = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(Math.sign(amount));
            const ray = new THREE.Raycaster(camera.position, direction, 0,
              Math.abs(amount) + Math.max(loadedRadius * 0.01, 0.01));
            if (!ray.intersectObjects(surfaces, false).length) camera.position.addScaledVector(direction, Math.abs(amount));
          }
        }
        pinchDistance = distance; return;
      }
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8)
        { cancel(); start = null; }
      if (currentMode === 'interior' && navigationStart?.id === event.pointerId && fingers === 1) {
        const dx = event.clientX - navigationStart.x, dy = event.clientY - navigationStart.y;
        if (Math.abs(dx) + Math.abs(dy) > 1) {
          const nextLook = interiorLookAfterDrag(yaw, pitch, dx, dy);
          yaw = nextLook.yaw; pitch = nextLook.pitch;
          setLook(); navigationStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
        }
      }
    };
    const up = (event: PointerEvent) => {
      if (event.type === 'pointerup' && start?.id === event.pointerId && fingers === 1 && !selectionFired
        && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 8) {
        const rect = canvas.getBoundingClientRect();
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
          -(event.clientY - rect.top) / rect.height * 2 + 1), camera);
        const resource = ray.intersectObjects(resourceGroup.children, false)[0]?.object;
        if (typeof resource?.userData.resourceId === 'string') send('resource', resource.userData.resourceId);
        else {
          const pin = ray.intersectObjects(savedGroup.children, false)[0]?.object;
          if (typeof pin?.userData.incidentId === 'string') send('incident', pin.userData.incidentId);
        }
      }
      touches.delete(event.pointerId); fingers = touches.size; pinchDistance = null;
      cancel(); start = null; navigationStart = null;
    };
    const key = (event: KeyboardEvent, pressed: boolean) => {
      if (currentMode !== 'interior') return;
      const value = pressed ? 1 : 0;
      if (event.code === 'KeyW' || event.code === 'ArrowUp') moveRef.current.forward = value;
      if (event.code === 'KeyS' || event.code === 'ArrowDown') moveRef.current.forward = -value;
      if (event.code === 'KeyD' || event.code === 'ArrowRight') moveRef.current.right = value;
      if (event.code === 'KeyA' || event.code === 'ArrowLeft') moveRef.current.right = -value;
    };
    const keyDown = (event: KeyboardEvent) => key(event, true);
    const keyUp = (event: KeyboardEvent) => key(event, false);
    window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    let previousFrame = performance.now();
    const animate = () => { if (!live) return;
      const now = performance.now(), dt = Math.min(0.05, Math.max(0, (now - previousFrame) / 1000));
      previousFrame = now;
      if (currentMode === 'interior') {
        const input = moveRef.current;
        const forward = camera.getWorldDirection(new THREE.Vector3()); forward.y = 0; forward.normalize();
        const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
        const delta = forward.multiplyScalar(input.forward).addScaledVector(right, input.right);
        if (delta.lengthSq() > 0) {
          const step = delta.normalize().multiplyScalar(loadedRadius * 0.12 * dt);
          const collision = new THREE.Raycaster(camera.position, step.clone().normalize(), 0,
            step.length() + Math.max(loadedRadius * 0.01, 0.01));
          if (!collision.intersectObjects(surfaces, false).length) camera.position.add(step);
        }
      } else controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(animate); };
    frame = requestAnimationFrame(animate);
    let lastProgressAt = 0;
    void new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(sourceUrl, event => {
      if (!live || performance.now() - lastProgressAt < 500) return;
      lastProgressAt = performance.now();
      send('progress', { loaded: event.loaded, total: event.total });
    }).then(gltf => {
      if (!live) return;
      selected = gltf.scene; scene.add(gltf.scene);
      let index = 0;
      selected.traverse(node => {
        if (node instanceof THREE.Points && node.material instanceof THREE.PointsMaterial) {
          node.material.size = 3; node.material.sizeAttenuation = false; node.material.toneMapped = false;
        }
        if (node instanceof THREE.Mesh) {
          if (node.userData.inspectionGeometry === true) for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            material.colorWrite = false; material.depthWrite = false;
          }
          node.userData.surfaceId = modelSurfaceIdentity(node.userData, index++); surfaces.push(node);
        }
      });
      if (!surfaces.length) throw Error('La malla no contiene superficies seleccionables.');
      const box = new THREE.Box3().setFromObject(selected);
      const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(size.length() / 2, 0.01);
      loadedCenter = center.clone(); loadedRadius = radius;
      savedGroup.userData.radius = radius;
      resourceGroup.userData.radius = radius;
      camera.position.copy(center).add(new THREE.Vector3(radius * 1.3, radius * 0.8, radius * 1.3));
      camera.near = Math.max(radius / 10000, 0.0001); camera.far = radius * 100;
      camera.updateProjectionMatrix(); controls.target.copy(center);
      controls.minDistance = Math.max(radius / 1000, 0.001); controls.maxDistance = radius * 8;
      marker.scale.setScalar(Math.max(radius * 0.008, 0.001));
      for (const pin of savedGroup.children) pin.scale.setScalar(Math.max(radius * 0.8, 0.1));
      for (const pin of resourceGroup.children) pin.scale.setScalar(Math.max(radius, 0.1));
      controls.update(); setMessage('');
      if (focusRequestRef.current) focusRef.current?.(focusRequestRef.current.anchor);
      else if (initialCameraRef.current) switchMode('interior');
      send('ready', { surfaces: surfaces.length, calibratedMeters: false });
    }).catch(error => { if (live) { setMessage('No se pudo abrir la malla privada.');
      send('error', error instanceof Error ? error.message : 'MODEL_LOAD_FAILED'); } });
    return () => {
      live = false; cancel(); cancelAnimationFrame(frame); observer.disconnect();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      controls.dispose(); scene.traverse(node => { if (node instanceof THREE.Mesh || node instanceof THREE.Points) {
        node.geometry.dispose(); for (const material of Array.isArray(node.material) ? node.material : [node.material])
          { for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
            material.dispose(); } } });
      renderer.dispose(); if (canvas.parentNode === root) root.removeChild(canvas);
      window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp);
      clearRef.current = null; markerRef.current = null; savedGroupRef.current = null; resourceGroupRef.current = null; focusRef.current = null;
      navigationRef.current = null; moveRef.current = { forward: 0, right: 0 };
    };
  }, [sourceUrl, spaceId, versionId]);

  // React must never reconcile the element that owns the imperatively mounted WebGL canvas.
  // In particular, hiding the loading message after ready must not remove that canvas.
  return <div className="go-space-viewer" style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', overflow: 'hidden', touchAction: 'none' }}>
    <style>{'.go-space-viewer button:active { filter: brightness(1.35); }'}</style>
    <div ref={rootRef} style={{ position: 'absolute', inset: 0, overflow: 'hidden', touchAction: 'none' }} />
    <button type="button" onClick={() => navigationRef.current?.(navigationMode === 'general' ? 'interior' : 'general')}
      style={{ position: 'absolute', top: 8, right: 8, zIndex: 3, minHeight: 44, padding: '7px 12px',
        color: '#fff', background: 'rgba(5,20,40,.84)', border: '1px solid #9db8d8', borderRadius: 9 }}>
      {navigationMode === 'general' ? 'Recorrer interior' : 'Vista general'}
    </button>
    {navigationMode === 'interior' && <div style={{ position: 'absolute', bottom: 12, left: 12, zIndex: 3,
      display: 'flex', gap: 8, touchAction: 'none' }}>
      {(['←', '↑', '↓', '→'] as const).map(symbol => {
        const direction = symbol === '←' ? { forward: 0, right: -1 } : symbol === '→'
          ? { forward: 0, right: 1 } : symbol === '↑' ? { forward: 1, right: 0 } : { forward: -1, right: 0 };
        return <button key={symbol} type="button" aria-label={{ '←': 'Ir a la izquierda', '↑': 'Avanzar',
          '↓': 'Retroceder', '→': 'Ir a la derecha' }[symbol]}
          onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); moveRef.current = direction; }}
          onPointerUp={() => { moveRef.current = { forward: 0, right: 0 }; }}
          onPointerCancel={() => { moveRef.current = { forward: 0, right: 0 }; }}
          style={{ minWidth: 44, minHeight: 44, color: '#fff', fontSize: 22,
            background: 'rgba(5,20,40,.84)', border: '1px solid #9db8d8', borderRadius: 9 }}>{symbol}</button>;
      })}
    </div>}
    <div style={{ position: 'absolute', zIndex: 2, left: 8, right: 8, bottom: 8,
      color: '#fff', background: 'rgba(4,12,22,.78)', borderRadius: 8, padding: 6,
      fontSize: 12, pointerEvents: 'none', display: message ? 'block' : 'none' }}>{message}</div>
  </div>;
}
