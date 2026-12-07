import React, { useState, useRef, useCallback } from 'react';
import { useToast } from '@fujiui/react';
import Header from './components/Header';
import CardPreview from './components/CardPreview';
import FormControls from './components/FormControls';
import PhotoControls from './components/PhotoControls';
import BackgroundTools from './components/BackgroundTools';
import BatchPrintManager from './components/BatchPrintManager';
import EraserModal from './components/EraserModal';
import ExportBar from './components/ExportBar';
import './App.css';

const DEFAULT_CARD_DATA = {
  name: 'NAMA LENGKAP',
  department: 'DIVISI',
  nameFontSize: 22,
  deptFontSize: 14,
  nameColor: '#000000',
  deptColor: '#BE913B',
  textAlign: 'left',
};

const DEFAULT_PHOTO_PRESET = {
  zoom: 22,
  posX: 22,
  posY: 50,
  rotation: 0,
  flipH: false,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  sepia: 0,
  grayscale: 0,
  blur: 0,
};

const TEMPLATE_DEFAULTS = {
  gesit: { src: '/assets/model-woman.png', preset: { ...DEFAULT_PHOTO_PRESET, zoom: 42 } },
  gnr: { src: '/assets/model-man.png', preset: { ...DEFAULT_PHOTO_PRESET, zoom: 40 } },
};

const getTemplateState = (tpl) => TEMPLATE_DEFAULTS[tpl] || TEMPLATE_DEFAULTS.gesit;

