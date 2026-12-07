import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Wand2,
  Sun,
  Eraser,
  Image as ImageIcon,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  SlidersHorizontal,
  Cpu,
  Zap,
  Eye,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Button,
  IconButton,
  Badge,
  Divider,
  SegmentedControl,
  Progress,
  Slider,
  Switch,
  Checkbox,
  Alert,
} from '@fujiui/react';
import {
  AI_QUALITY_PRESETS,
  REFINEMENT_PRESETS,
  DEFAULT_REFINEMENT_OPTIONS,
  detectWebGpuSupport,
  segmentPortraitAI,
  refinePortraitCutout,
  removeColorBackground,
} from '../utils/aiSegmentation';

const COLOR_BG_MODES = [
  { id: 'auto', label: 'Auto Sudut', icon: Wand2, swatch: null, title: 'Deteksi warna dominan dari tepi foto' },
  { id: 'white', label: 'Putih', icon: Sun, swatch: '#f8fafc', title: 'Hapus latar belakang putih' },
  { id: 'blue', label: 'Biru', icon: null, swatch: '#1d64cd', title: 'Hapus latar pas foto biru' },
  { id: 'red', label: 'Merah', icon: null, swatch: '#c3262a', title: 'Hapus latar pas foto merah' },
];

const toNum = (val) => (Array.isArray(val) ? val[0] : val);

