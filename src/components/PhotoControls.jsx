import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  RotateCw,
  FlipHorizontal,
  Maximize2,
  RotateCcw,
  Sun,
  Contrast,
  Droplet,
  SlidersHorizontal,
  Sparkles,
  Moon,
  Wand2,
  Palette,
  RefreshCw,
} from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Button,
  Slider,
  Divider,
  Alert,
  useToast,
} from '@fujiui/react';
import { cn } from '@/lib/utils';
import { convertHeicToBlob } from '../utils/heicConverter';

const COLOR_PRESETS = [
  {
    id: 'asli',
    name: 'Asli',
    values: { brightness: 100, contrast: 100, saturation: 100, hue: 0, sepia: 0, grayscale: 0, blur: 0 },
  },
  {
    id: 'studio',
    name: 'Studio Jernih',
    values: { brightness: 106, contrast: 112, saturation: 110, hue: 0, sepia: 0, grayscale: 0, blur: 0 },
  },
  {
    id: 'vivid',
    name: 'Vivid Cerah',
    values: { brightness: 102, contrast: 122, saturation: 145, hue: 0, sepia: 0, grayscale: 0, blur: 0 },
  },
  {
    id: 'warm',
    name: 'Warm Tone',
    values: { brightness: 104, contrast: 102, saturation: 112, hue: 0, sepia: 24, grayscale: 0, blur: 0 },
  },
  {
    id: 'bw',
    name: 'Hitam Putih',
    values: { brightness: 106, contrast: 125, saturation: 0, hue: 0, sepia: 0, grayscale: 100, blur: 0 },
  },
  {
    id: 'vintage',
    name: 'Vintage',
    values: { brightness: 100, contrast: 92, saturation: 82, hue: -8, sepia: 38, grayscale: 0, blur: 0 },
  },
];

const DEFAULT_TEMPLATE_ASSETS = ['/assets/model-woman.png', '/assets/model-man.png'];
const toNum = (val) => (Array.isArray(val) ? val[0] : val);

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Gagal membaca data gambar.'));
    reader.readAsDataURL(blob);
  });
}

