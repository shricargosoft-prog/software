'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import { From, To } from '@/components/BillDoc';
import Icon from '@/components/Icon';
import { api, formatDate, formatINR } from '@/lib/api';
import { COMPANY } from '@/lib/company';
import { amountInWords } from '@/lib/words';
import '@/components/bills.css';

// One credit note on A4, with the print button
function CreditNoteDoc() {
  const { id } = useParams();
  const [note, setNote] = useState(null);
  const [error, setError] = useState('');
  const [stamp, setStamp] = useState(false);

  useEffect(() => {
    api(`/credit-notes/${id}`).then((r) => setNote(r.note)).catch((e) => setError(e.message));
  }, [id]);

  function print() {
    const before = document.title;
    document.title = `${note.number} ${note.party.name}`;
    window.print();
    document.title = before;
  }

  if (error) return <div className="alert error">{error}</div>;
  if (!note) return <p className="muted">Loading…</p>;
  const d = note.docket;
  return (
    <>
      <div className="no-print bill-bar">
        <Link href="/credit-notes" className="secondary-btn tool-btn"><Icon name="left" size={16} /> All credit notes</Link>
        <label className="cn-stamp"><input type="checkbox" checked={stamp && Boolean(note.stamp)} disabled={!note.stamp} onChange={(e) => setStamp(e.target.checked)} /> Add stamp &amp; signature</label>
        <button type="button" className="primary-btn auto" autoFocus onClick={print}>Print</button>
      </div>
      <div className="bill-view">
        <article className="bill b-simple cn-doc">
          <div className="b-two"><From /><dl className="b-meta"><dt>Credit note No.</dt><dd>{note.number}</dd><dt>Date</dt><dd>{formatDate(note.date)}</dd></dl></div>
          <div className="b-title">Credit Note</div>
          <To p={note.party} label="To" />
          <table className="cn-table">
            <tbody>
              <tr><th>Reason</th><td>{note.reasonText}{note.note && <div>{note.note}</div>}</td></tr>
              {d && <tr><th>Docket No.</th><td><b>{d.number}</b> · booked {formatDate(d.date)}</td></tr>}
              {d && <tr><th>Receiver</th><td>{d.receiver}, {d.city}</td></tr>}
              {d?.invoiceAmount !== null && d?.invoiceAmount !== undefined && <tr><th>Parcel value (invoice)</th><td>{formatINR(d.invoiceAmount)}</td></tr>}
            </tbody>
          </table>
          <div className="cn-amount"><span>Amount credited to your account</span><span>{formatINR(note.amount)}</span></div>
          <p><b>{amountInWords(note.amount)}</b></p>
          <p className="cn-note">This amount is taken off our bill for the period that includes {formatDate(note.date)}.</p>
          <div className="b-sign">
            <div><span>For <b>{note.party.name}</b></span><span>Client signature &amp; stamp</span></div>
            <div className={stamp && note.stamp ? 'b-stamped' : undefined}><span>For <b>{COMPANY.name}</b></span>{stamp && note.stamp && <img src={note.stamp} alt="Stamp and signature" />}<span>Authorised signatory</span></div>
          </div>
        </article>
      </div>
    </>
  );
}

export default function Page() {
  return <RoleGate roles={['ADMIN', 'BRANCH']}><CreditNoteDoc /></RoleGate>;
}
