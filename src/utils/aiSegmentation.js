/**
 * Advanced Client-Side Background Removal & Edge Refinement Engine
 * Powered by @imgly/background-removal (ISNet ONNX models via WebGPU / WASM)
 * with real-time alpha matting, anti-halo color decontamination, and perceptual flood-fill.
 */

const MAX_WORKING_DIMENSION = 1600;

export const AI_QUALITY_PRESETS = {
  fast: {
    id: 'fast',
    model: 'isnet_quint8',
    label: 'Cepat',
    hint: '~40 MB · Ringan',
  },
  balanced: {
    id: 'balanced',
    model: 'isnet_fp16',
    label: 'Presisi',
    hint: '~80 MB · Direkomendasikan',
  },
  max: {
    id: 'max',
    model: 'isnet',
    label: 'Maksimal',
    hint: '~168 MB · Detail rambut terbaik',
  },
};

export const REFINEMENT_PRESETS = {
  standard: {
    id: 'standard',
    label: 'Standar',
    options: {
      decontaminate: 65,
      edgeShift: 0,
      feather: 1,
      maskSharpness: 35,
      despeckle: true,
    },
  },
  softHair: {
    id: 'softHair',
    label: 'Rambut Halus',
    options: {
      decontaminate: 80,
      edgeShift: 0,
      feather: 2,
      maskSharpness: 15,
      despeckle: true,
    },
  },
  crispEdge: {
    id: 'crispEdge',
    label: 'Tepi Tajam',
    options: {
      decontaminate: 75,
      edgeShift: -1,
      feather: 1,
      maskSharpness: 60,
      despeckle: true,
    },
  },
};

export const DEFAULT_REFINEMENT_OPTIONS = {
  ...REFINEMENT_PRESETS.standard.options,
};

let imglyModulePromise = null;
let gpuSupportPromise = null;

async function getImglyModule() {
  if (!imglyModulePromise) {
    imglyModulePromise = import('@imgly/background-removal');
  }
  return imglyModulePromise;
}

/**
 * Detect whether WebGPU is usable in the current browser.
 */
export async function detectWebGpuSupport() {
  if (!gpuSupportPromise) {
    gpuSupportPromise = (async () => {
      try {
        if (typeof navigator === 'undefined' || !navigator.gpu) return false;
        const adapter = await navigator.gpu.requestAdapter();
        return Boolean(adapter);
      } catch {
        return false;
      }
    })();
  }
  return gpuSupportPromise;
}

/**
 * Load an image source into a normalized working canvas (capped for speed while keeping >450 DPI for CR80).
 */
async function loadNormalizedImage(imgSrc) {
  let finalSrc = imgSrc;
  let objectUrlToRevoke = null;

  if (
    typeof imgSrc === 'string' &&
    imgSrc.startsWith('http') &&
    typeof window !== 'undefined' &&
    !imgSrc.startsWith(window.location.origin)
  ) {
    try {
      const res = await fetch(imgSrc, { mode: 'cors' });
      const blob = await res.blob();
      finalSrc = URL.createObjectURL(blob);
      objectUrlToRevoke = finalSrc;
    } catch (err) {
      console.warn('CORS fetch fallback:', err);
    }
  }

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Gagal memuat gambar sumber. Pastikan foto valid.'));
      img.src = finalSrc;
    });

    const natW = img.naturalWidth || img.width || 600;
    const natH = img.naturalHeight || img.height || 800;
    const scale = Math.min(1, MAX_WORKING_DIMENSION / Math.max(natW, natH));
    const width = Math.max(1, Math.round(natW * scale));
    const height = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    const imageData = ctx.getImageData(0, 0, width, height);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Gagal menyiapkan buffer gambar.'))),
        'image/png'
      );
    });

    return {
      width,
      height,
      sourceRgba: new Uint8ClampedArray(imageData.data),
      blob,
    };
  } finally {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
  }
}

/**
 * Decode a PNG blob into an ImageData of the exact expected dimensions.
 */
