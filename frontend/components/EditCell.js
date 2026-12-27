'use client';

// Excel-like editing in a table: double-click a cell, type over it right there.
// Enter / click away = save, Tab / Shift+Tab = save and the next / previous cell, Esc = cancel.
import { useEffect, useRef, useState } from 'react';

// order: the keys of the editable columns, left to right (for Tab); or row => keys when rows differ
// save(row, key, value) -> Promise<boolean> (false = keep the box open, e.g. the server said no)
export function useCellEditor({ order, save, enabled = true }) {
  const [open, setOpen] = useState(null); // { id, key }
  if (!enabled) return null;
  return {
    isOpen: (id, key) => open?.id === id && open.key === key,
    start: (id, key) => setOpen({ id, key }),
    cancel: () => setOpen(null),
    async finish(row, key, value, step) {
      if (!(await save(row, key, value))) return false;
      const keys = typeof order === 'function' ? order(row) : order;
      const next = keys[keys.indexOf(key) + step];
      // Only while this cell is still the open one (a double-click on another cell while saving keeps that one)
      setOpen((cur) => (cur?.id === row.id && cur.key === key ? (step && next ? { id: row.id, key: next } : null) : cur));
      return true;
    },
  };
}

// A single click on a link waits a moment, so that a double-click on it edits the cell instead
export function useLaterClick() {
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const later = (run) => (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    clearTimeout(timer.current);
    timer.current = setTimeout(run, 260);
  };
  later.cancel = () => clearTimeout(timer.current);
  return later;
}

// kind: text | date | int | number | select (options: [[value, label]])
export function EditCell({ edit, row, k, kind = 'text', label, value, options, list, hint, className = '', title, later, children }) {
  const can = Boolean(edit) && k !== undefined;
  const open = can && edit.isOpen(row.id, k);
  const cls = [className, can && 'cell-can-edit', open && 'cell-open'].filter(Boolean).join(' ');
  return (
    <td
      className={cls || undefined}
      title={open ? undefined : [title, can ? 'Double-click to change' : ''].filter(Boolean).join('. ') || undefined}
      onDoubleClick={can && !open ? (e) => { e.preventDefault(); later?.cancel(); edit.start(row.id, k); } : undefined}
    >
      {open ? <CellBox edit={edit} row={row} k={k} kind={kind} label={label} value={value} options={options} list={list} hint={hint} /> : children}
    </td>
  );
}

function CellBox({ edit, row, k, kind, label, value, options, list, hint }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  const ref = useRef(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select?.();
  }, []);

  async function finish(step, v = text) {
    if (done.current) return;
    done.current = true;
    if (!(await edit.finish(row, k, v, step))) {
      done.current = false;
      ref.current?.focus();
    }
  }
  function keys(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(0);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      finish(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      done.current = true;
      edit.cancel();
    }
  }
  const common = { ref, className: 'cell-input', 'aria-label': label, onKeyDown: keys, onBlur: () => finish(0) };

  return (
    <>
      {kind === 'select' ? (
        <select {...common} value={text} onChange={(e) => { setText(e.target.value); finish(0, e.target.value); }}>
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : (
        <input
          {...common}
          type={kind === 'date' ? 'date' : kind === 'int' || kind === 'number' ? 'number' : 'text'}
          inputMode={kind === 'int' ? 'numeric' : kind === 'number' ? 'decimal' : undefined}
          step={kind === 'number' ? 'any' : undefined}
          min={kind === 'int' || kind === 'number' ? 0 : undefined}
          list={list}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      )}
      {hint && <small className="cell-hint">{hint}</small>}
    </>
  );
}
