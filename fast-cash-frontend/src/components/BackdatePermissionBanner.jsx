import React, { useEffect, useState, useCallback } from 'react';
import { createBackdateApproval, getBackdateApprovals, formatTimestampIST } from '../api';

export default function BackdatePermissionBanner({
  targetDate = '',
  entryType = 'SWIPE',
  branch = 'Vijayawada',
  role = 'staff',
  summary = '',
  onApprovalReady,
  onTeamLeadReasonChange,
  onRequestSent,
}) {
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const isBackdated = Boolean(targetDate && targetDate < todayStr);

  const [approvals, setApprovals] = useState([]);
  const [reason, setReason] = useState('');
  const [tlReason, setTlReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');

  const fetchApprovals = useCallback(async () => {
    if (!isBackdated || role !== 'staff') return;
    try {
      const res = await getBackdateApprovals({
        branch: branch || '',
        entry_type: entryType,
      });
      if (Array.isArray(res?.data)) {
        setApprovals(res.data);
      }
    } catch {
      setApprovals([]);
    }
  }, [isBackdated, role, branch, entryType]);

  useEffect(() => {
    fetchApprovals();
  }, [fetchApprovals, targetDate]);

  const approvedMatch = approvals.find(
    (a) => a.status === 'APPROVED' && String(a.target_date) === String(targetDate)
  );
  const pendingMatch = approvals.find(
    (a) => a.status === 'PENDING' && String(a.target_date) === String(targetDate)
  );
  const rejectedMatch = approvals.find(
    (a) => a.status === 'REJECTED' && String(a.target_date) === String(targetDate)
  );

  useEffect(() => {
    if (onApprovalReady) {
      onApprovalReady(approvedMatch ? approvedMatch.id : null);
    }
  }, [approvedMatch, onApprovalReady]);

  if (!isBackdated) return null;

  if (role === 'admin') {
    return (
      <div className="md:col-span-2 bg-indigo-50 border border-indigo-200 rounded-xl px-3.5 py-2.5 text-xs text-indigo-800 flex items-center justify-between gap-2">
        <span className="font-bold">Admin Backdated Entry Mode ({targetDate})</span>
        <span className="text-[11px] font-medium text-indigo-600">Authorized by Admin privilege</span>
      </div>
    );
  }

  if (role === 'team_lead') {
    return (
      <div className="md:col-span-2 bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-amber-900">
            Team Lead Backdated Entry ({targetDate})
          </span>
          <span className="text-[11px] font-bold text-amber-700">Logged in Audit Trail</span>
        </div>
        <input
          type="text"
          value={tlReason}
          onChange={(e) => {
            setTlReason(e.target.value);
            if (onTeamLeadReasonChange) onTeamLeadReasonChange(e.target.value);
          }}
          placeholder="Enter reason for backdated entry *"
          className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-slate-800"
        />
      </div>
    );
  }

  const handleRequestApproval = async () => {
    setSubmitting(true);
    setFeedback('');
    try {
      const res = await createBackdateApproval({
        branch: branch || 'Vijayawada',
        entry_type: entryType,
        target_date: targetDate,
        reason: reason.trim() || 'Missed entry on original business date',
        payload_summary: summary || `${entryType} entry for ${targetDate}`,
      });
      setReason('');
      if (onRequestSent) {
        await onRequestSent(res?.data);
      }
      setFeedback('Request sent to Team Lead & entry saved in Pending Transactions.');
      await fetchApprovals();
    } catch (err) {
      setFeedback(err?.response?.data?.detail || 'Failed to send backdate approval request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (approvedMatch) {
    return (
      <div className="md:col-span-2 bg-emerald-50 border border-emerald-300 rounded-xl px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-extrabold">Team Lead Permission Approved</span> for{' '}
          <span className="font-mono font-bold">{targetDate}</span> by{' '}
          <span className="font-bold">{approvedMatch.reviewed_by || 'Team Lead'}</span>
          {approvedMatch.reviewed_at ? ` (${formatTimestampIST(approvedMatch.reviewed_at)})` : ''}
        </div>
        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">Ready to Commit</span>
      </div>
    );
  }

  return (
    <div className="md:col-span-2 bg-rose-50 border border-rose-300 rounded-xl p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-rose-900">
          Mandatory Team Lead Permission Required for Past Date ({targetDate})
        </span>
        <button
          type="button"
          onClick={fetchApprovals}
          className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
        >
          Refresh Status
        </button>
      </div>
      {pendingMatch ? (
        <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          Pending Team Lead Approval (Requested at {formatTimestampIST(pendingMatch.created_at)}). Wait for approval before submitting.
        </p>
      ) : (
        <>
          {rejectedMatch && (
            <p className="text-xs font-semibold text-rose-700">
              Previous request rejected by {rejectedMatch.reviewed_by || 'Team Lead'}: {rejectedMatch.review_note || 'No remark'}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for backdated entry (e.g. Missed swipe from yesterday)"
              className="flex-1 px-3 py-1.5 bg-white border border-rose-200 rounded-lg text-xs font-medium text-slate-800"
            />
            <button
              type="button"
              onClick={handleRequestApproval}
              disabled={submitting}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
            >
              {submitting ? 'Sending...' : 'Request Team Lead Permission'}
            </button>
          </div>
          {feedback && <p className="text-xs font-bold text-indigo-700">{feedback}</p>}
        </>
      )}
    </div>
  );
}
