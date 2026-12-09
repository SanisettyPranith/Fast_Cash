import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  getDebtsSummary,
  recordDebtPayment,
  addDebtCharge,
  deleteDebtCharge,
  deleteDebtPayment,
  getBankAccounts,
  exportDebtsExcel,
  downloadBlobFile,
  exportRowsToExcelXML,
} from '../api';

const EMPTY_LIST = [];

const getLocalTodayStr = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};

const getCurrentTimeHHMM = () => {
  const n = new Date();
  return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
};

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const buildFallbackSummaryFromBilling = (billingTransactions = []) => {
  const grouped = {};
  (billingTransactions || []).forEach((b) => {
    const cSplits = Array.isArray(b.charges_splits) ? b.charges_splits : [];
    const swipes = Array.isArray(b.swipe_splits) ? b.swipe_splits : [];
    const swipeSum = swipes.reduce(
      (acc, s) => acc + ((Number(s.amount || 0) * Number(s.cust_rate || 0)) / 100),
      0
    );
    let amt = 0;
    if (cSplits.length > 0) {
      amt = cSplits
        .filter((s) => s && String(s.mode || '').trim().toUpperCase() === 'DEBTS')
        .reduce((acc, s) => acc + Number(s.amount || 0), 0);
    } else if (String(b.charges_payment_mode || '').trim().toUpperCase() === 'DEBTS') {
      amt =
        Number(b.total_customer_charges || 0) > 0
          ? Number(b.total_customer_charges)
          : swipeSum;
    }
    if (amt <= 0) return;

    const phoneDigits = String(b.customer_phone || '').replace(/\D/g, '').slice(-10);
    const nameClean = String(b.customer_name || '').trim();
    const key = phoneDigits ? `PHONE:${phoneDigits}` : `NAME:${(nameClean || 'CUSTOMER').toUpperCase()}`;
    const cardInfo = [b.cc_bank, b.card_type, b.cc_variant, b.cc_last_4 ? `[${b.cc_last_4}]` : '']
      .filter(Boolean)
      .join(' ');

    if (!grouped[key]) {
      grouped[key] = {
        customer_key: key,
        customer_name: nameClean || 'Customer',
        customer_phone: b.customer_phone || '',
        staff_names: [],
        cards: [],
        latest_date: b.date || '',
        total_charged: 0,
        total_paid: 0,
        pending_amount: 0,
        charges: [],
        payments: [],
      };
    }
    const g = grouped[key];
    g.total_charged = Number((g.total_charged + amt).toFixed(2));
    g.pending_amount = g.total_charged;
    if (b.employee_name && !g.staff_names.includes(b.employee_name)) g.staff_names.push(b.employee_name);
    if (cardInfo && !g.cards.includes(cardInfo)) g.cards.push(cardInfo);
    if (b.date && b.date > g.latest_date) g.latest_date = b.date;
    g.charges.push({
      id: `bill-${b.id}`,
      staff_name: b.employee_name || '',
      customer_name: nameClean || 'Customer',
      customer_phone: b.customer_phone || '',
      card_info: cardInfo || 'Credit Card',
      amount: amt,
      date: b.date || '',
      note: `Credit Bill ₹${b.total_bill_amount || 0} charges`,
    });
  });

  const customers = Object.values(grouped).sort((a, b) => b.pending_amount - a.pending_amount);
  const total_charged = customers.reduce((acc, c) => acc + c.total_charged, 0);
  return {
    total_charged,
    total_paid: 0,
    total_pending: total_charged,
    customers,
    recent_payments: [],
  };
};