async function decodeBlobToRgba(blob, expectedWidth, expectedHeight) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Gagal membaca hasil segmentasi AI.'));
      img.src = url;
    });

    const width = expectedWidth || img.naturalWidth || img.width;
    const height = expectedHeight || img.naturalHeight || img.height;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height).data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Preload a specific AI model in the background so subsequent removals are near-instant.
 */
export async function preloadAIModel(quality = 'balanced', preferGpu = true) {
  const { preload } = await getImglyModule();
  const preset = AI_QUALITY_PRESETS[quality] || AI_QUALITY_PRESETS.balanced;
  const hasGpu = preferGpu && (await detectWebGpuSupport());
  const device = hasGpu ? 'gpu' : 'cpu';

  try {
    await preload({ model: preset.model, device });
  } catch {
    if (device === 'gpu') {
      await preload({ model: preset.model, device: 'cpu' });
    }
  }
}

/**
 * Remove background using ONNX ISNet AI model with monotonic progress and automatic GPU -> CPU fallback.
 * Returns a rich cutout session object so edge refinement sliders can update instantaneously without re-running AI.
 */
export async function segmentPortraitAI(imgSrc, options = {}) {
  // Support legacy signature: segmentPortraitAI(imgSrc, onProgressFn)
  const opts = typeof options === 'function' ? { onProgress: options } : options;
  const {
    quality = 'balanced',
    preferGpu = true,
    refinement = DEFAULT_REFINEMENT_OPTIONS,
    onProgress,
  } = opts;

  const preset = AI_QUALITY_PRESETS[quality] || AI_QUALITY_PRESETS.balanced;
  const { removeBackground } = await getImglyModule();
  const hasGpu = preferGpu && (await detectWebGpuSupport());
  let deviceUsed = hasGpu ? 'gpu' : 'cpu';

  const emitProgress = (() => {
    let highest = 0;
    const fetchTracker = new Map();
    return (key, current, total, customStage) => {
      if (!onProgress) return;
      let percent = highest;
      let stage = customStage || 'Memproses foto...';

      if (key === 'prepare') {
        percent = Math.max(highest, current);
        stage = customStage || 'Menyiapkan foto resolusi optimal...';
      } else if (key.startsWith('fetch:')) {
        if (total > 0) {
          fetchTracker.set(key, { current: Math.min(current, total), total });
        }
        let sumCur = 0;
        let sumTot = 0;
        for (const entry of fetchTracker.values()) {
          sumCur += entry.current;
          sumTot += entry.total;
        }
        const ratio = sumTot > 0 ? sumCur / sumTot : 0;
        percent = Math.max(highest, 5 + Math.round(ratio * 65));
        stage = key.includes('wasm') || key.includes('onnx')
          ? 'Memuat runtime AI (WASM)...'
          : `Mengunduh model ${preset.label} (${preset.hint.split('·')[0].trim()})...`;
      } else if (key === 'compute:decode') {
        percent = Math.max(highest, 74);
        stage = 'Membaca struktur gambar...';
      } else if (key === 'compute:inference') {
        percent = Math.max(highest, 82);
        stage = deviceUsed === 'gpu'
          ? 'AI memisahkan objek & rambut (WebGPU)...'
          : 'AI memisahkan objek & rambut...';
      } else if (key === 'compute:mask') {
        percent = Math.max(highest, 91);
        stage = 'Menyusun alpha mask presisi...';
      } else if (key === 'compute:encode') {
        percent = Math.max(highest, 95);
        stage = 'Menyempurnakan tepi & anti-halo...';
      } else if (key === 'refine') {
        percent = Math.max(highest, current);
        stage = customStage || 'Menyempurnakan tepi & anti-halo...';
      }

      highest = Math.min(100, percent);
      onProgress({ percent: highest, stage, device: deviceUsed, model: preset.model });
    };
  })();

  emitProgress('prepare', 4, 100, 'Menyiapkan foto resolusi optimal...');
  const { width, height, sourceRgba, blob } = await loadNormalizedImage(imgSrc);

  const runWithDevice = async (device) => {
    return removeBackground(blob, {
      model: preset.model,
      device,
      rescale: true,
      output: {
        format: 'image/png',
        quality: 1.0,
      },
      progress: (key, current, total) => {
        emitProgress(key, current, total);
      },
    });
  };

  let resultBlob;
  try {
    resultBlob = await runWithDevice(deviceUsed);
  } catch (err) {
    if (deviceUsed === 'gpu') {
      console.warn('WebGPU inference failed, falling back to WASM CPU:', err);
      deviceUsed = 'cpu';
      emitProgress('prepare', 20, 100, 'Beralih ke mode CPU WASM...');
      resultBlob = await runWithDevice('cpu');
    } else {
      throw err;
    }
  }

  emitProgress('refine', 96, 100, 'Menyempurnakan tepi & anti-halo...');
  const segmentedRgba = await decodeBlobToRgba(resultBlob, width, height);
  const pixelCount = width * height;
  const rawAlpha = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    rawAlpha[i] = segmentedRgba[i * 4 + 3];
  }

  const cutout = {
    width,
    height,
    sourceRgba,
    rawAlpha,
    deviceUsed,
    modelUsed: preset.model,
    qualityUsed: preset.id,
  };

  const dataUrl = refinePortraitCutout(cutout, refinement);
  emitProgress('refine', 100, 100, 'Selesai!');

  return {
    ...cutout,
    dataUrl,
  };
}

