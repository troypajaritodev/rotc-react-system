import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X } from 'lucide-react';

interface QrCameraScannerProps {
  onScan: (decodedText: string) => void;
  onClose: () => void;
}

export function QrCameraScanner({ onScan, onClose }: QrCameraScannerProps) {
  const containerId = 'rotc-qr-reader';
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    let active = true;
    const scanner = new Html5Qrcode(containerId);
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          if (!active) return;
          active = false;
          scanner
            .stop()
            .catch(() => {})
            .finally(() => onScan(decodedText));
        },
        () => {}
      )
      .catch((err) => {
        if (active) {
          setCameraError(
            err instanceof Error
              ? err.message
              : 'Camera access unavailable. Ensure HTTPS or localhost permission is granted.'
          );
        }
      });

    return () => {
      active = false;
      if (scanner.isScanning) {
        scanner.stop().catch(() => {});
      }
    };
  }, [onScan]);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-white space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Camera className="w-3.5 h-3.5 text-gold-300" /> Point camera at Instructor QR
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-slate-800 text-slate-300"
          title="Close camera"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {cameraError ? (
        <div className="text-xs text-red-300 bg-red-950/60 p-2 rounded">{cameraError}</div>
      ) : (
        <div id={containerId} className="w-full overflow-hidden rounded-lg" />
      )}
    </div>
  );
}