export default function BackgroundTools({
  currentPhotoSrc,
  originalPhotoSrc,
  onPhotoProcessed,
  onOpenEraser,
  customBgUrl,
  onCustomBgChange,
}) {
  const [aiQuality, setAiQuality] = useState('balanced');
  const [gpuAvailable, setGpuAvailable] = useState(false);
  const [aiState, setAiState] = useState('idle');
  const [aiProgress, setAiProgress] = useState(0);
  const [aiStage, setAiStage] = useState('');
  const [aiMeta, setAiMeta] = useState('');
  const [aiErrorMsg, setAiErrorMsg] = useState('');

  // Live non-destructive edge refinement state
  const cutoutSessionRef = useRef(null);
  const lastRefinedUrlRef = useRef(null);
  const refineTimerRef = useRef(null);
  const statusTimerRef = useRef(null);
  const jobIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const [hasCutout, setHasCutout] = useState(false);
  const [isRefinementOpen, setIsRefinementOpen] = useState(true);
  const [activePreset, setActivePreset] = useState('standard');
  const [refinement, setRefinement] = useState(DEFAULT_REFINEMENT_OPTIONS);
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);

  // Smart color removal state
  const [tolerance, setTolerance] = useState(38);
  const [contiguousOnly, setContiguousOnly] = useState(true);
  const [isColorProcessing, setIsColorProcessing] = useState(false);

  const bgInputRef = useRef(null);

  useEffect(() => {
    isMountedRef.current = true;
    detectWebGpuSupport().then((supported) => {
      if (isMountedRef.current) setGpuAvailable(supported);
    });
    return () => {
      isMountedRef.current = false;
      jobIdRef.current += 1;
      clearTimeout(refineTimerRef.current);
      clearTimeout(statusTimerRef.current);
    };
  }, []);

  // Reset cached cutout session and invalidate in-flight jobs when original photo changes
  useEffect(() => {
    jobIdRef.current += 1;
    clearTimeout(refineTimerRef.current);
    clearTimeout(statusTimerRef.current);
    cutoutSessionRef.current = null;
    lastRefinedUrlRef.current = null;
    setHasCutout(false);
    setIsComparingOriginal(false);
    setAiState('idle');
    setIsColorProcessing(false);
    setAiProgress(0);
    setAiStage('');
    setAiMeta('');
    setAiErrorMsg('');
  }, [originalPhotoSrc]);

  // Invalidate cached refinement session if photo was modified externally (e.g. EraserModal)
  useEffect(() => {
    if (
      cutoutSessionRef.current &&
      currentPhotoSrc &&
      currentPhotoSrc !== lastRefinedUrlRef.current &&
      currentPhotoSrc !== originalPhotoSrc
    ) {
      clearTimeout(refineTimerRef.current);
      cutoutSessionRef.current = null;
      lastRefinedUrlRef.current = null;
      setHasCutout(false);
      setIsComparingOriginal(false);
    }
  }, [currentPhotoSrc, originalPhotoSrc]);

  const scheduleRefinement = useCallback(
    (nextOptions) => {
      if (!cutoutSessionRef.current) return;
      clearTimeout(refineTimerRef.current);
      refineTimerRef.current = setTimeout(() => {
        const session = cutoutSessionRef.current;
        if (!session) return;
        const refinedUrl = refinePortraitCutout(session, nextOptions);
        lastRefinedUrlRef.current = refinedUrl;
        setIsComparingOriginal(false);
        onPhotoProcessed(refinedUrl);
      }, 35);
    },
    [onPhotoProcessed]
  );

  const updateRefinementField = (field, value) => {
    setActivePreset('custom');
    setRefinement((prev) => {
      const next = { ...prev, [field]: value };
      scheduleRefinement(next);
      return next;
    });
  };

  const applyRefinementPreset = (presetId) => {
    const preset = REFINEMENT_PRESETS[presetId];
    if (!preset) return;
    setActivePreset(presetId);
    const next = { ...preset.options };
    setRefinement(next);
    scheduleRefinement(next);
  };

  // 1. AI Background Removal (ISNet ONNX with WebGPU/WASM & auto anti-halo)
  const handleRemoveAI = async () => {
    if (!currentPhotoSrc || aiState === 'loading' || isColorProcessing) return;
    const jobId = ++jobIdRef.current;
    clearTimeout(statusTimerRef.current);
    setAiState('loading');
    setAiProgress(3);
    setAiStage('Menyiapkan model AI...');
    setAiErrorMsg('');
    setIsComparingOriginal(false);

    try {
      const src = originalPhotoSrc || currentPhotoSrc;
      const result = await segmentPortraitAI(src, {
        quality: aiQuality,
        preferGpu: true,
        refinement,
        onProgress: ({ percent, stage }) => {
          if (!isMountedRef.current || jobId !== jobIdRef.current) return;
          setAiProgress(percent);
          setAiStage(stage);
        },
      });

      if (!isMountedRef.current || jobId !== jobIdRef.current) return;

      cutoutSessionRef.current = {
        width: result.width,
        height: result.height,
        sourceRgba: result.sourceRgba,
        rawAlpha: result.rawAlpha,
      };
      lastRefinedUrlRef.current = result.dataUrl;
      setHasCutout(true);
      setIsRefinementOpen(true);

      const presetLabel = AI_QUALITY_PRESETS[result.qualityUsed]?.label || 'Presisi';
      const engineLabel = result.deviceUsed === 'gpu' ? 'WebGPU' : 'WASM CPU';
      setAiMeta(`${presetLabel} · ${engineLabel}`);

      onPhotoProcessed(result.dataUrl);
      setAiState('done');
      statusTimerRef.current = setTimeout(() => {
        if (isMountedRef.current && jobId === jobIdRef.current) setAiState('idle');
      }, 3500);
    } catch (err) {
      if (!isMountedRef.current || jobId !== jobIdRef.current) return;
      console.error('AI removal error:', err);
      setAiErrorMsg(
        err?.message || 'Gagal memproses AI. Pastikan koneksi internet aktif saat pertama kali mengunduh model.'
      );
      setAiState('error');
      statusTimerRef.current = setTimeout(() => {
        if (isMountedRef.current && jobId === jobIdRef.current) setAiState('idle');
      }, 6000);
    }
  };

  // 2. Smart Perceptual Flood-Fill Color Removal
  const handleRemoveColor = async (mode) => {
    if (!currentPhotoSrc || isColorProcessing || aiState === 'loading') return;
    const jobId = ++jobIdRef.current;
    setIsColorProcessing(true);
    setAiErrorMsg('');
    setIsComparingOriginal(false);

    try {
      const colorRefinement = {
        ...refinement,
        decontaminate: Math.max(refinement.decontaminate, 70),
      };
      const result = await removeColorBackground(
        originalPhotoSrc || currentPhotoSrc,
        mode,
        tolerance,
        {
          contiguous: contiguousOnly,
          refinement: colorRefinement,
        }
      );

      if (!isMountedRef.current || jobId !== jobIdRef.current) return;

      cutoutSessionRef.current = {
        width: result.width,
        height: result.height,
        sourceRgba: result.sourceRgba,
        rawAlpha: result.rawAlpha,
      };
      lastRefinedUrlRef.current = result.dataUrl;
      setRefinement(colorRefinement);
      setHasCutout(true);
      setIsRefinementOpen(true);
      setAiMeta(`Flood-Fill (${COLOR_BG_MODES.find((m) => m.id === mode)?.label || mode})`);
      onPhotoProcessed(result.dataUrl);
    } catch (err) {
      if (!isMountedRef.current || jobId !== jobIdRef.current) return;
      console.error('Color removal error:', err);
      setAiErrorMsg('Gagal memproses penghapusan warna latar belakang.');
    } finally {
      if (isMountedRef.current && jobId === jobIdRef.current) {
        setIsColorProcessing(false);
      }
    }
  };

  const handleToggleCompare = () => {
    if (!originalPhotoSrc || !lastRefinedUrlRef.current) return;
    if (isComparingOriginal) {
      setIsComparingOriginal(false);
      onPhotoProcessed(lastRefinedUrlRef.current);
    } else {
      setIsComparingOriginal(true);
      onPhotoProcessed(originalPhotoSrc);
    }
  };

  const handleRestoreOriginal = () => {
    if (!originalPhotoSrc) return;
    setIsComparingOriginal(false);
    onPhotoProcessed(originalPhotoSrc);
  };

  // 3. Custom Card Background Upload
  const handleBgUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => onCustomBgChange(event.target.result);
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const isLoading = aiState === 'loading' || isColorProcessing;
  const activeQualityPreset = AI_QUALITY_PRESETS[aiQuality];

  return (
    <Card padding="md">
      <CardHeader className="mb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm uppercase tracking-wide flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-muted-foreground shrink-0" />
            <span>Hapus Latar Belakang</span>
          </CardTitle>
          <Badge
            tone={gpuAvailable ? 'forest' : 'default'}
            appearance="soft"
            shape="square"
            className="text-[10px] py-0.5 px-2"
            title={gpuAvailable ? 'Browser mendukung akselerasi WebGPU' : 'Berjalan dengan WebAssembly CPU lokal'}
          >
            {gpuAvailable ? (
              <>
                <Zap className="w-3 h-3 shrink-0" />
                <span>WebGPU</span>
              </>
            ) : (
              <>
                <Cpu className="w-3 h-3 shrink-0" />
                <span>WASM</span>
              </>
            )}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-3.5">
        {/* 1. AI Background Removal Section */}
        <div className="rounded-xl border border-border bg-secondary p-3 space-y-3">
          {/* Quality Tier Selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-foreground/90">Kualitas Model AI</span>
              <span className="text-muted-foreground">{activeQualityPreset.hint}</span>
            </div>
            <SegmentedControl
              value={aiQuality}
              onValueChange={(val) => setAiQuality(val)}
              className="w-full grid grid-cols-3"
              options={Object.values(AI_QUALITY_PRESETS).map((tier) => ({
                value: tier.id,
                label: tier.label,
                disabled: isLoading,
              }))}
            />
          </div>

          {/* Primary AI Action Button */}
          <Button
            size="md"
            fullWidth
            loading={aiState === 'loading'}
            disabled={isLoading || !currentPhotoSrc}
            onClick={handleRemoveAI}
            tone={aiState === 'done' ? 'forest' : aiState === 'error' ? 'fire' : 'default'}
            startIcon={
              aiState === 'done' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : aiState === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" />
              )
            }
          >
            {aiState === 'loading'
              ? aiStage
              : aiState === 'done'
              ? `Selesai! Background Dihapus (${aiMeta})`
              : aiState === 'error'
              ? 'Gagal — Coba Lagi'
              : `Hapus Background AI (${activeQualityPreset.label})`}
          </Button>

          {/* Progress Bar */}
          {aiState === 'loading' && (
            <Progress
              value={aiProgress}
              label="ISNet ONNX · Lokal di browser"
              showValue
              variant="info"
            />
          )}

          {/* Error Feedback */}
          {aiErrorMsg && (
            <Alert variant="danger" onDismiss={() => setAiErrorMsg('')}>
              {aiErrorMsg}
            </Alert>
          )}

          {/* Subtle status when idle */}
          {aiState === 'idle' && !aiErrorMsg && (
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Gratis · Tanpa API key · Auto Anti-Halo</span>
              {aiMeta && <span className="font-medium text-foreground/80">{aiMeta}</span>}
            </div>
          )}
        </div>

        {/* 2. Real-Time Non-Destructive Edge Refinement */}
        {hasCutout && (
          <div className="rounded-xl border border-border bg-secondary overflow-hidden">
            <button
              type="button"
              onClick={() => setIsRefinementOpen((prev) => !prev)}
              className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer bg-transparent"
            >
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Penyempurnaan Tepi (Real-Time)</span>
              </span>
              {isRefinementOpen ? (
                <ChevronUp className="w-4 h-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              )}
            </button>

            {isRefinementOpen && (
              <div className="px-3 pb-3 pt-2 space-y-3 border-t border-border">
                {/* Refinement Presets + Before/After */}
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1 flex-wrap">
                    {Object.values(REFINEMENT_PRESETS).map((preset) => (
                      <Button
                        key={preset.id}
                        size="sm"
                        appearance={activePreset === preset.id ? 'contained' : 'bordered'}
                        onClick={() => applyRefinementPreset(preset.id)}
                        className="h-7 px-2 text-[11px]"
                      >
                        {preset.label}
                      </Button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      appearance={isComparingOriginal ? 'contained' : 'bordered'}
                      onClick={handleToggleCompare}
                      className="h-7 px-2 text-[11px]"
                      title="Bandingkan foto asli dengan hasil hapus latar"
                      startIcon={<Eye className="w-3 h-3" />}
                    >
                      {isComparingOriginal ? 'Asli' : 'Bandingkan'}
                    </Button>
                    <IconButton
                      size="sm"
                      appearance="ghost"
                      aria-label="Kembalikan ke foto asli"
                      onClick={handleRestoreOriginal}
                      title="Kembalikan ke foto asli"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </IconButton>
                  </div>
                </div>

                {/* Anti-Halo Decontamination */}
                <div className="space-y-1">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="font-medium text-foreground/90">Anti-Halo (Hapus Bias Warna Tepi)</span>
                    <span className="font-mono text-muted-foreground">{refinement.decontaminate}%</span>
                  </div>
                  <Slider
                    size="sm"
                    min={0}
                    max={100}
                    value={refinement.decontaminate}
                    onValueChange={(val) => updateRefinementField('decontaminate', toNum(val))}
                    aria-label="Anti-Halo"
                  />
                </div>

                {/* Edge Shift & Feather */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="font-medium text-foreground/90">Kikis / Perluas Tepi</span>
                      <span className="font-mono text-muted-foreground">
                        {refinement.edgeShift > 0 ? `+${refinement.edgeShift}` : refinement.edgeShift}px
                      </span>
                    </div>
                    <Slider
                      size="sm"
                      min={-4}
                      max={4}
                      step={1}
                      value={refinement.edgeShift}
                      onValueChange={(val) => updateRefinementField('edgeShift', toNum(val))}
                      aria-label="Kikis atau perluas tepi"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="font-medium text-foreground/90">Haluskan Tepi</span>
                      <span className="font-mono text-muted-foreground">{refinement.feather}px</span>
                    </div>
                    <Slider
                      size="sm"
                      min={0}
                      max={5}
                      step={1}
                      value={refinement.feather}
                      onValueChange={(val) => updateRefinementField('feather', toNum(val))}
                      aria-label="Haluskan tepi"
                    />
                  </div>
                </div>

                {/* Mask Sharpness + Despeckle Toggle */}
                <div className="space-y-1">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="font-medium text-foreground/90">Bersihkan Kabut Mask</span>
                    <span className="font-mono text-muted-foreground">{refinement.maskSharpness}%</span>
                  </div>
                  <Slider
                    size="sm"
                    min={0}
                    max={90}
                    value={refinement.maskSharpness}
                    onValueChange={(val) => updateRefinementField('maskSharpness', toNum(val))}
                    aria-label="Bersihkan kabut mask"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] text-foreground/90 font-medium">
                    Hapus serpihan/bintik kecil di luar objek
                  </span>
                  <Switch
                    checked={refinement.despeckle}
                    onCheckedChange={(checked) => updateRefinementField('despeckle', checked)}
                    aria-label="Hapus serpihan kecil di luar objek"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. Smart Flood-Fill Color Removal */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground/90">Hapus Latar Warna Solid (Cepat)</span>
            <div
              className="flex items-center gap-1.5"
              title="Hanya hapus warna yang tersambung dari pinggir foto agar kemeja putih/mata tidak ikut terhapus"
            >
              <Checkbox
                checked={contiguousOnly}
                onCheckedChange={(checked) => setContiguousOnly(Boolean(checked))}
                disabled={isLoading}
                tone="forest"
                label={
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span>Aman Baju</span>
                  </span>
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {COLOR_BG_MODES.map((mode) => {
              const Icon = mode.icon;
              return (
                <Button
                  key={mode.id}
                  size="sm"
                  appearance="bordered"
                  fullWidth
                  onClick={() => handleRemoveColor(mode.id)}
                  disabled={isLoading || !currentPhotoSrc}
                  title={mode.title}
                  className="text-xs px-2"
                >
                  {mode.swatch ? (
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-border shrink-0"
                      style={{ backgroundColor: mode.swatch }}
                    />
                  ) : (
                    Icon && <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  )}
                  <span className="truncate">{mode.label}</span>
                </Button>
              );
            })}
          </div>

          {/* Tolerance Slider */}
          <div className="space-y-1">
            <div className="flex justify-between items-center text-[11px]">
              <span className="font-medium text-foreground/80">Toleransi Warna</span>
              <span className="font-mono text-muted-foreground">{tolerance}</span>
            </div>
            <Slider
              size="sm"
              min={10}
              max={100}
              value={tolerance}
              disabled={isLoading}
              onValueChange={(val) => setTolerance(toNum(val))}
              aria-label="Toleransi warna hapus latar"
            />
          </div>
        </div>

        {/* 4. Manual Touch-Up & Magic Eraser */}
        <Button
          size="md"
          appearance="bordered"
          fullWidth
          onClick={onOpenEraser}
          disabled={isLoading || !currentPhotoSrc}
          startIcon={<Eraser className="w-3.5 h-3.5 shrink-0" />}
        >
          Sikat Manual &amp; Magic Eraser (Rapikan Detail)
        </Button>

        <Divider />

        {/* 5. Custom Template Background */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-foreground/90 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />
              Template Background
            </span>
            {customBgUrl && (
              <Button
                size="sm"
                appearance="ghost"
                onClick={() => onCustomBgChange(null)}
                startIcon={<RotateCcw className="w-3 h-3" />}
                className="text-[11px] h-6 px-2"
              >
                Standar Gesit
              </Button>
            )}
          </div>
          <Button
            size="sm"
            appearance="dashed"
            fullWidth
            onClick={() => bgInputRef.current?.click()}
          >
            {customBgUrl ? 'Ganti Template Background Custom' : 'Upload Template Kartu Sendiri (Opsional)'}
          </Button>
          <input
            ref={bgInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleBgUpload}
          />
        </div>
      </CardContent>
    </Card>
  );
}
