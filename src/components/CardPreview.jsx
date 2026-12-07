import React, { useRef, useState, useCallback, useEffect } from 'react';
import { Eye, Move, FlipHorizontal, Grid3X3 } from 'lucide-react';
import { Card, Badge, SegmentedControl, IconButton } from '@fujiui/react';
import { cn } from '@/lib/utils';

export default function CardPreview({
  cardRef,
  backCardRef,
  activeSide,
  setActiveSide,
  cardData,
  photoConfig,
  onPhotoChange,
  isGridVisible,
  toggleGrid,
  customBgUrl,
  companyTemplate = 'gesit',
}) {
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, initPosX: 0, initPosY: 0 });
  const stageOuterRef = useRef(null);
  const stageScaleRef = useRef(1);
  const [stageScale, setStageScale] = useState(1);
  const [isPointerDown, setIsPointerDown] = useState(false);

  // Measure available preview width (and viewport height on desktop sticky) so the card never clips
  useEffect(() => {
    const outer = stageOuterRef.current;
    if (!outer) return;

    const updateScale = () => {
      const availWidth = outer.clientWidth;
      if (!availWidth) return;
      const widthScale = availWidth < 340 ? availWidth / 340 : 1;
      const isDesktopSticky = window.innerWidth >= 1024;
      const availHeight = isDesktopSticky ? Math.max(320, window.innerHeight - 230) : Infinity;
      const heightScale = availHeight < 538.5 ? availHeight / 538.5 : 1;
      const nextScale = Math.max(0.5, Math.min(1, widthScale, heightScale));
      stageScaleRef.current = nextScale;
      setStageScale(nextScale);
    };

    updateScale();
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScale);
      observer.observe(outer);
    }
    window.addEventListener('resize', updateScale);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, []);

  // Pointer drag handler (works on mouse & touch)
  const handlePointerDown = useCallback((e) => {
    if (activeSide !== 'front' || !photoConfig.src) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignored
    }

    isDraggingRef.current = true;
    setIsPointerDown(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      initPosX: photoConfig.posX,
      initPosY: photoConfig.posY,
    };
  }, [activeSide, photoConfig.src, photoConfig.posX, photoConfig.posY]);

  const handlePointerMove = useCallback((e) => {
    if (!isDraggingRef.current) return;
    e.preventDefault();

    const scale = stageScaleRef.current || 1;
    const dx = (e.clientX - dragStartRef.current.x) / scale;
    const dy = (e.clientY - dragStartRef.current.y) / scale;

    onPhotoChange({
      posX: Math.round(dragStartRef.current.initPosX + dx),
      posY: Math.round(dragStartRef.current.initPosY + dy),
    });
  }, [onPhotoChange]);

  const handlePointerUp = useCallback((e) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      setIsPointerDown(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignored
      }
    }
  }, []);

  const photoConfigRef = useRef(photoConfig);
  useEffect(() => {
    photoConfigRef.current = photoConfig;
  }, [photoConfig]);

  // Non-passive wheel listener to strictly prevent browser page scroll while zooming
  useEffect(() => {
    const cardEl = cardRef.current;
    if (!cardEl) return;

    const handleWheelNonPassive = (e) => {
      if (activeSide !== 'front' || !photoConfigRef.current.src) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY > 0 ? -5 : 5;
      const currentZoom = photoConfigRef.current.zoom;
      const newZoom = Math.min(300, Math.max(10, currentZoom + delta));
      onPhotoChange({ zoom: newZoom });
    };

    cardEl.addEventListener('wheel', handleWheelNonPassive, { passive: false });
    return () => {
      cardEl.removeEventListener('wheel', handleWheelNonPassive);
    };
  }, [cardRef, activeSide, onPhotoChange]);

  const brightness = photoConfig.brightness ?? 100;
  const contrast = photoConfig.contrast ?? 100;
  const saturation = photoConfig.saturation ?? 100;
  const hue = photoConfig.hue ?? 0;
  const sepia = photoConfig.sepia ?? 0;
  const grayscale = photoConfig.grayscale ?? 0;
  const blur = photoConfig.blur ?? 0;

  const transformStyle = {
    transform: `translate(${photoConfig.posX}px, ${photoConfig.posY}px) scale(${photoConfig.zoom / 100}) rotate(${photoConfig.rotation}deg) scaleX(${photoConfig.flipH ? -1 : 1})`,
    filter: `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%) hue-rotate(${hue}deg) sepia(${sepia}%) grayscale(${grayscale}%) blur(${blur}px)`,
    cursor: isPointerDown ? 'grabbing' : 'grab',
  };

  return (
    <Card padding="sm" className="p-3 sm:p-3.5 flex flex-col items-center w-full max-w-[420px] print-only-card-container">
      {/* Header Info */}
      <div className="w-full flex items-center justify-between pb-2.5 border-b border-border mb-2.5 no-print">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-muted-foreground shrink-0" />
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Preview ({activeSide === 'front' ? 'Depan' : 'Belakang'})
          </span>
        </div>
        <Badge appearance="bordered" shape="square" className="font-mono text-[10px]">
          CR80 (54 x 85.6 mm)
        </Badge>
      </div>

      {/* Card Frame (CR80 Aspect Ratio: 340px x 538.5px) */}
      <div
        ref={stageOuterRef}
        className="card-stage-outer w-full flex justify-center"
        style={{ height: `${Math.round(538.5 * stageScale)}px` }}
      >
        <div
          className="card-stage-wrapper relative w-[340px] h-[538.5px] mx-auto overflow-hidden"
          style={stageScale < 1 ? { transform: `scale(${stageScale})` } : undefined}
        >
          {/* ================= FRONT SIDE ================= */}
          <div
            ref={cardRef}
            id="idCardCanvasFront"
            className={cn(
              'id-card-frame absolute inset-0 transition-opacity duration-200',
              activeSide === 'front'
                ? 'opacity-100 z-10 pointer-events-auto'
                : 'opacity-0 z-0 pointer-events-none print-inactive-side'
            )}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ touchAction: 'none' }}
          >
            <img
              src={customBgUrl || '/assets/bg_id.png'}
              crossOrigin="anonymous"
              className="layer-bg"
              alt="Background Kartu"
            />

            <div className="layer-photo-container">
              {photoConfig.src && (
                <img
                  src={photoConfig.src}
                  crossOrigin="anonymous"
                  className="layer-photo"
                  alt="Foto Karyawan"
                  style={transformStyle}
                  draggable={false}
                />
              )}
            </div>

            <img
              src={companyTemplate === 'gesit' ? '/assets/shape_3.png' : '/assets/shape_1.png'}
              crossOrigin="anonymous"
              className="layer-shape"
              alt="Shape Overlay"
            />

            <div className="layer-text" style={{ textAlign: cardData.textAlign || 'left' }}>
              <div
                className="card-name-text"
                style={{
                  fontSize: `${cardData.nameFontSize}px`,
                  color: cardData.nameColor || '#000000',
                }}
              >
                {cardData.name || 'NAMA LENGKAP'}
              </div>

              <div
                className="card-dept-text"
                style={{
                  fontSize: `${cardData.deptFontSize}px`,
                  color: cardData.deptColor || '#BE913B',
                }}
              >
                {cardData.department || 'DIVISI'}
              </div>
            </div>

            {isGridVisible && (
              <div className="layer-grid">
                <div className="grid-v" title="Sumbu Tengah Simetri" />
                <div className="grid-v-left" title="Batas Margin Kiri" />
                <div className="grid-v-right" title="Batas Margin Kanan" />
                <div className="grid-h-1" title="Level Mata (Eye Level)" />
                <div className="grid-h-2" title="Garis Sumbu Tengah" />
                <div className="grid-h-3" title="Batas Lengkungan Shape Emas" />
              </div>
            )}
          </div>

          {/* ================= BACK SIDE (EXACT OFFICIAL DESIGN) ================= */}
          <div
            ref={backCardRef}
            id="idCardCanvasBack"
            className={cn(
              'id-card-frame card-back-white absolute inset-0 transition-opacity duration-200',
              activeSide === 'back'
                ? 'opacity-100 z-10 pointer-events-auto'
                : 'opacity-0 z-0 pointer-events-none print-inactive-side'
            )}
          >
            <div className="gnr-top-half">
              <div className="gnr-header-title">
                {companyTemplate === 'gesit' ? 'THE GESIT COMPANIES' : 'GESIT NATURAL RESOURCES'}
              </div>

              <div className="gnr-statements-container">
                <div className="gnr-statement-group">
                  <div className="gnr-stmt-heading">Vision Statement</div>
                  <p className="gnr-stmt-body">
                    To be a Group of Companies Recognised by<br />
                    Stakeholders as Strategic Partner of First Choice
                  </p>
                </div>

                <div className="gnr-statement-group">
                  <div className="gnr-stmt-heading">Mission Statement</div>
                  <p className="gnr-stmt-body">
                    Establish Resourceful Business Entities that Deliver<br />
                    Sustainable Value to Stakeholders
                  </p>
                </div>

                <div className="gnr-statement-group">
                  <div className="gnr-stmt-heading">Values</div>
                  <p className="gnr-stmt-body">
                    We want to be highly regarded by stakeholders by demonstrating:
                  </p>
                  <div className="gnr-stmt-highlight">
                    INTEGRITY, RESPECT, COMPETENCY, PASSION
                  </div>
                </div>
              </div>
            </div>

            <div className="gnr-divider-line" />

            <div className="gnr-bottom-half">
              <div className="gnr-perhatian-heading">PERHATIAN</div>

              <div className="gnr-rules-list">
                <div className="gnr-rule-item">
                  <span className="gnr-num">1.</span>
                  <span>Kartu ini berfungsi sebagai identitas diri &amp; wajib digunakan di area kerja.</span>
                </div>
                <div className="gnr-rule-item">
                  <span className="gnr-num">2.</span>
                  <span>Kartu harus digunakan &amp; dijaga dengan baik agar tetap berfungsi dengan baik.</span>
                </div>
                <div className="gnr-rule-item">
                  <span className="gnr-num">3.</span>
                  <span>Dilarang menitipkan kartu ini kepada karyawan lain.</span>
                </div>
                <div className="gnr-rule-item">
                  <span className="gnr-num">4.</span>
                  <span>Jika berhenti/pindah, kartu ini harus dikembalikan ke HR &amp; Admin Department.</span>
                </div>
                <div className="gnr-rule-item">
                  <span className="gnr-num">5.</span>
                  <span>
                    Kartu ini adalah milik {companyTemplate === 'gesit' ? 'The Gesit Companies' : 'Gesit Natural Resources'}, jika menemukan kartu ini harap dikembalikan ke :
                  </span>
                </div>
              </div>

              <div className="gnr-address-block">
                <div className="gnr-company-name">
                  {companyTemplate === 'gesit' ? 'The Gesit Companies' : 'Gesit Natural Resources'}
                </div>
                <div className="gnr-address-line">
                  {companyTemplate === 'gesit'
                    ? 'The City Tower (TCT) Lt. 27, Jl. M.H. Thamrin No. 81, Jakarta 10310'
                    : 'The City Tower (TCT) Lt. 26, Jl. M.H. Thamrin No. 81, Jakarta 10310'}
                </div>
                <div className="gnr-phone-line">
                  {companyTemplate === 'gesit' ? '021 - 3101601' : '021 - 23599441'}
                </div>
              </div>
            </div>

            {isGridVisible && (
              <div className="layer-grid">
                <div className="grid-v" title="Sumbu Tengah Vertikal" />
                <div className="grid-v-left" title="Batas Margin Kiri Area Teks" />
                <div className="grid-v-right" title="Batas Margin Kanan Area Teks" />
                <div className="grid-h-top" title="Batas Atas Header" />
                <div className="grid-h-header-bottom" title="Batas Bawah Header" />
                <div className="grid-h-mid" title="Garis Sumbu Pemisah Tengah" />
                <div className="grid-h-bottom" title="Batas Bawah Alamat" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Drag & Gesture Hint */}
      <div className="flex items-center justify-center gap-2 mt-2.5 px-3 py-1.5 rounded-xl bg-secondary border border-border text-[11px] text-muted-foreground text-center w-full max-w-[340px] no-print">
        <Move className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <span>
          {activeSide === 'front'
            ? 'Seret foto langsung dengan mouse / layar sentuh. Scroll roda mouse untuk zoom.'
            : 'Tampak belakang resmi: Vision, Mission, Values, & Perhatian.'}
        </span>
      </div>

      {/* Front / Back Switcher + Grid Toggle (Fuji SegmentedControl & IconButton) */}
      <div className="mt-2.5 w-full max-w-[340px] flex items-center gap-2 no-print">
        <SegmentedControl
          value={activeSide}
          onValueChange={(val) => setActiveSide(val)}
          className="flex-1 grid grid-cols-2"
          options={[
            {
              value: 'front',
              label: (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
                  <FlipHorizontal className="w-3.5 h-3.5" strokeWidth={2.25} />
                  Front
                </span>
              ),
            },
            {
              value: 'back',
              label: (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
                  <FlipHorizontal className="w-3.5 h-3.5 rotate-180" strokeWidth={2.25} />
                  Back
                </span>
              ),
            },
          ]}
        />

        <IconButton
          size="md"
          appearance={isGridVisible ? 'contained' : 'bordered'}
          aria-label="Tampilkan atau sembunyikan panduan grid"
          title="Tampilkan / sembunyikan panduan grid"
          onClick={toggleGrid}
        >
          <Grid3X3 className="w-4 h-4" strokeWidth={2} />
        </IconButton>
      </div>
    </Card>
  );
}
