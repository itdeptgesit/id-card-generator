import React from 'react';
import { UserCheck, AlignLeft, AlignCenter } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Input,
  Badge,
  Slider,
  SegmentedControl,
  Divider,
} from '@fujiui/react';
import { cn } from '@/lib/utils';

const toNum = (val) => (Array.isArray(val) ? val[0] : val);

export default function FormControls({
  cardData,
  onChange,
  companyTemplate,
  onCompanyTemplateChange,
}) {
  const handleChange = (field, value) => {
    onChange({ ...cardData, [field]: value });
  };

  return (
    <Card padding="md">
      <CardHeader className="mb-3">
        <CardTitle className="text-sm uppercase tracking-wide flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-muted-foreground shrink-0" />
          <span>Data &amp; Teks Identitas Kartu</span>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Company Template Selector */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-foreground/90 block">
            Template Perusahaan
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              className={cn(
                'flex flex-col text-left p-3 rounded-xl border transition-all text-xs cursor-pointer',
                companyTemplate === 'gesit'
                  ? 'border-2 border-primary bg-accent text-foreground shadow-sm'
                  : 'border border-border bg-secondary text-muted-foreground hover:text-foreground hover:bg-accent'
              )}
              onClick={() => onCompanyTemplateChange('gesit')}
            >
              <span className={cn('font-semibold', companyTemplate === 'gesit' ? 'text-foreground' : 'text-muted-foreground')}>
                The Gesit Companies
              </span>
              <span className="text-[11px] text-muted-foreground mt-0.5">
                Logo The Gesit Companies
              </span>
            </button>

            <button
              type="button"
              className={cn(
                'flex flex-col text-left p-3 rounded-xl border transition-all text-xs cursor-pointer',
                companyTemplate === 'gnr'
                  ? 'border-2 border-primary bg-accent text-foreground shadow-sm'
                  : 'border border-border bg-secondary text-muted-foreground hover:text-foreground hover:bg-accent'
              )}
              onClick={() => onCompanyTemplateChange('gnr')}
            >
              <span className={cn('font-semibold', companyTemplate === 'gnr' ? 'text-foreground' : 'text-muted-foreground')}>
                Gesit Natural Resources
              </span>
              <span className="text-[11px] text-muted-foreground mt-0.5">
                Logo Natural Resources
              </span>
            </button>
          </div>
        </div>

        <Divider />

        {/* Full Name */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-foreground/90">
              Nama Lengkap <span className="font-normal text-muted-foreground">(Arial Bold)</span>
            </label>
            <div className="flex items-center gap-2">
              <Badge appearance="bordered" shape="square" className="font-mono text-[10px] px-1.5 py-0">
                {(cardData.name || '').length}/21
              </Badge>
              <span className="text-xs font-mono font-medium text-muted-foreground">
                {cardData.nameFontSize}px
              </span>
              <input
                type="color"
                value={cardData.nameColor || '#000000'}
                onChange={(e) => handleChange('nameColor', e.target.value)}
                className="w-5 h-5 rounded border border-border cursor-pointer bg-transparent p-0"
                title="Ganti warna teks nama"
              />
            </div>
          </div>
          <Input
            type="text"
            size="md"
            value={cardData.name}
            maxLength={21}
            onChange={(e) => handleChange('name', e.target.value.toUpperCase())}
            placeholder="NAMA LENGKAP"
            className="font-bold tracking-wide"
          />
          <Slider
            size="sm"
            min={12}
            max={34}
            value={cardData.nameFontSize}
            onValueChange={(val) => handleChange('nameFontSize', toNum(val))}
            aria-label="Ukuran font nama"
          />
        </div>

        {/* Department / Title */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-foreground/90">
              Jabatan / Divisi <span className="font-normal text-muted-foreground">(Arial Bold)</span>
            </label>
            <div className="flex items-center gap-2">
              <Badge appearance="bordered" shape="square" className="font-mono text-[10px] px-1.5 py-0">
                {(cardData.department || '').length}/40
              </Badge>
              <span className="text-xs font-mono font-medium text-muted-foreground">
                {cardData.deptFontSize}px
              </span>
              <input
                type="color"
                value={cardData.deptColor || '#BE913B'}
                onChange={(e) => handleChange('deptColor', e.target.value)}
                className="w-5 h-5 rounded border border-border cursor-pointer bg-transparent p-0"
                title="Ganti warna teks divisi"
              />
            </div>
          </div>
          <Input
            type="text"
            size="md"
            value={cardData.department}
            maxLength={40}
            onChange={(e) => handleChange('department', e.target.value.toUpperCase())}
            placeholder="DIVISI"
            className="font-semibold"
          />
          <Slider
            size="sm"
            min={10}
            max={26}
            value={cardData.deptFontSize}
            onValueChange={(val) => handleChange('deptFontSize', toNum(val))}
            aria-label="Ukuran font jabatan atau divisi"
          />
        </div>

        <Divider />

        {/* Text Alignment */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-foreground/90 block">Perataan Teks</label>
          <SegmentedControl
            value={cardData.textAlign || 'left'}
            onValueChange={(val) => handleChange('textAlign', val)}
            className="w-full grid grid-cols-2"
            options={[
              {
                value: 'left',
                label: (
                  <span className="inline-flex items-center gap-1.5 text-xs">
                    <AlignLeft className="w-3.5 h-3.5" />
                    <span>Rata Kiri</span>
                  </span>
                ),
              },
              {
                value: 'center',
                label: (
                  <span className="inline-flex items-center gap-1.5 text-xs">
                    <AlignCenter className="w-3.5 h-3.5" />
                    <span>Rata Tengah</span>
                  </span>
                ),
              },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  );
}
