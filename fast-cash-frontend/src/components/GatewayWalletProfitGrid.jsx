import React, { useMemo, useState, useEffect, useRef } from 'react';
import { getGatewayWallets, topUpGatewayWallet, getBankAccounts, getTodayIST } from '../api';

const EMPTY_LIST = [];

const DEFAULT_WEBSITE_GATEWAYS = [
  'N1 PAY',
  'BANKPAY',
  'DIGISEVA',
  'FINKEDA',
  'PAYBIJILI 9',
];

const compactKey = (name) =>
  String(name || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export function computeGatewayWalletProfits({
  transactions = [],
  billingTransactions = [],
  cardToCardPayments = [],
  platformCharges = [],
  selectedDate = '',
  selectedYear = 'ALL',
  walletScope = 'SWIPE',
}) {
  // Build canonical gateway map from configured platformCharges + default websites
  const canonicalByCompact = {};
  const orderedNames = [];

  const registerGateway = (rawName) => {
    const clean = String(rawName || '').trim().toUpperCase();
    if (!clean) return null;
    const ck = compactKey(clean);
    if (!ck) return null;
    if (!canonicalByCompact[ck]) {
      canonicalByCompact[ck] = clean;
      orderedNames.push(clean);
    }
    return canonicalByCompact[ck];
  };

  if (Array.isArray(platformCharges) && platformCharges.length > 0) {
    platformCharges.forEach((pc) => registerGateway(pc?.name));
  }
  DEFAULT_WEBSITE_GATEWAYS.forEach((gw) => registerGateway(gw));

  const buckets = {};
  const ensureBucket = (rawGateway) => {
    const label = registerGateway(rawGateway) || 'OTHER';
    if (!buckets[label]) {
      buckets[label] = {
        gateway: label,
        walletTitle: `${label} Wallet`,
        addedBalance: 0,
        swipeBalance: 0,
        c2cBalance: 0,
        billBalance: 0,
        earnedBalance: 0,
        paidOut: 0,
        totalBalance: 0,
        txCount: 0,
      };
    }
    return buckets[label];
  };

  // Pre-seed all registered gateways so every website card always shows up cleanly
  orderedNames.forEach((name) => ensureBucket(name));

  const matchesDateFilter = (rawDate) => {
    const dateStr = String(rawDate || '').slice(0, 10);
    if (selectedDate) {
      return dateStr === selectedDate;
    }
    if (selectedYear && selectedYear !== 'ALL') {
      return dateStr.split('-')[0] === String(selectedYear);
    }
    return true;
  };

  if (walletScope === 'BILLING') {
    // Credit Bill Payment separate wallets
    (billingTransactions || []).forEach((bill) => {
      if (!matchesDateFilter(bill.date)) return;
      const bSplits = Array.isArray(bill.bill_splits) ? bill.bill_splits : [];
      bSplits.forEach((sp) => {
        if (!sp || typeof sp !== 'object') return;
        const amt = Number(sp.amount || 0);
        if (amt <= 0) return;
        const bkt = ensureBucket(sp.gateway || bill.mode_of_pay || 'OTHER');
        bkt.paidOut += amt;
        bkt.totalBalance -= amt;
      });

      const pSplits = Array.isArray(bill.payout_splits) ? bill.payout_splits : [];
      pSplits.forEach((sp) => {
        if (!sp || typeof sp !== 'object') return;
        const amt = Number(sp.amount || 0);
        if (amt <= 0) return;
        const bkt = ensureBucket(sp.gateway || bill.payout_gateway || bill.mode_of_pay || 'OTHER');
        bkt.paidOut += amt;
        bkt.totalBalance -= amt;
      });

      const splits = Array.isArray(bill.swipe_splits) ? bill.swipe_splits : [];
      if (splits.length > 0) {
        splits.forEach((sw) => {
          if (!sw || typeof sw !== 'object') return;
          const gwName = sw.gateway || bill.mode_of_pay || 'OTHER';
          const bkt = ensureBucket(gwName);
          const swAmt = Number(sw.amount || 0);
          let amt = 0;
          if (swAmt > 0 && sw.settled_amount !== undefined && sw.settled_amount !== null) {
            amt = Number(sw.settled_amount || 0);
          } else if (
            swAmt > 0 &&
            ((sw.pg_charges !== undefined && sw.pg_charges !== null) ||
              (sw.orig_rate !== undefined && sw.orig_rate !== null) ||
              (sw.our_rate !== undefined && sw.our_rate !== null))
          ) {
            const rawOrig = sw.orig_rate !== undefined && sw.orig_rate !== null ? sw.orig_rate : sw.our_rate;
            const pgC =
              sw.pg_charges !== undefined && sw.pg_charges !== null
                ? Number(sw.pg_charges)
                : (swAmt * (Number(rawOrig || 0) / 100));
            amt = Math.max(0, swAmt - pgC);
          } else if (swAmt > 0 && sw.cust_rate !== undefined && sw.cust_rate !== null) {
            const custC =
              sw.cust_charge !== undefined && sw.cust_charge !== null
                ? Number(sw.cust_charge)
                : (swAmt * (Number(sw.cust_rate || 0) / 100));
            const pgC = Math.max(0, custC - Number(sw.profit || 0));
            amt = Math.max(0, swAmt - pgC);
          } else {
            amt = Number(sw.profit || 0);
          }
          bkt.billBalance += amt;
          bkt.earnedBalance += amt;
          bkt.totalBalance += amt;
          bkt.txCount += 1;
        });
      } else if (Number(bill.total_profit || 0) !== 0) {
        const bkt = ensureBucket(bill.mode_of_pay || 'OTHER');
        const amt = Number(bill.total_profit || 0);
        bkt.billBalance += amt;
        bkt.earnedBalance += amt;
        bkt.totalBalance += amt;
        bkt.txCount += 1;
      }
    });
  } else {
    // 1. Aggregate wallet amounts & customer payout deductions from Card Swipe entries
    (transactions || []).forEach((tx) => {
      const swipeSplits = Array.isArray(tx.swipe_splits) ? tx.swipe_splits : [];
      const pSplits = Array.isArray(tx.payout_splits) ? tx.payout_splits : [];
      if (swipeSplits.length > 0) {
        swipeSplits.forEach((sw) => {
          if (!sw || typeof sw !== 'object') return;
          if (!matchesDateFilter(sw.date || tx.date)) return;
          const gwName = sw.gateway || tx.payment_mode || tx.transaction_type || 'OTHER';
          const bkt = ensureBucket(gwName);
          const amt = tx.wallet_settled ? Number(sw.settled_amount || 0) : Number(sw.profit || 0);
          bkt.swipeBalance += amt;
          bkt.earnedBalance += amt;
          bkt.totalBalance += amt;
          bkt.txCount += 1;
        });
      } else if (matchesDateFilter(tx.date)) {
        const gwName = tx.payment_mode || tx.transaction_type || 'OTHER';
        const bkt = ensureBucket(gwName);
        const amtF = Number(tx.amount || 0);
        const rateF = Number(tx.rate || 0);
        const origF = Number(tx.original_charges || 0);
        const feeF = Number(tx.platform_charge || 0);
        const srcF = Number(tx.source_id || 0);

        let amt = 0;
        if (tx.wallet_settled) {
          amt = Number(tx.settled_wallet_amount || 0);
        } else if (
          amtF > 0 &&
          (rateF > 0 || origF > 0 || srcF > 0) &&
          pSplits.length === 0 &&
          Number(tx.total_customer_paid || 0) === 0 &&
          Number(tx.pending_customer_payout || 0) === 0
        ) {
          amt = Math.max(0, Number((amtF - amtF * (origF / 100) - feeF).toFixed(2)));
          const legacyCust = srcF > 0 ? srcF : Math.max(0, Number((amtF - amtF * (rateF / 100)).toFixed(2)));
          if (legacyCust > 0) {
            bkt.paidOut += legacyCust;
            bkt.totalBalance -= legacyCust;
          }
        } else {
          amt = Number(tx.profit_made || 0);
        }
        bkt.swipeBalance += amt;
        bkt.earnedBalance += amt;
        bkt.totalBalance += amt;
        bkt.txCount += 1;
      }

      pSplits.forEach((sp) => {
        if (!sp || typeof sp !== 'object') return;
        if (!matchesDateFilter(sp.date || tx.date)) return;
        const amt = Number(sp.amount || 0);
        if (amt <= 0) return;
        const spGw = String(sp.gateway || '').trim().toUpperCase();
        const spPm = String(sp.payment_method || '').trim().toUpperCase();
        if (spGw === 'CASH' || spPm === 'CASH') return;
        const gwName = spGw || tx.payment_mode || 'OTHER';
        const bkt = ensureBucket(gwName);
        bkt.paidOut += amt;
        bkt.totalBalance -= amt;
      });
    });

    // 2. Card to Card Payments share the exact same Swipe wallet pool
    (cardToCardPayments || []).forEach((c2c) => {
      if (!matchesDateFilter(c2c.date)) return;
      const gwName = c2c.gateway || 'OTHER';
      const bkt = ensureBucket(gwName);
      const p = Number(c2c.principal_amount || 0);
      const ourR = Number(c2c.our_charge_rate || 0);
      const fee = Number(c2c.platform_charge || 0);
      const payAmt = Number(c2c.customer_payout_amount || 0);
      const profitF = Number(c2c.profit_made || 0);

      let settled = c2c.wallet_settled !== false ? Number(c2c.settled_wallet_amount || 0) : 0;
      if (settled === 0 && p > 0) {
        if (ourR > 0 || fee > 0) {
          settled = Math.max(0, Number((p - p * (ourR / 100) - fee).toFixed(2)));
        } else if (profitF > 0 && payAmt > 0) {
          settled = Number((payAmt + profitF).toFixed(2));
        } else {
          settled = p;
        }
      }
      bkt.c2cBalance += settled;
      bkt.earnedBalance += settled;
      bkt.totalBalance += settled;
      bkt.txCount += 1;

      const c2cSplits = Array.isArray(c2c.payout_splits) ? c2c.payout_splits : [];
      if (c2cSplits.length > 0) {
        c2cSplits.forEach((sp) => {
          if (!sp || typeof sp !== 'object') return;
          const spAmt = Number(sp.amount || 0);
          if (spAmt <= 0) return;
          const payBkt = ensureBucket(sp.gateway || c2c.payout_gateway || c2c.gateway || 'OTHER');
          payBkt.paidOut += spAmt;
          payBkt.totalBalance -= spAmt;
        });
      } else if (Number(c2c.pending_customer_payout || 0) === 0 && Number(c2c.total_customer_paid || 0) === 0 && payAmt > 0) {
        const payBkt = ensureBucket(c2c.payout_gateway || c2c.gateway || 'OTHER');
        payBkt.paidOut += payAmt;
        payBkt.totalBalance -= payAmt;
      }
    });
  }

  return orderedNames
    .concat(Object.keys(buckets).filter((k) => !orderedNames.includes(k)))
    .filter((name, i, arr) => arr.indexOf(name) === i && buckets[name])
    .map((name) => buckets[name]);
}

export default function GatewayWalletProfitGrid({
  transactions = EMPTY_LIST,
  billingTransactions = EMPTY_LIST,
  cardToCardPayments = EMPTY_LIST,
  platformCharges = EMPTY_LIST,
  activeBranch = '',
  selectedDate = '',
  selectedYear = 'ALL',
  role = 'admin',
  walletScope = 'SWIPE',
  showLiveBalance = true,
  onOpenHistory,
  onWalletsLoaded,
}) {
  const [serverWallets, setServerWallets] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Super-simple "+ Add Money to Website Wallet" / "Transfer to Account" modal state
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpGateway, setTopUpGateway] = useState('BANKPAY');
  const [topUpType, setTopUpType] = useState('ADD');
  const [topUpAmount, setTopUpAmount] = useState('');
  const [topUpNote, setTopUpNote] = useState('');
  const [bankAccounts, setBankAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [topUpSaving, setTopUpSaving] = useState(false);
  const [topUpError, setTopUpError] = useState('');

  const txSignature = useMemo(
    () =>
      (transactions || []).reduce(
        (acc, t) =>
          acc +
          Number(t.amount || 0) +
          Number(t.settled_wallet_amount || 0) +
          (t.wallet_settled ? 1 : 0) +
          Number(t.total_customer_paid || 0) +
          (Array.isArray(t.swipe_splits) ? t.swipe_splits.length : 0) +
          (Array.isArray(t.payout_splits) ? t.payout_splits.length : 0),
        0
      ) +
      (cardToCardPayments || []).reduce(
        (acc, c) =>
          acc +
          Number(c.principal_amount || 0) +
          Number(c.settled_wallet_amount || 0) +
          Number(c.customer_payout_amount || 0) +
          Number(c.total_customer_paid || 0) +
          (Array.isArray(c.payout_splits) ? c.payout_splits.length : 0),
        0
      ) +
      (billingTransactions || []).reduce(
        (acc, b) =>
          acc +
          Number(b.total_paid_amount || 0) +
          Number(b.total_swipe_amount || 0) +
          Number(b.total_customer_paid || 0) +
          (Array.isArray(b.bill_splits) ? b.bill_splits.length : 0) +
          (Array.isArray(b.swipe_splits) ? b.swipe_splits.length : 0) +
          (Array.isArray(b.payout_splits) ? b.payout_splits.length : 0),
        0
      ),
    [transactions, cardToCardPayments, billingTransactions]
  );

  useEffect(() => {
    let cancelled = false;
    const timerId = setTimeout(() => {
      const params = { wallet_scope: walletScope };
      if (activeBranch) params.branch = activeBranch;
      // Always display live cumulative carried-forward balances unless explicitly scoped to a single date/year
      if (!showLiveBalance) {
        if (selectedDate) params.date = selectedDate;
        else if (selectedYear && selectedYear !== 'ALL') params.year = selectedYear;
      }

      getGatewayWallets(params)
        .then((res) => {
          if (!cancelled && res?.data && Array.isArray(res.data.wallets)) {
            setServerWallets(
              res.data.wallets.map((w) => ({
                gateway: w.gateway,
                walletTitle: w.wallet_title || `${w.gateway} Wallet`,
                addedBalance: Number(w.added_balance || 0),
                swipeBalance: Number(w.swipe_balance || 0),
                c2cBalance: Number(w.c2c_balance || 0),
                billBalance: Number(w.bill_balance || 0),
                earnedBalance: Number(w.earned_balance || (Number(w.swipe_balance || 0) + Number(w.c2c_balance || 0) + Number(w.bill_balance || 0))),
                paidOut: Number(w.paid_out || 0),
                totalBalance: Number(w.total_balance || 0),
                txCount: Number(w.tx_count || 0),
              }))
            );
          }
        })
        .catch(() => {
          if (!cancelled) setServerWallets(null);
        });
    }, 60);

    return () => {
      cancelled = true;
      clearTimeout(timerId);
    };
  }, [activeBranch, selectedDate, selectedYear, showLiveBalance, role, walletScope, txSignature, platformCharges.length, refreshTick]);

  const localWallets = useMemo(
    () =>
      computeGatewayWalletProfits({
        transactions,
        billingTransactions,
        cardToCardPayments,
        platformCharges,
        selectedDate: showLiveBalance ? '' : selectedDate,
        selectedYear: showLiveBalance ? 'ALL' : selectedYear,
        walletScope,
      }),
    [transactions, billingTransactions, cardToCardPayments, platformCharges, selectedDate, selectedYear, showLiveBalance, walletScope]
  );

  const wallets = useMemo(
    () => (serverWallets && serverWallets.length > 0 ? serverWallets : localWallets),
    [serverWallets, localWallets]
  );

  const lastEmittedWalletsKeyRef = useRef('');
  useEffect(() => {
    if (typeof onWalletsLoaded !== 'function') return;
    const key = wallets.map((w) => `${w.gateway}:${w.totalBalance}:${w.paidOut}`).join('|');
    if (lastEmittedWalletsKeyRef.current !== key) {
      lastEmittedWalletsKeyRef.current = key;
      onWalletsLoaded(wallets);
    }
  }, [wallets, onWalletsLoaded]);

  const combinedTotal = useMemo(
    () => wallets.reduce((acc, w) => acc + w.totalBalance, 0),
    [wallets]
  );

  useEffect(() => {
    if (!showTopUpModal) return;
    let cancelled = false;
    getBankAccounts({ branch: activeBranch || 'Vijayawada' })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setBankAccounts(list);
        if (list.length > 0) {
          setSelectedAccountId((prev) =>
            prev && list.some((a) => String(a.id) === String(prev)) ? prev : String(list[0].id)
          );
        } else {
          setSelectedAccountId('');
        }
      })
      .catch(() => {
        if (!cancelled) setBankAccounts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [showTopUpModal, activeBranch]);

  const openTopUpFor = (gwName) => {
    setTopUpGateway(gwName || (wallets[0]?.gateway || 'BANKPAY'));
    setTopUpType('ADD');
    setTopUpAmount('');
    setTopUpNote('');
    setTopUpError('');
    setShowTopUpModal(true);
  };

  const handleSaveTopUp = async (e) => {
    e.preventDefault();
    const numAmt = Number(topUpAmount || 0);
    if (!topUpGateway || numAmt <= 0) {
      setTopUpError('Please enter a valid amount greater than ₹0.');
      return;
    }
    const selectedAcc =
      topUpType === 'DEDUCT'
        ? bankAccounts.find((a) => String(a.id) === String(selectedAccountId)) || null
        : null;
    if (topUpType === 'DEDUCT' && !selectedAcc) {
      setTopUpError('Please select a destination bank account (add accounts in Wallet to Account page first).');
      return;
    }
    setTopUpSaving(true);
    setTopUpError('');
    try {
      const payload = {
        branch: activeBranch || 'Vijayawada',
        wallet_scope: walletScope,
        gateway: topUpGateway,
        entry_type: topUpType,
        amount: numAmt,
        note: topUpNote.trim(),
        date: selectedDate || getTodayIST(),
      };
      if (topUpType === 'DEDUCT' && selectedAcc) {
        payload.bank_account_id = selectedAcc.id;
        payload.account_no = selectedAcc.account_no;
        payload.ifsc_code = selectedAcc.ifsc_code;
        payload.account_holder_name = selectedAcc.account_holder_name;
        payload.bank_name = selectedAcc.bank_name;
      }
      await topUpGatewayWallet(payload);
      setShowTopUpModal(false);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setTopUpError(err?.response?.data?.detail || 'Could not update wallet balance.');
    } finally {
      setTopUpSaving(false);
    }
  };

  return (
    <div
      data-testid="gateway-wallet-balance-grid"
      className="border rounded-xl p-3 space-y-2 theme-surface"
      style={{
        backgroundColor: 'var(--surface-2)',
        borderColor: 'var(--border)',
        color: 'var(--text)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--text)' }}>
            {walletScope === 'BILLING'
              ? '👛 Credit Bill Payment Wallet Balances'
              : '👛 Website Gateway Wallet Balances (Swipe + Card to Card)'}
          </span>
          <span
            className="text-[10px] font-semibold border px-2 py-0.5 rounded-full"
            style={{
              backgroundColor: 'var(--surface)',
              color: showLiveBalance ? 'var(--success)' : 'var(--text-muted)',
              borderColor: showLiveBalance ? 'var(--success)' : 'var(--border)',
            }}
            title="Carried-forward cumulative wallet balance across all dates"
          >
            {showLiveBalance
              ? 'Live Balance (Carried Forward)'
              : selectedDate
                ? selectedDate
                : selectedYear === 'ALL'
                  ? 'All Dates'
                  : selectedYear}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {typeof onOpenHistory === 'function' && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="text-[11px] font-bold px-2.5 py-1 rounded-lg border shadow-2xs transition cursor-pointer hover:opacity-90"
              style={{
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                borderColor: 'var(--border)',
              }}
            >
              🗂️ Wallet History
            </button>
          )}
          <button
            type="button"
            onClick={() => openTopUpFor(wallets[0]?.gateway || 'BANKPAY')}
            className="text-[11px] font-bold px-2.5 py-1 rounded-lg shadow-2xs transition cursor-pointer"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--primary-contrast)',
            }}
          >
            + Add Wallet Money
          </button>
          <span
            className="text-xs font-extrabold border px-2.5 py-0.5 rounded-lg tabular-nums"
            style={{
              backgroundColor: 'var(--success-soft)',
              color: 'var(--success)',
              borderColor: 'var(--border)',
            }}
          >
            Total Wallet Balance: {formatINR(combinedTotal)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2">
        {wallets.map((w) => {
          const isNeg = w.totalBalance < -0.005;
          const isPos = w.totalBalance > 0.005;
          const earned = Number(w.earnedBalance ?? (w.swipeBalance + w.billBalance));
          const added = Number(w.addedBalance || 0);
          const sentOut = Number(w.paidOut || 0);
          return (
            <div
              key={w.gateway}
              data-testid={`wallet-card-${w.gateway}`}
              className="px-2.5 py-2 rounded-lg border shadow-2xs transition theme-card"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: isPos ? 'var(--success)' : isNeg ? 'var(--danger)' : 'var(--border)',
                color: 'var(--text)',
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] uppercase font-extrabold truncate" style={{ color: 'var(--text)' }}>
                  {w.walletTitle}
                </span>
                <button
                  type="button"
                  onClick={() => openTopUpFor(w.gateway)}
                  title={`Add money to ${w.walletTitle}`}
                  className="text-[9px] font-bold px-1.5 py-0.5 rounded cursor-pointer shrink-0 border"
                  style={{
                    backgroundColor: 'var(--primary-soft)',
                    color: 'var(--text)',
                    borderColor: 'var(--border)',
                  }}
                >
                  + Add
                </button>
              </div>
              <p
                className="text-sm font-extrabold mt-0.5 leading-tight tabular-nums"
                style={{
                  color: isPos ? 'var(--success)' : isNeg ? 'var(--danger)' : 'var(--text-muted)',
                }}
              >
                {formatINR(w.totalBalance)}
              </p>
              <div className="text-[9px] font-medium mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                {added !== 0 ? `Added: ₹${added.toLocaleString('en-IN')} • ` : ''}
                Earned: ₹{earned.toLocaleString('en-IN')}
                {sentOut > 0 ? ` • Sent: -₹${sentOut.toLocaleString('en-IN')}` : ''}
              </div>
            </div>
          );
        })}
      </div>

      {showTopUpModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  💰 Add / Update Website Wallet Balance
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add money you loaded into this website. When you send money to a customer, this balance drops automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTopUpModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </div>

            {topUpError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-lg">
                {topUpError}
              </div>
            )}

            <form onSubmit={handleSaveTopUp} className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Website Wallet *
                </label>
                <select
                  value={topUpGateway}
                  onChange={(e) => setTopUpGateway(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500"
                >
                  {wallets.map((w) => (
                    <option key={w.gateway} value={w.gateway}>
                      {w.walletTitle} (Now: {formatINR(w.totalBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTopUpType('ADD')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    topUpType === 'ADD'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  + Add Money (In)
                </button>
                <button
                  type="button"
                  onClick={() => setTopUpType('DEDUCT')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    topUpType === 'DEDUCT'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  ↗ Transfer to Account
                </button>
              </div>

              {topUpType === 'DEDUCT' && (
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Transfer to Bank Account *
                  </label>
                  {bankAccounts.length > 0 ? (
                    <select
                      aria-label="Destination Bank Account"
                      value={selectedAccountId}
                      onChange={(e) => setSelectedAccountId(e.target.value)}
                      required
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold bg-white focus:ring-2 focus:ring-indigo-500"
                    >
                      {bankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.bank_name} • {acc.account_no} — {acc.account_holder_name} ({acc.ifsc_code})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2 text-xs font-semibold">
                      No bank accounts found. Add your bank accounts on the <strong>Wallet to Account</strong> page in the sidebar first.
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={topUpAmount}
                  onChange={(e) => setTopUpAmount(e.target.value)}
                  placeholder="e.g. 30000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={topUpNote}
                  onChange={(e) => setTopUpNote(e.target.value)}
                  placeholder="e.g. BankPay opening balance added"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTopUpModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={topUpSaving}
                  className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {topUpSaving ? 'Saving...' : 'Save Wallet Balance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
