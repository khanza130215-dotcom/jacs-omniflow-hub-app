import React, { useState, useEffect, useRef } from 'react';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
  title?: string;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScan,
  title = 'Scan Barcode / QR Produk',
}) => {
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setManualCode('');
      setCameraError(null);
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  const startCamera = async () => {
    setIsScanning(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Kamera tidak didukung oleh browser ini.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
        detectBarcodeLoop();
      }
    } catch (err: any) {
      console.warn('Camera access error:', err);
      setCameraError(err.message || 'Gagal mengakses kamera. Gunakan input manual di bawah.');
      setIsScanning(false);
    }
  };

  const stopCamera = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsScanning(false);
  };

  const detectBarcodeLoop = async () => {
    const video = videoRef.current;
    if (!video || video.readyState !== video.HAVE_ENOUGH_DATA) {
      animationFrameRef.current = requestAnimationFrame(detectBarcodeLoop);
      return;
    }

    const windowAny = window as any;
    if (windowAny.BarcodeDetector) {
      try {
        const detector = new windowAny.BarcodeDetector({
          formats: ['code_128', 'ean_13', 'ean_8', 'qr_code', 'upc_a'],
        });
        const barcodes = await detector.detect(video);
        if (barcodes && barcodes.length > 0) {
          const scannedVal = barcodes[0].rawValue;
          if (scannedVal) {
            onScan(scannedVal);
            stopCamera();
            onClose();
            return;
          }
        }
      } catch (e) {
        // BarcodeDetector scanning frame error ignored to keep loop running
      }
    }

    animationFrameRef.current = requestAnimationFrame(detectBarcodeLoop);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      onScan(manualCode.trim().toUpperCase());
      stopCamera();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-fadeIn">
      <div className="bg-slate-900 border-2 border-emerald-500/60 rounded-2xl shadow-2xl w-full max-w-md flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-sm font-bold border border-emerald-500/40">
              <i className="fa-solid fa-barcode"></i>
            </div>
            <h3 className="font-extrabold text-sm text-white">{title}</h3>
          </div>
          <button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="w-7 h-7 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center text-xs cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Viewfinder / Camera area */}
        <div className="p-4 space-y-4">
          <div className="relative w-full h-56 bg-black rounded-xl overflow-hidden flex items-center justify-center border border-slate-800">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {/* Viewfinder scanning box overlay */}
            <div className="absolute inset-8 border-2 border-emerald-400/70 rounded-lg pointer-events-none flex items-center justify-center">
              <div className="w-full h-0.5 bg-emerald-500/80 animate-pulse"></div>
            </div>

            {cameraError && (
              <div className="absolute inset-0 bg-slate-950/90 p-4 flex flex-col items-center justify-center text-center text-xs text-rose-300 space-y-2">
                <i className="fa-solid fa-triangle-exclamation text-2xl text-rose-400"></i>
                <p>{cameraError}</p>
                <p className="text-[10px] text-slate-400">Silakan gunakan input manual atau alat scanner fisik.</p>
              </div>
            )}
          </div>

          <div className="text-center">
            <p className="text-[11px] text-slate-400">
              Arahkan kamera ke barcode produk (EAN-13 / Code 128) atau gunakan scanner USB/Bluetooth.
            </p>
          </div>

          {/* Manual input fallback / simulated scan */}
          <form onSubmit={handleManualSubmit} className="space-y-2 pt-2 border-t border-slate-800">
            <label className="block text-[11px] font-bold text-slate-300">
              Atau Input / Ketik Barcode Manual:
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Ketik kode barcode / SKU..."
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs focus:outline-none focus:border-emerald-400"
                autoFocus
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer transition-all"
              >
                Gunakan
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
