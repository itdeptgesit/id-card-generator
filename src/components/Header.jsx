import React from 'react';
import { CreditCard, Sun, Moon, ChevronDown, Building2, Sparkles, Layers } from 'lucide-react';
import { Button, IconButton, SegmentedControl, useFujiConfig } from '@fujiui/react';

export default function Header({ companyTemplate, setCompanyTemplate }) {
  const { theme, setTheme, material, setMaterial } = useFujiConfig();
  const isGesit = companyTemplate === 'gesit';

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background backdrop-blur-xl transition-colors duration-200 no-print">
      {/* Brand accent line */}
      <div className="h-[3px] w-full flex">
        <span className="h-full w-16 bg-[#BE913B]" />
        <span className="h-full w-6 bg-[#BE913B]/40" />
        <span className="h-full flex-1 bg-transparent" />
      </div>

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        {/* Brand */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground shadow-sm">
            <CreditCard className="h-[18px] w-[18px]" strokeWidth={2.25} />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-[#BE913B]" />
          </div>
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-sm font-semibold tracking-tight text-foreground uppercase sm:text-[15px]">
              ID Card Maker
            </span>
            <span className="hidden items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground sm:flex">
              <span className="h-1 w-1 rounded-full bg-[#BE913B]" />
              CR80 Standard Generator
            </span>
          </div>
        </div>

        {/* Desktop Template Switcher (Fuji SegmentedControl) */}
        <div className="hidden items-center gap-2.5 sm:flex">
          <span className="hidden text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground lg:inline">
            Template
          </span>
          <SegmentedControl
            value={companyTemplate}
            onValueChange={(val) => setCompanyTemplate(val)}
            options={[
              {
                value: 'gesit',
                label: (
                  <span className="inline-flex items-center gap-1.5 text-xs">
                    <Building2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="hidden xl:inline">The Gesit Companies</span>
                    <span className="xl:hidden">Gesit</span>
                  </span>
                ),
              },
              {
                value: 'gnr',
                label: (
                  <span className="inline-flex items-center gap-1.5 text-xs">
                    <Building2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="hidden xl:inline">Gesit Natural Resources</span>
                    <span className="xl:hidden">GNR</span>
                  </span>
                ),
              },
            ]}
          />
        </div>

        {/* Utilities */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Mobile compact template toggle */}
          <Button
            size="sm"
            appearance="bordered"
            onClick={() => setCompanyTemplate(isGesit ? 'gnr' : 'gesit')}
            className="sm:hidden"
            startIcon={<Building2 className="h-3.5 w-3.5" />}
            endIcon={<ChevronDown className="h-3 w-3" />}
          >
            {isGesit ? 'Gesit' : 'GNR'}
          </Button>

          {/* Fuji Material Toggle (Solid / Glass) */}
          <IconButton
            size="sm"
            appearance={material === 'glass' ? 'contained' : 'ghost'}
            tone={material === 'glass' ? 'water' : 'default'}
            aria-label={material === 'glass' ? 'Ganti ke tampilan solid' : 'Ganti ke tampilan glass'}
            title={material === 'glass' ? 'Material: Glass (klik untuk Solid)' : 'Material: Solid (klik untuk Glass)'}
            onClick={() => setMaterial(material === 'glass' ? 'solid' : 'glass')}
          >
            {material === 'glass' ? (
              <Sparkles className="h-4 w-4" strokeWidth={2} />
            ) : (
              <Layers className="h-4 w-4" strokeWidth={2} />
            )}
          </IconButton>

          {/* Fuji Theme Toggle (Light / Dark) */}
          <IconButton
            size="sm"
            appearance="ghost"
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" strokeWidth={2} />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={2} />
            )}
          </IconButton>
        </div>
      </div>
    </header>
  );
}
