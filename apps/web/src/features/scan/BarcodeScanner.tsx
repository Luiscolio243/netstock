import { CameraOff, Flashlight, FlashlightOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui';
import { createDetector, type DetectorInfo } from './barcode';

type CameraState = 'starting' | 'running' | 'denied' | 'unavailable' | 'insecure';

/**
 * Continuous camera scanner. Every distinct code seen is reported once through onCode;
 * the parent decides which form field each code belongs to.
 */
export function BarcodeScanner({
  onCode,
  paused = false,
  resetKey = 0,
}: {
  onCode: (code: string) => void;
  paused?: boolean;
  resetKey?: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const seenRef = useRef(new Set<string>());
  const onCodeRef = useRef(onCode);
  const pausedRef = useRef(paused);
  const [state, setState] = useState<CameraState>(() =>
    !window.isSecureContext ? 'insecure' : !navigator.mediaDevices?.getUserMedia ? 'unavailable' : 'starting',
  );
  const [engine, setEngine] = useState<DetectorInfo['engine'] | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  // Latest callback and pause flag for the scan loop, without restarting the camera.
  useEffect(() => {
    onCodeRef.current = onCode;
    pausedRef.current = paused;
  }, [onCode, paused]);

  useEffect(() => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return;

    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let cancelled = false;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
      } catch (err) {
        if (!cancelled) setState((err as DOMException).name === 'NotAllowedError' ? 'denied' : 'unavailable');
        return;
      }
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      const track = stream.getVideoTracks()[0];
      trackRef.current = track;
      const caps = track.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
      setTorchAvailable(Boolean(caps?.torch));

      const { detector, engine } = await createDetector();
      if (cancelled) return;
      setEngine(engine);
      setState('running');

      // ~6 scans per second is plenty and keeps the phone cool.
      const tick = async () => {
        if (cancelled) return;
        if (!pausedRef.current && video.readyState >= 2) {
          try {
            const results = await detector.detect(video);
            for (const { rawValue } of results) {
              const code = rawValue.trim();
              if (code && !seenRef.current.has(code)) {
                seenRef.current.add(code);
                navigator.vibrate?.(60);
                onCodeRef.current(code);
              }
            }
          } catch {
            // a frame that fails to decode is normal; keep going
          }
        }
        timer = window.setTimeout(tick, 160);
      };
      void tick();
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
    };
  }, []);

  const toggleTorch = async () => {
    const next = !torchOn;
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  };

  /** Changing resetKey lets codes already seen be reported again (e.g. after clearing the list). */
  useEffect(() => {
    seenRef.current.clear();
  }, [resetKey]);

  if (state === 'denied' || state === 'unavailable' || state === 'insecure') {
    const message = {
      denied: 'Permiso de cámara denegado. Actívalo en la configuración del navegador para este sitio.',
      unavailable: 'No se encontró una cámara disponible en este dispositivo.',
      insecure:
        'La cámara solo funciona con HTTPS (o en localhost). Abre la app desde una dirección https://.',
    }[state];
    return (
      <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
        <CameraOff className="size-8 text-slate-500" aria-hidden />
        <p className="text-sm text-slate-300">{message}</p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-black">
      <video
        ref={videoRef}
        className="aspect-[4/3] w-full object-cover"
        muted
        playsInline
        aria-label="Vista de la cámara"
      />
      {/* Aim guide */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-1/3 w-4/5 rounded-xl border-2 border-brand-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent p-3 text-xs text-slate-300">
        <span>
          {state === 'starting'
            ? 'Iniciando cámara…'
            : paused
              ? 'En pausa'
              : 'Apunta a los códigos de la etiqueta'}
          {engine && (
            <span className="ml-2 opacity-60">({engine === 'native' ? 'lector nativo' : 'ZXing'})</span>
          )}
        </span>
        {torchAvailable && (
          <Button variant="ghost" className="min-h-9 px-2" onClick={toggleTorch} aria-label="Linterna">
            {torchOn ? <FlashlightOff className="size-5" /> : <Flashlight className="size-5" />}
          </Button>
        )}
      </div>
    </div>
  );
}
