import React, { useState } from 'react';
import { Download, FileText, Printer, FileSpreadsheet } from 'lucide-react';
import { Button, Alert, useToast } from '@fujiui/react';
import { exportCardPng, exportSingleCardPdf, exportA4SheetPdf } from '../utils/exportPdf';

function sanitizeFilename(name) {
  const sanitized = (name || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .trim()
    .replace(/\s+/g, '_');
  return sanitized || 'ID_Card';
}

export default function ExportBar({
  frontRef,
  backRef,
  activeSide,
  personName,
  companyTemplate = 'gesit',
}) {
  const [exportingType, setExportingType] = useState(null);
  const [exportLabel, setExportLabel] = useState('');
  const toast = useToast();

  const cleanName = sanitizeFilename(personName);
  const isExporting = Boolean(exportingType);

  const handleExportPng = async () => {
    const targetElement = activeSide === 'front' ? frontRef.current : backRef.current;
    if (!targetElement) return;

    setExportingType('png');
    setExportLabel('Merender PNG 300 DPI...');
    try {
      const suffix = activeSide === 'front' ? 'DEPAN' : 'BELAKANG';
      await exportCardPng(targetElement, `ID_CARD_${cleanName}_${suffix}.png`);
      toast.add({
        title: 'PNG HD berhasil diunduh',
        description: `ID_CARD_${cleanName}_${suffix}.png`,
        data: { variant: 'success' },
      });
    } catch (err) {
      console.error('Export PNG failed:', err);
      toast.add({
        title: 'Gagal mengunduh gambar PNG',
        data: { variant: 'danger' },
      });
    } finally {
      setExportingType(null);
    }
  };

  const handleExportSinglePdf = async () => {
    const targetElement = activeSide === 'front' ? frontRef.current : backRef.current;
    if (!targetElement) return;

    setExportingType('pdf');
    setExportLabel('Merender PDF CR80...');
    try {
      const suffix = activeSide === 'front' ? 'DEPAN' : 'BELAKANG';
      await exportSingleCardPdf(targetElement, `ID_CARD_${cleanName}_${suffix}.pdf`);
      toast.add({
        title: 'PDF CR80 berhasil diunduh',
        description: `ID_CARD_${cleanName}_${suffix}.pdf`,
        data: { variant: 'success' },
      });
    } catch (err) {
      console.error('Export PDF failed:', err);
      toast.add({
        title: 'Gagal mengunduh PDF CR80',
        data: { variant: 'danger' },
      });
    } finally {
      setExportingType(null);
    }
  };

  const handleExportA4Sheet = async () => {
    if (!frontRef.current || !backRef.current) return;

    setExportingType('a4');
    setExportLabel('Menyiapkan Lembar A4 & Garis Potong...');
    try {
      await exportA4SheetPdf({
        frontElement: frontRef.current,
        backElement: backRef.current,
        personName,
        companyTemplate,
        filename: `LEMBAR_CETAK_A4_${cleanName}.pdf`,
      });
      toast.add({
        title: 'PDF Lembar A4 berhasil dibuat',
        description: `LEMBAR_CETAK_A4_${cleanName}.pdf`,
        data: { variant: 'success' },
      });
    } catch (err) {
      console.error('Export A4 failed:', err);
      toast.add({
        title: 'Gagal membuat lembar cetak A4',
        data: { variant: 'danger' },
      });
    } finally {
      setExportingType(null);
    }
  };

  const handleBrowserPrint = () => {
    window.print();
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 mt-4 sm:mt-6 no-print">
      {isExporting && (
        <div className="mb-3">
          <Alert variant="info" title={exportLabel}>
            Sedang memproses dokumen resolusi tinggi, mohon tunggu sebentar.
          </Alert>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
        <Button
          size="md"
          appearance="contained"
          fullWidth
          loading={exportingType === 'png'}
          disabled={isExporting}
          onClick={handleExportPng}
          startIcon={<Download className="w-4 h-4 shrink-0" />}
          title="Unduh gambar PNG resolusi tinggi (300 DPI)"
        >
          PNG HD
        </Button>

        <Button
          size="md"
          appearance="bordered"
          fullWidth
          loading={exportingType === 'pdf'}
          disabled={isExporting}
          onClick={handleExportSinglePdf}
          startIcon={<FileText className="w-4 h-4 shrink-0" />}
          title="Export format PDF ukuran kartu CR80 (54 x 85.6 mm)"
        >
          PDF CR80
        </Button>

        <Button
          size="md"
          appearance="bordered"
          fullWidth
          loading={exportingType === 'a4'}
          disabled={isExporting}
          onClick={handleExportA4Sheet}
          startIcon={<FileSpreadsheet className="w-4 h-4 shrink-0" />}
          title="Export lembar cetak A4 berisi kartu Depan & Belakang dengan garis potong"
        >
          PDF Lembar A4
        </Button>

        <Button
          size="md"
          appearance="bordered"
          fullWidth
          disabled={isExporting}
          onClick={handleBrowserPrint}
          startIcon={<Printer className="w-4 h-4 shrink-0" />}
          title="Cetak langsung menggunakan dialog printer peramban"
        >
          Cetak
        </Button>
      </div>
    </div>
  );
}
