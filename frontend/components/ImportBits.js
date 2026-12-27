'use client';

// Pieces shared by Import Bookings and Import pending
import { forwardRef, useEffect, useId, useRef, useState } from 'react';
import Icon from '@/components/Icon';

// What is missing / wrong in an imported row, in words
export function RowIssues({ row, labels }) {
  if (!row.missing.length && !row.problems.length) return null;
  return (
    <div className="imp-issues">
      {row.missing.length > 0 && <span className="imp-missing">Missing: {row.missing.map((k) => labels[k] || k).join(', ')}</span>}
      {row.problems.map((p, i) => <span key={i} className="imp-wrong">{labels[p.key] || p.key}: {p.text}</span>)}
    </div>
  );
}

// A choice list that opens when the mouse comes over it (and on click / keyboard).
// Arrow keys move, a typed letter jumps to it, Enter picks and calls onEnter.
export const HoverSelect = forwardRef(function HoverSelect({ options, value, onChange, onEnter, placeholder, label }, ref) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const listId = useId();
  const closeTimer = useRef(null);
  const listRef = useRef(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => () => clearTimeout(closeTimer.current), []);
  useEffect(() => {
    if (open) listRef.current?.children[hi]?.scrollIntoView({ block: 'nearest' });
  }, [open, hi]);

  const show = () => {
    clearTimeout(closeTimer.current);
    const at = options.findIndex((o) => o.value === value);
    setHi(at >= 0 ? at : 0);
    setOpen(true);
  };
  const hide = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 150);
  };
  const pick = (o, enter = false) => {
    onChange(o.value);
    setOpen(false);
    if (enter) onEnter?.(o.value);
  };

  function onKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return show();
      setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && options[hi]) pick(options[hi], true);
      else if (current) onEnter?.(current.value);
      else show();
    } else if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      const k = e.key.toLowerCase();
      const at = options.findIndex((o) => o.label.toLowerCase().startsWith(k));
      if (at >= 0) {
        if (!open) setOpen(true);
        setHi(at);
      }
    }
  }

  return (
    <div className={`hsel${open ? ' is-open' : ''}`} onMouseEnter={show} onMouseLeave={hide}>
      <button
        ref={ref} type="button" className="hsel-btn" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown} onBlur={hide}
      >
        <span className={current ? '' : 'muted'}>{current ? current.label : placeholder}</span>
        <Icon name="chevron" size={16} />
      </button>
      {open && (
        <ul ref={listRef} id={listId} role="listbox" className="hsel-list" onMouseEnter={show}>
          {options.map((o, i) => (
            <li
              key={o.value} role="option" aria-selected={o.value === value} className={`${i === hi ? 'hi' : ''}${o.value === value ? ' on' : ''}`}
              onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); pick(o, true); }}
            >
              {o.label}{o.hint && <small>{o.hint}</small>}
            </li>
          ))}
          {!options.length && <li className="muted">Nothing left</li>}
        </ul>
      )}
    </div>
  );
});
