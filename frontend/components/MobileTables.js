'use client';

import { useLayoutEffect } from 'react';

const PHONE = '(max-width: 700px)';

// On a phone every row of a .data-table (and of a printed manifest, on the screen only) is shown as a card (globals.css, "Phone"). A card needs the
// column name beside each value: it is copied here from the table head, so pages write normal tables.
// data-cell: title (docket, client…), status (beside the title), action (buttons), full (a form in the row).
// Small tables (.compact) stay tables.
function labelTable(table) {
  const heads = [];
  for (const th of table.tHead?.rows[0]?.cells || []) {
    const text = th.querySelector('.sr-only') ? '' : th.textContent.trim();
    for (let i = 0; i < th.colSpan; i++) heads.push(text);
  }
  if (!heads.length) return;
  const titleCol = heads.findIndex((h) => h && !h.startsWith('Sr.'));
  for (const row of table.rows) {
    if (row.parentNode === table.tHead) continue;
    let col = 0;
    for (const td of row.cells) {
      const label = heads[col] || '';
      let cell = '';
      if (row.cells.length === 1 && td.colSpan > 1) cell = 'full';
      else if (col <= titleCol && titleCol < col + td.colSpan) cell = 'title';
      else if (!label) cell = 'action';
      else if (label === 'Status') cell = 'status';
      td.dataset.cell = cell;
      td.dataset.label = cell === 'title' ? heads[titleCol] : cell === 'full' ? '' : label;
      col += td.colSpan;
    }
  }
  table.dataset.cards = '';
}

export default function MobileTables() {
  useLayoutEffect(() => {
    const phone = window.matchMedia(PHONE);
    // Runs before the screen is painted, so the plain table never flashes
    const label = () => {
      if (phone.matches) document.querySelectorAll('.data-table:not(.compact), .manifest .docket-table').forEach(labelTable);
    };
    const observer = new MutationObserver(label);
    observer.observe(document.body, { childList: true, subtree: true });
    phone.addEventListener('change', label);
    label();
    return () => { observer.disconnect(); phone.removeEventListener('change', label); };
  }, []);
  return null;
}
