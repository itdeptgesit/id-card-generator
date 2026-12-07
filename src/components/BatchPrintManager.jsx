import React, { useState } from 'react';
import {
  PlusCircle,
  Printer,
  Trash2,
  Copy,
  CheckCircle2,
  FileSpreadsheet,
  X,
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
  useToast,
} from '@fujiui/react';
import { cn } from '@/lib/utils';
import {
  captureElementToCanvas,
  rotateCanvas90Deg,
  exportA4BatchTenCardsPdf,
} from '../utils/exportPdf';

function createCardId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function BatchPrintManager({
  frontRef,
  backRef,
  cardData,
  photoConfig,
  originalPhotoSrc,
  companyTemplate = 'gesit',
  editingCardId = null,
  onCancelEdit,
  onResetForNextCard,
  onEditCard,
  customBgUrl,
  batchList,
  setBatchList,
}) {
  const [isCapturing, setIsCapturing] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const toast = useToast();

  const editingIndex = editingCardId
    ? batchList.findIndex((item) => item.id === editingCardId)
    : -1;
  const isEditingExisting = editingIndex !== -1;

  // 1. Save Current Card to Queue (or update in-place when editing) & Reset Form
  const handleSaveAndNext = async () => {
    if (!frontRef.current) return;
    if (!isEditingExisting && batchList.length >= 10) {
      toast.add({
        title: 'Antrean penuh (10/10)',
        description: 'Cetak lembar A4 atau hapus slot yang tidak diperlukan.',
        data: { variant: 'warning' },
      });
      return;
    }

    setIsCapturing(true);
    try {
      const fCanvas = await captureElementToCanvas(frontRef.current, 3.5);
      if (!fCanvas) throw new Error('Gagal merender kanvas tampak depan');
      const rFrontCanvas = rotateCanvas90Deg(fCanvas);
      const frontImgData = rFrontCanvas.toDataURL('image/png', 1.0);

      let backImgData = null;
      if (backRef.current) {
        try {
          const bCanvas = await captureElementToCanvas(backRef.current, 3.5);
          if (bCanvas) {
            const rBackCanvas = rotateCanvas90Deg(bCanvas);
            backImgData = rBackCanvas.toDataURL('image/png', 1.0);
          }
        } catch (backErr) {
          console.warn('Gagal merender tampak belakang, kartu tetap disimpan:', backErr);
        }
      }

      const cardSnapshot = {
        id: isEditingExisting ? editingCardId : createCardId(),
        name: cardData.name || 'NAMA LENGKAP',
        department: cardData.department || 'DIVISI',
        frontImage: frontImgData,
        backImage: backImgData,
        cardData: { ...cardData },
        photoConfig: { ...photoConfig },
        originalPhotoSrc: originalPhotoSrc || photoConfig.src,
        companyTemplate,
        customBgUrl: customBgUrl || null,
        createdAt: new Date().toLocaleTimeString('id-ID'),
      };

      if (isEditingExisting) {
        setBatchList((prev) =>
          prev.map((item) => (item.id === editingCardId ? cardSnapshot : item))
        );
        toast.add({
          title: `Slot #${editingIndex + 1} diperbarui`,
          description: `Kartu "${cardSnapshot.name}" berhasil diperbarui.`,
          data: { variant: 'success' },
        });
      } else {
        setBatchList((prev) => [...prev, cardSnapshot]);
        toast.add({
          title: `Tersimpan ke Slot #${batchList.length + 1}`,
          description: `Kartu "${cardSnapshot.name}" ditambahkan ke antrean cetak.`,
          data: { variant: 'success' },
        });
      }

      if (typeof onResetForNextCard === 'function') {
        onResetForNextCard();
      }
    } catch (err) {
      console.error('Gagal menyimpan kartu ke antrean:', err);
      toast.add({
        title: 'Gagal menyimpan kartu',
        description: err.message || 'Periksa foto atau koneksi kanvas.',
        data: { variant: 'danger' },
      });
    } finally {
      setIsCapturing(false);
    }
  };

  // 2. Duplicate Existing Cards to Fill Remaining 10 Slots
  const handleFillRemainingSlots = () => {
    if (batchList.length === 0) {
      toast.add({
        title: 'Antrean masih kosong',
        description: 'Simpan minimal 1 kartu terlebih dahulu.',
        data: { variant: 'warning' },
      });
      return;
    }
    const needed = 10 - batchList.length;
    if (needed <= 0) return;

    const fillItems = [];
    for (let i = 0; i < needed; i++) {
      const sourceItem = batchList[i % batchList.length];
      fillItems.push({
        ...sourceItem,
        id: createCardId(),
      });
    }

    setBatchList((prev) => [...prev, ...fillItems]);
    toast.add({
      title: '10 slot terisi penuh',
      description: 'Lembar cetak A4 siap diekspor ke PDF.',
      data: { variant: 'success' },
    });
  };

  // 3. Remove 1 Card from Slot
  const handleRemoveCard = (id) => {
    setBatchList((prev) => prev.filter((item) => item.id !== id));
    if (id === editingCardId) {
      onCancelEdit?.();
    }
  };

  // 4. Clear All Queue
  const handleClearAll = () => {
    if (window.confirm('Yakin ingin mengosongkan seluruh antrean cetak 10 kartu?')) {
      setBatchList([]);
      if (editingCardId) {
        onCancelEdit?.();
      }
    }
  };

  // 5. Export A4 Batch PDF (10 Cards per Sheet)
  const handleExportA4Batch = async () => {
    if (batchList.length === 0 && !frontRef.current) return;
    setIsExportingPdf(true);
    try {
      await exportA4BatchTenCardsPdf({
        cardList: batchList,
        defaultFrontElement: frontRef.current,
        defaultBackElement: backRef.current,
        includeBackPage: true,
        filename: `LEMBAR_CETAK_A4_10_ID_CARD_${Date.now()}.pdf`,
      });
      toast.add({
        title: 'PDF Lembar A4 siap',
        description: 'File PDF lembar cetak A4 (10 kartu) berhasil diunduh.',
        data: { variant: 'success' },
      });
    } catch (err) {
      console.error('Gagal export PDF A4 10 kartu:', err);
      toast.add({
        title: 'Gagal mengekspor PDF A4',
        description: 'Terjadi kesalahan saat merender lembar cetak.',
        data: { variant: 'danger' },
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <Card padding="md">
      <CardHeader className="mb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-sm uppercase tracking-wide flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-muted-foreground shrink-0" />
            <span>Antrean Cetak A4 (10 Kartu)</span>
          </CardTitle>

          <div className="flex items-center gap-2 shrink-0">
            <Badge
              tone={batchList.length === 10 ? 'forest' : 'default'}
              appearance="soft"
              className="font-mono text-xs"
            >
              {batchList.length}/10 Terisi
            </Badge>
            {batchList.length > 0 && (
              <Button
                size="sm"
                appearance="ghost"
                tone="fire"
                onClick={handleClearAll}
                title="Kosongkan Antrean"
                startIcon={<Trash2 className="w-3.5 h-3.5" />}
              >
                Reset
              </Button>
            )}
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1">
          Simpan beberapa kartu karyawan untuk dicetak sekaligus dalam 1 lembar A4.
        </p>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Visual Slot Grid (10 Slots) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {Array.from({ length: 10 }).map((_, idx) => {
            const card = batchList[idx];
            const isBeingEdited = Boolean(card && card.id === editingCardId);
            return (
              <div
                key={card ? card.id : `empty-${idx}`}
                className={cn(
                  'rounded-xl p-2 min-h-[72px] flex flex-col justify-center relative transition-all',
                  isBeingEdited
                    ? 'border-2 border-amber-500 bg-amber-500/10 shadow-sm'
                    : card
                    ? 'border border-border bg-secondary shadow-sm'
                    : 'border border-dashed border-border bg-secondary text-center'
                )}
              >
                {card ? (
                  <div className="flex items-center gap-1.5 relative">
                    <div className="absolute -top-1 -left-1 bg-primary text-primary-foreground text-[9px] font-bold px-1.5 py-0.5 rounded-md z-10 shadow-sm">
                      #{idx + 1}
                    </div>
                    <img
                      src={card.frontImage}
                      alt={card.name}
                      className="w-11 h-7 object-cover rounded border border-border bg-white flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-[11px] font-bold text-foreground truncate">{card.name}</div>
                      <div className="text-[10px] text-muted-foreground font-medium truncate">{card.department}</div>
                    </div>
                    <IconButton
                      size="sm"
                      appearance="ghost"
                      tone="fire"
                      aria-label={`Hapus kartu ${card.name}`}
                      onClick={() => handleRemoveCard(card.id)}
                      title="Hapus kartu ini dari slot"
                      className="shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </IconButton>
                    <Button
                      size="sm"
                      appearance="bordered"
                      onClick={() => onEditCard?.(card)}
                      title="Edit kartu ini"
                      className="px-2 h-7 text-[10px] shrink-0"
                    >
                      Edit
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[11px] font-bold text-muted-foreground font-mono">#{idx + 1}</span>
                    <span className="text-[10px] text-muted-foreground/60">Kosong</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <Divider />

        {/* Action Buttons Toolbar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5">
          <Button
            size="md"
            appearance="contained"
            tone={isEditingExisting ? 'sun' : 'default'}
            loading={isCapturing}
            disabled={!isEditingExisting && batchList.length >= 10}
            onClick={handleSaveAndNext}
            className="flex-1 min-w-0 sm:min-w-[200px]"
            startIcon={
              isEditingExisting ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <PlusCircle className="w-4 h-4 shrink-0" />
              )
            }
            title={
              isEditingExisting
                ? `Simpan perubahan ke Slot #${editingIndex + 1}`
                : 'Simpan kartu saat ini ke antrean dan kosongkan form untuk membuat ID card berikutnya'
            }
          >
            {isCapturing
              ? 'Menyimpan...'
              : isEditingExisting
              ? `Simpan Perubahan Slot #${editingIndex + 1}`
              : 'Simpan & Buat ID Lain'}
          </Button>

          {isEditingExisting && onCancelEdit && (
            <Button
              size="md"
              appearance="bordered"
              onClick={onCancelEdit}
              disabled={isCapturing}
              startIcon={<X className="w-4 h-4 shrink-0" />}
            >
              Batal Edit
            </Button>
          )}

          {batchList.length > 0 && batchList.length < 10 && (
            <Button
              size="md"
              appearance="bordered"
              onClick={handleFillRemainingSlots}
              startIcon={<Copy className="w-4 h-4 shrink-0" />}
              title="Otomatis gandakan kartu yang ada untuk memenuhi seluruh 10 slot lembar A4"
            >
              Penuhi 10 Slot ({10 - batchList.length} lagi)
            </Button>
          )}

          <Button
            size="md"
            appearance="bordered"
            tone="forest"
            loading={isExportingPdf}
            onClick={handleExportA4Batch}
            startIcon={<Printer className="w-4 h-4 shrink-0" />}
            title="Cetak/Export PDF Lembar A4 berisi hingga 10 ID card lengkap dengan garis potong (Crop Marks)"
          >
            {isExportingPdf ? 'Menyiapkan A4...' : 'Cetak Lembar A4 (10 Kartu)'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
