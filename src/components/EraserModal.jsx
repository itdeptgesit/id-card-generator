import React, { useRef, useEffect, useState } from 'react';
import { Eraser, RotateCcw, Undo2, Check, X, Sparkles, Wand2, Paintbrush, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export default function EraserModal({
  isOpen,
  onClose,
  currentPhotoSrc,
  originalPhotoSrc,
  onSave,
}) {
  const canvasRef = useRef(null);
  const origCanvasRef = useRef(null);
  const smoothCanvasRef = useRef(null);
  const isDrawingRef = useRef(false);

  const [brushMode, setBrushMode] = useState('smooth'); // 'smooth' | 'brighten' | 'erase' | 'restore'
  const [brightenStrength, setBrightenStrength] = useState(0.38); // targeted face brightening only

  const createBrightenLayer = () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const layer = document.createElement('canvas');
    layer.width = canvas.width;
    layer.height = canvas.height;
    const ctx = layer.getContext('2d');
    ctx.filter = 'brightness(124%) saturate(108%) contrast(102%)';
    ctx.drawImage(canvas, 0, 0);
    return layer;
  }; 
  const brightenCanvasRef = useRef(null);
  const [brushSize, setBrushSize] = useState(28);
  const [brushBlur, setBrushBlur] = useState(2);
  const [smoothStrength, setSmoothStrength] = useState(0.5); // 0.2 to 0.8
  const [smoothBlurRadius, setSmoothBlurRadius] = useState(5); // 2px to 10px
  const [historyStack, setHistoryStack] = useState([]);

  // Pre-render canvas untuk layer kehalusan kulit (skin smoothing layer)
  const updateSmoothLayer = (blurPx = smoothBlurRadius) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;

    const sCanvas = document.createElement('canvas');
    sCanvas.width = w;
    sCanvas.height = h;
    const sCtx = sCanvas.getContext('2d');

    // Filter kehalusan kulit: blur lembut + sedikit kontras & kecerahan ideal
    sCtx.filter = `blur(${blurPx}px) brightness(102%) contrast(104%) saturate(102%)`;
    sCtx.drawImage(canvas, 0, 0, w, h);
    smoothCanvasRef.current = sCanvas;
  };

  // Inisialisasi Canvas saat modal dibuka
  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    const origCanvas = document.createElement('canvas');
    origCanvasRef.current = origCanvas;
    const origCtx = origCanvas.getContext('2d');

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width || 500;
      const h = img.naturalHeight || img.height || 600;

      canvas.width = w;
      canvas.height = h;
      origCanvas.width = w;
      origCanvas.height = h;

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      // Inisialisasi layer kehalusan kulit
      updateSmoothLayer(smoothBlurRadius);

      // Simpan snapshot awal ke history
      const initialData = ctx.getImageData(0, 0, w, h);
      setHistoryStack([initialData]);

      // Muat gambar asli untuk restore brush
      const origImg = new Image();
      origImg.crossOrigin = 'anonymous';
      origImg.onload = () => {
        origCtx.drawImage(origImg, 0, 0, w, h);
      };
      origImg.src = originalPhotoSrc || currentPhotoSrc;
    };
    img.src = currentPhotoSrc;
  }, [isOpen, currentPhotoSrc, originalPhotoSrc]);

  // Perbarui smooth layer saat radius blur diubah
  useEffect(() => {
    if (isOpen && canvasRef.current) {
      updateSmoothLayer(smoothBlurRadius);
    }
  }, [smoothBlurRadius, isOpen]);

  // Pointer event handlers (mouse and touch unified)
  const getCanvasCoords = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const drawStroke = (coords) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    ctx.save();

    if (brushMode === 'erase') {
      if (brushBlur > 0) ctx.filter = `blur(${brushBlur}px)`;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(coords.x, coords.y, brushSize, 0, Math.PI * 2, false);
      ctx.fill();
    } else if (brushMode === 'brighten') {
      if (!brightenCanvasRef.current) brightenCanvasRef.current = createBrightenLayer();
      const bCanvas = brightenCanvasRef.current;
      if (bCanvas) {
        ctx.beginPath();
        ctx.arc(coords.x, coords.y, brushSize, 0, Math.PI * 2, false);
        ctx.clip();
        ctx.globalAlpha = brightenStrength;
        ctx.drawImage(bCanvas, 0, 0);
      }
    } else if (brushMode === 'smooth') {
      if (!smoothCanvasRef.current) {
        updateSmoothLayer(smoothBlurRadius);
      }
      const sCanvas = smoothCanvasRef.current;
      if (sCanvas) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(coords.x, coords.y, brushSize, 0, Math.PI * 2, false);
        ctx.clip();
        ctx.globalAlpha = smoothStrength; // kekuatan kehalusan (transparansi per usapan)
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(sCanvas, 0, 0);
        ctx.restore();
      }
    } else if (brushMode === 'restore' && origCanvasRef.current) {
      if (brushBlur > 0) ctx.filter = `blur(${brushBlur}px)`;
      ctx.save();
      ctx.beginPath();
      ctx.arc(coords.x, coords.y, brushSize, 0, Math.PI * 2, false);
      ctx.clip();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(origCanvasRef.current, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {}
    isDrawingRef.current = true;
    const coords = getCanvasCoords(e);
    drawStroke(coords);
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    const coords = getCanvasCoords(e);
    drawStroke(coords);
  };

  const handlePointerUp = (e) => {
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (err) {}

      // Simpan snapshot ke history
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
        setHistoryStack((prev) => [...prev.slice(-15), snap]);
        // Update smooth layer agar sapuan berikutnya berurutan
        updateSmoothLayer(smoothBlurRadius);
      }
    }
  };

  // Auto Smooth Seluruh Wajah / Kulit 1-Klik
  const handleAutoSmoothAll = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    const sCanvas = document.createElement('canvas');
    sCanvas.width = w;
    sCanvas.height = h;
    const sCtx = sCanvas.getContext('2d');

    sCtx.filter = `blur(${smoothBlurRadius}px) brightness(102%) contrast(104%) saturate(102%)`;
    sCtx.drawImage(canvas, 0, 0, w, h);

    ctx.save();
    ctx.globalAlpha = smoothStrength;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(sCanvas, 0, 0);
    ctx.restore();

    // Simpan snapshot ke history
    const snap = ctx.getImageData(0, 0, w, h);
    setHistoryStack((prev) => [...prev.slice(-15), snap]);
    updateSmoothLayer(smoothBlurRadius);
  };

  // Undo Action
  const handleUndo = () => {
    if (historyStack.length <= 1) return;
    const newStack = [...historyStack];
    newStack.pop(); // buang state terkini
    const previousState = newStack[newStack.length - 1];

    const canvas = canvasRef.current;
    if (canvas && previousState) {
      const ctx = canvas.getContext('2d');
      ctx.putImageData(previousState, 0, 0);
      setHistoryStack(newStack);
      updateSmoothLayer(smoothBlurRadius);
    }
  };

  const handleSaveResult = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resultUrl = canvas.toDataURL('image/png');
    onSave(resultUrl);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 animate-in fade-in">
      <div className="w-full max-w-xl bg-card border border-border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh] sm:max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-3 sm:px-6 py-3 sm:py-4 border-b border-border bg-secondary/30">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-foreground text-sm">Edit &amp; Haluskan Wajah (Retouch Tool)</h3>
              <p className="text-xs text-muted-foreground hidden sm:block">Gunakan kuas untuk menghaluskan kulit muka atau menghapus latar</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0 rounded-lg"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Modal Body */}
        <div className="p-3 sm:p-6 overflow-y-auto flex flex-col gap-3 sm:gap-4">
          {/* Mode Buttons & Undo */}
          <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
            <div className="flex items-center gap-1 p-1 bg-secondary/40 rounded-xl border border-border/50">
              <Button
                type="button"
                size="sm"
                variant={brushMode === 'smooth' ? 'default' : 'ghost'}
                onClick={() => setBrushMode('smooth')}
                className={cn(
                  "gap-1.5 text-xs h-8 rounded-lg transition-all",
                  brushMode === 'smooth' && "bg-amber-500 text-black hover:bg-amber-400 font-semibold shadow-sm"
                )}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Haluskan Kulit</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant={brushMode === 'brighten' ? 'default' : 'ghost'}
                onClick={() => { setBrushMode('brighten'); brightenCanvasRef.current = null; }}
                className={cn(
                  "gap-1.5 text-xs h-8 rounded-lg transition-all",
                  brushMode === 'brighten' && "bg-yellow-400 text-black hover:bg-yellow-300 font-semibold shadow-sm"
                )}
              >
                <Sun className="w-3.5 h-3.5 shrink-0" />
                <span>Cerah Muka</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant={brushMode === 'erase' ? 'default' : 'ghost'}
                onClick={() => setBrushMode('erase')}
                className={cn(
                  "gap-1.5 text-xs h-8 rounded-lg transition-all",
                  brushMode === 'erase' && "bg-destructive text-destructive-foreground hover:bg-destructive/90 shadow-sm"
                )}
              >
                <Eraser className="w-3.5 h-3.5 shrink-0" />
                <span>Hapus</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant={brushMode === 'restore' ? 'default' : 'ghost'}
                onClick={() => setBrushMode('restore')}
                className={cn(
                  "gap-1.5 text-xs h-8 rounded-lg transition-all",
                  brushMode === 'restore' && "bg-white text-zinc-950 dark:bg-white dark:text-zinc-950 font-semibold shadow-sm"
                )}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Pulihkan</span>
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleUndo}
              disabled={historyStack.length <= 1}
              className="gap-1.5 text-xs h-8 text-muted-foreground hover:text-foreground shrink-0 rounded-lg"
              title="Urungkan goresan terakhir"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </Button>
          </div>

          {/* Quick Auto Smooth Button when in Smooth Mode */}
          {brushMode === 'smooth' && (
            <div className="flex items-center justify-between p-2 rounded-xl border border-amber-500/20 bg-amber-500/10 text-xs">
              <span className="text-foreground/90 font-medium flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-amber-500" />
                Ingin instan tanpa usap kuas?
              </span>
              <Button
                type="button"
                size="sm"
                onClick={handleAutoSmoothAll}
                className="h-7 text-xs bg-amber-500 hover:bg-amber-400 text-black font-semibold rounded-lg"
              >
                Auto Haluskan Seluruh Kulit
              </Button>
            </div>
          )}

          {/* Canvas Area with Checkerboard Background */}
          <div className="relative rounded-xl border border-border overflow-hidden bg-zinc-950 flex items-center justify-center min-h-[200px] sm:min-h-[300px] max-h-[300px] sm:max-h-[420px]">
            <div
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage: 'radial-gradient(circle, #555 10%, transparent 11%)',
                backgroundSize: '16px 16px',
              }}
            />
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative z-10 max-w-full max-h-[300px] sm:max-h-[420px] object-contain cursor-crosshair touch-none"
            />
          </div>

          {/* Sliders Control */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-foreground">Ukuran Kuas</span>
                <span className="font-mono text-muted-foreground">{brushSize}px</span>
              </div>
              <input
                type="range"
                min="6"
                max="80"
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer h-1.5 bg-secondary rounded-lg appearance-none"
              />
            </div>

            {brushMode === 'smooth' ? (
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-foreground">Intensitas Halus</span>
                  <span className="font-mono text-muted-foreground">{Math.round(smoothStrength * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="0.8"
                  step="0.05"
                  value={smoothStrength}
                  onChange={(e) => setSmoothStrength(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer h-1.5 bg-secondary rounded-lg appearance-none"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-foreground">Kelembutan Pinggir (Blur)</span>
                  <span className="font-mono text-muted-foreground">{brushBlur}px</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="10"
                  value={brushBlur}
                  onChange={(e) => setBrushBlur(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer h-1.5 bg-secondary rounded-lg appearance-none"
                />
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-2 px-3 sm:px-6 py-3 sm:py-4 border-t border-border bg-secondary/30">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="text-xs h-9 rounded-xl border-border hover:bg-secondary"
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSaveResult}
            className="text-xs h-9 gap-1.5 bg-amber-500 hover:bg-amber-400 text-black font-semibold rounded-xl shadow-sm"
          >
            <Check className="w-4 h-4" />
            <span>Simpan Hasil Retouch Foto</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
