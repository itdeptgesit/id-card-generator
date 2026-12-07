import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

// Serialize DOM captures so concurrent exports never interfere with each other
let captureQueue = Promise.resolve();

const NEUTRAL_FILTER_PATTERN =
  /^brightness\(100%\)\s+contrast\(100%\)\s+saturate\(100%\)\s+hue-rotate\(0deg\)\s+sepia\(0%\)\s+grayscale\(0%\)\s+blur\(0px\)$/;

function hasActiveCssFilter(filterStr) {
  if (!filterStr) return false;
  const trimmed = filterStr.trim();
  if (!trimmed || trimmed === 'none') return false;
  return !NEUTRAL_FILTER_PATTERN.test(trimmed);
}

/**
 * Bake CSS filter of an already-loaded <img> into a PNG data URL
 * because html2canvas v1.4.1 ignores CSS `filter` properties.
 */
function bakeFilteredImageToDataUrl(img, filterStr) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;

  const offscreen = document.createElement('canvas');
  offscreen.width = w;
  offscreen.height = h;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  try {
    ctx.filter = filterStr;
    ctx.drawImage(img, 0, 0, w, h);
    return offscreen.toDataURL('image/png');
  } catch (err) {
    console.warn('Could not bake CSS filter onto canvas:', err);
    return null;
  }
}

// Capture HTML element to sharp Canvas without mutating live DOM styles
export function captureElementToCanvas(element, scale = 3.5) {
  const run = async () => {
    if (!element) return null;

    // Pre-bake any CSS-filtered images (e.g. photo color presets & sliders)
    const sourceImgs = Array.from(element.querySelectorAll('img'));
    const bakedImages = new Map();

    sourceImgs.forEach((img, index) => {
      const filterStr = img.style.filter || window.getComputedStyle(img).filter;
      if (hasActiveCssFilter(filterStr) && img.complete && img.naturalWidth > 0) {
        const baked = bakeFilteredImageToDataUrl(img, filterStr);
        if (baked) {
          bakedImages.set(index, baked);
        }
      }
    });

    try {
      const canvas = await html2canvas(element, {
        scale,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        width: 340,
        height: 538.5,
        onclone: async (_clonedDoc, clonedEl) => {
          // Ensure wrapper transform on mobile does not shrink the captured card
          const stageWrapper = clonedEl.closest('.card-stage-wrapper');
          if (stageWrapper) {
            stageWrapper.style.transform = 'none';
          }

          // Force target card visible in the clone (even when capturing the inactive side)
          clonedEl.style.transition = 'none';
          clonedEl.style.visibility = 'visible';
          clonedEl.style.opacity = '1';
          clonedEl.style.borderRadius = '0px';

          // Hide guide grid in the clone
          const clonedGrid = clonedEl.querySelector('.layer-grid');
          if (clonedGrid) {
            clonedGrid.style.display = 'none';
          }

          // Swap baked filtered images into the cloned DOM and wait for decode
          if (bakedImages.size > 0) {
            const clonedImgs = Array.from(clonedEl.querySelectorAll('img'));
            const decodePromises = [];

            bakedImages.forEach((dataUrl, index) => {
              const clonedImg = clonedImgs[index];
              if (!clonedImg) return;
              clonedImg.style.filter = 'none';
              decodePromises.push(
                new Promise((resolve) => {
                  clonedImg.onload = () => resolve();
                  clonedImg.onerror = () => resolve();
                  clonedImg.src = dataUrl;
                  if (clonedImg.complete && clonedImg.naturalWidth > 0) {
                    resolve();
                  }
                })
              );
            });

            await Promise.all(decodePromises);
          }
        },
      });
      return canvas;
    } catch (err) {
      console.error('Gagal saat capture element to canvas:', err);
      throw err;
    }
  };

  const next = captureQueue.then(run, run);
  captureQueue = next.catch(() => {});
  return next;
}

// Rotate canvas 90 degrees clockwise for landscape A4 print slots
export function rotateCanvas90Deg(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return canvas;
  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = canvas.height;
  rotCanvas.height = canvas.width;
  const ctx = rotCanvas.getContext('2d');
  ctx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
  ctx.rotate((90 * Math.PI) / 180);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return rotCanvas;
}

// 1. Export Ultra-HD PNG (300+ DPI)
export async function exportCardPng(element, filename = 'ID_Card.png') {
  const canvas = await captureElementToCanvas(element, 4);
  if (!canvas) throw new Error('Elemen kartu tidak ditemukan untuk ekspor PNG.');
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png', 1.0);
  link.click();
}

