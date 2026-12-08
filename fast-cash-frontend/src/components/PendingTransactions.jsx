import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  discardPendingDraft,
  removeLocalPendingDraft,
  getBackdateApprovals,
  approveBackdateRequest,
  rejectBackdateRequest,
  formatTimestampIST,
} from '../api';

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatSavedAt = (raw) => {
  if (!raw) return 'Just now';
  try {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(raw);
  }
};

export function computePendingTransactionsSummary({
  drafts = [],
  transactions = [],
  billingTransactions = [],
  showBillingItems = false,
}) {
  const pendingMultipleSwipes = [];
  const pendingCustomerPayouts = [];

  (transactions || []).forEach((tx) => {
    const splits = Array.isArray(tx.swipe_splits) ? tx.swipe_splits : [];
    const swipedTotal = splits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
    const remainingSwipe =
      splits.length > 0 ? Math.max(0, Number(tx.amount || 0) - swipedTotal) : 0;

    if (splits.length > 0 && remainingSwipe > 0.01) {
      pendingMultipleSwipes.push({
        tx,
        splitsCount: splits.length,
        swipedTotal,
        remainingSwipe,
      });
      return;
    }

    const pendingPayout = Number(tx.pending_customer_payout || 0);
    if (pendingPayout > 0.01) {
      pendingCustomerPayouts.push({ tx, pendingPayout });
    }
  });

  const incompleteBills = showBillingItems
    ? (billingTransactions || [])
        .map((bill) => {
          const pendingDue = Number(bill.pending_amount || 0);
          const swipeSplits = Array.isArray(bill.swipe_splits) ? bill.swipe_splits : [];
          const swipedPrincipal =
            swipeSplits.length > 0
              ? swipeSplits.reduce((acc, s) => {
                  const amt = Number(s?.amount || 0);
                  const isWc =
                    Boolean(s?.with_charges) ||
                    String(s?.swipe_mode || '').toUpperCase() === 'WITH_CHARGES';
                  if (!isWc) return acc + amt;
                  if (s?.base_amount !== undefined && s?.base_amount !== null) {
                    return acc + Number(s.base_amount || 0);
                  }
                  if (s?.cust_charge !== undefined && s?.cust_charge !== null) {
                    return acc + Math.max(0, amt - Number(s.cust_charge || 0));
                  }
                  const r = Number(s?.cust_rate || 0) / 100;
                  return acc + (r > 0 ? amt / (1 + r + r * r) : amt);
                }, 0)
              : Number(bill.total_swipe_amount || 0);
          const rawRemainingSwipe = Math.max(
            0,
            Number(bill.total_bill_amount || 0) - swipedPrincipal
          );
          const remainingSwipe = bill.include_pending_swipe ? 0 : rawRemainingSwipe;
          if (pendingDue <= 0.01 && remainingSwipe <= 0.01) return null;
          return { bill, pendingDue, remainingSwipe };
        })
        .filter(Boolean)
    : [];

  const draftList = Array.isArray(drafts) ? drafts : [];
  const totalPendingCount =
    pendingMultipleSwipes.length +
    pendingCustomerPayouts.length +
    incompleteBills.length +
    draftList.length;

  return {
    pendingMultipleSwipes,
    pendingCustomerPayouts,
    incompleteBills,
    totalPendingCount,
  };
}