/**
 * Separable 1D morphological min (erode) or max (dilate) filter in O(W * H).
 */
function morphAlpha(alpha, width, height, radius, isDilate) {
  if (radius <= 0) return alpha;
  const r = Math.min(6, Math.round(radius));
  const temp = new Uint8Array(alpha.length);
  const out = new Uint8Array(alpha.length);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let best = isDilate ? 0 : 255;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        const v = alpha[row + kx];
        if (isDilate ? v > best : v < best) best = v;
      }
      temp[row + x] = best;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height - 1, y + r);
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let best = isDilate ? 0 : 255;
      for (let ky = y0; ky <= y1; ky++) {
        const v = temp[ky * width + x];
        if (isDilate ? v > best : v < best) best = v;
      }
      out[row + x] = best;
    }
  }

  return out;
}

/**
 * Fast 2-pass separable box blur (smooth Gaussian approximation) on an 8-bit alpha channel in O(W * H).
 */
function blurAlpha(alpha, width, height, radius) {
  if (radius <= 0) return alpha;
  const r = Math.min(6, Math.round(radius));
  let src = alpha;
  let tmp = new Uint8Array(alpha.length);
  let dst = new Uint8Array(alpha.length);

  for (let pass = 0; pass < 2; pass++) {
    // Horizontal sliding sum
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      let count = 0;
      for (let kx = 0; kx <= Math.min(width - 1, r); kx++) {
        sum += src[row + kx];
        count++;
      }
      for (let x = 0; x < width; x++) {
        tmp[row + x] = Math.round(sum / count);
        const addIdx = x + r + 1;
        if (addIdx < width) {
          sum += src[row + addIdx];
          count++;
        }
        const remIdx = x - r;
        if (remIdx >= 0) {
          sum -= src[row + remIdx];
          count--;
        }
      }
    }

    // Vertical sliding sum
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let ky = 0; ky <= Math.min(height - 1, r); ky++) {
        sum += tmp[ky * width + x];
        count++;
      }
      for (let y = 0; y < height; y++) {
        dst[y * width + x] = Math.round(sum / count);
        const addRow = y + r + 1;
        if (addRow < height) {
          sum += tmp[addRow * width + x];
          count++;
        }
        const remRow = y - r;
        if (remRow >= 0) {
          sum -= tmp[remRow * width + x];
          count--;
        }
      }
    }

    src = dst;
    if (pass === 0) {
      dst = new Uint8Array(alpha.length);
    }
  }

  return src;
}

/**
 * Remove small disconnected floating islands while preserving the main portrait subject.
 */
