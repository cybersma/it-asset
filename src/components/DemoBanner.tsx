import React from 'react';
import { RotateCcw, ExternalLink, Sparkles } from 'lucide-react';
import { useLanguage } from '../providers/LanguageProvider';
import { isDemoMode, resetDemoData } from '../lib/demo-store';

interface DemoBannerProps {
  onReset: () => void;
}

function resolvePortalUrl(): string {
  if (typeof window === 'undefined') return 'https://cybersma.org/portal.html';
  const host = window.location.hostname.toLowerCase();
  const demoMatch = host.match(/^(?:asset-demo|demo-asset)\.(.+)$/);
  if (demoMatch) {
    return `${window.location.protocol}//${demoMatch[1]}/portal.html`;
  }
  return 'https://cybersma.org/portal.html';
}

export const DemoBanner: React.FC<DemoBannerProps> = ({ onReset }) => {
  const { t } = useLanguage();
  if (!isDemoMode()) return null;

  const handleReset = () => {
    resetDemoData();
    onReset();
  };

  return (
    <div className="bg-[#FFF7EF] border-b border-[#F3C08E]/70 px-4 py-2 text-xs text-[#202124] flex flex-wrap items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center gap-1 rounded-full bg-[#F6821F] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shrink-0">
          <Sparkles className="w-3 h-3" />
          {t('demo.banner.badge')}
        </span>
        <span className="font-medium text-[#7C3A00] truncate sm:whitespace-normal">
          {t('demo.banner.message')}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#F3C08E] bg-white px-2.5 py-1 text-[11px] font-bold text-[#B85B00] hover:bg-[#FFF0E2] transition"
        >
          <RotateCcw className="w-3 h-3" />
          {t('demo.banner.reset')}
        </button>
        <a
          href={resolvePortalUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md bg-[#F6821F] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D96812] shadow-2xs transition"
        >
          {t('demo.banner.deploy')}
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
};
