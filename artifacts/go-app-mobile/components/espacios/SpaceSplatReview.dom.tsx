'use dom';

import React, { useEffect, useRef, useState } from 'react';
import { createViewer, type ViewerHandle } from '@playcanvas/supersplat-viewer/viewer';
import { defaultSettings } from '@playcanvas/supersplat-viewer/settings';

type Props = { dom?: import('expo/dom').DOMProps; sourceUrl: string };

/** Visual-only Gaussian scene. Mesh picking remains in SpaceModelReview until alignment is verified. */
export default function SpaceSplatReview({ sourceUrl }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<ViewerHandle | null>(null);
  const [message, setMessage] = useState('Abriendo vista realista…');
  const [mode, setMode] = useState<'general' | 'interior'>('general');

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !sourceUrl) return;
    let active = true;
    const send = (kind: 'ready' | 'error', value: unknown) => {
      try { (window as Window & { ReactNativeWebView?: { postMessage: (value: string) => void } })
        .ReactNativeWebView?.postMessage(JSON.stringify({ type: 'GO_SPACE_SPLAT', kind, value })); }
      catch { /* The visible status remains available when the native bridge closes. */ }
    };
    void createViewer({ container: root, contentUrl: sourceUrl, contentFilename: 'scene.sog',
      settings: defaultSettings(), renderer: 'webgl', ui: false, noanim: true, nofx: true,
      budget: 1 }).then(viewer => {
      if (!active) { viewer.destroy(); return; }
      viewerRef.current = viewer;
      const onLoaded = () => { if (!active) return; setMessage(''); send('ready', { visualOnly: true }); };
      if (viewer.state.loaded) onLoaded();
      else viewer.events.on('loaded:changed', onLoaded);
    }).catch(cause => {
      if (!active) return;
      setMessage('No se pudo abrir la vista realista. Puedes volver a la malla.');
      send('error', cause instanceof Error ? cause.message : 'SPLAT_LOAD_FAILED');
    });
    return () => { active = false; viewerRef.current?.destroy(); viewerRef.current = null; };
  }, [sourceUrl]);

  const changeMode = () => {
    const viewer = viewerRef.current;
    if (!viewer?.state.loaded) return;
    const next = mode === 'general' ? 'interior' : 'general';
    if (next === 'general') viewer.frameScene();
    else { viewer.state.cameraMode = 'fly'; viewer.resetCamera(); }
    setMode(next);
  };
  const startMove = (x: number, z: number) => {
    const viewer = viewerRef.current;
    if (viewer?.state.loaded) viewer.setMoveInput(x, z);
  };

  return <div className="go-space-viewer" style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh',
    overflow: 'hidden', touchAction: 'none', background: '#132139' }}>
    <style>{'.go-space-viewer button:active { filter: brightness(1.35); }'}</style>
    <div ref={rootRef} style={{ position: 'absolute', inset: 0, touchAction: 'none' }} />
    <button type="button" onClick={changeMode} style={{ position: 'absolute', right: 8, top: 8,
      zIndex: 3, minHeight: 44, padding: '7px 12px', borderRadius: 9,
      color: '#fff', background: 'rgba(5,20,40,.84)', border: '1px solid #9db8d8' }}>
      {mode === 'general' ? 'Recorrer interior' : 'Vista general'}
    </button>
    {mode === 'interior' && <div style={{ position: 'absolute', bottom: 12, left: 12,
      zIndex: 3, display: 'flex', gap: 8, touchAction: 'none' }}>
      {(['←', '↑', '↓', '→'] as const).map(symbol => {
        const [x, z] = symbol === '←' ? [-1, 0] : symbol === '→' ? [1, 0]
          : symbol === '↑' ? [0, 1] : [0, -1];
        return <button key={symbol} type="button" aria-label={{ '←': 'Ir a la izquierda',
          '↑': 'Avanzar', '↓': 'Retroceder', '→': 'Ir a la derecha' }[symbol]}
          onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); startMove(x, z); }}
          onPointerUp={() => startMove(0, 0)} onPointerCancel={() => startMove(0, 0)}
          style={{ minWidth: 44, minHeight: 44, color: '#fff', fontSize: 22,
            background: 'rgba(5,20,40,.84)', border: '1px solid #9db8d8', borderRadius: 9 }}>{symbol}</button>;
      })}
    </div>}
    {!!message && <div role="status" style={{ position: 'absolute', left: 8, right: 8, bottom: 8,
      zIndex: 4, padding: 8, borderRadius: 8, color: '#fff', background: 'rgba(4,12,22,.86)' }}>{message}</div>}
  </div>;
}