export default function DebtsManager({
  billingTransactions = EMPTY_LIST,
  activeBranch = 'Vijayawada',
  role = 'staff',
  currentUser = 'Staff',
  reloadData,
}) {
  const isAdmin = (role || '').toLowerCase() === 'admin';
  const todayStr = useMemo(() => getLocalTodayStr(), []);
  const collectFormRef = useRef(null);

  const [summary, setSummary] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showPendingOnly, setShowPendingOnly] = useState(true);

  // Section 3 (Bottom): Customized Payment Collection Form
  const [bottomTab, setBottomTab] = useState('collect'); // 'collect' | 'add-debt'
  const [selectedCustomerKey, setSelectedCustomerKey] = useState('');
  const [payCustomerName, setPayCustomerName] = useState('');
  const [payCustomerPhone, setPayCustomerPhone] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayStr);
  const [payTime, setPayTime] = useState(getCurrentTimeHHMM);
  const [payMode, setPayMode] = useState('CASH');
  const [payQrAccount, setPayQrAccount] = useState('');
  const [savedBankAccounts, setSavedBankAccounts] = useState([]);
  const [payRemark, setPayRemark] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Manual Debt Add state
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualCard, setManualCard] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualDate, setManualDate] = useState(todayStr);
  const [manualNote, setManualNote] = useState('');
  const [savingDebt, setSavingDebt] = useState(false);

  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadDebtsSummary = useCallback(async () => {
    try {
      const res = await getDebtsSummary({ branch: activeBranch });
      if (res?.data && Array.isArray(res.data.customers)) {
        setSummary(res.data);
      }
    } catch {
      setSummary(null);
    }
  }, [activeBranch]);

  useEffect(() => {
    loadDebtsSummary();
  }, [loadDebtsSummary, billingTransactions.length]);

  useEffect(() => {
    let cancelled = false;
    getBankAccounts({ branch: activeBranch })
      .then((res) => {
        if (!cancelled && Array.isArray(res?.data)) {
          setSavedBankAccounts(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeBranch]);

  const effectiveSummary = useMemo(() => {
    if (summary && Array.isArray(summary.customers)) {
      return summary;
    }
    return buildFallbackSummaryFromBilling(billingTransactions);
  }, [summary, billingTransactions]);

  const filteredCustomers = useMemo(() => {
    return (effectiveSummary.customers || []).filter((c) => {
      if (showPendingOnly && Number(c.pending_amount || 0) <= 0.01) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${c.customer_name || ''} ${c.customer_phone || ''} ${(c.staff_names || []).join(' ')} ${(c.cards || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [effectiveSummary, showPendingOnly, searchQuery]);

  const filteredPayments = useMemo(() => {
    const list = effectiveSummary.recent_payments || [];
    if (!searchQuery.trim()) return list;
    const q = searchQuery.trim().toLowerCase();
    return list.filter((p) =>
      `${p.customer_name || ''} ${p.customer_phone || ''} ${p.staff_name || ''} ${p.remark || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [effectiveSummary, searchQuery]);

  const selectedCustomerObj = useMemo(() => {
    return (effectiveSummary.customers || []).find((c) => c.customer_key === selectedCustomerKey) || null;
  }, [effectiveSummary, selectedCustomerKey]);

  const handleSelectCustomerForPayment = (cust) => {
    setBottomTab('collect');
    setSelectedCustomerKey(cust.customer_key);
    setPayCustomerName(cust.customer_name || '');
    setPayCustomerPhone(cust.customer_phone || '');
    setPayAmount(Number(cust.pending_amount || 0) > 0 ? String(Number(cust.pending_amount).toFixed(2)) : '');
    setPayDate(todayStr);
    setPayTime(getCurrentTimeHHMM());
    setFeedback({ type: '', text: '' });
    if (collectFormRef.current && typeof collectFormRef.current.scrollIntoView === 'function') {
      collectFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleDropdownCustomerChange = (key) => {
    setSelectedCustomerKey(key);
    const found = (effectiveSummary.customers || []).find((c) => c.customer_key === key);
    if (found) {
      setPayCustomerName(found.customer_name || '');
      setPayCustomerPhone(found.customer_phone || '');
      setPayAmount(Number(found.pending_amount || 0) > 0 ? String(Number(found.pending_amount).toFixed(2)) : '');
    } else {
      setPayCustomerName('');
      setPayCustomerPhone('');
      setPayAmount('');
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    const amt = parseFloat(payAmount);
    if (isNaN(amt) || amt <= 0) {
      setFeedback({ type: 'error', text: 'Please enter a valid customized amount paid greater than ₹0.' });
      return;
    }
    if (!payCustomerName.trim() && !payCustomerPhone.trim()) {
      setFeedback({ type: 'error', text: 'Please select a customer with pending debt.' });
      return;
    }
    setSavingPayment(true);
    try {
      await recordDebtPayment({
        branch: activeBranch,
        customer_name: payCustomerName.trim(),
        customer_phone: payCustomerPhone.trim(),
        amount_paid: amt.toFixed(2),
        payment_date: payDate || todayStr,
        payment_time: payTime || getCurrentTimeHHMM(),
        payment_mode: payMode,
        qr_account_details: payMode === 'CENTRAL_QR' || payMode === 'UPI / BANK' ? payQrAccount.trim() : '',
        remark: payRemark.trim(),
        staff_name: currentUser || 'Staff',
      });
      setPayAmount('');
      setPayQrAccount('');
      setPayRemark('');
      setPayTime(getCurrentTimeHHMM());
      setFeedback({
        type: 'success',
        text: `✓ Recorded ${formatINR(amt)} received from ${payCustomerName || payCustomerPhone}. Pending debt updated automatically.`,
      });
      await loadDebtsSummary();
      if (reloadData) await reloadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || err.message || 'Failed to record debt payment.',
      });
    } finally {
      setSavingPayment(false);
    }
  };

  const handleAddManualDebt = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    const amt = parseFloat(manualAmount);
    if (!manualName.trim() && !manualPhone.trim()) {
      setFeedback({ type: 'error', text: 'Customer name or phone is required.' });
      return;
    }
    if (isNaN(amt) || amt <= 0) {
      setFeedback({ type: 'error', text: 'Debt amount must be greater than ₹0.' });
      return;
    }
    setSavingDebt(true);
    try {
      await addDebtCharge({
        branch: activeBranch,
        customer_name: manualName.trim(),
        customer_phone: manualPhone.trim(),
        card_info: manualCard.trim() || 'Credit Card',
        amount: amt.toFixed(2),
        date: manualDate || todayStr,
        note: manualNote.trim(),
        staff_name: currentUser || 'Staff',
      });
      setManualName('');
      setManualPhone('');
      setManualCard('');
      setManualAmount('');
      setManualNote('');
      setFeedback({ type: 'success', text: `✓ Added ${formatINR(amt)} pending debt for customer.` });
      await loadDebtsSummary();
      if (reloadData) await reloadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || err.message || 'Failed to add manual debt.',
      });
    } finally {
      setSavingDebt(false);
    }
  };

  const handleDeleteCharge = async (chargeId) => {
    if (!chargeId || String(chargeId).startsWith('bill-')) return;
    if (!window.confirm('Remove this debt charge entry?')) return;
    try {
      await deleteDebtCharge(chargeId);
      await loadDebtsSummary();
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete debt charge.');
    }
  };

  const handleDeletePayment = async (paymentId) => {
    if (!window.confirm('Delete this received payment record?')) return;
    try {
      await deleteDebtPayment(paymentId);
      await loadDebtsSummary();
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete payment record.');
    }
  };

  const handleDownloadDebtsExcel = async () => {
    const branchSlug = (activeBranch || 'All').replace(/\s+/g, '_');
    const filename = `debts_ledger_${branchSlug}.xlsx`;
    try {
      const res = await exportDebtsExcel({
        branch: activeBranch || 'Vijayawada',
        pending_only: showPendingOnly ? 'true' : 'false',
        q: searchQuery.trim(),
      });
      if (res?.data && (res.data instanceof Blob ? res.data.size > 0 : Boolean(res.data))) {
        downloadBlobFile(res.data, filename);
        return;
      }
    } catch {
    }
    const custRows = filteredCustomers.map((c) => [
      c.customer_name || '',
      c.customer_phone || '',
      (c.cards || []).join(', '),
      (c.staff_names || []).join(', '),
      c.latest_date || '',
      Number(c.total_charged || 0),
      Number(c.total_paid || 0),
      Number(c.pending_amount || 0),
    ]);
    const payRows = filteredPayments.map((p) => [
      p.payment_date || '',
      p.customer_name || '',
      p.customer_phone || '',
      p.staff_name || '',
      p.payment_mode || '',
      p.qr_account_details || '',
      p.remark || '',
      Number(p.amount_paid || 0),
    ]);
    exportRowsToExcelXML(`debts_ledger_${branchSlug}.xls`, [
      {
        title: 'Customer Debts',
        headers: ['Customer Name', 'Phone', 'Cards', 'Staff', 'Latest Date', 'Total Charged (INR)', 'Total Collected (INR)', 'Pending Balance (INR)'],
        rows: custRows,
        totals: [
          'TOTALS',
          '',
          '',
          '',
          '',
          Number(effectiveSummary.total_charged || 0),
          Number(effectiveSummary.total_paid || 0),
          Number(effectiveSummary.total_pending || 0),
        ],
      },
      {
        title: 'Debt Collections',
        headers: ['Payment Date', 'Customer Name', 'Phone', 'Staff', 'Mode', 'QR Account', 'Remark', 'Amount Paid (INR)'],
        rows: payRows,
      },
    ]);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                {activeBranch} Branch Customer Debts &amp; Collections
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                All Roles Shared Ledger
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Auto-synced whenever Credit Bill Payment charges are marked as &quot;Debts&quot;. Multiple dates for the same customer combine into one total balance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadDebtsExcel}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              Download Excel
            </button>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2 text-right">
              <span className="text-[10px] uppercase font-bold text-emerald-700 block">
                Total Collected
              </span>
              <p className="text-base font-extrabold text-emerald-700">
                {formatINR(effectiveSummary.total_paid)}
              </p>
            </div>
            <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-2 text-right">
              <span className="text-[10px] uppercase font-bold text-rose-700 block">
                Pending Charges From Customers
              </span>
              <p className="text-lg font-extrabold text-rose-700">
                {formatINR(effectiveSummary.total_pending)}
              </p>
            </div>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setShowPendingOnly(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                showPendingOnly
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              ⏳ Pending Customers Only
            </button>
            <button
              type="button"
              onClick={() => setShowPendingOnly(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                !showPendingOnly
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              All Customers (Incl. Settled)
            </button>
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customer, phone, card, staff..."
            className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* SECTION 1 (TOP): PENDING CHARGES FROM CUSTOMERS */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div>
            <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
              1. Pending Charges From Customers ({filteredCustomers.length})
            </h4>
            <p className="text-xs text-slate-500">
              Individual customer totals across all dates — shows Staff Name, Customer Name, Card, Amount to Receive, Date, and Phone Number.
            </p>
          </div>
        </div>

        {filteredCustomers.length > 0 ? (
          <div className="space-y-3">
            {filteredCustomers.map((cust) => {
              const isSettled = Number(cust.pending_amount || 0) <= 0.01;
              return (
                <div
                  key={cust.customer_key}
                  data-testid={`debt-customer-card-${cust.customer_key}`}
                  className={`rounded-2xl border p-4 space-y-3 transition ${
                    isSettled
                      ? 'bg-emerald-50/40 border-emerald-200'
                      : 'bg-rose-50/40 border-rose-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-extrabold text-slate-900 uppercase">
                          {cust.customer_name}
                        </span>
                        {cust.customer_phone && (
                          <span className="text-xs font-mono font-bold bg-white px-2 py-0.5 rounded-md border border-slate-300 text-slate-700">
                            📞 {cust.customer_phone}
                          </span>
                        )}
                        <span className="text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-md">
                          {cust.charges.length} {cust.charges.length === 1 ? 'Bill Debt' : 'Combined Bills'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Total Debt Charged: <strong>{formatINR(cust.total_charged)}</strong> • Paid So Far:{' '}
                        <strong className="text-emerald-700">{formatINR(cust.total_paid)}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Pending to Receive
                        </span>
                        <span
                          className={`text-lg font-black font-mono ${
                            isSettled ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatINR(cust.pending_amount)}
                        </span>
                      </div>
                      {!isSettled && (
                        <button
                          type="button"
                          onClick={() => handleSelectCustomerForPayment(cust)}
                          className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer"
                        >
                          💸 Collect Payment
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Per-bill / per-date breakdown for this customer */}
                  <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-slate-600 font-bold uppercase text-[10px]">
                        <tr>
                          <th className="p-2.5">Date</th>
                          <th className="p-2.5">Staff Name</th>
                          <th className="p-2.5">For Which Card</th>
                          <th className="p-2.5">Remark / Source</th>
                          <th className="p-2.5 text-right">Amount to Receive (₹)</th>
                          {isAdmin && <th className="p-2.5 text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {cust.charges.map((ch, idx) => (
                          <tr key={ch.id || idx} className="hover:bg-slate-50">
                            <td className="p-2.5 font-mono text-slate-700 whitespace-nowrap">{ch.date || '—'}</td>
                            <td className="p-2.5 font-bold uppercase text-slate-800">{ch.staff_name || '—'}</td>
                            <td className="p-2.5 font-semibold text-indigo-800">{ch.card_info || 'Credit Card'}</td>
                            <td className="p-2.5 text-slate-500">{ch.note || 'Credit Bill Charges'}</td>
                            <td className="p-2.5 text-right font-mono font-extrabold text-rose-700">
                              {formatINR(ch.amount)}
                            </td>
                            {isAdmin && (
                              <td className="p-2.5 text-right">
                                {!ch.billing_transaction && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCharge(ch.id)}
                                    className="text-rose-600 hover:text-rose-800 font-bold text-[11px] cursor-pointer"
                                  >
                                    🗑️ Delete
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-8 text-slate-400 text-xs">
            No pending customer debts found for {activeBranch}. Debts selected in Credit Bill Payment will appear here automatically.
          </div>
        )}
      </div>

      {/* SECTION 2 (MIDDLE): PAYMENT PAID HISTORY (DATE, TIME, AMOUNT) */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm sm:text-base font-bold text-slate-900">
              2. Debt Payments Received History ({filteredPayments.length} Entries)
            </h4>
            <p className="text-xs text-slate-500">
              Date, time, collected staff name, and customized amounts paid by customers.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 mobile-compact-table">
            <thead className="bg-slate-900 text-white uppercase text-[11px]">
              <tr>
                <th className="p-3">Date &amp; Time</th>
                <th className="p-3">Customer Name &amp; Phone</th>
                <th className="p-3">Staff Name (Collected By)</th>
                <th className="p-3">Payment Mode</th>
                <th className="p-3 text-right">Amount Paid (₹)</th>
                <th className="p-3">Remark</th>
                {isAdmin && <th className="p-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPayments.length > 0 ? (
                filteredPayments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-mono whitespace-nowrap">
                      <span className="font-bold text-slate-900">{pay.payment_date}</span>
                      <span className="block text-[10px] text-slate-400">
                        {String(pay.payment_time || '').slice(0, 5)}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-bold text-slate-900 uppercase">{pay.customer_name || '—'}</span>
                      {pay.customer_phone && (
                        <span className="block text-[10px] font-mono text-slate-500">{pay.customer_phone}</span>
                      )}
                    </td>
                    <td className="p-3 font-bold uppercase text-indigo-800">{pay.staff_name || '—'}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                        {pay.payment_mode || 'CASH'}
                      </span>
                      {pay.qr_account_details && (
                        <span className="block text-[10px] font-semibold text-blue-700 mt-0.5">
                          A/c: {pay.qr_account_details}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right font-mono font-extrabold text-emerald-700">
                      {formatINR(pay.amount_paid)}
                    </td>
                    <td className="p-3 text-slate-600">{pay.remark || '—'}</td>
                    {isAdmin && (
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeletePayment(pay.id)}
                          className="text-rose-600 hover:text-rose-800 font-bold text-[11px] cursor-pointer"
                        >
                          🗑️ Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="text-center py-8 text-slate-400">
                    No customer debt payments received yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 3 (DOWN / BOTTOM): CUSTOMIZED AMOUNT PAYMENT COLLECTION FORM */}
      <div ref={collectFormRef} className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
              3. Receive Customized Debt Payment / Update Customer Debt
            </h4>
            <p className="text-xs text-slate-500">
              If customer owes ₹10,000 and sends ₹5,000 today, enter ₹5,000 below. Staff name is auto-fetched from your login session.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setBottomTab('collect')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                bottomTab === 'collect'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              💸 Collect Payment Received
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('add-debt')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                bottomTab === 'add-debt'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              + Add Manual Debt
            </button>
          </div>
        </div>

        {feedback.text && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {bottomTab === 'collect' ? (
          <form onSubmit={handleRecordPayment} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="debt-customer-select" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Select Customer (With Pending Debt) *
                </label>
                <select
                  id="debt-customer-select"
                  value={selectedCustomerKey}
                  onChange={(e) => handleDropdownCustomerChange(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-800 focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Choose Customer or Type Manually Below --</option>
                  {(effectiveSummary.customers || [])
                    .filter((c) => Number(c.pending_amount || 0) > 0.01)
                    .map((c) => (
                      <option key={c.customer_key} value={c.customer_key}>
                        {c.customer_name} {c.customer_phone ? `(${c.customer_phone})` : ''} — Pending: {formatINR(c.pending_amount)}
                      </option>
                    ))}
                </select>
                {selectedCustomerObj && (
                  <p className="text-[11px] font-bold text-rose-700 mt-1">
                    Current Pending Debt: {formatINR(selectedCustomerObj.pending_amount)} (Charged: {formatINR(selectedCustomerObj.total_charged)} • Paid: {formatINR(selectedCustomerObj.total_paid)})
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="debt-staff-name-input" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Staff Name (Auto-Fetched from Login) *
                </label>
                <input
                  id="debt-staff-name-input"
                  type="text"
                  value={currentUser || 'Staff'}
                  readOnly
                  disabled
                  aria-readonly="true"
                  className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-300 rounded-xl text-sm font-bold text-slate-700 cursor-not-allowed"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="debt-pay-customer-name" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Customer Name *
                </label>
                <input
                  id="debt-pay-customer-name"
                  type="text"
                  value={payCustomerName}
                  onChange={(e) => setPayCustomerName(e.target.value)}
                  placeholder="Customer full name"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold"
                  required
                />
              </div>

              <div>
                <label htmlFor="debt-pay-customer-phone" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Customer Phone Number
                </label>
                <input
                  id="debt-pay-customer-phone"
                  type="tel"
                  maxLength={10}
                  value={payCustomerPhone}
                  onChange={(e) => setPayCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10 digits"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="debt-payment-amount-input" className="block text-xs font-bold uppercase text-slate-700">
                    Customized Amount Paid (₹) *
                  </label>
                  {selectedCustomerObj && Number(selectedCustomerObj.pending_amount || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(Number(selectedCustomerObj.pending_amount).toFixed(2)))}
                      className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Fill ₹{Number(selectedCustomerObj.pending_amount).toLocaleString('en-IN')}
                    </button>
                  )}
                </div>
                <input
                  id="debt-payment-amount-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="e.g. 5000"
                  className="w-full px-3 py-2 bg-white border border-indigo-300 rounded-xl text-base font-mono font-extrabold text-indigo-950 focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div>
                <label htmlFor="debt-payment-date-input" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Payment Date *
                </label>
                <input
                  id="debt-payment-date-input"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold"
                  required
                />
              </div>

              <div>
                <label htmlFor="debt-payment-time-input" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Payment Time *
                </label>
                <input
                  id="debt-payment-time-input"
                  type="time"
                  value={payTime}
                  onChange={(e) => setPayTime(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold"
                  required
                />
              </div>

              <div>
                <label htmlFor="debt-payment-mode-select" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Received Mode *
                </label>
                <select
                  id="debt-payment-mode-select"
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold"
                >
                  <option value="CASH">💵 Cash</option>
                  <option value="CENTRAL_QR">📱 Central QR</option>
                  <option value="UPI / BANK">🏦 UPI / Bank Transfer</option>
                </select>
              </div>
            </div>

            {(payMode === 'CENTRAL_QR' || payMode === 'UPI / BANK') && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-1">
                <label htmlFor="debt-qr-account-input" className="block text-xs font-bold uppercase text-blue-900">
                  QR / Account Details (Transferred To) *
                </label>
                <input
                  id="debt-qr-account-input"
                  type="text"
                  list="debt-qr-accounts-list"
                  value={payQrAccount}
                  onChange={(e) => setPayQrAccount(e.target.value)}
                  placeholder="e.g. HDFC Business QR - A/c 1234 / PhonePe QR"
                  className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-sm font-semibold text-slate-900"
                  required
                />
                <datalist id="debt-qr-accounts-list">
                  {savedBankAccounts.map((acc) => (
                    <option
                      key={acc.id}
                      value={`${acc.bank_name} - ${acc.account_no} (${acc.account_holder_name})`}
                    />
                  ))}
                </datalist>
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex-1 min-w-[220px]">
                <label htmlFor="debt-payment-remark" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Remark (Optional)
                </label>
                <input
                  id="debt-payment-remark"
                  type="text"
                  value={payRemark}
                  onChange={(e) => setPayRemark(e.target.value)}
                  placeholder="e.g. Customer paid ₹5,000 today, remaining later..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingPayment}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-extrabold shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {savingPayment ? 'Saving...' : 'Save Debt Payment'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleAddManualDebt} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Customer Name *</label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Customer full name"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Phone Number *</label>
                <input
                  type="tel"
                  maxLength={10}
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10 digits"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">For Which Card</label>
                <input
                  type="text"
                  value={manualCard}
                  onChange={(e) => setManualCard(e.target.value)}
                  placeholder="e.g. HDFC VISA [1234]"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Debt Amount (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  placeholder="e.g. 5000"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-bold"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Date *</label>
                <input
                  type="date"
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Note</label>
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Optional remark"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingDebt}
                className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {savingDebt ? 'Adding...' : '+ Add Pending Debt'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
