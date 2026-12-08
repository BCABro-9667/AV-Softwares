import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  addUnitOption,
  loadUnits,
  renameUnitOption,
  removeUnitOption,
  saveUnits,
  subscribeUnits,
} from '../../lib/units';

interface UnitComboboxProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
}

export const UnitCombobox: React.FC<UnitComboboxProps> = ({
  label = 'Unit',
  value,
  onChange,
  placeholder = 'e.g. Months',
  className = '',
  id,
}) => {
  const autoId = useId();
  const fieldId = id || autoId;
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [units, setUnits] = useState<string[]>(() => loadUnits());
  const [open, setOpen] = useState(false);
  const [newUnitText, setNewUnitText] = useState('');
  const [editingUnit, setEditingUnit] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  useEffect(() => {
    const sync = () => setUnits(loadUnits());
    return subscribeUnits(sync);
  }, []);

  const updateMenuPosition = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.max(220, rect.width);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 240 && rect.top > 240;
    const clampedLeft = Math.min(rect.left, Math.max(8, window.innerWidth - menuWidth - 8));

    setMenuStyle({
      position: 'fixed',
      left: `${clampedLeft}px`,
      width: `${menuWidth}px`,
      ...(openUp
        ? { bottom: `${window.innerHeight - rect.top + 6}px` }
        : { top: `${rect.bottom + 6}px` }),
      zIndex: 80,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setOpen(false);
        setEditingUnit(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setEditingUnit(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const trimmedVal = value.trim();
  const canQuickAddTyped = Boolean(trimmedVal && !units.includes(trimmedVal));

  const handleAddUnit = (raw: string) => {
    const trimmed = raw.trim().slice(0, 30);
    if (!trimmed) return;
    const next = saveUnits(addUnitOption(units, trimmed));
    setUnits(next);
    onChange(trimmed);
    setNewUnitText('');
  };

  const handleSaveRename = (oldUnit: string) => {
    const trimmed = editingText.trim().slice(0, 30);
    if (!trimmed) {
      setEditingUnit(null);
      return;
    }
    const next = saveUnits(renameUnitOption(units, oldUnit, trimmed));
    setUnits(next);
    if (value === oldUnit) {
      onChange(trimmed);
    }
    setEditingUnit(null);
    setEditingText('');
  };

  const handleRemoveUnit = (target: string) => {
    if (units.length <= 1) return;
    const next = saveUnits(removeUnitOption(units, target));
    setUnits(next);
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-medium text-[hsl(var(--muted-foreground))] mb-0.5"
        >
          {label}
        </label>
      )}

      <div className="relative flex items-center">
        <input
          id={fieldId}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          maxLength={30}
          autoComplete="off"
          aria-expanded={open}
          aria-haspopup="listbox"
          className="field-line pr-7"
        />
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="Toggle unit options"
          tabIndex={-1}
          className="p-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] absolute right-0 top-1/2 -translate-y-1/2"
        >
          <ChevronDown
            className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {open && (
        <div
          ref={dropdownRef}
          role="listbox"
          aria-label="Available units"
          style={menuStyle}
          className="rounded-xl bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))] shadow-lg p-1.5 space-y-1"
        >
          <div className="max-h-44 overflow-y-auto space-y-0.5">
            {units.map((u) => {
              const isEditing = editingUnit === u;
              const isSelected = value === u;
              return (
                <div
                  key={u}
                  className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-xs ${
                    isSelected
                      ? 'bg-[hsl(var(--surface))] text-[hsl(var(--primary-text))] font-semibold'
                      : 'hover:bg-[hsl(var(--surface))] text-[hsl(var(--foreground))]'
                  }`}
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1 w-full">
                      <input
                        type="text"
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveRename(u);
                          } else if (e.key === 'Escape') {
                            e.stopPropagation();
                            setEditingUnit(null);
                          }
                        }}
                        aria-label={`Edit unit ${u}`}
                        autoFocus
                        maxLength={30}
                        className="flex-1 min-w-0 bg-white dark:bg-[hsl(var(--background))] border border-[hsl(var(--border))] rounded px-1.5 py-0.5 text-xs outline-none focus:border-[hsl(var(--primary-text))]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRename(u)}
                        aria-label={`Save unit ${u}`}
                        className="p-1 text-[#16A34A] hover:opacity-80"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingUnit(null)}
                        aria-label="Cancel unit edit"
                        className="p-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onChange(u);
                          setOpen(false);
                        }}
                        className="flex-1 text-left py-0.5 truncate"
                      >
                        {u}
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingUnit(u);
                            setEditingText(u);
                          }}
                          aria-label={`Edit unit ${u}`}
                          title={`Edit "${u}"`}
                          className="p-1 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] rounded"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {units.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveUnit(u);
                            }}
                            aria-label={`Remove unit ${u}`}
                            title={`Remove "${u}"`}
                            className="p-1 text-[hsl(var(--muted-foreground))] hover:text-red-600 rounded"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {canQuickAddTyped && (
            <button
              type="button"
              onClick={() => handleAddUnit(trimmedVal)}
              className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-[hsl(var(--primary-text))] hover:bg-[hsl(var(--surface))] rounded-lg border-t border-[hsl(var(--border))]/60"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Add "{trimmedVal}" to list</span>
            </button>
          )}

          <div className="pt-1 border-t border-[hsl(var(--border))]/60 flex items-center gap-1">
            <input
              type="text"
              value={newUnitText}
              onChange={(e) => setNewUnitText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddUnit(newUnitText);
                }
              }}
              placeholder="Add unit (e.g. Years)"
              aria-label="Add new unit"
              maxLength={30}
              className="flex-1 min-w-0 bg-transparent border-b border-[hsl(var(--border))] px-1.5 py-1 text-xs outline-none focus:border-[hsl(var(--primary-text))]"
            />
            <button
              type="button"
              onClick={() => handleAddUnit(newUnitText)}
              disabled={!newUnitText.trim()}
              aria-label="Add unit option"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-md disabled:opacity-40 shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
