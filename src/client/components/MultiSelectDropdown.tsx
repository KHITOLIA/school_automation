import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface DropdownOption {
  id: number;
  label: string;
  sublabel?: string;
}

interface MultiSelectDropdownProps {
  options: DropdownOption[];
  selectedIds: number[];
  onChange?: (nextIds: number[]) => void;
  onSave?: (nextIds: number[]) => Promise<void> | void;
  placeholder?: string;
  triggerLabel?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  compact?: boolean;
}

export const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  options,
  selectedIds,
  onChange,
  onSave,
  placeholder = 'Select options...',
  triggerLabel,
  searchPlaceholder = 'Search...',
  emptyText = 'No options available',
  compact = false,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [draftIds, setDraftIds] = useState<number[]>(selectedIds);
  const [saving, setSaving] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 240,
  });

  const activeIds = onSave ? draftIds : selectedIds;

  useEffect(() => {
    if (!open) {
      setDraftIds(selectedIds);
      setQuery('');
    }
  }, [open, selectedIds]);

  const updatePosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const panelWidth = Math.max(rect.width, 250);
    const estimatedHeight = 290;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openAbove = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const top = openAbove ? Math.max(8, rect.top - estimatedHeight - 6) : rect.bottom + 6;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - panelWidth - 8);
    setPos({ top, left, width: panelWidth });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || (o.sublabel && o.sublabel.toLowerCase().includes(q))
    );
  }, [options, query]);

  const toggleOption = (id: number) => {
    const next = activeIds.includes(id) ? activeIds.filter((x) => x !== id) : [...activeIds, id];
    if (onSave) {
      setDraftIds(next);
    } else {
      onChange?.(next);
    }
  };

  const handleSaveClick = async () => {
    if (!onSave) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(draftIds);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const selectedLabels = options.filter((o) => selectedIds.includes(o.id)).map((o) => o.label);
  const buttonText =
    triggerLabel ||
    (selectedLabels.length === 0
      ? placeholder
      : selectedLabels.length <= 2
        ? selectedLabels.join(', ')
        : `${selectedLabels.length} selected`);

  const panel = open
    ? createPortal(
        <div
          ref={panelRef}
          style={{ top: pos.top, left: pos.left, width: pos.width }}
          className="fixed z-50 bg-[#F4EDE0] rounded-xl border border-[#48554A]/25 shadow-lg p-2 space-y-2 text-xs text-[#1E2720]"
        >
          {options.length > 4 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#556358] absolute left-2.5 top-2" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-[#C5BCA7] bg-[#FAF6EC] pl-7 pr-2.5 py-1.5 text-xs focus:outline-none focus:border-[#72182E]"
              />
            </div>
          )}

          {options.length > 1 && (
            <div className="flex items-center justify-between px-1 text-[11px] text-[#556358]">
              <span>{activeIds.length} selected</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const allIds = options.map((o) => o.id);
                    onSave ? setDraftIds(allIds) : onChange?.(allIds);
                  }}
                  className="font-semibold text-[#72182E] hover:underline cursor-pointer"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => (onSave ? setDraftIds([]) : onChange?.([]))}
                  className="font-semibold text-[#556358] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="max-h-48 overflow-y-auto divide-y divide-[#48554A]/15">
            {filtered.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-[#556358]">{emptyText}</div>
            ) : (
              filtered.map((opt) => {
                const checked = activeIds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleOption(opt.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left rounded-lg transition cursor-pointer ${
                      checked ? 'bg-[#72182E]/10 text-[#72182E] font-semibold' : 'text-[#1E2720] hover:bg-[#FAF6EC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{opt.label}</div>
                      {opt.sublabel && <div className="text-[10px] text-[#556358] truncate">{opt.sublabel}</div>}
                    </div>
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        checked ? 'bg-[#72182E] border-[#72182E] text-[#FAF5EB]' : 'border-[#48554A]/35 bg-[#FAF6EC]'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="pt-1.5 border-t border-[#48554A]/15 flex items-center justify-end gap-1.5">
            {onSave ? (
              <>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#48554A]/25 text-[#556358] text-[11px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveClick}
                  className="px-3 py-1.5 rounded-lg bg-[#72182E] hover:bg-[#5D1225] text-[#FAF5EB] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1 rounded-lg bg-[#72182E] text-[#FAF5EB] text-[11px] font-semibold cursor-pointer"
              >
                Done
              </button>
            )}
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={
          compact
            ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#72182E]/30 bg-[#72182E]/10 hover:bg-[#72182E]/18 text-[#72182E] text-[11px] font-semibold cursor-pointer whitespace-nowrap'
            : 'w-full flex items-center justify-between gap-2 rounded-lg border border-[#C5BCA7] bg-[#FCF9F2] hover:border-[#72182E] px-3 py-2 text-xs text-left cursor-pointer'
        }
      >
        <span className={`truncate ${selectedLabels.length === 0 && !triggerLabel ? 'text-[#556358]' : 'text-[#1E2720] font-medium'}`}>
          {buttonText}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-[#556358] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {panel}
    </>
  );
};
