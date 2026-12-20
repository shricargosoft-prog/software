'use client';

// Shared by Outward, Inward, DRS and POD pages: branch choice, scan box, page head
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { apiSWR } from '@/lib/api';

// Admin can work as any branch; a branch login only as itself. branchId is null until loaded.
export function useOpsBranch() {
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState(null);
  const [branchError, setBranchError] = useState('');
  useEffect(() => {
    apiSWR('/operations/branches', (r) => {
      setBranches(r.branches);
      setBranchId((id) => id ?? r.mine);
    }).catch((e) => setBranchError(e.message));
  }, []);
  return { branches, branchId, setBranchId, branchError };
}

export function OpsHead({ title, sub, branches, branchId, setBranchId }) {
  const { user } = useAuth();
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        <p className="page-sub">{sub}</p>
      </div>
      {user.role === 'ADMIN' ? (
        <label className="ops-branch"><span>Working as</span>
          <select className="toolbar-select" value={branchId ?? ''} onChange={(e) => setBranchId(Number(e.target.value))}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      ) : <b>{user.branch?.name}</b>}
    </div>
  );
}

// Scanner gun: types the docket number + Enter. The box empties at once, ready for the next scan.
export function ScanBox({ onScan, label = 'Docket number' }) {
  const [value, setValue] = useState('');
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  function go() {
    const docket = value.trim();
    setValue('');
    ref.current?.focus();
    if (docket) onScan(docket);
  }
  return (
    <div className="field">
      <label htmlFor="scan">{label}</label>
      <div className="scan-row">
        <input
          id="scan" ref={ref} type="text" className="docket-input" placeholder="Scan or type, then Enter" autoComplete="off" value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            go();
          }}
        />
        <button type="button" className="secondary-btn" onClick={go}>Add</button>
      </div>
    </div>
  );
}