function despeckleAlpha(alpha, width, height) {
  const n = width * height;
  const labels = new Int32Array(n);
  const queue = new Int32Array(n);
  const componentSizes = [0]; // 1-indexed
  let currentLabel = 0;
  let largestSize = 0;

  for (let i = 0; i < n; i++) {
    if (alpha[i] < 28 || labels[i] !== 0) continue;

    currentLabel++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    labels[i] = currentLabel;
    let size = 0;

    while (head < tail) {
      const idx = queue[head++];
      size++;
      const x = idx % width;
      const y = (idx - x) / width;

      if (x > 0) {
        const left = idx - 1;
        if (alpha[left] >= 28 && labels[left] === 0) {
          labels[left] = currentLabel;
          queue[tail++] = left;
        }
      }
      if (x + 1 < width) {
        const right = idx + 1;
        if (alpha[right] >= 28 && labels[right] === 0) {
          labels[right] = currentLabel;
          queue[tail++] = right;
        }
      }
      if (y > 0) {
        const up = idx - width;
        if (alpha[up] >= 28 && labels[up] === 0) {
          labels[up] = currentLabel;
          queue[tail++] = up;
        }
      }
      if (y + 1 < height) {
        const down = idx + width;
        if (alpha[down] >= 28 && labels[down] === 0) {
          labels[down] = currentLabel;
          queue[tail++] = down;
        }
      }
    }

    componentSizes.push(size);
    if (size > largestSize) largestSize = size;
  }

  if (largestSize === 0) return alpha;

  // Keep the main subject and any substantial component (>= 2.5% of largest)
  const minKeepSize = Math.max(24, Math.floor(largestSize * 0.025));
  const out = new Uint8Array(alpha);
  for (let i = 0; i < n; i++) {
    const lbl = labels[i];
    if (lbl > 0 && componentSizes[lbl] < minKeepSize) {
      out[i] = 0;
    } else if (alpha[i] < 28) {
      // Zero out isolated faint haze far from any kept component
      const x = i % width;
      const y = (i - x) / width;
      const nearKept =
        (x > 0 && labels[i - 1] > 0 && componentSizes[labels[i - 1]] >= minKeepSize) ||
        (x + 1 < width && labels[i + 1] > 0 && componentSizes[labels[i + 1]] >= minKeepSize) ||
        (y > 0 && labels[i - width] > 0 && componentSizes[labels[i - width]] >= minKeepSize) ||
        (y + 1 < height && labels[i + width] > 0 && componentSizes[labels[i + width]] >= minKeepSize);
      if (!nearKept) {
        out[i] = 0;
      }
    }
  }

  return out;
}

/**
 * Propagate clean opaque foreground colors outward into semi-transparent edge pixels
 * to eliminate studio backdrop color halos (blue/red/white/green fringes).
 */
