'use dom';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SpatialAnchorV2 } from './spaceAssetContract';

type Props = { dom?: import('expo/dom').DOMProps; sourceUrl: string; spaceId: string;
  versionId: string; clearSelectionToken: number; savedAnchors: SpatialAnchorV2[];
  focusRequest: { token: number; anchor: SpatialAnchorV2 } | null };

export default function SpaceModelReview({ sourceUrl, spaceId, versionId,
  clearSelectionToken, savedAnchors, focusRequest }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<THREE.Mesh | null>(null);
  const clearRef = useRef<(() => void) | null>(null);
  const savedGroupRef = useRef<THREE.Group | null>(null);
  const focusRef = useRef<((anchor: SpatialAnchorV2) => void) | null>(null);
  const focusRequestRef = useRef(focusRequest);
  const savedAnchorsRef = useRef(savedAnchors);
  focusRequestRef.current = focusRequest;
  savedAnchorsRef.current = savedAnchors;
  const [message, setMessage] = useState('Cargando malla privada…');
  const send = (kind: 'ready' | 'error' | 'selection', value: unknown) => {
    try {
      (window as Window & { ReactNativeWebView?: { postMessage: (message: string) => void } })
        .ReactNativeWebView?.postMessage(JSON.stringify({ type: 'GO_SPACE_MODEL', kind, value }));
    } catch { setMessage('No se pudo comunicar el punto seleccionado.'); }
  };

  useEffect(() => { clearRef.current?.(); }, [clearSelectionToken]);
  useEffect(() => {
    const group = savedGroupRef.current;
    if (!group) return;
    for (const child of [...group.children]) {
      group.remove(child);
      if (child instanceof THREE.Mesh) { child.geometry.dispose();
        (child.material as THREE.Material).dispose(); }
    }
    for (const anchor of savedAnchors) {
      if (anchor.spaceId !== spaceId || anchor.versionId !== versionId
        || anchor.location.mode !== 'mesh3d') continue;
      const point = anchor.location.point;
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffc533, depthTest: false }));
      pin.position.set(point.x, point.y, point.z); pin.renderOrder = 998; group.add(pin);
    }
  }, [savedAnchors, spaceId, versionId]);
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
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.01, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x39e6bd, depthTest: false }));
    marker.visible = false; marker.renderOrder = 999; scene.add(marker); markerRef.current = marker;
    const savedGroup = new THREE.Group(); scene.add(savedGroup); savedGroupRef.current = savedGroup;
    for (const anchor of savedAnchorsRef.current) {
      if (anchor.spaceId !== spaceId || anchor.versionId !== versionId
        || anchor.location.mode !== 'mesh3d') continue;
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffc533, depthTest: false }));
      pin.position.set(anchor.location.point.x, anchor.location.point.y, anchor.location.point.z);
      pin.renderOrder = 998; savedGroup.add(pin);
    }
    clearRef.current = () => { marker.visible = false; };
    focusRef.current = anchor => {
      if (anchor.spaceId !== spaceId || anchor.versionId !== versionId
        || anchor.location.mode !== 'mesh3d') return;
      const loc = anchor.location;
      camera.position.set(loc.camera.position.x, loc.camera.position.y, loc.camera.position.z);
      controls.target.set(loc.point.x, loc.point.y, loc.point.z);
      controls.update();
      marker.position.set(loc.point.x, loc.point.y, loc.point.z); marker.visible = true;
    };
    const resize = () => { const width = Math.max(1, root.clientWidth), height = Math.max(1, root.clientHeight);
      camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height); };
    const observer = new ResizeObserver(resize); observer.observe(root);
    let start: { id: number; x: number; y: number } | null = null;
    let fingers = 0, timer: ReturnType<typeof setTimeout> | null = null;
    const cancel = () => { if (timer) clearTimeout(timer); timer = null; };
    const select = (x: number, y: number) => {
      if (!selected || !surfaces.length) return;
      const rect = canvas.getBoundingClientRect();
      const mouse = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1,
        -((y - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(mouse, camera);
      const hit = ray.intersectObjects(surfaces, false)[0];
      if (!hit?.face) return;
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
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
      fingers++;
      if (fingers !== 1) { cancel(); start = null; return; }
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
      timer = setTimeout(() => {
        if (start?.id === event.pointerId && fingers === 1)
          select(start.x, start.y);
        timer = null;
      }, 550);
    };
    const move = (event: PointerEvent) => {
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8)
        { cancel(); start = null; }
    };
    const up = () => { fingers = Math.max(0, fingers - 1); cancel(); start = null; };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    const animate = () => { if (!live) return; controls.update(); renderer.render(scene, camera);
      frame = requestAnimationFrame(animate); };
    frame = requestAnimationFrame(animate);
    void new GLTFLoader().loadAsync(sourceUrl).then(gltf => {
      if (!live) return;
      selected = gltf.scene; scene.add(gltf.scene);
      let index = 0;
      selected.traverse(node => { if (node instanceof THREE.Mesh) {
        node.userData.surfaceId = `mesh-${index++}`; surfaces.push(node); } });
      if (!surfaces.length) throw Error('La malla no contiene superficies seleccionables.');
      const box = new THREE.Box3().setFromObject(selected);
      const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(size.length() / 2, 0.01);
      camera.position.copy(center).add(new THREE.Vector3(radius * 1.3, radius * 0.8, radius * 1.3));
      camera.near = Math.max(radius / 10000, 0.0001); camera.far = radius * 100;
      camera.updateProjectionMatrix(); controls.target.copy(center);
      controls.minDistance = Math.max(radius / 1000, 0.001); controls.maxDistance = radius * 8;
      marker.scale.setScalar(Math.max(radius * 0.008, 0.001));
      for (const pin of savedGroup.children) pin.scale.setScalar(Math.max(radius * 0.8, 0.1));
      controls.update(); setMessage('');
      if (focusRequestRef.current) focusRef.current?.(focusRequestRef.current.anchor);
      send('ready', { surfaces: surfaces.length, calibratedMeters: false });
    }).catch(error => { if (live) { setMessage('No se pudo abrir la malla privada.');
      send('error', error instanceof Error ? error.message : 'MODEL_LOAD_FAILED'); } });
    return () => {
      live = false; cancel(); cancelAnimationFrame(frame); observer.disconnect();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      controls.dispose(); scene.traverse(node => { if (node instanceof THREE.Mesh) {
        node.geometry.dispose(); for (const material of Array.isArray(node.material) ? node.material : [node.material])
          material.dispose(); } });
      renderer.dispose(); if (canvas.parentNode === root) root.removeChild(canvas);
      clearRef.current = null; markerRef.current = null; savedGroupRef.current = null; focusRef.current = null;
    };
  }, [sourceUrl, spaceId, versionId]);

  // React must never reconcile the element that owns the imperatively mounted WebGL canvas.
  // In particular, hiding the loading message after ready must not remove that canvas.
  return <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', overflow: 'hidden', touchAction: 'none' }}>
    <div ref={rootRef} style={{ position: 'absolute', inset: 0, overflow: 'hidden', touchAction: 'none' }} />
    <div style={{ position: 'absolute', zIndex: 2, left: 8, right: 8, bottom: 8,
      color: '#fff', background: 'rgba(4,12,22,.78)', borderRadius: 8, padding: 6,
      fontSize: 12, pointerEvents: 'none', display: message ? 'block' : 'none' }}>{message}</div>
  </div>;
}
