import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Eraser,
  RotateCcw,
  Undo2,
  Redo2,
  Check,
  Sparkles,
  Wand2,
  Sun,
  ZoomIn,
  ZoomOut,
  Target,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  Button,
  IconButton,
  SegmentedControl,
  Slider,
  Alert,
  Divider,
} from '@fujiui/react';
import { cn } from '@/lib/utils';
import { magicEraseAtPoint } from '../utils/aiSegmentation';

const BACKDROP_MODES = [
  { value: 'checker', label: 'Transparan' },
  { value: 'dark', label: 'Gelap' },
  { value: 'light', label: 'Terang' },
  { value: 'contrast', label: 'Cek Halo' },
];

const toNum = (val) => (Array.isArray(val) ? val[0] : val);

export default function EraserModal({
  isOpen,
  onClose,
  currentPhotoSrc,
  originalPhotoSrc,
  initialMode = 'erase',
  onSave,
}) {
  const canvasRef = useRef(null);
  const [canvasEl, setCanvasEl] = useState(null);
  const origCanvasRef = useRef(null);
  const smoothCanvasRef = useRef(null);
  const brightenCanvasRef = useRef(null);
  const stampCanvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef(null);

  const [brushMode, setBrushMode] = useState(initialMode); // 'erase' | 'magic' | 'restore' | 'smooth' | 'brighten'
  const [brushSize, setBrushSize] = useState(28);
  const [brushBlur, setBrushBlur] = useState(4);
  const [magicTolerance, setMagicTolerance] = useState(32);
  const [smoothStrength, setSmoothStrength] = useState(0.5);
  const [brightenStrength] = useState(0.38);
  const [smoothBlurRadius] = useState(5);

  const [zoomLevel, setZoomLevel] = useState(1);
  const [backdrop, setBackdrop] = useState('checker');
  const [cursorOverlay, setCursorOverlay] = useState({ visible: false, x: 0, y: 0, diameter: 28 });
  const [isImageReady, setIsImageReady] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Atomic Undo / Redo history state
  const [history, setHistory] = useState({ stack: [], index: -1 });

  const attachCanvasRef = useCallback((node) => {
    canvasRef.current = node;
    setCanvasEl(node);
  }, []);

  // Sync mode whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setBrushMode(initialMode || 'erase');
      setZoomLevel(1);
      setCursorOverlay((prev) => ({ ...prev, visible: false }));
    }
  }, [isOpen, initialMode]);

  const createBrightenLayer = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const layer = document.createElement('canvas');
    layer.width = canvas.width;
    layer.height = canvas.height;
    const ctx = layer.getContext('2d');
    ctx.filter = 'brightness(124%) saturate(108%) contrast(102%)';
    ctx.drawImage(canvas, 0, 0);
    return layer;
  }, []);

  const updateSmoothLayer = useCallback((blurPx = smoothBlurRadius) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;

    const blurred = document.createElement('canvas');
    blurred.width = w;
    blurred.height = h;
    const bCtx = blurred.getContext('2d');
    bCtx.filter = `blur(${blurPx}px) brightness(102%) contrast(104%) saturate(102%)`;
    bCtx.drawImage(canvas, 0, 0, w, h);

    // Clip blurred pixels to original alpha so cutout edges never gain a fuzzy halo
    const sCanvas = document.createElement('canvas');
    sCanvas.width = w;
    sCanvas.height = h;
    const sCtx = sCanvas.getContext('2d');
    sCtx.drawImage(canvas, 0, 0, w, h);
    sCtx.globalCompositeOperation = 'source-atop';
    sCtx.drawImage(blurred, 0, 0, w, h);
    sCtx.globalCompositeOperation = 'source-over';
    smoothCanvasRef.current = sCanvas;
  }, [smoothBlurRadius]);

  const pushHistorySnapshot = useCallback((canvas) => {
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);

    setHistory((prev) => {
      const sliced = prev.stack.slice(0, prev.index + 1);
      const nextStack = [...sliced, snap].slice(-20);
      return { stack: nextStack, index: nextStack.length - 1 };
    });
    updateSmoothLayer(smoothBlurRadius);
    brightenCanvasRef.current = null;
  }, [smoothBlurRadius, updateSmoothLayer]);

  // Initialize canvases once portal mounts <canvas>
  useEffect(() => {
    if (!isOpen || !canvasEl) return;

    const canvas = canvasEl;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const origCanvas = document.createElement('canvas');
    origCanvasRef.current = origCanvas;
    const origCtx = origCanvas.getContext('2d', { willReadFrequently: true });

    if (!stampCanvasRef.current) {
      stampCanvasRef.current = document.createElement('canvas');
    }

    let cancelled = false;
    setIsImageReady(false);
    setLoadError('');

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth || img.width || 500;
      const h = img.naturalHeight || img.height || 600;

      canvas.width = w;
      canvas.height = h;
      origCanvas.width = w;
      origCanvas.height = h;

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      updateSmoothLayer(smoothBlurRadius);
      brightenCanvasRef.current = null;

      const initialData = ctx.getImageData(0, 0, w, h);
      setHistory({ stack: [initialData], index: 0 });
      setIsImageReady(true);

      const origImg = new Image();
      origImg.crossOrigin = 'anonymous';
      origImg.onload = () => {
        if (cancelled) return;
        origCtx.clearRect(0, 0, w, h);
        origCtx.drawImage(origImg, 0, 0, w, h);
      };
      origImg.onerror = () => {
        if (cancelled) return;
        origCtx.clearRect(0, 0, w, h);
        origCtx.drawImage(img, 0, 0, w, h);
      };
      origImg.src = originalPhotoSrc || currentPhotoSrc;
    };
    img.onerror = () => {
      if (cancelled) return;
      setLoadError('Gagal memuat foto ke editor. Coba tutup dan unggah ulang foto.');
    };
    img.src = currentPhotoSrc;

    return () => {
      cancelled = true;
    };
  }, [isOpen, canvasEl, currentPhotoSrc, originalPhotoSrc, smoothBlurRadius, updateSmoothLayer]);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.index <= 0) return prev;
      const nextIdx = prev.index - 1;
      const targetState = prev.stack[nextIdx];
      const canvas = canvasRef.current;
      if (canvas && targetState) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.putImageData(targetState, 0, 0);
        updateSmoothLayer(smoothBlurRadius);
        brightenCanvasRef.current = null;
      }
      return { ...prev, index: nextIdx };
    });
  }, [smoothBlurRadius, updateSmoothLayer]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      if (prev.index >= prev.stack.length - 1) return prev;
      const nextIdx = prev.index + 1;
      const targetState = prev.stack[nextIdx];
      const canvas = canvasRef.current;
      if (canvas && targetState) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.putImageData(targetState, 0, 0);
        updateSmoothLayer(smoothBlurRadius);
        brightenCanvasRef.current = null;
      }
      return { ...prev, index: nextIdx };
    });
  }, [smoothBlurRadius, updateSmoothLayer]);

  // Keyboard shortcuts while modal is open (Escape is handled by Fuji Dialog)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === '[') {
        setBrushSize((s) => Math.max(4, s - 4));
      } else if (e.key === ']') {
        setBrushSize((s) => Math.min(90, s + 4));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleUndo, handleRedo]);

  const getCanvasCoords = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, scaleX: 1 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
      scaleX,
      localX: e.clientX - rect.left,
      localY: e.clientY - rect.top,
    };
  };

  const stampSoftLayer = (ctx, sourceCanvas, cx, cy, radius, softnessRatio, alpha) => {
    const size = Math.max(2, Math.ceil(radius * 2 + 2));
    const half = size / 2;
    const stamp = stampCanvasRef.current;
    if (!stamp) return;
    if (stamp.width !== size || stamp.height !== size) {
      stamp.width = size;
      stamp.height = size;
    }

    const sCtx = stamp.getContext('2d');
    sCtx.clearRect(0, 0, size, size);
    sCtx.globalCompositeOperation = 'source-over';
    sCtx.drawImage(sourceCanvas, cx - half, cy - half, size, size, 0, 0, size, size);

    sCtx.globalCompositeOperation = 'destination-in';
    const innerR = Math.max(0, radius * (1 - softnessRatio));
    const grad = sCtx.createRadialGradient(half, half, innerR, half, half, radius);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, size, size);
    sCtx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(stamp, cx - half, cy - half);
    ctx.restore();
  };

  const drawDab = (coords) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const radius = brushSize;
    const softness = Math.min(0.92, brushBlur / 10);

    if (brushMode === 'erase') {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      const innerR = Math.max(0, radius * (1 - softness));
      const grad = ctx.createRadialGradient(coords.x, coords.y, innerR, coords.x, coords.y, radius);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(coords.x, coords.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (brushMode === 'restore' && origCanvasRef.current) {
      stampSoftLayer(ctx, origCanvasRef.current, coords.x, coords.y, radius, softness, 1);
    } else if (brushMode === 'smooth') {
      if (!smoothCanvasRef.current) updateSmoothLayer(smoothBlurRadius);
      if (smoothCanvasRef.current) {
        stampSoftLayer(ctx, smoothCanvasRef.current, coords.x, coords.y, radius, 0.75, smoothStrength);
      }
    } else if (brushMode === 'brighten') {
      if (!brightenCanvasRef.current) brightenCanvasRef.current = createBrightenLayer();
      if (brightenCanvasRef.current) {
        stampSoftLayer(ctx, brightenCanvasRef.current, coords.x, coords.y, radius, softness, brightenStrength);
      }
    }
  };

  const drawInterpolatedStroke = (from, to) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(2, brushSize * 0.25);

    if (dist <= step) {
      drawDab(to);
      return;
    }

    const steps = Math.ceil(dist / step);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      drawDab({
        x: from.x + dx * t,
        y: from.y + dy * t,
      });
    }
  };

  const updateCursorPreview = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const displayDiameter = (brushSize * 2) * (rect.width / canvas.width);
    setCursorOverlay({
      visible: true,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      diameter: Math.max(8, displayDiameter),
    });
  };

  const handlePointerDown = (e) => {
    if (!isImageReady) return;
    e.preventDefault();
    const coords = getCanvasCoords(e);
    updateCursorPreview(e);

    if (brushMode === 'magic') {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const changed = magicEraseAtPoint(imgData, coords.x, coords.y, magicTolerance);
      if (changed) {
        ctx.putImageData(imgData, 0, 0);
        pushHistorySnapshot(canvas);
      }
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failures
    }

    isDrawingRef.current = true;
    lastPointRef.current = coords;
    drawDab(coords);
  };

  const handlePointerMove = (e) => {
    updateCursorPreview(e);
    if (!isDrawingRef.current || brushMode === 'magic') return;
    e.preventDefault();
    const coords = getCanvasCoords(e);
    if (lastPointRef.current) {
      drawInterpolatedStroke(lastPointRef.current, coords);
    } else {
      drawDab(coords);
    }
    lastPointRef.current = coords;
  };

  const handlePointerUp = (e) => {
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      lastPointRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release failures
      }
      pushHistorySnapshot(canvasRef.current);
    }
  };

  const handleAutoSmoothAll = () => {
    const canvas = canvasRef.current;
    if (!canvas || !isImageReady) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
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
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(sCanvas, 0, 0);
    ctx.restore();

    pushHistorySnapshot(canvas);
  };

  const handleSaveResult = () => {
    const canvas = canvasRef.current;
    if (!canvas || !isImageReady) return;
    const resultUrl = canvas.toDataURL('image/png');
    onSave(resultUrl);
    onClose();
  };

  const backdropStyle =
    backdrop === 'checker'
      ? {
          backgroundColor: '#e5e7eb',
          backgroundImage:
            'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
          backgroundSize: '16px 16px',
          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
        }
      : backdrop === 'light'
      ? { backgroundColor: '#ffffff' }
      : backdrop === 'contrast'
      ? { backgroundColor: '#e11d48' }
      : { backgroundColor: '#09090b' };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-[44rem] w-[calc(100vw-1.5rem)] max-h-[92vh] p-4 sm:p-5 gap-3">
        {/* Header */}
        <div className="flex items-start gap-2.5 pr-8">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0 mt-0.5">
            {brushMode === 'erase' || brushMode === 'magic' || brushMode === 'restore' ? (
              <Eraser className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <DialogTitle className="text-sm sm:text-base">
              Editor Detail Latar &amp; Retouch Wajah
            </DialogTitle>
            <DialogDescription className="text-xs hidden sm:block mt-0.5">
              Rapikan tepi rambut, hapus celah latar dengan Magic Eraser, atau haluskan kulit
            </DialogDescription>
          </div>
        </div>

        <Divider />

        {/* Primary Toolbar: Modes + Undo/Redo */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            <Button
              size="sm"
              appearance={brushMode === 'erase' ? 'contained' : 'ghost'}
              tone={brushMode === 'erase' ? 'fire' : 'default'}
              onClick={() => setBrushMode('erase')}
              startIcon={<Eraser className="w-3.5 h-3.5 shrink-0" />}
            >
              Hapus
            </Button>

            <Button
              size="sm"
              appearance={brushMode === 'magic' ? 'contained' : 'ghost'}
              tone={brushMode === 'magic' ? 'water' : 'default'}
              onClick={() => setBrushMode('magic')}
              startIcon={<Target className="w-3.5 h-3.5 shrink-0" />}
              title="Klik 1x area warna sisa latar (seperti celah lengan atau rambut) untuk menghapus otomatis"
            >
              Magic Eraser
            </Button>

            <Button
              size="sm"
              appearance={brushMode === 'restore' ? 'contained' : 'ghost'}
              tone={brushMode === 'restore' ? 'forest' : 'default'}
              onClick={() => setBrushMode('restore')}
              startIcon={<RotateCcw className="w-3.5 h-3.5 shrink-0" />}
            >
              Pulihkan
            </Button>

            <Button
              size="sm"
              appearance={brushMode === 'smooth' ? 'contained' : 'ghost'}
              tone={brushMode === 'smooth' ? 'sun' : 'default'}
              onClick={() => setBrushMode('smooth')}
              startIcon={<Sparkles className="w-3.5 h-3.5 shrink-0" />}
            >
              Haluskan
            </Button>

            <Button
              size="sm"
              appearance={brushMode === 'brighten' ? 'contained' : 'ghost'}
              tone={brushMode === 'brighten' ? 'sun' : 'default'}
              onClick={() => {
                setBrushMode('brighten');
                brightenCanvasRef.current = null;
              }}
              startIcon={<Sun className="w-3.5 h-3.5 shrink-0" />}
            >
              Cerah
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              size="sm"
              appearance="bordered"
              onClick={handleUndo}
              disabled={history.index <= 0}
              startIcon={<Undo2 className="w-3.5 h-3.5" />}
              title="Undo (Ctrl+Z)"
            >
              <span className="hidden sm:inline">Undo</span>
            </Button>
            <IconButton
              size="sm"
              appearance="bordered"
              aria-label="Redo"
              onClick={handleRedo}
              disabled={history.index >= history.stack.length - 1}
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </IconButton>
          </div>
        </div>

        {/* Contextual Hint Bar */}
        {brushMode === 'magic' && (
          <Alert variant="info">
            Klik pada celah background (antara lengan, rambut, atau kerah) untuk menghapus instan.
          </Alert>
        )}

        {brushMode === 'smooth' && (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 text-xs flex-wrap">
            <span className="text-foreground font-medium flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              Ingin instan tanpa usap kuas?
            </span>
            <Button
              size="sm"
              tone="sun"
              disabled={!isImageReady}
              onClick={handleAutoSmoothAll}
            >
              Auto Haluskan Seluruh Kulit
            </Button>
          </div>
        )}

        {/* Inspection Backdrop & Zoom Controls */}
        <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] text-muted-foreground">Latar Cek:</span>
            <SegmentedControl
              value={backdrop}
              onValueChange={(val) => setBackdrop(val)}
              options={BACKDROP_MODES}
            />
          </div>

          <div className="flex items-center gap-1">
            <IconButton
              size="sm"
              appearance="bordered"
              aria-label="Perkecil zoom"
              onClick={() => setZoomLevel((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              disabled={zoomLevel <= 1}
              title="Perkecil"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </IconButton>
            <span className="text-[11px] font-mono text-muted-foreground w-10 text-center">
              {Math.round(zoomLevel * 100)}%
            </span>
            <IconButton
              size="sm"
              appearance="bordered"
              aria-label="Perbesar zoom"
              onClick={() => setZoomLevel((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
              disabled={zoomLevel >= 3}
              title="Perbesar untuk merapikan detail tepi"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </IconButton>
          </div>
        </div>

        {/* Canvas Viewport (m-auto on child so top/left edges stay scrollable when zoomed) */}
        <div
          className="relative rounded-xl border border-border overflow-auto flex min-h-[240px] sm:min-h-[320px] max-h-[340px] sm:max-h-[420px]"
          style={backdropStyle}
        >
          {loadError ? (
            <div className="m-auto p-4 max-w-sm">
              <Alert variant="danger" title="Gagal memuat gambar">
                {loadError}
              </Alert>
            </div>
          ) : (
            <div
              className="relative m-auto inline-flex items-center justify-center shrink-0"
              style={{
                width: zoomLevel === 1 ? 'auto' : `${zoomLevel * 100}%`,
              }}
            >
              <canvas
                ref={attachCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerLeave={() => setCursorOverlay((prev) => ({ ...prev, visible: false }))}
                className={cn(
                  'relative z-10 object-contain touch-none select-none',
                  zoomLevel === 1 ? 'max-w-full max-h-[340px] sm:max-h-[420px]' : 'w-full h-auto',
                  brushMode === 'magic' ? 'cursor-crosshair' : 'cursor-none'
                )}
              />

              {cursorOverlay.visible && brushMode !== 'magic' && (
                <div
                  className={cn(
                    'pointer-events-none absolute z-20 rounded-full border-2 shadow-sm',
                    brushMode === 'erase'
                      ? 'border-red-500 bg-red-500/15'
                      : brushMode === 'restore'
                      ? 'border-emerald-400 bg-emerald-400/15'
                      : 'border-amber-400 bg-amber-400/15'
                  )}
                  style={{
                    width: `${cursorOverlay.diameter}px`,
                    height: `${cursorOverlay.diameter}px`,
                    left: `${cursorOverlay.x}px`,
                    top: `${cursorOverlay.y}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                />
              )}
            </div>
          )}
        </div>

        {/* Sliders Control */}
        {brushMode === 'magic' ? (
          <div className="space-y-1 pt-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-foreground">Toleransi Magic Eraser</span>
              <span className="font-mono text-muted-foreground">{magicTolerance}</span>
            </div>
            <Slider
              size="sm"
              tone="water"
              min={8}
              max={85}
              value={magicTolerance}
              onValueChange={(val) => setMagicTolerance(toNum(val))}
              aria-label="Toleransi Magic Eraser"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-foreground">Ukuran Kuas ([ / ])</span>
                <span className="font-mono text-muted-foreground">{brushSize}px</span>
              </div>
              <Slider
                size="sm"
                tone="sun"
                min={4}
                max={90}
                value={brushSize}
                onValueChange={(val) => setBrushSize(toNum(val))}
                aria-label="Ukuran kuas"
              />
            </div>

            {brushMode === 'smooth' ? (
              <div className="space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-foreground">Intensitas Halus</span>
                  <span className="font-mono text-muted-foreground">{Math.round(smoothStrength * 100)}%</span>
                </div>
                <Slider
                  size="sm"
                  tone="sun"
                  min={0.2}
                  max={0.8}
                  step={0.05}
                  value={smoothStrength}
                  onValueChange={(val) => setSmoothStrength(toNum(val))}
                  aria-label="Intensitas halus"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-foreground">Kelembutan Pinggir Kuas</span>
                  <span className="font-mono text-muted-foreground">{brushBlur * 10}%</span>
                </div>
                <Slider
                  size="sm"
                  tone="sun"
                  min={0}
                  max={10}
                  value={brushBlur}
                  onValueChange={(val) => setBrushBlur(toNum(val))}
                  aria-label="Kelembutan pinggir kuas"
                />
              </div>
            )}
          </div>
        )}

        <Divider />

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2">
          <Button size="sm" appearance="bordered" onClick={onClose}>
            Batal
          </Button>
          <Button
            size="sm"
            appearance="contained"
            tone="sun"
            disabled={!isImageReady}
            onClick={handleSaveResult}
            startIcon={<Check className="w-4 h-4" />}
          >
            Simpan Perubahan
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
