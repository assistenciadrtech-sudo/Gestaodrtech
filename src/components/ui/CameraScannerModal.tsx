import React, { useEffect, useRef, useState } from 'react';
import { Camera, ScanBarcode, X } from 'lucide-react';
import { captureVideoFrameToDataUrl } from '@/lib/media';

interface BarcodeDetectorResult {
  rawValue: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]>;
}

interface CameraScannerModalProps {
  open: boolean;
  mode: 'photo' | 'barcode';
  title: string;
  onClose: () => void;
  onCapturePhoto?: (dataUrl: string) => void;
  onDetectBarcode?: (code: string) => void;
}

export const CameraScannerModal: React.FC<CameraScannerModalProps> = ({
  open,
  mode,
  title,
  onClose,
  onCapturePhoto,
  onDetectBarcode,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    let rafId = 0;

    const stopStream = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const startCamera = async () => {
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Câmera não disponível neste navegador. Use o leitor laser USB/Bluetooth ou anexe o arquivo.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (mode === 'barcode') {
          const DetectorCtor = (
            window as unknown as {
              BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorInstance;
            }
          ).BarcodeDetector;

          if (!DetectorCtor) {
            setError(
              'Leitura de código de barras por câmera requer Chrome/Edge atualizado. Você pode bipar diretamente com o leitor laser no campo abaixo.'
            );
            return;
          }

          const detector = new DetectorCtor({
            formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'itf'],
          });

          const scanLoop = async () => {
            if (!active || !videoRef.current) return;
            try {
              const results = await detector.detect(videoRef.current);
              if (results.length > 0 && results[0].rawValue) {
                onDetectBarcode?.(results[0].rawValue);
                stopStream();
                onClose();
                return;
              }
            } catch {
              // Ignora frame sem foco
            }
            rafId = requestAnimationFrame(() => {
              void scanLoop();
            });
          };
          void scanLoop();
        }
      } catch {
        setError('Não foi possível acessar a câmera. Verifique a permissão do navegador.');
      }
    };

    void startCamera();

    return () => {
      active = false;
      stopStream();
    };
  }, [open, mode, onClose, onDetectBarcode]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            {mode === 'photo' ? (
              <Camera className="h-5 w-5 text-sky-600" />
            ) : (
              <ScanBarcode className="h-5 w-5 text-sky-600" />
            )}
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            {mode === 'barcode' && !error && (
              <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.9)]" />
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              {error}
            </div>
          )}

          {mode === 'barcode' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualCode.trim()) return;
                onDetectBarcode?.(manualCode.trim());
                setManualCode('');
                onClose();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Ou bipe aqui com o leitor laser USB/Bluetooth..."
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Confirmar
              </button>
            </form>
          )}

          {mode === 'photo' && (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(error)}
                onClick={() => {
                  if (!videoRef.current) return;
                  const dataUrl = captureVideoFrameToDataUrl(videoRef.current);
                  if (dataUrl) {
                    onCapturePhoto?.(dataUrl);
                    onClose();
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Camera className="h-4 w-4" /> Capturar Foto
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