// 2. Export Single CR80 Card PDF (54 x 85.6 mm)
export async function exportSingleCardPdf(element, filename = 'ID_Card.pdf') {
  const canvas = await captureElementToCanvas(element, 3.5);
  if (!canvas) throw new Error('Elemen kartu tidak ditemukan untuk ekspor PDF.');
  const imgData = canvas.toDataURL('image/png', 1.0);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [54, 85.6],
  });

  pdf.addImage(imgData, 'PNG', 0, 0, 54, 85.6, undefined, 'FAST');
  pdf.save(filename);
}

// 3. Export A4 Sheet of up to 10 ID Cards (2 Columns x 5 Rows = 10 Cards per Sheet)
export async function exportA4BatchTenCardsPdf({
  cardList = [],
  defaultFrontElement = null,
  defaultBackElement = null,
  includeBackPage = true,
  filename = 'LEMBAR_CETAK_A4_10_KARTU.pdf',
}) {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4', // 210 x 297 mm
  });

  const hasQueuedCards = cardList.length > 0;

  // Capture current preview front only when queue is empty (direct print of 10 copies)
  let defaultFrontImg = null;
  if (!hasQueuedCards && defaultFrontElement) {
    const fCanvas = await captureElementToCanvas(defaultFrontElement, 3.5);
    if (!fCanvas) throw new Error('Gagal merender kanvas tampak depan.');
    const rCanvas = rotateCanvas90Deg(fCanvas);
    defaultFrontImg = rCanvas.toDataURL('image/png', 1.0);
  }

  // Capture default back card if needed as fallback
  let defaultBackImg = null;
  const needsDefaultBack =
    includeBackPage &&
    defaultBackElement &&
    (!hasQueuedCards || cardList.some((item) => !item?.backImage));

  if (needsDefaultBack) {
    const bCanvas = await captureElementToCanvas(defaultBackElement, 3.5);
    if (bCanvas) {
      const rCanvas = rotateCanvas90Deg(bCanvas);
      defaultBackImg = rCanvas.toDataURL('image/png', 1.0);
    }
  }

  // Grid dimensions for 10 landscape cards on A4 (2 columns x 5 rows)
  // Landscape card slot: 85.6 mm (width) x 54 mm (height)
  const cardW = 85.6;
  const cardH = 54;
  const colGap = 8;
  const rowGap = 4;

  const totalGridW = 2 * cardW + colGap; // 179.2 mm
  const startX = (210 - totalGridW) / 2; // 15.4 mm

  const totalGridH = 5 * cardH + 4 * rowGap; // 286 mm
  const startY = (297 - totalGridH) / 2; // 5.5 mm

  // ================= PAGE 1: FRONT CARDS =================
  for (let slot = 0; slot < 10; slot++) {
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const x = startX + col * (cardW + colGap);
    const y = startY + row * (cardH + rowGap);

    const cardItem = hasQueuedCards ? cardList[slot] : null;
    const imgToDraw = hasQueuedCards ? cardItem?.frontImage : defaultFrontImg;

    if (imgToDraw) {
      pdf.addImage(imgToDraw, 'PNG', x, y, cardW, cardH, undefined, 'FAST');
      drawCropMarks(pdf, x, y, cardW, cardH);
    } else {
      // Empty dashed placeholder slot
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineDashPattern([2, 2], 0);
      pdf.rect(x, y, cardW, cardH);
      pdf.setLineDashPattern([], 0);
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(8);
      pdf.setTextColor(148, 163, 184);
      pdf.text(`Slot #${slot + 1} (Kosong)`, x + cardW / 2, y + cardH / 2, { align: 'center' });
    }
  }

  // ================= PAGE 2: BACK CARDS (DUPLEX-ALIGNED) =================
  const hasAnyBackToDraw =
    includeBackPage &&
    (Boolean(defaultBackImg) || cardList.some((item) => Boolean(item?.backImage)));

  if (hasAnyBackToDraw) {
    pdf.addPage('a4', 'portrait');

    for (let slot = 0; slot < 10; slot++) {
      // Skip empty slots when printing a partial queue so ink is not wasted
      if (hasQueuedCards && !cardList[slot]) continue;

      const originalCol = slot % 2;
      // Flip column (0 -> 1, 1 -> 0) for accurate duplex (double-sided) alignment
      const flippedCol = 1 - originalCol;
      const row = Math.floor(slot / 2);
      const x = startX + flippedCol * (cardW + colGap);
      const y = startY + row * (cardH + rowGap);

      const cardItem = hasQueuedCards ? cardList[slot] : null;
      const imgToDraw = cardItem?.backImage || defaultBackImg;

      if (imgToDraw) {
        pdf.addImage(imgToDraw, 'PNG', x, y, cardW, cardH, undefined, 'FAST');
        drawCropMarks(pdf, x, y, cardW, cardH);
      }
    }
  }

  pdf.save(filename);
}

