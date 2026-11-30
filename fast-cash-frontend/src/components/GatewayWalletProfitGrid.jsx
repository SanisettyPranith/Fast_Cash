import React, { useMemo } from 'react';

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
  platformCharges = [],
  selectedDate = '',
  selectedYear = 'ALL',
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
        swipeProfit: 0,
        billProfit: 0,
        totalProfit: 0,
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

  // 1. Aggregate profits from Card Swipe transactions
  (transactions || []).forEach((tx) => {
    if (!matchesDateFilter(tx.date)) return;
    const gwName = tx.payment_mode || tx.transaction_type || 'OTHER';
    const bkt = ensureBucket(gwName);
    const prof = Number(tx.profit_made || 0);
    bkt.swipeProfit += prof;
    bkt.totalProfit += prof;
    bkt.txCount += 1;
  });

  // 2. Aggregate profits from Bills Management swipe splits
  (billingTransactions || []).forEach((bill) => {
    if (!matchesDateFilter(bill.date)) return;
    const splits = Array.isArray(bill.swipe_splits) ? bill.swipe_splits : [];
    if (splits.length > 0) {
      let splitProfitUsed = false;
      splits.forEach((sw) => {
        if (sw && (sw.profit !== undefined && sw.profit !== null)) {
          splitProfitUsed = true;
        }
        const gwName = (sw && sw.gateway) || bill.mode_of_pay || 'OTHER';
        const bkt = ensureBucket(gwName);
        const prof = Number((sw && sw.profit) || 0);
        bkt.billProfit += prof;
        bkt.totalProfit += prof;
        bkt.txCount += 1;
      });
      if (!splitProfitUsed && Number(bill.total_profit || 0) !== 0) {
        const bkt = ensureBucket(splits[0]?.gateway || bill.mode_of_pay || 'OTHER');
        const prof = Number(bill.total_profit || 0);
        bkt.billProfit += prof;
        bkt.totalProfit += prof;
      }
    } else if (Number(bill.total_profit || 0) !== 0) {
      const bkt = ensureBucket(bill.mode_of_pay || 'OTHER');
      const prof = Number(bill.total_profit || 0);
      bkt.billProfit += prof;
      bkt.totalProfit += prof;
      bkt.txCount += 1;
    }
  });

  return orderedNames
    .concat(Object.keys(buckets).filter((k) => !orderedNames.includes(k)))
    .filter((name, i, arr) => arr.indexOf(name) === i && buckets[name])
    .map((name) => buckets[name]);
}

export default function GatewayWalletProfitGrid({
  transactions = [],
  billingTransactions = [],
  platformCharges = [],
  selectedDate = '',
  selectedYear = 'ALL',
  isAdmin = false,
}) {
  const wallets = useMemo(
    () =>
      computeGatewayWalletProfits({
        transactions,
        billingTransactions,
        platformCharges,
        selectedDate,
        selectedYear,
      }),
    [transactions, billingTransactions, platformCharges, selectedDate, selectedYear]
  );

  const combinedTotal = useMemo(
    () => wallets.reduce((acc, w) => acc + w.totalProfit, 0),
    [wallets]
  );

  if (!isAdmin) return null;

  return (
    <div
      data-testid="gateway-wallet-profit-grid"
      className="bg-slate-50/90 border border-slate-200 rounded-xl p-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
            👛 Website Gateway Wallets Profit (Swipes + Bills)
          </span>
          <span className="text-[10px] font-semibold bg-white text-slate-500 border border-slate-200 px-2 py-0.5 rounded-full">
            {selectedDate ? selectedDate : selectedYear === 'ALL' ? 'All Dates' : selectedYear}
          </span>
        </div>
        <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">
          Total Wallet Profit: {formatINR(combinedTotal)}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2">
        {wallets.map((w) => {
          const isNeg = w.totalProfit < -0.005;
          const isPos = w.totalProfit > 0.005;
          return (
            <div
              key={w.gateway}
              data-testid={`wallet-card-${w.gateway}`}
              className={`bg-white px-2.5 py-2 rounded-lg border shadow-2xs transition ${
                isPos
                  ? 'border-emerald-200/90'
                  : isNeg
                    ? 'border-rose-200'
                    : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] uppercase font-extrabold text-slate-700 truncate">
                  {w.walletTitle}
                </span>
                <span className="text-[9px] font-bold text-slate-400 shrink-0">
                  {w.txCount}x
                </span>
              </div>
              <p
                className={`text-sm font-extrabold mt-0.5 leading-tight ${
                  isPos
                    ? 'text-emerald-700'
                    : isNeg
                      ? 'text-rose-600'
                      : 'text-slate-500'
                }`}
              >
                {formatINR(w.totalProfit)}
              </p>
              <div className="text-[9px] text-slate-400 font-medium mt-0.5 truncate">
                Swipe: ₹{w.swipeProfit.toLocaleString('en-IN')} • Bill: ₹{w.billProfit.toLocaleString('en-IN')}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
