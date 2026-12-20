'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, formatDateTime, formatINR, formatNumber } from '@/lib/api';
import { COMPANY } from '@/lib/company';

// Printed outward manifest, or DRS with a signature column
export default function PrintManifest() {
  const { id } = useParams();
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/operations/manifests/${id}`).then((r) => setM(r.manifest)).catch((e) => setError(e.message));
  }, [id]);
  if (error) return <div className="alert error">{error}</div>;
  if (!m) return <p>Loading…</p>;

  const isDrs = m.type === 'DRS';
  const sum = (k) => m.items.reduce((s, i) => s + i[k], 0);
  return (
    <div className="docket manifest">
      <div className="no-print docket-actions"><button type="button" className="primary-btn" onClick={() => window.print()} autoFocus>Print</button></div>
      <div className="docket-head">
        <div>
          <h1>{COMPANY.name}</h1>
          <div className="muted">{isDrs ? 'Delivery Run Sheet (DRS)' : 'Outward Manifest'}</div>
          <div><b>{m.branch.name}</b>{m.toBranch && <> → <b>{m.toBranch.name}</b> ({m.toBranch.city}, {m.toBranch.state})</>}</div>
          <div className="small">{[m.personName && `${isDrs ? 'Delivery person' : 'Driver'}: ${m.personName}`, m.phone, m.vehicleNumber && `Vehicle: ${m.vehicleNumber}`].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="docket-no"><b>{m.number}</b><span>{formatDateTime(m.createdAt)}</span></div>
      </div>
      <table className="docket-table">
        <thead><tr><th>Sr.</th><th>Docket</th><th>Receiver</th><th>To</th><th>Boxes</th><th>Weight (kg)</th>{isDrs && <><th>To Pay (collect)</th><th className="sign">Name, sign &amp; stamp</th></>}</tr></thead>
        <tbody>
          {m.items.map((i, n) => (
            <tr key={i.id}><td>{n + 1}</td><td><b>{i.docketNumber}</b></td><td>{i.receiverName}</td><td>{i.destCity}, {i.destState}</td><td>{i.boxes}</td><td>{formatNumber(i.weight)}</td>{isDrs && <><td>{i.collect ? formatINR(i.collect) : '—'}</td><td className="sign" /></>}</tr>
          ))}
          <tr className="grand"><th colSpan={4}>Total: {m.items.length} docket{m.items.length === 1 ? '' : 's'}</th><td>{sum('boxes')}</td><td>{formatNumber(sum('weight'))}</td>{isDrs && <><td>{formatINR(sum('collect'))}</td><td /></>}</tr>
        </tbody>
      </table>
      <div className="manifest-signs"><span>{isDrs ? 'Delivery person signature' : 'Driver signature'}</span><span>{isDrs ? 'Branch signature' : 'Received by (branch)'}</span></div>
    </div>
  );
}
