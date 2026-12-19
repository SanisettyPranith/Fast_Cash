import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { getWalletHistory, getTodayIST, escapeCSV, downloadBlobFile } from '../api';

const SCOPE_OPTIONS = [
  { key: 'SWIPE', label: 'Swipe & Card-to-Card', icon: '💳' },
  { key: 'BILLING', label: 'Credit Bill Payment', icon: '🧾' },
  { key: 'CASH', label: 'Cash Wallet', icon: '💵' },
  { key: 'QR', label: 'Central QR Wallet', icon: '📱' },
];

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const getShiftDateIST = (baseDateStr, deltaDays) => {
  const [y, m, d] = String(baseDateStr || getTodayIST()).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
};

const getEventBadgeStyle = (type, direction) => {
  if (type === 'ACCOUNT_TRANSFER') {
    return {
      backgroundColor: 'var(--primary-soft)',
      color: 'var(--primary)',
      borderColor: 'var(--primary)',
    };
  }
  if (type === 'WALLET_ADD') {
    return {
      backgroundColor: 'var(--success-soft)',
      color: 'var(--success)',
      borderColor: 'var(--success)',
    };
  }
  if (direction === 'IN') {
    return {
      backgroundColor: 'var(--success-soft)',
      color: 'var(--success)',
      borderColor: 'var(--border)',
    };
  }
  return {
    backgroundColor: 'var(--danger-soft)',
    color: 'var(--danger)',
    borderColor: 'var(--border)',
  };
};

