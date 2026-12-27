'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Combobox from '@/components/Combobox';
import { HoverSelect, RowIssues } from '@/components/ImportBits';
import { api, apiSWR } from '@/lib/api';
import { partyLabels } from '@/lib/parties';

const PART = 50; // rows sent to the server at a time
const STATUS = { ready: 'Will be booked', pending: 'Goes to Import pending', skip: 'Already booked: skipped' };
const LETTERS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
const idx = (l) => l.charCodeAt(0) - 65;
// Shown when no format is built: the file needs a header row
const DEFAULT_COLS = ['docketNumber', 'client', 'destCity', 'receiverName', 'totalBoxes', 'actualWeight'];

// Bookings → Import Bookings: account bookings from an Excel file
export default function ImportBookingsPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const [parties, setParties] = useState([]);
  const [partyLabel, setPartyLabel] = useState('');
  const [fields, setFields] = useState([]); // [{ key, label, required, check }]
  const [columns, setColumns] = useState({}); // { key: 'A' }
  const [startRow, setStartRow] = useState(2);
  const [pick, setPick] = useState({ key: '', letter: '' });
  const [formatReady, setFormatReady] = useState(false);
  const [saved, setSaved] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(null); // { done, total }
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const fileRef = useRef(null);
  const fieldRef = useRef(null);
  const letterRef = useRef(null);
  const savedKey = useRef(''); // the format as it is on the server

  useEffect(() => {
    apiSWR('/parties?active=1', (d) => setParties(partyLabels(d.parties, isAdmin))).catch(() => {});
  }, [isAdmin]);
  useEffect(() => {
    apiSWR('/imports/pending', (d) => setPending(d.rows.length)).catch(() => {});
  }, [result]);

  const party = parties.find((p) => p.label === partyLabel) || null;

  // the saved format of this client (or the general one)
  useEffect(() => {
    let live = true;
    setFormatReady(false);
    api(`/imports/format${party ? `?partyId=${party.id}` : ''}`)
      .then((d) => {
        if (!live) return;
        setFields(d.fields);
        setColumns(d.format?.columns || {});
        setStartRow(d.format?.startRow || 2);
        savedKey.current = JSON.stringify({ columns: d.format?.columns || {}, startRow: d.format?.startRow || 2 });
        setFormatReady(true);
      })
      .catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [party?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // a changed format is kept for the next import (for this client, or the general one)
  const format = { columns, startRow };
  const formatKey = JSON.stringify(format);
  useEffect(() => {
    if (!formatReady || formatKey === savedKey.current) return undefined;
    const t = setTimeout(() => {
      savedKey.current = formatKey;
      api('/imports/format', { method: 'PUT', body: JSON.stringify({ partyId: party?.id || null, format }) })
        .then(() => setSaved(party ? `Saved for ${party.name}` : 'Saved'))
        .catch(() => setSaved(''));
    }, 700);
    return () => clearTimeout(t);
  }, [formatKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // file chosen, client or format changed: check every row again (nothing is saved)
  useEffect(() => {
    if (!file || !formatReady) return undefined;
    let live = true;
    const t = setTimeout(() => {
      setChecking(true);
      setError('');
      setResult(null);
      const q = new URLSearchParams({ ...(party ? { partyId: party.id } : {}), ...(Object.keys(columns).length ? { format: formatKey } : {}) });
      api(`/imports/preview?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file })
        .then((d) => live && setPreview(d))
        .catch((e) => { if (live) { setPreview(null); setError(e.message); } })
        .finally(() => live && setChecking(false));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [file, party?.id, formatKey, formatReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const label = Object.fromEntries(fields.map((f) => [f.key, f.label]));
  const usedLetters = new Set(Object.values(columns));
  const freeFields = fields.filter((f) => !columns[f.key]);
  const freeLetters = LETTERS.filter((l) => !usedLetters.has(l));
  const fieldOptions = freeFields.map((f) => ({ value: f.key, label: f.label, hint: f.required ? 'needed' : f.check ? 'checked with our amount' : '' }));
  const letterOptions = freeLetters.map((l) => ({ value: l, label: l }));

  function addColumn(letter = pick.letter, key = pick.key) {
    if (!key) return fieldRef.current?.focus();
    if (!letter) return letterRef.current?.focus();
    setColumns((c) => ({ ...c, [key]: letter }));
    setPick({ key: '', letter: '' });
    setTimeout(() => fieldRef.current?.focus(), 0);
  }
  const removeColumn = (key) => setColumns(({ [key]: _gone, ...rest }) => rest);

  // the format as an Excel sheet: letters A … the last one used, the field name on top of each
  const lastCol = Math.max(-1, ...Object.values(columns).map(idx));
  const byLetter = Object.fromEntries(Object.entries(columns).map(([k, l]) => [l, k]));
  const notInFormat = fields.filter((f) => f.required && !columns[f.key] && !(f.key === 'client' && party));
  const mapped = lastCol >= 0;

  async function submit() {
    const rows = preview.rows.filter((r) => r.status !== 'skip').map(({ row, values }) => ({ row, values }));
    const total = { booked: [], pending: [], skipped: preview.rows.filter((r) => r.status === 'skip') };
    setError('');
    setSaving({ done: 0, total: rows.length });
    try {
      for (let i = 0; i < rows.length; i += PART) {
        const r = await api('/imports', { method: 'POST', body: JSON.stringify({ rows: rows.slice(i, i + PART), partyId: party?.id || null, fileName: file.name }) });
        total.booked.push(...r.booked);
        total.pending.push(...r.pending);
        total.skipped.push(...r.skipped);
        setSaving({ done: Math.min(i + PART, rows.length), total: rows.length });
      }
      setResult(total);
      setPreview(null);
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (e) {
      setError(`${e.message}${total.booked.length ? ` (${total.booked.length} rows were booked before this; import the file again: booked dockets are skipped)` : ''}`);
      setResult(total.booked.length || total.pending.length ? total : null);
    } finally {
      setSaving(null);
    }
  }

  const count = (s) => preview?.rows.filter((r) => r.status === s).length || 0;
  const labels = preview?.labels || label;
  const toImport = count('ready') + count('pending');
  // preview columns: the format in letter order, else the main ones
  const showCols = mapped ? Object.entries(columns).sort((a, b) => idx(a[1]) - idx(b[1])).map(([k]) => k) : DEFAULT_COLS;
  const required = new Set(fields.filter((f) => f.required).map((f) => f.key));

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Import Bookings</h1>
          <p className="page-sub">Account bookings from an Excel file. Complete rows are booked at once; rows with a detail missing or an amount that does not agree wait under Import pending.</p>
        </div>
        <Link href="/import-bookings/pending" className={`secondary-btn tool-btn${pending ? ' imp-has' : ''}`}>
          Import pending{pending !== null && <b className="imp-count">{pending}</b>}
        </Link>
      </div>

      <section className="card">
        <h2>1. Client and column format</h2>
        <div className="grid">
          <label className="field span-2"><span>Client (when the file has no Client column)</span>
            <Combobox options={parties.map((p) => p.label)} value={partyLabel} onChange={setPartyLabel} placeholder="Type the client name, or leave empty" />
          </label>
        </div>
        <p className="muted small">Tell us which Excel column has what: choose a detail, then its column letter, and press Enter. The format is kept{party ? ` for ${party.name}` : ''} for the next import.</p>
        <div className="imp-builder">
          <div className="field"><span>Detail</span>
            <HoverSelect ref={fieldRef} label="Detail" options={fieldOptions} value={pick.key} placeholder="Choose a detail" onChange={(key) => setPick((p) => ({ ...p, key }))} onEnter={() => letterRef.current?.focus()} />
          </div>
          <div className="field imp-letter"><span>Excel column</span>
            <HoverSelect ref={letterRef} label="Excel column" options={letterOptions} value={pick.letter} placeholder="A – Z" onChange={(letter) => setPick((p) => ({ ...p, letter }))} onEnter={(letter) => addColumn(letter)} />
          </div>
          <button type="button" className="primary-btn auto imp-add" onClick={() => addColumn()} disabled={!pick.key || !pick.letter}>+ Add column</button>
          <label className="field imp-start"><span>Data starts at row</span>
            <input type="number" min="1" max="1000" inputMode="numeric" value={startRow} onChange={(e) => setStartRow(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
          </label>
          {saved && formatReady && <span className="field-hint imp-saved">✓ {saved}</span>}
        </div>

        {mapped ? (
          <div className="table-scroll imp-sheet-wrap">
            <table className="imp-sheet compact">
              <thead><tr><th className="imp-rowno" />{LETTERS.slice(0, lastCol + 1).map((l) => <th key={l}>{l}</th>)}</tr></thead>
              <tbody>
                <tr>
                  <td className="imp-rowno">{startRow > 1 ? startRow - 1 : ''}</td>
                  {LETTERS.slice(0, lastCol + 1).map((l) => {
                    const k = byLetter[l];
                    return (
                      <td key={l} className={k ? 'on' : 'empty'}>
                        {k ? <><b>{label[k]}</b><button type="button" className="imp-x" aria-label={`Remove ${label[k]} from column ${l}`} onClick={() => removeColumn(k)}>×</button></> : <span className="muted">not used</span>}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">No format yet: the file then needs a header row with names like Docket No, Date, State, City, Receiver, Boxes, Weight.</p>
        )}
        {mapped && notInFormat.length > 0 && <p className="imp-missing small">Not in the format (every row will wait under Import pending for it): {notInFormat.map((f) => f.label).join(', ')}</p>}
      </section>

      <section className="card">
        <h2>2. Excel file</h2>
        <div className="grid">
          <label className="field span-2"><span>Excel file (.xlsx) *</span>
            <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
        </div>
        {checking && <p className="muted">Checking the file…</p>}
        {error && <div className="alert error" role="alert">{error}</div>}
        {result && (
          <div className="alert success" role="status">
            <b>{result.booked.length}</b> booked · <b>{result.pending.length}</b> waiting under <Link href="/import-bookings/pending">Import pending</Link> · <b>{result.skipped.length}</b> skipped (already booked).
          </div>
        )}
      </section>

      {preview && (
        <section className="card">
          <h2>3. Check and import</h2>
          <div className="imp-sum">
            <span className="imp-chip ready"><b>{count('ready')}</b> will be booked</span>
            <span className="imp-chip pending"><b>{count('pending')}</b> with details missing or not agreeing (go to Import pending)</span>
            <span className="imp-chip skip"><b>{count('skip')}</b> already booked (skipped)</span>
          </div>
          {preview.unknown.length > 0 && <p className="muted small">Columns not used: {preview.unknown.join(', ')}.</p>}
          {!preview.rows.length && <p className="muted">No rows found from row {startRow} on.</p>}
          {preview.rows.length > 0 && (
            <div className="table-scroll imp-preview">
              <table className="data-table">
                <thead><tr><th className="num">Row</th>{showCols.map((k) => <th key={k}>{mapped && `${columns[k]} · `}{labels[k] || k}</th>)}<th>Result</th></tr></thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.row} className={`imp-${r.status}`}>
                      <td className="num">{r.row}</td>
                      {showCols.map((k) => {
                        const v = k === 'client' ? r.values.client || (party && r.client) : r.values[k];
                        const red = r.status !== 'skip' && (r.missing.includes(k) || r.problems.some((p) => p.key === k) || (!v && required.has(k)));
                        return <td key={k} className={red ? 'imp-red' : undefined}>{v || (red ? 'empty' : '—')}</td>;
                      })}
                      <td><span className={`imp-state ${r.status}`}>{STATUS[r.status]}</span><RowIssues row={r} labels={labels} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="ops-save">
            <button type="button" className="primary-btn auto" onClick={submit} disabled={Boolean(saving) || !toImport}>
              {saving ? `Importing… ${saving.done} / ${saving.total}` : `Import ${toImport} row${toImport === 1 ? '' : 's'}`}
            </button>
            {count('pending') > 0 && <span className="field-hint">{count('pending')} row{count('pending') === 1 ? '' : 's'} will wait under Import pending until fixed.</span>}
          </div>
        </section>
      )}
    </RoleGate>
  );
}
