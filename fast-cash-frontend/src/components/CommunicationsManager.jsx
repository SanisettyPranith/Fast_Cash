import React, { useState, useEffect, useCallback } from 'react';
import {
  getInternalMessages,
  createInternalMessage,
  acknowledgeInternalMessage,
  replyInternalMessage,
  resolveInternalMessage,
} from '../api';

const TYPE_BADGES = {
  ANNOUNCEMENT: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  ESCALATION: 'bg-rose-100 text-rose-800 border-rose-300',
  CLARIFICATION: 'bg-amber-100 text-amber-800 border-amber-300',
  HANDOVER: 'bg-emerald-100 text-emerald-800 border-emerald-300',
};

export default function CommunicationsManager({
  activeBranch = 'Vijayawada',
  role = 'staff',
  currentUser = '',
  loginUsername = '',
}) {
  const isAdmin = (role || '').toLowerCase() === 'admin';
  const isAdminOrLead = isAdmin || (role || '').toLowerCase() === 'team_lead';
  const actorName = (loginUsername || currentUser || role || 'Staff').trim();

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filterType, setFilterType] = useState('ALL');
  const [messageType, setMessageType] = useState(isAdminOrLead ? 'ANNOUNCEMENT' : 'CLARIFICATION');
  const [recipientRole, setRecipientRole] = useState('ALL');
  const [relatedRef, setRelatedRef] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [requiresAck, setRequiresAck] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState({});

  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getInternalMessages({ branch: activeBranch });
      if (Array.isArray(res?.data)) {
        setMessages(res.data);
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, [activeBranch]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) return;
    setSubmitting(true);
    try {
      await createInternalMessage({
        branch: activeBranch || 'Vijayawada',
        message_type: messageType,
        recipient_role: recipientRole,
        related_ref: relatedRef.trim(),
        subject: subject.trim(),
        body: body.trim(),
        requires_ack: requiresAck,
      });
      setSubject('');
      setBody('');
      setRelatedRef('');
      await loadMessages();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Failed to post message.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (id) => {
    const text = String(replyDrafts[id] || '').trim();
    if (!text) return;
    try {
      await replyInternalMessage(id, text);
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      await loadMessages();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Failed to send reply.');
    }
  };

  const filtered = (messages || []).filter((m) => filterType === 'ALL' || m.message_type === filterType);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">
              💬 Team Lead ↔ Staff ↔ Admin Communications ({activeBranch})
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Post branch announcements, escalations, transaction clarifications, and shift handovers with acknowledgment tracking.
            </p>
          </div>
          <button
            type="button"
            onClick={loadMessages}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            {loading ? 'Refreshing...' : '🔄 Refresh'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Message Type</label>
              <select
                aria-label="Message Type"
                value={messageType}
                onChange={(e) => setMessageType(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold"
              >
                {isAdminOrLead && <option value="ANNOUNCEMENT">Announcement</option>}
                <option value="CLARIFICATION">Clarification / Question</option>
                <option value="ESCALATION">Escalation / Urgent Issue</option>
                <option value="HANDOVER">Shift Handover Note</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Target Audience</label>
              <select
                aria-label="Target Audience"
                value={recipientRole}
                onChange={(e) => setRecipientRole(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold"
              >
                <option value="ALL">All Branch Members</option>
                <option value="TEAM_LEAD">Team Lead Only</option>
                <option value="ADMIN">Admin Only</option>
                <option value="STAFF">Branch Staff</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Related Entry Ref (Optional)</label>
              <input
                type="text"
                value={relatedRef}
                onChange={(e) => setRelatedRef(e.target.value)}
                placeholder="e.g. TXN#575 or Bill#22"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Subject *</label>
            <input
              type="text"
              aria-label="Message Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. HDFC Portal Maintenance / Pending Payout #575 Clarification"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Message Details *</label>
            <textarea
              rows={2}
              aria-label="Message Body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Enter instructions, escalation reason, or shift handover details..."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
              required
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={requiresAck}
                onChange={(e) => setRequiresAck(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Require Read Acknowledgment</span>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Sending...' : '📤 Post Message'}
            </button>
          </div>
        </form>
      </div>

      {/* Threads List */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-base font-extrabold text-slate-900">Messages &amp; Threads ({filtered.length})</h4>
          <select
            aria-label="Filter Message Type"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white"
          >
            <option value="ALL">All Types</option>
            <option value="ANNOUNCEMENT">Announcements</option>
            <option value="CLARIFICATION">Clarifications</option>
            <option value="ESCALATION">Escalations</option>
            <option value="HANDOVER">Shift Handover</option>
          </select>
        </div>

        {filtered.length > 0 ? (
          <div className="space-y-3">
            {filtered.map((msg) => {
              const acks = Array.isArray(msg.acknowledged_by) ? msg.acknowledged_by : [];
              const hasAcked = acks.some((a) => String(a).toLowerCase() === actorName.toLowerCase());
              const replies = Array.isArray(msg.replies) ? msg.replies : [];
              return (
                <div key={msg.id} className="border border-slate-200 rounded-2xl p-4 space-y-2.5 bg-slate-50/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${TYPE_BADGES[msg.message_type] || 'bg-slate-100 text-slate-700'}`}>
                        {msg.message_type}
                      </span>
                      <span className="font-extrabold text-slate-900 text-sm">{msg.subject}</span>
                      {msg.related_ref && (
                        <span className="font-mono text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded">
                          {msg.related_ref}
                        </span>
                      )}
                      {msg.is_resolved && (
                        <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                          ✓ Resolved
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-semibold">
                      From <strong className="text-slate-800">{msg.sender_name}</strong> ({msg.sender_role}) • To {msg.recipient_role}
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 whitespace-pre-line">{msg.body}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {msg.requires_ack && (
                        <button
                          type="button"
                          onClick={async () => {
                            await acknowledgeInternalMessage(msg.id);
                            await loadMessages();
                          }}
                          disabled={hasAcked}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            hasAcked
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-white hover:bg-indigo-50 text-indigo-700 border-indigo-300 cursor-pointer'
                          }`}
                        >
                          {hasAcked ? '✓ Acknowledged' : '👁️ Acknowledge Read'} ({acks.length})
                        </button>
                      )}
                      {isAdminOrLead && (
                        <button
                          type="button"
                          onClick={async () => {
                            await resolveInternalMessage(msg.id);
                            await loadMessages();
                          }}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer"
                        >
                          {msg.is_resolved ? 'Reopen Thread' : 'Mark Resolved'}
                        </button>
                      )}
                    </div>
                    {acks.length > 0 && (
                      <span className="text-[10px] text-slate-500">Seen by: {acks.join(', ')}</span>
                    )}
                  </div>

                  {replies.length > 0 && (
                    <div className="pl-4 border-l-2 border-indigo-200 space-y-1.5 pt-1">
                      {replies.map((r, rIdx) => (
                        <div key={rIdx} className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs">
                          <strong className="text-indigo-900">{r.sender}</strong>{' '}
                          <span className="text-[10px] text-slate-400">({r.role})</span>:{' '}
                          <span className="text-slate-700">{r.text}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={replyDrafts[msg.id] || ''}
                      onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))}
                      placeholder="Write a reply..."
                      className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleReply(msg.id)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-8 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
            No messages in {activeBranch} yet.
          </div>
        )}
      </div>
    </div>
  );
}
