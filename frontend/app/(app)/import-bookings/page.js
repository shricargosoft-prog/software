'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Combobox from '@/components/Combobox';
import Icon from '@/components/Icon';
import { RowIssues } from '@/components/ImportBits';
import { api, apiSWR, downloadFile } from '@/lib/api';
import { partyLabels } from '@/lib/parties';

const PART = 50; // rows sent to the server at a time
const STATUS = { ready: 'Will be booked', pending: 'Goes to Import pending', skip: 'Already booked: skipped' };

// Bookings → Import Bookings: account bookings from an Excel file
export default function ImportBookingsPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const [parties, setParties] = useState([]);
  const [partyLabel, setPartyLabel] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(null); // { done, total }
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    apiSWR('/parties?active=1', (d) => setParties(partyLabels(d.parties, isAdmin))).catch(() => {});
  }, [isAdmin]);
  useEffect(() => {
    apiSWR('/imports/pending', (d) => setPending(d.rows.length)).catch(() => {});
  }, [result]);

  const party = parties.find((p) => p.label === partyLabel) || null;

  // file chosen, or the client changed: check every row again (nothing is saved)
  useEffect(() => {
    if (!file) return undefined;
    let live = true;
    setChecking(true);
    setError('');
    setResult(null);
    api(`/imports/preview${party ? `?partyId=${party.id}` : ''}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file })
      .then((d) => live && setPreview(d))
      .catch((e) => { if (live) { setPreview(null); setError(e.message); } })
      .finally(() => live && setChecking(false));
    return () => { live = false; };
  }, [file, party?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function template() {
    setError('');
    try {
      await downloadFile('/api/imports/template', 'Import-Bookings-Template.xlsx');
    } catch (e) {
      setError(e.message);
    }
  }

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
  const labels = preview?.labels || {};
  const toImport = count('ready') + count('pending');

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Import Bookings</h1>
          <p className="page-sub">Account bookings from an Excel file. Complete rows are booked at once; rows with a detail missing wait under Import pending until you fill them in.</p>
        </div>
        <Link href="/import-bookings/pending" className={`secondary-btn tool-btn${pending ? ' imp-has' : ''}`}>
          Import pending{pending !== null && <b className="imp-count">{pending}</b>}
        </Link>
      </div>

      <section className="card">
        <h2>1. Excel file</h2>
        <p className="muted small">Use our template, or your own file with a header row (Docket No, Date, Client, State, City, Receiver, Boxes, Weight…). Other column names like AWB No., Consignee or Pcs are understood too.</p>
        <div className="imp-step">
          <button type="button" className="secondary-btn tool-btn" onClick={template}><Icon name="download" size={16} /> Download template</button>
        </div>
        <div className="grid">
          <label className="field span-2"><span>Client (when the file has no Client column)</span>
            <Combobox options={parties.map((p) => p.label)} value={partyLabel} onChange={setPartyLabel} placeholder="Type the client name, or leave empty" />
          </label>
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
          <h2>2. Check and import</h2>
          <div className="imp-sum">
            <span className="imp-chip ready"><b>{count('ready')}</b> will be booked</span>
            <span className="imp-chip pending"><b>{count('pending')}</b> with details missing (go to Import pending)</span>
            <span className="imp-chip skip"><b>{count('skip')}</b> already booked (skipped)</span>
          </div>
          {preview.unknown.length > 0 && <p className="muted small">Columns not used: {preview.unknown.join(', ')}.</p>}
          {!preview.rows.length && <p className="muted">The file has no rows under the header.</p>}
          {preview.rows.length > 0 && (
            <div className="table-scroll imp-preview">
              <table className="data-table">
                <thead><tr><th className="num">Row</th><th>Docket</th><th>Client</th><th>To</th><th>Receiver</th><th className="num">Boxes</th><th className="num">Weight</th><th>Result</th></tr></thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.row} className={`imp-${r.status}`}>
                      <td className="num">{r.row}</td>
                      <td><b>{r.values.docketNumber || '—'}</b></td>
                      <td>{r.client || r.values.client || '—'}</td>
                      <td>{[r.values.destCity, r.values.destState].filter(Boolean).join(', ') || '—'}</td>
                      <td>{r.values.receiverName || '—'}</td>
                      <td className="num">{r.values.totalBoxes || '—'}</td>
                      <td className="num">{r.values.actualWeight || '—'}</td>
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
            {count('pending') > 0 && <span className="field-hint">{count('pending')} row{count('pending') === 1 ? '' : 's'} will wait under Import pending until the missing details are filled in.</span>}
          </div>
        </section>
      )}
    </RoleGate>
  );
}
