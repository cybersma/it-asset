import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { matchesSearch } from '../../../lib/search-utils';

export interface SearchableSelectOption {
  value: string;
  label: string;
  searchText?: string;
}

interface SearchableSelectProps {
  value: string;
  options: SearchableSelectOption[];
  onChange: (value: string) => void;
  placeholder: string;
  noResultsLabel: string;
  customValueLabel?: (value: string) => string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  value,
  options,
  onChange,
  placeholder,
  noResultsLabel,
  customValueLabel,
  className = '',
  required,
  disabled = false
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find(option => option.value === value);
  const filteredOptions = options.filter(option => matchesSearch(option.searchText ?? option.label, query));
  const customValue = query.trim();
  const canUseCustomValue = Boolean(
    customValueLabel &&
    customValue &&
    !options.some(option => option.value.toLowerCase() === customValue.toLowerCase()),
  );

  useEffect(() => {
    if (!isOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || inputRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const updateMenuPosition = () => {
      const bounds = inputRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const gap = 4;
      const maxHeight = Math.min(192, window.innerHeight - 24);
      const belowSpace = window.innerHeight - bounds.bottom - gap - 8;
      const openAbove = belowSpace < maxHeight && bounds.top > Math.min(maxHeight, 120);
      const height = Math.max(80, Math.min(maxHeight, openAbove ? bounds.top - gap - 8 : belowSpace));
      setMenuStyle({
        position: 'fixed',
        left: bounds.left,
        width: bounds.width,
        maxHeight: height,
        ...(openAbove
          ? { bottom: window.innerHeight - bounds.top + gap }
          : { top: bounds.bottom + gap })
      });
    };

    updateMenuPosition();
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [isOpen]);

  return (
    <div>
      <input
        ref={inputRef}
        type="search"
        value={isOpen ? query : selectedOption?.label || value}
        onFocus={() => {
          setQuery('');
          setIsOpen(true);
        }}
        onChange={event => {
          setQuery(event.target.value);
          setIsOpen(true);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') setIsOpen(false);
          if (event.key === 'Enter' && canUseCustomValue) {
            event.preventDefault();
            onChange(customValue);
            setQuery('');
            setIsOpen(false);
          }
        }}
        placeholder={placeholder}
        required={required && !value}
        disabled={disabled}
        aria-autocomplete="list"
        aria-expanded={isOpen}
        className={`${className} ${disabled ? 'cursor-not-allowed bg-slate-100 text-slate-500' : ''}`}
      />
      {isOpen && createPortal(
        <div
          ref={menuRef}
          style={{ ...menuStyle, zIndex: 1000 }}
          className="overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
        >
          {canUseCustomValue && (
            <button
              type="button"
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                onChange(customValue);
                setQuery('');
                setIsOpen(false);
              }}
              className="w-full border-b border-slate-100 px-3 py-2 text-left text-xs font-medium text-blue-700 hover:bg-blue-50"
            >
              {customValueLabel(customValue)}
            </button>
          )}
          {filteredOptions.length > 0 ? filteredOptions.map(option => (
            <button
              key={option.value}
              type="button"
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                onChange(option.value);
                setQuery('');
                setIsOpen(false);
              }}
              className={`w-full px-3 py-2 text-left text-xs hover:bg-slate-100 ${option.value === value ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-700'}`}
            >
              {option.label}
            </button>
          )) : !canUseCustomValue ? (
            <div className="px-3 py-2 text-xs text-slate-500">{noResultsLabel}</div>
          ) : null}
        </div>,
        document.body
      )}
    </div>
  );
};