function decontaminateEdgeColors(sourceRgba, alpha, width, height, strengthPercent) {
  const out = new Uint8ClampedArray(sourceRgba);
  const n = width * height;
  const strength = Math.max(0, Math.min(1, strengthPercent / 100));

  // Always apply final alpha
  if (strength <= 0.001) {
    for (let i = 0; i < n; i++) {
      out[i * 4 + 3] = alpha[i];
    }
    return out;
  }

  const fgR = new Uint8Array(n);
  const fgG = new Uint8Array(n);
  const fgB = new Uint8Array(n);
  let known = new Uint8Array(n);

  const OPAQUE_THRESHOLD = 232;
  for (let i = 0; i < n; i++) {
    if (alpha[i] >= OPAQUE_THRESHOLD) {
      const p = i * 4;
      fgR[i] = sourceRgba[p];
      fgG[i] = sourceRgba[p + 1];
      fgB[i] = sourceRgba[p + 2];
      known[i] = 1;
    }
  }

  // Dilate clean foreground RGB colors outward by 6 rings into translucent edge pixels
  const nextKnown = new Uint8Array(n);
  const nextR = new Uint8Array(n);
  const nextG = new Uint8Array(n);
  const nextB = new Uint8Array(n);

  for (let iter = 0; iter < 6; iter++) {
    nextKnown.set(known);
    nextR.set(fgR);
    nextG.set(fgG);
    nextB.set(fgB);
    let updatedAny = false;

    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const i = row + x;
        if (known[i] || alpha[i] === 0) continue;

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let cnt = 0;

        // 4-connected neighbors first (fast and clean)
        if (x > 0 && known[i - 1]) {
          sumR += fgR[i - 1]; sumG += fgG[i - 1]; sumB += fgB[i - 1]; cnt++;
        }
        if (x + 1 < width && known[i + 1]) {
          sumR += fgR[i + 1]; sumG += fgG[i + 1]; sumB += fgB[i + 1]; cnt++;
        }
        if (y > 0 && known[i - width]) {
          sumR += fgR[i - width]; sumG += fgG[i - width]; sumB += fgB[i - width]; cnt++;
        }
        if (y + 1 < height && known[i + width]) {
          sumR += fgR[i + width]; sumG += fgG[i + width]; sumB += fgB[i + width]; cnt++;
        }

        if (cnt > 0) {
          nextR[i] = Math.round(sumR / cnt);
          nextG[i] = Math.round(sumG / cnt);
          nextB[i] = Math.round(sumB / cnt);
          nextKnown[i] = 1;
          updatedAny = true;
        }
      }
    }

    fgR.set(nextR);
    fgG.set(nextG);
    fgB.set(nextB);
    known.set(nextKnown);
    if (!updatedAny) break;
  }

  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    const p = i * 4;
    out[p + 3] = a;

    if (a > 0 && a < OPAQUE_THRESHOLD && known[i]) {
      const translucency = 1 - a / OPAQUE_THRESHOLD;
      const blend = Math.min(1, strength * Math.pow(translucency, 0.65) * 1.15);
      const inv = 1 - blend;
      out[p] = Math.round(sourceRgba[p] * inv + fgR[i] * blend);
      out[p + 1] = Math.round(sourceRgba[p + 1] * inv + fgG[i] * blend);
      out[p + 2] = Math.round(sourceRgba[p + 2] * inv + fgB[i] * blend);
    }
  }

  return out;
}

/**
 * Real-time non-destructive refinement of a cutout's alpha mask and edge colors.
 * Runs synchronously in ~15-30ms so users can tweak sliders live.
 */
export function refinePortraitCutout(cutout, options = DEFAULT_REFINEMENT_OPTIONS) {
  const { width, height, sourceRgba, rawAlpha } = cutout;
  const {
    decontaminate = 65,
    edgeShift = 0,
    feather = 1,
    maskSharpness = 35,
    despeckle = true,
  } = { ...DEFAULT_REFINEMENT_OPTIONS, ...options };

  const n = width * height;
  let alpha = new Uint8Array(rawAlpha);

  // 1. Alpha levels / haze cleanup
  if (maskSharpness > 0) {
    const s = Math.max(0, Math.min(100, maskSharpness)) / 100;
    const lowCut = Math.round(s * 58);
    const highCut = Math.round(255 - s * 32);
    const span = Math.max(1, highCut - lowCut);

    for (let i = 0; i < n; i++) {
      const a = alpha[i];
      if (a <= lowCut) {
        alpha[i] = 0;
      } else if (a >= highCut) {
        alpha[i] = 255;
      } else {
        const t = (a - lowCut) / span;
        // Blend linear with smoothstep to tighten fuzzy haze without harsh stair-stepping
        const smooth = t * t * (3 - 2 * t);
        const mixed = t * (1 - s * 0.5) + smooth * (s * 0.5);
        alpha[i] = Math.round(mixed * 255);
      }
    }
  }

  // 2. Despeckle stray floating islands
  if (despeckle) {
    alpha = despeckleAlpha(alpha, width, height);
  }

  // 3. Morphological edge shrink / expand (choke)
  if (edgeShift < 0) {
    alpha = morphAlpha(alpha, width, height, Math.abs(edgeShift), false);
  } else if (edgeShift > 0) {
    alpha = morphAlpha(alpha, width, height, edgeShift, true);
  }

  // 4. Smooth edge feathering
  if (feather > 0) {
    alpha = blurAlpha(alpha, width, height, feather);
  }

  // 5. Anti-halo color spill decontamination
  const refinedRgba = decontaminateEdgeColors(sourceRgba, alpha, width, height, decontaminate);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(new ImageData(refinedRgba, width, height), 0, 0);

  return canvas.toDataURL('image/png');
}

