import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  createCardToCardPayment,
  updateCardToCardPayment,
  deleteCardToCardPayment,
  addCardToCardPayout,
  getGatewayWallets,
  getBankAccounts,
  autosavePendingDraft,
  discardPendingDraft,
  saveLocalPendingDraft,
  removeLocalPendingDraft,
  setCardToCardSettlement,
  formatTimestampIST,
  floorRupees,
} from '../api';
import GatewayWalletProfitGrid from './GatewayWalletProfitGrid';
import BackdatePermissionBanner from './BackdatePermissionBanner';
import BankSelectWithAdd from './BankSelectWithAdd';
import AmountInput from './AmountInput';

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
  banks = EMPTY_LIST,
  onBankAdded,
  reloadData,
  resumeRequest = null,
  onClearResumeRequest,
  onDraftsChanged,
  onOpenHistory,
}) {
  const isAdmin = (role || '').toLowerCase() === 'admin';
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [showModal, setShowModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [walletBalances, setWalletBalances] = useState([]);
  const [activeDraftKey, setActiveDraftKey] = useState('');
  const [selectedYear, setSelectedYear] = useState('ALL');
  const [selectedDate, setSelectedDate] = useState(() => (isAdmin ? '' : todayStr));
  const prevIsAdminRef = useRef(isAdmin);
  useEffect(() => {
    if (prevIsAdminRef.current !== isAdmin) {
      prevIsAdminRef.current = isAdmin;
      setSelectedDate(isAdmin ? '' : todayStr);
      setSelectedYear('ALL');
    }
  }, [isAdmin, todayStr]);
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
  const [unlockBackdate, setUnlockBackdate] = useState(false);
  const [backdateRequestSent, setBackdateRequestSent] = useState(false);
  const [backdateApprovalId, setBackdateApprovalId] = useState(null);
  const [teamLeadBackdateReason, setTeamLeadBackdateReason] = useState('');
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
  const [bankAccounts, setBankAccounts] = useState([]);
  const [principalAccountId, setPrincipalAccountId] = useState('');
  const [routeThroughPrincipalAccount, setRouteThroughPrincipalAccount] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getBankAccounts({ branch: activeBranch })
      .then((res) => {
        if (!cancelled && Array.isArray(res?.data)) {
          setBankAccounts(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeBranch, showModal]);

  // Two-step wallet settlement + split payout state (same workflow as Credit Swipe)
  const [savedC2CSwipeId, setSavedC2CSwipeId] = useState(null);
  const [savingSwipeStep, setSavingSwipeStep] = useState(false);
  const [walletCreditSummary, setWalletCreditSummary] = useState(null);
  const [payoutMode, setPayoutMode] = useState('full');
  const [payoutSplits, setPayoutSplits] = useState([]);
  const [splitDraftGateway, setSplitDraftGateway] = useState('N1 PAY');
  const [splitDraftMethod, setSplitDraftMethod] = useState('IMPS');
  const [splitDraftAmount, setSplitDraftAmount] = useState('');

  // Pending Target Payout Modal State
  const [pendingModalRec, setPendingModalRec] = useState(null);
  const [pendingPayGateway, setPendingPayGateway] = useState('N1 PAY');
  const [pendingPayMethod, setPendingPayMethod] = useState('IMPS');
  const [pendingPayAmount, setPendingPayAmount] = useState('');
  const [pendingPaySaving, setPendingPaySaving] = useState(false);
  const [pendingPayError, setPendingPayError] = useState('');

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
      return floorRupees(p - p * (r / 100)).toFixed(2);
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
    const custPayout = floorRupees(p - p * (custR / 100));
    const settled = p - p * (ourR / 100) - fee;
    return (settled - custPayout).toFixed(2);
  }, [principalAmount, customerChargeRate, ourChargeRate, selectedGatewayObj, paymentMethod]);

  const totalDraftSplitsPaid = useMemo(
    () => payoutSplits.reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
    [payoutSplits]
  );

  const pendingAfterDraftSplits = useMemo(() => {
    const target = Number(computedPayout || 0);
    return Math.max(0, Number((target - totalDraftSplitsPaid).toFixed(2)));
  }, [computedPayout, totalDraftSplitsPaid]);

  const handleAddSplitDraft = () => {
    const amt = Number(splitDraftAmount || 0);
    if (amt <= 0) {
      alert('Please enter the amount sent from this website.');
      return;
    }
    const gw = String(splitDraftGateway || gateway || 'N1 PAY').trim().toUpperCase();
    const pm = String(splitDraftMethod || paymentMethod || 'IMPS').trim().toUpperCase();
    setPayoutSplits((prev) => [
      ...prev,
      { gateway: gw, payment_method: pm, amount: Number(amt.toFixed(2)), date: todayStr },
    ]);
    const nextRem = Math.max(0, Number(((Number(computedPayout || 0)) - (totalDraftSplitsPaid + amt)).toFixed(2)));
    setSplitDraftAmount(nextRem > 0 ? String(nextRem) : '');
  };

  const handleRemoveSplitDraft = (idx) => {
    setPayoutSplits((prev) => prev.filter((_, i) => i !== idx));
  };

  const refreshLiveWalletsAfterCredit = async (gwUpper, creditedDelta) => {
    try {
      const wRes = await getGatewayWallets({ branch: activeBranch, wallet_scope: 'SWIPE' });
      if (wRes?.data && Array.isArray(wRes.data.wallets)) {
        setWalletBalances(
          wRes.data.wallets.map((w) => ({
            gateway: w.gateway,
            walletTitle: w.wallet_title || `${w.gateway} Wallet`,
            addedBalance: Number(w.added_balance || 0),
            swipeBalance: Number(w.swipe_balance || 0),
            c2cBalance: Number(w.c2c_balance || 0),
            earnedBalance: Number(w.earned_balance || 0),
            paidOut: Number(w.paid_out || 0),
            totalBalance: Number(w.total_balance || 0),
            txCount: Number(w.tx_count || 0),
          }))
        );
        return;
      }
    } catch {
      // fallback optimistic update when offline/unit test mocks omit wallets
    }
    setWalletBalances((prev) => {
      const compactGw = gwUpper.replace(/[^A-Z0-9]/g, '');
      const exists = (prev || []).some(
        (w) => String(w.gateway || '').toUpperCase().replace(/[^A-Z0-9]/g, '') === compactGw
      );
      if (exists) {
        return prev.map((w) =>
          String(w.gateway || '').toUpperCase().replace(/[^A-Z0-9]/g, '') === compactGw
            ? { ...w, totalBalance: Number((Number(w.totalBalance || 0) + creditedDelta).toFixed(2)) }
            : w
        );
      }
      return [
        ...(prev || []),
        { gateway: gwUpper, walletTitle: `${gwUpper} Wallet`, totalBalance: creditedDelta },
      ];
    });
  };

  const resetForm = () => {
    setEditingRecord(null);
    setSavedC2CSwipeId(null);
    setSavingSwipeStep(false);
    setWalletCreditSummary(null);
    setPayoutMode('full');
    setPayoutSplits([]);
    setSplitDraftGateway(gatewayOptions[0] || 'N1 PAY');
    setSplitDraftMethod('IMPS');
    setSplitDraftAmount('');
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
    setPrincipalAccountId('');
    setRouteThroughPrincipalAccount(false);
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
    resetForm();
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
    setPrincipalAccountId(rec.principal_account ? String(rec.principal_account) : '');
    setRouteThroughPrincipalAccount(Boolean(rec.route_through_principal_account));
    const existingPayouts = Array.isArray(rec.payout_splits) ? rec.payout_splits : [];
    const hasPending = Number(rec.pending_customer_payout || 0) > 0.01;
    if (existingPayouts.length > 1 || hasPending) {
      setPayoutMode('partial');
      setPayoutSplits(existingPayouts);
    } else {
      setPayoutMode('full');
      setPayoutSplits([]);
    }
    setShowModal(true);
  };

  useEffect(() => {
    if (!resumeRequest?.draft) return;
    const d = resumeRequest.draft;
    const f = d.form_data || {};
    setEditingRecord(null);
    setActiveDraftKey(d.draft_key || '');
    const restoredDate = f.entryDate || todayStr;
    const isBackdated = Boolean(f.unlockBackdate || (restoredDate && restoredDate < todayStr));
    setEntryDate(restoredDate);
    setUnlockBackdate(isBackdated);
    setBackdateRequestSent(Boolean(f.backdateRequestSent || isBackdated));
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
    setPrincipalAccountId(f.principalAccountId || '');
    setRouteThroughPrincipalAccount(Boolean(f.routeThroughPrincipalAccount));
    setShowModal(true);
    if (typeof onClearResumeRequest === 'function') {
      onClearResumeRequest();
    }
  }, [resumeRequest, onClearResumeRequest, todayStr, currentUser, staffOptions, gatewayOptions]);

  const buildC2CDraftObject = (draftKeyVal, forceBackdateFlag = false) => {
    const isBackdatedEntry = Boolean(
      forceBackdateFlag || unlockBackdate || backdateRequestSent || (entryDate && entryDate < todayStr)
    );
    return {
      draft_key: draftKeyVal,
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
        unlockBackdate: isBackdatedEntry,
        backdateRequestSent: Boolean(forceBackdateFlag || backdateRequestSent),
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
        principalAccountId,
        routeThroughPrincipalAccount,
      },
    };
  };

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
        customerChargeRate ||
        unlockBackdate ||
        backdateRequestSent ||
        (entryDate && entryDate < todayStr)
    );
    if (!hasMeaningfulData) return;

    const draftObj = buildC2CDraftObject(activeDraftKey);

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
    unlockBackdate,
    backdateRequestSent,
    onDraftsChanged,
  ]);

  const handleC2CBackdateRequestSent = async () => {
    setBackdateRequestSent(true);
    const draftKeyVal =
      activeDraftKey ||
      `c2c_${activeBranch}_${String(loginUsername || currentUser || role || 'user').trim().toLowerCase().replace(/[^a-z0-9]/g, '')}_${Date.now()}`;
    if (!activeDraftKey) setActiveDraftKey(draftKeyVal);
    const draftObj = buildC2CDraftObject(draftKeyVal, true);
    saveLocalPendingDraft(draftObj);
    if (typeof onDraftsChanged === 'function') onDraftsChanged();
    try {
      await autosavePendingDraft(draftObj);
    } catch {
      saveLocalPendingDraft(draftObj);
    }
    if (typeof reloadData === 'function') await reloadData();
  };

  const handleCloseModal = () => {
    const keyToDiscard = activeDraftKey;
    const keepForPendingApproval = Boolean(backdateRequestSent || (entryDate && entryDate < todayStr));
    resetForm();
    setBackdateRequestSent(false);
    setUnlockBackdate(false);
    setActiveDraftKey('');
    setShowModal(false);
    if (keyToDiscard && !keepForPendingApproval) {
      clearDraftByKey(keyToDiscard);
    }
  };

  const handleSaveSwipeToWallet = async () => {
    if (savedC2CSwipeId || savingSwipeStep) return;
    const phoneDigits = String(customerPhone || '').replace(/\D/g, '');
    if (phoneDigits.length !== 10) {
      alert('Customer Mobile Number must be strictly 10 digits.');
      return;
    }
    if (!customerName || !customerName.trim()) {
      alert('Please enter Customer Full Name.');
      return;
    }
    if (!sourceCardBank || !sourceCardBank.trim()) {
      alert('Please select Source Card Bank.');
      return;
    }
    if (!sourceCardLast4 || sourceCardLast4.length !== 4) {
      alert('Source Card Last 4 digits must be strictly 4 digits.');
      return;
    }
    if (!gateway || !gateway.trim()) {
      alert('Please select a Gateway / Website.');
      return;
    }
    if (!(parseFloat(principalAmount) > 0)) {
      alert('Please enter Principal Amount (₹) greater than 0.');
      return;
    }

    setSavingSwipeStep(true);
    try {
      const gwUpper = String(gateway || 'N1 PAY').trim().toUpperCase();
      const hasCustRate = String(customerChargeRate ?? '').trim() !== '';
      const payload = {
        branch: activeBranch,
        date: entryDate || todayStr,
        staff_name: staffName,
        customer_name: customerName.trim() || 'Customer',
        customer_phone: phoneDigits,
        source_card_bank: sourceCardBank.trim(),
        source_card_network: sourceCardNetwork,
        source_card_last4: String(sourceCardLast4 || '').replace(/\D/g, '').slice(0, 4),
        gateway: gwUpper,
        sub_gateway: subGateway,
        payout_gateway: gwUpper,
        target_card_bank: targetCardBank.trim(),
        target_card_network: targetCardNetwork,
        target_card_last4: String(targetCardLast4 || '').replace(/\D/g, '').slice(0, 4),
        principal_amount: parseFloat(principalAmount) || 0,
        customer_charge_rate: hasCustRate ? parseFloat(customerChargeRate) || 0 : 0,
        customer_payout_amount: hasCustRate ? parseFloat(computedPayout) || 0 : 0,
        payment_method: paymentMethod,
        payout_splits: [],
        remarks: remarks.trim(),
        is_verified: Boolean(isVerified),
        principal_account: principalAccountId ? Number(principalAccountId) : null,
        route_through_principal_account: Boolean(principalAccountId && routeThroughPrincipalAccount),
      };
      if (backdateApprovalId) {
        payload.backdate_approval_id = backdateApprovalId;
      }
      if (role === 'team_lead' && teamLeadBackdateReason.trim()) {
        payload.backdate_reason = teamLeadBackdateReason.trim();
        payload.team_lead_override = true;
      }
      if (isAdmin) {
        payload.our_charge_rate = parseFloat(ourChargeRate) || 0;
        payload.profit_made = hasCustRate ? parseFloat(computedProfit) || 0 : 0;
      }

      const res = await createCardToCardPayment(payload);
      const created = res?.data || {};
      const ourRateNum = parseFloat(ourChargeRate) || 0;
      const fallbackCredited = Number(
        Math.max(0, (parseFloat(principalAmount) || 0) * (1 - ourRateNum / 100)).toFixed(2)
      );
      const creditedAmt =
        created.settled_wallet_amount !== undefined
          ? Number(created.settled_wallet_amount)
          : fallbackCredited;

      setSavedC2CSwipeId(created.id || `saved-${Date.now()}`);
      setWalletCreditSummary({ gateway: gwUpper, amount: creditedAmt });
      setPayoutGateway(gwUpper);
      setSplitDraftGateway(gwUpper);

      await refreshLiveWalletsAfterCredit(gwUpper, creditedAmt);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || err.message || 'Failed to save swipe to wallet.');
    } finally {
      setSavingSwipeStep(false);
    }
  };

  const openPendingPayModal = (rec) => {
    const rem = Number(rec.pending_customer_payout || 0);
    const defaultGw = String(rec.payout_gateway || rec.gateway || 'N1 PAY').trim().toUpperCase();
    setPendingModalRec(rec);
    setPendingPayGateway(defaultGw);
    setPendingPayMethod(rec.payment_method || 'IMPS');
    setPendingPayAmount(rem > 0 ? rem.toFixed(2) : '');
    setPendingPayError('');
  };

  const handleSavePendingPayout = async (e) => {
    e.preventDefault();
    if (!pendingModalRec) return;
    const amt = Number(pendingPayAmount || 0);
    if (amt <= 0) {
      setPendingPayError('Please enter an amount greater than ₹0.');
      return;
    }
    setPendingPaySaving(true);
    setPendingPayError('');
    try {
      await addCardToCardPayout(pendingModalRec.id, {
        gateway: pendingPayGateway,
        payment_method: pendingPayMethod,
        amount: amt,
        date: todayStr,
      });
      setPendingModalRec(null);
      if (reloadData) await reloadData();
    } catch (err) {
      setPendingPayError(err?.response?.data?.detail || 'Failed to save pending payout.');
    } finally {
      setPendingPaySaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const phoneDigits = String(customerPhone || '').replace(/\D/g, '');
    if (phoneDigits.length !== 10) {
      alert('Customer Mobile Number must be strictly 10 digits.');
      return;
    }
    if (!customerName || !customerName.trim()) {
      alert('Please enter Customer Full Name.');
      return;
    }
    if (!sourceCardBank || !sourceCardBank.trim() || !targetCardBank || !targetCardBank.trim()) {
      alert('Please select both Source Card Bank and Target Card Bank.');
      return;
    }
    if (!sourceCardLast4 || sourceCardLast4.length !== 4 || !targetCardLast4 || targetCardLast4.length !== 4) {
      alert('Both Source Card and Target Card Last 4 digits must be strictly 4 digits.');
      return;
    }
    const principalNum = parseFloat(principalAmount) || 0;
    if (!(principalNum > 0)) {
      alert('Please enter Principal Amount (₹) greater than 0.');
      return;
    }
    if (String(customerChargeRate ?? '').trim() === '') {
      alert('Please enter Customer Charges (%).');
      return;
    }

    const effectivePayoutGw = String(payoutGateway || gateway || '').trim().toUpperCase();
    const custAmtNum = parseFloat(computedPayout) || 0;
    let finalPayoutSplits = [];
    if (payoutMode === 'full') {
      if (custAmtNum > 0) {
        finalPayoutSplits = [
          {
            gateway: effectivePayoutGw || 'OTHER',
            payment_method: String(paymentMethod || 'IMPS').trim().toUpperCase(),
            amount: Number(custAmtNum.toFixed(2)),
            date: todayStr,
          },
        ];
      }
    } else {
      finalPayoutSplits = [...payoutSplits];
      const draftAmt = Number(splitDraftAmount || 0);
      if (draftAmt > 0 && finalPayoutSplits.length === 0) {
        finalPayoutSplits.push({
          gateway: String(splitDraftGateway || gateway || 'N1 PAY').trim().toUpperCase(),
          payment_method: String(splitDraftMethod || paymentMethod || 'IMPS').trim().toUpperCase(),
          amount: Number(draftAmt.toFixed(2)),
          date: todayStr,
        });
      }
    }

    setSaving(true);
    try {
      const payload = {
        branch: activeBranch,
        date: entryDate || todayStr,
        staff_name: staffName,
        customer_name: customerName.trim() || 'Customer',
        customer_phone: phoneDigits,
        source_card_bank: sourceCardBank.trim(),
        source_card_network: sourceCardNetwork,
        source_card_last4: String(sourceCardLast4 || '').replace(/\D/g, '').slice(0, 4),
        gateway,
        sub_gateway: subGateway,
        payout_gateway: finalPayoutSplits[0]?.gateway || effectivePayoutGw,
        target_card_bank: targetCardBank.trim(),
        target_card_network: targetCardNetwork,
        target_card_last4: String(targetCardLast4 || '').replace(/\D/g, '').slice(0, 4),
        principal_amount: parseFloat(principalAmount) || 0,
        customer_charge_rate: parseFloat(customerChargeRate) || 0,
        customer_payout_amount: custAmtNum,
        payment_method: paymentMethod,
        payout_splits: finalPayoutSplits,
        remarks: remarks.trim(),
        is_verified: Boolean(isVerified),
        principal_account: principalAccountId ? Number(principalAccountId) : null,
        route_through_principal_account: Boolean(principalAccountId && routeThroughPrincipalAccount),
      };
      if (backdateApprovalId) {
        payload.backdate_approval_id = backdateApprovalId;
      }
      if (role === 'team_lead' && teamLeadBackdateReason.trim()) {
        payload.backdate_reason = teamLeadBackdateReason.trim();
        payload.team_lead_override = true;
      }
      if (isAdmin) {
        payload.our_charge_rate = parseFloat(ourChargeRate) || 0;
        payload.profit_made = parseFloat(computedProfit) || 0;
      }
      if (editingRecord && editingRecord.id) {
        await updateCardToCardPayment(editingRecord.id, payload);
      } else if (savedC2CSwipeId && typeof savedC2CSwipeId === 'number') {
        const step2Patch = {
          gateway,
          sub_gateway: subGateway,
          principal_amount: payload.principal_amount,
          customer_charge_rate: payload.customer_charge_rate,
          customer_payout_amount: payload.customer_payout_amount,
          payout_gateway: payload.payout_gateway,
          source_card_bank: payload.source_card_bank,
          source_card_network: payload.source_card_network,
          source_card_last4: payload.source_card_last4,
          target_card_bank: payload.target_card_bank,
          target_card_network: payload.target_card_network,
          target_card_last4: payload.target_card_last4,
          payment_method: payload.payment_method,
          payout_splits: finalPayoutSplits,
          remarks: payload.remarks,
          is_verified: payload.is_verified,
          principal_account: payload.principal_account,
          route_through_principal_account: payload.route_through_principal_account,
        };
        if (isAdmin) {
          step2Patch.profit_made = payload.profit_made;
        }
        await updateCardToCardPayment(savedC2CSwipeId, step2Patch);
        if (activeDraftKey) {
          await clearDraftByKey(activeDraftKey);
          setActiveDraftKey('');
        }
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
    const loginUserClean = String(loginUsername || '').trim().toLowerCase();
    const loginUserCompact = loginUserClean.replace(/\s+/g, '');
    return (cardToCardPayments || []).filter((item) => {
      const d = String(item.date || '').slice(0, 10);
      if (!isAdmin) {
        if (selectedDate && d !== selectedDate) return false;
        if (activeUserClean || loginUserClean) {
          const staffClean = String(item.staff_name || '').trim().toLowerCase();
          const staffCompact = staffClean.replace(/\s+/g, '');
          const matchesActive =
            activeUserClean && (staffClean === activeUserClean || staffCompact === activeUserCompact);
          const matchesLogin =
            loginUserClean && (staffClean === loginUserClean || staffCompact === loginUserCompact);
          if (!matchesActive && !matchesLogin) {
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
  }, [cardToCardPayments, isAdmin, selectedDate, selectedYear, searchQuery, currentUser, loginUsername]);

  const stats = useMemo(() => {
    const principal = filteredRecords.reduce((a, r) => a + (Number(r.principal_amount) || 0), 0);
    const payout = filteredRecords.reduce((a, r) => a + (Number(r.customer_payout_amount) || 0), 0);
    const profit = filteredRecords.reduce((a, r) => a + (Number(r.profit_made) || 0), 0);
    return { count: filteredRecords.length, principal, payout, profit };
  }, [filteredRecords]);

  // Export CSV Handler (Admin, Team Lead & Staff — non-admin exports omit profit columns and scope to own records)
  const handleDownloadCSV = () => {
    if (!filteredRecords || filteredRecords.length === 0) {
      alert('No Card to Card Payment records available to download.');
      return;
    }

    const headers = [
      'Date',
      'Staff / Employee',
      'Customer Name',
      'Customer Phone',
      'Source Card Bank',
      'Source Card Network',
      'Source Card Last 4',
      'Target Card Bank',
      'Target Card Network',
      'Target Card Last 4',
      'Gateway',
      'Sub-Gateway',
      'Principal Amount (₹)',
      'Customer Charges (%)',
      'Net Transfer (₹)',
      'Pending Transfer (₹)',
      'Payment Method',
      'Payout Splits',
      ...(isAdmin ? ['Our Charges (%)', 'Platform Charge (₹)', 'Net Profit (₹)'] : []),
      'Card Verified',
      'Remarks',
      'Branch',
    ];

    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = filteredRecords.map((rec) => [
      escapeCSV(rec.date || ''),
      escapeCSV(rec.staff_name || ''),
      escapeCSV(rec.customer_name || ''),
      escapeCSV(rec.customer_phone || ''),
      escapeCSV(rec.source_card_bank || ''),
      escapeCSV(rec.source_card_network || ''),
      escapeCSV(rec.source_card_last4 || ''),
      escapeCSV(rec.target_card_bank || ''),
      escapeCSV(rec.target_card_network || ''),
      escapeCSV(rec.target_card_last4 || ''),
      escapeCSV(rec.gateway || ''),
      escapeCSV(rec.sub_gateway || ''),
      escapeCSV(rec.principal_amount || 0),
      escapeCSV(
        rec.customer_charge_rate !== undefined && rec.customer_charge_rate !== null
          ? `${rec.customer_charge_rate}%`
          : ''
      ),
      escapeCSV(rec.customer_payout_amount || 0),
      escapeCSV(rec.pending_customer_payout || 0),
      escapeCSV(rec.payment_method || ''),
      escapeCSV(
        Array.isArray(rec.payout_splits)
          ? rec.payout_splits
              .map((s) => `${s.gateway || ''}${s.payment_method ? ` (${s.payment_method})` : ''}: ₹${s.amount || 0}`)
              .join('; ')
          : ''
      ),
      ...(isAdmin
        ? [
            escapeCSV(
              rec.our_charge_rate !== undefined && rec.our_charge_rate !== null
                ? `${rec.our_charge_rate}%`
                : ''
            ),
            escapeCSV(rec.platform_charge || 0),
            escapeCSV(rec.profit_made || 0),
          ]
        : []),
      escapeCSV(rec.is_verified ? 'VERIFIED' : 'UNVERIFIED'),
      escapeCSV(rec.remarks || ''),
      escapeCSV(rec.branch || activeBranch),
    ]);

    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const filterLabel = selectedDate || (selectedYear === 'ALL' ? 'All_Dates' : selectedYear);
    link.setAttribute(
      'download',
      `FastCash_${activeBranch}_Card_To_Card_${filterLabel}_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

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

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto mobile-stack-actions">
          <button
            type="button"
            onClick={handleDownloadCSV}
            disabled={filteredRecords.length === 0}
            title="Download Card to Card payments as CSV"
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 hover:border-slate-400 px-3.5 py-2 rounded-lg text-sm font-semibold shadow-sm transition flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <span>📥</span>
            <span>Download CSV</span>
          </button>
          <button
            type="button"
            onClick={openNewModal}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow transition cursor-pointer"
          >
            + New Card to Card Payment
          </button>
        </div>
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
        onOpenHistory={onOpenHistory}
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
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center space-x-1.5 bg-white border border-indigo-200 rounded-lg px-2.5 py-1 shadow-sm">
                <span className="text-xs font-bold uppercase text-indigo-900">📅 Date:</span>
                <input
                  type="date"
                  aria-label="Filter C2C by Date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value || todayStr)}
                  className="text-xs font-semibold text-slate-800 focus:outline-none bg-transparent cursor-pointer"
                />
                {selectedDate !== todayStr && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayStr)}
                    className="text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded cursor-pointer"
                  >
                    Today
                  </button>
                )}
              </div>
              <span className="text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-lg">
                {selectedDate === todayStr
                  ? `Today's Card to Card Payments (${selectedDate})`
                  : selectedDate
                    ? `Card to Card Payments (${selectedDate})`
                    : 'All Dates Card to Card Payments'}
              </span>
            </div>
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
              <th className="p-3 text-right min-w-[95px] whitespace-nowrap">Cust %</th>
              <th className="p-3 text-right">Net Transfer (₹)</th>
              <th className="p-3 text-right">Our %</th>
              {isAdmin && <th className="p-3 text-right">Profit (₹)</th>}
              <th className="p-3 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRecords.length > 0 ? (
              filteredRecords.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50">
                  <td className="p-3 font-semibold whitespace-nowrap">
                    <div>{rec.date}</div>
                    {rec.created_at && (
                      <div
                        className="text-[10px] text-slate-400 font-normal mt-0.5"
                        title={`Created ${formatTimestampIST(rec.created_at)} IST`}
                      >
                        {formatTimestampIST(rec.created_at, { timeOnly: true })}
                      </div>
                    )}
                  </td>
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
                    {rec.principal_account_label && (
                      <span className="block text-[10px] text-emerald-700 font-bold">
                        {rec.route_through_principal_account ? 'Principal A/C: ' : 'Linked A/C: '}
                        {rec.principal_account_label}
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right font-bold">{formatINR(rec.principal_amount)}</td>
                  <td className="p-3 text-right">{Number(rec.customer_charge_rate || 0).toFixed(2)}%</td>
                  <td className="p-3 text-right font-extrabold text-blue-700">
                    <div>{formatINR(rec.customer_payout_amount)}</div>
                    {Number(rec.pending_customer_payout || 0) > 0.01 && (
                      <div className="text-[10px] font-bold text-amber-700">
                        Pending: {formatINR(rec.pending_customer_payout)}
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-right text-slate-600">
                    {rec.our_charge_rate !== undefined && rec.our_charge_rate !== null
                      ? `${Number(rec.our_charge_rate || 0).toFixed(2)}%`
                      : '—'}
                  </td>
                  {isAdmin && (
                    <td className="p-3 text-right font-extrabold text-emerald-700">
                      {formatINR(rec.profit_made)}
                    </td>
                  )}
                  <td className="p-3 text-center whitespace-nowrap space-x-1">
                    {Number(rec.pending_customer_payout || 0) > 0.01 && (
                      <button
                        type="button"
                        onClick={() => openPendingPayModal(rec)}
                        className="text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2 py-1 rounded text-xs font-bold cursor-pointer"
                        title="Pay pending balance to Target Card"
                      >
                        💸 Pay Pending
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const cur = String(rec.settlement_status || 'SETTLED').toUpperCase();
                        const next = cur === 'SETTLED' ? 'REVERSED' : 'SETTLED';
                        if (!window.confirm(`Mark C2C #${rec.id} as ${next}?`)) return;
                        try {
                          await setCardToCardSettlement(rec.id, { settlement_status: next });
                          if (reloadData) await reloadData();
                        } catch (err) {
                          alert(err?.response?.data?.detail || 'Failed to update settlement status.');
                        }
                      }}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                        ['FAILED', 'REVERSED', 'CHARGEBACK'].includes(String(rec.settlement_status || '').toUpperCase())
                          ? 'bg-rose-50 text-rose-700 border-rose-300'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                      title="Toggle C2C Settlement Status"
                    >
                      {rec.settlement_status || 'SETTLED'}
                    </button>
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
                <td colSpan={isAdmin ? 11 : 10} className="p-8 text-center text-slate-400">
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
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold uppercase text-slate-600">
                      Date {(editingRecord && isAdmin) || unlockBackdate ? '' : '(Fixed Today)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setUnlockBackdate((v) => {
                          const next = !v;
                          if (!next) setEntryDate(todayStr);
                          return next;
                        });
                      }}
                      className="text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded cursor-pointer"
                    >
                      {unlockBackdate ? 'Lock Today' : 'Backdated Date?'}
                    </button>
                  </div>
                  <input
                    type="date"
                    value={entryDate || todayStr}
                    onChange={(e) => setEntryDate(e.target.value)}
                    disabled={!(editingRecord && isAdmin) && !unlockBackdate}
                    readOnly={!(editingRecord && isAdmin) && !unlockBackdate}
                    className={`w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold ${
                      (editingRecord && isAdmin) || unlockBackdate ? 'bg-white text-slate-800' : 'bg-slate-100 text-slate-600'
                    }`}
                  />
                </div>
                <BackdatePermissionBanner
                  targetDate={entryDate}
                  entryType="C2C"
                  branch={activeBranch}
                  role={role}
                  summary={`Card-to-Card ₹${principalAmount || 0} (${customerName || 'Customer'})`}
                  onApprovalReady={setBackdateApprovalId}
                  onTeamLeadReasonChange={setTeamLeadBackdateReason}
                  onRequestSent={handleC2CBackdateRequestSent}
                />

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Customer Mobile Number <span className="text-rose-600 font-black">*</span>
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
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Customer Full Name <span className="text-rose-600 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. RAMESH KUMAR"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold uppercase"
                    required
                  />
                </div>

                <div className="md:col-span-2 bg-amber-50/60 border border-amber-200 rounded-xl p-3 space-y-2.5">
                  <span className="text-xs font-extrabold uppercase text-amber-900 block">
                    1. Source Card (Swiped Card) &amp; Gateway <span className="text-rose-600 font-black">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-start">
                    <div className="sm:col-span-2">
                      <BankSelectWithAdd
                        ariaLabel="Source Card Bank"
                        value={sourceCardBank}
                        onChange={setSourceCardBank}
                        banks={banks}
                        onBankAdded={onBankAdded}
                        placeholder="Select Source Bank *"
                        selectClassName="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold uppercase"
                      />
                    </div>
                    <select
                      aria-label="Source Card Network"
                      value={sourceCardNetwork}
                      onChange={(e) => setSourceCardNetwork(e.target.value)}
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                    >
                      <option value="RUPAY">RUPAY</option>
                      <option value="VISA">VISA</option>
                      <option value="MASTER">MASTER</option>
                      <option value="AMEX">AMEX</option>
                      <option value="DINERS">DINERS</option>
                    </select>
                    <input
                      type="text"
                      maxLength={4}
                      aria-label="Source Card Last 4"
                      value={sourceCardLast4}
                      onChange={(e) => setSourceCardLast4(String(e.target.value || '').replace(/\D/g, '').slice(0, 4))}
                      placeholder="Source Last 4 *"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <select
                      aria-label="C2C Gateway"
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
                        aria-label="C2C Sub-Gateway"
                        value={subGateway}
                        onChange={(e) => setSubGateway(e.target.value)}
                        className="px-3 py-2 bg-white border border-indigo-300 rounded-lg text-xs font-bold text-indigo-900"
                      >
                        {subGatewayOptions.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name} ({Number(s.charge_percent).toFixed(2)}%)
                          </option>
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
                  <div className="bg-white/90 border border-indigo-200 rounded-lg p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-indigo-900 mb-1">
                        Principal Account (Settlement Bank Account)
                      </label>
                      <select
                        aria-label="Principal Account"
                        value={principalAccountId}
                        onChange={(e) => {
                          setPrincipalAccountId(e.target.value);
                          if (e.target.value) setRouteThroughPrincipalAccount(true);
                        }}
                        className="w-full px-2.5 py-1.5 border border-indigo-200 rounded-lg text-xs font-bold bg-white"
                      >
                        <option value="">-- Direct Website Wallet Only --</option>
                        {bankAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.bank_name} • {acc.account_no} ({acc.account_holder_name})
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="inline-flex items-center space-x-2 text-xs font-semibold text-indigo-950 cursor-pointer pt-3 sm:pt-4">
                      <input
                        type="checkbox"
                        checked={routeThroughPrincipalAccount}
                        disabled={!principalAccountId}
                        onChange={(e) => setRouteThroughPrincipalAccount(e.target.checked)}
                        className="w-4 h-4 rounded border-indigo-300 text-indigo-600"
                      />
                      <span>Route / Record Ledger Transfer via Principal Account</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Principal Amount (₹) <span className="text-rose-600 font-black">*</span>
                  </label>
                  <AmountInput
                    value={principalAmount}
                    onChange={setPrincipalAmount}
                    placeholder="e.g. 50000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-bold"
                    required
                  />
                </div>

                <div className="flex flex-col justify-end">
                  {!editingRecord && (
                    <div className="bg-emerald-50/80 border border-emerald-300 rounded-xl p-2.5 space-y-1.5">
                      <p className="text-[11px] font-semibold text-emerald-950">
                        {walletCreditSummary
                          ? `✓ Credited ₹${Number(walletCreditSummary.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })} to ${walletCreditSummary.gateway} Wallet.`
                          : `Adds Principal minus ${gateway || 'Website'} charges to ${gateway || 'Website'} Wallet first.`}
                      </p>
                      <button
                        type="button"
                        data-testid="c2c-save-swipe-btn"
                        onClick={handleSaveSwipeToWallet}
                        disabled={Boolean(savedC2CSwipeId) || savingSwipeStep}
                        className={`w-full px-3 py-2 rounded-lg text-xs font-extrabold shadow-xs transition ${
                          savedC2CSwipeId
                            ? 'bg-emerald-700 text-white opacity-75 cursor-not-allowed'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                        }`}
                      >
                        {savingSwipeStep
                          ? 'Saving to Wallet...'
                          : savedC2CSwipeId
                            ? `✓ Saved (${walletCreditSummary ? `₹${Number(walletCreditSummary.amount).toLocaleString('en-IN')}` : 'Credited'})`
                            : `💾 Save Swipe to ${gateway || 'Website'} Wallet`}
                      </button>
                    </div>
                  )}
                </div>

                <div className="md:col-span-2 bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 space-y-2">
                  <span className="text-xs font-extrabold uppercase text-emerald-900 block">
                    2. Target Credit Card (Receiving Bill Payment) <span className="text-rose-600 font-black">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-start">
                    <div className="sm:col-span-2">
                      <BankSelectWithAdd
                        ariaLabel="Target Card Bank"
                        value={targetCardBank}
                        onChange={setTargetCardBank}
                        banks={banks}
                        onBankAdded={onBankAdded}
                        placeholder="Select Target Bank *"
                        selectClassName="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold uppercase"
                      />
                    </div>
                    <select
                      aria-label="Target Card Network"
                      value={targetCardNetwork}
                      onChange={(e) => setTargetCardNetwork(e.target.value)}
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                    >
                      <option value="VISA">VISA</option>
                      <option value="MASTER">MASTER</option>
                      <option value="RUPAY">RUPAY</option>
                      <option value="AMEX">AMEX</option>
                      <option value="DINERS">DINERS</option>
                    </select>
                    <input
                      type="text"
                      maxLength={4}
                      aria-label="Target Card Last 4"
                      value={targetCardLast4}
                      onChange={(e) => setTargetCardLast4(String(e.target.value || '').replace(/\D/g, '').slice(0, 4))}
                      placeholder="Target Last 4 *"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                      required
                    />
                  </div>
                </div>

                <div className={isAdmin ? 'min-w-[190px]' : 'md:col-span-2 min-w-[210px]'}>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1 whitespace-nowrap">
                    Customer Charges (%) <span className="text-rose-600 font-black">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={customerChargeRate}
                    onChange={(e) => setCustomerChargeRate(e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="e.g. 2.50"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-base font-bold text-slate-900 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    required
                  />
                </div>

                {isAdmin && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Our Charges (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={ourChargeRate}
                      onChange={(e) => setOurChargeRate(e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                      placeholder="Auto from sub-gateway"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </div>
                )}

                <div className="md:col-span-2 bg-blue-50 border border-blue-200 rounded-xl p-3">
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

                {/* Step 2: Payout Wallet Section (Full or Split/Pending) */}
                <div className="md:col-span-2 bg-indigo-50/60 border-2 border-indigo-200 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-black uppercase text-indigo-950 block">
                        💸 Step 2: Pay Target Card From Website Wallet
                      </span>
                      <span className="text-[11px] text-slate-600">
                        Deducts the customer payout from the selected Website Wallet (remaining balance stays in wallet).
                      </span>
                    </div>
                    <div className="inline-flex rounded-lg border border-indigo-300 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => setPayoutMode('full')}
                        className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                          payoutMode === 'full' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        ✅ Pay Full Now
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPayoutMode('partial');
                          if (!splitDraftGateway) setSplitDraftGateway(gateway || 'N1 PAY');
                        }}
                        className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                          payoutMode === 'partial' ? 'bg-amber-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        ⏳ Pay in Parts / Pending
                      </button>
                    </div>
                  </div>

                  {payoutMode === 'full' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                        <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Payment Method</label>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold bg-white"
                        >
                          <option value="IMPS">IMPS</option>
                          <option value="NEFT">NEFT</option>
                          <option value="RTGS">RTGS</option>
                          <option value="UPI">UPI</option>
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5 bg-white p-3 rounded-xl border border-amber-200">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-1.5">
                          <div className="text-[10px] font-bold uppercase text-blue-700">Customer Amount</div>
                          <div className="text-xs font-black text-blue-900">{formatINR(computedPayout || 0)}</div>
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-1.5">
                          <div className="text-[10px] font-bold uppercase text-emerald-700">Paid So Far</div>
                          <div className="text-xs font-black text-emerald-800">{formatINR(totalDraftSplitsPaid)}</div>
                        </div>
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-1.5">
                          <div className="text-[10px] font-bold uppercase text-amber-800">Pending</div>
                          <div className="text-xs font-black text-amber-900">{formatINR(pendingAfterDraftSplits)}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                        <select
                          aria-label="C2C Part Payout Website"
                          value={splitDraftGateway}
                          onChange={(e) => setSplitDraftGateway(e.target.value)}
                          className="px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                        >
                          {walletGatewayOptions.map((gw) => (
                            <option key={gw} value={gw}>{formatWalletLabel(gw)}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={splitDraftMethod}
                          onChange={(e) => setSplitDraftMethod(e.target.value)}
                          placeholder="IMPS / UPI"
                          className="px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-semibold"
                        />
                        <AmountInput
                          ariaLabel="C2C Part Payout Amount"
                          value={splitDraftAmount}
                          onChange={setSplitDraftAmount}
                          placeholder="Amount (₹)"
                          className="px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={handleAddSplitDraft}
                          className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-extrabold cursor-pointer"
                        >
                          + Add Payment
                        </button>
                      </div>
                      {payoutSplits.map((sp, idx) => (
                        <div key={idx} className="flex items-center justify-between bg-emerald-50 border border-emerald-200 px-3 py-1 rounded text-xs">
                          <span className="font-bold text-emerald-900">
                            {idx + 1}. {sp.gateway} ({sp.payment_method}): {formatINR(sp.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveSplitDraft(idx)}
                            className="text-rose-600 font-bold cursor-pointer"
                          >
                            ✕ Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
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
                  {saving
                    ? 'Saving...'
                    : editingRecord
                      ? 'Save Changes'
                      : savedC2CSwipeId
                        ? '✅ Confirm Payout & Finish'
                        : 'Save Card to Card Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pendingModalRec && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                💸 Pay Pending Target Card Balance
              </h3>
              <button
                type="button"
                onClick={() => setPendingModalRec(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </div>
            {pendingPayError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-lg">
                {pendingPayError}
              </div>
            )}
            <form onSubmit={handleSavePendingPayout} className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Website Wallet *</label>
                <select
                  value={pendingPayGateway}
                  onChange={(e) => setPendingPayGateway(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold"
                >
                  {walletGatewayOptions.map((gw) => (
                    <option key={gw} value={gw}>{formatWalletLabel(gw)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Amount Sending (₹) *</label>
                <AmountInput
                  required
                  value={pendingPayAmount}
                  onChange={setPendingPayAmount}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-black"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingModalRec(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pendingPaySaving}
                  className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 rounded-lg cursor-pointer"
                >
                  {pendingPaySaving ? 'Paying...' : '💸 Pay & Deduct Wallet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
