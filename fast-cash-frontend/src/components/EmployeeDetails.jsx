import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { API_BASE_URL, formatTimestampIST } from '../api';
import AttendanceSalarySummaryCard from './AttendanceSalarySummaryCard';

function formatCurrency(val) {
  return `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function EmployeeDetails({
  directory = [],
  transactions = [],
  billingTransactions = [],
  cardToCardPayments = [],
  activeBranch = 'Vijayawada',
  role = 'admin',
  currentUser = '',
}) {
  const isAdmin = role === 'admin';

  // Fetch complete career data across all branches when opened by Admin
  const [allDirectory, setAllDirectory] = useState(directory);
  const [allSwipes, setAllSwipes] = useState(transactions);
  const [allBills, setAllBills] = useState(billingTransactions);
  const [allC2C, setAllC2C] = useState(cardToCardPayments);
  const [loadingCareer, setLoadingCareer] = useState(false);

  const [employeeSearch, setEmployeeSearch] = useState('');
  const [selectedEmployeeKey, setSelectedEmployeeKey] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL'); // 'ALL' | 'Vijayawada' | 'Bhavanipuram'
  const [recordTypeFilter, setRecordTypeFilter] = useState('all'); // 'all' | 'swipes' | 'bills' | 'c2c'
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [recordSearch, setRecordSearch] = useState('');

  useEffect(() => {
    setAllDirectory((prev) => (Array.isArray(directory) && directory.length > 0 ? directory : prev));
  }, [directory]);

  useEffect(() => {
    setAllSwipes((prev) => (Array.isArray(transactions) && transactions.length > 0 && prev.length === 0 ? transactions : prev));
  }, [transactions]);

  useEffect(() => {
    setAllBills((prev) => (Array.isArray(billingTransactions) && billingTransactions.length > 0 && prev.length === 0 ? billingTransactions : prev));
  }, [billingTransactions]);

  useEffect(() => {
    setAllC2C((prev) => (Array.isArray(cardToCardPayments) && cardToCardPayments.length > 0 && prev.length === 0 ? cardToCardPayments : prev));
  }, [cardToCardPayments]);

  const loadCareerData = React.useCallback(async () => {
    if (!isAdmin) return;
    setLoadingCareer(true);
    try {
      const headers = { 'X-User-Role': role, 'X-User-Branch': activeBranch };
      const [dirRes, txnRes, billRes, c2cRes] = await Promise.all([
        axios.get(`${API_BASE_URL}directory/`, { headers }).catch(() => null),
        axios.get(`${API_BASE_URL}transactions/`, { headers }).catch(() => null),
        axios.get(`${API_BASE_URL}billing/`, { headers }).catch(() => null),
        axios.get(`${API_BASE_URL}card-to-card/`, { headers }).catch(() => null),
      ]);
      if (dirRes && Array.isArray(dirRes.data)) {
        setAllDirectory(dirRes.data);
      }
      if (txnRes && Array.isArray(txnRes.data)) {
        setAllSwipes(txnRes.data);
      }
      if (billRes && Array.isArray(billRes.data)) {
        setAllBills(billRes.data);
      }
      if (c2cRes && Array.isArray(c2cRes.data)) {
        setAllC2C(c2cRes.data);
      }
    } finally {
      setLoadingCareer(false);
    }
  }, [isAdmin, role, activeBranch]);

  useEffect(() => {
    loadCareerData();
  }, [loadCareerData]);

  // Build unified employee profiles from Directory + any historical staff names in Swipes/Bills
  const employeeProfiles = useMemo(() => {
    const profiles = [];
    const knownTokens = new Set();

    (allDirectory || []).forEach((emp) => {
      if (!emp || (!emp.name && !emp.username)) return;
      const categoryLower = (emp.category || '').trim().toLowerCase();
      if (categoryLower === 'admin' && (emp.username || '').toLowerCase() === 'admin') return;

      const name = String(emp.name || emp.username || '').trim();
      const username = String(emp.username || '').trim();
      const aliases = Array.from(
        new Set([name.toLowerCase(), username.toLowerCase()].filter(Boolean))
      );
      aliases.forEach((a) => knownTokens.add(a));

      profiles.push({
        key: `dir-${emp.id || name.toLowerCase()}`,
        id: emp.id,
        name,
        username,
        phone: emp.phone || '',
        email: emp.email || '',
        branch: emp.branch || 'Vijayawada',
        category: emp.category || 'Staff',
        monthly_salary: Number(emp.monthly_salary || 0),
        is_active: emp.is_active !== false,
        aliases,
        fromDirectory: true,
      });
    });

    // Include historical staff names from records that are not in Directory (e.g., past staff or CSV imports)
    const addHistoricalIfMissing = (rawName, branchName) => {
      const clean = String(rawName || '').trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (knownTokens.has(lower)) return;
      knownTokens.add(lower);
      profiles.push({
        key: `hist-${lower}`,
        id: null,
        name: clean,
        username: '',
        phone: '',
        email: '',
        branch: branchName || 'Vijayawada',
        category: 'Historical / Imported',
        monthly_salary: 0,
        is_active: false,
        aliases: [lower],
        fromDirectory: false,
      });
    };

    (allSwipes || []).forEach((tx) => addHistoricalIfMissing(tx.client_name, tx.branch));
    (allBills || []).forEach((b) => addHistoricalIfMissing(b.employee_name, b.branch));
    (allC2C || []).forEach((c2c) => addHistoricalIfMissing(c2c.staff_name, c2c.branch));

    // Pre-calculate quick career totals per profile
    return profiles
      .map((prof) => {
        const aliasSet = new Set(prof.aliases);
        const empSwipes = (allSwipes || []).filter((tx) =>
          aliasSet.has(String(tx.client_name || '').trim().toLowerCase())
        );
        const empBills = (allBills || []).filter((b) =>
          aliasSet.has(String(b.employee_name || '').trim().toLowerCase())
        );
        const empC2C = (allC2C || []).filter((c) =>
          aliasSet.has(String(c.staff_name || '').trim().toLowerCase())
        );

        const swipeVolume = empSwipes.reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
        const swipeProfit = empSwipes.reduce((s, tx) => s + (Number(tx.profit_made) || 0), 0);
        const billVolume = empBills.reduce(
          (s, b) =>
            s +
            (Number(b.total_swipe_amount || 0) > 0
              ? Number(b.total_swipe_amount)
              : Number(b.total_bill_amount || 0)),
          0
        );
        const billProfit = empBills.reduce((s, b) => s + (Number(b.total_profit) || 0), 0);
        const c2cVolume = empC2C.reduce((s, c) => s + (Number(c.principal_amount) || 0), 0);
        const c2cProfit = empC2C.reduce((s, c) => s + (Number(c.profit_made) || 0), 0);

        return {
          ...prof,
          totalSwipes: empSwipes.length,
          totalBills: empBills.length,
          totalC2C: empC2C.length,
          totalTransactions: empSwipes.length + empBills.length + empC2C.length,
          totalVolume: swipeVolume + billVolume + c2cVolume,
          totalProfit: swipeProfit + billProfit + c2cProfit,
        };
      })
      .sort((a, b) => b.totalTransactions - a.totalTransactions || a.name.localeCompare(b.name));
  }, [allDirectory, allSwipes, allBills, allC2C]);

  // Filter employees by search query
  const matchingEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return employeeProfiles;
    return employeeProfiles.filter(
      (emp) =>
        emp.name.toLowerCase().includes(q) ||
        emp.username.toLowerCase().includes(q) ||
        emp.phone.toLowerCase().includes(q) ||
        emp.branch.toLowerCase().includes(q) ||
        emp.category.toLowerCase().includes(q)
    );
  }, [employeeProfiles, employeeSearch]);

  // Auto-select first matching employee when none selected or when search narrows down
  const selectedEmployee = useMemo(() => {
    if (selectedEmployeeKey) {
      const found = employeeProfiles.find((p) => p.key === selectedEmployeeKey);
      if (found) return found;
    }
    return matchingEmployees[0] || null;
  }, [selectedEmployeeKey, employeeProfiles, matchingEmployees]);

  // Build unified career activity records for the selected employee (with branch, date, and search filters)
  const careerRecords = useMemo(() => {
    if (!selectedEmployee) return [];
    const aliasSet = new Set(selectedEmployee.aliases);
    const list = [];

    (allSwipes || []).forEach((tx) => {
      if (!aliasSet.has(String(tx.client_name || '').trim().toLowerCase())) return;
      list.push({
        uid: `swipe-${tx.id}`,
        id: tx.id,
        type: 'swipe',
        typeLabel: 'Card Swipe',
        date: String(tx.date || '').slice(0, 10),
        createdAt: tx.created_at || null,
        branch: tx.branch || 'Vijayawada',
        customerName: tx.customer_name || '—',
        customerPhone: tx.payout_dest || '',
        cardInfo: [tx.bank_issuer, tx.network, tx.last_4_digits ? `[${tx.last_4_digits}]` : '']
          .filter(Boolean)
          .join(' • '),
        gateway: [tx.payment_mode || tx.transaction_type, tx.sub_gateway].filter(Boolean).join(' / '),
        principalOrDue: Number(tx.amount || 0),
        volume: Number(tx.amount || 0),
        custRate: tx.rate !== undefined && tx.rate !== null ? `${tx.rate}%` : '—',
        ourRate:
          tx.original_charges !== undefined && tx.original_charges !== null
            ? `${tx.original_charges}%`
            : '—',
        feeCharged: Number(tx.platform_charge || 0),
        profit: Number(tx.profit_made || 0),
        status: tx.is_verified ? 'Verified' : 'Unchecked',
      });
    });

    (allBills || []).forEach((b) => {
      if (!aliasSet.has(String(b.employee_name || '').trim().toLowerCase())) return;
      const vol =
        Number(b.total_swipe_amount || 0) > 0
          ? Number(b.total_swipe_amount)
          : Number(b.total_bill_amount || 0);
      const swipeGateways = Array.isArray(b.swipe_splits)
        ? b.swipe_splits
            .map((s) => (s.sub_gateway ? `${s.gateway} / ${s.sub_gateway}` : s.gateway))
            .filter(Boolean)
        : [];
      const billGateways = Array.isArray(b.bill_splits)
        ? b.bill_splits.map((s) => s.gateway).filter(Boolean)
        : [];

      list.push({
        uid: `bill-${b.id}`,
        id: b.id,
        type: 'bill',
        typeLabel: 'Bills Management',
        date: String(b.date || '').slice(0, 10),
        createdAt: b.created_at || null,
        branch: b.branch || 'Vijayawada',
        customerName: b.customer_name || '—',
        customerPhone: b.customer_phone || '',
        cardInfo: [b.cc_bank, b.card_type, b.cc_last_4 ? `[${b.cc_last_4}]` : '']
          .filter(Boolean)
          .join(' • '),
        gateway:
          Array.from(new Set([...swipeGateways, ...billGateways])).join(', ') || 'Billing Case',
        principalOrDue: Number(b.total_bill_amount || 0),
        volume: vol,
        custRate:
          Array.isArray(b.swipe_splits) && b.swipe_splits.length > 0
            ? `${b.swipe_splits[0].cust_rate ?? 0}%`
            : '—',
        ourRate:
          Array.isArray(b.swipe_splits) && b.swipe_splits.length > 0
            ? `${b.swipe_splits[0].orig_rate ?? 0}%`
            : '—',
        feeCharged: Number(b.total_pg_charges || 0),
        profit: Number(b.total_profit || 0),
        status: b.bill_status || 'PENDING',
      });
    });

    (allC2C || []).forEach((c) => {
      if (!aliasSet.has(String(c.staff_name || '').trim().toLowerCase())) return;
      const srcDesc = `${c.source_card_bank || 'SRC'} [${c.source_card_last4 || ''}]`;
      const dstDesc = `${c.target_card_bank || 'DST'} [${c.target_card_last4 || ''}]`;
      list.push({
        uid: `c2c-${c.id}`,
        id: c.id,
        type: 'c2c',
        typeLabel: 'Card to Card',
        date: String(c.date || '').slice(0, 10),
        createdAt: c.created_at || null,
        branch: c.branch || 'Vijayawada',
        customerName: c.customer_name || '—',
        customerPhone: c.customer_phone || '',
        cardInfo: `${srcDesc} → ${dstDesc}`,
        gateway: [c.gateway, c.sub_gateway].filter(Boolean).join(' / '),
        principalOrDue: Number(c.principal_amount || 0),
        volume: Number(c.principal_amount || 0),
        custRate:
          c.customer_charge_rate !== undefined && c.customer_charge_rate !== null
            ? `${c.customer_charge_rate}%`
            : '—',
        ourRate:
          c.our_charge_rate !== undefined && c.our_charge_rate !== null
            ? `${c.our_charge_rate}%`
            : '—',
        feeCharged: Number(c.platform_charge || 0),
        profit: Number(c.profit_made || 0),
        status: c.is_verified ? 'Verified' : 'Unchecked',
      });
    });

    return list
      .filter((item) => {
        if (branchFilter !== 'ALL' && item.branch.toLowerCase() !== branchFilter.toLowerCase()) {
          return false;
        }
        if (recordTypeFilter === 'swipes' && item.type !== 'swipe') return false;
        if (recordTypeFilter === 'bills' && item.type !== 'bill') return false;
        if (recordTypeFilter === 'c2c' && item.type !== 'c2c') return false;
        if (fromDate && (!item.date || item.date < fromDate)) return false;
        if (toDate && (!item.date || item.date > toDate)) return false;
        if (recordSearch.trim()) {
          const q = recordSearch.trim().toLowerCase();
          const hay = `${item.customerName} ${item.customerPhone} ${item.cardInfo} ${item.gateway} ${item.branch} ${item.status} ${item.typeLabel}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || Number(b.id || 0) - Number(a.id || 0));
  }, [selectedEmployee, allSwipes, allBills, allC2C, branchFilter, recordTypeFilter, fromDate, toDate, recordSearch]);

  const careerStats = useMemo(() => {
    let swipeCount = 0;
    let swipeVolume = 0;
    let swipeProfit = 0;
    let billCount = 0;
    let billVolume = 0;
    let billProfit = 0;
    let c2cCount = 0;
    let c2cVolume = 0;
    let c2cProfit = 0;
    const activeDays = new Set();
    let firstDate = '';
    let lastDate = '';

    careerRecords.forEach((r) => {
      if (r.date) {
        activeDays.add(r.date);
        if (!firstDate || r.date < firstDate) firstDate = r.date;
        if (!lastDate || r.date > lastDate) lastDate = r.date;
      }
      if (r.type === 'swipe') {
        swipeCount += 1;
        swipeVolume += r.volume;
        swipeProfit += r.profit;
      } else if (r.type === 'bill') {
        billCount += 1;
        billVolume += r.volume;
        billProfit += r.profit;
      } else if (r.type === 'c2c') {
        c2cCount += 1;
        c2cVolume += r.volume;
        c2cProfit += r.profit;
      }
    });

    return {
      totalCount: swipeCount + billCount + c2cCount,
      swipeCount,
      swipeVolume,
      swipeProfit,
      billCount,
      billVolume,
      billProfit,
      c2cCount,
      c2cVolume,
      c2cProfit,
      totalVolume: swipeVolume + billVolume + c2cVolume,
      totalProfit: swipeProfit + billProfit + c2cProfit,
      activeDays: activeDays.size,
      firstDate,
      lastDate,
    };
  }, [careerRecords]);

  const handleExportCSV = () => {
    if (!selectedEmployee || careerRecords.length === 0) return;

    const headers = [
      'Employee',
      'Date',
      'Branch',
      'Type',
      'Customer',
      'Card / Phone Info',
      'Gateway / Sub-Gateway',
      'Volume (INR)',
      'Cust Rate',
      'Our Rate',
      'Charges (INR)',
      'Net Profit (INR)',
      'Status',
    ];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const rows = careerRecords.map((r) => [
      esc(selectedEmployee.name),
      esc(r.date || ''),
      esc(r.branch),
      esc(r.typeLabel),
      esc(r.customerName),
      esc(r.cardInfo || r.customerPhone),
      esc(r.gateway),
      esc(r.volume.toFixed(2)),
      esc(r.custRate),
      esc(r.ourRate),
      esc(r.feeCharged.toFixed(2)),
      esc(r.profit.toFixed(2)),
      esc(r.status),
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `Employee_Career_${selectedEmployee.name.replace(/\s+/g, '_')}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!isAdmin) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-rose-200 p-8 text-center space-y-2">
        <h3 className="text-lg font-bold text-rose-800">Access Restricted</h3>
        <p className="text-sm text-rose-600">
          Employee Details &amp; Career Performance is strictly restricted to Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & Employee Search Bar */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                Employee Details &amp; Career Ledger
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                Admin Only
              </span>
              {loadingCareer && (
                <span className="text-xs font-semibold text-indigo-600 animate-pulse">
                  Syncing all career records...
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Search any employee to inspect their lifetime work done, total transactions, volume processed, and profit generated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto mobile-stack-actions">
            <button
              type="button"
              onClick={loadCareerData}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-semibold shadow-sm transition"
            >
              🔄 Refresh Career Data
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={!selectedEmployee || careerRecords.length === 0}
              className="bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition disabled:opacity-40"
            >
              📥 Export Employee CSV
            </button>
          </div>
        </div>

        {/* Search Employee + Selector */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="employee-career-search"
                className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1"
              >
                Search Employee (Name, Username, Phone, Branch)
              </label>
              <input
                id="employee-career-search"
                type="text"
                value={employeeSearch}
                onChange={(e) => {
                  setEmployeeSearch(e.target.value);
                  setSelectedEmployeeKey('');
                }}
                placeholder="Search employee name (e.g. Nithin, Kiran)..."
                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor="employee-career-select"
                className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1"
              >
                Select Employee ({matchingEmployees.length} found)
              </label>
              <select
                id="employee-career-select"
                aria-label="Select Employee"
                value={selectedEmployee ? selectedEmployee.key : ''}
                onChange={(e) => setSelectedEmployeeKey(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {matchingEmployees.length > 0 ? (
                  matchingEmployees.map((emp) => (
                    <option key={emp.key} value={emp.key}>
                      {emp.name} ({emp.branch} • {emp.category}) — {emp.totalTransactions} Txns
                    </option>
                  ))
                ) : (
                  <option value="">No matching employee found</option>
                )}
              </select>
            </div>
          </div>

          {/* Quick-Select Matching Employee Pills */}
          {matchingEmployees.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {matchingEmployees.slice(0, 12).map((emp) => {
                const isSelected = selectedEmployee && selectedEmployee.key === emp.key;
                return (
                  <button
                    key={emp.key}
                    type="button"
                    onClick={() => setSelectedEmployeeKey(emp.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition flex items-center space-x-1.5 ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
                    }`}
                  >
                    <span>{emp.name}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {emp.totalTransactions}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Employee Profile & Career KPIs */}
        {selectedEmployee ? (
          <>
            <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-lg font-extrabold uppercase tracking-wide">
                    {selectedEmployee.name}
                  </h4>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-500/30 border border-indigo-400/50 text-indigo-200">
                    {selectedEmployee.category}
                  </span>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-700 text-slate-200">
                    📍 {selectedEmployee.branch}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      selectedEmployee.is_active
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {selectedEmployee.is_active ? 'Active' : 'Inactive / Historical'}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {selectedEmployee.username ? `Username: @${selectedEmployee.username}` : 'Historical Record'}
                  {selectedEmployee.phone ? ` • 📞 ${selectedEmployee.phone}` : ''}
                  {selectedEmployee.email ? ` • ✉️ ${selectedEmployee.email}` : ''}
                </p>
              </div>

              <div className="text-right text-xs text-slate-300">
                <div>
                  Active Days: <strong className="text-white">{careerStats.activeDays}</strong>
                </div>
                {careerStats.firstDate && (
                  <div>
                    Span: <strong className="text-white">{careerStats.firstDate}</strong> to{' '}
                    <strong className="text-white">{careerStats.lastDate}</strong>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[11px] font-bold uppercase text-slate-500">
                  Total Career Transactions
                </span>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {careerStats.totalCount} Entries
                </p>
                <span className="text-[11px] text-slate-500 mt-1 block">
                  {careerStats.swipeCount} Card Swipes • {careerStats.billCount} Bills • {careerStats.c2cCount} C2C
                </span>
              </div>

              <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-200">
                <span className="text-[11px] font-bold uppercase text-blue-700">
                  Total Work Volume
                </span>
                <p className="text-2xl font-extrabold text-blue-800 mt-1">
                  {formatCurrency(careerStats.totalVolume)}
                </p>
                <span className="text-[11px] text-blue-700 mt-1 block">
                  Swipes: ₹{careerStats.swipeVolume.toLocaleString('en-IN')} • Bills: ₹
                  {careerStats.billVolume.toLocaleString('en-IN')} • C2C: ₹
                  {careerStats.c2cVolume.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200">
                <span className="text-[11px] font-bold uppercase text-emerald-800">
                  Total Career Profit
                </span>
                <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                  {formatCurrency(careerStats.totalProfit)}
                </p>
                <span className="text-[11px] text-emerald-700 mt-1 block">
                  Swipes: ₹{careerStats.swipeProfit.toLocaleString('en-IN')} • Bills: ₹
                  {careerStats.billProfit.toLocaleString('en-IN')} • C2C: ₹
                  {careerStats.c2cProfit.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="p-4 bg-purple-50/70 rounded-xl border border-purple-200">
                <span className="text-[11px] font-bold uppercase text-purple-800">
                  Avg Profit / Transaction
                </span>
                <p className="text-2xl font-extrabold text-purple-800 mt-1">
                  {formatCurrency(
                    careerStats.totalCount > 0 ? careerStats.totalProfit / careerStats.totalCount : 0
                  )}
                </p>
                <span className="text-[11px] text-purple-700 mt-1 block">
                  Across {careerStats.activeDays} working {careerStats.activeDays === 1 ? 'day' : 'days'}
                </span>
              </div>
            </div>

            {selectedEmployee.fromDirectory && (
              <AttendanceSalarySummaryCard
                employee={selectedEmployee}
                role={role}
                currentUser={currentUser}
              />
            )}
          </>
        ) : (
          <div className="p-8 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-xl">
            No employees match &quot;{employeeSearch}&quot;.
          </div>
        )}
      </div>

      {/* Selected Employee Full Career Transactions Table */}
      {selectedEmployee && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
            <div>
              <h4 className="text-base font-bold text-slate-900">
                All Career Transactions — {selectedEmployee.name}
              </h4>
              <p className="text-xs text-slate-500">
                Showing {careerRecords.length} {careerRecords.length === 1 ? 'record' : 'records'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter Branch"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">All Branches (Career)</option>
                <option value="Vijayawada">Vijayawada</option>
                <option value="Bhavanipuram">Bhavanipuram</option>
              </select>

              <select
                aria-label="Filter Type"
                value={recordTypeFilter}
                onChange={(e) => setRecordTypeFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Types</option>
                <option value="swipes">Card Swipes Only</option>
                <option value="bills">Bills Management Only</option>
                <option value="c2c">Card to Card Only</option>
              </select>

              <input
                type="date"
                aria-label="Career From Date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              />
              <input
                type="date"
                aria-label="Career To Date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              />

              <input
                type="text"
                value={recordSearch}
                onChange={(e) => setRecordSearch(e.target.value)}
                placeholder="Search customer, card, gateway..."
                className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 w-48"
              />

              {(branchFilter !== 'ALL' || recordTypeFilter !== 'all' || fromDate || toDate || recordSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setBranchFilter('ALL');
                    setRecordTypeFilter('all');
                    setFromDate('');
                    setToDate('');
                    setRecordSearch('');
                  }}
                  className="text-xs font-bold text-rose-600 hover:text-rose-800 px-2 py-1"
                >
                  ✕ Reset
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white uppercase text-[11px] tracking-wider">
                  <th className="p-3">Date</th>
                  <th className="p-3">Branch</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Card / Phone</th>
                  <th className="p-3">Gateway / Sub-Gateway</th>
                  <th className="p-3 text-right">Volume (₹)</th>
                  <th className="p-3 text-right">Cust %</th>
                  <th className="p-3 text-right">Our %</th>
                  <th className="p-3 text-right">Net Profit (₹)</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {careerRecords.length > 0 ? (
                  careerRecords.map((r) => (
                    <tr key={r.uid} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap">
                        <div>{r.date || '—'}</div>
                        {r.createdAt && (
                          <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                            {formatTimestampIST(r.createdAt, { timeOnly: true })}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-semibold text-slate-700">{r.branch}</td>
                      <td className="p-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            r.type === 'swipe'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : r.type === 'c2c'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-purple-50 text-purple-700 border-purple-200'
                          }`}
                        >
                          {r.typeLabel}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-slate-900 uppercase">{r.customerName}</td>
                      <td className="p-3 text-slate-600">
                        {r.cardInfo || '—'}
                        {r.customerPhone && (
                          <span className="block text-[10px] font-mono text-slate-400">
                            {r.customerPhone}
                          </span>
                        )}
                      </td>
                      <td className="p-3 font-medium text-slate-700">{r.gateway}</td>
                      <td className="p-3 text-right font-bold text-slate-900 tabular-nums">
                        {formatCurrency(r.volume)}
                      </td>
                      <td className="p-3 text-right font-mono text-slate-700">{r.custRate}</td>
                      <td className="p-3 text-right font-mono text-slate-600">{r.ourRate}</td>
                      <td className="p-3 text-right font-extrabold text-emerald-600 tabular-nums">
                        {formatCurrency(r.profit)}
                      </td>
                      <td className="p-3">
                        <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 uppercase">
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={11} className="p-10 text-center text-slate-400">
                      No transactions recorded for {selectedEmployee.name} matching the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