export default function PendingTransactions({
  drafts = [],
  transactions = [],
  billingTransactions = [],
  activeBranch = 'Vijayawada',
  role = 'admin',
  currentUser = '',
  canAccessBilling = false,
  onResume,
  onReload,
  onDraftsChanged,
}) {
  const [discardingKey, setDiscardingKey] = useState('');
  const [backdateRequests, setBackdateRequests] = useState([]);
  const [backdateBusyId, setBackdateBusyId] = useState(null);
  const [backdateError, setBackdateError] = useState('');
  const showBillingItems = role !== 'staff' || Boolean(canAccessBilling);
  const canReviewBackdate = role === 'team_lead' || role === 'admin';

  const loadBackdateRequests = useCallback(async () => {
    try {
      const res = await getBackdateApprovals({
        branch: activeBranch && activeBranch !== 'All' ? activeBranch : '',
      });
      if (Array.isArray(res?.data)) setBackdateRequests(res.data);
    } catch {
      setBackdateRequests([]);
    }
  }, [activeBranch]);

  useEffect(() => {
    loadBackdateRequests();
  }, [loadBackdateRequests, drafts, transactions]);

  const handleApproveBackdate = async (id) => {
    setBackdateBusyId(id);
    setBackdateError('');
    try {
      await approveBackdateRequest(id);
      await loadBackdateRequests();
      if (onReload) await onReload();
    } catch (err) {
      setBackdateError(err?.response?.data?.detail || 'Failed to approve backdated request.');
      await loadBackdateRequests();
    } finally {
      setBackdateBusyId(null);
    }
  };

  const handleRejectBackdate = async (id) => {
    setBackdateBusyId(id);
    setBackdateError('');
    try {
      await rejectBackdateRequest(id, 'Rejected by reviewer');
      await loadBackdateRequests();
      if (onReload) await onReload();
    } catch (err) {
      setBackdateError(err?.response?.data?.detail || 'Failed to reject backdated request.');
      await loadBackdateRequests();
    } finally {
      setBackdateBusyId(null);
    }
  };

  const pendingBackdateCount = useMemo(
    () => backdateRequests.filter((r) => r.status === 'PENDING').length,
    [backdateRequests]
  );

  const {
    pendingMultipleSwipes,
    pendingCustomerPayouts,
    incompleteBills,
    totalPendingCount,
  } = useMemo(
    () =>
      computePendingTransactionsSummary({
        drafts,
        transactions,
        billingTransactions,
        showBillingItems,
      }),
    [drafts, transactions, billingTransactions, showBillingItems]
  );

  const pendingBillPayDue = useMemo(
    () => incompleteBills.filter(({ pendingDue }) => pendingDue > 0.01),
    [incompleteBills]
  );

  const pendingBillLeftToSwipe = useMemo(
    () =>
      incompleteBills.filter(
        ({ pendingDue, remainingSwipe }) => pendingDue <= 0.01 && remainingSwipe > 0.01
      ),
    [incompleteBills]
  );

  const renderBillPendingTable = (items, emptyText) =>
    items.length > 0 ? (
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs text-slate-700">
          <thead className="bg-slate-900 text-white uppercase text-[11px]">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Staff</th>
              <th className="p-3">Customer</th>
              <th className="p-3 text-right">Bill Due (₹)</th>
              <th className="p-3 text-right">Pending Due</th>
              <th className="p-3 text-right">Left to Swipe</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map(({ bill, pendingDue, remainingSwipe }) => (
              <tr key={bill.id} className="hover:bg-slate-50">
                <td className="p-3 font-mono whitespace-nowrap">
                  <div>{bill.date}</div>
                  {bill.created_at && (
                    <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                      {formatTimestampIST(bill.created_at, { timeOnly: true })}
                    </div>
                  )}
                </td>
                <td className="p-3 font-bold uppercase">{bill.employee_name || '—'}</td>
                <td className="p-3 font-semibold">
                  {bill.customer_name || '—'}
                  {bill.cc_last_4 ? ` [${bill.cc_last_4}]` : ''}
                </td>
                <td className="p-3 text-right font-bold">{formatINR(bill.total_bill_amount)}</td>
                <td className="p-3 text-right font-extrabold text-amber-700">
                  {pendingDue > 0.01 ? formatINR(pendingDue) : '✓ Paid'}
                </td>
                <td className="p-3 text-right font-extrabold text-purple-700">
                  {remainingSwipe > 0.01 ? formatINR(remainingSwipe) : '—'}
                </td>
                <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() =>
                      onResume &&
                      onResume({ targetTab: 'billing', billingItem: bill, action: 'edit' })
                    }
                    className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 cursor-pointer"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onResume &&
                      onResume({ targetTab: 'billing', billingItem: bill, action: 'resume' })
                    }
                    className="px-3 py-1 rounded-md text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                  >
                    ▶ Resume Bill
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <div className="text-center py-6 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
        {emptyText}
      </div>
    );

  const handleDiscardDraft = async (draft) => {
    if (!draft?.draft_key) return;
    if (!window.confirm('Discard this saved draft entry?')) return;
    setDiscardingKey(draft.draft_key);
    try {
      removeLocalPendingDraft(draft.draft_key);
      if (typeof onDraftsChanged === 'function') onDraftsChanged();
      await discardPendingDraft(draft.draft_key).catch(() => {});
      if (typeof onReload === 'function') await onReload();
    } finally {
      setDiscardingKey('');
    }
  };

  const handleResumeDraft = (draft) => {
    if (typeof onResume !== 'function' || !draft) return;
    const entryType = String(draft.entry_type || 'SWIPE').toUpperCase();
    const targetTab =
      entryType === 'CARD_TO_CARD'
        ? 'card-to-card'
        : entryType === 'BILLING'
          ? 'billing'
          : 'transactions';
    onResume({ targetTab, draft });
  };

  const pendingSummaryTotals = useMemo(() => {
    const multiSwipeRemaining = pendingMultipleSwipes.reduce(
      (acc, item) => acc + (Number(item.remainingSwipe) || 0),
      0
    );
    const customerPayoutPending = pendingCustomerPayouts.reduce(
      (acc, item) => acc + (Number(item.pendingPayout) || 0),
      0
    );
    const billDuePending = incompleteBills.reduce(
      (acc, item) => acc + (item.pendingDue > 0.01 ? Number(item.pendingDue) : 0),
      0
    );
    const billDueCount = incompleteBills.filter((item) => item.pendingDue > 0.01).length;
    const billSwipePending = incompleteBills.reduce(
      (acc, item) => acc + (item.remainingSwipe > 0.01 ? Number(item.remainingSwipe) : 0),
      0
    );
    const billSwipeCount = incompleteBills.filter((item) => item.remainingSwipe > 0.01).length;
    return {
      multiSwipeRemaining,
      customerPayoutPending,
      billDuePending,
      billDueCount,
      billSwipePending,
      billSwipeCount,
    };
  }, [pendingMultipleSwipes, pendingCustomerPayouts, incompleteBills]);

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">
              ⏳ Pending Transactions ({activeBranch})
            </h3>
            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-full">
              {totalPendingCount + pendingBackdateCount} Pending
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Review and complete pending multiple swipes, pending customer payouts, credit bill payment cases, and saved drafts under each section.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (typeof onReload === 'function') onReload();
          }}
          className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3.5 py-2 rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
        >
          🔄 Refresh Pending List
        </button>
      </div>

      {/* Top Pending Amount Summary Cards */}
      <div
        data-testid="pending-summary-cards-grid"
        className={`grid grid-cols-1 sm:grid-cols-2 ${showBillingItems ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-3`}
      >
        <div
          data-testid="pending-multi-swipe-card"
          className="bg-white rounded-xl shadow-sm border border-purple-200 p-4 space-y-1"
        >
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-800 block">
            💳 Pending in Multiple Swipes
          </span>
          <p className="text-xl sm:text-2xl font-black text-purple-900">
            {formatINR(pendingSummaryTotals.multiSwipeRemaining)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            {pendingMultipleSwipes.length} {pendingMultipleSwipes.length === 1 ? 'transaction' : 'transactions'} remaining to swipe
          </p>
        </div>

        <div
          data-testid="pending-customer-payout-card"
          className="bg-white rounded-xl shadow-sm border border-indigo-200 p-4 space-y-1"
        >
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-800 block">
            💸 Pending Customer Payouts
          </span>
          <p className="text-xl sm:text-2xl font-black text-indigo-900">
            {formatINR(pendingSummaryTotals.customerPayoutPending)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            {pendingCustomerPayouts.length} {pendingCustomerPayouts.length === 1 ? 'payout' : 'payouts'} pending to customer
          </p>
        </div>

        {showBillingItems && (
          <>
            <div
              data-testid="pending-bill-due-card"
              className="bg-amber-50/70 rounded-xl shadow-sm border-2 border-amber-300 p-4 space-y-1"
            >
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900 block">
                🧾 Pending Amount to Bill Due Pay
              </span>
              <p className="text-xl sm:text-2xl font-black text-amber-800">
                {formatINR(pendingSummaryTotals.billDuePending)}
              </p>
              <p className="text-[11px] font-semibold text-amber-800/80">
                {pendingSummaryTotals.billDueCount} {pendingSummaryTotals.billDueCount === 1 ? 'bill' : 'bills'} waiting due payment
              </p>
            </div>

            <div
              data-testid="pending-bill-swipe-card"
              className="bg-purple-50/70 rounded-xl shadow-sm border-2 border-purple-300 p-4 space-y-1"
            >
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-900 block">
                💳 Pending Amount to Swipe (Bill Payments)
              </span>
              <p className="text-xl sm:text-2xl font-black text-purple-800">
                {formatINR(pendingSummaryTotals.billSwipePending)}
              </p>
              <p className="text-[11px] font-semibold text-purple-800/80">
                {pendingSummaryTotals.billSwipeCount} {pendingSummaryTotals.billSwipeCount === 1 ? 'bill' : 'bills'} left to swipe
              </p>
            </div>
          </>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-rose-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <span>Backdated Entry Permission Requests</span>
              <span className="text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200 px-2 py-0.5 rounded-full">
                {pendingBackdateCount}
              </span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Past-date entries require explicit Team Lead permission before staff can commit them.
            </p>
          </div>
          <button
            type="button"
            onClick={loadBackdateRequests}
            className="px-3 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 cursor-pointer"
          >
            Refresh
          </button>
        </div>

        {backdateError && (
          <div className="bg-rose-50 border border-rose-300 text-rose-700 text-xs font-bold rounded-lg px-3 py-2">
            {backdateError}
          </div>
        )}

        {backdateRequests.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-900 text-white uppercase text-[11px]">
                <tr>
                  <th className="p-3">Requested At</th>
                  <th className="p-3">Staff</th>
                  <th className="p-3">Entry Type</th>
                  <th className="p-3">Target Past Date</th>
                  <th className="p-3">Reason &amp; Summary</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {backdateRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono text-[11px] whitespace-nowrap">{formatTimestampIST(req.created_at)}</td>
                    <td className="p-3 font-bold uppercase text-slate-900">{req.requested_by}</td>
                    <td className="p-3 font-bold">{req.entry_type}</td>
                    <td className="p-3 font-mono font-bold text-indigo-700">{req.target_date}</td>
                    <td className="p-3">
                      <div className="font-medium text-slate-800">{req.reason || '—'}</div>
                      {req.payload_summary && <div className="text-[11px] text-slate-500">{req.payload_summary}</div>}
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                          req.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : req.status === 'APPROVED' || req.status === 'USED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : 'bg-rose-50 text-rose-700 border-rose-300'
                        }`}
                      >
                        {req.status}
                      </span>
                      {req.reviewed_by && (
                        <div className="text-[10px] text-slate-500 mt-0.5">by {req.reviewed_by}</div>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                      {canReviewBackdate && req.status === 'PENDING' ? (
                        <>
                          <button
                            type="button"
                            disabled={backdateBusyId === req.id}
                            onClick={() => handleApproveBackdate(req.id)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={backdateBusyId === req.id}
                            onClick={() => handleRejectBackdate(req.id)}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-6 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
            No backdated entry permission requests.
          </div>
        )}
      </div>

      {/* Section 1: Pending Multiple Swipes */}
      <div className="bg-white rounded-xl shadow-sm border border-purple-200 p-4 sm:p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <span>💳 Pending in Multiple Swipes</span>
            <span className="text-xs font-bold bg-purple-50 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-full">
              {pendingMultipleSwipes.length}
            </span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Multiple-swipe transactions where the total swiped amount has not yet reached the Principal Amount limit.
          </p>
        </div>

        {pendingMultipleSwipes.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-900 text-white uppercase text-[11px]">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Staff</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3 text-right">Principal Limit (₹)</th>
                  <th className="p-3 text-right">Swiped Done</th>
                  <th className="p-3 text-right">Remaining to Swipe</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingMultipleSwipes.map(({ tx, splitsCount, swipedTotal, remainingSwipe }) => (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono whitespace-nowrap">
                      <div>{tx.date}</div>
                      {tx.created_at && (
                        <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                          {formatTimestampIST(tx.created_at, { timeOnly: true })}
                        </div>
                      )}
                    </td>
                    <td className="p-3 font-bold uppercase">{tx.client_name || '—'}</td>
                    <td className="p-3 font-semibold">
                      {tx.customer_name || '—'}
                      {tx.last_4_digits ? ` [${tx.last_4_digits}]` : ''}
                    </td>
                    <td className="p-3 text-right font-bold">{formatINR(tx.amount)}</td>
                    <td className="p-3 text-right font-bold text-emerald-700">
                      {formatINR(swipedTotal)} ({splitsCount} {splitsCount === 1 ? 'split' : 'splits'})
                    </td>
                    <td className="p-3 text-right font-extrabold text-purple-700">
                      {formatINR(remainingSwipe)}
                    </td>
                    <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onResume && onResume({ targetTab: 'transactions', tx, action: 'edit' })
                        }
                        className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 cursor-pointer"
                      >
                        ✏️ Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onResume && onResume({ targetTab: 'transactions', tx, action: 'swipe_more' })
                        }
                        className="px-3 py-1 rounded-md text-[11px] font-bold bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
                      >
                        💳 + Add Swipe
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-6 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
            No pending multiple-swipe transactions.
          </div>
        )}
      </div>

      {/* Section 2: Pending Customer Payouts */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <span>💸 Pending Customer Payouts</span>
            <span className="text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-full">
              {pendingCustomerPayouts.length}
            </span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Completed swipe entries with remaining customer payout balance to send.
          </p>
        </div>

        {pendingCustomerPayouts.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-900 text-white uppercase text-[11px]">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Staff</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Gateway</th>
                  <th className="p-3 text-right">Principal (₹)</th>
                  <th className="p-3 text-right">Pending Payout</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingCustomerPayouts.map(({ tx, pendingPayout }) => (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono whitespace-nowrap">
                      <div>{tx.date}</div>
                      {tx.created_at && (
                        <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                          {formatTimestampIST(tx.created_at, { timeOnly: true })}
                        </div>
                      )}
                    </td>
                    <td className="p-3 font-bold uppercase">{tx.client_name || '—'}</td>
                    <td className="p-3 font-semibold">
                      {tx.customer_name || '—'}
                      {tx.last_4_digits ? ` [${tx.last_4_digits}]` : ''}
                    </td>
                    <td className="p-3 font-bold">{tx.payment_mode || '—'}</td>
                    <td className="p-3 text-right font-bold">{formatINR(tx.amount)}</td>
                    <td className="p-3 text-right font-extrabold text-amber-700">
                      {formatINR(pendingPayout)}
                    </td>
                    <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onResume && onResume({ targetTab: 'transactions', tx, action: 'edit' })
                        }
                        className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 cursor-pointer"
                      >
                        ✏️ Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onResume && onResume({ targetTab: 'transactions', tx, action: 'pay_pending' })
                        }
                        className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                      >
                        💸 Pay Pending
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-6 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
            No pending customer payouts in Credit Swipe.
          </div>
        )}
      </div>

      {/* Section 3A & 3B: Pending Credit Bill Payments separated into Pay Bill Due vs Leftover Money to Swipe */}
      {showBillingItems && (
        <>
          <div className="bg-white rounded-xl shadow-sm border border-amber-200 p-4 sm:p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <span>🧾 Pending Bill Payments — Need to Pay Bill Due</span>
                <span className="text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">
                  {pendingBillPayDue.length}
                </span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Bill is not paid fully yet. Open and pay the remaining bill due.
              </p>
            </div>
            {renderBillPendingTable(pendingBillPayDue, 'No bills waiting for bill due payment.')}
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-purple-200 p-4 sm:p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <span>💳 Pending Bill Payments — Leftover Money to Swipe</span>
                <span className="text-xs font-bold bg-purple-50 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-full">
                  {pendingBillLeftToSwipe.length}
                </span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Bill is already paid. Swipe the remaining money from the customer&apos;s card.
              </p>
            </div>
            {renderBillPendingTable(pendingBillLeftToSwipe, 'No bills with leftover money to swipe.')}
          </div>
        </>
      )}

      {/* Section 4: Saved Draft Entries */}
      <div className="bg-white rounded-xl shadow-sm border border-amber-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <span>📝 Saved Draft Entries</span>
              <span className="text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">
                {drafts.length}
              </span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Unfinished form drafts saved automatically. Click &quot;Resume Entry&quot; to reopen and finish.
            </p>
          </div>
        </div>

        {drafts.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {drafts.map((draft) => {
              const f = draft.form_data || {};
              const entryType = String(draft.entry_type || 'SWIPE').toUpperCase();
              const badgeLabel =
                entryType === 'CARD_TO_CARD'
                  ? '🔄 Card to Card Draft'
                  : entryType === 'BILLING'
                    ? '🧾 Bill Payment Draft'
                    : '💳 Credit Swipe Draft';
              const badgeClass =
                entryType === 'CARD_TO_CARD'
                  ? 'bg-purple-50 text-purple-800 border-purple-200'
                  : entryType === 'BILLING'
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200';
              const last4 = f.last4Digits || f.sourceCardLast4 || '';
              const displayAmt = Number(draft.amount || f.principalAmount || 0);
              const displayPhone = draft.customer_phone || f.customerPhone || '';
              const displayCustomer = draft.customer_name || f.customerName || 'Unnamed Customer';

              return (
                <div
                  key={draft.draft_key}
                  data-testid={`pending-draft-card-${draft.draft_key}`}
                  className="bg-amber-50/40 border border-amber-200 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${badgeClass}`}>
                        {badgeLabel}
                      </span>
                      <span className="text-[11px] text-slate-500 font-medium">
                        Saved: {formatSavedAt(draft.updated_at)}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pt-1">
                      <h5 className="font-extrabold text-slate-900 uppercase text-sm truncate">
                        {displayCustomer}
                      </h5>
                      <span className="font-black text-indigo-800 text-base shrink-0">
                        {formatINR(displayAmt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      {displayPhone && (
                        <span className="font-mono bg-white border border-slate-200 px-2 py-0.5 rounded">
                          📞 {displayPhone}
                        </span>
                      )}
                      {last4 && (
                        <span className="font-mono font-bold bg-white border border-slate-200 px-2 py-0.5 rounded">
                          Card [{last4}]
                        </span>
                      )}
                      {(draft.gateway || f.paymentMode) && (
                        <span className="font-bold bg-white border border-slate-200 px-2 py-0.5 rounded">
                          {draft.gateway || f.paymentMode}
                        </span>
                      )}
                      {(draft.staff_name || f.clientName) && (
                        <span className="text-[11px] font-semibold text-slate-500">
                          Staff: {draft.staff_name || f.clientName}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-amber-200/70">
                    <button
                      type="button"
                      onClick={() => handleDiscardDraft(draft)}
                      disabled={discardingKey === draft.draft_key}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 transition cursor-pointer disabled:opacity-50"
                    >
                      🗑️ Discard
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResumeDraft(draft)}
                      className="px-4 py-1.5 rounded-lg text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs transition cursor-pointer"
                    >
                      ▶ Resume Entry
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-6 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
            No saved draft entries right now.
          </div>
        )}
      </div>
    </div>
  );
}
