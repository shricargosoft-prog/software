'use client';

import { useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import { OpsHead, ScanBox, useOpsBranch } from '@/components/OpsBits';
import { api, apiSWR, formatDateTime } from '@/lib/api';

// Receiving branch: every scan receives one parcel at once; what did not arrive stays marked Missing
export default function InwardPage() {
  const ops = useOpsBranch();
  const { branchId } = ops;
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!branchId) return undefined;
    let live = true;
    apiSWR(`/operations/incoming?branchId=${branchId}`, (d) => live && setData(d)).catch((e) => live && setMsg({ type: 'error', text: e.message }));
    return () => { live = false; };
  }, [branchId, reload]);

  async function scan(docket) {
    try {
      const r = await api('/operations/inward', { method: 'POST', body: JSON.stringify({ branchId, docket }) });
      setMsg(r.extra
        ? { type: 'warn', text: `⚠ Docket ${r.docket.docketNumber} received, but it was meant for ${r.meantFor}. Send it on with Outward.` }
        : { type: 'success', text: `✓ Docket ${r.docket.docketNumber} received (${r.docket.boxes} box${r.docket.boxes === 1 ? '' : 'es'}, ${r.docket.destCity})` });
      setReload((n) => n + 1);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
  }

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <OpsHead {...ops} setBranchId={(id) => { ops.setBranchId(id); setData(null); setMsg(null); }} title="Inward" sub="Scan the parcels that reached this branch. Each scan changes the status to Reached at Godown." />
      {ops.branchError && <div className="alert error">{ops.branchError}</div>}
      <section className="card">
        <ScanBox onScan={scan} label="Scan received docket" />
        {msg && <div className={`alert ${msg.type} ops-msg`} role="status">{msg.text}</div>}
      </section>

      {!data && <p className="muted">Loading…</p>}
      {data && !data.manifests.length && <section className="card"><p className="muted">Nothing is on the way to this branch.</p></section>}
      {data?.manifests.map((m) => {
        const missing = m.items.filter((i) => !i.receivedAt).length;
        return (
          <section key={m.id} className="card">
            <div className="ops-manifest">
              <h2>{m.number} · from {m.branch.name}</h2>
              <span className={missing ? 'neg' : 'pos'}><b>{m.items.length - missing} / {m.items.length}</b> received{missing > 0 && ` · ${missing} missing`}</span>
            </div>
            <p className="muted small">Sent {formatDateTime(m.createdAt)}{m.vehicleNumber && ` · ${m.vehicleNumber}`}{m.personName && ` · ${m.personName}`}</p>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Docket</th><th>Receiver</th><th>To</th><th className="num">Boxes</th><th>Received</th><th /></tr></thead>
                <tbody>
                  {m.items.map((i) => (
                    <tr key={i.id} className={i.receivedAt ? undefined : 'row-missing'}>
                      <td><b>{i.docketNumber}</b></td><td>{i.receiverName}</td><td>{i.destCity}, {i.destState}</td><td className="num">{i.boxes}</td>
                      <td>{!i.receivedAt ? <span className="chip chip-cancelled">Missing</span> : i.elsewhere ? 'At another branch' : formatDateTime(i.receivedAt)}</td>
                      <td>{!i.receivedAt && <button type="button" className="link-like" onClick={() => scan(i.docketNumber)}>Receive</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {data?.extra.length > 0 && (
        <section className="card">
          <h2>Extra: meant for another branch</h2>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Docket</th><th>Manifest</th><th>Meant for</th><th>Received</th></tr></thead>
              <tbody>{data.extra.map((i) => <tr key={`${i.id}-${i.number}`} className="row-extra"><td><b>{i.docketNumber}</b></td><td>{i.number}</td><td>{i.meantFor}</td><td>{formatDateTime(i.receivedAt)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
    </RoleGate>
  );
}