/**
 * Perceptual RGB distance (redmean approximation), normalized to ~0..255 scale.
 */
function perceptualColorDist(r1, g1, b1, r2, g2, b2) {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const weighted =
    (2 + rMean / 256) * dr * dr +
    4 * dg * dg +
    (2 + (255 - rMean) / 256) * db * db;
  // Max weighted value for (0,0,0) vs (255,255,255) is 9 * 255^2, so divide by 3 to normalize
  return Math.sqrt(weighted) / 3;
}

/**
 * Sample dominant background color robustly from perimeter points (median to ignore stray hair/shoulders).
 */
function detectBorderBackgroundColor(rgba, width, height) {
  const sampleCoords = [
    [4, 4],
    [width - 5, 4],
    [Math.floor(width * 0.2), 4],
    [Math.floor(width * 0.8), 4],
    [4, Math.floor(height * 0.25)],
    [width - 5, Math.floor(height * 0.25)],
    [4, Math.floor(height * 0.5)],
    [width - 5, Math.floor(height * 0.5)],
  ];

  const rs = [];
  const gs = [];
  const bs = [];

  for (const [sx, sy] of sampleCoords) {
    const x = Math.max(0, Math.min(width - 1, sx));
    const y = Math.max(0, Math.min(height - 1, sy));
    const p = (y * width + x) * 4;
    if (rgba[p + 3] > 200) {
      rs.push(rgba[p]);
      gs.push(rgba[p + 1]);
      bs.push(rgba[p + 2]);
    }
  }

  if (rs.length === 0) return { r: 250, g: 250, b: 250 };
  const median = (arr) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };

  return { r: median(rs), g: median(gs), b: median(bs) };
}

/**
 * Smart color background removal with true perimeter-seeded BFS flood-fill
 * (protects white shirts, eyes, and collars), perceptual distance, and anti-halo refinement.
 */
