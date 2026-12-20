'use client';

import { forwardRef, useEffect, useId, useMemo, useRef, useState } from 'react';

// Searchable dropdown: type to filter, ↑/↓ to move, Enter or Tab to pick,
// Esc to cancel. With allowCustom, a value not in the list can be used too.
const Combobox = forwardRef(function Combobox(
  { id, options, value, onChange, onCommit, placeholder, allowCustom = false, invalid = false, ...rest },
  ref,
) {
  const listId = useId();
  const [query, setQuery] = useState(value || '');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const listRef = useRef(null);
  const typedRef = useRef(false); // the user typed something that is not picked yet

  // Sync text when the value is changed from outside (e.g. form reset)
  useEffect(() => {
    typedRef.current = false;
    setQuery(value || '');
  }, [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || q === (value || '').toLowerCase()) return options;
    const starts = options.filter((o) => o.toLowerCase().startsWith(q));
    const contains = options.filter((o) => !o.toLowerCase().startsWith(q) && o.toLowerCase().includes(q));
    return [...starts, ...contains];
  }, [options, query, value]);

  const customText = query.trim();
  const showCustom =
    allowCustom && customText && !options.some((o) => o.toLowerCase() === customText.toLowerCase());
  const items = showCustom ? [...filtered, { custom: customText }] : filtered;

  useEffect(() => {
    setHighlight(0);
  }, [query]);

  // Keep highlighted item visible
  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.querySelector(`[data-index="${highlight}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [highlight, open]);

  function pick(item) {
    const v = typeof item === 'string' ? item : item.custom;
    typedRef.current = false;
    setQuery(v);
    setOpen(false);
    if (v !== value) onChange(v);
    return v;
  }

  // Exact match typed (ignoring case) counts as picking that option
  function resolveTyped() {
    const t = query.trim();
    if (!t) return null;
    const exact = options.find((o) => o.toLowerCase() === t.toLowerCase());
    if (exact) return exact;
    return allowCustom ? { custom: t } : null;
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setHighlight((h) => Math.min(h + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      let chosen = null;
      if (open && items[highlight] !== undefined) chosen = items[highlight];
      else if (query.trim() && query !== value) chosen = resolveTyped();
      if (chosen) pick(chosen);
      else setOpen(false);
      if (chosen || value) onCommit?.();
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setQuery(value || '');
      }
    } else if (e.key === 'Tab') {
      if (open && query.trim() && query !== value && items[highlight] !== undefined) pick(items[highlight]);
    }
  }

  function onBlur() {
    setOpen(false);
    // Nothing typed: never clear a value that was just set from outside (the box may still show the old text)
    if (!typedRef.current || query === (value || '')) return;
    typedRef.current = false;
    const typed = resolveTyped();
    if (typed) pick(typed);
    else if (!query.trim()) onChange('');
    else setQuery(value || '');
  }

  return (
    <div className="combo">
      <input
        {...rest}
        ref={ref}
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        aria-activedescendant={open && items.length ? `${listId}-${highlight}` : undefined}
        placeholder={placeholder}
        value={query}
        onChange={(e) => {
          typedRef.current = true;
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={(e) => e.target.select()}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
      {open && items.length > 0 && (
        <ul className="combo-list" id={listId} role="listbox" ref={listRef}>
          {items.map((item, i) => {
            const label = typeof item === 'string' ? item : `Use "${item.custom}"`;
            return (
              <li
                key={typeof item === 'string' ? item : '__custom'}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={i === highlight}
                className={`${i === highlight ? 'active' : ''} ${typeof item === 'string' ? '' : 'custom'}`}
                onMouseDown={(e) => {
                  e.preventDefault(); // keep focus in the input
                  pick(item);
                  onCommit?.();
                }}
                onMouseEnter={() => setHighlight(i)}
              >
                {label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});

export default Combobox;
