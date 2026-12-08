import React, { useState, useEffect, useCallback } from 'react';
import { getAuditLogs, formatTimestampIST } from '../api';

export default function AuditLogViewer({ activeBranch = 'Vijayawada', role = 'admin' }) {
  const [logs, setLogs] = useState([]);
  const [branchFilter, setBranchFilter] = useState(activeBranch || 'ALL');
  const [entityFilter, setEntityFilter] = useState('');
  const [loading, setLoading] = useState(false);

  const loadLogs = useCallback(async () => {
    if (role !== 'admin') return;
    setLoading(true);
    try {
      const params = {};
      if (branchFilter && branchFilter !== 'ALL') params.branch = branchFilter;
      if (entityFilter) params.entity_type = entityFilter;
      const res = await getAuditLogs(params);
      if (Array.isArray(res?.data)) setLogs(res.data);
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, [branchFilter, entityFilter, role]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  if (role !== 'admin') {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center text-sm font-bold text-rose-700">
        🔒 Audit Logs are restricted to Administrators.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-slate-900">📜 Immutable Financial &amp; Security Audit Trail</h3>
          <p className="text-xs text-slate-500">
            Tracks edits, updates, modifications, deletions, approvals, settlement reversals, password resets, and salary payouts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter Audit Branch"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white"
          >
            <option value="ALL">All Branches</option>
            <option value="Vijayawada">Vijayawada</option>
            <option value="Bhavanipuram">Bhavanipuram</option>
          </select>
          <select
            aria-label="Filter Entity Type"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white"
          >
            <option value="">All Entities</option>
            <option value="Transaction">Credit Swipe</option>
            <option value="BillingTransaction">Bill Payment</option>
            <option value="CardToCardPayment">Card to Card</option>
            <option value="Expense">Expenses</option>
            <option value="SalaryPayout">Salary Payouts</option>
            <option value="CashShiftClose">Cash Shift Close</option>
            <option value="PlatformCharge">Platform Charges</option>
          </select>
          <button
            type="button"
            onClick={loadLogs}
            className="px-3 py-1.5 bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer"
          >
            {loading ? 'Loading...' : '🔄 Refresh'}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs text-slate-700">
          <thead className="bg-slate-900 text-white uppercase text-[10px]">
            <tr>
              <th className="p-2.5">Timestamp</th>
              <th className="p-2.5">Branch</th>
              <th className="p-2.5">Actor / Role</th>
              <th className="p-2.5">Action</th>
              <th className="p-2.5">Entity</th>
              <th className="p-2.5">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length > 0 ? (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">{formatTimestampIST(log.created_at)}</td>
                  <td className="p-2.5 font-semibold">{log.branch}</td>
                  <td className="p-2.5">
                    <span className="font-bold text-slate-900">{log.actor_name}</span>{' '}
                    <span className="text-[10px] text-slate-500 uppercase">({log.actor_role})</span>
                  </td>
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      log.action === 'DELETE' || log.action === 'REVERSE'
                        ? 'bg-rose-50 text-rose-700 border-rose-300'
                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    }`}>
                      {log.action}
                    </span>
                  </td>
                  <td className="p-2.5 font-mono text-[11px]">{log.entity_type}#{log.entity_id || '-'}</td>
                  <td className="p-2.5 font-medium">{log.summary}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">No audit log entries recorded yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