export default function WalletHistory({
  activeBranch = 'Vijayawada',
  role = 'admin',
  onOpenTransfer,
}) {
  const todayIST = useMemo(() => getTodayIST(), []);
  const yesterdayIST = useMemo(() => getShiftDateIST(todayIST, -1), [todayIST]);

  const [walletScope, setWalletScope] = useState('SWIPE');
  const [selectedDate, setSelectedDate] = useState(todayIST);
  const [gatewayFilter, setGatewayFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [historyData, setHistoryData] = useState({
    totals: {
      opening_balance: 0,
      today_earned: 0,
      today_added: 0,
      today_payouts: 0,
      today_transferred_out: 0,
      closing_balance: 0,
      live_balance: 0,
      today_tx_count: 0,
    },
    wallets: [],
    events: [],
    date: todayIST,
  });

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        wallet_scope: walletScope,
        date: selectedDate || 'ALL',
      };
      if (activeBranch) params.branch = activeBranch;
      if (gatewayFilter) params.gateway = gatewayFilter;
      const res = await getWalletHistory(params);
      if (res?.data) {
        setHistoryData({
          totals: res.data.totals || {},
          wallets: Array.isArray(res.data.wallets) ? res.data.wallets : [],
          events: Array.isArray(res.data.events) ? res.data.events : [],
          date: res.data.date || selectedDate || 'ALL',
        });
      }
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to load wallet history.');
    } finally {
      setLoading(false);
    }
  }, [activeBranch, walletScope, selectedDate, gatewayFilter]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const gatewayOptions = useMemo(() => {
    const list = (historyData.wallets || []).map((w) => w.gateway).filter(Boolean);
    return Array.from(new Set(list));
  }, [historyData.wallets]);

  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (historyData.events || []).filter((ev) => {
      if (typeFilter === 'TRANSFERS' && ev.type !== 'ACCOUNT_TRANSFER') return false;
      if (typeFilter === 'TOP_UPS' && ev.type !== 'WALLET_ADD') return false;
      if (typeFilter === 'TRANSACTIONS' && (ev.type === 'ACCOUNT_TRANSFER' || ev.type === 'WALLET_ADD')) return false;
      if (typeFilter === 'PAYOUTS' && ev.direction !== 'OUT') return false;
      if (!q) return true;
      const hay = `${ev.gateway || ''} ${ev.label || ''} ${ev.party || ''} ${ev.account_no || ''} ${ev.ifsc_code || ''} ${ev.utr_reference || ''} ${ev.staff || ''} ${ev.note || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [historyData.events, searchTerm, typeFilter]);

  const handleExportCSV = () => {
    const headers = ['Date', 'Wallet', 'Type', 'Direction', 'Party / Bank', 'Account', 'IFSC', 'UTR', 'Staff', 'Note', 'Amount (INR)'];
    const rows = filteredEvents.map((ev) => [
      ev.date || '',
      ev.gateway || '',
      ev.label || ev.type || '',
      ev.direction || '',
      ev.party || '',
      ev.account_no || '',
      ev.ifsc_code || '',
      ev.utr_reference || '',
      ev.staff || '',
      ev.note || '',
      Number(ev.amount || 0).toFixed(2),
    ]);
    const csvContent = '\ufeff' + [headers.map(escapeCSV).join(','), ...rows.map((r) => r.map(escapeCSV).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const label = selectedDate === 'ALL' ? 'all_dates' : selectedDate;
    downloadBlobFile(blob, `FastCash_${activeBranch}_Wallet_History_${walletScope}_${label}.csv`);
  };

  const t = historyData.totals || {};
  const isAllDates = selectedDate === 'ALL';
  const dateDisplayLabel = isAllDates
    ? 'All Dates'
    : selectedDate === todayIST
      ? `Today (${selectedDate})`
      : selectedDate === yesterdayIST
        ? `Yesterday (${selectedDate})`
        : selectedDate;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div
        className="rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 theme-surface"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
      >
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold tracking-tight flex items-center gap-2">
            <span>🗂️</span>
            <span>Wallet History &amp; Daily Rollover</span>
          </h2>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            Track carried-forward opening balances, daily wallet transactions, and bank account transfers for{' '}
            <strong>{activeBranch}</strong>. Balances never reset to ₹0.00 overnight.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadHistory}
            disabled={loading}
            className="px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition hover:opacity-85 disabled:opacity-50"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
          >
            {loading ? 'Refreshing...' : '↻ Refresh'}
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredEvents.length === 0}
            className="px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition hover:opacity-85 disabled:opacity-50"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
          >
            ⬇ Export CSV
          </button>
          {typeof onOpenTransfer === 'function' && (
            <button
              type="button"
              onClick={onOpenTransfer}
              className="px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer shadow-xs transition hover:opacity-90"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
            >
              🏦 Transfer to Account
            </button>
          )}
        </div>
      </div>

      {/* Scope & Date Filter Bar */}
      <div
        className="rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 theme-surface"
        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {SCOPE_OPTIONS.map((sc) => {
            const active = walletScope === sc.key;
            return (
              <button
                key={sc.key}
                type="button"
                onClick={() => {
                  setWalletScope(sc.key);
                  setGatewayFilter('');
                }}
                className="px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition flex items-center gap-1.5"
                style={
                  active
                    ? { backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)', borderColor: 'var(--primary)' }
                    : { backgroundColor: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' }
                }
              >
                <span>{sc.icon}</span>
                <span>{sc.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSelectedDate(todayIST)}
              className="px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer"
              style={
                selectedDate === todayIST
                  ? { backgroundColor: 'var(--primary-soft)', borderColor: 'var(--primary)', color: 'var(--text)' }
                  : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
              }
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayIST)}
              className="px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer"
              style={
                selectedDate === yesterdayIST
                  ? { backgroundColor: 'var(--primary-soft)', borderColor: 'var(--primary)', color: 'var(--text)' }
                  : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
              }
            >
              Yesterday
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate('ALL')}
              className="px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer"
              style={
                isAllDates
                  ? { backgroundColor: 'var(--primary-soft)', borderColor: 'var(--primary)', color: 'var(--text)' }
                  : { backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }
              }
            >
              All Dates
            </button>
          </div>
          <input
            type="date"
            value={isAllDates ? '' : selectedDate}
            onChange={(e) => setSelectedDate(e.target.value || 'ALL')}
            className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          />
          {gatewayOptions.length > 1 && (
            <select
              value={gatewayFilter}
              onChange={(e) => setGatewayFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
            >
              <option value="">All Wallets</option>
              {gatewayOptions.map((gw) => (
                <option key={gw} value={gw}>
                  {gw}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {error && (
        <div
          className="rounded-xl border px-4 py-2.5 text-xs font-bold"
          style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}
        >
          {error}
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div
          className="rounded-2xl border p-3.5 theme-card"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Opening (Carried Forward)
          </p>
          <p className="text-lg font-black tabular-nums mt-1" style={{ color: 'var(--text)' }}>
            {formatINR(t.opening_balance)}
          </p>
          <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {isAllDates ? 'Starts from ₹0.00' : `Balance before ${selectedDate}`}
          </p>
        </div>

        <div
          className="rounded-2xl border p-3.5 theme-card"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Earned / Tx In ({isAllDates ? 'All' : 'Day'})
          </p>
          <p className="text-lg font-black tabular-nums mt-1" style={{ color: 'var(--success)' }}>
            +{formatINR(t.today_earned)}
          </p>
          <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {t.today_tx_count || 0} movement(s) on {dateDisplayLabel}
          </p>
        </div>

        <div
          className="rounded-2xl border p-3.5 theme-card"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Top-Ups (+ Add)
          </p>
          <p className="text-lg font-black tabular-nums mt-1" style={{ color: 'var(--success)' }}>
            +{formatINR(t.today_added)}
          </p>
          <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Payouts/Debits: -{formatINR(t.today_payouts)}
          </p>
        </div>

        <div
          className="rounded-2xl border p-3.5 theme-card"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Transferred to Account
          </p>
          <p className="text-lg font-black tabular-nums mt-1" style={{ color: 'var(--danger)' }}>
            -{formatINR(t.today_transferred_out)}
          </p>
          <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Bank deductions on {dateDisplayLabel}
          </p>
        </div>

        <div
          className="col-span-2 lg:col-span-1 rounded-2xl border p-3.5 theme-card"
          style={{ backgroundColor: 'var(--primary-soft)', borderColor: 'var(--primary)' }}
        >
          <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--text)' }}>
            {isAllDates ? 'Live Wallet Balance' : 'Closing / Live Balance'}
          </p>
          <p className="text-lg font-black tabular-nums mt-1" style={{ color: 'var(--text)' }}>
            {formatINR(isAllDates ? t.live_balance : t.closing_balance)}
          </p>
          <p className="text-[10px] font-semibold mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Current Live: {formatINR(t.live_balance)}
          </p>
        </div>
      </div>

      {/* Per-Wallet Daily Rollover Table */}
      <div
        className="rounded-2xl border overflow-hidden theme-surface"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
        >
          <div>
            <h3 className="text-sm font-extrabold" style={{ color: 'var(--text)' }}>
              Per-Wallet Balance &amp; Movement Breakdown — {dateDisplayLabel}
            </h3>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Closing Balance = Opening (Carried Forward) + Earned + Top-Ups − Payouts − Account Transfers
            </p>
          </div>
          <span
            className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
          >
            {historyData.wallets.length} Wallet(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr
                className="border-b uppercase text-[10px] font-extrabold tracking-wider"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)', color: 'var(--text-muted)' }}
              >
                <th className="px-4 py-2.5">Wallet</th>
                <th className="px-3 py-2.5 text-right">Opening (Carried)</th>
                <th className="px-3 py-2.5 text-right">Day Earned</th>
                <th className="px-3 py-2.5 text-right">Top-Ups (+)</th>
                <th className="px-3 py-2.5 text-right">Payouts (−)</th>
                <th className="px-3 py-2.5 text-right">To Account (−)</th>
                <th className="px-3 py-2.5 text-right">Closing</th>
                <th className="px-3 py-2.5 text-right">Live Balance</th>
                <th className="px-3 py-2.5 text-center">Tx</th>
                {typeof onOpenTransfer === 'function' && (
                  <th className="px-3 py-2.5 text-center">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {historyData.wallets.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    {loading ? 'Loading wallet balances...' : 'No wallets found for this branch.'}
                  </td>
                </tr>
              ) : (
                historyData.wallets
                  .filter((w) => !gatewayFilter || w.gateway === gatewayFilter)
                  .map((w) => (
                    <tr
                      key={w.gateway}
                      className="transition hover:opacity-95"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <td className="px-4 py-2.5 font-extrabold whitespace-nowrap" style={{ color: 'var(--text)' }}>
                        {w.wallet_title}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold" style={{ color: 'var(--text)' }}>
                        {formatINR(w.opening_balance)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold" style={{ color: w.today_earned > 0 ? 'var(--success)' : 'var(--text-muted)' }}>
                        {w.today_earned > 0 ? `+${formatINR(w.today_earned)}` : '₹0.00'}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold" style={{ color: w.today_added > 0 ? 'var(--success)' : 'var(--text-muted)' }}>
                        {w.today_added > 0 ? `+${formatINR(w.today_added)}` : '₹0.00'}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold" style={{ color: w.today_payouts > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                        {w.today_payouts > 0 ? `-${formatINR(w.today_payouts)}` : '₹0.00'}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold" style={{ color: w.today_transferred_out > 0 ? 'var(--primary)' : 'var(--text-muted)' }}>
                        {w.today_transferred_out > 0 ? `-${formatINR(w.today_transferred_out)}` : '₹0.00'}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-extrabold" style={{ color: 'var(--text)' }}>
                        {formatINR(w.closing_balance)}
                      </td>
                      <td
                        className="px-3 py-2.5 text-right tabular-nums font-black"
                        style={{
                          color: w.live_balance > 0 ? 'var(--success)' : w.live_balance < 0 ? 'var(--danger)' : 'var(--text-muted)',
                        }}
                      >
                        {formatINR(w.live_balance)}
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {w.today_tx_count}
                      </td>
                      {typeof onOpenTransfer === 'function' && (
                        <td className="px-3 py-2.5 text-center">
                          {(walletScope === 'SWIPE' || walletScope === 'BILLING') ? (
                            <button
                              type="button"
                              onClick={onOpenTransfer}
                              className="px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer hover:opacity-85 whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--primary-soft)',
                                borderColor: 'var(--primary)',
                                color: 'var(--text)',
                              }}
                            >
                              Transfer
                            </button>
                          ) : (
                            <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Activity & Account Transfers Timeline */}
      <div
        className="rounded-2xl border overflow-hidden theme-surface"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-extrabold" style={{ color: 'var(--text)' }}>
              Transactions &amp; Account Transfers ({filteredEvents.length})
            </h3>
            <div className="flex flex-wrap gap-1">
              {[
                { key: 'ALL', label: 'All' },
                { key: 'TRANSACTIONS', label: 'Transactions' },
                { key: 'TRANSFERS', label: 'Account Transfers' },
                { key: 'TOP_UPS', label: 'Top-Ups' },
                { key: 'PAYOUTS', label: 'All Outflows' },
              ].map((ft) => (
                <button
                  key={ft.key}
                  type="button"
                  onClick={() => setTypeFilter(ft.key)}
                  className="px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer"
                  style={
                    typeFilter === ft.key
                      ? { backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)', borderColor: 'var(--primary)' }
                      : { backgroundColor: 'var(--surface)', color: 'var(--text-muted)', borderColor: 'var(--border)' }
                  }
                >
                  {ft.label}
                </button>
              ))}
            </div>
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search bank, UTR, customer, staff..."
            className="w-full sm:w-64 px-3 py-1.5 rounded-lg border text-xs font-medium"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr
                className="border-b uppercase text-[10px] font-extrabold tracking-wider"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)', color: 'var(--text-muted)' }}
              >
                <th className="px-4 py-2.5">Date</th>
                <th className="px-3 py-2.5">Wallet</th>
                <th className="px-3 py-2.5">Activity Type</th>
                <th className="px-3 py-2.5">Customer / Bank Account</th>
                <th className="px-3 py-2.5">UTR / Note</th>
                <th className="px-3 py-2.5">Staff</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    {loading ? 'Loading activity log...' : `No wallet transactions or transfers recorded for ${dateDisplayLabel}.`}
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => (
                  <tr key={ev.id} style={{ borderColor: 'var(--border)' }}>
                    <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                      {ev.date}
                    </td>
                    <td className="px-3 py-2.5 font-bold whitespace-nowrap" style={{ color: 'var(--text)' }}>
                      {ev.gateway}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold"
                        style={getEventBadgeStyle(ev.type, ev.direction)}
                      >
                        {ev.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5" style={{ color: 'var(--text)' }}>
                      <div className="font-semibold">{ev.party || '—'}</div>
                      {ev.ifsc_code && (
                        <div className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                          IFSC: {ev.ifsc_code}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5" style={{ color: 'var(--text-muted)' }}>
                      {ev.utr_reference && (
                        <div className="text-[10px] font-mono font-bold" style={{ color: 'var(--text)' }}>
                          UTR: {ev.utr_reference}
                        </div>
                      )}
                      <div className="text-[11px] truncate max-w-[260px]" title={ev.note || ''}>
                        {ev.note || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-medium" style={{ color: 'var(--text)' }}>
                      {ev.staff || (role === 'admin' ? 'Admin' : '—')}
                    </td>
                    <td
                      className="px-4 py-2.5 text-right font-extrabold tabular-nums whitespace-nowrap"
                      style={{ color: ev.direction === 'IN' ? 'var(--success)' : 'var(--danger)' }}
                    >
                      {ev.direction === 'IN' ? '+' : '-'}
                      {formatINR(ev.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
