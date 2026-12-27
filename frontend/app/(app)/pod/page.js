'use client';

import { useEffect, useRef, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { OpsHead, ScanBox, linkDone, useOpsBranch } from '@/components/OpsBits';
import { api, apiSWR, formatDateTime, formatINR } from '@/lib/api';
import { smallJpeg } from '@/lib/photo';

// Parcels out for delivery: upload the POD photo (= Delivered) or mark the attempt as failed
export default function PodPage() {
  const ops = useOpsBranch();
  const { branchId } = ops;
  const [data, setData] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [msg, setMsg] = useState(null);
  const [reload, setReload] = useState(0);
  const [deleting, setDeleting] = useState(null); // id of the docket whose POD is being deleted

  useEffect(() => {
    if (!branchId) return undefined;
    let live = true;
    apiSWR(`/operations/out-for-delivery?branchId=${branchId}`, (d) => live && setData(d)).catch((e) => live && setMsg({ type: 'error', text: e.message }));
    return () => { live = false; };
  }, [branchId, reload]);

  // "Upload POD" in the pending list: that docket is already open here
  useEffect(() => {
    const d = ops.asked.current && data?.dockets.find((x) => x.docketNumber === ops.asked.current);
    if (!d) return;
    linkDone(ops.asked);
    setOpenId(d.id);
  }, [data, ops.asked]);

  function scan(text) {
    const d = data?.dockets.find((x) => x.docketNumber.toLowerCase() === text.toLowerCase());
    setMsg(d ? null : { type: 'error', text: `Docket ${text} is not out for delivery from this branch. Make its DRS or crossing first.` });
    setOpenId(d?.id ?? null);
  }
  function done(text) {
    setMsg({ type: 'success', text });
    setOpenId(null);
    setReload((n) => n + 1);
  }

  async function changePhoto(docket, file) {
    if (!file) return;
    try {
      const blob = await smallJpeg(file);
      await sendPod(docket.id, blob);
      done(`✓ POD photo of docket ${docket.docketNumber} changed.`);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
  }

  async function removePod(d) {
    if (!window.confirm(`Delete the POD of docket ${d.docketNumber} (${d.receiverName})?\n\nThe photo is removed and the docket goes back to Out for delivery (or to the crossing transport), so you can upload the right POD. If its DRS or crossing is deleted, it goes back to the godown. The photo cannot be brought back.`)) return;
    setDeleting(d.id);
    try {
      const r = await api(`/operations/pod/${d.id}`, { method: 'DELETE' });
      done(`POD of docket ${d.docketNumber} deleted. ${r.status === 'OUT_FOR_DELIVERY' ? 'It is out for delivery again.' : r.status === 'CROSSING' ? 'It is with the crossing transport again.' : 'It is back in the godown: you can put it on a new DRS.'}`);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
      setReload((n) => n + 1);
    } finally {
      setDeleting(null);
    }
  }

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <OpsHead {...ops} setBranchId={(id) => { ops.setBranchId(id); setData(null); setOpenId(null); setMsg(null); }} title="POD Upload" sub="Uploading the POD photo changes the status to Delivered." />
      {ops.branchError && <div className="alert error">{ops.branchError}</div>}
      <section className="card">
        <ScanBox onScan={scan} label="Scan docket" />
        {msg && <div className={`alert ${msg.type} ops-msg`} role="status">{msg.text}</div>}
      </section>
      <section className="card">
        <h2>Out for delivery ({data?.dockets.length ?? '…'})</h2>
        {data && !data.dockets.length && <p className="muted">No parcels are out for delivery.</p>}
        <ul className="pod-list">
          {data?.dockets.map((d) => (
            <li key={d.id}>
              <div className="pod-row">
                <div>
                  <b>{d.docketNumber}</b> · {d.receiverName}
                  <div className="cell-sub">{d.destCity}, {d.destState} · {d.boxes} box{d.boxes === 1 ? '' : 'es'}{d.drs && ` · ${d.drs} · ${d.personName}`}{d.partnerLr && ` · LR ${d.partnerLr}`}{d.collect > 0 && <> · <b className="neg">Collect {formatINR(d.collect)}</b></>}</div>
                </div>
                <button type="button" className="secondary-btn tool-btn" aria-expanded={openId === d.id} onClick={() => setOpenId(openId === d.id ? null : d.id)}>{openId === d.id ? 'Close' : 'Update'}</button>
              </div>
              {openId === d.id && <Finish docket={d} reasons={data.reasons} onDone={done} />}
            </li>
          ))}
        </ul>
      </section>
      {data?.delivered.length > 0 && (
        <section className="card">
          <h2>Last delivered</h2>
          <ul className="pod-list">
            {data.delivered.map((d) => (
              <li key={d.id} className="pod-row">
                <div><b>{d.docketNumber}</b> · {d.receiverName}<div className="cell-sub">{formatDateTime(d.podAt)}{d.receivedBy && ` · received by ${d.receivedBy}`}</div></div>
                <div className="pod-links">
                  <a href={`/api/operations/pod/${d.id}`} target="_blank" rel="noreferrer">View POD</a>
                  <label className="link-like pod-pick">Change photo<input type="file" accept="image/*" className="sr-only" onChange={(e) => { changePhoto(d, e.target.files?.[0]); e.target.value = ''; }} /></label>
                  <button type="button" className="delete-btn" aria-label={`Delete POD of docket ${d.docketNumber}`} disabled={deleting !== null} onClick={() => removePod(d)}>
                    <Icon name="trash" size={15} /> {deleting === d.id ? 'Deleting…' : 'Delete'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </RoleGate>
  );
}

// The photo itself is the request body
const sendPod = (id, blob, receivedBy = '') =>
  api(`/operations/pod/${id}?receivedBy=${encodeURIComponent(receivedBy)}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob });

function Finish({ docket, reasons, onDone }) {
  const [photo, setPhoto] = useState(null); // { blob, url }
  const [receivedBy, setReceivedBy] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef(null);

  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' }); // no return: newer browsers give back a Promise here
  }, []);
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  async function choose(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // the same file can be chosen again
    if (!file) return;
    setError('');
    try {
      const blob = await smallJpeg(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(err.message);
    }
  }
  async function run(fn, text) {
    setBusy(true);
    setError('');
    try {
      await fn();
      onDone(text);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  const deliver = () => run(
    () => sendPod(docket.id, photo.blob, receivedBy),
    `✓ Docket ${docket.docketNumber} is Delivered. POD saved.`,
  );
  const fail = () => run(
    () => api(`/operations/failed/${docket.id}`, { method: 'POST', body: JSON.stringify({ reason }) }),
    `Docket ${docket.docketNumber}: delivery attempt failed (${reason}). It is back in the godown for the next DRS.`,
  );

  return (
    <div className="pod-form" ref={box}>
      <div>
        <h3>Delivered</h3>
        <label className="secondary-btn pod-pick"><Icon name="camera" size={16} /> {photo ? 'Change photo' : 'Take / choose POD photo'}<input type="file" accept="image/*" className="sr-only" onChange={choose} disabled={busy} /></label>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo && <img src={photo.url} alt={`POD of docket ${docket.docketNumber}`} />}
        <label className="field"><span>Received by (optional)</span><input type="text" maxLength={80} value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} /></label>
        <button type="button" className="primary-btn auto" disabled={!photo || busy} onClick={deliver}>{busy ? 'Saving…' : 'Upload POD = Delivered'}</button>
      </div>
      <div>
        <h3>Not delivered</h3>
        <label className="field"><span>Reason</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Select reason</option>{reasons.map((r) => <option key={r}>{r}</option>)}</select>
        </label>
        <button type="button" className="secondary-btn" disabled={!reason || busy} onClick={fail}>Delivery failed</button>
      </div>
      {error && <div className="alert error" role="status">{error}</div>}
    </div>
  );
}
