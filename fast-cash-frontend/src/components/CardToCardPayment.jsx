import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  createCardToCardPayment,
  updateCardToCardPayment,
  deleteCardToCardPayment,
  autosavePendingDraft,
  discardPendingDraft,
  saveLocalPendingDraft,
  removeLocalPendingDraft,
} from '../api';
import GatewayWalletProfitGrid from './GatewayWalletProfitGrid';

const EMPTY_LIST = [];

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CardToCardPayment({
  cardToCardPayments = EMPTY_LIST,
  transactions = EMPTY_LIST,
  activeBranch = 'Vijayawada',
  role = 'admin',
  currentUser = '',
  loginUsername = '',
  directory = EMPTY_LIST,
  platformCharges = EMPTY_LIST,
  reloadData,
  resumeRequest = null,
  onClearResumeRequest,
  onDraftsChanged,
}) {
  const isAdmin = (role || '').toLowerCase() === 'admin';
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [showModal, setShowModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [walletBalances, setWalletBalances] = useState([]);
  const [activeDraftKey, setActiveDraftKey] = useState('');
  const [selectedYear, setSelectedYear] = useState('ALL');
  const [selectedDate, setSelectedDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const staffOptions = useMemo(() => {
    const custom = (directory || [])
      .map((d) => (typeof d === 'string' ? d : d.name || d.username || ''))
      .map((s) => s.trim())
      .filter(Boolean);
    const active = (currentUser || '').trim();
    if (active && !custom.some((s) => s.toLowerCase() === active.toLowerCase())) {
      custom.unshift(active);
    }
    return Array.from(new Set(custom));
  }, [directory, currentUser]);

  const gatewayOptions = useMemo(() => {
    if (platformCharges && platformCharges.length > 0) {
      return platformCharges.map((p) => p.name);
    }
    return ['N1 PAY', 'BANKPAY', 'DIGISEVA', 'FINKEDA', 'PAYBIJILI 9'];
  }, [platformCharges]);

  // Modal Form state
  const [entryDate, setEntryDate] = useState(todayStr);
  const [staffName, setStaffName] = useState(() => (currentUser || '').trim() || staffOptions[0] || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [sourceCardBank, setSourceCardBank] = useState('');
  const [sourceCardNetwork, setSourceCardNetwork] = useState('RUPAY');
  const [sourceCardLast4, setSourceCardLast4] = useState('');
  const [gateway, setGateway] = useState(gatewayOptions[0] || 'N1 PAY');
  const [subGateway, setSubGateway] = useState('');
  const [payoutGateway, setPayoutGateway] = useState('');
  const [targetCardBank, setTargetCardBank] = useState('');
  const [targetCardNetwork, setTargetCardNetwork] = useState('VISA');
  const [targetCardLast4, setTargetCardLast4] = useState('');
  const [principalAmount, setPrincipalAmount] = useState('');
  const [customerChargeRate, setCustomerChargeRate] = useState('');
  const [ourChargeRate, setOurChargeRate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('IMPS');
  const [remarks, setRemarks] = useState('');
  const [isVerified, setIsVerified] = useState(true);
  const [saving, setSaving] = useState(false);

  const walletGatewayOptions = useMemo(() => {
    const names = new Set(['BANKPAY', 'N1 PAY', 'DIGISEVA', 'FINKEDA', 'PAYBIJILI 9']);
    (gatewayOptions || []).forEach((g) => {
      if (g) names.add(String(g).trim().toUpperCase());
    });
    (walletBalances || []).forEach((w) => {
      if (w?.gateway) names.add(String(w.gateway).trim().toUpperCase());
    });
    return Array.from(names);
  }, [gatewayOptions, walletBalances]);

  const formatWalletLabel = (gwName) => {
    const key = String(gwName || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const match = (walletBalances || []).find(
      (w) => String(w.gateway || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === key
    );
    if (!match) return `${gwName} Wallet`;
    return `${gwName} Wallet (Bal: ₹${Number(match.totalBalance || 0).toLocaleString('en-IN')})`;
  };

  const selectedGatewayObj = useMemo(() => {
    const gwLower = String(gateway || '').trim().toLowerCase();
    return (platformCharges || []).find((p) => String(p.name || '').trim().toLowerCase() === gwLower) || null;
  }, [platformCharges, gateway]);

  const subGatewayOptions = useMemo(() => {
    return Array.isArray(selectedGatewayObj?.sub_gateways) ? selectedGatewayObj.sub_gateways : [];
  }, [selectedGatewayObj]);

  useEffect(() => {
    if (subGatewayOptions.length > 0) {
      const matched = subGatewayOptions.find(
        (s) => String(s.name).trim().toUpperCase() === String(subGateway).trim().toUpperCase()
      );
      const chosen = matched || subGatewayOptions[0];
      if (!matched) setSubGateway(chosen.name);
      if (chosen.charge_percent !== undefined && chosen.charge_percent !== null) {
        setOurChargeRate(String(chosen.charge_percent));
      }
    } else if (subGateway !== '') {
      setSubGateway('');
    }
  }, [subGatewayOptions, subGateway]);

  // Customer Payout is computed ONLY after Customer Charges (%) is filled
  const computedPayout = useMemo(() => {
    const p = parseFloat(principalAmount) || 0;
    const rawRate = String(customerChargeRate ?? '').trim();
    const hasRate = rawRate !== '' && !isNaN(parseFloat(rawRate));
    if (p > 0 && hasRate) {
      const r = parseFloat(rawRate);
      return (p - p * (r / 100)).toFixed(2);
    }
    return '';
  }, [principalAmount, customerChargeRate]);

  const computedProfit = useMemo(() => {
    const p = parseFloat(principalAmount) || 0;
    const rawRate = String(customerChargeRate ?? '').trim();
    if (!(p > 0 && rawRate !== '' && !isNaN(parseFloat(rawRate)))) return '0.00';
    const custR = parseFloat(rawRate);
    const ourR = parseFloat(ourChargeRate) || 0;
    let fee = 0;
    if (selectedGatewayObj) {
      const pmUpper = String(paymentMethod || '').trim().toUpperCase();
      const nonImps = ['NEFT', 'RTGS', 'UPI', 'CASH'];
      const isSameRail = String(selectedGatewayObj.name).trim().toUpperCase() === pmUpper;
      if (!nonImps.includes(pmUpper) || isSameRail) {
        const v = parseFloat(selectedGatewayObj.charge_value) || 0;
        fee = selectedGatewayObj.charge_type === 'percent' ? p * (v / 100) : v;
      }
    }
    return (p * ((custR - ourR) / 100) - fee).toFixed(2);
  }, [principalAmount, customerChargeRate, ourChargeRate, selectedGatewayObj, paymentMethod]);

  const resetForm = () => {
    setEditingRecord(null);
    setEntryDate(todayStr);
    setStaffName((currentUser || '').trim() || staffOptions[0] || '');
    setCustomerPhone('');
    setCustomerName('');
    setSourceCardBank('');
    setSourceCardNetwork('RUPAY');
    setSourceCardLast4('');
    setGateway(gatewayOptions[0] || 'N1 PAY');
    setPayoutGateway('');
    setTargetCardBank('');
    setTargetCardNetwork('VISA');
    setTargetCardLast4('');
    setPrincipalAmount('');
    setCustomerChargeRate('');
    setPaymentMethod('IMPS');
    setRemarks('');
    setIsVerified(true);
  };

  const clearDraftByKey = async (draftKey) => {
    if (!draftKey) return;
    removeLocalPendingDraft(draftKey);
    if (typeof onDraftsChanged === 'function') onDraftsChanged();
    try {
      await discardPendingDraft(draftKey);
    } catch {
      // ignore offline
    }
  };

  const openNewModal = () => {
    resetForm();
    const userSlug = String(loginUsername || currentUser || role || 'user')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    setActiveDraftKey(`c2c_${activeBranch}_${userSlug}_${Date.now()}`);
    setShowModal(true);
  };

  const openEditModal = (rec) => {
    setEditingRecord(rec);
    setActiveDraftKey('');
    setEntryDate(String(rec.date || todayStr).slice(0, 10));
    setStaffName(rec.staff_name || (currentUser || '').trim() || staffOptions[0] || '');
    setCustomerPhone(rec.customer_phone || '');
    setCustomerName(rec.customer_name || '');
    setSourceCardBank(rec.source_card_bank || '');
    setSourceCardNetwork(rec.source_card_network || 'RUPAY');
    setSourceCardLast4(rec.source_card_last4 || '');
    setGateway(rec.gateway || gatewayOptions[0] || 'N1 PAY');
    setSubGateway(rec.sub_gateway || '');
    setPayoutGateway(rec.payout_gateway || rec.gateway || '');
    setTargetCardBank(rec.target_card_bank || '');
    setTargetCardNetwork(rec.target_card_network || 'VISA');
    setTargetCardLast4(rec.target_card_last4 || '');
    setPrincipalAmount(rec.principal_amount !== undefined && rec.principal_amount !== null ? String(rec.principal_amount) : '');
    setCustomerChargeRate(rec.customer_charge_rate !== undefined && rec.customer_charge_rate !== null ? String(rec.customer_charge_rate) : '');
    setOurChargeRate(rec.our_charge_rate !== undefined && rec.our_charge_rate !== null ? String(rec.our_charge_rate) : '');
    setPaymentMethod(rec.payment_method || 'IMPS');
    setRemarks(rec.remarks || '');
    setIsVerified(rec.is_verified !== false);
    setShowModal(true);
  };

  useEffect(() => {
    if (!resumeRequest?.draft) return;
    const d = resumeRequest.draft;
    const f = d.form_data || {};
    setEditingRecord(null);
    setActiveDraftKey(d.draft_key || '');
    setEntryDate(f.entryDate || todayStr);
    setStaffName(f.staffName || d.staff_name || (currentUser || '').trim() || staffOptions[0] || '');
    setCustomerPhone(f.customerPhone || d.customer_phone || '');
    setCustomerName(f.customerName || d.customer_name || '');
    setSourceCardBank(f.sourceCardBank || '');
    setSourceCardNetwork(f.sourceCardNetwork || 'RUPAY');
    setSourceCardLast4(f.sourceCardLast4 || '');
    setGateway(f.gateway || d.gateway || gatewayOptions[0] || 'N1 PAY');
    setSubGateway(f.subGateway || '');
    setPayoutGateway(f.payoutGateway || '');
    setTargetCardBank(f.targetCardBank || '');
    setTargetCardNetwork(f.targetCardNetwork || 'VISA');
    setTargetCardLast4(f.targetCardLast4 || '');
    setPrincipalAmount(f.principalAmount || (d.amount ? String(d.amount) : ''));
    setCustomerChargeRate(f.customerChargeRate || '');
    setOurChargeRate(f.ourChargeRate || '');
    setPaymentMethod(f.paymentMethod || 'IMPS');
    setRemarks(f.remarks || '');
    setIsVerified(f.isVerified !== false);
    setShowModal(true);
    if (typeof onClearResumeRequest === 'function') {
      onClearResumeRequest();
    }
  }, [resumeRequest, onClearResumeRequest, todayStr, currentUser, staffOptions, gatewayOptions]);

  // Auto-save C2C draft while typing in Create mode (power-cut recovery)
  const autosaveTimerRef = useRef(null);
  useEffect(() => {
    if (!showModal || editingRecord || !activeDraftKey) return;
    const hasMeaningfulData = Boolean(
      customerPhone ||
        customerName ||
        sourceCardBank ||
        sourceCardLast4 ||
        targetCardBank ||
        targetCardLast4 ||
        principalAmount ||
        customerChargeRate
    );
    if (!hasMeaningfulData) return;

    const draftObj = {
      draft_key: activeDraftKey,
      branch: activeBranch,
      entry_type: 'CARD_TO_CARD',
      staff_name: staffName,
      username: loginUsername || currentUser || role,
      customer_name: customerName,
      customer_phone: customerPhone,
      amount: parseFloat(principalAmount) || 0,
      gateway,
      date: todayStr,
      form_data: {
        entryDate,
        staffName,
        customerPhone,
        customerName,
        sourceCardBank,
        sourceCardNetwork,
        sourceCardLast4,
        gateway,
        subGateway,
        payoutGateway,
        targetCardBank,
        targetCardNetwork,
        targetCardLast4,
        principalAmount,
        customerChargeRate,
        ourChargeRate,
        paymentMethod,
        remarks,
        isVerified,
      },
    };

    saveLocalPendingDraft(draftObj);
    if (typeof onDraftsChanged === 'function') onDraftsChanged();

    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      autosavePendingDraft(draftObj).catch(() => {
        // silent offline fallback
      });
    }, 450);

    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [
    showModal,
    editingRecord,
    activeDraftKey,
    activeBranch,
    role,
    currentUser,
    loginUsername,
    todayStr,
    entryDate,
    staffName,
    customerPhone,
    customerName,
    sourceCardBank,
    sourceCardNetwork,
    sourceCardLast4,
    gateway,
    subGateway,
    payoutGateway,
    targetCardBank,
    targetCardNetwork,
    targetCardLast4,
    principalAmount,
    customerChargeRate,
    ourChargeRate,
    paymentMethod,
    remarks,
    isVerified,
    onDraftsChanged,
  ]);

  const handleCloseModal = () => {
    const keyToDiscard = activeDraftKey;
    resetForm();
    setActiveDraftKey('');
    setShowModal(false);
    if (keyToDiscard) {
      clearDraftByKey(keyToDiscard);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const phoneDigits = String(customerPhone || '').replace(/\D/g, '');
    if (phoneDigits.length !== 10) {
      alert('Customer Mobile Number must be strictly 10 digits.');
      return;
    }
    if (!sourceCardLast4 || sourceCardLast4.length !== 4 || !targetCardLast4 || targetCardLast4.length !== 4) {
      alert('Both Source Card and Target Card Last 4 digits must be 4 digits.');
      return;
    }
    if (String(customerChargeRate ?? '').trim() === '') {
      alert('Please enter Customer Charges (%).');
      return;
    }

    setSaving(true);
    try {
      const effectivePayoutGw = String(payoutGateway || gateway || '').trim().toUpperCase();
      const payload = {
        branch: activeBranch,
        date: editingRecord ? (isAdmin ? entryDate : editingRecord.date || todayStr) : todayStr,
        staff_name: staffName,
        customer_name: customerName.trim(),
        customer_phone: phoneDigits,
        source_card_bank: sourceCardBank.trim(),
        source_card_network: sourceCardNetwork,
        source_card_last4: sourceCardLast4,
        gateway,
        sub_gateway: subGateway,
        payout_gateway: effectivePayoutGw,
        target_card_bank: targetCardBank.trim(),
        target_card_network: targetCardNetwork,
        target_card_last4: targetCardLast4,
        principal_amount: parseFloat(principalAmount) || 0,
        customer_charge_rate: parseFloat(customerChargeRate) || 0,
        customer_payout_amount: parseFloat(computedPayout) || 0,
        payment_method: paymentMethod,
        remarks: remarks.trim(),
        is_verified: Boolean(isVerified),
      };
      if (isAdmin) {
        payload.our_charge_rate = parseFloat(ourChargeRate) || 0;
        payload.profit_made = parseFloat(computedProfit) || 0;
      }
      if (editingRecord && editingRecord.id) {
        await updateCardToCardPayment(editingRecord.id, payload);
      } else {
        await createCardToCardPayment(payload);
        if (activeDraftKey) {
          await clearDraftByKey(activeDraftKey);
          setActiveDraftKey('');
        }
      }
      resetForm();
      setShowModal(false);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || err.message || 'Failed to save Card to Card Payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this Card to Card Payment record?')) return;
    try {
      await deleteCardToCardPayment(id);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete record.');
    }
  };

  const availableYears = useMemo(() => {
    const yrs = new Set([String(new Date().getFullYear())]);
    (cardToCardPayments || []).forEach((r) => {
      if (r.date) yrs.add(String(r.date).split('-')[0]);
    });
    return Array.from(yrs).sort().reverse();
  }, [cardToCardPayments]);

  const filteredRecords = useMemo(() => {
    const activeUserClean = String(currentUser || '').trim().toLowerCase();
    const activeUserCompact = activeUserClean.replace(/\s+/g, '');
    return (cardToCardPayments || []).filter((item) => {
      const d = String(item.date || '').slice(0, 10);
      if (!isAdmin) {
        if (d !== todayStr) return false;
        if (activeUserClean) {
          const staffClean = String(item.staff_name || '').trim().toLowerCase();
          if (staffClean !== activeUserClean && staffClean.replace(/\s+/g, '') !== activeUserCompact) {
            return false;
          }
        }
      }
      if (isAdmin) {
        if (selectedDate && d !== selectedDate) return false;
        if (!selectedDate && selectedYear !== 'ALL' && d.split('-')[0] !== selectedYear) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${item.customer_name || ''} ${item.customer_phone || ''} ${item.source_card_last4 || ''} ${item.target_card_last4 || ''} ${item.gateway || ''} ${item.staff_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cardToCardPayments, isAdmin, todayStr, selectedDate, selectedYear, searchQuery, currentUser]);

  const stats = useMemo(() => {
    const principal = filteredRecords.reduce((a, r) => a + (Number(r.principal_amount) || 0), 0);
    const payout = filteredRecords.reduce((a, r) => a + (Number(r.customer_payout_amount) || 0), 0);
    const profit = filteredRecords.reduce((a, r) => a + (Number(r.profit_made) || 0), 0);
    return { count: filteredRecords.length, principal, payout, profit };
  }, [filteredRecords]);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4 sm:space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg sm:text-xl font-bold text-slate-800">
              {activeBranch} Card to Card Payment
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
              Card Transfer Ledger
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500">
            Transfer balance directly from a Source Credit Card to clear a Target Credit Card bill.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewModal}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow transition cursor-pointer"
        >
          + New Card to Card Payment
        </button>
      </div>

      {/* Shared Swipe + Card-to-Card Website Gateway Wallet Balances */}
      <GatewayWalletProfitGrid
        transactions={transactions}
        cardToCardPayments={cardToCardPayments}
        platformCharges={platformCharges}
        activeBranch={activeBranch}
        selectedDate={selectedDate}
        selectedYear={selectedYear}
        role={role}
        walletScope="SWIPE"
        onWalletsLoaded={setWalletBalances}
      />

      {/* Summary KPI Strip */}
      <div className={`grid grid-cols-2 ${isAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-2.5`}>
        <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
          <span className="text-[9px] uppercase font-bold text-slate-500 block">Total Records</span>
          <p className="text-base font-extrabold text-slate-900 mt-0.5">{stats.count} Entries</p>
        </div>
        <div className="bg-indigo-50/70 p-2.5 rounded-lg border border-indigo-200">
          <span className="text-[9px] uppercase font-bold text-indigo-700 block">Total Principal Swiped</span>
          <p className="text-base font-extrabold text-indigo-700 mt-0.5">{formatINR(stats.principal)}</p>
        </div>
        <div className="bg-blue-50/70 p-2.5 rounded-lg border border-blue-200">
          <span className="text-[9px] uppercase font-bold text-blue-700 block">Net Transferred to Target Card</span>
          <p className="text-base font-extrabold text-blue-700 mt-0.5">{formatINR(stats.payout)}</p>
        </div>
        {isAdmin && (
          <div className="bg-emerald-50/70 p-2.5 rounded-lg border border-emerald-200">
            <span className="text-[9px] uppercase font-bold text-emerald-800 block">Net Spread Profit</span>
            <p className="text-base font-extrabold text-emerald-700 mt-0.5">{formatINR(stats.profit)}</p>
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin ? (
            <>
              <select
                aria-label="Filter C2C by Year"
                value={selectedYear}
                onChange={(e) => {
                  setSelectedYear(e.target.value);
                  setSelectedDate('');
                }}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">All Years</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Filter C2C by Date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              />
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded-lg cursor-pointer"
                >
                  ✕ Clear Date
                </button>
              )}
            </>
          ) : (
            <span className="text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-lg">
              📅 Today&apos;s Card to Card Payments ({todayStr})
            </span>
          )}
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search customer, phone, last 4..."
          className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 w-full sm:w-56"
        />
      </div>

      {/* Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs text-slate-700 mobile-compact-table">
          <thead className="bg-slate-900 text-white uppercase text-[11px]">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Staff</th>
              <th className="p-3">Customer &amp; Mobile</th>
              <th className="p-3">Source Card → Target Card</th>
              <th className="p-3">Gateway</th>
              <th className="p-3 text-right">Principal (₹)</th>
              <th className="p-3 text-right">Cust %</th>
              <th className="p-3 text-right">Net Transfer (₹)</th>
              {isAdmin && <th className="p-3 text-right">Our %</th>}
              {isAdmin && <th className="p-3 text-right">Profit (₹)</th>}
              <th className="p-3 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRecords.length > 0 ? (
              filteredRecords.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50">
                  <td className="p-3 font-semibold">{rec.date}</td>
                  <td className="p-3 font-bold uppercase text-slate-800">{rec.staff_name || '—'}</td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900 uppercase">{rec.customer_name || '—'}</div>
                    <div className="text-[11px] font-mono text-indigo-700">{rec.customer_phone}</div>
                  </td>
                  <td className="p-3 font-mono text-[11px]">
                    <span className="bg-amber-50 text-amber-900 border border-amber-200 px-1.5 py-0.5 rounded font-bold">
                      {rec.source_card_bank || 'SRC'} [{rec.source_card_last4}]
                    </span>
                    <span className="mx-1.5 text-slate-400 font-sans font-bold">→</span>
                    <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">
                      {rec.target_card_bank || 'DST'} [{rec.target_card_last4}]
                    </span>
                  </td>
                  <td className="p-3">
                    <span className="font-bold text-slate-800">{rec.gateway}</span>
                    {rec.sub_gateway && (
                      <span className="block text-[10px] text-indigo-700 font-semibold">{rec.sub_gateway}</span>
                    )}
                  </td>
                  <td className="p-3 text-right font-bold">{formatINR(rec.principal_amount)}</td>
                  <td className="p-3 text-right">{Number(rec.customer_charge_rate || 0).toFixed(2)}%</td>
                  <td className="p-3 text-right font-extrabold text-blue-700">
                    {formatINR(rec.customer_payout_amount)}
                  </td>
                  {isAdmin && (
                    <td className="p-3 text-right text-slate-600">
                      {Number(rec.our_charge_rate || 0).toFixed(2)}%
                    </td>
                  )}
                  {isAdmin && (
                    <td className="p-3 text-right font-extrabold text-emerald-700">
                      {formatINR(rec.profit_made)}
                    </td>
                  )}
                  <td className="p-3 text-center whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(rec)}
                      className="text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 px-2 py-1 rounded text-xs font-semibold cursor-pointer"
                      title="Edit Card to Card Payment"
                    >
                      ✏️ Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(rec.id)}
                      className="text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded text-xs cursor-pointer"
                      title="Delete Card to Card Payment"
                    >
                      🗑️
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={isAdmin ? 11 : 9} className="p-8 text-center text-slate-400">
                  No Card to Card Payment records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Card to Card Payment Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden my-auto border border-slate-200">
            <div className="bg-indigo-900 text-white px-6 py-3.5 flex justify-between items-center shrink-0">
              <h4 className="text-lg font-bold">
                {editingRecord ? `✏️ Edit Card to Card Payment #${editingRecord.id} (${activeBranch})` : `🔄 New Card to Card Payment (${activeBranch})`}
              </h4>
              <button
                type="button"
                onClick={handleCloseModal}
                className="text-indigo-200 hover:text-white font-bold text-2xl leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Staff / Employee *</label>
                  <select
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold bg-white"
                    required
                  >
                    {staffOptions.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Date {editingRecord && isAdmin ? '' : '(Fixed Today)'}
                  </label>
                  <input
                    type="date"
                    value={editingRecord ? entryDate : todayStr}
                    onChange={(e) => setEntryDate(e.target.value)}
                    disabled={!editingRecord || !isAdmin}
                    readOnly={!editingRecord || !isAdmin}
                    className={`w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold ${
                      editingRecord && isAdmin ? 'bg-white text-slate-800' : 'bg-slate-100 text-slate-600'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Customer Mobile Number (10 Digits) *
                  </label>
                  <input
                    type="tel"
                    maxLength={10}
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(String(e.target.value || '').replace(/\D/g, '').slice(0, 10))}
                    placeholder="e.g. 9876543210"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Customer Full Name *</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. RAMESH KUMAR"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold uppercase"
                    required
                  />
                </div>

                {/* Source Card (Swiped Card) */}
                <div className="md:col-span-2 bg-amber-50/60 border border-amber-200 rounded-xl p-3 space-y-2">
                  <span className="text-xs font-extrabold uppercase text-amber-900 block">
                    1. Source Card (Swiped Card) &amp; Gateway
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={sourceCardBank}
                      onChange={(e) => setSourceCardBank(e.target.value)}
                      placeholder="Source Bank (e.g. HDFC)"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold uppercase"
                      required
                    />
                    <select
                      value={sourceCardNetwork}
                      onChange={(e) => setSourceCardNetwork(e.target.value)}
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                    >
                      <option value="RUPAY">RUPAY</option>
                      <option value="VISA">VISA</option>
                      <option value="MASTER">MASTER</option>
                      <option value="AMEX">AMEX</option>
                    </select>
                    <input
                      type="text"
                      maxLength={4}
                      value={sourceCardLast4}
                      onChange={(e) => setSourceCardLast4(String(e.target.value || '').replace(/\D/g, '').slice(0, 4))}
                      placeholder="Source Last 4 *"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <select
                      value={gateway}
                      onChange={(e) => setGateway(e.target.value)}
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                    >
                      {gatewayOptions.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                    {subGatewayOptions.length > 0 ? (
                      <select
                        value={subGateway}
                        onChange={(e) => setSubGateway(e.target.value)}
                        className="px-3 py-2 bg-white border border-indigo-300 rounded-lg text-xs font-bold text-indigo-900"
                      >
                        {subGatewayOptions.map((s) => (
                          <option key={s.name} value={s.name}>{s.name}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={subGateway}
                        onChange={(e) => setSubGateway(e.target.value)}
                        placeholder="Sub-Gateway (optional)"
                        className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                      />
                    )}
                  </div>
                </div>

                {/* Target Card (Bill Paid To) */}
                <div className="md:col-span-2 bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 space-y-2">
                  <span className="text-xs font-extrabold uppercase text-emerald-900 block">
                    2. Target Credit Card (Receiving Bill Payment)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={targetCardBank}
                      onChange={(e) => setTargetCardBank(e.target.value)}
                      placeholder="Target Bank (e.g. ICICI)"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold uppercase"
                      required
                    />
                    <select
                      value={targetCardNetwork}
                      onChange={(e) => setTargetCardNetwork(e.target.value)}
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                    >
                      <option value="VISA">VISA</option>
                      <option value="MASTER">MASTER</option>
                      <option value="RUPAY">RUPAY</option>
                      <option value="AMEX">AMEX</option>
                    </select>
                    <input
                      type="text"
                      maxLength={4}
                      value={targetCardLast4}
                      onChange={(e) => setTargetCardLast4(String(e.target.value || '').replace(/\D/g, '').slice(0, 4))}
                      placeholder="Target Last 4 *"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                      required
                    />
                  </div>
                </div>

                {/* Amounts */}
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Principal Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    value={principalAmount}
                    onChange={(e) => setPrincipalAmount(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Customer Charges (%) *</label>
                  <input
                    type="number"
                    step="0.01"
                    value={customerChargeRate}
                    onChange={(e) => setCustomerChargeRate(e.target.value)}
                    placeholder="e.g. 2.50"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-bold"
                    required
                  />
                </div>

                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                  <span className="text-[11px] font-extrabold uppercase text-blue-900 block">
                    Customer Amount (Auto After Charges)
                  </span>
                  <input
                    type="text"
                    value={computedPayout ? `₹ ${computedPayout}` : ''}
                    placeholder="Enter Customer Charges %"
                    readOnly
                    className="w-full mt-1 px-3 py-1.5 bg-white border border-blue-200 rounded-lg text-lg font-black text-blue-900 font-mono placeholder:text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Pay Target Card From Website Wallet
                  </label>
                  <select
                    aria-label="Pay Target Card From Wallet"
                    value={payoutGateway || gateway}
                    onChange={(e) => setPayoutGateway(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold bg-white"
                  >
                    {walletGatewayOptions.map((gw) => (
                      <option key={gw} value={gw}>{formatWalletLabel(gw)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Remarks</label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional note"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold shadow cursor-pointer"
                >
                  {saving ? 'Saving...' : editingRecord ? 'Save Changes' : 'Save Card to Card Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
