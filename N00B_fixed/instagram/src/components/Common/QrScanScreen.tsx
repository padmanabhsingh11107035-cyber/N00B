import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { ArrowLeft, Flashlight, FlashlightOff, Image as ImageIcon, QrCode, SwitchCamera } from 'lucide-react';
import type { User } from '../../types';
import './qrScanScreen.css';

// The one QR scanner page of NOOB, full screen, in the layout of a payment-app scanner: a big camera card with the back arrow and a large title, a row of four tools under the
// picture (My QR, Gallery, Torch, Zoom), a pill to type a name instead, and nothing else. Every picture is read on the phone (jsQR), nothing is uploaded.
//   onCode(text): called for every QR code read. Return a sentence to show and keep scanning (a wrong code, a person not found), or nothing when it is handled (the camera then stops).
interface QrScanScreenProps {
  title?: string;
  hint?: string;
  onClose: () => void;
  onCode: (text: string) => Promise<string | void> | string | void;
  /** "My QR": opens the person's own code. The button is not shown without it. */
  onMyQr?: () => void;
  /** The pill under the camera. With `search` + `onPick` the person types a name and picks from the answers; with only `onPress` it just calls it (for example to go back to a list). */
  manual?: { placeholder: string; search?: (query: string) => Promise<User[]>; onPick?: (user: User) => void; onPress?: () => void };
}

type TrackCaps = MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number; step?: number } };

