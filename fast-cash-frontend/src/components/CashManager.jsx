import React, { useEffect, useMemo, useState } from 'react';
import {
  getGatewayWallets,
  topUpGatewayWallet,
  getCashShifts,
  createCashShiftClose,
  exportCashExcel,
  downloadBlobFile,
  exportRowsToExcelXML,
} from '../api';

const EMPTY_LIST = [];

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export function computeCashLedgerSummary({
  transactions = EMPTY_LIST,
  billingTransactions = EMPTY_LIST,
  cashEntries = EMPTY_LIST,
  selectedDate = '',
}) {
  const matchesDate = (rawDate) => {
    if (!selectedDate) return true;
    return String(rawDate || '').slice(0, 10) === selectedDate;
  };

  let manualCashInflow = 0;
  let manualCashDeduct = 0;
  const inflowEntries = [];

  (cashEntries || []).forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    if (!matchesDate(entry.date)) return;
    const amt = Number(entry.amount || 0);
    if (amt <= 0) return;
    if (String(entry.entry_type || 'ADD').toUpperCase() === 'DEDUCT') {
      manualCashDeduct += amt;
    } else {
      manualCashInflow += amt;
    }
    inflowEntries.push(entry);
  });

  const cashRows = [];
  let swipeCashDebit = 0;
  let billCashInflow = 0;
  let billCashDebit = 0;

  (transactions || []).forEach((tx) => {
    const pSplits = Array.isArray(tx.payout_splits) ? tx.payout_splits : [];
    const phoneMatch = String(tx.title || '').match(/\b(\d{10})\b/);
    const phone = phoneMatch ? phoneMatch[1] : '';

    if (pSplits.length > 0) {
      pSplits.forEach((sp, idx) => {
        if (!sp || typeof sp !== 'object') return;
        const spGw = String(sp.gateway || '').trim().toUpperCase();
        const spPm = String(sp.payment_method || '').trim().toUpperCase();
        if (spGw !== 'CASH' && spPm !== 'CASH') return;
        const dt = sp.date || tx.date || '';
        if (!matchesDate(dt)) return;
        const amt = Number(sp.amount || 0);
        if (amt <= 0) return;
        swipeCashDebit += amt;
        cashRows.push({
          id: `swipe-${tx.id}-${idx}`,
          date: dt,
          source: 'SWIPE',
          sourceLabel: 'Credit Swipe',
          employeeName: tx.client_name || '—',
          customerName: tx.customer_name || '—',
          customerPhone: phone,
          last4: tx.last_4_digits || '',
          detail: 'Cash Paid to Customer',
          flow: 'DEBIT',
          principalAmount: Number(tx.amount || 0),
          amount: amt,
        });
      });
    } else if (String(tx.payout_dest || '').trim().toUpperCase() === 'CASH') {
      if (!matchesDate(tx.date)) return;
      const custAmt =
        Number(tx.source_id || 0) > 0
          ? Number(tx.source_id)
          : Math.max(0, Number((Number(tx.amount || 0) * (1 - Number(tx.rate || 0) / 100)).toFixed(2)));
      if (custAmt > 0 && Number(tx.pending_customer_payout || 0) <= 0.01) {
        swipeCashDebit += custAmt;
        cashRows.push({
          id: `swipe-legacy-${tx.id}`,
          date: tx.date || '',
          source: 'SWIPE',
          sourceLabel: 'Credit Swipe',
          employeeName: tx.client_name || '—',
          customerName: tx.customer_name || '—',
          customerPhone: phone,
          last4: tx.last_4_digits || '',
          detail: 'Cash Paid to Customer',
          flow: 'DEBIT',
          principalAmount: Number(tx.amount || 0),
          amount: custAmt,
        });
      }
    }
  });

  (billingTransactions || []).forEach((bill) => {
    const dt = bill.date || '';
    if (!matchesDate(dt)) return;
    const mode = String(bill.charges_payment_mode || '').trim().toUpperCase();
    const cSplits = Array.isArray(bill.charges_splits) ? bill.charges_splits : [];
    const chargesAmt = cSplits.length > 0
      ? cSplits
          .filter((s) => s && String(s.mode || '').trim().toUpperCase() === 'CASH')
          .reduce((acc, s) => acc + Number(s.amount || 0), 0)
      : mode === 'CASH'
        ? Number(bill.total_customer_charges || 0)
        : 0;
    if (chargesAmt > 0) {
      billCashInflow += chargesAmt;
      cashRows.push({
        id: `bill-charges-${bill.id}`,
        date: dt,
        source: 'BILLING',
        sourceLabel: 'Bill Payment',
        employeeName: bill.employee_name || '—',
        customerName: bill.customer_name || '—',
        customerPhone: bill.customer_phone || '',
        last4: bill.cc_last_4 || '',
        detail: cSplits.length > 1 ? 'Charges Collected (Cash Split)' : 'Charges Collected (Cash)',
        flow: 'INFLOW',
        principalAmount: Number(bill.total_bill_amount || 0),
        amount: chargesAmt,
      });
    }

    const bSplits = Array.isArray(bill.bill_splits) ? bill.bill_splits : [];
    bSplits.forEach((sp, idx) => {
      if (!sp || typeof sp !== 'object') return;
      if (String(sp.gateway || '').trim().toUpperCase() !== 'CASH') return;
      const amt = Number(sp.amount || 0);
      if (amt <= 0) return;
      billCashDebit += amt;
      cashRows.push({
        id: `bill-split-${bill.id}-${idx}`,
        date: sp.date || dt,
        source: 'BILLING',
        sourceLabel: 'Bill Payment',
        employeeName: bill.employee_name || '—',
        customerName: bill.customer_name || '—',
        customerPhone: bill.customer_phone || '',
        last4: bill.cc_last_4 || '',
        detail: 'Bill Paid in Cash',
        flow: 'DEBIT',
        principalAmount: Number(bill.total_bill_amount || 0),
        amount: amt,
      });
    });
  });

  cashRows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const addedInflow = Number((manualCashInflow - manualCashDeduct).toFixed(2));
  const totalInflow = Number((addedInflow + billCashInflow).toFixed(2));
  const totalDebit = Number((swipeCashDebit + billCashDebit).toFixed(2));
  const cashWalletBalance = Number((totalInflow - totalDebit).toFixed(2));

  return {
    addedInflow,
    billCashInflow: Number(billCashInflow.toFixed(2)),
    totalInflow,
    swipeCashDebit: Number(swipeCashDebit.toFixed(2)),
    billCashDebit: Number(billCashDebit.toFixed(2)),
    totalDebit,
    cashWalletBalance,
    cashRows,
    inflowEntries,
  };
}

