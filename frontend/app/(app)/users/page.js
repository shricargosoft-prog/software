'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import { api } from '@/lib/api';

const EMPTY = { type: 'BRANCH', branchId: '', partyId: '', partyName: '', username: '', email: '', password: '' };

function AddLogin({ branches, parties, onAdded }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const isBranch = form.type === 'BRANCH';
  const choices = branches.filter((b) => b.isActive && (!isBranch || !b.login));
  const freeClients = parties.filter((p) => p.isActive && !p.login);
  const newClient = !isBranch && !form.partyId;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const body = { ...form };
      if (body.partyId) {
        delete body.partyName;
        delete body.branchId;
      } else delete body.partyId;
      const { user } = await api('/users', { method: 'POST', body: JSON.stringify(body) });
      setForm({ ...EMPTY, type: form.type });
      setErrors({});
      setMsg({ type: 'success', text: `Login "${user.username}" created. Share the login ID and password; they must change the password after logging in.` });
      onAdded();
    } catch (err) {
      setErrors(err.fields || {});
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const err = (k) => errors[k] && <span className="field-error">{errors[k]}</span>;

  return (
    <section className="card">
      <h2>Create login</h2>
      <div className="seg" role="radiogroup" aria-label="Login type">
        {[['BRANCH', '🏢 Branch login'], ['PARTY', '🧾 Client login']].map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={form.type === v} className={form.type === v ? 'on' : ''} onClick={() => { setForm({ ...form, type: v, branchId: '', partyId: '' }); setErrors({}); }}>
            {label}
          </button>
        ))}
      </div>
      <p className="muted small">
        {isBranch ? 'One login per branch. The branch sees only its own bookings.' : 'Pick an existing client, or type a new client name. The client sees only its own shipments and bills.'}
      </p>
      <form onSubmit={submit} className="grid">
        {!isBranch && (
          <label className="field"><span>Client *</span>
            <select className={errors.partyId ? 'invalid' : undefined} value={form.partyId} onChange={set('partyId')}>
              <option value="">+ New client (type the name)</option>
              {freeClients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.branch.code})</option>)}
            </select>
            {err('partyId')}
          </label>
        )}
        {newClient && (
          <label className="field"><span>Client name *</span>
            <input required className={errors.partyName ? 'invalid' : undefined} value={form.partyName} onChange={set('partyName')} placeholder="e.g. Patel Traders" />
            {err('partyName')}
          </label>
        )}
        {(isBranch || newClient) && <label className="field"><span>{isBranch ? 'Branch *' : 'Client of branch *'}</span>
          <select required className={errors.branchId ? 'invalid' : undefined} value={form.branchId} onChange={set('branchId')}>
            <option value="">Select…</option>
            {choices.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
          </select>
          {err('branchId')}
          {isBranch && choices.length === 0 && <span className="muted small">All branches have a login. <Link href="/branches">Add a branch</Link></span>}
        </label>}
        <label className="field"><span>Login ID *</span>
          <input required autoCapitalize="none" className={errors.username ? 'invalid' : undefined} value={form.username} onChange={set('username')} placeholder={isBranch ? 'e.g. surat' : 'e.g. pateltraders'} />
          {err('username')}
        </label>
        <label className="field"><span>Email (for password reset)</span>
          <input type="email" className={errors.email ? 'invalid' : undefined} value={form.email} onChange={set('email')} />
          {err('email')}
        </label>
        <label className="field"><span>Temporary password * (min 8)</span>
          <input type="text" autoComplete="new-password" minLength={8} required className={errors.password ? 'invalid' : undefined} value={form.password} onChange={set('password')} />
          {err('password')}
        </label>
        <div className="field end"><button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Creating…' : 'Create login'}</button></div>
      </form>
      {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
    </section>
  );
}