export async function removeColorBackground(
  imgSrc,
  mode = 'auto',
  tolerance = 40,
  options = {}
) {
  const {
    contiguous = true,
    refinement = {
      decontaminate: 75,
      edgeShift: 0,
      feather: 1,
      maskSharpness: 25,
      despeckle: true,
    },
  } = options;

  const { width, height, sourceRgba } = await loadNormalizedImage(imgSrc);
  const n = width * height;

  let target;
  if (mode && typeof mode === 'object' && 'r' in mode) {
    target = mode;
  } else if (mode === 'white') {
    target = { r: 248, g: 248, b: 248 };
  } else if (mode === 'blue') {
    target = { r: 30, g: 100, b: 205 };
  } else if (mode === 'red') {
    target = { r: 195, g: 38, b: 42 };
  } else if (mode === 'green') {
    target = { r: 45, g: 180, b: 75 };
  } else {
    target = detectBorderBackgroundColor(sourceRgba, width, height);
  }

  // Soft distance band: <= hardDist is fully background, hardDist..softDist transitions smoothly
  const hardDist = Math.max(8, tolerance * 0.9);
  const softDist = Math.max(hardDist + 14, tolerance * 1.45);
  const rawAlpha = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    rawAlpha[i] = sourceRgba[i * 4 + 3];
  }

  if (contiguous) {
    // True BFS flood-fill starting from all 4 image edges
    const visited = new Uint8Array(n);
    const queue = new Int32Array(n);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (idx) => {
      if (visited[idx]) return;
      const p = idx * 4;
      if (sourceRgba[p + 3] === 0) {
        visited[idx] = 1;
        queue[tail++] = idx;
        return;
      }
      const d = perceptualColorDist(
        sourceRgba[p],
        sourceRgba[p + 1],
        sourceRgba[p + 2],
        target.r,
        target.g,
        target.b
      );
      if (d <= softDist) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < width; x++) {
      tryEnqueue(x);
      tryEnqueue((height - 1) * width + x);
    }
    for (let y = 1; y < height - 1; y++) {
      tryEnqueue(y * width);
      tryEnqueue(y * width + (width - 1));
    }

    while (head < tail) {
      const idx = queue[head++];
      const p = idx * 4;
      const d = perceptualColorDist(
        sourceRgba[p],
        sourceRgba[p + 1],
        sourceRgba[p + 2],
        target.r,
        target.g,
        target.b
      );

      if (sourceRgba[p + 3] === 0 || d <= hardDist) {
        rawAlpha[idx] = 0;
      } else {
        const ratio = (d - hardDist) / (softDist - hardDist);
        rawAlpha[idx] = Math.min(rawAlpha[idx], Math.round(ratio * 255));
        // Don't expand deeply past semi-edge pixels to protect similar foreground tones
        continue;
      }

      const x = idx % width;
      const y = (idx - x) / width;
      if (x > 0) tryEnqueue(idx - 1);
      if (x + 1 < width) tryEnqueue(idx + 1);
      if (y > 0) tryEnqueue(idx - width);
      if (y + 1 < height) tryEnqueue(idx + width);
    }
  } else {
    // Global color match mode (optional)
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      if (sourceRgba[p + 3] === 0) continue;
      const d = perceptualColorDist(
        sourceRgba[p],
        sourceRgba[p + 1],
        sourceRgba[p + 2],
        target.r,
        target.g,
        target.b
      );
      if (d <= hardDist) {
        rawAlpha[i] = 0;
      } else if (d < softDist) {
        const ratio = (d - hardDist) / (softDist - hardDist);
        rawAlpha[i] = Math.min(rawAlpha[i], Math.round(ratio * 255));
      }
    }
  }

  const cutout = {
    width,
    height,
    sourceRgba,
    rawAlpha,
    deviceUsed: 'color',
    modelUsed: `color:${typeof mode === 'string' ? mode : 'custom'}`,
    qualityUsed: 'color',
  };

  const dataUrl = refinePortraitCutout(cutout, refinement);

  return {
    ...cutout,
    dataUrl,
  };
}

/**
 * Magic Eraser tool for manual canvas editing:
 * Performs perceptual flood-fill erase from a clicked point to remove enclosed background pockets
 * (e.g., gaps between arms, neck, or hair).
 */
export function magicEraseAtPoint(imageData, startX, startY, tolerance = 32) {
  const { width, height, data } = imageData;
  const sx = Math.max(0, Math.min(width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(startY)));
  const startIdx = sy * width + sx;
  const sp = startIdx * 4;

  // Nothing to erase if already transparent
  if (data[sp + 3] < 10) return false;

  const targetR = data[sp];
  const targetG = data[sp + 1];
  const targetB = data[sp + 2];

  const hardDist = Math.max(6, tolerance * 0.85);
  const softDist = Math.max(hardDist + 12, tolerance * 1.35);

  const n = width * height;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  visited[startIdx] = 1;
  queue[tail++] = startIdx;
  let erasedCount = 0;

  const tryVisit = (idx) => {
    if (visited[idx]) return;
    const p = idx * 4;
    if (data[p + 3] < 10) return;
    const d = perceptualColorDist(data[p], data[p + 1], data[p + 2], targetR, targetG, targetB);
    if (d <= softDist) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  while (head < tail) {
    const idx = queue[head++];
    const p = idx * 4;
    const d = perceptualColorDist(data[p], data[p + 1], data[p + 2], targetR, targetG, targetB);

    if (d <= hardDist) {
      data[p + 3] = 0;
      erasedCount++;
    } else {
      const ratio = (d - hardDist) / (softDist - hardDist);
      data[p + 3] = Math.min(data[p + 3], Math.round(ratio * 255));
      erasedCount++;
      continue;
    }

    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) tryVisit(idx - 1);
    if (x + 1 < width) tryVisit(idx + 1);
    if (y > 0) tryVisit(idx - width);
    if (y + 1 < height) tryVisit(idx + width);
  }

  return erasedCount > 0;
}