export default function CashManager({
  transactions = EMPTY_LIST,
  billingTransactions = EMPTY_LIST,
  activeBranch = 'Vijayawada',
  role = 'admin',
  currentUser = '',
  reloadData,
}) {
  const [cashEntries, setCashEntries] = useState([]);
  const [serverTotals, setServerTotals] = useState(null);
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Add Cash Inflow Modal / Inline state
  const [showInflowModal, setShowInflowModal] = useState(false);
  const [inflowType, setInflowType] = useState('ADD');
  const [inflowAmount, setInflowAmount] = useState('');
  const [inflowNote, setInflowNote] = useState('');
  const [inflowDate, setInflowDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [savingInflow, setSavingInflow] = useState(false);
  const [inflowError, setInflowError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const [shiftHistory, setShiftHistory] = useState([]);
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [physicalCounted, setPhysicalCounted] = useState('');
  const [openingCashInput, setOpeningCashInput] = useState('');
  const [shiftNotes, setShiftNotes] = useState('');
  const [savingShift, setSavingShift] = useState(false);

  const isAdmin = (role || '').toLowerCase() === 'admin';
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const canAccessBilling = role !== 'staff';

  useEffect(() => {
    let cancelled = false;
    const loadCashWallet = async () => {
      try {
        const params = { branch: activeBranch, wallet_scope: 'CASH' };
        if (dateFilter) params.date = dateFilter;
        const res = await getGatewayWallets(params);
        if (!cancelled && res?.data) {
          setCashEntries(Array.isArray(res.data.recent_topups) ? res.data.recent_topups : []);
          if (typeof res.data.total_balance === 'number') {
            setServerTotals(res.data);
          } else {
            setServerTotals(null);
          }
        }
      } catch {
        if (!cancelled) setServerTotals(null);
      }
      try {
        const shiftRes = await getCashShifts({ branch: activeBranch });
        if (!cancelled && Array.isArray(shiftRes?.data)) {
          setShiftHistory(shiftRes.data);
        }
      } catch {
        // ignore if offline / mocked
      }
    };
    loadCashWallet();
    return () => {
      cancelled = true;
    };
  }, [activeBranch, dateFilter, refreshTick, transactions, billingTransactions]);

  const localSummary = useMemo(
    () =>
      computeCashLedgerSummary({
        transactions,
        billingTransactions,
        cashEntries,
        selectedDate: dateFilter,
      }),
    [transactions, billingTransactions, cashEntries, dateFilter]
  );

  // Prefer server cash balance when returned unless server returned 0 while props have unsaved/mock rows
  const effectiveBalance =
    serverTotals && (serverTotals.total_balance !== 0 || (localSummary.cashRows.length === 0 && cashEntries.length === 0))
      ? Number(serverTotals.total_balance || 0)
      : localSummary.cashWalletBalance;

  const effectiveInflow =
    serverTotals && (Number(serverTotals.added_inflow || 0) + Number(serverTotals.bill_cash_inflow || 0) + Number(serverTotals.debt_cash_inflow || 0) !== 0 || localSummary.totalInflow === 0)
      ? Number((Number(serverTotals.added_inflow || 0) + Number(serverTotals.bill_cash_inflow || 0) + Number(serverTotals.debt_cash_inflow || 0)).toFixed(2))
      : localSummary.totalInflow;

  const effectiveDebtCashInflow = Number(serverTotals?.debt_cash_inflow || 0);
  const effectiveExpenseAndSalaryCashDebit = Number((Number(serverTotals?.expense_cash_debit || 0) + Number(serverTotals?.salary_cash_debit || 0)).toFixed(2));

  const handleSaveShiftClose = async (e) => {
    e.preventDefault();
    const counted = parseFloat(physicalCounted);
    if (isNaN(counted) || counted < 0) {
      alert('Please enter a valid physical cash count (₹0 or above).');
      return;
    }
    setSavingShift(true);
    try {
      await createCashShiftClose({
        branch: activeBranch || 'Vijayawada',
        shift_date: dateFilter || todayStr,
        opening_balance: parseFloat(openingCashInput) || 0,
        expected_closing: effectiveBalance,
        physical_counted: counted,
        closed_by: currentUser || role,
        remarks: shiftNotes.trim(),
      });
      setShowShiftModal(false);
      setPhysicalCounted('');
      setShiftNotes('');
      setRefreshTick((t) => t + 1);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Could not record cash shift reconciliation.');
    } finally {
      setSavingShift(false);
    }
  };

  const effectiveSwipeDebit =
    serverTotals && (Number(serverTotals.swipe_cash_debit || 0) !== 0 || localSummary.swipeCashDebit === 0)
      ? Number(serverTotals.swipe_cash_debit || 0)
      : localSummary.swipeCashDebit;

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return localSummary.cashRows.filter((row) => {
      if (!canAccessBilling && row.source === 'BILLING') return false;
      if (sourceFilter !== 'ALL' && row.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        String(row.customerName || '').toLowerCase().includes(q) ||
        String(row.customerPhone || '').toLowerCase().includes(q) ||
        String(row.employeeName || '').toLowerCase().includes(q) ||
        String(row.last4 || '').toLowerCase().includes(q)
      );
    });
  }, [localSummary.cashRows, canAccessBilling, sourceFilter, searchTerm]);

  const handleSaveCashInflow = async (e) => {
    e.preventDefault();
    const amt = parseFloat(inflowAmount);
    if (isNaN(amt) || amt <= 0) {
      setInflowError('Please enter a cash amount greater than ₹0.');
      return;
    }
    setSavingInflow(true);
    setInflowError('');
    try {
      await topUpGatewayWallet({
        branch: activeBranch || 'Vijayawada',
        wallet_scope: 'CASH',
        gateway: 'CASH',
        entry_type: inflowType,
        amount: amt.toFixed(2),
        note: inflowNote.trim() || (inflowType === 'ADD' ? 'Cash Inflow Added' : 'Cash Deducted'),
        created_by: currentUser || role,
        date: inflowDate || new Date().toISOString().split('T')[0],
      });
      setShowInflowModal(false);
      setInflowAmount('');
      setInflowNote('');
      setRefreshTick((t) => t + 1);
      if (reloadData) await reloadData();
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'Could not save cash inflow.';
      setInflowError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setSavingInflow(false);
    }
  };

  const handleDownloadCashExcel = async () => {
    const branchSlug = (activeBranch || 'All').replace(/\s+/g, '_');
    const filename = `cash_inflow_ledger_${branchSlug}${dateFilter ? `_${dateFilter}` : ''}.xlsx`;
    try {
      const res = await exportCashExcel({ branch: activeBranch || 'Vijayawada', date: dateFilter || '' });
      if (res?.data && (res.data instanceof Blob ? res.data.size > 0 : Boolean(res.data))) {
        downloadBlobFile(res.data, filename);
        return;
      }
    } catch {
    }
    const fallbackRows = filteredRows.map((row) => [
      row.date || '',
      row.source || '',
      row.flow || '',
      row.employeeName || '',
      row.customerName || '',
      row.detail || '',
      Number(row.amount || 0),
    ]);
    exportRowsToExcelXML(`cash_inflow_ledger_${branchSlug}.xls`, [
      {
        title: 'Cash Ledger',
        headers: ['Date', 'Source', 'Flow', 'Staff', 'Customer', 'Detail', 'Amount (INR)'],
        rows: fallbackRows,
        totals: ['NET CASH BALANCE', '', '', '', '', '', Number(effectiveBalance || 0)],
      },
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <span>💵 Cash Ledger &amp; Wallet Balance ({activeBranch})</span>
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Tracks cash inflows, physical cash paid to customers from Credit Swipe, and cash transactions from Bill Payments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCashExcel}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-extrabold shadow-sm transition cursor-pointer"
          >
            Download Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setOpeningCashInput(String(shiftHistory[0]?.physical_counted ?? 0));
              setPhysicalCounted(String(effectiveBalance));
              setShiftNotes('');
              setShowShiftModal(true);
            }}
            className="px-3.5 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-extrabold transition cursor-pointer"
          >
            🧾 Close Shift &amp; Reconcile Cash
          </button>
          <button
            type="button"
            onClick={() => {
              setInflowType('ADD');
              setInflowAmount('');
              setInflowNote('');
              setInflowError('');
              setShowInflowModal(true);
            }}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition cursor-pointer"
          >
            + Add Cash Inflow
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          data-testid="cash-wallet-balance-card"
          className={`bg-white rounded-xl border-2 p-4 shadow-sm ${
            effectiveBalance >= 0 ? 'border-emerald-300' : 'border-rose-300'
          }`}
        >
          <p className="text-[11px] font-bold uppercase text-slate-500">Cash Wallet Balance (Available)</p>
          <p className={`text-2xl font-black mt-1 ${effectiveBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {formatINR(effectiveBalance)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Cash Inflow minus Cash Paid Out</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-slate-500">Total Cash Inflow</p>
          <p className="text-2xl font-black text-indigo-700 mt-1">+{formatINR(effectiveInflow)}</p>
          <p className="text-[11px] text-slate-500 mt-1">Added + Bill Charges + Debt Cash ({formatINR(effectiveDebtCashInflow)})</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-slate-500">Swipe Cash Debited (Customer Payout)</p>
          <p className="text-2xl font-black text-rose-700 mt-1">-{formatINR(effectiveSwipeDebit)}</p>
          <p className="text-[11px] text-slate-500 mt-1">Expenses &amp; Salary Cash Out: {formatINR(effectiveExpenseAndSalaryCashDebit)}</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-slate-500">Cash Transactions Count</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{filteredRows.length}</p>
          <p className="text-[11px] text-slate-500 mt-1">Swipe &amp; Bill Payment cash entries</p>
        </div>
      </div>

      {/* Filters & Cash Transactions Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-base font-extrabold text-slate-900">
            Customer &amp; Employee Cash Transactions
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter Cash Source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white"
            >
              <option value="ALL">All Transactions (Swipe &amp; Billing)</option>
              <option value="SWIPE">Credit Swipe Cash Only</option>
              {canAccessBilling && <option value="BILLING">Bill Payment Cash Only</option>}
            </select>
            <input
              type="date"
              aria-label="Filter Cash Date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium bg-white"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer, phone, staff..."
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs w-48"
            />
          </div>
        </div>

        {filteredRows.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-900 text-white uppercase text-[11px]">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Source</th>
                  <th className="p-3">Employee / Staff</th>
                  <th className="p-3">Customer Details</th>
                  <th className="p-3">Transaction Detail</th>
                  <th className="p-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono">{row.date || '—'}</td>
                    <td className="p-3">
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                          row.source === 'SWIPE'
                            ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                            : 'bg-purple-50 text-purple-800 border-purple-200'
                        }`}
                      >
                        {row.sourceLabel}
                      </span>
                    </td>
                    <td className="p-3 font-bold uppercase">{row.employeeName}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900 uppercase">
                        {row.customerName}
                        {row.last4 ? ` [${row.last4}]` : ''}
                      </div>
                      {row.customerPhone && (
                        <div className="text-[11px] font-mono text-slate-500">{row.customerPhone}</div>
                      )}
                    </td>
                    <td className="p-3 font-medium">{row.detail}</td>
                    <td
                      className={`p-3 text-right font-black ${
                        row.flow === 'INFLOW' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {row.flow === 'INFLOW' ? '+' : '-'}{formatINR(row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
            No cash transactions recorded yet for this filter.
          </div>
        )}
      </div>

      {/* Cash Inflow History */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-3">
        <h4 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
          Cash Inflow History
        </h4>
        {cashEntries.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-100 text-slate-700 uppercase text-[10px]">
                <tr>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Type</th>
                  <th className="p-2.5">Added By</th>
                  <th className="p-2.5">Note / Source</th>
                  <th className="p-2.5 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-mono">{entry.date}</td>
                    <td className="p-2.5 font-bold">
                      {String(entry.entry_type || 'ADD').toUpperCase() === 'DEDUCT' ? (
                        <span className="text-rose-700">DEDUCT</span>
                      ) : (
                        <span className="text-emerald-700">INFLOW</span>
                      )}
                    </td>
                    <td className="p-2.5 font-semibold">{entry.created_by || '—'}</td>
                    <td className="p-2.5">{entry.note || '—'}</td>
                    <td
                      className={`p-2.5 text-right font-extrabold ${
                        String(entry.entry_type || 'ADD').toUpperCase() === 'DEDUCT'
                          ? 'text-rose-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {String(entry.entry_type || 'ADD').toUpperCase() === 'DEDUCT' ? '-' : '+'}
                      {formatINR(entry.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            No manual cash inflows added yet. Click &quot;+ Add Cash Inflow&quot; above to add opening or incoming cash.
          </p>
        )}
      </div>

      {/* Cash Shift Reconciliation History */}
      {shiftHistory.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-3">
          <h4 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
            🧾 Drawer Shift Close &amp; Variance Log
          </h4>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-100 text-slate-700 uppercase text-[10px]">
                <tr>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5 text-right">Opening</th>
                  <th className="p-2.5 text-right">Expected Closing</th>
                  <th className="p-2.5 text-right">Physical Counted</th>
                  <th className="p-2.5 text-right">Variance</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Closed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shiftHistory.slice(0, 10).map((sh) => (
                  <tr key={sh.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-mono">{sh.shift_date}</td>
                    <td className="p-2.5 text-right">{formatINR(sh.opening_balance)}</td>
                    <td className="p-2.5 text-right">{formatINR(sh.expected_closing)}</td>
                    <td className="p-2.5 text-right font-bold">{formatINR(sh.physical_counted)}</td>
                    <td className={`p-2.5 text-right font-black ${Number(sh.variance) === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {Number(sh.variance) > 0 ? '+' : ''}{formatINR(sh.variance)}
                    </td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${sh.status === 'VARIANCE_ALERT' ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                        {sh.status === 'VARIANCE_ALERT' ? '⚠️ Variance Alert' : '✓ Matched'}
                      </span>
                    </td>
                    <td className="p-2.5">{sh.closed_by || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cash Shift Close Modal */}
      {showShiftModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h4 className="text-base font-bold text-slate-900">🧾 Cash Drawer Shift Reconciliation</h4>
              <button type="button" onClick={() => setShowShiftModal(false)} className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none">&times;</button>
            </div>
            <form onSubmit={handleSaveShiftClose} className="space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-600">Expected Drawer Balance:</span>
                <span className="font-black text-indigo-700 text-sm">{formatINR(effectiveBalance)}</span>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Opening Cash Float (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={openingCashInput}
                  onChange={(e) => setOpeningCashInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="physicalCashCountedInput" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Physical Cash Counted in Drawer (₹) *
                </label>
                <input
                  id="physicalCashCountedInput"
                  aria-label="Physical Cash Counted"
                  type="number"
                  step="0.01"
                  value={physicalCounted}
                  onChange={(e) => setPhysicalCounted(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold"
                  required
                />
                {physicalCounted !== '' && (
                  <p className={`text-xs font-bold mt-1 ${Math.abs((parseFloat(physicalCounted) || 0) - effectiveBalance) <= 1 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    Variance: {(parseFloat(physicalCounted) - effectiveBalance) >= 0 ? '+' : ''}
                    {formatINR((parseFloat(physicalCounted) || 0) - effectiveBalance)}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Denomination / Handover Remarks</label>
                <input
                  type="text"
                  value={shiftNotes}
                  onChange={(e) => setShiftNotes(e.target.value)}
                  placeholder="e.g. 500x100 + 200x50, handed over to Team Lead"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setShowShiftModal(false)} className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-700">Cancel</button>
                <button type="submit" disabled={savingShift} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-extrabold disabled:opacity-50">
                  {savingShift ? 'Saving...' : 'Confirm Shift Close'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Cash Inflow Modal */}
      {showInflowModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h4 className="text-base font-bold text-slate-900">💵 Record Cash Inflow / Outflow</h4>
              <button
                type="button"
                onClick={() => setShowInflowModal(false)}
                className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none"
              >
                &times;
              </button>
            </div>
            {inflowError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-bold">
                {inflowError}
              </div>
            )}
            <form onSubmit={handleSaveCashInflow} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setInflowType('ADD')}
                  className={`py-2 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                    inflowType === 'ADD'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  + Add Cash Inflow
                </button>
                <button
                  type="button"
                  onClick={() => setInflowType('DEDUCT')}
                  className={`py-2 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                    inflowType === 'DEDUCT'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  - Deduct Cash
                </button>
              </div>
              <div>
                <label htmlFor="cashInflowAmountInput" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Cash Amount (₹) *
                </label>
                <input
                  id="cashInflowAmountInput"
                  aria-label="Cash Inflow Amount"
                  type="number"
                  step="0.01"
                  value={inflowAmount}
                  onChange={(e) => setInflowAmount(e.target.value)}
                  placeholder="e.g. 100000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold"
                  required
                />
              </div>
              <div>
                <label htmlFor="cashInflowDateInput" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Date
                </label>
                <input
                  id="cashInflowDateInput"
                  type="date"
                  value={inflowDate}
                  onChange={(e) => setInflowDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="cashInflowNoteInput" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Note / Source
                </label>
                <input
                  id="cashInflowNoteInput"
                  aria-label="Cash Inflow Note"
                  type="text"
                  value={inflowNote}
                  onChange={(e) => setInflowNote(e.target.value)}
                  placeholder="e.g. Opening cash box / Bank withdrawal"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowInflowModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingInflow}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-extrabold shadow-xs disabled:opacity-50"
                >
                  {savingInflow ? 'Saving...' : 'Save Cash Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
