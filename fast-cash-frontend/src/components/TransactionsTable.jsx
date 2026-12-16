import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import {
  API_BASE_URL,
  addTransactionPayout,
  getGatewayWallets,
  autosavePendingDraft,
  discardPendingDraft,
  saveLocalPendingDraft,
  removeLocalPendingDraft,
  setTransactionSettlement,
  formatTimestampIST,
  getBackdateApprovals,
  approveBackdateRequest,
  rejectBackdateRequest,
} from '../api';
import GatewayWalletProfitGrid from './GatewayWalletProfitGrid';
import { computeCashLedgerSummary } from './CashManager';
import BackdatePermissionBanner from './BackdatePermissionBanner';
import BankSelectWithAdd from './BankSelectWithAdd';
import AmountInput from './AmountInput';

const EMPTY_LIST = [];

export default function TransactionsTable({ 
  transactions, 
  billingTransactions = EMPTY_LIST,
  cardToCardPayments = EMPTY_LIST,
  currentSheet = 'Vijayawada', 
  role, 
  currentUser = '',
  loginUsername = '',
  reloadData, 
  directory = EMPTY_LIST,
  platformCharges = EMPTY_LIST,
  banks = EMPTY_LIST,
  onBankAdded,
  resumeRequest = null,
  onClearResumeRequest,
  onDraftsChanged,
}) {
  const isAdmin = role === 'admin';
  const [showModal, setShowModal] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [activeDraftKey, setActiveDraftKey] = useState('');
  const skipNextOrigSyncRef = useRef(false);
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  // Calendar Date, Year & Range Preset Filter State
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [selectedYear, setSelectedYear] = useState('ALL');
  const [selectedDate, setSelectedDate] = useState(() => (role === 'admin' ? '' : todayStr));
  const [dateRangePreset, setDateRangePreset] = useState(() => (role === 'admin' ? 'all' : 'today'));
  const prevRoleRef = useRef(role);
  useEffect(() => {
    if (prevRoleRef.current !== role) {
      prevRoleRef.current = role;
      setSelectedDate(role === 'admin' ? '' : todayStr);
      setSelectedYear('ALL');
      setDateRangePreset(role === 'admin' ? 'all' : 'today');
    }
  }, [role, todayStr]);

  const toYMD = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const presetBounds = useMemo(() => {
    const now = new Date();
    const end = toYMD(now);
    if (dateRangePreset === 'today') {
      return { start: todayStr, end: todayStr };
    }
    if (dateRangePreset === 'last7') {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      return { start: toYMD(s), end };
    }
    if (dateRangePreset === 'thisMonth') {
      const s = new Date(now.getFullYear(), now.getMonth(), 1);
      return { start: toYMD(s), end };
    }
    if (dateRangePreset === 'last3Months') {
      const s = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
      return { start: toYMD(s), end };
    }
    return null;
  }, [dateRangePreset, todayStr]);

  const applyDatePreset = (preset) => {
    setDateRangePreset(preset);
    setSelectedYear('ALL');
    if (preset === 'today') {
      setSelectedDate(todayStr);
    } else {
      setSelectedDate('');
    }
  };

  // Previous Customer Transactions Search (by phone number)
  const [historyPhoneQuery, setHistoryPhoneQuery] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyResult, setHistoryResult] = useState(null);

  const handleCustomerHistorySearch = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const cleanDigits = String(historyPhoneQuery || '').replace(/\D/g, '');
    if (cleanDigits.length < 4) {
      setHistoryError('Enter at least 4 digits (or 10-digit mobile number) to search.');
      setHistoryResult(null);
      return;
    }
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const res = await axios.get(`${API_BASE_URL}customer-lookup/`, {
        params: {
          phone: cleanDigits,
          include_history: 1,
          branch: currentSheet,
          role,
        },
      });
      setHistoryResult(res?.data || { found: false, cards: [], previous_transactions: [] });
    } catch (err) {
      setHistoryError(err?.response?.data?.detail || 'Unable to fetch customer history.');
      setHistoryResult(null);
    } finally {
      setHistoryLoading(false);
    }
  };

  const clearCustomerHistorySearch = () => {
    setHistoryPhoneQuery('');
    setHistoryError('');
    setHistoryResult(null);
  };
  const [entryDate, setEntryDate] = useState(todayStr);
  const [unlockBackdate, setUnlockBackdate] = useState(false);
  const [backdateRequestSent, setBackdateRequestSent] = useState(false);
  const [backdateApprovalId, setBackdateApprovalId] = useState(null);
  const [teamLeadBackdateReason, setTeamLeadBackdateReason] = useState('');
  const [pendingSwipeBackdates, setPendingSwipeBackdates] = useState([]);
  const [backdateBusyId, setBackdateBusyId] = useState(null);
  const [backdateReviewError, setBackdateReviewError] = useState('');

  // Dynamic staff members based strictly on staff created in Staff Manager for this branch + current logged-in user
  const branchStaffOptions = useMemo(() => {
    const custom = (directory || [])
      .map((d) => (typeof d === 'string' ? d : d.name || d.username || ''))
      .map((s) => s.trim())
      .filter(Boolean);

    const activeUser = (currentUser || '').trim();
    if (activeUser && !custom.some((s) => s.toLowerCase() === activeUser.toLowerCase())) {
      custom.unshift(activeUser);
    }
    return Array.from(new Set(custom));
  }, [directory, currentUser]);

  // Dynamic platform/website options from configured Charges
  const platformOptions = useMemo(() => {
    if (platformCharges && platformCharges.length > 0) {
      return platformCharges.map((p) => p.name);
    }
    return ['IMPS', 'NEFT', 'RTGS', 'UPI GATEWAY', 'N1 PAY', 'CENTRAL QR', 'BANK PAY', 'EASEBUZZ', 'RAZORPAY'];
  }, [platformCharges]);

  // Available years from recorded transactions
  const availableYears = useMemo(() => {
    const years = new Set();
    const currentYear = new Date().getFullYear().toString();
    years.add(currentYear);
    (transactions || []).forEach((tx) => {
      if (tx.date) {
        const y = String(tx.date).split('-')[0];
        if (y && y.length === 4) years.add(y);
      }
    });
    return Array.from(years).sort().reverse();
  }, [transactions]);

  // Filtered transactions based on role (Staff & Team Lead: date/preset + own entries; Admin: date/preset or selected year)
  const filteredTransactions = useMemo(() => {
    const activeUserClean = String(currentUser || '').trim().toLowerCase();
    const activeUserCompact = activeUserClean.replace(/\s+/g, '');
    const loginUserClean = String(loginUsername || '').trim().toLowerCase();
    const loginUserCompact = loginUserClean.replace(/\s+/g, '');
    const matchesDateFilter = (rawDate) => {
      const dKey = String(rawDate || '').slice(0, 10);
      if (selectedDate) return dKey === selectedDate;
      if (presetBounds) {
        if (!dKey) return false;
        return dKey >= presetBounds.start && dKey <= presetBounds.end;
      }
      if (!dKey) return selectedYear === 'ALL';
      const y = dKey.split('-')[0];
      if (selectedYear !== 'ALL' && y !== selectedYear) return false;
      return true;
    };

    if (role === 'staff' || role === 'team_lead') {
      return (transactions || []).filter((tx) => {
        if (!matchesDateFilter(tx.date)) return false;
        if (activeUserClean || loginUserClean) {
          const txOwner = String(tx.client_name || '').trim().toLowerCase();
          const txOwnerCompact = txOwner.replace(/\s+/g, '');
          const matchesActive = activeUserClean && (txOwner === activeUserClean || txOwnerCompact === activeUserCompact);
          const matchesLogin = loginUserClean && (txOwner === loginUserClean || txOwnerCompact === loginUserCompact);
          if (!matchesActive && !matchesLogin) return false;
        }
        return true;
      });
    }
    return (transactions || []).filter((tx) => matchesDateFilter(tx.date));
  }, [transactions, selectedDate, selectedYear, presetBounds, role, currentUser, loginUsername]);

  // Stats for the currently selected month / view
  const monthStats = useMemo(() => {
    const count = filteredTransactions.length;
    const volume = filteredTransactions.reduce((acc, tx) => acc + (Number(tx.amount) || 0), 0);
    const profit = filteredTransactions.reduce((acc, tx) => acc + (Number(tx.profit_made) || 0), 0);
    return { count, volume, profit };
  }, [filteredTransactions]);

  const c2cStats = useMemo(() => {
    const cleanUser = (currentUser || '').trim().toLowerCase();
    const cleanLogin = (loginUsername || '').trim().toLowerCase();
    const list = (cardToCardPayments || []).filter((item) => {
      if (role === 'staff' && (cleanUser || cleanLogin)) {
        const staffName = String(item.staff_name || '').trim().toLowerCase();
        const creator = String(item.created_by_username || '').trim().toLowerCase();
        if (staffName !== cleanUser && creator !== cleanLogin && staffName !== cleanLogin) {
          return false;
        }
      }
      const dKey = String(item.date || '').slice(0, 10);
      if (selectedDate) return dKey === selectedDate;
      if (presetBounds) {
        return Boolean(dKey && dKey >= presetBounds.start && dKey <= presetBounds.end);
      }
      if (selectedYear !== 'ALL' && dKey) {
        return dKey.split('-')[0] === selectedYear;
      }
      return true;
    });
    const byStaff = {};
    let volume = 0;
    list.forEach((item) => {
      const amt = Number(item.principal_amount || 0);
      volume += amt;
      const key = String(item.staff_name || item.created_by_username || 'Staff').trim().toUpperCase();
      if (!byStaff[key]) byStaff[key] = { staff: key, count: 0, volume: 0 };
      byStaff[key].count += 1;
      byStaff[key].volume += amt;
    });
    return {
      count: list.length,
      volume,
      staffRows: Object.values(byStaff).sort((a, b) => b.volume - a.volume),
    };
  }, [cardToCardPayments, role, currentUser, loginUsername, selectedDate, selectedYear, presetBounds]);

  // Form state fields
  const [clientName, setClientName] = useState(() => (currentUser || '').trim() || branchStaffOptions[0] || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [paymentMode, setPaymentMode] = useState(platformOptions[0] || 'N1 PAY');
  const [subGateway, setSubGateway] = useState('');
  const [principalAmount, setPrincipalAmount] = useState('');
  const [customerChargesRate, setCustomerChargesRate] = useState('');
  const [originalChargesRate, setOriginalChargesRate] = useState('');
  const [bankIssuer, setBankIssuer] = useState('HDFC');
  const [network, setNetwork] = useState('RUPAY');
  const [cardVariant, setCardVariant] = useState('');
  const [cardRegion, setCardRegion] = useState('DOMESTIC');
  const [terminalMode, setTerminalMode] = useState('POS_SWIPE');
  const [utrReference, setUtrReference] = useState('');
  const [last4Digits, setLast4Digits] = useState('');
  const [payoutDest, setPayoutDest] = useState('');
  const [isVerified, setIsVerified] = useState(true);
  const [lookupFeedback, setLookupFeedback] = useState(null);
  const [customerSavedCards, setCustomerSavedCards] = useState([]);
  const [isAddingNewCard, setIsAddingNewCard] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);

  // Live Website Wallet Balances + Swipe Split & Customer Payout Split State
  const [walletBalances, setWalletBalances] = useState([]);
  const [serverCashBalance, setServerCashBalance] = useState(null);
  const [savedSwipeTxId, setSavedSwipeTxId] = useState(null);
  const [savedSwipedTotal, setSavedSwipedTotal] = useState(0);
  const [savingSwipeStep, setSavingSwipeStep] = useState(false);
  const [walletCreditSummary, setWalletCreditSummary] = useState(null);
  const [swipeMode, setSwipeMode] = useState('full'); // 'full' | 'partial'
  const [cardMode, setCardMode] = useState('single'); // 'single' | 'multiple'
  const [mcAutoPrincipal, setMcAutoPrincipal] = useState(false);
  const [mcLast4, setMcLast4] = useState('');
  const [mcBank, setMcBank] = useState('HDFC');
  const [mcNetwork, setMcNetwork] = useState('RUPAY');
  const [mcVariant, setMcVariant] = useState('');
  const [mcAmount, setMcAmount] = useState('');
  const [mcGateway, setMcGateway] = useState(platformOptions[0] || 'N1 PAY');
  const [mcSubGateway, setMcSubGateway] = useState('');
  const [mcCustRate, setMcCustRate] = useState('');
  const [mcError, setMcError] = useState('');
  const [editingSplitIdx, setEditingSplitIdx] = useState(null);
  const [editSplitAmount, setEditSplitAmount] = useState('');
  const [editSplitGateway, setEditSplitGateway] = useState('');
  const [editSplitSubGateway, setEditSplitSubGateway] = useState('');
  const [editSplitCustRate, setEditSplitCustRate] = useState('');
  const [editSplitLast4, setEditSplitLast4] = useState('');
  const [editSplitBank, setEditSplitBank] = useState('');
  const [editSplitNetwork, setEditSplitNetwork] = useState('RUPAY');
  const [editSplitVariant, setEditSplitVariant] = useState('');
  const [swipeSplits, setSwipeSplits] = useState([]);
  const [swipeDraftAmount, setSwipeDraftAmount] = useState('');
  const [swipeSplitGateway, setSwipeSplitGateway] = useState(platformOptions[0] || 'N1 PAY');
  const [swipeSplitSubGateway, setSwipeSplitSubGateway] = useState('');
  const [swipeSplitError, setSwipeSplitError] = useState('');
  const [swipeMoreModalTx, setSwipeMoreModalTx] = useState(null);
  const [swipeMoreGateway, setSwipeMoreGateway] = useState('N1 PAY');
  const [swipeMoreSubGateway, setSwipeMoreSubGateway] = useState('');
  const [swipeMoreAmount, setSwipeMoreAmount] = useState('');
  const [swipeMoreSaving, setSwipeMoreSaving] = useState(false);
  const [swipeMoreError, setSwipeMoreError] = useState('');
  const [payoutMode, setPayoutMode] = useState('full'); // 'full' | 'partial'
  const [payoutCategory, setPayoutCategory] = useState('BANK_TRANSFER'); // 'BANK_TRANSFER' | 'CASH'
  const [fullPayoutGateway, setFullPayoutGateway] = useState('');
  const [payoutSplits, setPayoutSplits] = useState([]);
  const [splitDraftCategory, setSplitDraftCategory] = useState('BANK_TRANSFER');
  const [splitDraftGateway, setSplitDraftGateway] = useState('BANKPAY');
  const [splitDraftMethod, setSplitDraftMethod] = useState('BANK TRANSFER');
  const [splitDraftAmount, setSplitDraftAmount] = useState('');

  // Pending Payout Quick-Pay Modal State
  const [pendingModalTx, setPendingModalTx] = useState(null);
  const [pendingPayCategory, setPendingPayCategory] = useState('BANK_TRANSFER');
  const [pendingPayGateway, setPendingPayGateway] = useState('N1 PAY');
  const [pendingPayMethod, setPendingPayMethod] = useState('BANK TRANSFER');
  const [pendingPayAmount, setPendingPayAmount] = useState('');
  const [pendingPaySaving, setPendingPaySaving] = useState(false);
  const [pendingPayError, setPendingPayError] = useState('');

  const localCashBalance = useMemo(
    () =>
      computeCashLedgerSummary({
        transactions: transactions || [],
        billingTransactions: billingTransactions || [],
      }).cashWalletBalance,
    [transactions, billingTransactions]
  );

  const liveCashBalance = serverCashBalance !== null ? serverCashBalance : localCashBalance;

  useEffect(() => {
    let cancelled = false;
    const fetchCashBal = async () => {
      try {
        const res = await getGatewayWallets({ branch: currentSheet, wallet_scope: 'CASH' });
        if (!cancelled && res?.data && typeof res.data.total_balance === 'number') {
          setServerCashBalance(Number(res.data.total_balance || 0));
        }
      } catch {
        // offline/test fallback uses localCashBalance
      }
    };
    if (showModal || pendingModalTx) {
      fetchCashBal();
    }
    return () => {
      cancelled = true;
    };
  }, [showModal, pendingModalTx, currentSheet]);

  const totalSwipedInSplits = useMemo(
    () => swipeSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0),
    [swipeSplits]
  );

  const usesSwipeSplits = swipeMode === 'partial' || cardMode === 'multiple';

  const remainingMultipleSwipe = useMemo(() => {
    const target = parseFloat(principalAmount) || 0;
    return Math.max(0, Number((target - totalSwipedInSplits).toFixed(2)));
  }, [principalAmount, totalSwipedInSplits]);

  const isMultipleSwipeComplete = useMemo(() => {
    if (!usesSwipeSplits) return true;
    const target = parseFloat(principalAmount) || 0;
    return target > 0 && savedSwipedTotal >= target - 0.01;
  }, [usesSwipeSplits, principalAmount, savedSwipedTotal]);

  const hasUnsavedSwipeChanges = useMemo(() => {
    if (!usesSwipeSplits) return !savedSwipeTxId;
    return !savedSwipeTxId || Math.abs(totalSwipedInSplits - savedSwipedTotal) > 0.01;
  }, [usesSwipeSplits, savedSwipeTxId, totalSwipedInSplits, savedSwipedTotal]);

  const canUnlockCustomerPayout = useMemo(() => {
    const target = parseFloat(principalAmount) || 0;
    if (editingTx) {
      if (!usesSwipeSplits) return true;
      const hasExistingPayouts = Array.isArray(editingTx.payout_splits) && editingTx.payout_splits.length > 0;
      return hasExistingPayouts || (target > 0 && totalSwipedInSplits >= target - 0.01);
    }
    if (!savedSwipeTxId) return false;
    return !usesSwipeSplits || isMultipleSwipeComplete;
  }, [editingTx, savedSwipeTxId, usesSwipeSplits, isMultipleSwipeComplete, principalAmount, totalSwipedInSplits]);

  const handleAddMultipleSwipeSplit = () => {
    setSwipeSplitError('');
    const principalTarget = parseFloat(principalAmount) || 0;
    if (!(principalTarget > 0)) {
      setSwipeSplitError('Please enter Principal Amount (₹) first.');
      return;
    }
    const amt = parseFloat(swipeDraftAmount);
    if (!(amt > 0)) {
      setSwipeSplitError('Please enter a split swipe amount greater than ₹0.');
      return;
    }
    if (totalSwipedInSplits + amt > principalTarget + 0.01) {
      setSwipeSplitError(
        `Total swipes (₹${(totalSwipedInSplits + amt).toLocaleString('en-IN')}) cannot exceed Principal Amount (₹${principalTarget.toLocaleString('en-IN')}). Remaining allowed: ₹${remainingMultipleSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}.`
      );
      return;
    }
    const gw = String(swipeSplitGateway || paymentMode || 'BANKPAY').trim().toUpperCase();
    const nextSplit = {
      id: Date.now() + swipeSplits.length,
      gateway: gw,
      sub_gateway: swipeSplitSubGateway || subGateway || '',
      amount: Number(amt.toFixed(2)),
      date: todayStr || new Date().toISOString().split('T')[0],
    };
    if (cardMode === 'single' && last4Digits) {
      nextSplit.card_last4 = last4Digits;
      nextSplit.bank_issuer = bankIssuer;
      nextSplit.network = network;
      nextSplit.card_variant = cardVariant;
    }
    const nextSplits = [...swipeSplits, nextSplit];
    setSwipeSplits(nextSplits);
    const nextRem = Math.max(0, Number((principalTarget - (totalSwipedInSplits + amt)).toFixed(2)));
    setSwipeDraftAmount(nextRem > 0 ? String(nextRem) : '');
  };

  const handleAddMultiCard = () => {
    setMcError('');
    const cleanL4 = String(mcLast4 || '').replace(/\D/g, '').slice(-4);
    if (cleanL4.length !== 4) {
      setMcError('Card Last 4 Digits must be strictly 4 digits.');
      return;
    }
    const cleanBank = String(mcBank || '').trim().toUpperCase();
    if (!cleanBank) {
      setMcError('Please select a Bank Issuer for this card.');
      return;
    }
    const amt = parseFloat(mcAmount);
    if (!(amt > 0)) {
      setMcError('Please enter a swipe amount greater than ₹0 for this card.');
      return;
    }
    const currentPrincipal = parseFloat(principalAmount) || 0;
    const nextTotal = Number((totalSwipedInSplits + amt).toFixed(2));
    const isAutoPrincipal = currentPrincipal <= 0 || mcAutoPrincipal;
    if (!isAutoPrincipal && nextTotal > currentPrincipal + 0.01) {
      setMcError(
        `Total swipes across cards (₹${nextTotal.toLocaleString('en-IN')}) cannot exceed Principal Amount (₹${currentPrincipal.toLocaleString('en-IN')}). Remaining allowed: ₹${remainingMultipleSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}.`
      );
      return;
    }
    if (isAutoPrincipal) {
      setMcAutoPrincipal(true);
      setPrincipalAmount(String(nextTotal));
    }
    const gw = String(mcGateway || paymentMode || 'BANKPAY').trim().toUpperCase();
    const gwObj = (platformCharges || []).find(
      (p) => String(p.name).trim().toUpperCase() === gw
    );
    const hasSubGateways = Boolean(gwObj && Array.isArray(gwObj.sub_gateways) && gwObj.sub_gateways.length > 0);
    const resolvedSub =
      mcSubGateway ||
      (hasSubGateways ? gwObj.sub_gateways[0].name : subGateway || '');
    if (hasSubGateways && !resolvedSub) {
      setMcError('Please select a Sub-Gateway for this card.');
      return;
    }
    const rawRateVal = mcCustRate !== '' ? mcCustRate : customerChargesRate;
    const resolvedRateRaw = parseFloat(rawRateVal);
    if (String(rawRateVal ?? '').trim() === '' || isNaN(resolvedRateRaw) || resolvedRateRaw < 0) {
      setMcError('Please enter Cust Chrg (%) for this card.');
      return;
    }
    const effCustRate = resolvedRateRaw;
    const custChargeAmt = Number(((amt * effCustRate) / 100).toFixed(2));
    const newCardSplit = {
      id: Date.now() + swipeSplits.length,
      card_last4: cleanL4,
      bank_issuer: cleanBank,
      network: mcNetwork || 'RUPAY',
      card_variant: String(mcVariant || '').trim(),
      gateway: gw,
      sub_gateway: resolvedSub,
      cust_rate: Number(effCustRate.toFixed(2)),
      cust_charge: custChargeAmt,
      amount: Number(amt.toFixed(2)),
      date: todayStr || new Date().toISOString().split('T')[0],
    };
    const nextSplits = [...swipeSplits, newCardSplit];
    setSwipeSplits(nextSplits);
    setMcLast4('');
    setMcVariant('');
    setMcCustRate('');
    const effectiveTarget = isAutoPrincipal ? nextTotal : currentPrincipal;
    const nextRem = Math.max(0, Number((effectiveTarget - nextTotal).toFixed(2)));
    setMcAmount(nextRem > 0 ? String(nextRem) : '');
  };

  const handleStartEditSplit = (idx) => {
    const sp = swipeSplits[idx];
    if (!sp) return;
    setEditingSplitIdx(idx);
    setEditSplitAmount(String(sp.amount ?? ''));
    setEditSplitGateway(String(sp.gateway || paymentMode || 'N1 PAY').trim().toUpperCase());
    setEditSplitSubGateway(sp.sub_gateway || '');
    setEditSplitCustRate(sp.cust_rate !== undefined && sp.cust_rate !== null ? String(sp.cust_rate) : '');
    setEditSplitLast4(sp.card_last4 || '');
    setEditSplitBank(sp.bank_issuer || 'HDFC');
    setEditSplitNetwork(sp.network || 'RUPAY');
    setEditSplitVariant(sp.card_variant || '');
    setSwipeSplitError('');
    setMcError('');
  };

  const handleSaveEditSplit = (idx) => {
    const newAmt = parseFloat(editSplitAmount);
    if (!(newAmt > 0)) {
      const msg = 'Split swipe amount must be greater than ₹0.';
      setSwipeSplitError(msg);
      setMcError(msg);
      return;
    }
    const otherSum = swipeSplits.reduce(
      (acc, s, i) => (i === idx ? acc : acc + (Number(s.amount) || 0)),
      0
    );
    const principalTarget = parseFloat(principalAmount) || 0;
    const nextEditedTotal = Number((otherSum + newAmt).toFixed(2));
    if (!mcAutoPrincipal && principalTarget > 0 && nextEditedTotal > principalTarget + 0.01) {
      const msg = `Total swipes (₹${nextEditedTotal.toLocaleString('en-IN')}) cannot exceed Principal Amount (₹${principalTarget.toLocaleString('en-IN')}).`;
      setSwipeSplitError(msg);
      setMcError(msg);
      return;
    }
    if (mcAutoPrincipal) {
      setPrincipalAmount(nextEditedTotal > 0 ? String(nextEditedTotal) : '');
    }
    setSwipeSplits((prev) =>
      prev.map((sp, i) => {
        if (i !== idx) return sp;
        const rateParsed = editSplitCustRate !== '' ? parseFloat(editSplitCustRate) : parseFloat(customerChargesRate);
        const effRate = !isNaN(rateParsed) && rateParsed >= 0 ? rateParsed : (Number(sp.cust_rate) || 0);
        const updated = {
          ...sp,
          amount: Number(newAmt.toFixed(2)),
          gateway: String(editSplitGateway || sp.gateway || paymentMode || 'N1 PAY').trim().toUpperCase(),
          sub_gateway: editSplitSubGateway || '',
          cust_rate: Number(effRate.toFixed(2)),
          cust_charge: Number(((newAmt * effRate) / 100).toFixed(2)),
        };
        if (cardMode === 'multiple' || sp.card_last4 || editSplitLast4) {
          updated.card_last4 = String(editSplitLast4 || sp.card_last4 || '').replace(/\D/g, '').slice(-4);
          updated.bank_issuer = String(editSplitBank || sp.bank_issuer || '').trim().toUpperCase();
          updated.network = editSplitNetwork || sp.network || 'RUPAY';
          updated.card_variant = String(editSplitVariant ?? sp.card_variant ?? '').trim();
        }
        return updated;
      })
    );
    setEditingSplitIdx(null);
    setSwipeSplitError('');
    setMcError('');
  };

  const handleRemoveMultipleSwipeSplit = (idx) => {
    setSwipeSplitError('');
    setMcError('');
    if (editingSplitIdx === idx) setEditingSplitIdx(null);
    const remainingSplits = swipeSplits.filter((_, i) => i !== idx);
    setSwipeSplits(remainingSplits);
    if (mcAutoPrincipal) {
      const nextSum = remainingSplits.reduce((acc, sp) => acc + (Number(sp.amount) || 0), 0);
      setPrincipalAmount(nextSum > 0 ? String(Number(nextSum.toFixed(2))) : '');
    }
  };

  const walletGatewayOptions = useMemo(() => {
    const names = new Set(['BANKPAY', 'N1 PAY', 'DIGISEVA', 'FINKEDA', 'PAYBIJILI 9']);
    (platformOptions || []).forEach((p) => {
      if (p) names.add(String(p).trim().toUpperCase());
    });
    (walletBalances || []).forEach((w) => {
      if (w?.gateway) names.add(String(w.gateway).trim().toUpperCase());
    });
    return Array.from(names);
  }, [platformOptions, walletBalances]);

  const getWalletBalanceFor = (gwName) => {
    const key = String(gwName || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const match = (walletBalances || []).find(
      (w) => String(w.gateway || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === key
    );
    return match ? Number(match.totalBalance || 0) : null;
  };

  const formatWalletOptionLabel = (gwName) => {
    const bal = getWalletBalanceFor(gwName);
    if (bal === null) return `${gwName} Wallet`;
    return `${gwName} Wallet (Bal: ₹${bal.toLocaleString('en-IN')})`;
  };

  const totalDraftSplitsPaid = useMemo(
    () => payoutSplits.reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
    [payoutSplits]
  );

  // Copy customer amount to clipboard
  const handleCopyCustomerAmount = async (e) => {
    if (e) e.preventDefault();
    const val = String(customerAmount || '0.00');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(val);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = val;
        document.body.appendChild(textArea);
        textArea.select();
        if (typeof document.execCommand === 'function') {
          document.execCommand('copy');
        }
        document.body.removeChild(textArea);
      }
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 2500);
    } catch (err) {
      console.warn('Clipboard copy error:', err);
    }
  };

  // Track whether phone or last4 were auto-filled by lookup (or manually edited) so backspacing never resurrects old values
  const last4InputRef = useRef(null);
  const autoFilledRef = useRef({
    phone: false,
    last4: false,
    details: false,
    suppressPhoneAutoFill: false,
    suppressLast4AutoFill: false,
    autoFilledPhoneKey: '',
    isAddingNewCard: false,
  });

  const knownCustomerCards = useMemo(() => {
    const cleanPhone = String(customerPhone || '').replace(/\D/g, '');
    const map = new Map();
    const pushCard = (l4, bank) => {
      const cleanL4 = String(l4 || '').replace(/\D/g, '').slice(-4);
      const cleanBank = String(bank || '').trim().toUpperCase();
      if (cleanL4.length === 4 && cleanBank) {
        map.set(`${cleanL4}::${cleanBank}`, { last_4: cleanL4, bank: cleanBank });
      }
    };
    (customerSavedCards || []).forEach((c) => pushCard(c.last_4, c.bank));
    if (cleanPhone.length === 10) {
      const phoneTail = cleanPhone.slice(-10);
      (transactions || []).forEach((tx) => {
        const hay = `${tx.source_id || ''} ${tx.payout_dest || ''} ${tx.title || ''}`;
        if (hay.includes(phoneTail)) {
          pushCard(tx.last_4_digits, tx.bank_issuer);
        }
      });
    }
    return Array.from(map.values());
  }, [customerSavedCards, customerPhone, transactions]);

  const bankIssuerError = '';

  // Handle phone input changes: strictly max 10 digits with auto-clear when backspacing
  const handlePhoneChange = (val) => {
    const clean = String(val || '').replace(/\D/g, '').slice(0, 10);
    setCustomerPhone(clean);
    autoFilledRef.current.phone = false; // User is manually typing/editing phone
    autoFilledRef.current.suppressPhoneAutoFill = true;
    autoFilledRef.current.suppressLast4AutoFill = false;
    if (clean !== autoFilledRef.current.autoFilledPhoneKey) {
      autoFilledRef.current.autoFilledPhoneKey = '';
      autoFilledRef.current.isAddingNewCard = false;
      setIsAddingNewCard(false);
      setCustomerSavedCards([]);
    }

    if (clean.length < 10) {
      setLookupFeedback(null);
      setCustomerSavedCards([]);
      setIsAddingNewCard(false);
      autoFilledRef.current.isAddingNewCard = false;
      // If last4 or customer details were auto-filled by the previous phone number, clear them!
      if (autoFilledRef.current.last4) {
        setLast4Digits('');
        autoFilledRef.current.last4 = false;
      }
      if (autoFilledRef.current.details) {
        setCustomerName('');
        setBankIssuer('HDFC');
        setCardVariant('');
        setPayoutDest('');
        autoFilledRef.current.details = false;
      }
    }
  };

  // Handle card last 4 digits change with auto-clear of auto-filled phone
  const handleLast4Change = (val) => {
    const clean = String(val || '').replace(/\D/g, '').slice(0, 4);
    setLast4Digits(clean);
    autoFilledRef.current.last4 = false; // User is manually typing/editing last4
    autoFilledRef.current.suppressLast4AutoFill = true;
    autoFilledRef.current.suppressPhoneAutoFill = false;

    if (clean.length < 4) {
      if (String(customerPhone || '').replace(/\D/g, '').length < 10) {
        setLookupFeedback(null);
      }
      // If phone was auto-filled from last4, clear it!
      if (autoFilledRef.current.phone) {
        setCustomerPhone('');
        autoFilledRef.current.phone = false;
      }
      if (autoFilledRef.current.details && String(customerPhone || '').replace(/\D/g, '').length < 10) {
        setCustomerName('');
        setCardVariant('');
        setPayoutDest('');
        autoFilledRef.current.details = false;
      }
    }
  };

  const handleUseNewCardForCustomer = () => {
    const prevLast4 = String(last4Digits || '').replace(/\D/g, '').slice(-4);
    const prevBank = String(bankIssuer || '').trim().toUpperCase();
    if (prevLast4.length === 4 && prevBank) {
      setCustomerSavedCards((prev) => {
        const exists = (prev || []).some((c) => c.last_4 === prevLast4 && c.bank === prevBank);
        return exists ? prev : [...(prev || []), { last_4: prevLast4, bank: prevBank }];
      });
    }
    autoFilledRef.current.last4 = false;
    autoFilledRef.current.suppressLast4AutoFill = true;
    autoFilledRef.current.isAddingNewCard = true;
    setIsAddingNewCard(true);
    setLast4Digits('');
    setBankIssuer('');
    setCardVariant('');
    if (last4InputRef.current) {
      last4InputRef.current.focus();
    }
  };

  const handleBankIssuerChange = (val) => {
    if (val === '__ADD_NEW_CARD__') {
      handleUseNewCardForCustomer();
      return;
    }
    setBankIssuer(val);
  };

  // Clear customer details manually
  const handleClearCustomer = () => {
    setCustomerPhone('');
    setLast4Digits('');
    setCustomerName('');
    setPayoutDest('');
    setBankIssuer('HDFC');
    setNetwork('RUPAY');
    setCardVariant('');
    setCardRegion('DOMESTIC');
    setTerminalMode('POS_SWIPE');
    setUtrReference('');
    setLookupFeedback(null);
    setCustomerSavedCards([]);
    setIsAddingNewCard(false);
    autoFilledRef.current = {
      phone: false,
      last4: false,
      details: false,
      suppressPhoneAutoFill: false,
      suppressLast4AutoFill: false,
      autoFilledPhoneKey: '',
      isAddingNewCard: false,
    };
  };

  // Auto-fetch customer history in swipe table modal when phone (>=10 digits) or last 4 digits (4 digits) are entered
  useEffect(() => {
    const cleanPhone = String(customerPhone || '').replace(/\D/g, '');
    const cleanLast4 = String(last4Digits || '').replace(/\D/g, '');

    // Do not run lookup if neither field has complete required length
    if (cleanPhone.length < 10 && cleanLast4.length !== 4) {
      return;
    }

    // Do not re-run lookup while user is actively deleting/editing Card Last 4 Digits (e.g. adding a 2nd card for the same phone)
    if (autoFilledRef.current.suppressLast4AutoFill && cleanLast4.length < 4) {
      return;
    }
    if (autoFilledRef.current.suppressPhoneAutoFill && cleanPhone.length < 10 && cleanLast4.length === 4) {
      return;
    }

    let isCancelled = false;
    const timer = setTimeout(async () => {
      try {
        const params = { branch: currentSheet };
        if (cleanPhone.length >= 10) params.phone = cleanPhone;
        if (cleanLast4.length === 4) params.last_4 = cleanLast4;

        const res = await axios.get(`${API_BASE_URL}customer-lookup/`, { params });
        if (isCancelled || !res.data) return;
        if (res.data) {
          const returnedPhone = String(res.data.customer_phone || '').replace(/\D/g, '');
          const isPhoneMatch =
            cleanPhone.length < 10 ||
            !returnedPhone ||
            returnedPhone.slice(-10) === cleanPhone.slice(-10);

          if (res.data.found && isPhoneMatch) {
            if (res.data.customer_name) {
              setCustomerName(res.data.customer_name);
              autoFilledRef.current.details = true;
            }
            const returnedLast4 = String(res.data.cc_last_4 || '').trim();
            if (cleanPhone.length >= 10) {
              const collected = [];
              if (Array.isArray(res.data.cards)) {
                res.data.cards.forEach((c) => {
                  const l4 = String(c?.last_4 || '').replace(/\D/g, '').slice(-4);
                  const bk = String(c?.bank || '').trim().toUpperCase();
                  if (l4.length === 4 && bk) collected.push({ last_4: l4, bank: bk });
                });
              }
              if (returnedLast4.length === 4 && res.data.cc_bank) {
                collected.push({
                  last_4: returnedLast4.slice(-4),
                  bank: String(res.data.cc_bank).trim().toUpperCase(),
                });
              }
              if (collected.length > 0) {
                setCustomerSavedCards((prev) => {
                  const map = new Map();
                  (prev || []).forEach((c) => map.set(`${c.last_4}::${c.bank}`, c));
                  collected.forEach((c) => map.set(`${c.last_4}::${c.bank}`, c));
                  return Array.from(map.values());
                });
              }
            }
            const isCardMatch =
              cleanLast4.length === 4
                ? Boolean(returnedLast4) && returnedLast4.toUpperCase() === cleanLast4.toUpperCase()
                : !autoFilledRef.current.isAddingNewCard;
            if (isCardMatch) {
              if (res.data.cc_bank) {
                setBankIssuer(res.data.cc_bank);
              }
              if (res.data.card_type) {
                setNetwork(res.data.card_type);
              }
              if (res.data.cc_variant) {
                setCardVariant(res.data.cc_variant);
              }
            } else if (autoFilledRef.current.details && !autoFilledRef.current.isAddingNewCard) {
              setCardVariant('');
            }
            // Auto-fill last 4 digits at most ONCE per phone number, ONLY if empty and not suppressed by user edit
            if (
              res.data.cc_last_4 &&
              !cleanLast4 &&
              cleanPhone.length >= 10 &&
              !autoFilledRef.current.suppressLast4AutoFill &&
              autoFilledRef.current.autoFilledPhoneKey !== cleanPhone
            ) {
              autoFilledRef.current.autoFilledPhoneKey = cleanPhone;
              autoFilledRef.current.last4 = true;
              setLast4Digits(res.data.cc_last_4);
            }
            // Auto-fill phone ONLY if empty, looking up by last 4 digits, and user has NOT manually cleared phone
            if (res.data.customer_phone && !cleanPhone && cleanLast4.length === 4 && !autoFilledRef.current.suppressPhoneAutoFill) {
              setCustomerPhone(res.data.customer_phone);
              autoFilledRef.current.phone = true;
            }
            setLookupFeedback({
              found: true,
              bills: res.data.previous_bills_count || 0,
              swipes: res.data.previous_swipes_count || 0,
              name: res.data.customer_name || '',
            });
          } else {
            if (autoFilledRef.current.details) {
              setCustomerName('');
              setCardVariant('');
              setPayoutDest('');
              autoFilledRef.current.details = false;
            }
            setLookupFeedback({
              found: false,
              bills: 0,
              swipes: 0,
            });
          }
        }
      } catch (err) {
        if (!isCancelled) {
          console.warn('Auto lookup in transaction error:', err);
        }
      }
    }, 300);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [customerPhone, last4Digits, currentSheet]);

  // Update selected staff default: always prioritize the active logged in user
  useEffect(() => {
    const activeUser = (currentUser || '').trim();
    if (activeUser) {
      setClientName(activeUser);
    } else if (branchStaffOptions.length > 0) {
      setClientName((prev) => (branchStaffOptions.includes(prev) ? prev : branchStaffOptions[0]));
    }
  }, [currentUser, branchStaffOptions]);

  const selectedGatewayObj = useMemo(() => {
    if (!paymentMode || !platformCharges || platformCharges.length === 0) return null;
    return (
      platformCharges.find(
        (p) => String(p.name).trim().toUpperCase() === String(paymentMode).trim().toUpperCase()
      ) || null
    );
  }, [paymentMode, platformCharges]);

  const subGatewayOptions = useMemo(() => {
    if (selectedGatewayObj && Array.isArray(selectedGatewayObj.sub_gateways)) {
      return selectedGatewayObj.sub_gateways;
    }
    return [];
  }, [selectedGatewayObj]);

  // Update selected platform default whenever platform options change
  useEffect(() => {
    setPaymentMode((prev) => {
      if (platformOptions.length > 0) {
        return platformOptions.includes(prev) ? prev : platformOptions[0];
      }
      return 'N1 PAY';
    });
  }, [platformOptions]);

  // Sync sub-gateway & auto-fill Our Charges (%) whenever Gateway changes
  useEffect(() => {
    if (subGatewayOptions.length > 0) {
      const matched = subGatewayOptions.find(
        (s) => String(s.name).trim().toUpperCase() === String(subGateway).trim().toUpperCase()
      );
      const chosen = matched || subGatewayOptions[0];
      if (!matched) {
        setSubGateway(chosen.name);
      }
      if (skipNextOrigSyncRef.current) {
        skipNextOrigSyncRef.current = false;
      } else if (chosen.charge_percent !== undefined && chosen.charge_percent !== null) {
        setOriginalChargesRate(String(chosen.charge_percent));
      }
    } else {
      skipNextOrigSyncRef.current = false;
      if (subGateway !== '') {
        setSubGateway('');
      }
    }
  }, [subGatewayOptions, subGateway]);

  // Computed values
  const [customerAmount, setCustomerAmount] = useState('');
  const [profitMade, setProfitMade] = useState('0.00');
  const [grossProfit, setGrossProfit] = useState('0.00');
  const [deductedCharge, setDeductedCharge] = useState('0.00');

  const pendingAfterDraftSplits = useMemo(() => {
    const target = Number(customerAmount || 0);
    return Math.max(0, Number((target - totalDraftSplitsPaid).toFixed(2)));
  }, [customerAmount, totalDraftSplitsPaid]);

  const handleAddSplitDraft = () => {
    const amt = Number(splitDraftAmount || 0);
    if (amt <= 0) {
      alert('Please enter the amount sent to the customer.');
      return;
    }
    const isCashPart = splitDraftCategory === 'CASH';
    const gw = isCashPart
      ? 'CASH'
      : String(splitDraftGateway || paymentMode || 'BANKPAY').trim().toUpperCase();
    const pm = isCashPart
      ? 'CASH'
      : String(splitDraftMethod || payoutDest || 'BANK TRANSFER').trim().toUpperCase();
    const partEntry = {
      gateway: gw,
      payment_method: pm,
      amount: Number(amt.toFixed(2)),
      date: todayStr,
    };
    setPayoutSplits((prev) => [...prev, partEntry]);
    if (!payoutDest && pm) {
      setPayoutDest(pm);
    }
    const nextRemaining = Math.max(0, Number(((Number(customerAmount || 0)) - (totalDraftSplitsPaid + amt)).toFixed(2)));
    setSplitDraftAmount(nextRemaining > 0 ? String(nextRemaining) : '');
  };

  const handleRemoveSplitDraft = (idx) => {
    setPayoutSplits((prev) => prev.filter((_, i) => i !== idx));
  };

  useEffect(() => {
    const principal = parseFloat(principalAmount) || 0;
    const rawRate = String(customerChargesRate ?? '').trim();
    const hasCustRate = rawRate !== '' && !isNaN(parseFloat(rawRate));
    const baseCustRate = hasCustRate ? parseFloat(rawRate) : 0;
    const origRate = parseFloat(originalChargesRate) || 0;

    const multiCardExplicitCustSum =
      cardMode === 'multiple' && Array.isArray(swipeSplits) && swipeSplits.length > 0
        ? swipeSplits.reduce((acc, s) => {
            const amt = Number(s.amount || 0);
            const spRate = s.cust_rate !== undefined && s.cust_rate !== null && s.cust_rate !== ''
              ? Number(s.cust_rate)
              : baseCustRate;
            return acc + (amt * spRate) / 100;
          }, 0)
        : null;

    const hasPerCardRates =
      cardMode === 'multiple' &&
      Array.isArray(swipeSplits) &&
      swipeSplits.some((s) => s.cust_rate !== undefined && s.cust_rate !== null && Number(s.cust_rate) > 0);

    if (principal > 0 && (hasCustRate || hasPerCardRates)) {
      let totalChargeAmt = principal * (baseCustRate / 100);
      if (hasPerCardRates && multiCardExplicitCustSum !== null) {
        const coveredAmt = swipeSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
        const uncoveredAmt = Math.max(0, principal - coveredAmt);
        totalChargeAmt = multiCardExplicitCustSum + uncoveredAmt * (baseCustRate / 100);
      }
      const calcCustAmount = principal - totalChargeAmt;
      setCustomerAmount(calcCustAmount.toFixed(2));
      const effCustRate = principal > 0 ? (totalChargeAmt / principal) * 100 : baseCustRate;
      const calcGrossProfit = principal * ((effCustRate - origRate) / 100);
      setGrossProfit(calcGrossProfit.toFixed(2));
    } else {
      setCustomerAmount('');
      setGrossProfit('0.00');
    }

    let chargeDeduction = 0;
    if (selectedGatewayObj) {
      const pmUpper = String(payoutDest || '').trim().toUpperCase();
      const nonImpsMethods = ['NEFT', 'RTGS', 'UPI', 'CASH'];
      const isSameRail = String(selectedGatewayObj.name).trim().toUpperCase() === pmUpper;
      if (nonImpsMethods.includes(pmUpper) && !isSameRail) {
        chargeDeduction = 0;
      } else {
        const val = parseFloat(selectedGatewayObj.charge_value) || 0;
        if (selectedGatewayObj.charge_type === 'percent') {
          chargeDeduction = principal * (val / 100);
        } else {
          chargeDeduction = val;
        }
      }
    }
    setDeductedCharge(principal > 0 ? chargeDeduction.toFixed(2) : '0.00');

    const grossVal =
      principal > 0 && (hasCustRate || hasPerCardRates)
        ? (() => {
            if (hasPerCardRates && multiCardExplicitCustSum !== null) {
              const coveredAmt = swipeSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
              const uncoveredAmt = Math.max(0, principal - coveredAmt);
              const totalChg = multiCardExplicitCustSum + uncoveredAmt * (baseCustRate / 100);
              return principal * ((((totalChg / principal) * 100) - origRate) / 100);
            }
            return principal * ((baseCustRate - origRate) / 100);
          })()
        : 0;
    const calcNetProfit = grossVal - chargeDeduction;
    setProfitMade(principal > 0 ? calcNetProfit.toFixed(2) : '0.00');
  }, [principalAmount, customerChargesRate, originalChargesRate, selectedGatewayObj, payoutDest, cardMode, swipeSplits]);

  // Reset all form inputs to clean defaults
  const resetForm = () => {
    setEditingTx(null);
    setCustomerPhone('');
    setLast4Digits('');
    setCustomerName('');
    setPayoutDest('');
    setPrincipalAmount('');
    setCustomerChargesRate('');
    const defaultGw = platformOptions[0] || 'N1 PAY';
    setPaymentMode(defaultGw);
    const defaultGwObj = (platformCharges || []).find(
      (p) => String(p.name).trim().toUpperCase() === String(defaultGw).trim().toUpperCase()
    );
    const defaultSub =
      defaultGwObj && Array.isArray(defaultGwObj.sub_gateways) && defaultGwObj.sub_gateways.length > 0
        ? defaultGwObj.sub_gateways[0]
        : null;
    setSubGateway(defaultSub ? defaultSub.name : '');
    setMcGateway(defaultGw);
    setMcSubGateway(defaultSub ? defaultSub.name : '');
    setMcCustRate('');
    setOriginalChargesRate(
      defaultSub && defaultSub.charge_percent !== undefined ? String(defaultSub.charge_percent) : ''
    );
    setBankIssuer('HDFC');
    setNetwork('RUPAY');
    setCardVariant('');
    setCardRegion('DOMESTIC');
    setTerminalMode('POS_SWIPE');
    setUtrReference('');
    setIsVerified(true);
    setLookupFeedback(null);
    setCustomerSavedCards([]);
    setIsAddingNewCard(false);
    setCopiedAmount(false);
    setSavedSwipeTxId(null);
    setSavedSwipedTotal(0);
    setSavingSwipeStep(false);
    setWalletCreditSummary(null);
    setSwipeMode('full');
    setCardMode('single');
    setMcAutoPrincipal(false);
    setMcLast4('');
    setMcBank('HDFC');
    setMcNetwork('RUPAY');
    setMcVariant('');
    setMcAmount('');
    setMcGateway(defaultGw);
    setMcSubGateway(defaultSub ? defaultSub.name : '');
    setMcError('');
    setEditingSplitIdx(null);
    setSwipeSplits([]);
    setSwipeDraftAmount('');
    setSwipeSplitGateway(defaultGw);
    setSwipeSplitSubGateway(defaultSub ? defaultSub.name : '');
    setSwipeSplitError('');
    setPayoutMode('full');
    setPayoutCategory('BANK_TRANSFER');
    setFullPayoutGateway('');
    setPayoutSplits([]);
    setSplitDraftCategory('BANK_TRANSFER');
    setSplitDraftGateway(defaultGw || 'BANKPAY');
    setSplitDraftMethod('BANK TRANSFER');
    setSplitDraftAmount('');
    setEntryDate(todayStr);
    setUnlockBackdate(false);
    setBackdateRequestSent(false);
    setBackdateApprovalId(null);
    setTeamLeadBackdateReason('');
    setClientName((currentUser || '').trim() || branchStaffOptions[0] || '');
    autoFilledRef.current = {
      phone: false,
      last4: false,
      details: false,
      suppressPhoneAutoFill: false,
      suppressLast4AutoFill: false,
      autoFilledPhoneKey: '',
      isAddingNewCard: false,
    };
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

  const openEditModal = (tx) => {
    resetForm();
    skipNextOrigSyncRef.current = true;
    setEditingTx(tx);
    setActiveDraftKey('');

    const phoneMatch = String(tx.title || '').match(/\b(\d{10})\b/);
    const extractedPhone = phoneMatch ? phoneMatch[1] : '';
    const existingSwipes = Array.isArray(tx.swipe_splits) ? tx.swipe_splits : [];
    const existingPayouts = Array.isArray(tx.payout_splits) ? tx.payout_splits : [];

    autoFilledRef.current = {
      phone: false,
      last4: false,
      details: false,
      suppressPhoneAutoFill: true,
      suppressLast4AutoFill: true,
      autoFilledPhoneKey: extractedPhone,
    };

    setEntryDate(String(tx.date || todayStr).slice(0, 10));
    setClientName(tx.client_name || (currentUser || '').trim() || branchStaffOptions[0] || '');
    setCustomerPhone(extractedPhone);
    setCustomerName(tx.customer_name || '');
    setLast4Digits(tx.last_4_digits || '');
    setPrincipalAmount(tx.amount !== undefined && tx.amount !== null ? String(tx.amount) : '');
    setCustomerChargesRate(tx.rate !== undefined && tx.rate !== null ? String(tx.rate) : '');
    if (tx.original_charges !== undefined && tx.original_charges !== null) {
      setOriginalChargesRate(String(tx.original_charges));
    }
    setPaymentMode(tx.payment_mode || platformOptions[0] || 'N1 PAY');
    setSubGateway(tx.sub_gateway || '');
    setBankIssuer(tx.bank_issuer || 'HDFC');
    setNetwork(tx.network || 'RUPAY');
    setCardVariant(tx.card_variant || '');
    setCardRegion(tx.card_region || 'DOMESTIC');
    setTerminalMode(tx.terminal_mode || 'POS_SWIPE');
    setUtrReference(tx.utr_reference || '');
    setPayoutDest(tx.payout_dest || '');
    setIsVerified(tx.is_verified !== false);

    const hasMultiCardSplits =
      existingSwipes.length > 0 &&
      (existingSwipes.some((s) => Boolean(s?.card_last4)) &&
        new Set(existingSwipes.map((s) => `${s.bank_issuer || ''}::${s.card_last4 || ''}`)).size > 1);

    if (hasMultiCardSplits) {
      setCardMode('multiple');
      setSwipeMode('partial');
      setSwipeSplits(existingSwipes);
      setSavedSwipedTotal(existingSwipes.reduce((acc, s) => acc + (Number(s.amount) || 0), 0));
    } else if (existingSwipes.length > 0) {
      setCardMode('single');
      setSwipeMode('partial');
      setSwipeSplits(existingSwipes);
      setSavedSwipedTotal(existingSwipes.reduce((acc, s) => acc + (Number(s.amount) || 0), 0));
    } else {
      setCardMode('single');
      setSwipeMode('full');
      setSwipeSplits([]);
      setSavedSwipedTotal(Number(tx.amount || 0));
    }

    const hasPendingPay = Number(tx.pending_customer_payout || 0) > 0.01;
    const firstSplit = existingPayouts[0] || null;
    const firstIsCash =
      firstSplit &&
      (String(firstSplit.gateway || '').toUpperCase() === 'CASH' ||
        String(firstSplit.payment_method || '').toUpperCase() === 'CASH');
    if (existingPayouts.length > 1 || hasPendingPay) {
      setPayoutMode('partial');
      setPayoutSplits(existingPayouts);
      setFullPayoutGateway(existingPayouts[0]?.gateway || tx.payment_mode || 'BANKPAY');
    } else {
      setPayoutMode('full');
      setPayoutSplits([]);
      setPayoutCategory(
        firstIsCash || String(tx.payout_dest || '').trim().toUpperCase() === 'CASH'
          ? 'CASH'
          : 'BANK_TRANSFER'
      );
      setFullPayoutGateway(firstSplit?.gateway || tx.payment_mode || '');
    }

    setShowModal(true);
  };

  useEffect(() => {
    if (!resumeRequest) return;
    if (resumeRequest.draft) {
      const d = resumeRequest.draft;
      const f = d.form_data || {};
      resetForm();
      skipNextOrigSyncRef.current = Boolean(f.originalChargesRate);
      setActiveDraftKey(d.draft_key || '');
      autoFilledRef.current = {
        phone: false,
        last4: false,
        details: false,
        suppressPhoneAutoFill: true,
        suppressLast4AutoFill: true,
        autoFilledPhoneKey: String(f.customerPhone || d.customer_phone || ''),
      };
      const restoredDate = f.entryDate || todayStr;
      const isBackdated = Boolean(f.unlockBackdate || (restoredDate && restoredDate < todayStr));
      setEntryDate(restoredDate);
      setUnlockBackdate(isBackdated);
      setBackdateRequestSent(Boolean(f.backdateRequestSent || isBackdated));
      setClientName(f.clientName || d.staff_name || (currentUser || '').trim() || branchStaffOptions[0] || '');
      setCustomerPhone(f.customerPhone || d.customer_phone || '');
      setLast4Digits(f.last4Digits || '');
      setCustomerName(f.customerName || d.customer_name || '');
      setPrincipalAmount(f.principalAmount || (d.amount ? String(d.amount) : ''));
      setCustomerChargesRate(f.customerChargesRate || '');
      if (f.originalChargesRate !== undefined && f.originalChargesRate !== '') {
        setOriginalChargesRate(String(f.originalChargesRate));
      }
      setPaymentMode(f.paymentMode || d.gateway || platformOptions[0] || 'N1 PAY');
      setSubGateway(f.subGateway || '');
      setBankIssuer(f.bankIssuer || 'HDFC');
      setNetwork(f.network || 'RUPAY');
      setCardVariant(f.cardVariant || '');
      setPayoutDest(f.payoutDest || '');
      setIsVerified(f.isVerified !== false);
      setCardMode(f.cardMode || 'single');
      setMcLast4(f.mcLast4 || '');
      setMcBank(f.mcBank || 'HDFC');
      setMcNetwork(f.mcNetwork || 'RUPAY');
      setMcVariant(f.mcVariant || '');
      setMcAmount(f.mcAmount || '');
      setMcGateway(f.mcGateway || f.paymentMode || platformOptions[0] || 'N1 PAY');
      setMcSubGateway(f.mcSubGateway || '');
      setMcCustRate(f.mcCustRate || '');
      setSwipeMode(f.swipeMode || 'full');
      setSwipeSplits(Array.isArray(f.swipeSplits) ? f.swipeSplits : []);
      setSavedSwipedTotal(
        Array.isArray(f.swipeSplits)
          ? f.swipeSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0)
          : 0
      );
      setSwipeDraftAmount(f.swipeDraftAmount || '');
      setPayoutMode(f.payoutMode || 'full');
      setFullPayoutGateway(f.fullPayoutGateway || '');
      setPayoutSplits(Array.isArray(f.payoutSplits) ? f.payoutSplits : []);
      setSplitDraftGateway(f.splitDraftGateway || f.paymentMode || 'BANKPAY');
      setSplitDraftMethod(f.splitDraftMethod || 'BANK TRANSFER');
      setSplitDraftAmount(f.splitDraftAmount || '');
      setSavedSwipeTxId(f.savedSwipeTxId || null);
      setWalletCreditSummary(f.walletCreditSummary || null);
      setShowModal(true);
    } else if (resumeRequest.tx) {
      if (resumeRequest.action === 'pay_pending') {
        openPendingPayModal(resumeRequest.tx);
      } else if (resumeRequest.action === 'swipe_more') {
        openSwipeMoreModal(resumeRequest.tx);
      } else {
        openEditModal(resumeRequest.tx);
      }
    }
    if (typeof onClearResumeRequest === 'function') {
      onClearResumeRequest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeRequest]);

  const buildSwipeDraftObject = (draftKeyVal, forceBackdateFlag = false) => {
    const isBackdatedEntry = Boolean(
      forceBackdateFlag || unlockBackdate || backdateRequestSent || (entryDate && entryDate < todayStr)
    );
    return {
      draft_key: draftKeyVal,
      branch: currentSheet,
      entry_type: 'SWIPE',
      staff_name: clientName,
      username: loginUsername || currentUser || role,
      customer_name: customerName,
      customer_phone: customerPhone,
      amount: parseFloat(principalAmount) || 0,
      gateway: paymentMode,
      date: todayStr,
      form_data: {
        entryDate,
        unlockBackdate: isBackdatedEntry,
        backdateRequestSent: Boolean(forceBackdateFlag || backdateRequestSent),
        clientName,
        customerPhone,
        last4Digits,
        customerName,
        principalAmount,
        customerChargesRate,
        originalChargesRate,
        paymentMode,
        subGateway,
        bankIssuer,
        network,
        cardVariant,
        payoutDest,
        isVerified,
        cardMode,
        mcLast4,
        mcBank,
        mcNetwork,
        mcVariant,
        mcAmount,
        mcGateway,
        mcSubGateway,
        mcCustRate,
        swipeMode,
        swipeSplits,
        swipeDraftAmount,
        payoutMode,
        fullPayoutGateway,
        payoutSplits,
        splitDraftGateway,
        splitDraftMethod,
        splitDraftAmount,
        savedSwipeTxId,
        walletCreditSummary,
      },
    };
  };

  const autosaveTimerRef = useRef(null);
  useEffect(() => {
    if (!showModal || editingTx || !activeDraftKey) return;
    const hasMeaningfulData = Boolean(
      customerPhone ||
        last4Digits ||
        customerName ||
        principalAmount ||
        customerChargesRate ||
        cardVariant ||
        payoutDest ||
        swipeSplits.length > 0 ||
        payoutSplits.length > 0 ||
        savedSwipeTxId ||
        unlockBackdate ||
        backdateRequestSent ||
        (entryDate && entryDate < todayStr)
    );
    if (!hasMeaningfulData) return;

    const draftObj = buildSwipeDraftObject(activeDraftKey);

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
    editingTx,
    activeDraftKey,
    currentSheet,
    role,
    currentUser,
    loginUsername,
    todayStr,
    entryDate,
    clientName,
    customerPhone,
    last4Digits,
    customerName,
    principalAmount,
    customerChargesRate,
    originalChargesRate,
    paymentMode,
    subGateway,
    bankIssuer,
    network,
    cardVariant,
    payoutDest,
    isVerified,
    cardMode,
    mcLast4,
    mcBank,
    mcNetwork,
    mcVariant,
    mcAmount,
    mcGateway,
    mcSubGateway,
    swipeMode,
    swipeSplits,
    swipeDraftAmount,
    payoutMode,
    fullPayoutGateway,
    payoutSplits,
    splitDraftGateway,
    splitDraftMethod,
    splitDraftAmount,
    savedSwipeTxId,
    walletCreditSummary,
    unlockBackdate,
    backdateRequestSent,
    onDraftsChanged,
  ]);

  const loadPendingBackdateApprovals = async () => {
    if (role !== 'team_lead' && role !== 'admin') {
      setPendingSwipeBackdates([]);
      return;
    }
    try {
      const res = await getBackdateApprovals({
        branch: currentSheet,
        status: 'PENDING',
      });
      if (Array.isArray(res?.data)) {
        setPendingSwipeBackdates(res.data);
      }
    } catch {
      setPendingSwipeBackdates([]);
    }
  };

  useEffect(() => {
    loadPendingBackdateApprovals();
  }, [currentSheet, role, transactions]);

  const handleBackdateRequestSent = async () => {
    setBackdateRequestSent(true);
    const draftKeyVal =
      activeDraftKey ||
      `swipe_${currentSheet}_${String(loginUsername || currentUser || role || 'user').trim().toLowerCase().replace(/[^a-z0-9]/g, '')}_${Date.now()}`;
    if (!activeDraftKey) setActiveDraftKey(draftKeyVal);
    const draftObj = buildSwipeDraftObject(draftKeyVal, true);
    saveLocalPendingDraft(draftObj);
    if (typeof onDraftsChanged === 'function') onDraftsChanged();
    try {
      await autosavePendingDraft(draftObj);
    } catch {
      saveLocalPendingDraft(draftObj);
    }
    if (typeof reloadData === 'function') await reloadData();
  };

  const handleInlineApproveBackdate = async (id) => {
    setBackdateBusyId(id);
    setBackdateReviewError('');
    try {
      await approveBackdateRequest(id);
      await loadPendingBackdateApprovals();
      if (typeof reloadData === 'function') await reloadData();
    } catch (err) {
      setBackdateReviewError(err?.response?.data?.detail || 'Could not approve backdated request.');
    } finally {
      setBackdateBusyId(null);
    }
  };

  const handleInlineRejectBackdate = async (id) => {
    setBackdateBusyId(id);
    setBackdateReviewError('');
    try {
      await rejectBackdateRequest(id, 'Rejected by reviewer');
      await loadPendingBackdateApprovals();
      if (typeof reloadData === 'function') await reloadData();
    } catch (err) {
      setBackdateReviewError(err?.response?.data?.detail || 'Could not reject backdated request.');
    } finally {
      setBackdateBusyId(null);
    }
  };

  const openPendingPayModal = (tx) => {
    const rem = Number(tx.pending_customer_payout || 0);
    const defaultGw = walletGatewayOptions.find(
      (g) => g !== String(tx.payment_mode || '').trim().toUpperCase()
    ) || 'N1 PAY';
    setPendingModalTx(tx);
    setPendingPayCategory('BANK_TRANSFER');
    setPendingPayGateway(defaultGw);
    setPendingPayMethod(tx.payout_dest || 'BANK TRANSFER');
    setPendingPayAmount(rem > 0 ? rem.toFixed(2) : '');
    setPendingPayError('');
  };

  const handleSavePendingPayout = async (e) => {
    e.preventDefault();
    if (!pendingModalTx) return;
    const amt = Number(pendingPayAmount || 0);
    if (amt <= 0) {
      setPendingPayError('Please enter an amount greater than ₹0.');
      return;
    }
    setPendingPaySaving(true);
    setPendingPayError('');
    try {
      const isCashPending = pendingPayCategory === 'CASH';
      const pendingPayload = {
        gateway: isCashPending ? 'CASH' : pendingPayGateway,
        payment_method: isCashPending ? 'CASH' : pendingPayMethod,
        amount: amt,
        date: todayStr || new Date().toISOString().split('T')[0],
      };
      await addTransactionPayout(pendingModalTx.id, pendingPayload);
      setPendingModalTx(null);
      if (reloadData) await reloadData();
    } catch (err) {
      setPendingPayError(err?.response?.data?.detail || 'Failed to save pending payout.');
    } finally {
      setPendingPaySaving(false);
    }
  };

  const handleOpenModal = () => {
    resetForm();
    const userSlug = String(loginUsername || currentUser || role || 'user')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    setActiveDraftKey(`swipe_${currentSheet}_${userSlug}_${Date.now()}`);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    const keyToDiscard = activeDraftKey;
    const keepForPendingApproval = Boolean(backdateRequestSent || (entryDate && entryDate < todayStr));
    resetForm();
    setActiveDraftKey('');
    setShowModal(false);
    if (keyToDiscard && !keepForPendingApproval) {
      clearDraftByKey(keyToDiscard);
    }
  };

  const buildBaseTransactionPayload = (overrideSplits = null) => {
    const phoneDigits = String(customerPhone || '').replace(/\D/g, '');
    const principalVal = parseFloat(principalAmount) || 0;
    const activeSplits = Array.isArray(overrideSplits) ? overrideSplits : swipeSplits;
    const multiCardMode = cardMode === 'multiple' && activeSplits.length > 0;
    const baseRate = parseFloat(customerChargesRate) || 0;
    let rateVal = baseRate;
    let computedSourceId = customerAmount || (principalVal - (principalVal * (rateVal / 100))).toFixed(2);
    if (multiCardMode && activeSplits.some((s) => Number(s.cust_rate) > 0)) {
      const chargeSum = activeSplits.reduce(
        (acc, s) => acc + ((Number(s.amount || 0) * Number(s.cust_rate ?? baseRate)) / 100),
        0
      );
      if (principalVal > 0) {
        rateVal = Number(((chargeSum / principalVal) * 100).toFixed(2));
        computedSourceId = customerAmount || Number((principalVal - chargeSum).toFixed(2)).toFixed(2);
      }
    }
    const derivedBankIssuer = multiCardMode
      ? Array.from(new Set(activeSplits.map((s) => String(s.bank_issuer || '').trim().toUpperCase()).filter(Boolean))).join(', ')
      : bankIssuer;
    const derivedLast4 = multiCardMode
      ? Array.from(new Set(activeSplits.map((s) => String(s.card_last4 || '').trim()).filter(Boolean))).join(', ')
      : last4Digits;
    const derivedNetwork = multiCardMode
      ? (activeSplits[0]?.network || network)
      : network;
    const derivedVariant = multiCardMode
      ? Array.from(new Set(activeSplits.map((s) => String(s.card_variant || '').trim()).filter(Boolean))).join(', ')
      : cardVariant;

    const payload = {
      title: `${currentSheet} - ${clientName} - ${customerName || 'General'}${phoneDigits ? ` (${phoneDigits})` : ''}`,
      branch: currentSheet,
      amount: principalVal,
      transaction_type: paymentMode || 'Credit',
      client_name: clientName,
      customer_name: customerName,
      source_id: computedSourceId.toString(),
      payment_mode: paymentMode,
      sub_gateway: subGateway,
      rate: rateVal,
      bank_issuer: derivedBankIssuer,
      network: derivedNetwork,
      card_variant: derivedVariant,
      card_region: cardRegion || 'DOMESTIC',
      terminal_mode: terminalMode || 'POS_SWIPE',
      utr_reference: String(utrReference || '').trim(),
      last_4_digits: derivedLast4,
      payout_dest: payoutDest || '',
      wallet_settled: true,
      date: entryDate || todayStr || new Date().toISOString().split('T')[0],
      is_verified: Boolean(isVerified),
    };
    if (backdateApprovalId) {
      payload.backdate_approval_id = backdateApprovalId;
    }
    if (role === 'team_lead' && teamLeadBackdateReason.trim()) {
      payload.backdate_reason = teamLeadBackdateReason.trim();
      payload.team_lead_override = true;
    }
    if (isAdmin) {
      payload.platform_charge = parseFloat(deductedCharge) || 0;
      payload.original_charges = parseFloat(originalChargesRate) || 0;
      payload.profit_made = parseFloat(profitMade) || 0;
    }
    return { payload, custAmtNum: parseFloat(computedSourceId) || 0 };
  };

  const openSwipeMoreModal = (tx) => {
    const existingSwipes = Array.isArray(tx.swipe_splits) ? tx.swipe_splits : [];
    const alreadySwiped = existingSwipes.length > 0
      ? existingSwipes.reduce((acc, s) => acc + (Number(s.amount) || 0), 0)
      : Number(tx.amount || 0);
    const remSwipe = Math.max(0, Number((Number(tx.amount || 0) - alreadySwiped).toFixed(2)));
    const defaultGw = platformOptions[0] || tx.payment_mode || 'N1 PAY';
    const gwObj = (platformCharges || []).find(
      (p) => String(p.name).trim().toUpperCase() === String(defaultGw).trim().toUpperCase()
    );
    const firstSub = gwObj && Array.isArray(gwObj.sub_gateways) && gwObj.sub_gateways.length > 0
      ? gwObj.sub_gateways[0].name
      : '';
    setSwipeMoreModalTx(tx);
    setSwipeMoreGateway(defaultGw);
    setSwipeMoreSubGateway(firstSub);
    setSwipeMoreAmount(remSwipe > 0 ? remSwipe.toFixed(2) : '');
    setSwipeMoreError('');
  };

  const handleSaveSwipeMore = async (e) => {
    e.preventDefault();
    if (!swipeMoreModalTx) return;
    const amt = parseFloat(swipeMoreAmount);
    if (!(amt > 0)) {
      setSwipeMoreError('Please enter a swipe amount greater than ₹0.');
      return;
    }
    const existingSwipes = Array.isArray(swipeMoreModalTx.swipe_splits) ? swipeMoreModalTx.swipe_splits : [];
    const alreadySwiped = existingSwipes.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
    const remSwipe = Math.max(0, Number((Number(swipeMoreModalTx.amount || 0) - alreadySwiped).toFixed(2)));
    if (amt > remSwipe + 0.01) {
      setSwipeMoreError(`Maximum remaining swipe allowed is ₹${remSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}.`);
      return;
    }
    setSwipeMoreSaving(true);
    setSwipeMoreError('');
    try {
      const nextSplits = [
        ...existingSwipes,
        {
          id: Date.now(),
          gateway: String(swipeMoreGateway || 'BANKPAY').trim().toUpperCase(),
          sub_gateway: swipeMoreSubGateway || '',
          amount: Number(amt.toFixed(2)),
          date: todayStr || new Date().toISOString().split('T')[0],
        },
      ];
      await axios.patch(`${API_BASE_URL}transactions/${swipeMoreModalTx.id}/`, {
        swipe_splits: nextSplits,
        wallet_settled: true,
      });
      setSwipeMoreModalTx(null);
      if (reloadData) await reloadData();
    } catch (err) {
      const msg = err?.response?.data?.swipe_splits || err?.response?.data?.detail || 'Failed to save swipe part.';
      setSwipeMoreError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setSwipeMoreSaving(false);
    }
  };

  const refreshLiveWalletsAfterCredit = async (gwUpper, creditedDelta) => {
    try {
      const wRes = await getGatewayWallets({ branch: currentSheet, wallet_scope: 'SWIPE' });
      if (wRes?.data && Array.isArray(wRes.data.wallets)) {
        setWalletBalances(
          wRes.data.wallets.map((w) => ({
            gateway: w.gateway,
            walletTitle: w.wallet_title || `${w.gateway} Wallet`,
            addedBalance: Number(w.added_balance || 0),
            swipeBalance: Number(w.swipe_balance || 0),
            billBalance: Number(w.bill_balance || 0),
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

  const validateBankSelection = () => {
    const phoneDigits = String(customerPhone || '').replace(/\D/g, '');
    if (phoneDigits.length !== 10) {
      alert('Customer Mobile Number must be strictly 10 digits.');
      return false;
    }
    if (cardMode === 'single') {
      if (!String(bankIssuer || '').trim()) {
        alert('Please select a Bank Issuer.');
        return false;
      }
      if (bankIssuerError) {
        alert(bankIssuerError);
        return false;
      }
    }
    return true;
  };

  // Step 1 Save: Credits Net Settled amount to Website Wallet (Single Swipe, Multiple Swipes, or Multiple Cards)
  const handleSaveSwipeToWallet = async () => {
    if ((!hasUnsavedSwipeChanges && canUnlockCustomerPayout) || savingSwipeStep) return;
    if (!validateBankSelection()) return;
    if (cardMode === 'single' && String(last4Digits || '').trim().length !== 4) {
      alert('Card Last 4 Digits must be strictly 4 digits.');
      return;
    }
    if (!customerName || !customerName.trim()) {
      alert('Please enter Customer Full Name.');
      return;
    }
    if (!clientName || !clientName.trim()) {
      alert(`Please select or enter a staff member for ${currentSheet}.`);
      return;
    }
    if (!paymentMode || !paymentMode.trim()) {
      alert('Please select a Gateway / Website.');
      return;
    }

    let effectiveSplits = [];
    let effectivePrincipalVal = parseFloat(principalAmount) || 0;

    if (usesSwipeSplits) {
      effectiveSplits = [...swipeSplits];
      if (cardMode === 'multiple') {
        const mcAmt = parseFloat(mcAmount);
        if (effectiveSplits.length === 0 && mcAmt > 0 && String(mcLast4 || '').trim().length === 4 && mcBank) {
          const fallbackRate = mcCustRate !== '' ? parseFloat(mcCustRate) : (parseFloat(customerChargesRate) || 0);
          const resolvedRate = !isNaN(fallbackRate) ? fallbackRate : 0;
          effectiveSplits = [
            {
              id: Date.now(),
              card_last4: String(mcLast4).replace(/\D/g, '').slice(-4),
              bank_issuer: String(mcBank).trim().toUpperCase(),
              network: mcNetwork || 'RUPAY',
              card_variant: String(mcVariant || '').trim(),
              gateway: String(mcGateway || paymentMode || 'BANKPAY').trim().toUpperCase(),
              sub_gateway: mcSubGateway || subGateway || '',
              cust_rate: Number(resolvedRate.toFixed(2)),
              cust_charge: Number(((mcAmt * resolvedRate) / 100).toFixed(2)),
              amount: Number(mcAmt.toFixed(2)),
              date: todayStr || new Date().toISOString().split('T')[0],
            },
          ];
          setSwipeSplits(effectiveSplits);
          setMcLast4('');
          setMcVariant('');
          setMcAmount('');
        }
        if (effectiveSplits.length === 0) {
          alert('Please add at least one card & swipe amount under Multiple Cards.');
          return;
        }
        const cardsSum = effectiveSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
        if (effectivePrincipalVal <= 0) {
          effectivePrincipalVal = cardsSum;
          setPrincipalAmount(String(cardsSum));
        }
      } else {
        const draftAmt = parseFloat(swipeDraftAmount);
        if (effectiveSplits.length === 0 && draftAmt > 0) {
          effectiveSplits = [
            {
              id: Date.now(),
              gateway: String(swipeSplitGateway || paymentMode || 'BANKPAY').trim().toUpperCase(),
              sub_gateway: swipeSplitSubGateway || subGateway || '',
              amount: Number(draftAmt.toFixed(2)),
              date: todayStr || new Date().toISOString().split('T')[0],
            },
          ];
          setSwipeSplits(effectiveSplits);
          setSwipeDraftAmount('');
        }
        if (effectiveSplits.length === 0) {
          alert('Please add at least one split swipe amount for Multiple Swipes.');
          return;
        }
      }

      if (!(effectivePrincipalVal > 0)) {
        alert('Please enter Principal Amount (₹) greater than 0.');
        return;
      }

      const splitTotal = effectiveSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
      if (splitTotal > effectivePrincipalVal + 0.01) {
        alert(`Total swipes (₹${splitTotal.toLocaleString('en-IN')}) cannot exceed Principal Amount (₹${effectivePrincipalVal.toLocaleString('en-IN')}).`);
        return;
      }
    } else if (!(effectivePrincipalVal > 0)) {
      alert('Please enter Principal Amount (₹) greater than 0.');
      return;
    }

    setSavingSwipeStep(true);
    try {
      const { payload } = buildBaseTransactionPayload(effectiveSplits);
      payload.amount = effectivePrincipalVal;
      if (String(customerChargesRate ?? '').trim() === '') {
        payload.rate = 0;
        payload.source_id = '';
      }
      payload.payout_splits = [];
      payload.swipe_splits = usesSwipeSplits ? effectiveSplits : [];

      let savedData = {};
      if (savedSwipeTxId && !String(savedSwipeTxId).startsWith('saved-')) {
        const patchRes = await axios.patch(`${API_BASE_URL}transactions/${savedSwipeTxId}/`, {
          amount: payload.amount,
          swipe_splits: payload.swipe_splits,
          bank_issuer: payload.bank_issuer,
          last_4_digits: payload.last_4_digits,
          network: payload.network,
          card_variant: payload.card_variant,
          wallet_settled: true,
        });
        savedData = patchRes?.data || {};
      } else {
        const res = await axios.post(`${API_BASE_URL}transactions/`, payload);
        savedData = res?.data || {};
      }

      const gwUpper = String(
        (effectiveSplits[0] && effectiveSplits[0].gateway) || paymentMode || 'BANKPAY'
      ).trim().toUpperCase();
      const swipedAmtForFallback = usesSwipeSplits
        ? effectiveSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0)
        : effectivePrincipalVal;
      const ourRateNum = parseFloat(originalChargesRate) || 0;
      const feeNum = parseFloat(deductedCharge) || 0;
      const fallbackCredited = Number(
        Math.max(0, swipedAmtForFallback * (1 - ourRateNum / 100) - feeNum).toFixed(2)
      );
      const creditedAmt =
        savedData.settled_wallet_amount !== undefined
          ? Number(savedData.settled_wallet_amount)
          : fallbackCredited;

      setSavedSwipeTxId(savedSwipeTxId || savedData.id || `saved-${Date.now()}`);
      setSavedSwipedTotal(swipedAmtForFallback);
      setWalletCreditSummary({ gateway: gwUpper, amount: creditedAmt });
      setFullPayoutGateway((prev) => prev || gwUpper);
      setSplitDraftGateway((prev) => prev || gwUpper);

      await refreshLiveWalletsAfterCredit(gwUpper, creditedAmt);
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error saving swipe to wallet:', err);
      const msg = err.response?.data?.detail || err.message || 'Could not save swipe to wallet.';
      alert(`Failed to save swipe to wallet: ${msg}`);
    } finally {
      setSavingSwipeStep(false);
    }
  };

  // Pause Swipe Splits to Pending Transactions so user can resume & edit later
  const handlePauseToPending = async () => {
    if (savedSwipeTxId && !String(savedSwipeTxId).startsWith('saved-')) {
      try {
        if (usesSwipeSplits && swipeSplits.length > 0) {
          await axios.patch(`${API_BASE_URL}transactions/${savedSwipeTxId}/`, {
            amount: parseFloat(principalAmount) || totalSwipedInSplits,
            swipe_splits: swipeSplits,
            wallet_settled: true,
          });
        }
      } catch {
        // ignore if offline
      }
      if (activeDraftKey) {
        await clearDraftByKey(activeDraftKey);
        setActiveDraftKey('');
      }
      resetForm();
      setShowModal(false);
      if (reloadData) await reloadData();
      return;
    }

    const draftKey =
      activeDraftKey ||
      `swipe_${currentSheet}_${String(loginUsername || currentUser || role || 'user')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')}_${Date.now()}`;

    const draftObj = {
      draft_key: draftKey,
      branch: currentSheet,
      entry_type: 'SWIPE',
      staff_name: clientName,
      username: loginUsername || currentUser || role,
      customer_name: customerName,
      customer_phone: customerPhone,
      amount: parseFloat(principalAmount) || totalSwipedInSplits || 0,
      gateway: paymentMode,
      date: todayStr,
      form_data: {
        entryDate,
        clientName,
        customerPhone,
        last4Digits,
        customerName,
        principalAmount: principalAmount || (totalSwipedInSplits > 0 ? String(totalSwipedInSplits) : ''),
        customerChargesRate,
        originalChargesRate,
        paymentMode,
        subGateway,
        bankIssuer,
        network,
        cardVariant,
        payoutDest,
        isVerified,
        cardMode,
        mcLast4,
        mcBank,
        mcNetwork,
        mcVariant,
        mcAmount,
        mcGateway,
        mcSubGateway,
        mcCustRate,
        swipeMode,
        swipeSplits,
        swipeDraftAmount,
        payoutMode,
        fullPayoutGateway,
        payoutSplits,
        splitDraftGateway,
        splitDraftMethod,
        splitDraftAmount,
        savedSwipeTxId,
        walletCreditSummary,
      },
    };
    saveLocalPendingDraft(draftObj);
    if (typeof onDraftsChanged === 'function') onDraftsChanged();
    try {
      await autosavePendingDraft(draftObj);
    } catch {
      // silent offline fallback
    }
    resetForm();
    setActiveDraftKey('');
    setShowModal(false);
    if (reloadData) await reloadData();
  };

  const handleAddTransaction = async (e) => {
    e.preventDefault();
    if (!editingTx && !canUnlockCustomerPayout) {
      alert(
        usesSwipeSplits
          ? 'Please complete all swipe splits up to the Principal Amount and click Save before proceeding to Customer Payout.'
          : 'Please click Save first to add the swipe amount to the Website Wallet before proceeding to Customer Payout.'
      );
      return;
    }
    if (!validateBankSelection()) return;
    if (!clientName || !clientName.trim()) {
      alert(`Please select or enter a staff member for ${currentSheet}.`);
      return;
    }
    if (!paymentMode || !paymentMode.trim()) {
      alert('Please select a platform or website.');
      return;
    }
    const hasPerCardRate =
      cardMode === 'multiple' &&
      Array.isArray(swipeSplits) &&
      swipeSplits.some((s) => s.cust_rate !== undefined && s.cust_rate !== null && Number(s.cust_rate) > 0);
    if (!editingTx && String(customerChargesRate ?? '').trim() === '' && !hasPerCardRate) {
      alert('Please enter Customer Charges (%) to calculate Customer Amount.');
      return;
    }
    if (editingTx && canUnlockCustomerPayout && String(customerChargesRate ?? '').trim() === '' && !hasPerCardRate) {
      alert('Please enter Customer Charges (%) to calculate Customer Amount.');
      return;
    }
    const { payload, custAmtNum } = buildBaseTransactionPayload();

    let finalPayoutSplits = [];
    if (editingTx && !canUnlockCustomerPayout) {
      finalPayoutSplits = Array.isArray(editingTx.payout_splits) ? editingTx.payout_splits : [];
    } else if (payoutMode === 'full') {
      if (payoutCategory === 'CASH') {
        if (custAmtNum > 0) {
          finalPayoutSplits = [
            {
              gateway: 'CASH',
              payment_method: 'CASH',
              amount: Number(custAmtNum.toFixed(2)),
              date: todayStr || new Date().toISOString().split('T')[0],
            },
          ];
        }
      } else {
        const chosenGw = String(fullPayoutGateway || paymentMode || 'BANKPAY').trim().toUpperCase();
        if (custAmtNum > 0) {
          const fullSplit = {
            gateway: chosenGw,
            payment_method: String(payoutDest || 'BANK TRANSFER').trim().toUpperCase(),
            amount: Number(custAmtNum.toFixed(2)),
            date: todayStr || new Date().toISOString().split('T')[0],
          };
          finalPayoutSplits = [fullSplit];
        }
      }
    } else {
      finalPayoutSplits = [...payoutSplits];
      const draftAmt = Number(splitDraftAmount || 0);
      if (draftAmt > 0 && finalPayoutSplits.length === 0) {
        const isCashDraft = splitDraftCategory === 'CASH';
        const draftSplit = {
          gateway: isCashDraft
            ? 'CASH'
            : String(splitDraftGateway || paymentMode || 'BANKPAY').trim().toUpperCase(),
          payment_method: isCashDraft
            ? 'CASH'
            : String(splitDraftMethod || payoutDest || 'BANK TRANSFER').trim().toUpperCase(),
          amount: Number(draftAmt.toFixed(2)),
          date: todayStr || new Date().toISOString().split('T')[0],
        };
        finalPayoutSplits.push(draftSplit);
      }
    }

    const derivedPayoutDest =
      payoutDest ||
      Array.from(new Set(finalPayoutSplits.map((s) => s.payment_method).filter(Boolean))).join(', ');

    setLoadingState(true);
    try {
      if (editingTx && editingTx.id) {
        if (usesSwipeSplits) {
          payload.swipe_splits = swipeSplits;
        } else {
          payload.swipe_splits = [];
        }
        if (canUnlockCustomerPayout) {
          payload.payout_dest = derivedPayoutDest || '';
          payload.payout_splits = finalPayoutSplits;
        }
        await axios.patch(`${API_BASE_URL}transactions/${editingTx.id}/`, payload);
      } else if (savedSwipeTxId && !String(savedSwipeTxId).startsWith('saved-')) {
        const step2Patch = {
          title: payload.title,
          client_name: payload.client_name,
          customer_name: payload.customer_name,
          last_4_digits: payload.last_4_digits,
          bank_issuer: payload.bank_issuer,
          network: payload.network,
          card_variant: payload.card_variant,
          rate: payload.rate,
          source_id: payload.source_id,
          payout_dest: derivedPayoutDest || '',
          payout_splits: finalPayoutSplits,
          is_verified: Boolean(isVerified),
        };
        if (isAdmin) {
          step2Patch.profit_made = payload.profit_made;
        }
        await axios.patch(`${API_BASE_URL}transactions/${savedSwipeTxId}/`, step2Patch);
      } else if (!savedSwipeTxId) {
        if (usesSwipeSplits) {
          let finalSwipeSplits = [...swipeSplits];
          const draftSwipeAmt = parseFloat(swipeDraftAmount) || 0;
          if (draftSwipeAmt > 0 && finalSwipeSplits.length === 0) {
            finalSwipeSplits.push({
              id: Date.now(),
              gateway: String(paymentMode || 'BANKPAY').trim().toUpperCase(),
              sub_gateway: subGateway || '',
              amount: Number(draftSwipeAmt.toFixed(2)),
              date: todayStr || new Date().toISOString().split('T')[0],
            });
          }
          payload.swipe_splits = finalSwipeSplits;
        }
        payload.payout_dest = derivedPayoutDest || '';
        payload.payout_splits = finalPayoutSplits;
        await axios.post(`${API_BASE_URL}transactions/`, payload);
      }

      if (activeDraftKey) {
        await clearDraftByKey(activeDraftKey);
        setActiveDraftKey('');
      }
      resetForm();
      setShowModal(false);
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error adding ledger entry:', err);
      const isNetworkErr = err.message === 'Network Error' || !err.response;
      const msg =
        err.response?.data?.detail ||
        (err.response?.data && typeof err.response.data === 'object'
          ? JSON.stringify(err.response.data)
          : null) ||
        (isNetworkErr
          ? `Network Error: Django backend is not running or unreachable at ${API_BASE_URL}. Please ensure the backend server is running.`
          : err.message) ||
        'Check backend connection';
      alert(`Failed to save ledger entry: ${msg}`);
    } finally {
      setLoadingState(false);
    }
  };

  const [loading, setLoadingState] = useState(false);

  const handleDownloadCSV = () => {
    const dataToExport = isAdmin
      ? (filteredTransactions.length > 0 ? filteredTransactions : transactions)
      : filteredTransactions;
    if (!dataToExport || dataToExport.length === 0) {
      alert('No transactions available to download.');
      return;
    }

    // CSV Headers
    const headers = [
      'Date',
      'Staff / Employee',
      'Customer Name',
      'Customer Amount (₹)',
      'Gateway',
      'Sub-Gateway',
      'Principal Amount (₹)',
      'Customer Charges (%)',
      ...(isAdmin ? ['Our Charges (%)', 'Platform Charge (₹)', 'Net Profit (₹)'] : []),
      'Bank Issuer',
      'Network',
      'Card Variant',
      'Last 4 Digits',
      'Payment Method',
      'Card Verified',
      'Branch',
    ];

    // Helper to safely escape CSV cells
    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    // Build CSV Rows
    const rows = dataToExport.map((tx) => [
      escapeCSV(tx.date || ''),
      escapeCSV(tx.client_name || ''),
      escapeCSV(tx.customer_name || ''),
      escapeCSV(tx.source_id || ''),
      escapeCSV(tx.payment_mode || tx.transaction_type || ''),
      escapeCSV(tx.sub_gateway || ''),
      escapeCSV(tx.amount || 0),
      escapeCSV(tx.rate !== undefined && tx.rate !== null ? `${tx.rate}%` : ''),
      ...(isAdmin
        ? [
            escapeCSV(tx.original_charges !== undefined && tx.original_charges !== null ? `${tx.original_charges}%` : ''),
            escapeCSV(tx.platform_charge || 0),
            escapeCSV(tx.profit_made || 0),
          ]
        : []),
      escapeCSV(tx.bank_issuer || ''),
      escapeCSV(tx.network || ''),
      escapeCSV(tx.card_variant || ''),
      escapeCSV(tx.last_4_digits || ''),
      escapeCSV(tx.payout_dest || ''),
      escapeCSV(tx.is_verified ? 'VERIFIED' : 'UNVERIFIED'),
      escapeCSV(tx.branch || currentSheet),
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\r\n');

    // Create Blob and trigger download with UTF-8 BOM for Excel compatibility
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const presetTagMap = {
      today: todayStr,
      last7: 'Last_7_Days',
      thisMonth: 'This_Month',
      last3Months: 'Last_3_Months',
      all: 'All_Dates',
    };
    const filterLabel =
      selectedDate ||
      (selectedYear !== 'ALL' ? selectedYear : presetTagMap[dateRangePreset] || 'All_Dates');
    link.setAttribute(
      'download',
      `FastCash_${currentSheet}_${filterLabel}_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDeleteTransaction = async (txId) => {
    if (!txId) {
      alert('Error: Transaction ID is missing.');
      return;
    }
    if (!window.confirm(`Are you sure you want to delete ledger entry #${txId}?`)) return;
    try {
      await axios.delete(`${API_BASE_URL}transactions/${txId}/`);
      if (reloadData) {
        await reloadData();
      }
    } catch (err) {
      console.error('Error deleting entry:', err);
      const errorMsg =
        err.response?.data?.detail ||
        (err.response?.data && typeof err.response.data === 'object'
          ? JSON.stringify(err.response.data)
          : null) ||
        err.message ||
        'Failed to delete transaction.';
      alert(`Failed to delete transaction: ${errorMsg}`);
    }
  };

  const handleToggleSettlement = async (tx) => {
    const currentSt = String(tx.settlement_status || 'SETTLED').toUpperCase();
    const nextSt = currentSt === 'SETTLED' ? 'REVERSED' : 'SETTLED';
    const label = nextSt === 'REVERSED'
      ? 'Mark this swipe as REVERSED / REFUNDED? This zeroes profit & wallet credit.'
      : 'Mark this swipe as SETTLED again?';
    if (!window.confirm(label)) return;
    try {
      await setTransactionSettlement(tx.id, { settlement_status: nextSt });
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Could not update settlement status.');
    }
  };

  const handleToggleVerification = async (tx) => {
    try {
      await axios.patch(`${API_BASE_URL}transactions/${tx.id}/`, {
        is_verified: !tx.is_verified,
      });
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error toggling card verification:', err);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('branch', currentSheet);

    setUploading(true);
    try {
      const res = await axios.post(`${API_BASE_URL}transactions/upload-csv/`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'X-User-Role': role,
          'X-User-Branch': currentSheet,
        },
      });
      alert(`✅ ${res.data.message || `Successfully imported ${res.data.created_count} transaction entries!`}`);
      if (reloadData) {
        await reloadData();
      }
    } catch (err) {
      console.error('Error uploading CSV/Excel:', err);
      const errorMsg =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        err.message ||
        'Failed to upload CSV file.';
      alert(`❌ Failed to upload CSV: ${errorMsg}`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4 sm:space-y-6">
      {/* Header & Action Buttons */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-slate-800">{currentSheet} Credit Swipe Entries</h3>
          <p className="text-xs sm:text-sm text-slate-500">Active Branch: <strong className="text-indigo-600">{currentSheet}</strong></p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto mobile-stack-actions">
          <button
            onClick={handleDownloadCSV}
            disabled={filteredTransactions.length === 0}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 hover:border-slate-400 px-3.5 py-2 rounded-lg text-sm font-semibold shadow-sm transition duration-150 flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
            title="Download transactions as CSV"
          >
            <span>📥</span>
            <span>Download CSV</span>
          </button>
          {role === 'admin' && (
            <>
              <button
                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                disabled={uploading}
                className="bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700 px-3.5 py-2 rounded-lg text-sm font-semibold shadow-sm transition duration-150 flex items-center space-x-2 disabled:opacity-50 cursor-pointer"
                title="Upload CSV or Excel file directly to database"
              >
                <span>📤</span>
                <span>{uploading ? 'Uploading...' : 'Upload CSV'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                data-testid="transactions-csv-upload-input"
                accept=".csv, .xlsx, .xls, text/csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel"
                onChange={handleFileUpload}
                className="hidden"
              />
            </>
          )}
          <button
            onClick={handleOpenModal}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow transition duration-150 flex items-center space-x-2"
          >
            <span>+ New Swipe Entry</span>
          </button>
        </div>
      </div>

      {/* Website Gateway Wallet Balances Grid (Shared Swipe + Card-to-Card Pool) */}
      <GatewayWalletProfitGrid
        transactions={transactions}
        billingTransactions={billingTransactions}
        cardToCardPayments={cardToCardPayments}
        platformCharges={platformCharges}
        activeBranch={currentSheet}
        selectedDate={selectedDate}
        selectedYear={selectedYear}
        role={role}
        walletScope="SWIPE"
        onWalletsLoaded={setWalletBalances}
      />

      {/* Month & Year Filter Bar (Admin Only) vs Quick Date Presets (Staff & Team Lead) */}
      {role === 'admin' ? (
        <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Year Dropdown */}
              <div className="flex items-center space-x-1.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Year:
                </span>
                <select
                  aria-label="Filter by Year"
                  value={selectedYear}
                  onChange={(e) => {
                    setSelectedYear(e.target.value);
                    setSelectedDate('');
                    setDateRangePreset('all');
                  }}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                >
                  <option value="ALL">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
              </div>

              {/* Calendar Date Picker */}
              <div className="flex items-center space-x-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-1 shadow-sm">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center space-x-1">
                  <span>📅</span>
                  <span>Calendar Date:</span>
                </span>
                <input
                  type="date"
                  aria-label="Filter by Date"
                  value={selectedDate}
                  onChange={(e) => {
                    setSelectedDate(e.target.value);
                    setDateRangePreset(e.target.value ? 'custom' : 'all');
                  }}
                  className="text-xs font-semibold text-slate-800 focus:outline-none bg-transparent cursor-pointer"
                />
                {selectedDate && (
                  <button
                    onClick={() => {
                      setSelectedDate('');
                      setDateRangePreset('all');
                    }}
                    className="ml-1 text-[11px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded font-bold transition flex items-center space-x-0.5"
                    title="Clear calendar date filter"
                  >
                    <span>✕</span>
                    <span>Clear Date</span>
                  </button>
                )}
              </div>

              {/* Default Date Range Preset Buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'today', label: 'Today' },
                  { key: 'last7', label: 'Last 7 Days' },
                  { key: 'thisMonth', label: 'This Month' },
                  { key: 'last3Months', label: 'Last 3 Months' },
                  { key: 'all', label: 'All Dates' },
                ].map((btn) => {
                  const active =
                    btn.key === 'all'
                      ? dateRangePreset === 'all' && !selectedDate && selectedYear === 'ALL'
                      : dateRangePreset === btn.key && (btn.key === 'today' || !selectedDate);
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      onClick={() => applyDatePreset(btn.key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      {btn.label}
                    </button>
                  );
                })}
              </div>

              {(selectedYear !== 'ALL' || selectedDate || dateRangePreset !== 'all') && (
                <button
                  onClick={() => {
                    setSelectedDate('');
                    setSelectedYear('ALL');
                    setDateRangePreset('all');
                  }}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-bold flex items-center space-x-1 underline"
                >
                  <span>✕</span>
                  <span>Reset All Filters</span>
                </button>
              )}
            </div>

            {filteredTransactions.length > 0 && (
              <button
                onClick={handleDownloadCSV}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center space-x-1 bg-white hover:bg-indigo-50 border border-slate-300 px-3 py-1.5 rounded-lg transition shadow-sm"
              >
                <span>📥</span>
                <span>
                  Download{' '}
                  {selectedDate
                    ? selectedDate
                    : selectedYear !== 'ALL'
                      ? selectedYear
                      : dateRangePreset === 'last7'
                        ? 'Last 7 Days'
                        : dateRangePreset === 'thisMonth'
                          ? 'This Month'
                          : dateRangePreset === 'last3Months'
                            ? 'Last 3 Months'
                            : 'All'}{' '}
                  CSV
                </span>
              </button>
            )}
          </div>

          {/* Filter Summary Banner */}
          <div className="flex flex-wrap items-center justify-between text-xs text-slate-600 pt-2 border-t border-slate-200/70 gap-2">
            <div className="flex items-center space-x-2">
              {selectedDate ? (
                <>
                  <span className="font-semibold text-slate-800">
                    📅 Selected Calendar Day:
                  </span>
                  <span className="font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md flex items-center space-x-1.5">
                    <span>{selectedDate}</span>
                    <button
                      onClick={() => {
                        setSelectedDate('');
                        setDateRangePreset('all');
                      }}
                      className="text-indigo-900 hover:text-red-600 font-bold ml-1 text-sm leading-none"
                      title="Remove calendar date filter"
                    >
                      ×
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <span className="font-semibold text-slate-800">
                    📅{' '}
                    {dateRangePreset === 'last7'
                      ? 'Last 7 Days'
                      : dateRangePreset === 'thisMonth'
                        ? 'This Month'
                        : dateRangePreset === 'last3Months'
                          ? 'Last 3 Months'
                          : selectedYear !== 'ALL'
                            ? `${selectedYear} Year`
                            : 'All Dates'}{' '}
                    Ledger:
                  </span>
                </>
              )}
              <span className="font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                {monthStats.count} {monthStats.count === 1 ? 'Record' : 'Records'}
              </span>
              <span>• Volume: <strong>₹{monthStats.volume.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
              <span>• Net Profit: <strong className="text-emerald-600">₹{monthStats.profit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
            </div>
          </div>
        </div>
      ) : (
        /* Staff & Team Lead Calendar Date & Quick Preset Filter Bar */
        <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center space-x-1.5 bg-white border border-indigo-200 rounded-lg px-2.5 py-1 shadow-sm">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center space-x-1">
                  <span>📅</span>
                  <span>Calendar Date:</span>
                </span>
                <input
                  type="date"
                  aria-label="Filter by Date"
                  value={selectedDate}
                  onChange={(e) => {
                    const val = e.target.value || todayStr;
                    setSelectedDate(val);
                    setDateRangePreset(val === todayStr ? 'today' : 'custom');
                  }}
                  className="text-xs font-semibold text-slate-800 focus:outline-none bg-transparent cursor-pointer"
                />
                {selectedDate !== todayStr && (
                  <button
                    type="button"
                    onClick={() => applyDatePreset('today')}
                    className="ml-1 text-[11px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded font-bold transition cursor-pointer"
                    title="Jump to today's entries"
                  >
                    Today
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'today', label: 'Today' },
                  { key: 'last7', label: 'Last 7 Days' },
                  { key: 'thisMonth', label: 'This Month' },
                  { key: 'last3Months', label: 'Last 3 Months' },
                  { key: 'all', label: 'All' },
                ].map((btn) => {
                  const active =
                    btn.key === 'today'
                      ? selectedDate === todayStr
                      : dateRangePreset === btn.key && !selectedDate;
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      onClick={() => applyDatePreset(btn.key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                          : 'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100/70'
                      }`}
                    >
                      {btn.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {c2cStats.staffRows.slice(0, 4).map((sr) => (
                <span
                  key={sr.staff}
                  className="text-[11px] font-bold text-slate-700 bg-white border border-purple-200 px-2 py-0.5 rounded-md"
                >
                  {sr.staff} C2C: {sr.count} (₹{sr.volume.toLocaleString('en-IN')})
                </span>
              ))}
              {(role === 'team_lead' || role === 'staff') && filteredTransactions.length > 0 && (
                <button
                  onClick={handleDownloadCSV}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center space-x-1 bg-white hover:bg-indigo-100/80 border border-indigo-200/70 px-2.5 py-1 rounded-lg transition"
                >
                  <span>📥</span>
                  <span>Download CSV</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-indigo-100/80">
            <span className="font-bold text-indigo-900">
              {selectedDate === todayStr
                ? `Today's Ledger Entries (${selectedDate})`
                : selectedDate
                  ? `Ledger Entries (${selectedDate})`
                  : dateRangePreset === 'last7'
                    ? 'Last 7 Days Ledger Entries'
                    : dateRangePreset === 'thisMonth'
                      ? 'This Month Ledger Entries'
                      : dateRangePreset === 'last3Months'
                        ? 'Last 3 Months Ledger Entries'
                        : 'All Dates Ledger Entries'}
            </span>
            <span className="font-bold text-indigo-700 bg-white border border-indigo-200 px-2.5 py-0.5 rounded-md shadow-sm">
              {monthStats.count} {monthStats.count === 1 ? 'Record' : 'Records'}
            </span>
            <span className="text-slate-600">• Volume: <strong className="text-slate-900">₹{monthStats.volume.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
            {c2cStats.count > 0 && (
              <span
                className="font-bold text-purple-800 bg-purple-50 border border-purple-200 px-2.5 py-0.5 rounded-md shadow-2xs"
                title={c2cStats.staffRows.map((r) => `${r.staff}: ${r.count} (₹${r.volume.toLocaleString('en-IN')})`).join(' | ')}
              >
                C2C: {c2cStats.count} • ₹{c2cStats.volume.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Search Previous Customer Transactions by Phone Number */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
        <form onSubmit={handleCustomerHistorySearch} className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 flex-1 min-w-[240px]">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 whitespace-nowrap">
              🔍 Customer History:
            </span>
            <input
              type="text"
              aria-label="Search Customer Transactions by Phone"
              value={historyPhoneQuery}
              onChange={(e) => setHistoryPhoneQuery(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 15))}
              placeholder="Search previous customer transactions by phone number..."
              className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={historyLoading}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer disabled:opacity-50"
          >
            {historyLoading ? 'Searching...' : 'Search Number'}
          </button>
          {(historyResult || historyPhoneQuery || historyError) && (
            <button
              type="button"
              onClick={clearCustomerHistorySearch}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition cursor-pointer"
            >
              Clear
            </button>
          )}
        </form>

        {historyError && (
          <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {historyError}
          </div>
        )}

        {historyResult && (
          <div className="border-t border-slate-200 pt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-extrabold text-slate-900">
                  {historyResult.customer_name || 'Customer'}
                </span>
                {historyResult.customer_phone && (
                  <span className="font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                    {historyResult.customer_phone}
                  </span>
                )}
                <span className="text-slate-600">
                  • Swipes: <strong>{historyResult.previous_swipes_count || 0}</strong>
                  {' '}• Bills: <strong>{historyResult.previous_bills_count || 0}</strong>
                  {' '}• C2C: <strong>{historyResult.previous_c2c_count || 0}</strong>
                </span>
              </div>
            </div>

            {Array.isArray(historyResult.cards) && historyResult.cards.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase text-slate-500 mr-1">
                  Cards on File:
                </span>
                {historyResult.cards.map((card, cIdx) => (
                  <span
                    key={`${card.last_4}-${card.bank}-${cIdx}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-300"
                  >
                    <span>💳 {card.bank || 'BANK'}</span>
                    {card.network && <span className="text-slate-500">/ {card.network}</span>}
                    {card.variant && <span className="text-indigo-700">({card.variant})</span>}
                    <span className="font-mono text-slate-900">****{card.last_4}</span>
                  </span>
                ))}
              </div>
            )}

            {Array.isArray(historyResult.previous_transactions) && historyResult.previous_transactions.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-800 text-white uppercase text-[11px]">
                    <tr>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Type</th>
                      <th className="p-2.5">Staff / Branch</th>
                      <th className="p-2.5">Card Details</th>
                      <th className="p-2.5">Gateway</th>
                      <th className="p-2.5">Amount</th>
                      <th className="p-2.5">Customer Amt</th>
                      <th className="p-2.5">Cust Chrg (%)</th>
                      <th className="p-2.5">Method / Status</th>
                      {isAdmin && <th className="p-2.5">Profit (₹)</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyResult.previous_transactions.map((item, idx) => {
                      const cd = item.card_details || {};
                      return (
                        <tr key={`${item.record_type}-${item.id || idx}`} className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono whitespace-nowrap">{item.date || '—'}</td>
                          <td className="p-2.5 font-bold whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px]">
                              {item.record_label || item.record_type}
                            </span>
                          </td>
                          <td className="p-2.5">
                            <div className="font-semibold text-slate-800">{item.staff_name || '—'}</div>
                            <div className="text-[10px] text-slate-500">{item.branch || '—'}</div>
                          </td>
                          <td className="p-2.5">
                            <div className="font-semibold text-slate-800">
                              {cd.bank || '—'}
                              {cd.network ? ` / ${cd.network}` : ''}
                              {cd.last_4 ? ` • ****${cd.last_4}` : ''}
                            </div>
                            {cd.variant && (
                              <div className="text-[10px] text-indigo-700 font-medium">{cd.variant}</div>
                            )}
                            {cd.target_last_4 && (
                              <div className="text-[10px] text-purple-700 font-medium">
                                → {cd.target_bank || 'Target'} ****{cd.target_last_4}
                              </div>
                            )}
                            {Array.isArray(item.swipe_splits) && item.swipe_splits.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {item.swipe_splits.map((sw, sIdx) => (
                                  <span
                                    key={sw.id || sIdx}
                                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-50 text-purple-800 border border-purple-200"
                                  >
                                    {sw.bank_issuer || sw.gateway}{sw.card_last4 ? ` ****${sw.card_last4}` : ''}: ₹{Number(sw.amount || 0).toLocaleString('en-IN')}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5">
                            <span className="font-semibold">{item.gateway || '—'}</span>
                            {item.sub_gateway ? <span className="text-slate-500"> ({item.sub_gateway})</span> : ''}
                          </td>
                          <td className="p-2.5 font-mono font-bold text-slate-900">
                            ₹{Number(item.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-2.5 font-mono font-semibold text-blue-700">
                            {item.customer_amount && !isNaN(Number(item.customer_amount))
                              ? `₹${Number(item.customer_amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : item.customer_amount || '—'}
                          </td>
                          <td className="p-2.5">
                            {item.customer_charge_rate !== '' && item.customer_charge_rate !== undefined
                              ? `${item.customer_charge_rate}%`
                              : '—'}
                          </td>
                          <td className="p-2.5">
                            <div className="text-[11px] font-semibold text-slate-700">{item.payment_method || '—'}</div>
                            <div className="text-[10px] text-slate-500">{item.settlement_status || item.bill_status || '—'}</div>
                          </td>
                          {isAdmin && (
                            <td className="p-2.5 font-mono font-bold text-emerald-700">
                              ₹{Number(item.profit_made || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-xs text-slate-500 py-2">
                No previous transactions found for this customer number.
              </div>
            )}
          </div>
        )}
      </div>

      {(role === 'team_lead' || role === 'admin') && pendingSwipeBackdates.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-amber-950">
                Pending Backdated Entry Permission Requests ({pendingSwipeBackdates.length})
              </h4>
              <p className="text-xs text-amber-800">
                Approve or reject staff past-date entry requests for {currentSheet}.
              </p>
            </div>
            <button
              type="button"
              onClick={loadPendingBackdateApprovals}
              className="px-2.5 py-1 bg-white border border-amber-300 rounded-lg text-xs font-bold text-amber-900 cursor-pointer"
            >
              Refresh
            </button>
          </div>
          {backdateReviewError && (
            <div className="bg-rose-50 border border-rose-300 text-rose-700 text-xs font-bold rounded-lg px-3 py-2">
              {backdateReviewError}
            </div>
          )}
          <div className="space-y-2">
            {pendingSwipeBackdates.map((req) => (
              <div
                key={req.id}
                className="bg-white border border-amber-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="text-xs">
                  <span className="font-extrabold text-slate-900">{req.requested_by}</span>{' '}
                  <span className="text-slate-600">requested</span>{' '}
                  <span className="font-mono font-bold text-indigo-700">{req.entry_type}</span>{' '}
                  <span className="text-slate-600">for</span>{' '}
                  <span className="font-mono font-bold text-rose-700">{req.target_date}</span>
                  {req.reason && <span className="text-slate-500"> &bull; {req.reason}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={backdateBusyId === req.id}
                    onClick={() => handleInlineApproveBackdate(req.id)}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={backdateBusyId === req.id}
                    onClick={() => handleInlineRejectBackdate(req.id)}
                    className="px-3 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-md text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ledger Table View */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs sm:text-sm text-slate-600 mobile-compact-table">
          <thead className="bg-slate-900 text-white uppercase text-xs">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Staff</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Customer Amt</th>
              <th className="p-3">Gateway / Sub-Gateway</th>
              <th className="p-3">Principal</th>
              <th className="p-3 min-w-[120px] whitespace-nowrap">Cust Chrg (%)</th>
              <th className="p-3 min-w-[115px] whitespace-nowrap">Our Chrg (%)</th>
              {isAdmin && <th className="p-3 whitespace-nowrap">Profit (₹)</th>}
              <th className="p-3">Bank / Network</th>
              <th className="p-3">Payment Method</th>
              <th className="p-3">Card Verification</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredTransactions.length > 0 ? (
              filteredTransactions.map((tx, idx) => (
                <tr key={tx.id || idx} className="border-b border-slate-100 hover:bg-slate-50 transition text-xs">
                  <td className="p-3 whitespace-nowrap font-mono text-xs text-slate-600">
                    <div>{tx.date || '—'}</div>
                    {tx.created_at && (
                      <div
                        className="text-[10px] text-slate-400 font-sans mt-0.5"
                        title={`Created ${formatTimestampIST(tx.created_at)} IST`}
                      >
                        {formatTimestampIST(tx.created_at, { timeOnly: true })}
                      </div>
                    )}
                  </td>
                  <td className="p-3 font-bold text-slate-800">{tx.client_name || '—'}</td>
                  <td className="p-3 font-medium text-slate-800">{tx.customer_name || '—'}</td>
                  <td className="p-3 font-mono font-semibold text-blue-600">
                    <div>
                      {tx.source_id
                        ? isNaN(Number(tx.source_id))
                          ? tx.source_id
                          : `₹${Number(tx.source_id).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : '—'}
                    </div>
                    {Array.isArray(tx.payout_splits) && tx.payout_splits.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1 font-sans">
                        {tx.payout_splits.map((sp, sIdx) => (
                          <span
                            key={sIdx}
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200"
                          >
                            {sp.gateway}: ₹{Number(sp.amount || 0).toLocaleString('en-IN')}
                          </span>
                        ))}
                      </div>
                    )}
                    {Number(tx.pending_customer_payout || 0) > 0.01 ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-sans">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
                          ⏳ Pending: ₹{Number(tx.pending_customer_payout).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                        <button
                          type="button"
                          onClick={() => openPendingPayModal(tx)}
                          className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition cursor-pointer"
                        >
                          💸 Pay Pending
                        </button>
                      </div>
                    ) : Array.isArray(tx.payout_splits) && tx.payout_splits.length > 0 ? (
                      <span className="inline-flex items-center mt-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 font-sans">
                        ✅ Paid Full
                      </span>
                    ) : null}
                  </td>
                  <td className="p-3">
                    {Array.isArray(tx.swipe_splits) && tx.swipe_splits.length > 0 ? (() => {
                      const swipedTotal = tx.swipe_splits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
                      const remSwipe = Math.max(0, Number((Number(tx.amount || 0) - swipedTotal).toFixed(2)));
                      return (
                        <div className="space-y-1">
                          <div className="flex flex-wrap gap-1">
                            {tx.swipe_splits.map((sw, swIdx) => (
                              <span
                                key={sw.id || swIdx}
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200"
                              >
                                {sw.gateway}{sw.sub_gateway ? ` (${sw.sub_gateway})` : ''}{sw.card_last4 ? ` • ${sw.bank_issuer || ''} [${sw.card_last4}]` : ''}: ₹{Number(sw.amount || 0).toLocaleString('en-IN')}
                              </span>
                            ))}
                          </div>
                          {remSwipe > 0.01 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
                                ⏳ Left: ₹{remSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                              <button
                                type="button"
                                onClick={() => openSwipeMoreModal(tx)}
                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-purple-600 hover:bg-purple-700 text-white shadow-2xs transition cursor-pointer"
                              >
                                💳 + Add Swipe
                              </button>
                            </div>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              ✓ Fully Swiped
                            </span>
                          )}
                        </div>
                      );
                    })() : (
                      <>
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200">
                          {tx.payment_mode || tx.transaction_type || '—'}
                        </span>
                        {tx.sub_gateway && (
                          <span className="ml-1 inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {tx.sub_gateway}
                          </span>
                        )}
                      </>
                    )}
                    {isAdmin && Number(tx.platform_charge || 0) > 0 && (
                      <span className="block text-[10px] text-rose-600 font-semibold mt-0.5">
                        -₹{Number(tx.platform_charge).toFixed(2)} chrg
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-bold text-slate-900">
                    ₹{Number(tx.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="p-3">{tx.rate !== undefined && tx.rate !== null && tx.rate !== '' ? `${tx.rate}%` : '—'}</td>
                  <td className="p-3">{tx.original_charges !== undefined && tx.original_charges !== null && tx.original_charges !== '' ? `${tx.original_charges}%` : '—'}</td>
                  {isAdmin && (
                    <td className="p-3 font-bold text-emerald-600">
                      ₹{Number(tx.profit_made || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  )}
                  <td className="p-3">
                    <span className="font-semibold text-slate-800">{tx.bank_issuer || '—'}</span>
                    {tx.network ? <span className="text-slate-400"> / {tx.network}</span> : ''}
                  </td>
                  <td className="p-3">{tx.payout_dest || '—'}</td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => handleToggleVerification(tx)}
                      className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                        tx.is_verified
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                      }`}
                      title="Click to toggle card verification status"
                    >
                      <span>{tx.is_verified ? '✓' : '⚠️'}</span>
                      <span>{tx.is_verified ? 'Verified' : 'Unchecked'}</span>
                    </button>
                    {(() => {
                      const st = String(tx.settlement_status || 'SETTLED').toUpperCase();
                      const isRev = ['FAILED', 'REVERSED', 'CHARGEBACK'].includes(st);
                      return (
                        <button
                          type="button"
                          onClick={() => handleToggleSettlement(tx)}
                          className={`mt-1 block px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                            isRev
                              ? 'bg-rose-50 text-rose-700 border-rose-300'
                              : st === 'PENDING'
                              ? 'bg-amber-50 text-amber-700 border-amber-300'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                          title="Click to toggle Settled / Reversed status"
                        >
                          {isRev ? `↩ ${st}` : st}
                        </button>
                      );
                    })()}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(tx)}
                      className="inline-flex items-center space-x-1 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 font-semibold px-2.5 py-1 rounded transition text-xs border border-transparent hover:border-indigo-200 cursor-pointer"
                      title="Edit Credit Swipe Entry"
                    >
                      <span>✏️</span>
                      <span>Edit</span>
                    </button>
                    <button
                      onClick={() => handleDeleteTransaction(tx.id)}
                      className="inline-flex items-center space-x-1 text-red-600 hover:text-red-800 hover:bg-red-50 font-semibold px-2.5 py-1 rounded transition text-xs border border-transparent hover:border-red-200 cursor-pointer"
                      title="Delete Entry"
                    >
                      <span>🗑️</span>
                      <span>Delete</span>
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={isAdmin ? 13 : 12} className="text-center py-12 text-slate-400">
                  <p className="font-semibold text-slate-600">
                    No ledger entries found for {selectedDate ? selectedDate : `${selectedYear !== 'ALL' ? selectedYear + ' ' : ''}${currentSheet}`}.
                  </p>
                  <p className="text-xs mt-1">
                    {selectedDate || selectedYear !== 'ALL'
                      ? 'No entries match this calendar date or year filter.'
                      : `Click "+ Add New ${currentSheet} Ledger Entry" to start recording data.`}
                  </p>
                  {isAdmin && (selectedDate || selectedYear !== 'ALL') && (
                    <button
                      onClick={() => {
                        setSelectedDate('');
                        setSelectedYear('ALL');
                      }}
                      className="mt-3 inline-flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold transition"
                    >
                      <span>✕</span>
                      <span>Clear All Filters (Show All {currentSheet} Records)</span>
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden my-auto border border-slate-200">
            {/* Modal Header: Permanently pinned at top */}
            <div className="bg-indigo-900 text-white px-6 py-3.5 flex justify-between items-center shrink-0 border-b border-indigo-950">
              <h4 className="text-lg font-bold flex items-center space-x-2">
                <span>
                  {editingTx ? `✏️ Edit Swipe Entry #${editingTx.id} (${currentSheet})` : `💳 New Swipe Entry (${currentSheet})`}
                </span>
              </h4>
              <button
                type="button"
                onClick={handleCloseModal}
                className="text-indigo-200 hover:text-white font-bold text-2xl leading-none p-1 rounded-lg hover:bg-white/10 transition"
                title="Close"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleAddTransaction} className="flex flex-col min-h-0 flex-1 overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Staff / Employee Selection */}
                <div>
                  <label htmlFor="swipeStaffSelect" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Staff / Employee ({currentSheet}) *
                  </label>
                  {branchStaffOptions.length > 0 ? (
                    <select
                      id="swipeStaffSelect"
                      aria-label="Staff / Employee"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-indigo-500 font-bold text-slate-800"
                      required
                    >
                      {branchStaffOptions.map((staff) => (
                        <option key={staff} value={staff}>{staff}</option>
                      ))}
                    </select>
                  ) : (
                    <div>
                      <input
                        type="text"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder={`Enter staff name for ${currentSheet}`}
                        className="w-full px-3 py-2 border border-amber-300 rounded-lg text-sm bg-amber-50/40 focus:ring-2 focus:ring-indigo-500 font-medium"
                        required
                      />
                      <p className="text-[11px] text-amber-700 mt-1">
                        No staff registered for {currentSheet} yet. Enter name above or create accounts in <strong>Staff Manager</strong>.
                      </p>
                    </div>
                  )}
                </div>

                {/* Fixed Today's Transaction Date (Editable by Admin when editing) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold uppercase text-slate-600">
                      Transaction Date *{' '}
                      <span className="text-[10px] text-indigo-600 font-bold">
                        {(editingTx && isAdmin) || unlockBackdate ? '(Editable)' : '(Fixed: Today)'}
                      </span>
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
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    disabled={!(editingTx && isAdmin) && !unlockBackdate}
                    readOnly={!(editingTx && isAdmin) && !unlockBackdate}
                    className={`w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold ${
                      (editingTx && isAdmin) || unlockBackdate
                        ? 'bg-white text-slate-800'
                        : 'bg-slate-100 text-slate-600 cursor-not-allowed'
                    }`}
                    required
                  />
                </div>
                <BackdatePermissionBanner
                  targetDate={entryDate}
                  entryType="SWIPE"
                  branch={currentSheet}
                  role={role}
                  summary={`Credit Swipe ₹${principalAmount || 0} (${customerName || 'Customer'})`}
                  onApprovalReady={setBackdateApprovalId}
                  onTeamLeadReasonChange={setTeamLeadBackdateReason}
                  onRequestSent={handleBackdateRequestSent}
                />

                {/* PRIORITY ROW: Customer Mobile Number & Customer Full Name */}
                <div className="md:col-span-2 bg-indigo-50/50 border border-indigo-200/80 rounded-xl p-3.5 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase text-indigo-950 mb-1">
                        Customer Mobile Number *
                      </label>
                      <input
                        type="tel"
                        maxLength={10}
                        inputMode="numeric"
                        pattern="[0-9]{10}"
                        value={customerPhone}
                        onChange={(e) => handlePhoneChange(e.target.value)}
                        placeholder="e.g. 9876543210 (10 digits)"
                        className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 bg-white"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-indigo-950 mb-1">
                        Customer Full Name *
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Rajesh Kumar"
                        className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 font-medium bg-white"
                        required
                      />
                    </div>
                  </div>

                  {/* Customer Auto-Lookup Status (Instant Swipe Allowed for New Customers - No Approval Needed) */}
                  {lookupFeedback && (
                    <div>
                      {lookupFeedback.found ? (
                        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between">
                          <span className="flex items-center space-x-1.5">
                            <span>✓</span>
                            <span>
                              Existing Customer {lookupFeedback.name ? `(${lookupFeedback.name})` : ''} &bull; {lookupFeedback.swipes} previous swipe{lookupFeedback.swipes !== 1 ? 's' : ''}, {lookupFeedback.bills} previous bill{lookupFeedback.bills !== 1 ? 's' : ''}
                            </span>
                          </span>
                          <div className="flex items-center space-x-2">
                            <span className="text-[10px] bg-emerald-200 text-emerald-900 font-bold px-2 py-0.5 rounded-full">
                              Details Auto-Filled
                            </span>
                            <button
                              type="button"
                              onClick={handleClearCustomer}
                              className="text-[11px] text-red-600 hover:text-red-800 font-bold underline px-1"
                              title="Clear all auto-filled customer details"
                            >
                              ✕ Clear
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-sky-50 border border-sky-300 text-sky-900 px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between">
                          <span className="flex items-center space-x-1.5">
                            <span>✓</span>
                            <span>
                              New Customer — Instant swipe permitted. No permission or approval required from Team Lead.
                            </span>
                          </span>
                          <div className="flex items-center space-x-2">
                            <span className="text-[10px] bg-sky-200 text-sky-900 font-bold px-2 py-0.5 rounded-full">
                              Ready to Swipe
                            </span>
                            <button
                              type="button"
                              onClick={handleClearCustomer}
                              className="text-[11px] text-slate-500 hover:text-red-700 font-semibold px-1"
                              title="Clear fields"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Principal Amount & Enlarged Copiable Customer Amount Box */}
                <div className="flex flex-col justify-between">
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Principal Amount (₹) <span className="text-rose-600 font-black">*</span>
                  </label>
                  <AmountInput
                    value={principalAmount}
                    onChange={(val) => {
                      setPrincipalAmount(val);
                      setMcAutoPrincipal(false);
                    }}
                    disabled={Boolean(savedSwipeTxId)}
                    placeholder="e.g. 99999"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-base font-bold focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-600"
                    required
                  />
                  <p className="text-[11px] text-slate-400 mt-1">Total card swipe amount to process.</p>
                </div>

                {/* Enlarged & Copiable Customer Amount Box */}
                <div className="bg-gradient-to-br from-blue-50 to-indigo-50/70 border-2 border-blue-400 rounded-xl p-3 shadow-sm flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-black uppercase text-blue-900 tracking-wider">
                      Customer Amount (Auto)
                    </label>
                    <button
                      type="button"
                      onClick={handleCopyCustomerAmount}
                      className={`inline-flex items-center space-x-1 px-3 py-1 rounded-lg text-xs font-black shadow-sm transition active:scale-95 ${
                        copiedAmount
                          ? 'bg-emerald-600 text-white'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                      title="Copy customer payout amount to paste into UPI/banking app"
                    >
                      <span>{copiedAmount ? '✓' : '📋'}</span>
                      <span>{copiedAmount ? 'Copied!' : 'Copy Amount'}</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      value={customerAmount ? `₹ ${customerAmount}` : ''}
                      placeholder="Enter Customer Charges %"
                      readOnly
                      onClick={(e) => {
                        if (!customerAmount) return;
                        e.target.select();
                        handleCopyCustomerAmount();
                      }}
                      className="w-full px-3 py-2 bg-white border border-blue-300 text-blue-900 font-black rounded-lg text-2xl tracking-tight font-mono cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-inner placeholder:text-sm placeholder:font-semibold placeholder:text-slate-400"
                      title="Click to copy amount"
                    />
                  </div>
                  <p className="text-[10px] text-blue-700 font-semibold mt-1">
                    Net payout to customer. Click &quot;Copy Amount&quot; to paste anywhere.
                  </p>
                </div>

                {cardMode !== 'multiple' && (
                  <>
                    <div className={isAdmin ? 'min-w-[190px]' : 'md:col-span-2 min-w-[210px]'}>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1 whitespace-nowrap">
                        Customer Charges (%) <span className="text-rose-600 font-black">*</span>
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={customerChargesRate}
                        onChange={(e) => setCustomerChargesRate(e.target.value)}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="e.g. 1.50"
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-base font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        required
                      />
                    </div>

                    {isAdmin && (
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          Our / Original Charges (%)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={originalChargesRate}
                          onChange={(e) => setOriginalChargesRate(e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          placeholder="e.g. 0.80"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          required
                        />
                      </div>
                    )}

                    <div>
                      <label htmlFor="swipeGatewaySelect" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Gateway <span className="text-rose-600 font-black">*</span>
                      </label>
                      <select
                        id="swipeGatewaySelect"
                        aria-label="Gateway"
                        value={paymentMode}
                        onChange={(e) => setPaymentMode(e.target.value)}
                        disabled={Boolean(savedSwipeTxId)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-600"
                        required
                      >
                        {platformOptions.map((opt) => {
                          const match = (platformCharges || []).find(
                            (p) => String(p.name).trim().toUpperCase() === String(opt).trim().toUpperCase()
                          );
                          const feeText = match
                            ? match.charge_type === 'percent'
                              ? ` (${match.charge_value}%)`
                              : Number(match.charge_value) > 0
                                ? ` (₹${Number(match.charge_value).toFixed(2)} IMPS)`
                                : ''
                            : '';
                          return (
                            <option key={opt} value={opt}>
                              {opt}{feeText}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="swipeSubGatewaySelect" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Sub-Gateway {subGatewayOptions.length > 0 && <span className="text-rose-600 font-black">*</span>}
                      </label>
                      <select
                        id="swipeSubGatewaySelect"
                        aria-label="Sub-Gateway"
                        value={subGateway}
                        onChange={(e) => setSubGateway(e.target.value)}
                        disabled={Boolean(savedSwipeTxId) || subGatewayOptions.length === 0}
                        required={subGatewayOptions.length > 0}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                      >
                        {subGatewayOptions.length > 0 ? (
                          subGatewayOptions.map((sub) => (
                            <option key={sub.name} value={sub.name}>
                              {sub.name} ({Number(sub.charge_percent).toFixed(2)}%)
                            </option>
                          ))
                        ) : (
                          <option value="">No sub-gateways for {paymentMode}</option>
                        )}
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {subGatewayOptions.length > 0
                          ? 'Selecting a sub-gateway auto-fills Our Charges (%).'
                          : `Sub-options available under ${paymentMode}.`}
                      </p>
                    </div>
                  </>
                )}

                {isAdmin && (
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold uppercase text-emerald-600 mb-1">
                      Profit Made (Auto - Net Profit)
                    </label>
                    <input
                      type="text"
                      value={`₹ ${profitMade}`}
                      readOnly
                      className="w-full px-3 py-2 border border-emerald-200 bg-emerald-50 text-emerald-700 font-bold rounded-lg text-sm"
                    />
                    {parseFloat(deductedCharge) > 0 ? (
                      <p className="text-[11px] text-rose-600 font-medium mt-1">
                        Gross ₹{grossProfit} − {paymentMode} fee ₹{deductedCharge} = Net ₹{profitMade}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400 mt-1">
                        Gross Spread P&amp;L after gateway deduction.
                      </p>
                    )}
                  </div>
                )}

                {/* Card Details Section (Single Card default vs Multiple Cards) placed directly above Swipe Type & Save to Wallet */}
                <div className="md:col-span-2 bg-indigo-50/40 border border-indigo-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="block text-xs font-extrabold uppercase tracking-wider text-indigo-950">
                        Card Details
                      </span>
                      <p className="text-[11px] text-slate-500">
                        Use Single Card (default) or Multiple Cards to swipe across different cards for one combined payout.
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-indigo-300 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (!editingTx && savedSwipeTxId) return;
                          setCardMode('single');
                          setMcError('');
                          setEditingSplitIdx(null);
                        }}
                        disabled={!editingTx && Boolean(savedSwipeTxId)}
                        className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                          cardMode === 'single'
                            ? 'bg-indigo-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-100'
                        } disabled:opacity-60`}
                      >
                        💳 Single Card
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!editingTx && savedSwipeTxId) return;
                          setCardMode('multiple');
                          setSwipeMode('partial');
                          setMcError('');
                          setEditingSplitIdx(null);
                          const targetGw = mcGateway || paymentMode || 'N1 PAY';
                          if (!mcGateway) setMcGateway(targetGw);
                          if (!mcSubGateway) {
                            const gwObj = (platformCharges || []).find(
                              (p) => String(p.name).trim().toUpperCase() === String(targetGw).trim().toUpperCase()
                            );
                            if (gwObj && Array.isArray(gwObj.sub_gateways) && gwObj.sub_gateways.length > 0) {
                              setMcSubGateway(gwObj.sub_gateways[0].name);
                            }
                          }
                        }}
                        disabled={!editingTx && Boolean(savedSwipeTxId)}
                        className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                          cardMode === 'multiple'
                            ? 'bg-purple-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-100'
                        } disabled:opacity-60`}
                      >
                        🗂️ Multiple Cards
                      </button>
                    </div>
                  </div>

                  {cardMode === 'single' ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 items-start">
                        <div>
                          <label htmlFor="swipeCardLast4Input" className="block text-xs font-bold uppercase text-indigo-950 mb-1">
                            Card Last 4 Digits *
                          </label>
                          <input
                            id="swipeCardLast4Input"
                            ref={last4InputRef}
                            type="text"
                            maxLength={4}
                            value={last4Digits}
                            onChange={(e) => handleLast4Change(e.target.value)}
                            placeholder="e.g. 4567"
                            className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm font-mono font-bold focus:ring-2 focus:ring-indigo-500 bg-white"
                            required
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label htmlFor="swipeBankIssuerSelect" className="block text-xs font-bold uppercase text-indigo-950 mb-1">
                            Bank Issuer *
                          </label>
                          <BankSelectWithAdd
                            id="swipeBankIssuerSelect"
                            ariaLabel="Bank Issuer"
                            value={bankIssuer}
                            onChange={handleBankIssuerChange}
                            banks={banks}
                            onBankAdded={onBankAdded}
                            placeholder="-- Select Bank --"
                            extraOptions={
                              !editingTx && (last4Digits || knownCustomerCards.length > 0 || isAddingNewCard)
                                ? [{ value: '__ADD_NEW_CARD__', label: '+ Add New Card' }]
                                : []
                            }
                            selectClassName={`w-full px-3 py-2 border rounded-lg text-sm bg-white focus:ring-2 font-semibold ${
                              bankIssuerError
                                ? 'border-red-500 text-red-700 focus:ring-red-400'
                                : 'border-indigo-200 focus:ring-indigo-500'
                            }`}
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Network</label>
                          <select
                            value={network}
                            onChange={(e) => setNetwork(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-indigo-500 font-medium"
                          >
                            <option value="RUPAY">RUPAY</option>
                            <option value="VISA">VISA</option>
                            <option value="MASTER">MASTER</option>
                            <option value="AMEX">AMEX</option>
                            <option value="DINERS">DINERS</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">Card Variant</label>
                          <input
                            type="text"
                            value={cardVariant}
                            onChange={(e) => setCardVariant(e.target.value)}
                            placeholder="e.g. SIMPLESAVE / MILLENNIA / CORAL"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>

                      {last4Digits && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={handleUseNewCardForCustomer}
                            className="text-xs font-bold text-indigo-700 bg-indigo-100 hover:bg-indigo-200 px-3 py-1 rounded-lg cursor-pointer"
                            title="Clear last 4 digits and bank issuer to add another card for this customer"
                          >
                            + New Card
                          </button>
                        </div>
                      )}

                      {bankIssuerError && (
                        <div
                          role="alert"
                          className="bg-red-50 border border-red-300 text-red-700 px-3 py-2 rounded-lg text-xs font-bold"
                        >
                          ⚠️ {bankIssuerError}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="bg-white border border-purple-200 rounded-xl p-3.5 space-y-3">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                          <div className="text-[10px] font-bold uppercase text-slate-500">Total Principal</div>
                          <div className="text-sm font-black text-slate-900">
                            ₹{(parseFloat(principalAmount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                          <div className="text-[10px] font-bold uppercase text-emerald-700">Added Across Cards</div>
                          <div className="text-sm font-black text-emerald-800">
                            ₹{totalSwipedInSplits.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                        <div className={`border rounded-lg p-2 ${remainingMultipleSwipe > 0.01 ? 'bg-purple-50 border-purple-200' : 'bg-emerald-50 border-emerald-300'}`}>
                          <div className={`text-[10px] font-bold uppercase ${remainingMultipleSwipe > 0.01 ? 'text-purple-700' : 'text-emerald-700'}`}>
                            Remaining
                          </div>
                          <div className={`text-sm font-black ${remainingMultipleSwipe > 0.01 ? 'text-purple-900' : 'text-emerald-800'}`}>
                            ₹{remainingMultipleSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                      </div>

                      {mcError && (
                        <div className="bg-red-50 border border-red-300 text-red-700 px-3 py-2 rounded-lg text-xs font-bold">
                          ⚠️ {mcError}
                        </div>
                      )}

                      {(editingTx || !canUnlockCustomerPayout) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-start bg-purple-50/50 border border-purple-100 rounded-xl p-3">
                          <div>
                            <label htmlFor="multiCardLast4Input" className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                              Card Last 4 Digits <span className="text-rose-600 font-black">*</span>
                            </label>
                            <input
                              id="multiCardLast4Input"
                              aria-label="Multi Card Last 4 Digits"
                              type="text"
                              maxLength={4}
                              value={mcLast4}
                              onChange={(e) => setMcLast4(String(e.target.value || '').replace(/\D/g, '').slice(0, 4))}
                              placeholder="e.g. 4567"
                              className="w-full px-2.5 py-2 border border-indigo-200 rounded-lg text-xs font-mono font-bold bg-white"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label htmlFor="multiCardBankSelect" className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                              Bank Issuer <span className="text-rose-600 font-black">*</span>
                            </label>
                            <BankSelectWithAdd
                              id="multiCardBankSelect"
                              ariaLabel="Multi Card Bank Issuer"
                              value={mcBank}
                              onChange={setMcBank}
                              banks={banks}
                              onBankAdded={onBankAdded}
                              selectClassName="w-full px-2.5 py-2 border border-indigo-200 rounded-lg text-xs font-bold bg-white"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                              Network / Variant
                            </label>
                            <div className="flex gap-1">
                              <select
                                aria-label="Multi Card Network"
                                value={mcNetwork}
                                onChange={(e) => setMcNetwork(e.target.value)}
                                className="w-1/2 px-1.5 py-2 border border-slate-300 rounded-lg text-[11px] font-semibold bg-white"
                              >
                                <option value="RUPAY">RUPAY</option>
                                <option value="VISA">VISA</option>
                                <option value="MASTER">MASTER</option>
                                <option value="AMEX">AMEX</option>
                                <option value="DINERS">DINERS</option>
                              </select>
                              <input
                                type="text"
                                aria-label="Multi Card Variant"
                                value={mcVariant}
                                onChange={(e) => setMcVariant(e.target.value)}
                                placeholder="Variant"
                                className="w-1/2 px-2 py-2 border border-slate-300 rounded-lg text-[11px] bg-white"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                              Gateway <span className="text-rose-600 font-black">*</span>
                            </label>
                            <select
                              aria-label="Multi Card Gateway"
                              value={mcGateway}
                              onChange={(e) => {
                                const nextGw = e.target.value;
                                setMcGateway(nextGw);
                                const gwObj = (platformCharges || []).find(
                                  (p) => String(p.name).trim().toUpperCase() === String(nextGw).trim().toUpperCase()
                                );
                                setMcSubGateway(
                                  gwObj && Array.isArray(gwObj.sub_gateways) && gwObj.sub_gateways.length > 0
                                    ? gwObj.sub_gateways[0].name
                                    : ''
                                );
                              }}
                              className="w-full px-2 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                            >
                              {platformOptions.map((gw) => (
                                <option key={gw} value={gw}>{gw}</option>
                              ))}
                            </select>
                          </div>

                          <div className="lg:col-span-2">
                            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                              Sub-Gateway <span className="text-rose-600 font-black">*</span>
                            </label>
                            {(() => {
                              const gwObj = (platformCharges || []).find(
                                (p) => String(p.name).trim().toUpperCase() === String(mcGateway).trim().toUpperCase()
                              );
                              const subs = gwObj && Array.isArray(gwObj.sub_gateways) ? gwObj.sub_gateways : [];
                              return (
                                <select
                                  aria-label="Multi Card Sub-Gateway"
                                  value={mcSubGateway}
                                  onChange={(e) => setMcSubGateway(e.target.value)}
                                  disabled={subs.length === 0}
                                  className="w-full px-2 py-2 border border-slate-300 rounded-lg text-xs font-semibold bg-white disabled:bg-slate-100"
                                >
                                  {subs.length > 0 ? (
                                    subs.map((sg) => (
                                      <option key={sg.name} value={sg.name}>
                                        {sg.name} ({sg.charge_percent}%)
                                      </option>
                                    ))
                                  ) : (
                                    <option value="">Default Rate</option>
                                  )}
                                </select>
                              );
                            })()}
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                              Cust Chrg (%) <span className="text-rose-600 font-black">*</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              aria-label="Multi Card Cust Chrg (%)"
                              value={mcCustRate}
                              onChange={(e) => setMcCustRate(e.target.value)}
                              onWheel={(e) => e.currentTarget.blur()}
                              placeholder="e.g. 2.00"
                              className="w-full px-2.5 py-2 border border-indigo-200 rounded-lg text-xs font-bold bg-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-[10px] font-bold uppercase text-slate-600">
                                Swipe Amt (₹) *
                              </label>
                              {remainingMultipleSwipe > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setMcAmount(String(remainingMultipleSwipe))}
                                  className="text-[10px] font-bold text-purple-700 hover:underline cursor-pointer"
                                >
                                  Fill
                                </button>
                              )}
                            </div>
                            <AmountInput
                              ariaLabel="Multi Card Swipe Amount"
                              value={mcAmount}
                              onChange={(val) => {
                                setMcAmount(val);
                                setMcError('');
                              }}
                              placeholder="e.g. 30000"
                              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={handleAddMultiCard}
                            className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-extrabold transition cursor-pointer"
                          >
                            + Add Card
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Swipe Execution Mode (Single Swipe vs Multiple Swipes) + Save & Pause Buttons */}
                <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        Swipe Type &amp; Save to Wallet
                      </span>
                      <p className="text-[11px] text-slate-500">
                        {cardMode === 'multiple'
                          ? 'Multiple Cards enabled — swipes across cards are summed for one single customer payout.'
                          : 'Choose Single Swipe or Multiple Swipes (same card limit split into smaller swipes).'}
                      </p>
                    </div>
                    {cardMode === 'single' && (
                      <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (!editingTx && savedSwipeTxId) return;
                            setSwipeMode('full');
                            setSwipeSplitError('');
                            setEditingSplitIdx(null);
                          }}
                          disabled={!editingTx && Boolean(savedSwipeTxId)}
                          className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                            swipeMode === 'full'
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'text-slate-600 hover:bg-slate-100'
                          } disabled:opacity-60`}
                        >
                          💳 Single Swipe
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!editingTx && canUnlockCustomerPayout) return;
                            setSwipeMode('partial');
                            setSwipeSplitError('');
                            if (!swipeSplitGateway) setSwipeSplitGateway(paymentMode || 'BANKPAY');
                          }}
                          disabled={!editingTx && Boolean(canUnlockCustomerPayout)}
                          className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                            swipeMode === 'partial'
                              ? 'bg-purple-600 text-white shadow-2xs'
                              : 'text-slate-600 hover:bg-slate-100'
                          } disabled:opacity-60`}
                        >
                          🔁 Multiple Swipes
                        </button>
                      </div>
                    )}
                  </div>

                  {usesSwipeSplits && (
                    <div className="bg-white border border-purple-200 rounded-xl p-3.5 space-y-3">
                      {cardMode === 'single' && (
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                            <div className="text-[10px] font-bold uppercase text-slate-500">Principal Limit</div>
                            <div className="text-sm font-black text-slate-900">
                              ₹{(parseFloat(principalAmount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                          </div>
                          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                            <div className="text-[10px] font-bold uppercase text-emerald-700">Swiped So Far</div>
                            <div className="text-sm font-black text-emerald-800">
                              ₹{totalSwipedInSplits.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                          </div>
                          <div className={`border rounded-lg p-2 ${remainingMultipleSwipe > 0.01 ? 'bg-purple-50 border-purple-200' : 'bg-emerald-50 border-emerald-300'}`}>
                            <div className={`text-[10px] font-bold uppercase ${remainingMultipleSwipe > 0.01 ? 'text-purple-700' : 'text-emerald-700'}`}>
                              Remaining Limit
                            </div>
                            <div className={`text-sm font-black ${remainingMultipleSwipe > 0.01 ? 'text-purple-900' : 'text-emerald-800'}`}>
                              ₹{remainingMultipleSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                          </div>
                        </div>
                      )}

                      {swipeSplitError && (
                        <div className="bg-red-50 border border-red-300 text-red-700 px-3 py-2 rounded-lg text-xs font-bold">
                          ⚠️ {swipeSplitError}
                        </div>
                      )}

                      {cardMode === 'single' && (editingTx || !canUnlockCustomerPayout) && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                              Split Gateway
                            </label>
                            <select
                              aria-label="Multiple Swipe Split Gateway"
                              value={swipeSplitGateway}
                              onChange={(e) => {
                                const nextGw = e.target.value;
                                setSwipeSplitGateway(nextGw);
                                const gwObj = (platformCharges || []).find(
                                  (p) => String(p.name).trim().toUpperCase() === String(nextGw).trim().toUpperCase()
                                );
                                setSwipeSplitSubGateway(
                                  gwObj && Array.isArray(gwObj.sub_gateways) && gwObj.sub_gateways.length > 0
                                    ? gwObj.sub_gateways[0].name
                                    : ''
                                );
                              }}
                              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                            >
                              {platformOptions.map((gw) => (
                                <option key={gw} value={gw}>{gw}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-[10px] font-bold uppercase text-slate-600">
                                Swipe Split Amount (₹)
                              </label>
                              {remainingMultipleSwipe > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setSwipeDraftAmount(String(remainingMultipleSwipe))}
                                  className="text-[10px] font-bold text-purple-700 hover:underline cursor-pointer"
                                >
                                  Fill ₹{remainingMultipleSwipe.toLocaleString('en-IN')}
                                </button>
                              )}
                            </div>
                            <AmountInput
                              ariaLabel="Multiple Swipe Split Amount"
                              value={swipeDraftAmount}
                              onChange={(val) => {
                                setSwipeDraftAmount(val);
                                setSwipeSplitError('');
                              }}
                              placeholder="e.g. 50000"
                              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={handleAddMultipleSwipeSplit}
                            className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-extrabold transition cursor-pointer"
                          >
                            + Add Split
                          </button>
                        </div>
                      )}

                      {swipeSplits.length > 0 && (
                        <div className="space-y-1.5">
                          {swipeSplits.map((sw, idx) => (
                            <div
                              key={sw.id || idx}
                              className="bg-purple-50 border border-purple-200 px-3 py-2 rounded-lg text-xs"
                            >
                              {editingSplitIdx === idx ? (
                                <div className="flex flex-wrap items-end gap-2">
                                  {(cardMode === 'multiple' || sw.card_last4) && (
                                    <>
                                      <input
                                        type="text"
                                        maxLength={4}
                                        aria-label="Edit Split Card Last 4"
                                        value={editSplitLast4}
                                        onChange={(e) => setEditSplitLast4(String(e.target.value || '').replace(/\D/g, '').slice(0, 4))}
                                        placeholder="Last 4"
                                        className="w-16 px-2 py-1 border border-slate-300 rounded text-xs font-mono font-bold bg-white"
                                      />
                                      <div className="min-w-[160px]">
                                        <BankSelectWithAdd
                                          ariaLabel="Edit Split Bank"
                                          value={editSplitBank}
                                          onChange={setEditSplitBank}
                                          banks={banks}
                                          onBankAdded={onBankAdded}
                                          selectClassName="px-2 py-1 border border-slate-300 rounded text-xs font-bold bg-white"
                                        />
                                      </div>
                                      <input
                                        type="text"
                                        aria-label="Edit Split Card Variant"
                                        value={editSplitVariant}
                                        onChange={(e) => setEditSplitVariant(e.target.value)}
                                        placeholder="Variant"
                                        className="w-24 px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                                      />
                                    </>
                                  )}
                                  <select
                                    aria-label="Edit Split Gateway"
                                    value={editSplitGateway}
                                    onChange={(e) => {
                                      const nextGw = e.target.value;
                                      setEditSplitGateway(nextGw);
                                      const gwObj = (platformCharges || []).find(
                                        (p) => String(p.name).trim().toUpperCase() === String(nextGw).trim().toUpperCase()
                                      );
                                      setEditSplitSubGateway(
                                        gwObj && Array.isArray(gwObj.sub_gateways) && gwObj.sub_gateways.length > 0
                                          ? gwObj.sub_gateways[0].name
                                          : ''
                                      );
                                    }}
                                    className="px-2 py-1 border border-slate-300 rounded text-xs font-bold bg-white"
                                  >
                                    {platformOptions.map((gw) => (
                                      <option key={gw} value={gw}>{gw}</option>
                                    ))}
                                  </select>
                                  {(() => {
                                    const gwObj = (platformCharges || []).find(
                                      (p) => String(p.name).trim().toUpperCase() === String(editSplitGateway).trim().toUpperCase()
                                    );
                                    const subs = gwObj && Array.isArray(gwObj.sub_gateways) ? gwObj.sub_gateways : [];
                                    return (
                                      <select
                                        aria-label="Edit Split Sub-Gateway"
                                        value={editSplitSubGateway}
                                        onChange={(e) => setEditSplitSubGateway(e.target.value)}
                                        disabled={subs.length === 0}
                                        className="px-2 py-1 border border-slate-300 rounded text-xs font-semibold bg-white disabled:bg-slate-100"
                                      >
                                        {subs.length > 0 ? (
                                          subs.map((sg) => (
                                            <option key={sg.name} value={sg.name}>
                                              {sg.name} ({sg.charge_percent}%)
                                            </option>
                                          ))
                                        ) : (
                                          <option value="">Default Rate</option>
                                        )}
                                      </select>
                                    );
                                  })()}
                                  <input
                                    type="number"
                                    step="0.01"
                                    aria-label="Edit Split Cust Chrg (%)"
                                    value={editSplitCustRate}
                                    onChange={(e) => setEditSplitCustRate(e.target.value)}
                                    placeholder="Cust %"
                                    className="w-20 px-2 py-1 border border-slate-300 rounded text-xs font-bold bg-white"
                                  />
                                  <input
                                    type="number"
                                    step="0.01"
                                    aria-label="Edit Split Amount"
                                    value={editSplitAmount}
                                    onChange={(e) => setEditSplitAmount(e.target.value)}
                                    className="w-28 px-2 py-1 border border-slate-300 rounded text-xs font-bold bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEditSplit(idx)}
                                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold cursor-pointer"
                                  >
                                    ✓ Update
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingSplitIdx(null)}
                                    className="px-2 py-1 bg-slate-200 text-slate-700 rounded font-bold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-purple-950">
                                    {idx + 1}.{' '}
                                    {sw.card_last4
                                      ? `${sw.bank_issuer || 'CARD'} [${sw.card_last4}]${sw.card_variant ? ` (${sw.card_variant})` : ''} — `
                                      : ''}
                                    Swiped ₹{Number(sw.amount).toLocaleString('en-IN')} via {sw.gateway}{sw.sub_gateway ? ` (${sw.sub_gateway})` : ''}
                                    {sw.cust_rate !== undefined && sw.cust_rate !== null && Number(sw.cust_rate) > 0
                                      ? ` • Cust: ${Number(sw.cust_rate).toFixed(2)}% (₹${Number(sw.cust_charge || ((Number(sw.amount || 0) * Number(sw.cust_rate)) / 100)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
                                      : ''}
                                  </span>
                                  {(editingTx || !canUnlockCustomerPayout) && (
                                    <div className="flex items-center space-x-2">
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditSplit(idx)}
                                        className="text-indigo-700 hover:text-indigo-900 font-bold cursor-pointer"
                                      >
                                        ✏️ Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveMultipleSwipeSplit(idx)}
                                        className="text-rose-600 hover:text-rose-800 font-bold cursor-pointer"
                                      >
                                        ✕ Remove
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {savedSwipeTxId && !isMultipleSwipeComplete && (
                        <div className="bg-amber-50 border border-amber-300 text-amber-900 px-3 py-2 rounded-lg text-xs font-semibold">
                          ⏳ Saved to Pending Transactions → <strong>Pending in Multiple Swipes</strong> (₹{totalSwipedInSplits.toLocaleString('en-IN')} swiped out of ₹{(parseFloat(principalAmount) || 0).toLocaleString('en-IN')}). Complete remaining ₹{remainingMultipleSwipe.toLocaleString('en-IN')} to unlock Customer Payout.
                        </div>
                      )}
                    </div>
                  )}

                  {!editingTx && (
                    <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                      {walletCreditSummary && (
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                          ✓ Added ₹{Number(walletCreditSummary.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })} to {walletCreditSummary.gateway} Wallet
                        </span>
                      )}
                      {usesSwipeSplits && !canUnlockCustomerPayout && (
                        <button
                          type="button"
                          data-testid="pause-swipe-to-pending-btn"
                          onClick={handlePauseToPending}
                          className="px-4 py-2.5 rounded-lg text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 shadow-2xs transition cursor-pointer"
                          title="Pause and save this swipe to Pending Transactions so you can resume and edit it later"
                        >
                          ⏸️ Pause to Pending
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="save-swipe-to-wallet-btn"
                        onClick={handleSaveSwipeToWallet}
                        disabled={(!hasUnsavedSwipeChanges && Boolean(canUnlockCustomerPayout)) || savingSwipeStep}
                        className={`px-6 py-2.5 rounded-lg text-sm font-bold shadow-sm transition shrink-0 ${
                          canUnlockCustomerPayout && !hasUnsavedSwipeChanges
                            ? 'bg-emerald-600 text-white opacity-75 cursor-not-allowed'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                        } disabled:opacity-70 disabled:cursor-not-allowed`}
                      >
                        {savingSwipeStep
                          ? 'Saving...'
                          : canUnlockCustomerPayout && !hasUnsavedSwipeChanges
                            ? '✓ Saved'
                            : savedSwipeTxId && usesSwipeSplits
                              ? 'Update Splits'
                              : 'Save'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Customer Payout Section (unlocked only after Save completes full limit, or when editing) */}
                {canUnlockCustomerPayout && (
                <div className="md:col-span-2 bg-indigo-50/60 border-2 border-indigo-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-indigo-950">
                        💸 How Are You Paying the Customer?
                      </h4>
                      <p className="text-[11px] text-slate-600">
                        Select Cash (debits Cash Page) or Bank Transfer (debits Website Wallet).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs font-black shadow-2xs">
                        Customer Amount (Auto): ₹{customerAmount || '0.00'}
                      </div>
                      <div className="inline-flex rounded-lg border border-indigo-300 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => setPayoutMode('full')}
                          className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                            payoutMode === 'full'
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          ✅ Pay Full Now
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayoutMode('partial');
                            if (!splitDraftGateway) setSplitDraftGateway(paymentMode || 'BANKPAY');
                          }}
                          className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                            payoutMode === 'partial'
                              ? 'bg-amber-600 text-white shadow-2xs'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          ⏳ Pay in Parts / Pending
                        </button>
                      </div>
                    </div>
                  </div>

                  {payoutMode === 'full' ? (
                    <div className="space-y-3 bg-white p-3.5 rounded-xl border border-indigo-100">
                      {/* Cash vs Bank Transfer Choice */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <span className="text-xs font-extrabold uppercase text-slate-700">
                          Payout Mode *
                        </span>
                        <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPayoutCategory('BANK_TRANSFER');
                              if (String(payoutDest || '').trim().toUpperCase() === 'CASH') {
                                setPayoutDest('BANK TRANSFER');
                              }
                            }}
                            className={`px-3 py-1.5 rounded-md text-xs font-extrabold transition cursor-pointer ${
                              payoutCategory === 'BANK_TRANSFER'
                                ? 'bg-indigo-600 text-white shadow-2xs'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            🏦 Bank Transfer
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPayoutCategory('CASH');
                              setPayoutDest('CASH');
                            }}
                            className={`px-3 py-1.5 rounded-md text-xs font-extrabold transition cursor-pointer ${
                              payoutCategory === 'CASH'
                                ? 'bg-emerald-600 text-white shadow-2xs'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            💵 Cash
                          </button>
                        </div>
                      </div>

                      {payoutCategory === 'CASH' ? (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-extrabold text-emerald-900">
                              💵 Paying by Cash (Cash Page Ledger)
                            </p>
                            <p className="text-[11px] text-emerald-700">
                              ₹{customerAmount || '0.00'} will be debited from Cash Page and added under Customer &amp; Employee Cash Transactions.
                            </p>
                          </div>
                          <div className="text-right bg-white px-3 py-1.5 rounded-lg border border-emerald-300">
                            <span className="block text-[10px] font-bold uppercase text-slate-500">Cash Page Balance</span>
                            <span className="text-sm font-black text-emerald-800">
                              ₹{liveCashBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                              <label htmlFor="swipePayoutWalletSelect" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                                Send Money From Website Wallet
                              </label>
                              <select
                                id="swipePayoutWalletSelect"
                                value={fullPayoutGateway || paymentMode}
                                onChange={(e) => setFullPayoutGateway(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-semibold focus:ring-2 focus:ring-indigo-500"
                              >
                                {walletGatewayOptions.map((gw) => (
                                  <option key={gw} value={gw}>
                                    {formatWalletOptionLabel(gw)}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label htmlFor="swipePaymentMethodInput" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                                Payment Method
                              </label>
                              <input
                                id="swipePaymentMethodInput"
                                type="text"
                                list="swipe-payment-method-options"
                                value={payoutDest}
                                onChange={(e) => setPayoutDest(e.target.value)}
                                placeholder="e.g. BANK TRANSFER, CASH"
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 font-medium"
                              />
                              <datalist id="swipe-payment-method-options">
                                <option value="BANK TRANSFER" />
                                <option value="CASH" />
                              </datalist>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 bg-white p-3 rounded-xl border border-amber-200">
                      {/* Simple 3-Box Tracker */}
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-2">
                          <div className="text-[10px] font-bold uppercase text-blue-700">To Give Customer</div>
                          <div className="text-sm font-black text-blue-900">
                            ₹{Number(customerAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                          <div className="text-[10px] font-bold uppercase text-emerald-700">Paid So Far</div>
                          <div className="text-sm font-black text-emerald-800">
                            ₹{totalDraftSplitsPaid.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                        <div className={`border rounded-lg p-2 ${pendingAfterDraftSplits > 0.01 ? 'bg-amber-50 border-amber-300' : 'bg-emerald-50 border-emerald-300'}`}>
                          <div className={`text-[10px] font-bold uppercase ${pendingAfterDraftSplits > 0.01 ? 'text-amber-800' : 'text-emerald-700'}`}>
                            Pending to Pay
                          </div>
                          <div className={`text-sm font-black ${pendingAfterDraftSplits > 0.01 ? 'text-amber-900' : 'text-emerald-800'}`}>
                            ₹{pendingAfterDraftSplits.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                      </div>

                      {/* Part Payment Mode Toggle: Bank Transfer vs Cash */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                        <span className="text-[11px] font-bold uppercase text-slate-600">
                          Part Payment Mode (Cash Bal: ₹{liveCashBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
                        </span>
                        <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() => setSplitDraftCategory('BANK_TRANSFER')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                              splitDraftCategory === 'BANK_TRANSFER' ? 'bg-indigo-600 text-white' : 'text-slate-700'
                            }`}
                          >
                            🏦 Bank Transfer
                          </button>
                          <button
                            type="button"
                            onClick={() => setSplitDraftCategory('CASH')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                              splitDraftCategory === 'CASH' ? 'bg-emerald-600 text-white' : 'text-slate-700'
                            }`}
                          >
                            💵 Cash
                          </button>
                        </div>
                      </div>

                      {/* Add Part Payment Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                        {splitDraftCategory === 'BANK_TRANSFER' ? (
                          <>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                                From Website
                              </label>
                              <select
                                aria-label="Part Payout Website"
                                value={splitDraftGateway}
                                onChange={(e) => setSplitDraftGateway(e.target.value)}
                                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                              >
                                {walletGatewayOptions.map((gw) => (
                                  <option key={gw} value={gw}>
                                    {formatWalletOptionLabel(gw)}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label htmlFor="swipePaymentMethodInput" className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                                Payment Method
                              </label>
                              <input
                                id="swipePaymentMethodInput"
                                type="text"
                                list="swipe-payment-method-options"
                                value={splitDraftMethod}
                                onChange={(e) => {
                                  setSplitDraftMethod(e.target.value);
                                  setPayoutDest(e.target.value);
                                }}
                                placeholder="BANK TRANSFER / CASH"
                                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-semibold"
                              />
                              <datalist id="swipe-payment-method-options">
                                <option value="BANK TRANSFER" />
                                <option value="CASH" />
                              </datalist>
                            </div>
                          </>
                        ) : (
                          <div className="sm:col-span-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs font-bold text-emerald-900">
                            💵 Cash Payment (Debited from Cash Page Balance)
                          </div>
                        )}

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[10px] font-bold uppercase text-slate-600">
                              Amount Sent (₹)
                            </label>
                            {pendingAfterDraftSplits > 0 && (
                              <button
                                type="button"
                                onClick={() => setSplitDraftAmount(String(pendingAfterDraftSplits))}
                                className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                              >
                                Fill ₹{pendingAfterDraftSplits.toLocaleString('en-IN')}
                              </button>
                            )}
                          </div>
                          <AmountInput
                            ariaLabel="Part Payout Amount"
                            value={splitDraftAmount}
                            onChange={setSplitDraftAmount}
                            placeholder="e.g. 30000"
                            className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={handleAddSplitDraft}
                          className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-extrabold transition cursor-pointer"
                        >
                          + Add Payment
                        </button>
                      </div>

                      {/* Added Payouts List */}
                      {payoutSplits.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {payoutSplits.map((sp, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg text-xs"
                            >
                              <span className="font-bold text-emerald-900">
                                {idx + 1}. Sent ₹{Number(sp.amount).toLocaleString('en-IN')} from {sp.gateway === 'CASH' ? 'CASH (Cash Page)' : `${sp.gateway} (${sp.payment_method})`}
                                {sp.account_no ? ` • A/C ${sp.account_no}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveSplitDraft(idx)}
                                className="text-rose-600 hover:text-rose-800 font-bold cursor-pointer"
                              >
                                ✕ Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {pendingAfterDraftSplits > 0.01 && (
                        <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                          ⏳ ₹{pendingAfterDraftSplits.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} will stay as &quot;Pending to Pay&quot;. You can pay it later using &quot;💸 Pay Pending&quot;.
                        </p>
                      )}
                    </div>
                  )}
                </div>
                )}

                {/* Card Details Verification Radio & Checklist */}
                <div className="md:col-span-2 bg-slate-50 border border-slate-200/90 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                        Card Details Verification
                      </label>
                      <p className="text-[11px] text-slate-500">
                        Check customer cardholder identity and physical card match before processing.
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border transition ${
                        isVerified
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-amber-50 text-amber-700 border-amber-300'
                      }`}
                    >
                      {isVerified ? '✓ Card Verified' : '⚠️ Unverified'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <label
                      className={`flex items-start space-x-3 p-3 rounded-xl border cursor-pointer transition ${
                        isVerified
                          ? 'bg-emerald-50/70 border-emerald-300 ring-2 ring-emerald-500/20 shadow-sm'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="cardVerificationCheck"
                        checked={isVerified === true}
                        onChange={() => setIsVerified(true)}
                        className="mt-0.5 text-emerald-600 focus:ring-emerald-500 h-4 w-4"
                      />
                      <div>
                        <span className="text-xs font-bold text-slate-900 flex items-center space-x-1">
                          <span>✅</span>
                          <span>Verified (Checked)</span>
                        </span>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Card physically checked &amp; customer verified.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start space-x-3 p-3 rounded-xl border cursor-pointer transition ${
                        !isVerified
                          ? 'bg-amber-50/70 border-amber-300 ring-2 ring-amber-500/20 shadow-sm'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="cardVerificationCheck"
                        checked={isVerified === false}
                        onChange={() => setIsVerified(false)}
                        className="mt-0.5 text-amber-600 focus:ring-amber-500 h-4 w-4"
                      />
                      <div>
                        <span className="text-xs font-bold text-slate-900 flex items-center space-x-1">
                          <span>⏳</span>
                          <span>Unverified (Unchecked)</span>
                        </span>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Card details pending or unverified.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
                </div>
              </div>

              {/* Modal Footer: Permanently pinned at bottom */}
              <div className="flex justify-end space-x-3 px-6 py-3.5 bg-slate-50 border-t border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-5 py-2.5 border border-slate-300 text-slate-700 bg-white hover:bg-slate-100 rounded-lg text-sm font-semibold transition shadow-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || (!editingTx && !canUnlockCustomerPayout)}
                  title={!editingTx && !canUnlockCustomerPayout ? 'Complete Swipe Save to unlock Customer Payout' : undefined}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-md transition duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading
                    ? 'Saving...'
                    : editingTx
                      ? 'Save Changes'
                      : '✅ Confirm Payout & Finish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Super-Simple Pay Pending Customer Payout Modal */}
      {pendingModalTx && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  💸 Pay Pending Money to Customer
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customer: <strong className="text-slate-800">{pendingModalTx.customer_name || 'Customer'}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingModalTx(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
              <div className="flex justify-between text-xs text-slate-700">
                <span>Total Customer Amount:</span>
                <strong>₹{Number(pendingModalTx.source_id || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </div>
              <div className="flex justify-between text-xs text-emerald-700">
                <span>Already Paid:</span>
                <strong>₹{Number(pendingModalTx.total_customer_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </div>
              <div className="flex justify-between text-sm font-black text-amber-900 pt-1 border-t border-amber-200">
                <span>Pending to Pay Now:</span>
                <span>₹{Number(pendingModalTx.pending_customer_payout || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            {pendingPayError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-lg">
                {pendingPayError}
              </div>
            )}

            <form onSubmit={handleSavePendingPayout} className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-1">
                <span className="text-xs font-bold uppercase text-slate-600">Payment Mode</span>
                <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPendingPayCategory('BANK_TRANSFER')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                      pendingPayCategory === 'BANK_TRANSFER' ? 'bg-indigo-600 text-white' : 'text-slate-700'
                    }`}
                  >
                    🏦 Bank Transfer
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingPayCategory('CASH')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                      pendingPayCategory === 'CASH' ? 'bg-emerald-600 text-white' : 'text-slate-700'
                    }`}
                  >
                    💵 Cash
                  </button>
                </div>
              </div>

              {pendingPayCategory === 'CASH' ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs font-semibold text-emerald-900">
                  💵 Cash Page Balance: <strong>₹{liveCashBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> (will debit Cash Page)
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Pay From Which Website Wallet? *
                    </label>
                    <select
                      aria-label="Pay From Website Wallet"
                      value={pendingPayGateway}
                      onChange={(e) => setPendingPayGateway(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold bg-white focus:ring-2 focus:ring-indigo-500"
                    >
                      {walletGatewayOptions.map((gw) => (
                        <option key={gw} value={gw}>
                          {formatWalletOptionLabel(gw)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Payment Method
                    </label>
                    <input
                      type="text"
                      list="swipe-payment-method-options"
                      value={pendingPayMethod}
                      onChange={(e) => setPendingPayMethod(e.target.value)}
                      placeholder="e.g. BANK TRANSFER, CASH"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500"
                    />
                    <datalist id="swipe-payment-method-options">
                      <option value="BANK TRANSFER" />
                      <option value="CASH" />
                    </datalist>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Amount Sending Now (₹) *
                </label>
                <AmountInput
                  required
                  ariaLabel="Pending Amount Sending Now"
                  value={pendingPayAmount}
                  onChange={setPendingPayAmount}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-black text-indigo-900 focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingModalTx(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pendingPaySaving}
                  className="px-4 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {pendingPaySaving ? 'Saving...' : '✅ Confirm & Reduce Wallet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Remaining Card Swipe Modal (Partial Swipe on Same Card) */}
      {swipeMoreModalTx && (() => {
        const existingSwipes = Array.isArray(swipeMoreModalTx.swipe_splits) ? swipeMoreModalTx.swipe_splits : [];
        const swipedSoFar = existingSwipes.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
        const remSwipe = Math.max(0, Number((Number(swipeMoreModalTx.amount || 0) - swipedSoFar).toFixed(2)));
        const modalGwObj = (platformCharges || []).find(
          (p) => String(p.name).trim().toUpperCase() === String(swipeMoreGateway).trim().toUpperCase()
        );
        const modalSubOpts = modalGwObj && Array.isArray(modalGwObj.sub_gateways) ? modalGwObj.sub_gateways : [];
        return (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    💳 Add Remaining Swipe (Same Card)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Customer: <strong className="text-slate-800">{swipeMoreModalTx.customer_name || 'Customer'}</strong> • Card [{swipeMoreModalTx.last_4_digits || '—'}]
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSwipeMoreModalTx(null)}
                  className="text-slate-400 hover:text-slate-600 text-lg font-bold leading-none cursor-pointer"
                >
                  ×
                </button>
              </div>

              <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Total Principal Target:</span>
                  <strong>₹{Number(swipeMoreModalTx.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
                <div className="flex justify-between text-xs text-emerald-700">
                  <span>Swiped So Far:</span>
                  <strong>₹{swipedSoFar.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
                <div className="flex justify-between text-sm font-black text-purple-900 pt-1 border-t border-purple-200">
                  <span>Remaining to Swipe:</span>
                  <span>₹{remSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              {swipeMoreError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-lg">
                  {swipeMoreError}
                </div>
              )}

              <form onSubmit={handleSaveSwipeMore} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Swipe Through Gateway *
                  </label>
                  <select
                    aria-label="Swipe More Gateway"
                    value={swipeMoreGateway}
                    onChange={(e) => {
                      const nextGw = e.target.value;
                      setSwipeMoreGateway(nextGw);
                      const found = (platformCharges || []).find(
                        (p) => String(p.name).trim().toUpperCase() === String(nextGw).trim().toUpperCase()
                      );
                      setSwipeMoreSubGateway(
                        found && Array.isArray(found.sub_gateways) && found.sub_gateways.length > 0
                          ? found.sub_gateways[0].name
                          : ''
                      );
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold bg-white"
                  >
                    {platformOptions.map((gw) => (
                      <option key={gw} value={gw}>
                        {gw}
                      </option>
                    ))}
                  </select>
                </div>

                {modalSubOpts.length > 0 && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Sub-Gateway *
                    </label>
                    <select
                      aria-label="Swipe More Sub-Gateway"
                      value={swipeMoreSubGateway}
                      onChange={(e) => setSwipeMoreSubGateway(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold bg-white"
                    >
                      {modalSubOpts.map((sub) => (
                        <option key={sub.name} value={sub.name}>
                          {sub.name} ({Number(sub.charge_percent).toFixed(2)}%)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Swipe Amount Now (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    aria-label="Swipe More Amount"
                    value={swipeMoreAmount}
                    onChange={(e) => setSwipeMoreAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-black text-purple-900"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSwipeMoreModalTx(null)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={swipeMoreSaving}
                    className="px-4 py-2 text-xs font-extrabold text-white bg-purple-600 hover:bg-purple-700 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {swipeMoreSaving ? 'Saving...' : '✅ Save Swipe & Credit Wallet'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}