export default function PhotoControls({
  photoConfig,
  onPhotoChange,
  onNewPhotoUploaded,
  onResetPhoto,
  originalPhotoSrc,
  onOpenRetouch,
}) {
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isConvertingHeic, setIsConvertingHeic] = useState(false);
  const fileInputRef = useRef(null);
  const toast = useToast();

  // File Upload Processor (Supports Drag & Drop and File Input)
  const processFile = async (file) => {
    if (!file) return;

    const fileName = file.name.toLowerCase();
    const fileType = (file.type || '').toLowerCase();
    const isHeic =
      fileName.endsWith('.heic') ||
      fileName.endsWith('.heif') ||
      fileType.includes('heic') ||
      fileType.includes('heif');

    try {
      if (isHeic) {
        setIsConvertingHeic(true);
        try {
          const blob = await convertHeicToBlob(file);
          const dataUrl = await blobToDataUrl(blob);
          onNewPhotoUploaded(dataUrl);
          toast.add({
            title: 'Foto HEIC siap digunakan',
            description: 'Berhasil dikonversi otomatis ke PNG.',
            data: { variant: 'success' },
          });
        } catch (err) {
          console.error('Gagal konversi HEIC:', err);
          toast.add({
            title: 'Format HEIC tidak didukung',
            description: 'Gunakan format JPG/PNG atau screenshot foto tersebut.',
            data: { variant: 'danger' },
          });
        } finally {
          setIsConvertingHeic(false);
        }
      } else {
        const reader = new FileReader();
        reader.onload = (e) => {
          onNewPhotoUploaded(e.target.result);
        };
        reader.onerror = () => {
          toast.add({
            title: 'Gagal membaca file gambar',
            description: 'Pastikan file gambar valid dan tidak rusak.',
            data: { variant: 'danger' },
          });
        };
        reader.readAsDataURL(file);
      }
    } catch (e) {
      console.error('Upload error:', e);
      toast.add({
        title: 'Gagal mengunggah file foto',
        data: { variant: 'danger' },
      });
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDraggingOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) processFile(file);
  };

  const handleInputChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const rotate90 = () => {
    let nextRot = ((photoConfig.rotation + 90 + 180) % 360 + 360) % 360 - 180;
    if (nextRot === -180) nextRot = 180;
    onPhotoChange({ rotation: nextRot });
  };

  const toggleFlip = () => {
    onPhotoChange({ flipH: !photoConfig.flipH });
  };

  const centerPhoto = () => {
    onPhotoChange({ posX: 22, posY: 50 });
  };

  const resetColorFilters = () => {
    onPhotoChange({
      brightness: 100,
      contrast: 100,
      saturation: 100,
      hue: 0,
      sepia: 0,
      grayscale: 0,
      blur: 0,
    });
  };

  const applyPreset = (presetValues) => {
    onPhotoChange(presetValues);
  };

  const hasCustomUploadedPhoto =
    Boolean(originalPhotoSrc) && !DEFAULT_TEMPLATE_ASSETS.includes(originalPhotoSrc);

  return (
    <Card padding="md">
      <CardHeader className="mb-3">
        <CardTitle className="text-sm uppercase tracking-wide flex items-center gap-2">
          <UploadCloud className="w-4 h-4 text-muted-foreground shrink-0" />
          <span>Upload &amp; Pengaturan Foto Karyawan</span>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Drag & Drop Upload Zone */}
        <div
          className={cn(
            'border-2 border-dashed rounded-xl text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-1.5 overflow-hidden',
            isDraggingOver
              ? 'border-primary bg-accent'
              : 'border-border bg-secondary hover:border-input hover:bg-accent',
            hasCustomUploadedPhoto ? 'p-2 aspect-video' : 'p-5'
          )}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.heic,.heif,image/heic,image/heif"
            className="hidden"
            onChange={handleInputChange}
          />
          {hasCustomUploadedPhoto ? (
            <div className="relative w-full h-full group">
              <img
                src={originalPhotoSrc}
                alt="Foto yang diunggah"
                className="w-full h-full object-contain rounded-lg"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg flex items-center justify-center gap-2">
                <span className="text-xs font-semibold text-white bg-black/60 px-3 py-1.5 rounded-lg backdrop-blur-sm">
                  Ganti Foto
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="w-10 h-10 rounded-full bg-secondary border border-border flex items-center justify-center text-foreground mb-1">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div className="text-xs font-semibold text-foreground">Klik atau Seret Foto ke Sini</div>
              <div className="text-[11px] text-muted-foreground">
                Mendukung JPG, PNG, WEBP &amp; HEIC (iPhone)
              </div>
            </>
          )}
        </div>

        {/* HEIC Progress Banner */}
        {isConvertingHeic && (
          <Alert variant="info" title="Mengonversi foto Apple HEIC/HEIF...">
            Mohon tunggu sebentar, foto sedang diproses secara lokal di browser.
          </Alert>
        )}

        {/* Quick Transform Toolbar */}
        <div className="grid grid-cols-3 gap-2">
          <Button
            size="sm"
            appearance="bordered"
            fullWidth
            onClick={rotate90}
            title="Putar 90 Derajat"
            startIcon={<RotateCw className="w-3.5 h-3.5 shrink-0" />}
          >
            <span className="hidden sm:inline">Putar 90°</span>
            <span className="sm:hidden">Putar</span>
          </Button>

          <Button
            size="sm"
            appearance={photoConfig.flipH ? 'contained' : 'bordered'}
            fullWidth
            onClick={toggleFlip}
            title="Cermin / Balik Horizontal"
            startIcon={<FlipHorizontal className="w-3.5 h-3.5 shrink-0" />}
          >
            <span className="hidden sm:inline">Cermin (Flip)</span>
            <span className="sm:hidden">Cermin</span>
          </Button>

          <Button
            size="sm"
            appearance="bordered"
            fullWidth
            onClick={centerPhoto}
            title="Kembalikan ke Posisi Ideal"
            startIcon={<Maximize2 className="w-3.5 h-3.5 shrink-0" />}
          >
            <span className="hidden sm:inline">Ke Tengah</span>
            <span className="sm:hidden">Tengah</span>
          </Button>
        </div>

        {/* Sliders: Zoom, X, Y, Rotation */}
        <div className="space-y-3 pt-1">
          <div className="space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-foreground/90">Zoom Ukuran Foto</span>
              <span className="font-mono text-muted-foreground font-medium">{Math.round(photoConfig.zoom)}%</span>
            </div>
            <Slider
              size="sm"
              min={10}
              max={300}
              value={photoConfig.zoom}
              onValueChange={(val) => onPhotoChange({ zoom: toNum(val) })}
              aria-label="Zoom ukuran foto"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-foreground/90">Geser X</span>
                <span className="font-mono text-muted-foreground font-medium">{photoConfig.posX}px</span>
              </div>
              <Slider
                size="sm"
                min={-350}
                max={350}
                value={photoConfig.posX}
                onValueChange={(val) => onPhotoChange({ posX: toNum(val) })}
                aria-label="Geser posisi horizontal foto"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-foreground/90">Geser Y</span>
                <span className="font-mono text-muted-foreground font-medium">{photoConfig.posY}px</span>
              </div>
              <Slider
                size="sm"
                min={-350}
                max={350}
                value={photoConfig.posY}
                onValueChange={(val) => onPhotoChange({ posY: toNum(val) })}
                aria-label="Geser posisi vertikal foto"
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-foreground/90">Rotasi Sudut Bebas</span>
              <span className="font-mono text-muted-foreground font-medium">{photoConfig.rotation}°</span>
            </div>
            <Slider
              size="sm"
              min={-180}
              max={180}
              value={photoConfig.rotation}
              onValueChange={(val) => onPhotoChange({ rotation: toNum(val) })}
              aria-label="Rotasi sudut bebas foto"
            />
          </div>
        </div>

        <Divider />

        {/* Color & Photo Filters */}
        <div className="space-y-3">
          {onOpenRetouch && (
            <Button
              size="sm"
              appearance="bordered"
              tone="sun"
              fullWidth
              onClick={onOpenRetouch}
              startIcon={<Sparkles className="w-4 h-4 shrink-0" />}
            >
              Haluskan Wajah &amp; Retouch Kulit (Auto / Kuas)
            </Button>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground uppercase tracking-wide flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-amber-500" />
              <span>Edit Warna &amp; Filter Foto</span>
            </span>
            <Button
              size="sm"
              appearance="ghost"
              onClick={resetColorFilters}
              title="Reset Semua Filter Warna"
              startIcon={<RefreshCw className="w-3 h-3" />}
              className="text-[11px]"
            >
              Reset Warna
            </Button>
          </div>

          {/* Quick Color Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-muted-foreground">Preset Warna Cepat:</div>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  size="sm"
                  appearance="bordered"
                  onClick={() => applyPreset(preset.values)}
                  className="text-xs h-7 px-2.5"
                >
                  {preset.name}
                </Button>
              ))}
            </div>
          </div>

          {/* Filter Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="flex items-center gap-1 font-medium text-foreground/90">
                  <Droplet className="w-3.5 h-3.5 text-amber-500" /> Saturasi
                </span>
                <span className="font-mono text-muted-foreground font-medium">{photoConfig.saturation ?? 100}%</span>
              </div>
              <Slider
                size="sm"
                tone="sun"
                min={0}
                max={200}
                value={photoConfig.saturation ?? 100}
                onValueChange={(val) => onPhotoChange({ saturation: toNum(val) })}
                aria-label="Saturasi warna foto"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="flex items-center gap-1 font-medium text-foreground/90">
                  <Contrast className="w-3.5 h-3.5 text-blue-500" /> Kontras
                </span>
                <span className="font-mono text-muted-foreground font-medium">{photoConfig.contrast ?? 100}%</span>
              </div>
              <Slider
                size="sm"
                tone="water"
                min={50}
                max={150}
                value={photoConfig.contrast ?? 100}
                onValueChange={(val) => onPhotoChange({ contrast: toNum(val) })}
                aria-label="Kontras foto"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="flex items-center gap-1 font-medium text-foreground/90">
                  <Sun className="w-3.5 h-3.5 text-yellow-500" /> Kecerahan
                </span>
                <span className="font-mono text-muted-foreground font-medium">{photoConfig.brightness ?? 100}%</span>
              </div>
              <Slider
                size="sm"
                tone="sun"
                min={50}
                max={150}
                value={photoConfig.brightness ?? 100}
                onValueChange={(val) => onPhotoChange({ brightness: toNum(val) })}
                aria-label="Kecerahan foto"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="flex items-center gap-1 font-medium text-foreground/90">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-purple-500" /> Rona (Hue)
                </span>
                <span className="font-mono text-muted-foreground font-medium">{photoConfig.hue ?? 0}°</span>
              </div>
              <Slider
                size="sm"
                tone="water"
                min={-180}
                max={180}
                value={photoConfig.hue ?? 0}
                onValueChange={(val) => onPhotoChange({ hue: toNum(val) })}
                aria-label="Rona warna foto"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="flex items-center gap-1 font-medium text-foreground/90">
                  <Sparkles className="w-3.5 h-3.5 text-orange-500" /> Sepia (Warmth)
                </span>
                <span className="font-mono text-muted-foreground font-medium">{photoConfig.sepia ?? 0}%</span>
              </div>
              <Slider
                size="sm"
                tone="fire"
                min={0}
                max={100}
                value={photoConfig.sepia ?? 0}
                onValueChange={(val) => onPhotoChange({ sepia: toNum(val) })}
                aria-label="Efek sepia foto"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="flex items-center gap-1 font-medium text-foreground/90">
                  <Moon className="w-3.5 h-3.5 text-muted-foreground" /> Hitam &amp; Putih
                </span>
                <span className="font-mono text-muted-foreground font-medium">{photoConfig.grayscale ?? 0}%</span>
              </div>
              <Slider
                size="sm"
                min={0}
                max={100}
                value={photoConfig.grayscale ?? 0}
                onValueChange={(val) => onPhotoChange({ grayscale: toNum(val) })}
                aria-label="Efek hitam putih foto"
              />
            </div>
          </div>

          {/* Smoothness / Blur */}
          <div className="space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="flex items-center gap-1 font-medium text-foreground/90">
                <Wand2 className="w-3.5 h-3.5 text-emerald-500" /> Kehalusan / Blur
              </span>
              <span className="font-mono text-muted-foreground font-medium">{photoConfig.blur ?? 0}px</span>
            </div>
            <Slider
              size="sm"
              tone="forest"
              min={0}
              max={5}
              step={0.5}
              value={photoConfig.blur ?? 0}
              onValueChange={(val) => onPhotoChange({ blur: toNum(val) })}
              aria-label="Blur foto"
            />
          </div>
        </div>

        <Divider />

        {/* Reset Photo Settings */}
        <Button
          size="sm"
          appearance="bordered"
          fullWidth
          onClick={onResetPhoto}
          startIcon={<RotateCcw className="w-3.5 h-3.5" />}
        >
          Reset Semua Transformasi &amp; Warna Foto
        </Button>
      </CardContent>
    </Card>
  );
}
