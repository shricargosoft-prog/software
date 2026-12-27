'use client';

import { useEffect, useRef, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { OpsHead, ScanBox, linkDone, useOpsBranch } from '@/components/OpsBits';
import { StatusChip } from '@/components/ReportBits';
import { api, apiSWR, formatDateTime, formatINR, formatNumber } from '@/lib/api';

const EMPTY = { toBranchId: '', personName: '', phone: '', vehicleNumber: '', partnerName: '', partnerLr: '', partnerCity: '', charge: '' };

// Outward manifest (to another branch), DRS (to a delivery person) and crossing (to a third-party transport that
// delivers beyond our network): scan dockets, save, print
export default function ManifestPage({ type }) {
  const isCrossing = type === 'CROSSING';
  const isDrs = type === 'DRS' || isCrossing; // both end with a POD
  const word = isCrossing ? 'crossing' : 'DRS';
  const ops = useOpsBranch();
  const { branchId, branches } = ops;
  const [form, setForm] = useState(EMPTY);
  const [list, setList] = useState([]); // scanned, newest first
  const listRef = useRef(list);
  listRef.current = list;
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null); // id of the DRS being deleted
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!branchId) return undefined;
    let live = true;
    apiSWR(`/operations/manifests?type=${type}&branchId=${branchId}`, (d) => live && setData(d)).catch((e) => live && setMsg({ type: 'error', text: e.message }));
    return () => { live = false; };
  }, [type, branchId, reload]);

  function add(docket) {
    setList((l) => (l.some((x) => x.id === docket.id) ? l : [docket, ...l]));
  }
  async function scan(text) {
    const same = (d) => d.docketNumber.toLowerCase() === text.toLowerCase();
    if (listRef.current.some(same)) return setMsg({ type: 'warn', text: `Docket ${text} is already in the list` });
    const known = data?.ready.find(same);
    try {
      add(known || (await api(`/operations/ready?branchId=${branchId}&docket=${encodeURIComponent(text)}`)).docket);
      setMsg(null);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
  }

  // "Make DRS" in the pending list: that docket is already in the list here
  useEffect(() => {
    const docket = data && ops.asked.current;
    if (!docket) return;
    linkDone(ops.asked);
    scan(docket);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const { manifest } = await api('/operations/manifests', { method: 'POST', body: JSON.stringify({ type, branchId, ...form, bookingIds: list.map((d) => d.id).reverse() }) });
      setMsg({ type: 'success', text: `${manifest.number} saved with ${manifest.count} docket${manifest.count === 1 ? '' : 's'}.`, print: manifest.id });
      setList([]);
      setForm(EMPTY);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
      setReload((r) => r + 1);
    }
  }

  async function removeDrs(m) {
    const left = m.count - m.done;
    const ok = window.confirm(
      `Delete ${m.number} (${isCrossing ? m.partnerName : m.personName}, ${m.count} docket${m.count === 1 ? '' : 's'})?\n\n${left ? `Parcels still ${isCrossing ? 'with the transport' : 'out for delivery'} go back to the godown. ` : ''}${m.done ? 'Delivered parcels stay Delivered and keep their POD. ' : ''}This cannot be undone.`,
    );
    if (!ok) return;
    setDeleting(m.id);
    try {
      const r = await api(`/operations/manifests/${m.id}`, { method: 'DELETE' });
      setMsg({ type: 'success', text: `${r.number} deleted.${r.returned ? ` ${r.returned} parcel${r.returned === 1 ? ' is' : 's are'} back in the godown.` : ''}` });
    } catch (e) {
      setMsg({ type: 'error', text: `${m.number} was not deleted: ${e.message}` });
    } finally {
      setDeleting(null);
      setReload((r) => r + 1);
    }
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const others = branches.filter((b) => b.id !== branchId);
  const waiting = (data?.ready || []).filter((d) => !list.some((x) => x.id === d.id));
  const missing = isCrossing ? !form.partnerName.trim() && 'Enter the transport name' : isDrs ? !form.personName.trim() && 'Enter the delivery person name' : !form.toBranchId && 'Select the branch to send to';
  const collect = list.reduce((s, d) => s + d.collect, 0);

  const cells = (d) => (
    <>
      <td><b>{d.docketNumber}</b></td><td>{d.receiverName}</td><td>{d.destCity}, {d.destState}</td>
      <td className="num">{d.boxes}</td><td className="num">{formatNumber(d.weight)}</td>
      {isDrs && <td className="num">{d.collect ? formatINR(d.collect) : '—'}</td>}
    </>
  );
  const heads = <><th>Docket</th><th>Receiver</th><th>To</th><th className="num">Boxes</th><th className="num">Weight (kg)</th>{isDrs && <th className="num">To Pay (collect)</th>}</>;

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <OpsHead
        {...ops}
        setBranchId={(id) => { ops.setBranchId(id); setList([]); setData(null); setForm(EMPTY); setMsg(null); }}
        title={isCrossing ? 'Crossing' : isDrs ? 'DRS (Out for Delivery)' : 'Outward'}
        sub={isCrossing ? 'Give parcels to another transport that delivers them where we do not go. Saving changes their status to Handed to delivery partner; upload the POD when they are delivered.' : isDrs ? 'Give parcels to a delivery person. Saving changes their status to Out for Delivery.' : 'Send parcels to another branch. Saving changes their status to In Transit.'}
      />
      {ops.branchError && <div className="alert error">{ops.branchError}</div>}

      <section className="card">
        <div className="grid">
          {!isDrs && (
            <label className="field"><span>Send to branch *</span>
              <select value={form.toBranchId} onChange={set('toBranchId')}>
                <option value="">Select branch</option>
                {others.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              {branches.length > 0 && !others.length && <span className="field-error">There is no other branch yet. The admin can add one in Admin → Branches.</span>}
            </label>
          )}
          {isCrossing && (
            <>
              <label className="field"><span>Transport name *</span><input type="text" maxLength={80} value={form.partnerName} onChange={set('partnerName')} placeholder="e.g. Rajkot Roadways" /></label>
              <label className="field"><span>Their LR / docket no.</span><input type="text" maxLength={60} value={form.partnerLr} onChange={set('partnerLr')} /></label>
              <label className="field"><span>Delivery up to (city)</span><input type="text" maxLength={60} value={form.partnerCity} onChange={set('partnerCity')} /></label>
              <label className="field"><span>Crossing charge (₹)</span><input type="number" min="0" step="0.01" inputMode="decimal" value={form.charge} onChange={set('charge')} placeholder="What we pay them" /></label>
            </>
          )}
          <label className="field"><span>{isCrossing ? 'Driver name' : isDrs ? 'Delivery person *' : 'Driver name'}</span><input type="text" maxLength={80} value={form.personName} onChange={set('personName')} /></label>
          <label className="field"><span>Phone</span><input type="text" inputMode="tel" maxLength={30} value={form.phone} onChange={set('phone')} /></label>
          <label className="field"><span>Vehicle number</span><input type="text" maxLength={30} value={form.vehicleNumber} onChange={set('vehicleNumber')} /></label>
        </div>
        <ScanBox onScan={scan} label="Scan docket" />
        {msg && (
          <div className={`alert ${msg.type} ops-msg`} role="status">
            {msg.text}{msg.print && <> <a href={`/manifests/${msg.print}/print`} target="_blank" rel="noreferrer">Print {isDrs ? word : 'manifest'}</a></>}
          </div>
        )}

        {list.length > 0 && (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr>{heads}<th /></tr></thead>
                <tbody>
                  {list.map((d) => (
                    <tr key={d.id}>{cells(d)}<td><button type="button" className="link-like danger" onClick={() => setList((l) => l.filter((x) => x.id !== d.id))}>Remove</button></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ops-save">
              <span><b>{list.length}</b> docket{list.length === 1 ? '' : 's'} · <b>{list.reduce((s, d) => s + d.boxes, 0)}</b> boxes{isDrs && collect > 0 && <> · collect <b>{formatINR(collect)}</b></>}</span>
              <button type="button" className="primary-btn auto" onClick={save} disabled={saving || Boolean(missing)}>{saving ? 'Saving…' : isCrossing ? 'Save Crossing' : isDrs ? 'Save DRS' : 'Save Outward'}</button>
              {missing && <span className="field-hint">{missing}</span>}
            </div>
          </>
        )}
      </section>

      <div className="ops-split">
        <section className="card">
          <h2>In this godown ({waiting.length})</h2>
          {!data && <p className="muted">Loading…</p>}
          {data && !waiting.length && <p className="muted small">No parcels waiting here.</p>}
          {waiting.length > 0 && (
            <div className="table-scroll ops-waiting">
              <table className="data-table">
                <thead><tr><th>Docket</th><th>To</th><th className="num">Boxes · kg</th>{isDrs && !isCrossing && <th className="num">Collect</th>}<th>Status</th><th /></tr></thead>
                <tbody>
                  {waiting.map((d) => (
                    <tr key={d.id}>
                      <td><b>{d.docketNumber}</b><div className="cell-sub">{d.receiverName}</div></td>
                      <td>{d.destCity}, {d.destState}</td>
                      <td className="num">{d.boxes} · {formatNumber(d.weight)}</td>
                      {isDrs && !isCrossing && <td className="num">{d.collect ? formatINR(d.collect) : '—'}</td>}
                      <td><StatusChip status={d.status} /></td>
                      <td><button type="button" className="link-like" aria-label={`Add ${d.docketNumber}`} onClick={() => { add(d); setMsg(null); }}>+ Add</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <h2>{isCrossing ? 'Last crossings' : isDrs ? 'Last DRS' : 'Last outward manifests'}</h2>
          {!data && <p className="muted">Loading…</p>}
          {data && !data.manifests.length && <p className="muted small">{isCrossing ? 'No crossing made yet.' : isDrs ? 'No DRS made yet.' : 'No outward manifest made yet.'}</p>}
          {data?.manifests.length > 0 && (
            <div className="table-scroll ops-waiting">
              <table className="data-table">
                <thead><tr><th>Number</th><th>{isCrossing ? 'Transport' : isDrs ? 'Delivery person' : 'To branch'}</th>{isCrossing && <th className="num">Charge</th>}<th className="num">{isDrs ? 'Delivered' : 'Received'}</th><th /></tr></thead>
                <tbody>
                  {data.manifests.map((m) => (
                    <tr key={m.id}>
                      <td><b>{m.number}</b><div className="cell-sub">{formatDateTime(m.createdAt)}</div></td>
                      <td>
                        {isCrossing ? m.partnerName : isDrs ? m.personName : m.toBranch?.name}
                        <div className="cell-sub">{(isCrossing ? [m.partnerLr && `LR ${m.partnerLr}`, m.partnerCity && `up to ${m.partnerCity}`] : [m.vehicleNumber]).filter(Boolean).join(' · ') || '—'}</div>
                      </td>
                      {isCrossing && <td className="num">{m.charge === null ? '—' : formatINR(m.charge)}</td>}
                      <td className="num">{m.done} / {m.count}</td>
                      <td>
                        <div className="ops-acts">
                          <a href={`/manifests/${m.id}/print`} target="_blank" rel="noreferrer"><Icon name="download" size={14} /> Print</a>
                          {isDrs && (
                            <button type="button" className="delete-btn" aria-label={`Delete ${m.number}`} disabled={deleting !== null} onClick={() => removeDrs(m)}>
                              <Icon name="trash" size={15} /> {deleting === m.id ? 'Deleting…' : 'Delete'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </RoleGate>
  );
}