export const QrScanScreen: React.FC<QrScanScreenProps> = ({ title = 'Scan any QR code', hint, onClose, onCode, onMyQr, manual }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const busyRef = useRef(false);   // a code was read and is being handled: do not read another one meanwhile
  const lastBadRef = useRef({ text: '', at: 0 });
  const fileRef = useRef<HTMLInputElement>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [torchOn, setTorchOn] = useState(false);
  const [torchOk, setTorchOk] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [zoomHard, setZoomHard] = useState<{ min: number; max: number } | null>(null);   // the camera's own zoom, when it has one (otherwise the picture is enlarged)
  const [typing, setTyping] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<User[]>([]);

  const say = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice((cur) => (cur === text ? '' : cur)), 2400);
  };

  const handle = async (decoded: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    let reply: string | void = undefined;
    try { reply = await onCodeRef.current(decoded); } catch { reply = 'Something went wrong. Please try again.'; }
    if (typeof reply === 'string' && reply) {
      // the same wrong code stays in front of the camera: say it once, not on every frame
      const now = Date.now();
      if (lastBadRef.current.text !== decoded || now - lastBadRef.current.at > 3000) { lastBadRef.current = { text: decoded, at: now }; say(reply); }
      window.setTimeout(() => { busyRef.current = false; }, 800);
      return;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());   // handled: the camera is done
  };

  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      const video = videoRef.current;
      if (!video || cancelled) return;
      if (!busyRef.current && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
        if (!canvasRef.current) canvasRef.current = document.createElement('canvas');
        const canvas = canvasRef.current;
        const scale = Math.min(1, 720 / video.videoWidth);   // a smaller copy is plenty for a QR code and keeps phones cool
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
          if (code?.data) void handle(code.data);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    (async () => {
      setError(''); setTorchOn(false); setTorchOk(false); setZoomHard(null); setZoomLevel(1);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode }, audio: false });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        try {
          const caps = (stream.getVideoTracks()[0]?.getCapabilities?.() || {}) as TrackCaps;
          setTorchOk(!!caps.torch);
          if (caps.zoom && caps.zoom.max > caps.zoom.min) setZoomHard({ min: caps.zoom.min, max: caps.zoom.max });
        } catch { /* a camera that cannot tell: no torch, picture zoom */ }
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => undefined); }
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) setError('Camera access was blocked. Allow the camera for NOOB in your browser or phone settings, or pick a picture from the gallery.');
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facingMode]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchOk) { say('The torch is not available on this camera'); return; }
    try { await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] }); setTorchOn((v) => !v); } catch { say('The torch is not available on this camera'); }
  };

  const cycleZoom = async () => {
    const next = zoomLevel >= 3 ? 1 : zoomLevel + 1;
    setZoomLevel(next);
    const track = streamRef.current?.getVideoTracks()[0];
    if (zoomHard && track) {
      try { await track.applyConstraints({ advanced: [{ zoom: Math.min(zoomHard.max, Math.max(zoomHard.min, next)) } as MediaTrackConstraintSet] }); } catch { /* the picture is enlarged instead (below) */ }
    }
  };

  // a picture from the gallery: read on the phone, the same as the camera
  const readPicture = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext('2d', { willReadFrequently: true });
      let text = '';
      if (ctx) { ctx.drawImage(img, 0, 0, c.width, c.height); text = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data || ''; }
      URL.revokeObjectURL(url);
      if (text) void handle(text); else say('No QR code found in that picture');
    };
    img.onerror = () => { URL.revokeObjectURL(url); say('That picture could not be opened'); };
    img.src = url;
  };

  useEffect(() => {
    if (!typing || !manual?.search) return;
    const q = query.trim();
    if (q.length < 2) { setFound([]); return; }
    let alive = true;
    const t = window.setTimeout(() => { void manual.search!(q).then((r) => { if (alive) setFound(r.slice(0, 6)); }).catch(() => { if (alive) setFound([]); }); }, 250);
    return () => { alive = false; window.clearTimeout(t); };
  }, [query, typing, manual]);

  const digitalZoom = !zoomHard && zoomLevel > 1 ? zoomLevel : 1;

  return (
    <div className="qs-root media-dark" role="dialog" aria-modal="true" aria-label={hint || title} data-testid="qr-scan-screen">
      <div className="qs-glow">
        <div className="qs-card">
          {error ? (
            <div className="qs-err"><p>{error}</p></div>
          ) : (
            <video ref={videoRef} autoPlay playsInline muted className="qs-video" style={digitalZoom > 1 ? { transform: `scale(${digitalZoom})` } : undefined} />
          )}
          <div className="qs-fade" aria-hidden="true" />
          <div className="qs-top">
            <button type="button" className="qs-back" onClick={onClose} aria-label="Back" data-testid="qr-back"><ArrowLeft className="w-7 h-7" strokeWidth={2.2} /></button>
            {!error && (
              <button type="button" className="qs-flip" onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))} aria-label="Flip camera"><SwitchCamera className="w-6 h-6" /></button>
            )}
          </div>
          <h1 className="qs-title">{title}</h1>
          {hint && <p className="qs-hint">{hint}</p>}
          {notice && <p role="status" className="qs-notice" data-testid="qr-notice">{notice}</p>}
          <div className="qs-tools">
            {onMyQr && <button type="button" className="qs-tool" onClick={onMyQr} data-testid="qr-my"><QrCode className="w-8 h-8" strokeWidth={1.8} /><span>My QR</span></button>}
            <button type="button" className="qs-tool" onClick={() => fileRef.current?.click()} data-testid="qr-gallery"><ImageIcon className="w-8 h-8" strokeWidth={1.8} /><span>Gallery</span></button>
            <button type="button" className={`qs-tool ${torchOn ? 'qs-on' : ''} ${torchOk ? '' : 'qs-dim'}`} onClick={() => void toggleTorch()} data-testid="qr-torch" aria-pressed={torchOn}>
              {torchOn ? <Flashlight className="w-8 h-8" strokeWidth={1.8} /> : <FlashlightOff className="w-8 h-8" strokeWidth={1.8} />}<span>Torch</span>
            </button>
            <button type="button" className="qs-tool" onClick={() => void cycleZoom()} data-testid="qr-zoom"><b className="qs-zoom">{zoomLevel}x</b><span>Zoom</span></button>
          </div>
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) readPicture(f); }} />

      {manual && (
        <div className="qs-manual">
          {typing && manual.search ? (
            <div className="qs-search">
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={manual.placeholder} className="qs-pill qs-input" data-testid="qr-manual-input" />
              {found.length > 0 && (
                <div className="qs-results" data-testid="qr-results">
                  {found.map((u) => (
                    <button key={u.id} type="button" className="qs-result" onClick={() => manual.onPick?.(u)}>
                      <img src={u.avatar || '/noob-logo-circle.png'} alt="" referrerPolicy="no-referrer" />
                      <span><b>{u.displayName || u.username}</b><i>@{u.username}</i></span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <button type="button" className="qs-pill" onClick={() => { if (manual.search) setTyping(true); else manual.onPress?.(); }} data-testid="qr-manual">{manual.placeholder}</button>
          )}
        </div>
      )}
    </div>
  );
};