function LoginRow({ u, isMe, onChanged, onError }) {
  const [newPw, setNewPw] = useState(null); // null = hidden
  const [note, setNote] = useState('');

  async function call(path, method, data) {
    try {
      await api(path, { method, body: data ? JSON.stringify(data) : undefined });
      onChanged();
      return true;
    } catch (err) {
      onError(err.message);
      return false;
    }
  }

  const belongsTo = u.role === 'BRANCH' ? u.branch?.name : u.role === 'PARTY' ? `${u.party?.name} · ${u.party?.branch?.name}` : 'Main admin';

  return (
    <tr className={u.isActive ? undefined : 'inactive'}>
      <td><b>{u.username}</b>{isMe && <span className="muted"> (you)</span>}</td>
      <td>{belongsTo}</td>
      <td>{u.email || <span className="muted">—</span>}</td>
      <td>{u.isActive ? 'Active' : 'Blocked'}{u.isDefaultPassword && <> <span className="badge topay" title="Must change password">TEMP PW</span></>}</td>
      <td>{u.passkeyCount ? `✔ ${u.passkeyCount}` : '—'}</td>
      <td>{u.sessionCount}</td>
      <td className="row-actions">
        {newPw === null ? (
          <>
            {!isMe && <button type="button" className="link-like" onClick={() => setNewPw('')}>Set password</button>}
            {!isMe && u.sessionCount > 0 && (
              <button type="button" className="link-like" onClick={async () => { if (await call(`/users/${u.id}/logout`, 'POST')) setNote('Logged out'); }}>Log out</button>
            )}
            {u.role !== 'ADMIN' && (
              <button
                type="button"
                className={`link-like ${u.isActive ? 'danger' : ''}`}
                onClick={() => (u.isActive && !window.confirm(`Block ${u.username}? They are logged out right away.`) ? null : call(`/users/${u.id}`, 'PATCH', { isActive: !u.isActive }))}
              >
                {u.isActive ? 'Block' : 'Unblock'}
              </button>
            )}
            {isMe && <Link href="/account">My Account</Link>}
            {note && <span className="muted small">{note}</span>}
          </>
        ) : (
          <form
            className="row-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await call(`/users/${u.id}`, 'PATCH', { password: newPw })) setNewPw(null);
            }}
          >
            <input type="text" autoComplete="new-password" placeholder="New temporary password" minLength={8} required autoFocus value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            <button type="submit" className="secondary-btn">Save</button>
            <button type="button" className="link-like" onClick={() => setNewPw(null)}>Cancel</button>
          </form>
        )}
      </td>
    </tr>
  );
}

function LoginTable({ title, rows, me, onChanged, onError, empty }) {
  return (
    <section className="card">
      <h2>{title} <span className="muted small">({rows.length})</span></h2>
      {rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Login ID</th><th>Belongs to</th><th>Email</th><th>Status</th><th>Touch ID</th><th>Devices</th><th /></tr></thead>
            <tbody>
              {rows.map((u) => <LoginRow key={u.id} u={u} isMe={u.id === me} onChanged={onChanged} onError={onError} />)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function LoginsPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [parties, setParties] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    return Promise.all([api('/users'), api('/branches'), api('/parties')])
      .then(([u, b, p]) => {
        setUsers(u.users);
        setBranches(b.branches);
        setParties(p.parties);
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (user.role === 'ADMIN') load();
  }, [user.role, load]);

  const of = (role) => users.filter((u) => u.role === role);
  const common = { me: user.id, onChanged: load, onError: setError };

  return (
    <RoleGate roles={['ADMIN']}>
      <h1 className="page-title">Logins</h1>
      <p className="muted">Blocking a login, setting its password or pressing Log out signs it out from every device immediately.</p>
      {error && <div className="alert error" role="alert">{error}</div>}
      <AddLogin branches={branches} parties={parties} onAdded={load} />
      <LoginTable title="🛡️ Admin" rows={of('ADMIN')} empty="—" {...common} />
      <LoginTable title="🏢 Branch logins" rows={of('BRANCH')} empty="No branch logins yet." {...common} />
      <LoginTable title="🧾 Client logins" rows={of('PARTY')} empty="No client logins yet." {...common} />
    </RoleGate>
  );
}
