import React, { useState, useMemo } from 'react';

function toLocalDateStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractDateKey(rawDate) {
  if (!rawDate) return '';
  const match = String(rawDate).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(rawDate);
  if (isNaN(parsed.getTime())) return '';
  return toLocalDateStr(parsed);
}

function formatDisplayDate(dateKey) {
  if (!dateKey) return 'No Date';
  const match = String(dateKey).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateKey;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatCurrency(val) {
  return `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function Reports({
  transactions = [],
  billingTransactions = [],
  cardToCardPayments = [],
  expenses = [],
  salaryPayouts = [],
  activeBranch = 'Vijayawada',
  role = 'admin',
}) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activePreset, setActivePreset] = useState('all');
  const [staffFilter, setStaffFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('desc'); // 'desc' | 'asc'

  const todayStr = useMemo(() => toLocalDateStr(new Date()), []);
  const isAdmin = role === 'admin';
  const isInvalidRange = Boolean(fromDate && toDate && fromDate > toDate);

  const applyPreset = (preset) => {
    const now = new Date();
    const today = toLocalDateStr(now);
    setActivePreset(preset);

    if (preset === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
      return;
    }
    if (preset === 'last7') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      setFromDate(toLocalDateStr(start));
      setToDate(today);
      return;
    }
    if (preset === 'thisMonth') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(toLocalDateStr(start));
      setToDate(today);
      return;
    }
    if (preset === 'lastMonth') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      setFromDate(toLocalDateStr(start));
      setToDate(toLocalDateStr(end));
      return;
    }
    if (preset === 'last3Months') {
      const start = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
      setFromDate(toLocalDateStr(start));
      setToDate(today);
    }
  };

  const filteredSwipes = useMemo(() => {
    if (isInvalidRange) return [];
    const hasFilter = Boolean(fromDate || toDate);
    const sQ = staffFilter.trim().toLowerCase();
    const mQ = modeFilter.trim().toLowerCase();
    return (transactions || []).filter((tx) => {
      if (['FAILED', 'REVERSED', 'CHARGEBACK'].includes(String(tx.settlement_status || 'SETTLED').toUpperCase())) return false;
      if (sQ && !String(tx.client_name || '').toLowerCase().includes(sQ)) return false;
      if (mQ && !`${tx.payment_mode || ''} ${tx.payout_dest || ''}`.toLowerCase().includes(mQ)) return false;
      if (!hasFilter) return true;
      const key = extractDateKey(tx.date || tx.created_at);
      if (!key) return false;
      if (fromDate && key < fromDate) return false;
      if (toDate && key > toDate) return false;
      return true;
    });
  }, [transactions, fromDate, toDate, isInvalidRange, staffFilter, modeFilter]);

  const filteredBills = useMemo(() => {
    if (isInvalidRange) return [];
    const hasFilter = Boolean(fromDate || toDate);
    const sQ = staffFilter.trim().toLowerCase();
    const mQ = modeFilter.trim().toLowerCase();
    return (billingTransactions || []).filter((b) => {
      if (['FAILED', 'REFUNDED'].includes(String(b.settlement_status || 'SUCCESS').toUpperCase())) return false;
      if (sQ && !String(b.employee_name || '').toLowerCase().includes(sQ)) return false;
      if (mQ && !`${b.mode_of_pay || ''} ${b.charges_payment_mode || ''}`.toLowerCase().includes(mQ)) return false;
      if (!hasFilter) return true;
      const key = extractDateKey(b.date || b.created_at);
      if (!key) return false;
      if (fromDate && key < fromDate) return false;
      if (toDate && key > toDate) return false;
      return true;
    });
  }, [billingTransactions, fromDate, toDate, isInvalidRange, staffFilter, modeFilter]);

  const filteredC2C = useMemo(() => {
    if (isInvalidRange) return [];
    const hasFilter = Boolean(fromDate || toDate);
    const sQ = staffFilter.trim().toLowerCase();
    const mQ = modeFilter.trim().toLowerCase();
    return (cardToCardPayments || []).filter((c) => {
      if (['FAILED', 'REVERSED', 'CHARGEBACK'].includes(String(c.settlement_status || 'SETTLED').toUpperCase())) return false;
      if (sQ && !String(c.staff_name || '').toLowerCase().includes(sQ)) return false;
      if (mQ && !`${c.gateway || ''} ${c.payment_method || ''}`.toLowerCase().includes(mQ)) return false;
      if (!hasFilter) return true;
      const key = extractDateKey(c.date || c.created_at);
      if (!key) return false;
      if (fromDate && key < fromDate) return false;
      if (toDate && key > toDate) return false;
      return true;
    });
  }, [cardToCardPayments, fromDate, toDate, isInvalidRange, staffFilter, modeFilter]);

  const filteredSalaries = useMemo(() => {
    if (isInvalidRange) return [];
    const hasFilter = Boolean(fromDate || toDate);
    const sQ = staffFilter.trim().toLowerCase();
    return (salaryPayouts || []).filter((s) => {
      if (sQ && !String(s.employee_name || '').toLowerCase().includes(sQ)) return false;
      if (!hasFilter) return true;
      const key = extractDateKey(s.paid_date || (s.month ? `${s.month}-01` : ''));
      if (!key) return true;
      if (fromDate && key < fromDate) return false;
      if (toDate && key > toDate) return false;
      return true;
    });
  }, [salaryPayouts, fromDate, toDate, isInvalidRange, staffFilter]);

  const filteredExpenses = useMemo(() => {
    if (isInvalidRange) return [];
    const hasFilter = Boolean(fromDate || toDate);
    const sQ = staffFilter.trim().toLowerCase();
    return (expenses || []).filter((e) => {
      if (String(e.status || 'APPROVED').toUpperCase() === 'REJECTED') return false;
      if (sQ && !String(e.logged_by || '').toLowerCase().includes(sQ)) return false;
      if (!hasFilter) return true;
      const key = extractDateKey(e.expense_date || e.date || e.created_at);
      if (!key) return false;
      if (fromDate && key < fromDate) return false;
      if (toDate && key > toDate) return false;
      return true;
    });
  }, [expenses, fromDate, toDate, isInvalidRange, staffFilter]);

  const summary = useMemo(() => {
    const swipeVolume = filteredSwipes.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
    const swipeNetCustomerAmt = filteredSwipes.reduce(
      (acc, curr) => acc + (Number(curr.source_id || curr.total_customer_paid || curr.amount) || 0),
      0
    );
    const billVolume = filteredBills.reduce(
      (acc, curr) =>
        acc +
        (Number(curr.total_swipe_amount || 0) > 0
          ? Number(curr.total_swipe_amount)
          : Number(curr.total_bill_amount || 0)),
      0
    );
    const billNetCustomerAmt = filteredBills.reduce(
      (acc, curr) =>
        acc +
        (Number(curr.total_customer_paid || 0) > 0
          ? Number(curr.total_customer_paid)
          : Number(curr.customer_payout_amount || curr.total_paid_amount || curr.total_bill_amount || 0)),
      0
    );
    const c2cVolume = filteredC2C.reduce((acc, curr) => acc + (Number(curr.principal_amount) || 0), 0);
    const c2cNetCustomerAmt = filteredC2C.reduce(
      (acc, curr) => acc + (Number(curr.customer_payout_amount || curr.principal_amount) || 0),
      0
    );
    const totalVolume = swipeVolume + billVolume + c2cVolume;
    const totalNetCustomerAmt = swipeNetCustomerAmt + billNetCustomerAmt + c2cNetCustomerAmt;
    const swipeProfit = isAdmin ? filteredSwipes.reduce((acc, curr) => acc + (Number(curr.profit_made) || 0), 0) : 0;
    const billProfit = isAdmin ? filteredBills.reduce((acc, curr) => acc + (Number(curr.total_profit) || 0), 0) : 0;
    const c2cProfit = isAdmin ? filteredC2C.reduce((acc, curr) => acc + (Number(curr.profit_made) || 0), 0) : 0;
    const totalProfit = swipeProfit + billProfit + c2cProfit;
    const totalPgCosts = isAdmin
      ? filteredSwipes.reduce((acc, curr) => acc + (Number(curr.platform_charge) || 0), 0) +
        filteredBills.reduce((acc, curr) => acc + (Number(curr.total_pg_charges) || 0), 0) +
        filteredC2C.reduce((acc, curr) => acc + (Number(curr.platform_charge) || 0), 0)
      : 0;
    const totalExpenses = isAdmin ? filteredExpenses.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0) : 0;
    const totalSalariesPaid = isAdmin ? filteredSalaries.reduce((acc, curr) => acc + (Number(curr.amount_paid) || 0), 0) : 0;
    const netProfitAfterExpenses = totalProfit - totalExpenses;
    const netProfitAfterAll = totalProfit - totalExpenses - totalSalariesPaid;
    const totalRecords = filteredSwipes.length + filteredBills.length + filteredC2C.length;

    return {
      swipeVolume,
      swipeNetCustomerAmt,
      billVolume,
      billNetCustomerAmt,
      c2cVolume,
      c2cNetCustomerAmt,
      totalVolume,
      totalNetCustomerAmt,
      swipeProfit,
      billProfit,
      c2cProfit,
      totalProfit,
      totalPgCosts,
      totalExpenses,
      totalSalariesPaid,
      netProfitAfterExpenses,
      netProfitAfterAll,
      totalRecords,
    };
  }, [filteredSwipes, filteredBills, filteredC2C, filteredExpenses, filteredSalaries, isAdmin]);

  const dateWiseRows = useMemo(() => {
    const map = {};

    const ensureDay = (key) => {
      const safeKey = key || 'NO_DATE';
      if (!map[safeKey]) {
        map[safeKey] = {
          dateKey: key,
          swipeCount: 0,
          swipeVolume: 0,
          swipeProfit: 0,
          billCount: 0,
          billVolume: 0,
          billProfit: 0,
          c2cCount: 0,
          c2cVolume: 0,
          netCustomerAmt: 0,
          expenseAmount: 0,
          expenseCount: 0,
          totalVolume: 0,
          totalProfit: 0,
          netProfitAfterExpenses: 0,
          totalCount: 0,
        };
      }
      return map[safeKey];
    };

    filteredSwipes.forEach((tx) => {
      const key = extractDateKey(tx.date || tx.created_at);
      const day = ensureDay(key);
      const vol = Number(tx.amount) || 0;
      const netAmt = Number(tx.source_id || tx.total_customer_paid || tx.amount) || 0;
      const prof = isAdmin ? Number(tx.profit_made) || 0 : 0;
      day.swipeCount += 1;
      day.swipeVolume += vol;
      day.swipeProfit += prof;
      day.netCustomerAmt += netAmt;
      day.totalVolume += vol;
      day.totalProfit += prof;
      day.netProfitAfterExpenses += prof;
      day.totalCount += 1;
    });

    filteredBills.forEach((b) => {
      const key = extractDateKey(b.date || b.created_at);
      const day = ensureDay(key);
      const vol =
        Number(b.total_swipe_amount || 0) > 0
          ? Number(b.total_swipe_amount)
          : Number(b.total_bill_amount || 0);
      const netAmt =
        Number(b.total_customer_paid || 0) > 0
          ? Number(b.total_customer_paid)
          : Number(b.customer_payout_amount || b.total_paid_amount || b.total_bill_amount || 0);
      const prof = isAdmin ? Number(b.total_profit) || 0 : 0;
      day.billCount += 1;
      day.billVolume += vol;
      day.billProfit += prof;
      day.netCustomerAmt += netAmt;
      day.totalVolume += vol;
      day.totalProfit += prof;
      day.netProfitAfterExpenses += prof;
      day.totalCount += 1;
    });

    filteredC2C.forEach((c) => {
      const key = extractDateKey(c.date || c.created_at);
      const day = ensureDay(key);
      const vol = Number(c.principal_amount) || 0;
      const netAmt = Number(c.customer_payout_amount || c.principal_amount) || 0;
      const prof = isAdmin ? Number(c.profit_made) || 0 : 0;
      day.swipeCount += 1;
      day.swipeVolume += vol;
      day.c2cCount += 1;
      day.c2cVolume += vol;
      day.swipeProfit += prof;
      day.netCustomerAmt += netAmt;
      day.totalVolume += vol;
      day.totalProfit += prof;
      day.netProfitAfterExpenses += prof;
      day.totalCount += 1;
    });

    if (isAdmin) {
      filteredExpenses.forEach((exp) => {
        const key = extractDateKey(exp.expense_date || exp.date || exp.created_at);
        const day = ensureDay(key);
        const amt = Number(exp.amount) || 0;
        day.expenseAmount += amt;
        day.expenseCount += 1;
        day.netProfitAfterExpenses -= amt;
      });
    }

    const rows = Object.values(map);
    rows.sort((a, b) => {
      if (!a.dateKey && !b.dateKey) return 0;
      if (!a.dateKey) return 1;
      if (!b.dateKey) return -1;
      return sortOrder === 'desc'
        ? b.dateKey.localeCompare(a.dateKey)
        : a.dateKey.localeCompare(b.dateKey);
    });
    return rows;
  }, [filteredSwipes, filteredBills, filteredC2C, filteredExpenses, sortOrder, isAdmin]);

  const activeRangeLabel = useMemo(() => {
    if (isInvalidRange) return 'Invalid Date Range';
    if (fromDate && toDate) {
      return `${formatDisplayDate(fromDate)} – ${formatDisplayDate(toDate)}`;
    }
    if (fromDate) return `From ${formatDisplayDate(fromDate)}`;
    if (toDate) return `Up to ${formatDisplayDate(toDate)}`;
    return 'All Dates';
  }, [fromDate, toDate, isInvalidRange]);

  const handleDownloadCSV = () => {
    if (dateWiseRows.length === 0) return;

    const escapeCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const headers = isAdmin
      ? [
          'Date',
          'Swipe Count',
          'Swipe Volume (INR)',
          'Swipe Profit (INR)',
          'Bill Count',
          'Bill Volume (INR)',
          'Bill Profit (INR)',
          'Branch Expenses (INR)',
          'Total Entries',
          'Total Volume (INR)',
          'Gross Profit (INR)',
          'Net Profit After Expenses (INR)',
        ]
      : [
          'Date',
          'Swipe Count',
          'Swipe Volume (INR)',
          'Bill Count',
          'Bill Volume (INR)',
          'C2C Count',
          'C2C Volume (INR)',
          'Total Entries',
          'Net Customer Amount (INR)',
          'Total Volume (INR)',
        ];

    const bodyRows = dateWiseRows.map((r) =>
      isAdmin
        ? [
            r.dateKey || 'No Date',
            r.swipeCount,
            r.swipeVolume.toFixed(2),
            r.swipeProfit.toFixed(2),
            r.billCount,
            r.billVolume.toFixed(2),
            r.billProfit.toFixed(2),
            r.expenseAmount.toFixed(2),
            r.totalCount,
            r.totalVolume.toFixed(2),
            r.totalProfit.toFixed(2),
            r.netProfitAfterExpenses.toFixed(2),
          ]
        : [
            r.dateKey || 'No Date',
            r.swipeCount - r.c2cCount,
            (r.swipeVolume - r.c2cVolume).toFixed(2),
            r.billCount,
            r.billVolume.toFixed(2),
            r.c2cCount,
            r.c2cVolume.toFixed(2),
            r.totalCount,
            r.netCustomerAmt.toFixed(2),
            r.totalVolume.toFixed(2),
          ]
    );

    const totalRow = isAdmin
      ? [
          'TOTAL',
          filteredSwipes.length,
          summary.swipeVolume.toFixed(2),
          summary.swipeProfit.toFixed(2),
          filteredBills.length,
          summary.billVolume.toFixed(2),
          summary.billProfit.toFixed(2),
          summary.totalExpenses.toFixed(2),
          summary.totalRecords,
          summary.totalVolume.toFixed(2),
          summary.totalProfit.toFixed(2),
          summary.netProfitAfterExpenses.toFixed(2),
        ]
      : [
          'TOTAL',
          filteredSwipes.length,
          summary.swipeVolume.toFixed(2),
          filteredBills.length,
          summary.billVolume.toFixed(2),
          filteredC2C.length,
          summary.c2cVolume.toFixed(2),
          summary.totalRecords,
          summary.totalNetCustomerAmt.toFixed(2),
          summary.totalVolume.toFixed(2),
        ];

    const csvContent = [headers, ...bodyRows, totalRow]
      .map((row) => row.map(escapeCell).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const rangeTag =
      fromDate || toDate
        ? `${fromDate || 'start'}_to_${toDate || 'end'}`
        : 'all_dates';
    link.setAttribute(
      'download',
      `${activeBranch.toLowerCase().replace(/\s+/g, '_')}_${isAdmin ? 'pnl' : 'net_amount'}_report_${rangeTag}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & Summary Card */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4 sm:space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-lg sm:text-xl font-bold text-slate-800">
                {isAdmin ? `${activeBranch} Financial Reports & P&L` : `${activeBranch} Activity & Net Amount Reports`}
              </h3>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                {activeRangeLabel}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              {isAdmin
                ? `Comprehensive summary and date-wise profit spread breakdown for ${activeBranch} branch.`
                : `Summary and date-wise net transaction amounts (excluding profit) for ${activeBranch} branch.`}
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadCSV}
            disabled={dateWiseRows.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition self-start lg:self-auto"
          >
            <span>Export Date-Wise CSV</span>
          </button>
        </div>

        {/* Date Range Filter Bar */}
        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col">
              <label
                htmlFor="report-from-date"
                className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1"
              >
                From Date
              </label>
              <input
                id="report-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setActivePreset('custom');
                }}
                className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-col">
              <label
                htmlFor="report-to-date"
                className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1"
              >
                To Date
              </label>
              <input
                id="report-to-date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setActivePreset('custom');
                }}
                className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applyPreset('all')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  !fromDate && !toDate
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                All Time
              </button>
              <button
                type="button"
                onClick={() => applyPreset('today')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  fromDate === todayStr && toDate === todayStr
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => applyPreset('last7')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  activePreset === 'last7'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Last 7 Days
              </button>
              <button
                type="button"
                onClick={() => applyPreset('thisMonth')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  activePreset === 'thisMonth'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => applyPreset('lastMonth')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  activePreset === 'lastMonth'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Last Month
              </button>
              <button
                type="button"
                onClick={() => applyPreset('last3Months')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  activePreset === 'last3Months'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Last 3 Months
              </button>
              {(fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition cursor-pointer"
                >
                  Clear Range
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {isAdmin && (
              <input
                type="text"
                aria-label="Filter Report by Staff"
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
                placeholder="Filter by Staff / Employee..."
                className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 w-52"
              />
            )}
            <input
              type="text"
              aria-label="Filter Report by Gateway or Mode"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              placeholder="Filter Gateway / Mode (e.g. N1 PAY, CASH)..."
              className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 w-64"
            />
            {(staffFilter || modeFilter) && (
              <button
                type="button"
                onClick={() => {
                  setStaffFilter('');
                  setModeFilter('');
                }}
                className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
              >
                Clear Dimension Filters
              </button>
            )}
          </div>

          {isInvalidRange && (
            <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              From Date cannot be later than To Date. Please adjust the range to view report figures.
            </div>
          )}
        </div>

        {/* Summary KPI Cards */}
        {isAdmin ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-xs text-slate-500 font-semibold uppercase">
                Total Volume Processed
              </span>
              <h4 className="text-2xl font-bold text-slate-800 mt-1">
                {formatCurrency(summary.totalVolume)}
              </h4>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Swipes: ₹{summary.swipeVolume.toLocaleString('en-IN')} • Bills: ₹
                {summary.billVolume.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-xs text-slate-500 font-semibold uppercase">
                Total Profit Realized
              </span>
              <h4 className="text-2xl font-bold text-emerald-600 mt-1">
                {formatCurrency(summary.totalProfit)}
              </h4>
              <span className="text-[11px] text-emerald-700 mt-1 block">
                Swipes: ₹{summary.swipeProfit.toLocaleString('en-IN')} • Bills: ₹
                {summary.billProfit.toLocaleString('en-IN')} • C2C: ₹{summary.c2cProfit.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-4 bg-rose-50/70 rounded-lg border border-rose-200">
              <span className="text-xs text-rose-700 font-semibold uppercase">
                Total Branch Expenses
              </span>
              <h4 className="text-2xl font-bold text-rose-700 mt-1">
                {formatCurrency(summary.totalExpenses)}
              </h4>
              <span className="text-[11px] text-rose-600 mt-1 block">
                {filteredExpenses.length} {filteredExpenses.length === 1 ? 'Expense' : 'Expenses'} • Salaries Paid: {formatCurrency(summary.totalSalariesPaid)}
              </span>
            </div>
            <div className="p-4 bg-emerald-50/70 rounded-lg border border-emerald-200">
              <span className="text-xs text-emerald-800 font-semibold uppercase">
                Net P&amp;L (After Expenses)
              </span>
              <h4 className="text-2xl font-bold text-emerald-700 mt-1">
                {formatCurrency(summary.netProfitAfterExpenses)}
              </h4>
              <span className="text-[11px] text-emerald-700 mt-1 block">
                After Expenses &amp; Salaries: <strong>{formatCurrency(summary.netProfitAfterAll)}</strong> • PG Costs: {formatCurrency(summary.totalPgCosts)}
              </span>
            </div>
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-xs text-slate-500 font-semibold uppercase">
                Total Records
              </span>
              <h4 className="text-2xl font-bold text-slate-800 mt-1">
                {summary.totalRecords} Entries
              </h4>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {filteredSwipes.length} Swipes • {filteredBills.length} Bills • {filteredC2C.length} C2C
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-xs text-slate-500 font-semibold uppercase">
                Total Volume Processed
              </span>
              <h4 className="text-2xl font-bold text-slate-800 mt-1">
                {formatCurrency(summary.totalVolume)}
              </h4>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Swipes: ₹{summary.swipeVolume.toLocaleString('en-IN')} • Bills: ₹
                {summary.billVolume.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-4 bg-indigo-50/70 rounded-lg border border-indigo-200">
              <span className="text-xs text-indigo-800 font-semibold uppercase">
                Net Customer Amount
              </span>
              <h4 className="text-2xl font-bold text-indigo-700 mt-1">
                {formatCurrency(summary.totalNetCustomerAmt)}
              </h4>
              <span className="text-[11px] text-indigo-700 mt-1 block">
                Excludes profit &amp; PG margins
              </span>
            </div>
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-xs text-slate-500 font-semibold uppercase">
                Card-to-Card Volume
              </span>
              <h4 className="text-2xl font-bold text-slate-800 mt-1">
                {formatCurrency(summary.c2cVolume)}
              </h4>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {filteredC2C.length} {filteredC2C.length === 1 ? 'Transfer' : 'Transfers'}
              </span>
            </div>
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-xs text-slate-500 font-semibold uppercase">
                Total Records
              </span>
              <h4 className="text-2xl font-bold text-slate-800 mt-1">
                {summary.totalRecords} Entries
              </h4>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {filteredSwipes.length} Swipes • {filteredBills.length} Bills • {filteredC2C.length} C2C
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Date-Wise Breakdown Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h4 className="text-base font-bold text-slate-800">
              {isAdmin ? 'Date-Wise Profit & Volume Breakdown' : 'Date-Wise Net Amount & Volume Breakdown'}
            </h4>
            <p className="text-xs text-slate-500">
              Day-by-day summary ({dateWiseRows.length}{' '}
              {dateWiseRows.length === 1 ? 'day' : 'days'}) for {activeRangeLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 transition self-start sm:self-auto"
          >
            Sort: {sortOrder === 'desc' ? 'Newest First ↓' : 'Oldest First ↑'}
          </button>
        </div>

        {dateWiseRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {isInvalidRange
              ? 'No report rows shown because From Date is after To Date.'
              : 'No swipe or billing records found for the selected date range.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3 text-right">Swipes</th>
                  <th className="px-5 py-3 text-right">Swipe Volume</th>
                  {isAdmin && <th className="px-5 py-3 text-right">Swipe Profit</th>}
                  <th className="px-5 py-3 text-right">Bills</th>
                  <th className="px-5 py-3 text-right">Bill Volume</th>
                  {isAdmin && <th className="px-5 py-3 text-right">Bill Profit</th>}
                  {!isAdmin && <th className="px-5 py-3 text-right">C2C</th>}
                  {!isAdmin && <th className="px-5 py-3 text-right">C2C Volume</th>}
                  {!isAdmin && <th className="px-5 py-3 text-right">Net Customer Amt</th>}
                  <th className="px-5 py-3 text-right">Total Volume</th>
                  {isAdmin && <th className="px-5 py-3 text-right">Gross Profit</th>}
                  {isAdmin && <th className="px-5 py-3 text-right">Expenses</th>}
                  {isAdmin && <th className="px-5 py-3 text-right">Net P&amp;L</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {dateWiseRows.map((row) => (
                  <tr
                    key={row.dateKey || 'NO_DATE'}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="px-5 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      {formatDisplayDate(row.dateKey)}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-600 tabular-nums">
                      {isAdmin ? row.swipeCount : row.swipeCount - row.c2cCount}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-700 tabular-nums">
                      {formatCurrency(isAdmin ? row.swipeVolume : row.swipeVolume - row.c2cVolume)}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3 text-right text-emerald-700 font-medium tabular-nums">
                        {formatCurrency(row.swipeProfit)}
                      </td>
                    )}
                    <td className="px-5 py-3 text-right text-slate-600 tabular-nums">
                      {row.billCount}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-700 tabular-nums">
                      {formatCurrency(row.billVolume)}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3 text-right text-emerald-700 font-medium tabular-nums">
                        {formatCurrency(row.billProfit)}
                      </td>
                    )}
                    {!isAdmin && (
                      <td className="px-5 py-3 text-right text-slate-600 tabular-nums">
                        {row.c2cCount}
                      </td>
                    )}
                    {!isAdmin && (
                      <td className="px-5 py-3 text-right text-slate-700 tabular-nums">
                        {formatCurrency(row.c2cVolume)}
                      </td>
                    )}
                    {!isAdmin && (
                      <td className="px-5 py-3 text-right font-semibold text-indigo-700 tabular-nums">
                        {formatCurrency(row.netCustomerAmt)}
                      </td>
                    )}
                    <td className="px-5 py-3 text-right font-semibold text-slate-800 tabular-nums">
                      {formatCurrency(row.totalVolume)}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3 text-right font-bold text-emerald-600 tabular-nums">
                        {formatCurrency(row.totalProfit)}
                      </td>
                    )}
                    {isAdmin && (
                      <td className="px-5 py-3 text-right font-semibold text-rose-600 tabular-nums">
                        {formatCurrency(row.expenseAmount)}
                      </td>
                    )}
                    {isAdmin && (
                      <td className="px-5 py-3 text-right font-bold text-emerald-700 tabular-nums">
                        {formatCurrency(row.netProfitAfterExpenses)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 text-sm font-bold text-slate-800">
                  <td className="px-5 py-3.5">Range Total</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">
                    {filteredSwipes.length}
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums">
                    {formatCurrency(summary.swipeVolume)}
                  </td>
                  {isAdmin && (
                    <td className="px-5 py-3.5 text-right text-emerald-700 tabular-nums">
                      {formatCurrency(summary.swipeProfit)}
                    </td>
                  )}
                  <td className="px-5 py-3.5 text-right tabular-nums">
                    {filteredBills.length}
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums">
                    {formatCurrency(summary.billVolume)}
                  </td>
                  {isAdmin && (
                    <td className="px-5 py-3.5 text-right text-emerald-700 tabular-nums">
                      {formatCurrency(summary.billProfit)}
                    </td>
                  )}
                  {!isAdmin && (
                    <td className="px-5 py-3.5 text-right tabular-nums">
                      {filteredC2C.length}
                    </td>
                  )}
                  {!isAdmin && (
                    <td className="px-5 py-3.5 text-right tabular-nums">
                      {formatCurrency(summary.c2cVolume)}
                    </td>
                  )}
                  {!isAdmin && (
                    <td className="px-5 py-3.5 text-right text-indigo-700 tabular-nums">
                      {formatCurrency(summary.totalNetCustomerAmt)}
                    </td>
                  )}
                  <td className="px-5 py-3.5 text-right tabular-nums">
                    {formatCurrency(summary.totalVolume)}
                  </td>
                  {isAdmin && (
                    <td className="px-5 py-3.5 text-right text-emerald-700 tabular-nums">
                      {formatCurrency(summary.totalProfit)}
                    </td>
                  )}
                  {isAdmin && (
                    <td className="px-5 py-3.5 text-right text-rose-700 tabular-nums">
                      {formatCurrency(summary.totalExpenses)}
                    </td>
                  )}
                  {isAdmin && (
                    <td className="px-5 py-3.5 text-right text-emerald-700 tabular-nums">
                      {formatCurrency(summary.netProfitAfterExpenses)}
                    </td>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