export default function App() {
  const frontCardRef = useRef(null);
  const backCardRef = useRef(null);
  const toast = useToast();

  const [activeSide, setActiveSide] = useState('front'); // 'front' | 'back'
  const [isGridVisible, setIsGridVisible] = useState(true);
  const [companyTemplate, setCompanyTemplate] = useState('gesit'); // 'gesit' | 'gnr'

  // Card Identity Data
  const [cardData, setCardData] = useState({ ...DEFAULT_CARD_DATA });

  const initialTemplate = getTemplateState('gesit');

  const [photoConfig, setPhotoConfig] = useState(() => ({
    src: initialTemplate.src,
    ...initialTemplate.preset,
  }));

  const [originalPhotoSrc, setOriginalPhotoSrc] = useState(initialTemplate.src);
  const [customBgUrl, setCustomBgUrl] = useState(null);
  const [isEraserOpen, setIsEraserOpen] = useState(false);
  const [eraserInitialMode, setEraserInitialMode] = useState('erase');

  const openEditorWithMode = useCallback((mode) => {
    setEraserInitialMode(mode);
    setIsEraserOpen(true);
  }, []);

  const handleCloseEraser = useCallback(() => {
    setIsEraserOpen(false);
  }, []);

  // 10-Card A4 Sheet Queue & In-Place Edit Tracking
  const [batchList, setBatchList] = useState([]);
  const [editingCardId, setEditingCardId] = useState(null);

  const handlePhotoChange = useCallback((updates) => {
    setPhotoConfig((prev) => ({ ...prev, ...updates }));
  }, []);

  const handleNewPhotoUploaded = useCallback((newSrc) => {
    setOriginalPhotoSrc(newSrc);
    setPhotoConfig({ src: newSrc, ...DEFAULT_PHOTO_PRESET });
  }, []);

  const handlePhotoProcessed = useCallback((processedDataUrl) => {
    setPhotoConfig((prev) => ({ ...prev, src: processedDataUrl }));
  }, []);

  const handleResetPhoto = useCallback(() => {
    setPhotoConfig({ src: originalPhotoSrc, ...DEFAULT_PHOTO_PRESET });
  }, [originalPhotoSrc]);

  const handleResetForNextCard = useCallback(() => {
    setCardData({ ...DEFAULT_CARD_DATA });
    const t = getTemplateState(companyTemplate);
    setPhotoConfig({ src: t.src, ...t.preset });
    setOriginalPhotoSrc(t.src);
    setEditingCardId(null);
  }, [companyTemplate]);

  const handleCompanyTemplateChange = useCallback((next) => {
    const t = getTemplateState(next);
    setCompanyTemplate(next);
    setOriginalPhotoSrc(t.src);
    setPhotoConfig({ src: t.src, ...t.preset });
  }, []);

  const handleEditCard = useCallback(
    (card) => {
      if (!card?.cardData || !card?.photoConfig) {
        toast.add({
          title: 'Data edit tidak tersedia',
          description: 'Simpan ulang kartu ini dengan versi aplikasi terbaru.',
          data: { variant: 'warning' },
        });
        return;
      }
      if (card.companyTemplate) {
        setCompanyTemplate(card.companyTemplate);
      }
      setCardData({ ...DEFAULT_CARD_DATA, ...card.cardData });
      setPhotoConfig({ ...DEFAULT_PHOTO_PRESET, ...card.photoConfig });
      setOriginalPhotoSrc(card.originalPhotoSrc || card.photoConfig.src);
      setCustomBgUrl(card.customBgUrl || null);
      setEditingCardId(card.id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [toast]
  );

  const handleCancelEdit = useCallback(() => {
    handleResetForNextCard();
  }, [handleResetForNextCard]);

  return (
    <div className="min-h-screen fuji-glass-atmosphere">
      {/* Header */}
      <Header
        companyTemplate={companyTemplate}
        setCompanyTemplate={handleCompanyTemplateChange}
      />

      {/* Main Grid Layout */}
      <main className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-8 items-start">
        {/* Left Column: Form & Editing Controls */}
        <div className="flex flex-col gap-3 sm:gap-4 no-print">
          <FormControls
            cardData={cardData}
            onChange={setCardData}
            companyTemplate={companyTemplate}
            onCompanyTemplateChange={handleCompanyTemplateChange}
          />

          <PhotoControls
            photoConfig={photoConfig}
            onPhotoChange={handlePhotoChange}
            onNewPhotoUploaded={handleNewPhotoUploaded}
            onResetPhoto={handleResetPhoto}
            originalPhotoSrc={originalPhotoSrc}
            onOpenRetouch={() => openEditorWithMode('smooth')}
          />

          <BackgroundTools
            currentPhotoSrc={photoConfig.src}
            originalPhotoSrc={originalPhotoSrc}
            onPhotoProcessed={handlePhotoProcessed}
            onOpenEraser={() => openEditorWithMode('erase')}
            customBgUrl={customBgUrl}
            onCustomBgChange={setCustomBgUrl}
          />
        </div>

        {/* Right Column: CR80 Preview Canvas */}
        <div className="flex flex-col items-center lg:sticky lg:top-20 self-start print-only-card-container">
          <CardPreview
            cardRef={frontCardRef}
            backCardRef={backCardRef}
            activeSide={activeSide}
            setActiveSide={setActiveSide}
            cardData={cardData}
            photoConfig={photoConfig}
            onPhotoChange={handlePhotoChange}
            isGridVisible={isGridVisible}
            toggleGrid={() => setIsGridVisible((prev) => !prev)}
            customBgUrl={customBgUrl}
            companyTemplate={companyTemplate}
          />
        </div>
      </main>

      {/* Queue & A4 Sheet Printing */}
      <div className="max-w-7xl mx-auto px-3 sm:px-4 mt-4 sm:mt-6 no-print">
        <BatchPrintManager
          frontRef={frontCardRef}
          backRef={backCardRef}
          cardData={cardData}
          photoConfig={photoConfig}
          originalPhotoSrc={originalPhotoSrc}
          companyTemplate={companyTemplate}
          editingCardId={editingCardId}
          onCancelEdit={handleCancelEdit}
          onResetForNextCard={handleResetForNextCard}
          onEditCard={handleEditCard}
          customBgUrl={customBgUrl}
          batchList={batchList}
          setBatchList={setBatchList}
        />
      </div>

      {/* Single Export Bar */}
      <ExportBar
        frontRef={frontCardRef}
        backRef={backCardRef}
        activeSide={activeSide}
        personName={cardData.name}
        companyTemplate={companyTemplate}
      />

      {/* Footer */}
      <footer className="mt-8 sm:mt-12 py-4 sm:py-6 px-3 sm:px-4 border-t border-border bg-card text-center no-print">
        <div className="max-w-7xl mx-auto flex flex-col gap-1 items-center">
          <p className="text-xs sm:text-sm font-medium text-muted-foreground">
            Copyright © {new Date().getFullYear()} <strong className="text-foreground font-semibold">IT Gesit</strong> • Developed by <strong className="text-foreground font-semibold">Mr Siarudin</strong>
          </p>
          <p className="text-[10px] sm:text-xs text-muted-foreground/70">
            The Gesit Companies • ID Card Studio Pro
          </p>
        </div>
      </footer>

      <EraserModal
        isOpen={isEraserOpen}
        onClose={handleCloseEraser}
        currentPhotoSrc={photoConfig.src}
        originalPhotoSrc={originalPhotoSrc}
        initialMode={eraserInitialMode}
        onSave={handlePhotoProcessed}
      />
    </div>
  );
}
