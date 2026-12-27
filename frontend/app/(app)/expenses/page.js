'use client';

import { useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import { EditCell, useCellEditor } from '@/components/EditCell';
import Icon from '@/components/Icon';
import { BarList } from '@/components/charts/Bars';
import { MonthPicker } from '@/components/ReportBits';
import { api, apiSWR, currentMonthLocal, downloadCSV, formatDate, formatINR, formatINRShort, monthLabel, todayLocal } from '@/lib/api';

const emptyForm = () => ({ expenseDate: todayLocal(), category: '', description: '', amount: '', branchId: '' });

export default function ExpensesPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const [month, setMonth] = useState(currentMonthLocal);
  const [filter, setFilter] = useState('');
  const [branches, setBranches] = useState([]);
  const [data, setData] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [listMsg, setListMsg] = useState(null); // changes made in the list

  useEffect(() => {
    if (isAdmin) apiSWR('/branches', (r) => setBranches(r.branches)).catch(() => {});
  }, [isAdmin]);

  useEffect(() => {
    let live = true;
    const qs = new URLSearchParams({ month, ...(filter ? { branchId: filter } : {}) });
    apiSWR(`/expenses?${qs}`, (d) => live && setData(d))
      .catch((e) => live && setMsg({ type: 'error', text: e.message }));
    return () => {
      live = false;
    };
  }, [month, filter, reload]);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors(({ [k]: _r, ...rest }) => rest);
  };

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const { expense } = await api('/expenses', { method: 'POST', body: JSON.stringify(form) });
      setMsg({ type: 'success', text: `Saved ${formatINR(expense.amount)} · ${expense.category}` });
      setForm((f) => ({ ...emptyForm(), expenseDate: f.expenseDate, branchId: f.branchId }));
      setErrors({});
      if (form.expenseDate.slice(0, 7) !== month) setMonth(form.expenseDate.slice(0, 7));
      setReload((r) => r + 1);
      document.getElementById('exp-category')?.focus();
    } catch (err) {
      setErrors(err.fields || {});
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(x) {
    if (!window.confirm(`Delete ${formatINR(x.amount)} · ${x.category}?`)) return;
    try {
      await api(`/expenses/${x.id}`, { method: 'DELETE' });
      setReload((r) => r + 1);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const err = (k) => errors[k] && <span className="field-error">{errors[k]}</span>;

  // Double-click a cell of the list to change it
  const NAMES = { expenseDate: 'Date', category: 'Category', branchId: 'Branch', description: 'Description', amount: 'Amount' };
  const valueOf = (x, k) => ({ expenseDate: x.expenseDate.slice(0, 10), branchId: x.branch ? String(x.branch.id) : '', amount: String(Number(x.amount)) })[k] ?? String(x[k] ?? '');
  const edit = useCellEditor({
    order: isAdmin ? ['expenseDate', 'category', 'branchId', 'description', 'amount'] : ['expenseDate', 'category', 'description', 'amount'],
    async save(x, key, value) {
      if (value.trim() === valueOf(x, key).trim()) return true;
      setListMsg(null);
      try {
        const { expense } = await api(`/expenses/${x.id}`, { method: 'PATCH', body: JSON.stringify({ field: key, value }) });
        setData((d) => d && { ...d, expenses: d.expenses.map((e) => (e.id === x.id ? expense : e)) });
        setListMsg({ type: 'success', text: `Expense changed: ${NAMES[key]}${key === 'amount' ? ` ${formatINR(x.amount)} → ${formatINR(expense.amount)}` : ''}` });
        setReload((r) => r + 1); // totals and the chart
        return true;
      } catch (e2) {
        setListMsg({ type: 'error', text: e2.message });
        return false;
      }
    },
  });
  const branchOptions = [['', 'Head office'], ...branches.map((b) => [String(b.id), b.name])];

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Expenses</h1>
          <p className="page-sub">Rent, salary, fuel, transport… Used for profit / loss on the dashboard.</p>
        </div>
        <div className="page-actions">
          {isAdmin && (
            <select className="toolbar-select" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show expenses of">
              <option value="">All (branches + head office)</option>
              <option value="head">Head office only</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <MonthPicker value={month} onChange={setMonth} />
        </div>
      </div>

      <section className="card">
        <h2>Add expense</h2>
        <form onSubmit={submit} className="grid" noValidate>
          <label className="field"><span>Date *</span>
            <input type="date" max={todayLocal()} className={errors.expenseDate ? 'invalid' : undefined} value={form.expenseDate} onChange={set('expenseDate')} />
            {err('expenseDate')}
          </label>
          <label className="field"><span>Category *</span>
            <input id="exp-category" list="exp-categories" autoComplete="off" placeholder="Select or type" className={errors.category ? 'invalid' : undefined} value={form.category} onChange={set('category')} />
            <datalist id="exp-categories">{(data?.categories || []).map((c) => <option key={c} value={c} />)}</datalist>
            {err('category')}
          </label>
          <label className="field"><span>Amount (₹) *</span>
            <input type="number" min="0" step="any" inputMode="decimal" className={errors.amount ? 'invalid' : undefined} value={form.amount} onChange={set('amount')} onWheel={(e) => e.currentTarget.blur()} />
            {err('amount')}
          </label>
          {isAdmin && (
            <label className="field"><span>Branch</span>
              <select className={errors.branchId ? 'invalid' : undefined} value={form.branchId} onChange={set('branchId')}>
                <option value="">Head office (company-wide)</option>
                {branches.filter((b) => b.isActive).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              {err('branchId')}
            </label>
          )}
          <label className="field span-2"><span>Description</span>
            <input value={form.description} onChange={set('description')} placeholder="e.g. December shop rent" />
            {err('description')}
          </label>
          <div className="field end"><button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Save expense'}</button></div>
        </form>
        {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
      </section>

      {data && (
        <div className="two-col wide-left">
          <section className="card">
            <div className="card-head">
              <h2>{monthLabel(month)} · {data.expenses.length} entries</h2>
              {data.expenses.length > 0 && <span className="muted small">Double-click a cell to change it</span>}
              {data.expenses.length > 0 && (
                <button
                  type="button"
                  className="secondary-btn tool-btn"
                  onClick={() => downloadCSV(`expenses-${month}.csv`, ['Date', 'Branch', 'Category', 'Description', 'Amount', 'Added by'], data.expenses.map((x) => [x.expenseDate.slice(0, 10), x.branch?.name || 'Head office', x.category, x.description, x.amount, x.createdBy?.name]))}
                >
                  <Icon name="download" size={16} /> Excel / CSV
                </button>
              )}
            </div>
            {listMsg && <div className={`alert ${listMsg.type}`} role="status">{listMsg.text}</div>}
            {data.expenses.length === 0 ? (
              <div className="empty-state"><Icon name="expenses" size={28} /><p>No expenses in {monthLabel(month)}.</p></div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Date</th><th>Category</th><th>Branch</th><th>Description</th><th className="num">Amount</th><th /></tr></thead>
                  <tbody>
                    {data.expenses.map((x) => (
                      <tr key={x.id}>
                        <EditCell edit={edit} row={x} k="expenseDate" kind="date" label="Date" value={valueOf(x, 'expenseDate')} className="nowrap">{formatDate(x.expenseDate)}</EditCell>
                        <EditCell edit={edit} row={x} k="category" label="Category" value={valueOf(x, 'category')} list="exp-categories">{x.category}</EditCell>
                        {isAdmin ? (
                          <EditCell edit={edit} row={x} k="branchId" kind="select" options={branchOptions} label="Branch" value={valueOf(x, 'branchId')}>{x.branch ? x.branch.name : <span className="muted">Head office</span>}</EditCell>
                        ) : (
                          <td>{x.branch ? x.branch.name : <span className="muted">Head office</span>}</td>
                        )}
                        <EditCell edit={edit} row={x} k="description" label="Description" value={valueOf(x, 'description')}>
                          {x.description || <span className="muted">—</span>}
                          <div className="cell-sub">by {x.createdBy?.name || '—'}{x.editedBy ? ` · changed by ${x.editedBy.name}` : ''}</div>
                        </EditCell>
                        <EditCell edit={edit} row={x} k="amount" kind="number" label="Amount" value={valueOf(x, 'amount')} className="num strong">{formatINR(x.amount)}</EditCell>
                        <td><button type="button" className="link-like danger" onClick={() => remove(x)}>Delete</button></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td colSpan={4}>Total</td><td className="num">{formatINR(data.total)}</td><td /></tr></tfoot>
                </table>
              </div>
            )}
          </section>
          <section className="card">
            <div className="card-head"><h2>By category</h2></div>
            <div className="total-line top"><span>Total {monthLabel(month, true)}</span><b>{formatINR(data.total)}</b></div>
            <BarList rows={data.byCategory.map((c) => ({ key: c.category, label: c.category, value: c.amount }))} format={formatINRShort} color="var(--series-2)" empty="Nothing yet." />
          </section>
        </div>
      )}
    </RoleGate>
  );
}
