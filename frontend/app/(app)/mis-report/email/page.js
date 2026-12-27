'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Combobox from '@/components/Combobox';
import EmailInput, { addEmails } from '@/components/EmailInput';
import Icon from '@/components/Icon';
import { api } from '@/lib/api';
import { misOptions } from '@/lib/parties';

const RESULT = {
  sent: (r) => `✓ Sent to ${r.party} (${r.dockets} docket${r.dockets === 1 ? '' : 's'})`,
  empty: (r) => `Not sent: ${r.party} has no bookings in these dates`,
  unknown: () => 'Not sent: no client has this email ID. Add it on the Clients page, or use the box above',
  failed: (r) => `Not sent: the email to ${r.party} failed. Please try again`,
};
const TEST_NOTE = ' (Test mode: email is not set up, so it was only printed in the server terminal.)';
const NONE = { list: [], draft: '' };

// Includes the address still being typed. Returns null when that is not a valid address.
function collect({ list, draft }) {
  const r = addEmails(list, draft);
  return r.bad.length ? null : r.list;
}

function MisEmail() {
  const { user } = useAuth();
  const params = useSearchParams();
  const [names, setNames] = useState({ clients: [], senders: [], mailReady: true });
  const [from, setFrom] = useState(params.get('from') || '');
  const [to, setTo] = useState(params.get('to') || '');
  const [emails, setEmails] = useState(NONE);
  const [cc, setCc] = useState(NONE);
  const [label, setLabel] = useState('');
  const [many, setMany] = useState(NONE);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [manyMsg, setManyMsg] = useState(null);

  const options = useMemo(() => misOptions(names, user.role === 'ADMIN'), [names, user.role]);
  const party = options.find((o) => o.label === label) || null;
  const badDates = Boolean(from && to && from > to);
  const clientEmails = useMemo(() => [...new Set(names.clients.filter((c) => c.isActive).flatMap((c) => [c.email, ...(c.extraEmails || [])]).filter(Boolean))], [names]);
  const noEmail = names.clients.filter((c) => c.isActive && !c.email).length;

  function pickParty(option) {
    setLabel(option?.label || '');
    // Put in all the client's saved emails and take out the previous client's, so a report never goes to the wrong party
    const saved = option?.emails || [];
    const before = party?.emails || [];
    setEmails((v) => ({ list: [...new Set([...saved, ...v.list.filter((m) => !before.includes(m))])], draft: v.draft }));
  }

  useEffect(() => {
    api('/mis/parties').then((r) => {
      setNames(r);
      const id = Number(params.get('partyId'));
      const sender = params.get('sender')?.toLowerCase();
      pickParty(misOptions(r, user.role === 'ADMIN').find((o) => (id ? o.partyId === id : sender && o.sender?.toLowerCase() === sender)));
    }).catch((e) => setMsg({ type: 'error', text: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function post(path, body) {
    return api(path, { method: 'POST', body: JSON.stringify({ ...body, from, to }) });
  }

  async function sendOne(e) {
    e.preventDefault();
    const list = collect(emails);
    const ccList = collect(cc);
    const problem = !list || !ccList ? 'Please correct the email ID' : !list.length ? 'Enter at least one email ID' : !party ? 'Select the party' : '';
    if (problem) return setMsg({ type: 'error', text: problem });
    setBusy('one');
    setMsg(null);
    try {
      const r = await post('/mis/email', { emails: list, cc: ccList, partyId: party.partyId, sender: party.sender });
      setMsg({ type: 'success', text: `MIS report of ${r.party} (${r.dockets} docket${r.dockets === 1 ? '' : 's'}) sent to ${[...list, ...ccList].join(', ')}.${r.printed ? TEST_NOTE : ''}` });
      setEmails(NONE);
      setCc(NONE);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy('');
    }
  }

  async function sendMany(e) {
    e.preventDefault();
    const list = collect(many);
    if (!list?.length) return setManyMsg({ error: list ? 'Enter at least one party email' : 'Please correct the email ID' });
    setBusy('many');
    setManyMsg(null);
    try {
      const r = await post('/mis/email-clients', { emails: list });
      setManyMsg(r);
      // keep only the ones that did not go out
      setMany({ list: list.filter((m) => r.results.some((x) => x.email === m && x.result !== 'sent')), draft: '' });
    } catch (err) {
      setManyMsg({ error: err.message });
    } finally {
      setBusy('');
    }
  }

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="narrow-page">
        <Link href="/mis-report" className="back-link"><Icon name="left" size={14} /> MIS Report</Link>
        <h1 className="page-title">Email MIS Report</h1>
        {!names.mailReady && <div className="alert warn">Email is not set up on the server yet (SMTP), so reports cannot reach customers. You can still download the Excel file.</div>}

        <section className="card">
          <h2>Dates</h2>
          <div className="mis-dates plain">
            <label className="field"><span>From date</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field"><span>To date</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
          {badDates ? <span className="field-error">From date is after To date</span> : <span className="field-help">Leave empty for all dates. Used for both boxes below.</span>}
        </section>

        <form className="card mis-mail" onSubmit={sendOne} noValidate>
          <h2>Send one party&apos;s report</h2>
          <div className="field">
            <label htmlFor="mail-to">Email ID</label>
            <EmailInput id="mail-to" value={emails.list} draft={emails.draft} onChange={(list, draft) => setEmails({ list, draft })} placeholder="name@company.com (you can add several)" />
          </div>
          <div className="field">
            <label htmlFor="mail-cc">CC (optional)</label>
            <EmailInput id="mail-cc" value={cc.list} draft={cc.draft} onChange={(list, draft) => setCc({ list, draft })} placeholder="Copy to these email IDs" />
          </div>
          <div className="field">
            <label htmlFor="mail-party">Party (whose MIS report)</label>
            <Combobox id="mail-party" options={options.map((o) => o.label)} value={label} placeholder="Type to search party" onChange={(v) => pickParty(options.find((o) => o.label === v))} />
          </div>
          {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
          <button type="submit" className="primary-btn auto" disabled={Boolean(busy) || badDates}>{busy === 'one' ? 'Sending…' : 'Send'}</button>
        </form>

        <form className="card mis-mail" onSubmit={sendMany} noValidate>
          <h2>Send to many parties</h2>
          <p className="muted small">Write only the party emails. Each party automatically gets its own MIS report, never another party&apos;s.</p>
          <div className="field">
            <label htmlFor="mail-many">Party emails</label>
            <EmailInput id="mail-many" value={many.list} draft={many.draft} suggestions={clientEmails} onChange={(list, draft) => setMany({ list, draft })} placeholder="Type or pick party emails" />
            <span className="field-help">
              The email must be saved on the Clients page.{noEmail > 0 && ` ${noEmail} client${noEmail === 1 ? ' has' : 's have'} no email yet.`}{' '}
              {clientEmails.length > 0 && <button type="button" className="link-like" onClick={() => setMany({ list: clientEmails, draft: '' })}>Add all {clientEmails.length}</button>}
            </span>
          </div>
          {manyMsg?.error && <div className="alert error" role="status">{manyMsg.error}</div>}
          {manyMsg?.results && (
            <ul className="mail-results" role="status">
              {manyMsg.results.map((r, i) => <li key={i} className={r.result === 'sent' ? 'pos' : 'neg'}><b>{r.email}</b> {RESULT[r.result](r)}</li>)}
              {manyMsg.printed && <li className="muted">{TEST_NOTE}</li>}
            </ul>
          )}
          <button type="submit" className="primary-btn auto" disabled={Boolean(busy) || badDates}>{busy === 'many' ? 'Sending…' : many.list.length > 1 ? `Send to ${many.list.length} parties` : 'Send'}</button>
        </form>
      </div>
    </RoleGate>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <MisEmail />
    </Suspense>
  );
}
