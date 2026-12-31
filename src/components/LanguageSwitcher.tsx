import React from 'react';
import { useLanguage } from '../providers/LanguageProvider';

interface LanguageSwitcherProps {
  variant?: 'dark' | 'light';
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ variant = 'light', compact = false }) => {
  const { language, setLanguage, t } = useLanguage();
  const isDark = variant === 'dark';

  return (
    <div
      role="group"
      aria-label={t('language.switch')}
      className={`inline-flex items-center ${compact ? 'gap-0 rounded-md border p-0.5' : 'gap-1 rounded-lg border p-1'} ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-[#F8FAFD] border-slate-200 dark:bg-slate-800 dark:border-slate-700'}`}
    >
      {(['vi', 'en'] as const).map(option => (
        <button
          key={option}
          type="button"
          onClick={() => setLanguage(option)}
          aria-label={option === 'vi' ? 'Tiếng Việt' : 'English'}
          aria-pressed={language === option}
          className={`${compact ? 'min-w-6 rounded px-1 py-0.5 text-[10px]' : 'min-w-9 rounded-md px-2 py-1 text-xs'} font-bold transition-colors ${
            language === option
              ? 'bg-[#F6821F] text-white'
              : isDark
                ? 'text-slate-300 hover:bg-slate-700'
                : 'text-slate-600 hover:bg-[#FFF0E2] hover:text-[#B85B00] dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
          }`}
        >
          {option.toUpperCase()}
        </button>
      ))}
    </div>
  );
};