// 4. Export A4 Sheet PDF (Single Front & Back with Cutting Guides)
export async function exportA4SheetPdf({
  frontElement,
  backElement,
  personName = 'Karyawan',
  companyTemplate = 'gesit',
  filename = 'ID_Card_Print_Sheet_A4.pdf',
}) {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4', // 210 x 297 mm
  });

  const companyHeader =
    companyTemplate === 'gnr' ? 'GESIT NATURAL RESOURCES' : 'THE GESIT COMPANIES';

  // Document Header
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`LEMBAR CETAK ID CARD RESMI - ${companyHeader}`, 15, 18);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139);
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  pdf.text(`Nama: ${(personName || 'Karyawan').toUpperCase()}  |  Dicetak: ${printDate}`, 15, 25);
  pdf.text('Standar Kartu: CR80 (54 x 85.6 mm). Cetak pada skala 100% (Actual Size).', 15, 30);

  // Header Divider
  pdf.setDrawColor(226, 232, 240);
  pdf.setLineWidth(0.5);
  pdf.line(15, 34, 195, 34);

  const cardW = 54;
  const cardH = 85.6;
  const startY = 46;

  // Render Front Card
  if (frontElement) {
    const frontCanvas = await captureElementToCanvas(frontElement, 3.5);
    if (!frontCanvas) throw new Error('Gagal merender kanvas tampak depan.');
    const frontImg = frontCanvas.toDataURL('image/png', 1.0);
    const posX = 38;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(30, 41, 59);
    pdf.text('TAMPAK DEPAN (FRONT)', posX, startY - 4);

    pdf.addImage(frontImg, 'PNG', posX, startY, cardW, cardH, undefined, 'FAST');
    drawCropMarks(pdf, posX, startY, cardW, cardH);
  }

  // Render Back Card
  if (backElement) {
    const backCanvas = await captureElementToCanvas(backElement, 3.5);
    if (!backCanvas) throw new Error('Gagal merender kanvas tampak belakang.');
    const backImg = backCanvas.toDataURL('image/png', 1.0);
    const posX = 118;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(30, 41, 59);
    pdf.text('TAMPAK BELAKANG (BACK)', posX, startY - 4);

    pdf.addImage(backImg, 'PNG', posX, startY, cardW, cardH, undefined, 'FAST');
    drawCropMarks(pdf, posX, startY, cardW, cardH);
  }

  // Cutting Instructions
  const guideY = startY + cardH + 18;
  pdf.setDrawColor(241, 245, 249);
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(15, guideY, 180, 28, 3, 3, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(30, 41, 59);
  pdf.text('PETUNJUK CETAK & PEMOTONGAN:', 20, guideY + 8);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text('1. Pastikan pengaturan printer disetel ke "Actual Size" atau "Skala 100%" (bukan Fit to Page).', 20, guideY + 14);
  pdf.text('2. Gunakan kertas PVC Card Printable atau kertas Art Paper / Glossy Photo Paper 260-310 gsm.', 20, guideY + 19);
  pdf.text('3. Potong kartu mengikuti tanda garis potong (Crop Marks) sudut di sekeliling kartu.', 20, guideY + 24);

  pdf.save(filename);
}

// Draw corner crop marks for print cutting
function drawCropMarks(pdf, x, y, w, h) {
  const markLen = 3.5;
  const offset = 1.5;

  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.2);

  // Top-Left
  pdf.line(x - offset - markLen, y, x - offset, y);
  pdf.line(x, y - offset - markLen, x, y - offset);

  // Top-Right
  pdf.line(x + w + offset, y, x + w + offset + markLen, y);
  pdf.line(x + w, y - offset - markLen, x + w, y - offset);

  // Bottom-Left
  pdf.line(x - offset - markLen, y + h, x - offset, y + h);
  pdf.line(x, y + h + offset, x, y + h + offset + markLen);

  // Bottom-Right
  pdf.line(x + w + offset, y + h, x + w + offset + markLen, y + h);
  pdf.line(x + w, y + h + offset, x + w, y + h + offset + markLen);
}
