import React, { useState, useMemo, useEffect, useRef } from 'react';
import axios from 'axios';
import { API_BASE_URL, getGatewayWallets, addBillingPayout } from '../api';
import GatewayWalletProfitGrid from './GatewayWalletProfitGrid';

export default function BillingManager({
  billingTransactions = [],
  transactions = [],
  activeBranch = 'Vijayawada',
  directory = [],
  platformCharges = [],
  role = 'admin',
  currentUser = '',
  canAccessBilling = false,
  reloadData,
  resumeRequest = null,
  onClearResumeRequest,
}) {
  const isAdmin = role === 'admin';
  const hasBillingAccess = role !== 'staff' || Boolean(canAccessBilling);
  const canApprove = role === 'admin' || role === 'team_lead';
  // Filters state
  const [selectedYear, setSelectedYear] = useState('ALL');
  const [selectedDate, setSelectedDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL, PENDING, COMPLETED
  const [searchQuery, setSearchQuery] = useState('');
  const [walletBalances, setWalletBalances] = useState([]);

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [resumeDraft, setResumeDraft] = useState(null);
  const [editingItem, setEditingItem] = useState(null); // active item being edited
  const [pendingPayItem, setPendingPayItem] = useState(null);
  const [pendingPayGateway, setPendingPayGateway] = useState('BANKPAY');
  const [pendingPayMethod, setPendingPayMethod] = useState('IMPS');
  const [pendingPayAmount, setPendingPayAmount] = useState('');
  const [pendingPaySaving, setPendingPaySaving] = useState(false);
  const [pendingPayError, setPendingPayError] = useState('');
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  const openPendingPayModal = (item) => {
    const rem = Number(item.pending_customer_payout || 0);
    const defaultGw = String(item.payout_gateway || item.mode_of_pay || 'BANKPAY').trim().toUpperCase();
    setPendingPayItem(item);
    setPendingPayGateway(defaultGw);
    setPendingPayMethod(item.payout_dest || 'IMPS');
    setPendingPayAmount(rem > 0 ? rem.toFixed(2) : '');
    setPendingPayError('');
  };

  const handleSavePendingPayout = async (e) => {
    e.preventDefault();
    if (!pendingPayItem) return;
    const amt = Number(pendingPayAmount || 0);
    if (amt <= 0) {
      setPendingPayError('Please enter an amount greater than ₹0.');
      return;
    }
    setPendingPaySaving(true);
    setPendingPayError('');
    try {
      await addBillingPayout(pendingPayItem.id, {
        gateway: pendingPayGateway,
        payment_method: pendingPayMethod,
        amount: amt,
        date: new Date().toISOString().split('T')[0],
      });
      setPendingPayItem(null);
      if (reloadData) await reloadData();
    } catch (err) {
      setPendingPayError(err?.response?.data?.detail || 'Failed to save pending customer payout.');
    } finally {
      setPendingPaySaving(false);
    }
  };

  const authHeaders = useMemo(
    () => ({
      'X-User-Role': role,
      'X-User-Branch': activeBranch,
      'X-User-Name': currentUser || role,
    }),
    [role, activeBranch, currentUser]
  );

  // New-customer approval requests state (for Admin, Team Lead, and Staff)
  const [approvalRequests, setApprovalRequests] = useState([]);
  const [reviewingApprovalId, setReviewingApprovalId] = useState(null);

  const fetchApprovalRequests = React.useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}billing-approvals/`, {
        params: { branch: activeBranch, role, username: currentUser || role },
        headers: authHeaders,
      });
      if (Array.isArray(res.data)) {
        setApprovalRequests(res.data);
      }
    } catch (err) {
      // Ignore offline/test errors silently
    }
  }, [activeBranch, role, currentUser, authHeaders]);

  useEffect(() => {
    if (!hasBillingAccess) return;
    fetchApprovalRequests();
    const timer = setInterval(fetchApprovalRequests, 6000);
    return () => clearInterval(timer);
  }, [fetchApprovalRequests, hasBillingAccess]);

  useEffect(() => {
    if (!resumeRequest) return;
    if (resumeRequest.billingItem) {
      setEditingItem(JSON.parse(JSON.stringify(resumeRequest.billingItem)));
    } else if (resumeRequest.draft?.form_data) {
      setResumeDraft(resumeRequest.draft.form_data);
      setShowAddModal(true);
    }
    if (typeof onClearResumeRequest === 'function') {
      onClearResumeRequest();
    }
  }, [resumeRequest, onClearResumeRequest]);

  const pendingApprovals = useMemo(
    () => (approvalRequests || []).filter((r) => r.status === 'PENDING'),
    [approvalRequests]
  );

  // For Staff: show today's active approval requests that haven't been converted into a billing case yet
  const staffActiveApprovals = useMemo(() => {
    if (role !== 'staff') return [];
    const todayIso = new Date().toISOString().split('T')[0];
    const existingKeys = new Set();
    (billingTransactions || []).forEach((b) => {
      if (b.date && b.date !== todayIso) return;
      const pDigits = String(b.customer_phone || '').replace(/\D/g, '');
      const l4 = String(b.cc_last_4 || '').replace(/\D/g, '');
      if (pDigits.length >= 10) existingKeys.add(`p:${pDigits.slice(-10)}`);
      if (l4.length >= 4) existingKeys.add(`l4:${l4.slice(-4)}`);
    });
    return (approvalRequests || []).filter((req) => {
      const pDigits = String(req.customer_phone || '').replace(/\D/g, '');
      const l4 = String(req.cc_last_4 || '').replace(/\D/g, '');
      if (pDigits.length >= 10 && existingKeys.has(`p:${pDigits.slice(-10)}`)) return false;
      if (l4.length >= 4 && existingKeys.has(`l4:${l4.slice(-4)}`)) return false;
      return true;
    });
  }, [role, approvalRequests, billingTransactions]);

  const handleReviewApproval = async (reqId, actionType) => {
    if (!canApprove || !reqId) return;
    setReviewingApprovalId(reqId);
    try {
      const res = await axios.post(
        `${API_BASE_URL}billing-approvals/${reqId}/${actionType}/`,
        {
          reviewed_by: currentUser || (role === 'admin' ? 'Administrator' : 'Team Lead'),
        },
        { headers: authHeaders }
      );
      if (res.data) {
        setApprovalRequests((prev) =>
          prev.map((r) => (r.id === reqId ? res.data : r))
        );
      }
      await fetchApprovalRequests();
      if (reloadData) await reloadData();
    } catch (err) {
      console.error(`Error trying to ${actionType} approval request:`, err);
      alert(err.response?.data?.detail || err.message || `Failed to ${actionType} request.`);
    } finally {
      setReviewingApprovalId(null);
    }
  };

  // Available staff options for the branch + currently logged-in user
  const staffOptions = useMemo(() => {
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

  // Available gateways / platforms from configured Charges
  const gatewayOptions = useMemo(() => {
    if (platformCharges && platformCharges.length > 0) {
      return platformCharges.map((p) => p.name);
    }
    return ['CENTRAL QR', 'BANK PAY', 'EASEBUZZ', 'RAZORPAY', 'IMPS', 'NEFT', 'RTGS', 'UPI GATEWAY', 'N1 PAY'];
  }, [platformCharges]);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Available years from recorded billing transactions + current year
  const availableYears = useMemo(() => {
    const years = new Set();
    const currentYear = new Date().getFullYear().toString();
    years.add(currentYear);
    (billingTransactions || []).forEach((b) => {
      if (b.date) {
        const y = String(b.date).split('-')[0];
        if (y && y.length === 4) years.add(y);
      }
    });
    return Array.from(years).sort().reverse();
  }, [billingTransactions]);

  // Filtered Billing Records
  const filteredRecords = useMemo(() => {
    const activeUserClean = String(currentUser || '').trim().toLowerCase();
    const activeUserCompact = activeUserClean.replace(/\s+/g, '');
    return (billingTransactions || []).filter((item) => {
      // Role scoping: Staff & Team Lead strictly restricted to TODAY only & own entries when logged in
      if (role === 'staff' || role === 'team_lead') {
        if (item.date !== todayStr) return false;
        if (activeUserClean) {
          const empClean = String(item.employee_name || '').trim().toLowerCase();
          if (empClean !== activeUserClean && empClean.replace(/\s+/g, '') !== activeUserCompact) {
            return false;
          }
        }
      } else {
        // Admin: Date / Calendar filter takes precedence if a calendar date is selected
        if (selectedDate) {
          if (item.date !== selectedDate) return false;
        } else {
          // Year filter (Admin only)
          if (item.date) {
            const y = String(item.date).split('-')[0];
            if (selectedYear !== 'ALL' && y !== selectedYear) return false;
          } else if (selectedYear !== 'ALL') {
            return false;
          }
        }
      }
      // Status filter
      if (statusFilter === 'PENDING' && item.bill_status === 'COMPLETED') return false;
      if (statusFilter === 'COMPLETED' && item.bill_status !== 'COMPLETED') return false;

      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const cust = (item.customer_name || '').toLowerCase();
        const phone = (item.customer_phone || '').toLowerCase();
        const last4 = (item.cc_last_4 || '').toLowerCase();
        const bank = (item.cc_bank || '').toLowerCase();
        const staff = (item.employee_name || '').toLowerCase();
        if (
          !cust.includes(q) &&
          !phone.includes(q) &&
          !last4.includes(q) &&
          !bank.includes(q) &&
          !staff.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [billingTransactions, selectedDate, selectedYear, statusFilter, searchQuery, role, todayStr, currentUser]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const totalDue = filteredRecords.reduce((acc, r) => acc + (Number(r.total_bill_amount) || 0), 0);
    const totalPaid = filteredRecords.reduce((acc, r) => acc + (Number(r.total_paid_amount) || 0), 0);
    const totalPending = filteredRecords.reduce((acc, r) => acc + (Number(r.pending_amount) || 0), 0);
    const totalSwipe = filteredRecords.reduce((acc, r) => acc + (Number(r.total_swipe_amount) || 0), 0);
    const totalPendingSwipe = filteredRecords.reduce(
      (acc, r) => acc + Math.max(0, (Number(r.total_bill_amount) || 0) - (Number(r.total_swipe_amount) || 0)),
      0
    );
    const pendingSwipeBillsCount = filteredRecords.filter(
      (r) => Math.max(0, (Number(r.total_bill_amount) || 0) - (Number(r.total_swipe_amount) || 0)) > 0.01
    ).length;
    const totalProfit = filteredRecords.reduce((acc, r) => acc + (Number(r.total_profit) || 0), 0);
    return {
      totalDue,
      totalPaid,
      totalPending,
      totalSwipe,
      totalPendingSwipe,
      pendingSwipeBillsCount,
      totalProfit,
    };
  }, [filteredRecords]);

  // Export CSV Handler (Restricted to Admin & Team Lead only)
  const handleExportCSV = () => {
    if (role !== 'admin' && role !== 'team_lead') {
      alert('Access Denied: Only Team Leads and Administrators can download CSV records.');
      return;
    }
    if (!filteredRecords || filteredRecords.length === 0) {
      alert('No billing records to export.');
      return;
    }

    const headers = [
      'Date',
      'Branch',
      'Staff / Employee',
      'Customer Name',
      'Customer Phone',
      'Total Bill Due (₹)',
      'Total Paid (₹)',
      'Pending Amount (₹)',
      'Status',
      'Bill Payment Splits',
      'Total Swiped (₹)',
      'Swipe Splits',
      'CC Bank',
      'Card Type',
      'Variant',
      'CC Last 4',
      ...(isAdmin ? ['Total Profit (₹)'] : []),
      'Remarks',
    ];

    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = filteredRecords.map((r) => [
      escapeCSV(r.date || ''),
      escapeCSV(r.branch || activeBranch),
      escapeCSV(r.employee_name || ''),
      escapeCSV(r.customer_name || ''),
      escapeCSV(r.customer_phone || ''),
      escapeCSV(r.total_bill_amount || 0),
      escapeCSV(r.total_paid_amount || 0),
      escapeCSV(r.pending_amount || 0),
      escapeCSV(r.bill_status || 'PENDING'),
      escapeCSV(
        (r.bill_splits || [])
          .map((s) => `${s.gateway}: ₹${s.amount}`)
          .join('; ')
      ),
      escapeCSV(r.total_swipe_amount || 0),
      escapeCSV(
        (r.swipe_splits || [])
          .map((s) =>
            isAdmin
              ? `${s.gateway}${s.sub_gateway ? ` (${s.sub_gateway})` : ''}: ₹${s.amount} (P: ₹${s.profit || 0})`
              : `${s.gateway}${s.sub_gateway ? ` (${s.sub_gateway})` : ''}: ₹${s.amount}`
          )
          .join('; ')
      ),
      escapeCSV(r.cc_bank || ''),
      escapeCSV(r.card_type || ''),
      escapeCSV(r.cc_variant || ''),
      escapeCSV(r.cc_last_4 || ''),
      ...(isAdmin ? [escapeCSV(r.total_profit || 0)] : []),
      escapeCSV(r.remarks || ''),
    ]);

    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `FastCash_${activeBranch}_Bills_Management_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Delete Record Handler
  const handleDeleteRecord = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete billing record #${id} for "${name}"?`)) return;
    try {
      await axios.delete(`${API_BASE_URL}billing/${id}/`);
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error deleting billing record:', err);
      alert('Failed to delete billing record. Ensure backend is running.');
    }
  };

  // Upload CSV / Excel Handler
  const handleFileUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('branch', activeBranch);

    setUploading(true);
    try {
      const res = await axios.post(`${API_BASE_URL}billing/upload-csv/`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'X-User-Role': role,
          'X-User-Branch': activeBranch,
        },
      });
      alert(`✅ ${res.data.message || `Successfully imported ${res.data.created_count} billing records!`}`);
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

  if (!hasBillingAccess) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-rose-200 p-8 text-center max-w-lg mx-auto my-12 space-y-3">
        <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl">
          🔒
        </div>
        <h3 className="text-xl font-bold text-slate-900">Credit Bill Payment Access Restricted</h3>
        <p className="text-sm text-slate-500">
          Only Team Leads and Administrators can perform Credit Bill Payments unless Administrator enables access for your account in Employee Management.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4 sm:space-y-6">
      {/* Header & Action Toolbar */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg sm:text-xl font-bold text-slate-800">
              {activeBranch} Credit Bill Payment &amp; Rolling Ledger
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200">
              Excel Grid Mode
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track multi-split credit card bill payments, live pending balances, and card withdrawal swipes in a single master record.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto mobile-stack-actions">
          {(role === 'admin' || role === 'team_lead') && (
            <button
              onClick={handleExportCSV}
              disabled={filteredRecords.length === 0}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 hover:border-slate-400 px-3.5 py-2 rounded-lg text-sm font-semibold shadow-sm transition flex items-center space-x-2 disabled:opacity-50"
            >
              <span>📥</span>
              <span>Download CSV</span>
            </button>
          )}
          {role === 'admin' && (
            <>
              <button
                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                disabled={uploading}
                className="bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700 px-3.5 py-2 rounded-lg text-sm font-semibold shadow-sm transition flex items-center space-x-2 disabled:opacity-50 cursor-pointer"
                title="Upload CSV or Excel file directly to database"
              >
                <span>📤</span>
                <span>{uploading ? 'Uploading...' : 'Upload CSV'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                data-testid="billing-csv-upload-input"
                accept=".csv, .xlsx, .xls, text/csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel"
                onChange={handleFileUpload}
                className="hidden"
              />
            </>
          )}
          <button
            onClick={() => {
              setResumeDraft(null);
              setShowAddModal(true);
            }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow transition flex items-center space-x-2"
          >
            <span>+ New Credit Card Bill Payment</span>
          </button>
        </div>
      </div>

      {/* Staff Approval Status & Resume Saved Draft Bar */}
      {role === 'staff' && staffActiveApprovals.length > 0 && (
        <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 space-y-2.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-indigo-950">
              My New-Customer Approval Requests ({staffActiveApprovals.length})
            </h4>
            <button
              type="button"
              onClick={fetchApprovalRequests}
              className="text-xs font-bold text-indigo-900 bg-white hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1 rounded-lg transition"
            >
              🔄 Refresh Status
            </button>
          </div>
          <div className="space-y-2">
            {staffActiveApprovals.map((req) => (
              <div
                key={req.id}
                className="bg-white border border-indigo-200/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-slate-900 uppercase">
                      {req.customer_name || 'New Customer'}
                    </span>
                    {req.customer_phone && (
                      <span className="font-mono font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                        📞 {req.customer_phone}
                      </span>
                    )}
                    {req.cc_last_4 && (
                      <span className="font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        [{req.cc_last_4}]
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                        req.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : req.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                      }`}
                    >
                      {req.status === 'APPROVED'
                        ? `✓ Approved by ${req.reviewed_by || 'Team Lead / Admin'}`
                        : req.status === 'REJECTED'
                          ? `✕ Rejected by ${req.reviewed_by || 'Team Lead / Admin'}`
                          : '⏳ Waiting for Approval'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setResumeDraft(req);
                    setShowAddModal(true);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold shadow-sm transition ${
                    req.status === 'APPROVED'
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'
                  }`}
                >
                  {req.status === 'APPROVED' ? 'Continue & Edit Case →' : 'View / Edit Draft'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pending New-Customer Approval Requests (Admin & Team Lead) */}
      {canApprove && pendingApprovals.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-ping" />
              <h4 className="text-sm font-extrabold text-amber-950">
                Pending New-Customer Approval Requests ({pendingApprovals.length})
              </h4>
              <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
                0 Previous Bills &bull; Team Lead or Admin can approve
              </span>
            </div>
            <button
              type="button"
              onClick={fetchApprovalRequests}
              className="text-xs font-bold text-amber-900 bg-white hover:bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg transition"
            >
              🔄 Refresh
            </button>
          </div>

          <div className="space-y-2">
            {pendingApprovals.map((req) => (
              <div
                key={req.id}
                className="bg-white border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-slate-900 uppercase">
                      {req.customer_name || 'New Customer'}
                    </span>
                    {req.customer_phone && (
                      <span className="font-mono font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                        📞 {req.customer_phone}
                      </span>
                    )}
                    {req.cc_last_4 && (
                      <span className="font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        Card [{req.cc_last_4}]
                      </span>
                    )}
                    {req.cc_bank && (
                      <span className="font-bold text-slate-700 uppercase">
                        • {req.cc_bank}
                      </span>
                    )}
                    {Number(req.total_bill_amount || 0) > 0 && (
                      <span className="font-bold text-amber-800">
                        • Due: ₹{Number(req.total_bill_amount).toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Requested by <strong className="text-slate-800 uppercase">{req.requested_by || 'Staff'}</strong> ({req.branch})
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    disabled={reviewingApprovalId === req.id}
                    onClick={() => handleReviewApproval(req.id, 'approve')}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition disabled:opacity-50"
                  >
                    ✓ Approve
                  </button>
                  <button
                    type="button"
                    disabled={reviewingApprovalId === req.id}
                    onClick={() => handleReviewApproval(req.id, 'reject')}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition disabled:opacity-50"
                  >
                    ✕ Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Overview Metric Cards (Compressed Grid) */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 ${isAdmin ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-2.5`}>
        <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
          <span className="text-[9px] uppercase font-bold text-slate-500 block leading-tight">Total Bill Due</span>
          <p className="text-sm sm:text-base font-extrabold text-slate-800 mt-0.5">
            ₹{metrics.totalDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div className="bg-blue-50/70 p-2.5 rounded-lg border border-blue-200/80">
          <span className="text-[9px] uppercase font-bold text-blue-700 block leading-tight">Total Bill Paid</span>
          <p className="text-sm sm:text-base font-extrabold text-blue-700 mt-0.5">
            ₹{metrics.totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div className="bg-amber-50/70 p-2.5 rounded-lg border border-amber-200/80">
          <span className="text-[9px] uppercase font-bold text-amber-800 block leading-tight">Pending Due Balance</span>
          <p className="text-sm sm:text-base font-extrabold text-amber-700 mt-0.5">
            ₹{metrics.totalPending.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div className="bg-purple-50/70 p-2.5 rounded-lg border border-purple-200/80">
          <span className="text-[9px] uppercase font-bold text-purple-700 block leading-tight">Total Card Swiped</span>
          <p className="text-sm sm:text-base font-extrabold text-purple-700 mt-0.5">
            ₹{metrics.totalSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div
          data-testid="pending-swipe-balance-card"
          className="bg-orange-50/80 p-2.5 rounded-lg border border-orange-200"
        >
          <span className="text-[9px] uppercase font-bold text-orange-800 block leading-tight">Pending Swipe Balance</span>
          <p className="text-sm sm:text-base font-extrabold text-orange-700 mt-0.5">
            ₹{metrics.totalPendingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] font-bold text-orange-700 mt-0.5 block leading-tight">
            {metrics.totalPendingSwipe > 0.01
              ? `⏳ ${metrics.pendingSwipeBillsCount} ${metrics.pendingSwipeBillsCount === 1 ? 'bill' : 'bills'} left to swipe`
              : '✓ All swipes completed'}
          </span>
        </div>
        {isAdmin && (
          <div className="bg-emerald-50/70 p-2.5 rounded-lg border border-emerald-200/80">
            <span className="text-[9px] uppercase font-bold text-emerald-800 block leading-tight">Net Profit Made</span>
            <p className="text-sm sm:text-base font-extrabold text-emerald-700 mt-0.5">
              ₹{metrics.totalProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
          </div>
        )}
      </div>

      {/* Separate Credit Bill Payment Wallet Balances Grid */}
      <GatewayWalletProfitGrid
        transactions={transactions}
        billingTransactions={billingTransactions}
        platformCharges={platformCharges}
        activeBranch={activeBranch}
        selectedDate={selectedDate}
        selectedYear={selectedYear}
        role={role}
        walletScope="BILLING"
        onWalletsLoaded={setWalletBalances}
      />

      {/* Month, Year, Calendar & Status Filter Bar */}
      <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 space-y-3">
        {role === 'admin' ? (
          <>
            {/* Top Row: Year selector, Calendar Date picker, and Status/Search controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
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
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="text-xs font-semibold text-slate-800 focus:outline-none bg-transparent cursor-pointer"
                  />
                  {selectedDate && (
                    <button
                      onClick={() => setSelectedDate('')}
                      className="ml-1 text-[11px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded font-bold transition flex items-center space-x-0.5"
                      title="Clear calendar date filter"
                    >
                      <span>✕</span>
                      <span>Clear Date</span>
                    </button>
                  )}
                </div>

                {(selectedYear !== 'ALL' || selectedDate) && (
                  <button
                    onClick={() => {
                      setSelectedDate('');
                      setSelectedYear('ALL');
                    }}
                    className="text-xs text-indigo-600 hover:text-indigo-800 font-bold flex items-center space-x-1 underline"
                  >
                    <span>✕</span>
                    <span>Reset All Filters</span>
                  </button>
                )}
              </div>

              {/* Status & Search Controls */}
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm flex-1 sm:flex-none"
                >
                  <option value="ALL">All Status</option>
                  <option value="PENDING">Pending Balance (&gt; ₹0)</option>
                  <option value="COMPLETED">Cleared (₹0 Pending)</option>
                </select>

                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search customer, phone, card..."
                  className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm w-full sm:w-60"
                />
              </div>
            </div>

            {/* Active Filter Indicator & Summary Banner */}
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
                        onClick={() => setSelectedDate('')}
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
                      📅 {selectedYear !== 'ALL' ? `${selectedYear} Year` : 'All Dates'} Bills Ledger:
                    </span>
                  </>
                )}
                <span className="font-bold text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                  {filteredRecords.length} {filteredRecords.length === 1 ? 'Record' : 'Records'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span>Due: <strong className="text-slate-900">₹{metrics.totalDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></span>
                <span>Paid: <strong className="text-blue-700">₹{metrics.totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></span>
                <span>Pending: <strong className="text-amber-700">₹{metrics.totalPending.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></span>
                <span>Pending Swipe: <strong className="text-orange-700">₹{metrics.totalPendingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></span>
                <span>Profit: <strong className="text-emerald-700">₹{metrics.totalProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></span>
              </div>
            </div>
          </>
        ) : (
          /* Staff & Team Lead Today-Only Banner */
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-900 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-xl flex items-center space-x-1.5">
                <span>📅</span>
                <span>Today&apos;s Bills ({new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-500 bg-white border border-slate-200 px-2 py-1 rounded-lg">
                {role === 'team_lead' ? 'Team Lead Scoped: Today Only' : 'Staff Scoped: Today Only'}
              </span>
            </div>

            {/* Status & Search Controls for Staff */}
            <div className="flex items-center space-x-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">All Status</option>
                <option value="PENDING">Pending Balance (&gt; ₹0)</option>
                <option value="COMPLETED">Cleared (₹0 Pending)</option>
              </select>

              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, phone, card..."
                className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-60"
              />
            </div>
          </div>
        )}
      </div>

      {/* Excel-like Table View */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-inner">
        <table className="w-full text-left text-xs text-slate-700 border-collapse mobile-compact-table">
          {/* Excel-style Header Row */}
          <thead className="bg-[#800000] text-[#ffff00] font-bold uppercase text-[11px] tracking-wider select-none">
            <tr>
              <th className="p-2.5 border-r border-red-900">S.No</th>
              <th className="p-2.5 border-r border-red-900">Date</th>
              <th className="p-2.5 border-r border-red-900">Employee</th>
              <th className="p-2.5 border-r border-red-900">Customer Name</th>
              <th className="p-2.5 border-r border-red-900">Number</th>
              <th className="p-2.5 border-r border-red-900 bg-[#700000]">Total Bill Due (₹)</th>
              <th className="p-2.5 border-r border-red-900 bg-[#700000]">Bill Paid (₹) &amp; Gateway</th>
              <th className="p-2.5 border-r border-red-900 bg-[#600000]">Pending Due (₹)</th>
              <th className="p-2.5 border-r border-red-900">Swipe Amount (₹)</th>
              <th className="p-2.5 border-r border-red-900">CC Bank</th>
              <th className="p-2.5 border-r border-red-900">Card Info</th>
              <th className="p-2.5 border-r border-red-900 bg-[#550000]">Cust Charges (₹)</th>
              {isAdmin && <th className="p-2.5 border-r border-red-900">PG Charges</th>}
              {isAdmin && <th className="p-2.5 border-r border-red-900">Profit (₹)</th>}
              <th className="p-2.5 border-r border-red-900">Remarks</th>
              <th className="p-2.5 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
            {filteredRecords.length > 0 ? (
              filteredRecords.map((item, idx) => {
                const isCleared = Number(item.pending_amount || 0) <= 0.01;
                const billSplits = item.bill_splits || [];
                const swipeSplits = item.swipe_splits || [];

                return (
                  <tr
                    key={item.id || idx}
                    className="hover:bg-amber-50/50 transition-colors duration-150 odd:bg-white even:bg-slate-50/60"
                  >
                    <td className="p-2.5 border-r border-slate-200 font-semibold text-center text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="p-2.5 border-r border-slate-200 whitespace-nowrap font-medium text-slate-700">
                      {item.date || '—'}
                    </td>
                    <td className="p-2.5 border-r border-slate-200 font-bold uppercase text-slate-800">
                      {item.employee_name || '—'}
                    </td>
                    <td className="p-2.5 border-r border-slate-200 font-bold uppercase text-slate-900">
                      {item.customer_name || '—'}
                    </td>
                    <td className="p-2.5 border-r border-slate-200 text-slate-600">
                      {item.customer_phone || '—'}
                    </td>

                    {/* Total Bill Due */}
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-slate-900 text-right bg-slate-100/50">
                      ₹{Number(item.total_bill_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>

                    {/* Bill Paid & Gateway splits */}
                    <td className="p-2.5 border-r border-slate-200 bg-blue-50/40">
                      <div className="font-bold text-blue-700 text-right">
                        ₹{Number(item.total_paid_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                      {billSplits.length > 0 && (
                        <div className="mt-1 space-y-0.5 text-[10px]">
                          {billSplits.map((s, sIdx) => (
                            <span
                              key={sIdx}
                              className="inline-block bg-white border border-blue-200 text-blue-800 px-1.5 py-0.2 rounded mr-1 mb-0.5"
                            >
                              {s.gateway || 'QR'}: ₹{Number(s.amount).toLocaleString('en-IN')}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>

                    {/* Pending Amount */}
                    <td className="p-2.5 border-r border-slate-200 text-right font-bold">
                      {isCleared ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          ✓ ₹0.00 (CLEARED)
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300 animate-pulse">
                          ⏳ ₹{Number(item.pending_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })} PENDING
                        </span>
                      )}
                    </td>

                    {/* Swipe Amount */}
                    <td className="p-2.5 border-r border-slate-200 text-right bg-purple-50/30">
                      <div className="font-bold text-purple-800">
                        ₹{Number(item.total_swipe_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                      {Number(item.total_bill_amount || 0) > 0 && (() => {
                        const leftToSwipe = Math.max(
                          0,
                          Number(item.total_bill_amount || 0) - Number(item.total_swipe_amount || 0)
                        );
                        return leftToSwipe > 0.01 ? (
                          <div className="mt-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                              ⏳ ₹{leftToSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })} Left to Swipe
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              ✓ Fully Swiped
                            </span>
                          </div>
                        );
                      })()}
                      {swipeSplits.length > 0 && (
                        <div className="mt-1 space-y-0.5 text-[10px]">
                          {swipeSplits.map((sw, swIdx) => (
                            <span
                              key={swIdx}
                              className="inline-block bg-white border border-purple-200 text-purple-700 px-1.5 py-0.2 rounded mr-1 mb-0.5"
                            >
                              {sw.gateway || 'POS'}{sw.sub_gateway ? ` (${sw.sub_gateway})` : ''}: ₹{Number(sw.amount).toLocaleString('en-IN')}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>

                    {/* CC Bank */}
                    <td className="p-2.5 border-r border-slate-200 font-bold uppercase text-slate-800">
                      {item.cc_bank || '—'}
                    </td>

                    {/* Card Info */}
                    <td className="p-2.5 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                      <span>{item.card_type || ''}</span>
                      {item.cc_variant && <span className="text-slate-500"> • {item.cc_variant}</span>}
                      {item.cc_last_4 && <span className="font-bold text-indigo-700"> [{item.cc_last_4}]</span>}
                    </td>

                    {/* Customer Charges & Status (All Roles incl. Staff) */}
                    <td className="p-2.5 border-r border-slate-200 text-right bg-indigo-50/40">
                      {(() => {
                        const calcFromSwipes = swipeSplits.reduce(
                          (acc, sw) => acc + ((Number(sw.amount || 0) * Number(sw.cust_rate || 0)) / 100),
                          0
                        );
                        const chrgAmt =
                          Number(item.total_customer_charges || 0) > 0
                            ? Number(item.total_customer_charges)
                            : calcFromSwipes;
                        const mode = String(item.charges_payment_mode || '').toUpperCase();
                        return (
                          <div>
                            <div className="font-extrabold text-indigo-900">
                              ₹{chrgAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            {mode === 'DEBTS' ? (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                                📝 DEBTS
                              </span>
                            ) : mode === 'CENTRAL_QR' ? (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-blue-100 text-blue-800 border border-blue-300">
                                📱 CENTRAL QR
                              </span>
                            ) : mode === 'CASH' ? (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                💵 CASH
                              </span>
                            ) : null}
                          </div>
                        );
                      })()}
                    </td>

                    {/* PG Charges (Admin Only) */}
                    {isAdmin && (
                      <td className="p-2.5 border-r border-slate-200 text-right text-rose-600 font-medium">
                        ₹{Number(item.total_pg_charges || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    )}

                    {/* Total Profit (Admin Only) */}
                    {isAdmin && (
                      <td className="p-2.5 border-r border-slate-200 text-right font-extrabold text-emerald-700 bg-emerald-50/40">
                        ₹{Number(item.total_profit || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    )}

                    {/* Remarks / Call Status */}
                    <td className="p-2.5 border-r border-slate-200">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700 uppercase">
                        {item.remarks || 'NOT ANSWER'}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="p-2.5 text-center whitespace-nowrap space-x-1.5 font-sans">
                      {Number(item.pending_customer_payout || 0) > 0.01 && (
                        <button
                          type="button"
                          onClick={() => openPendingPayModal(item)}
                          className="bg-amber-500 hover:bg-amber-600 text-white font-bold px-2 py-1 rounded-md text-[11px] shadow-sm transition cursor-pointer"
                          title={`Pending Customer Payout: ₹${Number(item.pending_customer_payout).toLocaleString('en-IN')}`}
                        >
                          💸 Pay Pending
                        </button>
                      )}
                      <button
                        onClick={() => setEditingItem(JSON.parse(JSON.stringify(item)))}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-2.5 py-1 rounded-md text-[11px] shadow-sm transition"
                        title="Edit splits, add bill payment, or record swipe"
                      >
                        ✏️ Edit / Splits
                      </button>
                      <button
                        onClick={() => handleDeleteRecord(item.id, item.customer_name)}
                        className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1 rounded transition"
                        title="Delete Record"
                      >
                        🗑️
                      </button>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={isAdmin ? 16 : 14} className="text-center py-12 text-slate-400 font-sans">
                  <p className="font-semibold text-slate-600">
                    No billing records found for {activeBranch}
                    {selectedDate ? ` on ${selectedDate}` : (selectedYear !== 'ALL' ? ` in ${selectedYear}` : '')}.
                  </p>
                  <p className="text-xs mt-1">
                    Click &quot;+ New Billing Case&quot; above to record credit card bill payment and rolling entries.
                  </p>
                  {(selectedDate || selectedYear !== 'ALL' || searchQuery || statusFilter !== 'ALL') && (
                    <button
                      onClick={() => {
                        setSelectedDate('');
                        setSelectedYear('ALL');
                        setSearchQuery('');
                        setStatusFilter('ALL');
                      }}
                      className="mt-3 inline-flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold transition"
                    >
                      <span>✕</span>
                      <span>Clear All Filters (Show All {activeBranch} Records)</span>
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ================= MODAL 1: ADD NEW BILLING CASE ================= */}
      {showAddModal && (
        <AddBillingModal
          key={resumeDraft?.id || 'new'}
          activeBranch={activeBranch}
          staffOptions={staffOptions}
          gatewayOptions={gatewayOptions}
          platformCharges={platformCharges}
          role={role}
          currentUser={currentUser}
          initialDraft={resumeDraft}
          authHeaders={authHeaders}
          walletBalances={walletBalances}
          onWalletsUpdated={setWalletBalances}
          reloadData={() => {
            fetchApprovalRequests();
            if (reloadData) reloadData();
          }}
          onClose={() => {
            setResumeDraft(null);
            setShowAddModal(false);
            fetchApprovalRequests();
          }}
          onSuccess={() => {
            setResumeDraft(null);
            setShowAddModal(false);
            fetchApprovalRequests();
            if (reloadData) reloadData();
          }}
        />
      )}

      {/* ================= MODAL 2: EDIT BILLING CASE & MANAGE SPLITS ================= */}
      {editingItem && (
        <EditBillingModal
          item={editingItem}
          gatewayOptions={gatewayOptions}
          platformCharges={platformCharges}
          role={role}
          walletBalances={walletBalances}
          onWalletsUpdated={setWalletBalances}
          onReload={reloadData}
          onClose={() => setEditingItem(null)}
          onSuccess={() => {
            setEditingItem(null);
            if (reloadData) reloadData();
          }}
        />
      )}

      {/* ================= MODAL 3: PAY PENDING CUSTOMER PAYOUT ================= */}
      {pendingPayItem && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  💸 Pay Pending Money to Customer
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customer: <strong className="text-slate-800">{pendingPayItem.customer_name || 'Customer'}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingPayItem(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
              <div className="flex justify-between text-xs text-slate-700">
                <span>Total Customer Payout:</span>
                <strong>₹{Number(pendingPayItem.customer_payout_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </div>
              <div className="flex justify-between text-xs text-emerald-700">
                <span>Already Paid:</span>
                <strong>₹{Number(pendingPayItem.total_customer_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </div>
              <div className="flex justify-between text-sm font-black text-amber-900 pt-1 border-t border-amber-200">
                <span>Pending to Pay Now:</span>
                <span>₹{Number(pendingPayItem.pending_customer_payout || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            {pendingPayError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-lg">
                {pendingPayError}
              </div>
            )}

            <form onSubmit={handleSavePendingPayout} className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Pay From Which Website Wallet? *
                </label>
                <select
                  aria-label="Pay Pending Billing Website Wallet"
                  value={pendingPayGateway}
                  onChange={(e) => setPendingPayGateway(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold bg-white"
                >
                  {(gatewayOptions || ['BANKPAY', 'N1 PAY', 'DIGISEVA', 'FINKEDA', 'PAYBIJILI 9']).map((gw) => {
                    const clean = String(gw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
                    const match = (walletBalances || []).find(
                      (w) => String(w.gateway || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === clean
                    );
                    const balText = match ? ` (Bal: ₹${Number(match.totalBalance || 0).toLocaleString('en-IN')})` : '';
                    return (
                      <option key={gw} value={gw}>
                        {gw} Wallet{balText}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Payment Method
                </label>
                <input
                  type="text"
                  list="billing-pending-method-options"
                  value={pendingPayMethod}
                  onChange={(e) => setPendingPayMethod(e.target.value)}
                  placeholder="e.g. IMPS, NEFT, UPI"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold"
                />
                <datalist id="billing-pending-method-options">
                  <option value="IMPS" />
                  <option value="NEFT" />
                  <option value="RTGS" />
                  <option value="UPI" />
                  <option value="BANK TRANSFER" />
                  <option value="CASH" />
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Amount Sending Now (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  aria-label="Billing Pending Amount Sending Now"
                  value={pendingPayAmount}
                  onChange={(e) => setPendingPayAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-black text-indigo-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingPayItem(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pendingPaySaving}
                  className="px-4 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {pendingPaySaving ? 'Saving...' : '✅ Save & Deduct Wallet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// SUB-COMPONENT: Add New Billing Case Modal (2-Step Flow)
// -------------------------------------------------------------
function AddBillingModal({
  activeBranch,
  staffOptions,
  gatewayOptions,
  platformCharges = [],
  role,
  currentUser = '',
  initialDraft = null,
  authHeaders = {},
  walletBalances = [],
  onWalletsUpdated,
  reloadData,
  onClose,
  onSuccess,
}) {
  const [step, setStep] = useState(1);
  const [createdItem, setCreatedItem] = useState(null);

  const draftStorageKey = useMemo(
    () => `fastcash_billing_draft_${activeBranch}_${currentUser || role}`,
    [activeBranch, currentUser, role]
  );

  const savedLocalDraft = useMemo(() => {
    if (initialDraft || role !== 'staff') return null;
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, [initialDraft, role, draftStorageKey]);

  const seed = initialDraft || savedLocalDraft;

  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [employee, setEmployee] = useState(() => (currentUser || '').trim() || staffOptions[0] || '');

  useEffect(() => {
    const activeUser = (currentUser || '').trim();
    if (activeUser) {
      setEmployee(activeUser);
    } else if (staffOptions.length > 0) {
      setEmployee((prev) => prev || staffOptions[0]);
    }
  }, [currentUser, staffOptions]);

  // Row 2: Mobile Number & Last 4 digits (First Priority, side-by-side at top)
  const [phone, setPhone] = useState(() => seed?.customer_phone || '');
  const [last4, setLast4] = useState(() => seed?.cc_last_4 || '');

  // Row 3: Customer Name & No. of Previous Bills (Auto-fetched)
  const [customer, setCustomer] = useState(() => seed?.customer_name || '');
  const [previousBillsCount, setPreviousBillsCount] = useState(() => (initialDraft ? 0 : (seed?.previousBillsCount ?? null)));
  const [previousSwipesCount, setPreviousSwipesCount] = useState(0);
  const [isLookingUp, setIsLookingUp] = useState(false);

  // Total Card Bill Due (Mandatory)
  const [totalBill, setTotalBill] = useState(() =>
    seed?.total_bill_amount && Number(seed.total_bill_amount) > 0 ? String(seed.total_bill_amount) : ''
  );

  // Row 5: Card Bank (Manual Text Input) & Card Network
  const [bank, setBank] = useState(() => seed?.cc_bank || '');
  const [cardType, setCardType] = useState(() => seed?.card_type || 'MASTER');
  const [variant, setVariant] = useState(() => seed?.cc_variant || '');
  const [remarks, setRemarks] = useState(() => seed?.remarks || 'NOT ANSWER');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [approvalRequest, setApprovalRequest] = useState(() => initialDraft || seed?.approvalRequest || null);
  const [sendingApproval, setSendingApproval] = useState(false);
  const [checkingApproval, setCheckingApproval] = useState(false);

  const isApprovedByLeadOrAdmin = approvalRequest?.status === 'APPROVED';
  const needsApproval = role === 'staff' && previousBillsCount === 0 && !isApprovedByLeadOrAdmin;

  // Persist in-progress Step 1 draft for Staff so closing/reopening doesn't lose entered data
  useEffect(() => {
    if (role !== 'staff' || step !== 1 || createdItem) return;
    const hasAnyData = Boolean(phone || last4 || customer || totalBill || bank || variant || approvalRequest);
    try {
      if (hasAnyData) {
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            customer_phone: phone,
            cc_last_4: last4,
            customer_name: customer,
            total_bill_amount: totalBill,
            cc_bank: bank,
            card_type: cardType,
            cc_variant: variant,
            remarks,
            previousBillsCount,
            approvalRequest,
          })
        );
      } else {
        window.localStorage.removeItem(draftStorageKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [
    role,
    step,
    createdItem,
    draftStorageKey,
    phone,
    last4,
    customer,
    totalBill,
    bank,
    cardType,
    variant,
    remarks,
    previousBillsCount,
    approvalRequest,
  ]);

  // Track whether phone or last4 were auto-filled by lookup (or manually edited) so backspacing never resurrects old values
  const last4InputRef = useRef(null);
  const autoFilledRef = useRef({
    phone: false,
    last4: false,
    details: false,
    suppressPhoneAutoFill: false,
    suppressLast4AutoFill: false,
    autoFilledPhoneKey: '',
  });

  // Handle phone changes: strictly digits only max 10 digits with auto-clear when backspacing
  const handlePhoneChange = (val) => {
    const clean = String(val || '').replace(/\D/g, '').slice(0, 10);
    setPhone(clean);
    autoFilledRef.current.phone = false; // User is manually editing phone
    autoFilledRef.current.suppressPhoneAutoFill = true;
    autoFilledRef.current.suppressLast4AutoFill = false;
    if (clean !== autoFilledRef.current.autoFilledPhoneKey) {
      autoFilledRef.current.autoFilledPhoneKey = '';
    }

    if (clean.length < 10) {
      setPreviousBillsCount(null);
      setPreviousSwipesCount(0);
      setApprovalRequest(null);
      if (autoFilledRef.current.last4) {
        setLast4('');
        autoFilledRef.current.last4 = false;
      }
      if (autoFilledRef.current.details) {
        setCustomer('');
        setBank('');
        setVariant('');
        autoFilledRef.current.details = false;
      }
    }
  };

  // Handle card last 4 digits change with auto-clear of auto-filled phone
  const handleLast4Change = (val) => {
    const clean = String(val || '').replace(/\D/g, '').slice(0, 4);
    setLast4(clean);
    autoFilledRef.current.last4 = false; // User is manually editing last4
    autoFilledRef.current.suppressLast4AutoFill = true;
    autoFilledRef.current.suppressPhoneAutoFill = false;

    if (clean.length < 4) {
      if (String(phone || '').replace(/\D/g, '').length < 10) {
        setPreviousBillsCount(null);
        setPreviousSwipesCount(0);
        setApprovalRequest(null);
      }
      if (autoFilledRef.current.phone) {
        setPhone('');
        autoFilledRef.current.phone = false;
      }
      if (autoFilledRef.current.details && String(phone || '').replace(/\D/g, '').length < 10) {
        setCustomer('');
        setBank('');
        setVariant('');
        autoFilledRef.current.details = false;
      }
    }
  };

  const handleUseNewCardForBilling = () => {
    autoFilledRef.current.last4 = false;
    autoFilledRef.current.suppressLast4AutoFill = true;
    setLast4('');
    setBank('');
    setVariant('');
    if (last4InputRef.current) {
      last4InputRef.current.focus();
    }
  };

  // Clear all customer details manually
  const handleClearCustomer = () => {
    setPhone('');
    setLast4('');
    setCustomer('');
    setBank('');
    setVariant('');
    setTotalBill('');
    setPreviousBillsCount(null);
    setPreviousSwipesCount(0);
    setApprovalRequest(null);
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    autoFilledRef.current = {
      phone: false,
      last4: false,
      details: false,
      suppressPhoneAutoFill: false,
      suppressLast4AutoFill: false,
      autoFilledPhoneKey: '',
    };
  };

  // Auto-fetch customer history when mobile number (>= 10 digits) or card 4-digits are entered
  useEffect(() => {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const cleanLast4 = String(last4 || '').replace(/\D/g, '');

    if (cleanPhone.length < 10 && cleanLast4.length !== 4) {
      return;
    }

    if (autoFilledRef.current.suppressLast4AutoFill && cleanLast4.length < 4) {
      return;
    }
    if (autoFilledRef.current.suppressPhoneAutoFill && cleanPhone.length < 10 && cleanLast4.length === 4) {
      return;
    }

    let isCancelled = false;
    const timer = setTimeout(async () => {
      setIsLookingUp(true);
      try {
        const res = await axios.get(`${API_BASE_URL}customer-lookup/`, {
          params: {
            phone: cleanPhone.length >= 10 ? cleanPhone : '',
            last_4: cleanLast4.length === 4 ? cleanLast4 : '',
            branch: activeBranch,
          },
        });
        if (isCancelled || !res.data) return;
        if (res.data) {
          const returnedPhone = String(res.data.customer_phone || '').replace(/\D/g, '');
          const isPhoneMatch =
            cleanPhone.length < 10 ||
            !returnedPhone ||
            returnedPhone.slice(-10) === cleanPhone.slice(-10);

          if (!isPhoneMatch) {
            setPreviousBillsCount(0);
            setPreviousSwipesCount(0);
            setApprovalRequest(null);
            if (autoFilledRef.current.details) {
              setCustomer('');
              setBank('');
              setVariant('');
              autoFilledRef.current.details = false;
            }
            return;
          }

          const billsCount = res.data.previous_bills_count ?? 0;
          const swipesCount = res.data.previous_swipes_count ?? 0;
          setPreviousBillsCount(billsCount);
          setPreviousSwipesCount(swipesCount);
          const appReq = res.data.approval_request || null;
          setApprovalRequest(appReq);

          if (res.data.found === false && !appReq && autoFilledRef.current.details) {
            setCustomer('');
            setBank('');
            setVariant('');
            autoFilledRef.current.details = false;
          }

          if (res.data.customer_name) {
            setCustomer(res.data.customer_name);
            autoFilledRef.current.details = true;
          } else if (appReq?.customer_name) {
            setCustomer((prev) => prev || appReq.customer_name);
          }

          const returnedLast4 = String(res.data.cc_last_4 || '').trim();
          const isCardMatch =
            cleanLast4.length === 4
              ? Boolean(returnedLast4) && returnedLast4.toUpperCase() === cleanLast4.toUpperCase()
              : true;
          if (isCardMatch) {
            if (res.data.cc_bank) {
              setBank(res.data.cc_bank);
            } else if (appReq?.cc_bank) {
              setBank((prev) => prev || appReq.cc_bank);
            }
            if (res.data.card_type) {
              setCardType(res.data.card_type);
            } else if (appReq?.card_type) {
              setCardType(appReq.card_type);
            }
            if (res.data.cc_variant) {
              setVariant(res.data.cc_variant);
            } else if (appReq?.cc_variant) {
              setVariant((prev) => prev || appReq.cc_variant);
            }
          } else if (autoFilledRef.current.details) {
            setBank('');
            setVariant('');
          }
          if (appReq?.total_bill_amount && Number(appReq.total_bill_amount) > 0) {
            setTotalBill((prev) => prev || String(appReq.total_bill_amount));
          }
          if (appReq?.remarks) {
            setRemarks((prev) => (prev === 'NOT ANSWER' ? appReq.remarks : prev));
          }
          // Auto-fill last 4 digits at most ONCE per phone number, ONLY if empty and not suppressed by user edit
          if (
            res.data.cc_last_4 &&
            !cleanLast4 &&
            res.data.cc_last_4.length === 4 &&
            cleanPhone.length >= 10 &&
            !autoFilledRef.current.suppressLast4AutoFill &&
            autoFilledRef.current.autoFilledPhoneKey !== cleanPhone
          ) {
            autoFilledRef.current.autoFilledPhoneKey = cleanPhone;
            autoFilledRef.current.last4 = true;
            setLast4(res.data.cc_last_4);
          } else if (
            appReq?.cc_last_4 &&
            !cleanLast4 &&
            appReq.cc_last_4.length === 4 &&
            !autoFilledRef.current.suppressLast4AutoFill &&
            autoFilledRef.current.autoFilledPhoneKey !== cleanPhone
          ) {
            autoFilledRef.current.autoFilledPhoneKey = cleanPhone;
            setLast4(appReq.cc_last_4);
          }
          // Auto-fill phone ONLY if empty, looking up by last 4 digits, and user hasn't manually cleared phone
          if (
            res.data.customer_phone &&
            !cleanPhone &&
            cleanLast4.length === 4 &&
            !autoFilledRef.current.suppressPhoneAutoFill
          ) {
            setPhone(res.data.customer_phone);
            autoFilledRef.current.phone = true;
          }
        }
      } catch (err) {
        if (!isCancelled) {
          console.warn('Customer lookup error:', err);
        }
      } finally {
        if (!isCancelled) {
          setIsLookingUp(false);
        }
      }
    }, 300);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [phone, last4, activeBranch]);

  const refreshApprovalStatus = React.useCallback(async () => {
    if (!approvalRequest?.id) return;
    setCheckingApproval(true);
    try {
      const res = await axios.get(`${API_BASE_URL}billing-approvals/${approvalRequest.id}/`, {
        params: { role, user_branch: activeBranch, username: currentUser || role },
        headers: authHeaders,
      });
      if (res.data && res.data.status) {
        setApprovalRequest(res.data);
      }
    } catch (err) {
      console.warn('Error checking approval status:', err);
    } finally {
      setCheckingApproval(false);
    }
  }, [approvalRequest?.id, role, activeBranch, currentUser, authHeaders]);

  // Poll approval status automatically while staff is waiting for Team Lead / Admin
  useEffect(() => {
    if (role !== 'staff' || step !== 1 || approvalRequest?.status !== 'PENDING') {
      return;
    }
    const timer = setInterval(refreshApprovalStatus, 4000);
    return () => clearInterval(timer);
  }, [role, step, approvalRequest?.status, refreshApprovalStatus]);

  const handleSendApprovalRequest = async () => {
    setError('');
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const cleanLast4 = String(last4 || '').replace(/\D/g, '');
    if (!cleanPhone && cleanLast4.length < 4) {
      setError('Enter customer mobile number or card last 4 digits before sending an approval request.');
      return;
    }

    setSendingApproval(true);
    try {
      const res = await axios.post(
        `${API_BASE_URL}billing-approvals/`,
        {
          branch: activeBranch,
          requested_by: employee || currentUser || 'Staff',
          customer_name: customer.trim(),
          customer_phone: phone.trim(),
          cc_last_4: last4.trim(),
          cc_bank: bank.trim(),
          card_type: cardType,
          cc_variant: variant.trim(),
          total_bill_amount: parseFloat(totalBill) || 0,
          remarks,
        },
        { headers: authHeaders }
      );
      if (res.data) {
        setApprovalRequest(res.data);
      }
      if (reloadData) reloadData();
    } catch (err) {
      console.error('Error sending approval request:', err);
      setError(err.response?.data?.detail || err.message || 'Failed to send approval request.');
    } finally {
      setSendingApproval(false);
    }
  };

  const handleNext = async (e) => {
    e.preventDefault();
    setError('');

    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setError('Customer mobile number must be strictly 10 digits.');
      return;
    }

    if (!last4.trim() || last4.trim().length !== 4) {
      setError('Card Last 4 Digits is mandatory (must be exactly 4 digits).');
      return;
    }

    if (!customer.trim()) {
      setError('Customer full name is mandatory.');
      return;
    }

    if (!bank.trim()) {
      setError('Card Bank is mandatory. Please enter the bank name manually.');
      return;
    }

    const billAmt = parseFloat(totalBill);
    if (isNaN(billAmt) || billAmt <= 0) {
      setError('Please enter a valid Total Card Bill Due amount.');
      return;
    }

    // Role Restriction: If customer total bill history is 0, require Team Lead / Admin or approved request
    const effectiveBillCount = previousBillsCount !== null ? previousBillsCount : 0;
    if (role === 'staff' && effectiveBillCount === 0 && !isApprovedByLeadOrAdmin) {
      setError(
        'Access Restricted: Customer has 0 previous bills. Send an approval request and get Team Lead or Admin approval first.'
      );
      return;
    }

    setLoading(true);

    try {
      let savedCase;
      if (createdItem && createdItem.id) {
        // Update existing record if returning from Step 2
        const response = await axios.patch(
          `${API_BASE_URL}billing/${createdItem.id}/`,
          {
            branch: activeBranch,
            date,
            employee_name: employee,
            customer_name: customer.trim(),
            customer_phone: phone.trim(),
            total_bill_amount: billAmt,
            cc_bank: bank.trim(),
            card_type: cardType,
            cc_variant: variant.trim(),
            cc_last_4: last4.trim(),
            remarks,
          },
          { headers: authHeaders }
        );
        savedCase = response.data;
      } else {
        const response = await axios.post(
          `${API_BASE_URL}billing/`,
          {
            branch: activeBranch,
            date,
            employee_name: employee,
            customer_name: customer.trim(),
            customer_phone: phone.trim(),
            total_bill_amount: billAmt,
            bill_splits: [],
            swipe_splits: [],
            cc_bank: bank.trim(),
            card_type: cardType,
            cc_variant: variant.trim(),
            cc_last_4: last4.trim(),
            remarks,
          },
          { headers: authHeaders }
        );
        savedCase = response.data;
      }

      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }
      setCreatedItem(savedCase);
      if (reloadData) reloadData();
      setStep(2);
    } catch (err) {
      console.error('Error saving billing case:', err);
      setError(err.response?.data?.detail || err.message || 'Failed to save billing record.');
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Display Manage Billing & Rolling modal with Back/Previous option
  if (step === 2 && createdItem) {
    return (
      <EditBillingModal
        item={createdItem}
        gatewayOptions={gatewayOptions}
        platformCharges={platformCharges}
        role={role}
        walletBalances={walletBalances}
        onWalletsUpdated={onWalletsUpdated}
        onBack={() => setStep(1)}
        onReload={reloadData}
        onClose={() => {
          if (reloadData) reloadData();
          onClose();
        }}
        onSuccess={() => {
          if (reloadData) reloadData();
          onSuccess();
        }}
      />
    );
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto font-sans">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden my-auto border border-slate-200">
        <div className="flex justify-between items-center border-b p-5 shrink-0 bg-slate-50/70">
          <div>
            <div className="flex items-center space-x-2">
              <h4 className="text-lg font-bold text-slate-900">
                New Credit Card Bill Payment ({activeBranch})
              </h4>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                Step 1 of 2
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Record customer details &amp; total bill due. Payment splits &amp; rolling will open in Step 2.
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold text-xl leading-none" title="Close">
            &times;
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-medium shrink-0">
            {error}
          </div>
        )}

        <form onSubmit={handleNext} className="flex flex-col min-h-0 flex-1 overflow-hidden">
          <div className="p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Row 1: Date & Staff */}
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Date * {(role === 'staff' || role === 'team_lead') && <span className="text-[10px] text-indigo-600 font-bold">(Today Only)</span>}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={role === 'staff' || role === 'team_lead'}
                className={`w-full px-3 py-2 border border-slate-300 rounded-xl text-sm ${
                  (role === 'staff' || role === 'team_lead') ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : ''
                }`}
                required
              />
            </div>

            <div>
              <label htmlFor="billingStaffSelect" className="block text-xs font-bold uppercase text-slate-700 mb-1">Staff / Employee *</label>
              {staffOptions.length > 0 ? (
                <select
                  id="billingStaffSelect"
                  aria-label="Staff / Employee"
                  value={employee}
                  onChange={(e) => setEmployee(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white font-medium"
                  required
                >
                  {staffOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={employee}
                  onChange={(e) => setEmployee(e.target.value)}
                  placeholder="Enter employee name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  required
                />
              )}
            </div>

            {/* Row 2: Customer Mobile Number & Card Last 4 Digits Side-by-Side (Top Priority) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold uppercase text-slate-700">
                  Customer Mobile Number *
                </label>
                <span className="text-[10px] text-indigo-600 font-bold">1st Priority</span>
              </div>
              <input
                type="tel"
                maxLength={10}
                inputMode="numeric"
                pattern="[0-9]{10}"
                value={phone}
                onChange={(e) => handlePhoneChange(e.target.value)}
                placeholder="e.g. 9704414567 (10 digits)"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold uppercase text-slate-700">
                  Card Last 4 Digits *
                </label>
                <div className="flex items-center space-x-1.5">
                  {last4 && (
                    <button
                      type="button"
                      onClick={handleUseNewCardForBilling}
                      className="text-[10px] font-bold text-indigo-700 bg-indigo-100 hover:bg-indigo-200 px-1.5 py-0.5 rounded cursor-pointer"
                      title="Clear last 4 digits to add another card for this customer"
                    >
                      + New Card
                    </button>
                  )}
                  <span className="text-[10px] text-indigo-600 font-bold">Mandatory</span>
                </div>
              </div>
              <input
                ref={last4InputRef}
                type="text"
                maxLength={4}
                value={last4}
                onChange={(e) => handleLast4Change(e.target.value)}
                placeholder="e.g. 4567"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            {/* Row 3: Customer Full Name & No. of Previous Bills */}
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Customer Full Name *
              </label>
              <input
                type="text"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="e.g. SHAIK CHINNA / CHANTI"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm uppercase font-semibold"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold uppercase text-slate-700">
                  No. of Previous Bills
                </label>
                <div className="flex items-center space-x-2">
                  {isLookingUp && (
                    <span className="text-[10px] text-indigo-600 font-bold animate-pulse">
                      Fetching...
                    </span>
                  )}
                  {(customer || previousBillsCount !== null) && (
                    <button
                      type="button"
                      onClick={handleClearCustomer}
                      className="text-[10px] text-red-600 hover:text-red-800 font-bold underline"
                      title="Clear customer details"
                    >
                      ✕ Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="relative">
                <input
                  type="text"
                  readOnly
                  value={
                    previousBillsCount !== null
                      ? `${previousBillsCount} Previous ${previousBillsCount === 1 ? 'Bill' : 'Bills'}`
                      : 'Enter phone or 4-digit card...'
                  }
                  className={`w-full px-3 py-2 border rounded-xl text-sm font-bold ${
                    previousBillsCount === 0
                      ? 'bg-amber-50/80 border-amber-300 text-amber-800'
                      : previousBillsCount > 0
                      ? 'bg-emerald-50/80 border-emerald-300 text-emerald-800'
                      : 'bg-slate-50 border-slate-300 text-slate-500'
                  }`}
                />
                {previousSwipesCount > 0 && (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full border border-purple-200">
                    {previousSwipesCount} Swipes
                  </span>
                )}
              </div>
              {previousBillsCount === 0 && (
                <p className="text-[11px] font-medium mt-1 text-amber-700">
                  {role === 'staff'
                    ? '⚠️ 0 previous bills: Only Team Lead or Admin can create cases for new customers.'
                    : '✓ 0 previous bills: First-time customer onboarding authorized for Team Lead / Admin.'}
                </p>
              )}
            </div>

            {/* Total Card Bill Due (Mandatory Only) */}
            <div className="sm:col-span-2 bg-amber-50/70 border border-amber-200/80 p-3.5 rounded-xl">
              <label className="block text-xs font-extrabold uppercase text-amber-900 mb-1">
                💳 Total Card Bill Due (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                value={totalBill}
                onChange={(e) => setTotalBill(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                placeholder="e.g. 148000 / 50000"
                className="w-full px-3 py-2.5 border border-amber-300 rounded-xl text-base font-mono font-bold text-slate-900 bg-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                required
              />
              <p className="text-[11px] text-amber-700 mt-1 font-medium">
                Mandatory total card bill due amount. Payment splits and swipe withdrawals will be configured in Step 2.
              </p>
            </div>

            {/* Row 4: Card Bank (Manual Text Input, Not Dropdown) & Card Network */}
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Card Bank * <span className="text-[10px] text-slate-400 font-normal">(Manual Entry)</span>
              </label>
              <input
                type="text"
                list="bank-suggestions"
                value={bank}
                onChange={(e) => setBank(e.target.value.toUpperCase())}
                placeholder="e.g. AXIS, HDFC, SBI, ICICI, etc."
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-semibold uppercase text-slate-800 focus:ring-2 focus:ring-indigo-500"
                required
              />
              <datalist id="bank-suggestions">
                <option value="AXIS" />
                <option value="HDFC" />
                <option value="SBI" />
                <option value="ICICI" />
                <option value="KOTAK" />
                <option value="RBL" />
                <option value="INDUSIND" />
                <option value="PNB" />
                <option value="BOB" />
                <option value="CANARA" />
                <option value="YES BANK" />
                <option value="FEDERAL" />
                <option value="IDFC FIRST" />
                <option value="AMEX" />
                <option value="STANDARD CHARTERED" />
                <option value="HSBC" />
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Card Network</label>
              <select
                value={cardType}
                onChange={(e) => setCardType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white font-medium"
              >
                <option value="RUPAY">RUPAY</option>
                <option value="MASTER">MASTER</option>
                <option value="VISA">VISA</option>
                <option value="AMEX">AMEX</option>
                <option value="DINERS">DINERS</option>
              </select>
            </div>

            {/* Row 5: Card Variant & Remarks */}
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Card Variant</label>
              <input
                type="text"
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
                placeholder="e.g. PULSE, SIMPLYSAVE, MILLENNIA"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm uppercase font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Status / Remarks</label>
              <select
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white font-medium"
              >
                <option value="NOT ANSWER">NOT ANSWER</option>
                <option value="CALL BACK">CALL BACK</option>
                <option value="PAID TODAY">PAID TODAY</option>
                <option value="COMPLETED">COMPLETED</option>
              </select>
            </div>

            {/* Staff Restriction / Approval Workflow Banner if customer has 0 previous bills */}
            {role === 'staff' && previousBillsCount === 0 && (
              isApprovedByLeadOrAdmin ? (
                <div className="sm:col-span-2 p-3.5 bg-emerald-50 border border-emerald-300 rounded-xl text-emerald-900 text-xs font-semibold flex items-start space-x-2.5">
                  <span className="text-lg leading-none">✅</span>
                  <div>
                    <p className="font-bold">Approved for New Customer Billing</p>
                    <p className="mt-0.5 text-[11px] text-emerald-800 font-normal leading-relaxed">
                      Approved by <strong>{approvalRequest.reviewed_by || 'Team Lead / Admin'}</strong>. You can now click <strong>Next: Splits &amp; Payment Tranches</strong> to continue.
                    </p>
                  </div>
                </div>
              ) : approvalRequest?.status === 'PENDING' ? (
                <div className="sm:col-span-2 p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 text-xs font-semibold space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start space-x-2.5">
                      <span className="text-lg leading-none">⏳</span>
                      <div>
                        <p className="font-bold">Approval Request Sent — Waiting for Team Lead or Admin</p>
                        <p className="mt-0.5 text-[11px] text-amber-800 font-normal leading-relaxed">
                          This customer has 0 previous billing records. Once either a <strong>Team Lead</strong> or <strong>Administrator</strong> accepts your request, you can continue right away.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={refreshApprovalStatus}
                      disabled={checkingApproval}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold transition disabled:opacity-50"
                    >
                      {checkingApproval ? 'Checking...' : '🔄 Check Status'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="sm:col-span-2 p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-rose-800 text-xs font-semibold space-y-2.5">
                  <div className="flex items-start space-x-2.5">
                    <span className="text-lg leading-none">⛔</span>
                    <div>
                      <p className="font-bold">
                        {approvalRequest?.status === 'REJECTED'
                          ? `Approval Request Rejected by ${approvalRequest.reviewed_by || 'Team Lead / Admin'}`
                          : 'New Customer Billing Restriction'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-rose-700 font-normal leading-relaxed">
                        This customer has 0 previous billing records. First-time customer onboarding requires approval from a <strong>Team Lead</strong> or <strong>Administrator</strong>.
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSendApprovalRequest}
                      disabled={sendingApproval}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-50"
                    >
                      {sendingApproval
                        ? 'Sending Request...'
                        : '📩 Send Approval Request to Team Lead / Admin'}
                    </button>
                  </div>
                </div>
              )
            )}
            </div>
          </div>

          <div className="flex justify-end p-4 border-t bg-slate-50 shrink-0">
            <button
              type="submit"
              disabled={loading || needsApproval}
              className={`px-6 py-2.5 rounded-xl text-sm font-bold shadow-md transition flex items-center space-x-2 ${
                needsApproval
                  ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
            >
              <span>{loading ? 'Autosaving...' : 'Next: Splits & Payment Tranches →'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// SUB-COMPONENT: Edit Billing Case & Manage Splits Modal
// -------------------------------------------------------------
function EditBillingModal({
  item,
  gatewayOptions,
  platformCharges = [],
  role,
  walletBalances = [],
  onWalletsUpdated,
  onBack,
  onReload,
  onClose,
  onSuccess,
}) {
  const isAdmin = role === 'admin';
  const [totalBill, setTotalBill] = useState(item.total_bill_amount || 0);
  const [billSplits, setBillSplits] = useState(item.bill_splits || []);
  const [swipeSplits, setSwipeSplits] = useState(item.swipe_splits || []);
  const [localWallets, setLocalWallets] = useState(walletBalances || []);

  useEffect(() => {
    setLocalWallets(walletBalances || []);
  }, [walletBalances]);

  const formatBillingWalletLabel = (gwName) => {
    const clean = String(gwName || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const match = (localWallets || []).find(
      (w) => String(w.gateway || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === clean
    );
    if (!match) return gwName;
    return `${gwName} Wallet (Bal: ₹${Number(match.totalBalance || 0).toLocaleString('en-IN')})`;
  };

  const refreshBillingWallets = async () => {
    try {
      const res = await getGatewayWallets({ branch: item.branch || 'Vijayawada', wallet_scope: 'BILLING' });
      if (res?.data && Array.isArray(res.data.wallets)) {
        const mapped = res.data.wallets.map((w) => ({
          gateway: w.gateway,
          walletTitle: w.wallet_title || `${w.gateway} Wallet`,
          addedBalance: Number(w.added_balance || 0),
          billBalance: Number(w.bill_balance || 0),
          earnedBalance: Number(w.earned_balance || 0),
          paidOut: Number(w.paid_out || 0),
          totalBalance: Number(w.total_balance || 0),
          txCount: Number(w.tx_count || 0),
        }));
        setLocalWallets(mapped);
        if (typeof onWalletsUpdated === 'function') onWalletsUpdated(mapped);
      }
    } catch {
      // ignore offline
    }
  };

  // New Bill Split inputs
  const [newPayAmount, setNewPayAmount] = useState('');
  const [newPayGateway, setNewPayGateway] = useState(gatewayOptions[0] || 'CENTRAL QR');
  const [newPayDate, setNewPayDate] = useState(() => new Date().toISOString().split('T')[0]);

  // New Swipe Split inputs
  const [newSwipeAmount, setNewSwipeAmount] = useState('');
  const [newSwipeGateway, setNewSwipeGateway] = useState(gatewayOptions[0] || 'N1 PAY');
  const [newSwipeSubGateway, setNewSwipeSubGateway] = useState('');
  const [newPaymentMethod, setNewPaymentMethod] = useState('IMPS');
  const [newCustRate, setNewCustRate] = useState('2.00');
  const [newOrigRate, setNewOrigRate] = useState('2.35');

  const selectedSwipeGatewayObj = useMemo(() => {
    if (!newSwipeGateway || !platformCharges || platformCharges.length === 0) return null;
    return (
      platformCharges.find(
        (p) => String(p.name).trim().toUpperCase() === String(newSwipeGateway).trim().toUpperCase()
      ) || null
    );
  }, [newSwipeGateway, platformCharges]);

  const swipeSubGatewayOptions = useMemo(() => {
    if (selectedSwipeGatewayObj && Array.isArray(selectedSwipeGatewayObj.sub_gateways)) {
      return selectedSwipeGatewayObj.sub_gateways;
    }
    return [];
  }, [selectedSwipeGatewayObj]);

  useEffect(() => {
    if (swipeSubGatewayOptions.length > 0) {
      const matched = swipeSubGatewayOptions.find(
        (s) => String(s.name).trim().toUpperCase() === String(newSwipeSubGateway).trim().toUpperCase()
      );
      const chosen = matched || swipeSubGatewayOptions[0];
      if (!matched) {
        setNewSwipeSubGateway(chosen.name);
      }
      if (chosen.charge_percent !== undefined && chosen.charge_percent !== null) {
        setNewOrigRate(String(chosen.charge_percent));
      }
    } else if (newSwipeSubGateway !== '') {
      setNewSwipeSubGateway('');
    }
  }, [swipeSubGatewayOptions, newSwipeSubGateway]);

  // Customer / Card Details
  const [customer, setCustomer] = useState(item.customer_name || '');
  const [phone, setPhone] = useState(item.customer_phone || '');
  const [bank, setBank] = useState(item.cc_bank || 'AXIS');
  const [cardType, setCardType] = useState(item.card_type || 'RUPAY');
  const [variant, setVariant] = useState(item.cc_variant || 'PULSE');
  const [last4, setLast4] = useState(item.cc_last_4 || '');
  const [remarks, setRemarks] = useState(item.remarks || 'NOT ANSWER');

  // Customer Charges (Section 3)
  const initialSwipeChargeSum = (item.swipe_splits || []).reduce(
    (acc, s) => acc + (Number(s.amount || 0) * Number(s.cust_rate || 0)) / 100,
    0
  );
  const [totalCustomerCharges, setTotalCustomerCharges] = useState(() => {
    const existing = Number(item.total_customer_charges || 0);
    if (existing > 0) return existing.toFixed(2);
    if (initialSwipeChargeSum > 0) return initialSwipeChargeSum.toFixed(2);
    return '';
  });
  const [chargesPaymentMode, setChargesPaymentMode] = useState(item.charges_payment_mode || 'CASH');

  // Section 4: Customer Payout from Website Wallet
  const existingPayoutSplits = Array.isArray(item.payout_splits) ? item.payout_splits : [];
  const hasPendingPayout = Number(item.pending_customer_payout || 0) > 0.01;
  const [payoutMode, setPayoutMode] = useState(() =>
    existingPayoutSplits.length > 1 || hasPendingPayout ? 'partial' : 'full'
  );
  const [customerPayoutAmount, setCustomerPayoutAmount] = useState(() => {
    const existingAmt = Number(item.customer_payout_amount || 0);
    return existingAmt > 0 ? String(existingAmt) : '';
  });
  const [fullPayoutGateway, setFullPayoutGateway] = useState(
    () => existingPayoutSplits[0]?.gateway || item.payout_gateway || gatewayOptions[0] || 'BANKPAY'
  );
  const [payoutDest, setPayoutDest] = useState(
    () => existingPayoutSplits[0]?.payment_method || item.payout_dest || 'IMPS'
  );
  const [payoutSplits, setPayoutSplits] = useState(existingPayoutSplits);
  const [splitDraftGateway, setSplitDraftGateway] = useState(
    () => item.payout_gateway || gatewayOptions[0] || 'BANKPAY'
  );
  const [splitDraftMethod, setSplitDraftMethod] = useState('IMPS');
  const [splitDraftAmount, setSplitDraftAmount] = useState('');

  const [loading, setLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [error, setError] = useState('');
  const [copiedSwipe, setCopiedSwipe] = useState(false);
  const [copyNotification, setCopyNotification] = useState('');

  // Live Calculations
  const totalPaid = useMemo(() => {
    return billSplits.reduce((acc, s) => acc + (parseFloat(s.amount) || 0), 0);
  }, [billSplits]);

  const pending = useMemo(() => {
    return Math.max(0, (parseFloat(totalBill) || 0) - totalPaid);
  }, [totalBill, totalPaid]);

  const totalSwipe = useMemo(() => {
    return swipeSplits.reduce((acc, s) => acc + (parseFloat(s.amount) || 0), 0);
  }, [swipeSplits]);

  const remainingSwipe = useMemo(() => {
    return Math.max(0, (parseFloat(totalBill) || 0) - totalSwipe);
  }, [totalBill, totalSwipe]);

  const totalProfit = useMemo(() => {
    return swipeSplits.reduce((acc, s) => acc + (parseFloat(s.profit) || 0), 0);
  }, [swipeSplits]);

  const autoCustomerCharges = useMemo(() => {
    return swipeSplits.reduce(
      (acc, s) => acc + ((parseFloat(s.amount) || 0) * (parseFloat(s.cust_rate) || 0)) / 100,
      0
    );
  }, [swipeSplits]);

  const totalDraftSplitsPaid = useMemo(
    () => payoutSplits.reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
    [payoutSplits]
  );

  const effectivePayoutTarget = useMemo(() => {
    const entered = Number(customerPayoutAmount || 0);
    return entered > 0 ? entered : totalDraftSplitsPaid;
  }, [customerPayoutAmount, totalDraftSplitsPaid]);

  const pendingAfterDraftSplits = useMemo(() => {
    return Math.max(0, Number((effectivePayoutTarget - totalDraftSplitsPaid).toFixed(2)));
  }, [effectivePayoutTarget, totalDraftSplitsPaid]);

  const todayDateStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const persistCustomerPayoutSplits = async (nextSplits, targetAmt, nextGw, nextMethod) => {
    setError('');
    try {
      setSaveStatus('Autosaving customer payout...');
      const res = await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        customer_payout_amount: Number((targetAmt || 0).toFixed(2)),
        payout_gateway: String(nextGw || fullPayoutGateway || 'BANKPAY').trim().toUpperCase(),
        payout_dest: String(nextMethod || payoutDest || 'IMPS').trim().toUpperCase(),
        payout_splits: nextSplits,
      });
      if (Array.isArray(res?.data?.payout_splits)) {
        setPayoutSplits(res.data.payout_splits);
      }
      setSaveStatus('✓ Payout Saved & Deducted from Wallet');
      setTimeout(() => setSaveStatus(''), 3000);
      await refreshBillingWallets();
      if (onReload) onReload();
    } catch (err) {
      console.error('Customer payout autosave error:', err);
      const msg = err.response?.data?.detail || 'Failed to save customer payout';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
      setSaveStatus('Autosave failed');
    }
  };

  const handleSaveFullCustomerPayout = async () => {
    const amt = Number(customerPayoutAmount || 0);
    if (amt <= 0) {
      setError('Please enter Customer Payout Amount (₹) greater than 0.');
      return;
    }
    const gw = String(fullPayoutGateway || gatewayOptions[0] || 'BANKPAY').trim().toUpperCase();
    const pm = String(payoutDest || 'IMPS').trim().toUpperCase();
    const nextSplits = [
      {
        gateway: gw,
        payment_method: pm,
        amount: Number(amt.toFixed(2)),
        date: todayDateStr,
      },
    ];
    setPayoutSplits(nextSplits);
    await persistCustomerPayoutSplits(nextSplits, amt, gw, pm);
  };

  const handleAddPayoutSplitDraft = async () => {
    const amt = Number(splitDraftAmount || 0);
    if (amt <= 0) {
      setError('Please enter the payout amount sent from this website.');
      return;
    }
    const gw = String(splitDraftGateway || gatewayOptions[0] || 'BANKPAY').trim().toUpperCase();
    const pm = String(splitDraftMethod || payoutDest || 'IMPS').trim().toUpperCase();
    const nextSplits = [
      ...payoutSplits,
      { gateway: gw, payment_method: pm, amount: Number(amt.toFixed(2)), date: todayDateStr },
    ];
    const nextTotalPaid = totalDraftSplitsPaid + amt;
    const currentTarget = Number(customerPayoutAmount || 0);
    const nextTarget = currentTarget > 0 ? currentTarget : nextTotalPaid;
    if (currentTarget <= 0) {
      setCustomerPayoutAmount(nextTotalPaid.toFixed(2));
    }
    setPayoutSplits(nextSplits);
    if (!payoutDest && pm) setPayoutDest(pm);
    const nextRem = Math.max(0, Number((nextTarget - nextTotalPaid).toFixed(2)));
    setSplitDraftAmount(nextRem > 0 ? String(nextRem) : '');
    await persistCustomerPayoutSplits(nextSplits, nextTarget, gw, pm);
  };

  const handleRemovePayoutSplitDraft = async (idx) => {
    const nextSplits = payoutSplits.filter((_, i) => i !== idx);
    setPayoutSplits(nextSplits);
    const targetAmt = Number(customerPayoutAmount || 0);
    await persistCustomerPayoutSplits(nextSplits, targetAmt, fullPayoutGateway, payoutDest);
  };

  const handleChargesPaymentModeChange = async (newMode) => {
    setChargesPaymentMode(newMode);
    setError('');
    const amtToSave =
      totalCustomerCharges !== '' && !isNaN(parseFloat(totalCustomerCharges))
        ? parseFloat(totalCustomerCharges)
        : Number(autoCustomerCharges.toFixed(2));
    try {
      setSaveStatus('Autosaving charges status...');
      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        total_customer_charges: amtToSave,
        charges_payment_mode: newMode,
      });
      setSaveStatus('✓ Autosaved');
      setTimeout(() => setSaveStatus(''), 3000);
      if (onReload) onReload();
    } catch (err) {
      console.error('Charges status autosave error:', err);
      setSaveStatus('Save failed');
    }
  };

  // Copy helper
  const handleCopyAmount = async (val, label = 'Swipe amount') => {
    if (!val) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(String(val));
      } else if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
        const ta = document.createElement('textarea');
        ta.value = String(val);
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
    } catch (e) {
      // Ignore clipboard fallback error in test environment
    }
    setCopiedSwipe(true);
    setCopyNotification(`✓ ${label} ₹${Number(val).toLocaleString('en-IN')} copied to clipboard!`);
    setTimeout(() => {
      setCopiedSwipe(false);
      setCopyNotification('');
    }, 2500);
  };

  // Add a Bill Payment split with autosave & pending limit validation
  const handleAddBillSplit = async (e) => {
    e.preventDefault();
    setError('');
    const amt = parseFloat(newPayAmount);
    if (isNaN(amt) || amt <= 0) {
      setError('Please enter a valid payment amount.');
      return;
    }

    if (pending <= 0.001) {
      setError('Bill is already fully paid! Outstanding pending is ₹0.00. No further payment splits can be added.');
      return;
    }

    if (amt > pending + 0.01) {
      setError(
        `Cannot add payment split of ₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}. Maximum allowed is remaining due of ₹${pending.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (Total Bill Due: ₹${Number(totalBill).toLocaleString('en-IN', { minimumFractionDigits: 2 })}, Paid: ₹${totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}).`
      );
      return;
    }

    const newSplit = {
      id: Date.now(),
      amount: amt,
      gateway: newPayGateway,
      date: newPayDate,
    };
    const updated = [...billSplits, newSplit];
    setBillSplits(updated);
    setNewPayAmount('');

    try {
      setSaveStatus('Autosaving split...');
      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        bill_splits: updated,
      });
      setSaveStatus('✓ Autosaved');
      setTimeout(() => setSaveStatus(''), 3000);
      await refreshBillingWallets();
      if (onReload) onReload();
    } catch (err) {
      console.error('Autosave error:', err);
      const msg = err.response?.data?.detail || err.response?.data?.bill_splits || 'Autosave failed';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
      setSaveStatus('Autosave failed');
      setBillSplits(billSplits);
    }
  };

  // Remove a Bill Payment split with autosave
  const handleRemoveBillSplit = async (splitId) => {
    setError('');
    const updated = billSplits.filter((s) => s.id !== splitId);
    setBillSplits(updated);

    try {
      setSaveStatus('Autosaving removal...');
      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        bill_splits: updated,
      });
      setSaveStatus('✓ Autosaved');
      setTimeout(() => setSaveStatus(''), 3000);
      await refreshBillingWallets();
      if (onReload) onReload();
    } catch (err) {
      console.error('Autosave error:', err);
    }
  };

  // Add a Swipe split with autosave & remaining swipe ceiling validation
  const handleAddSwipeSplit = async (e) => {
    e.preventDefault();
    setError('');
    const amt = parseFloat(newSwipeAmount);
    if (isNaN(amt) || amt <= 0) {
      setError('Please enter a valid swipe amount.');
      return;
    }

    if (remainingSwipe <= 0.001) {
      setError('Card rolling is already 100% swiped out! Total swiped out matches bill due.');
      return;
    }

    if (amt > remainingSwipe + 0.01) {
      setError(
        `Cannot add card swipe of ₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}. Maximum allowed swipe limit is remaining ₹${remainingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (Total Bill Due: ₹${Number(totalBill).toLocaleString('en-IN', { minimumFractionDigits: 2 })}, Swiped Out: ₹${totalSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}).`
      );
      return;
    }

    const custR = parseFloat(newCustRate) || 0;
    const origR = parseFloat(newOrigRate) || 0;

    let gatewayImpsFee = 0;
    if (selectedSwipeGatewayObj) {
      const pmUpper = String(newPaymentMethod || '').trim().toUpperCase();
      const nonImpsMethods = ['NEFT', 'RTGS', 'UPI', 'CASH'];
      const isSameRail = String(selectedSwipeGatewayObj.name).trim().toUpperCase() === pmUpper;
      if (!nonImpsMethods.includes(pmUpper) || isSameRail) {
        const feeVal = parseFloat(selectedSwipeGatewayObj.charge_value) || 0;
        gatewayImpsFee =
          selectedSwipeGatewayObj.charge_type === 'percent' ? amt * (feeVal / 100) : feeVal;
      }
    }

    const grossSpread = amt * ((custR - origR) / 100) - gatewayImpsFee;
    const pgChrg = amt * (origR / 100) + gatewayImpsFee;
    const estSettled = Math.max(0, amt - pgChrg);

    const newSplit = {
      id: Date.now(),
      amount: amt,
      gateway: newSwipeGateway,
      sub_gateway: newSwipeSubGateway,
      payment_method: newPaymentMethod,
      cust_rate: custR,
      cust_charge: parseFloat(((amt * custR) / 100).toFixed(2)),
    };
    if (isAdmin) {
      newSplit.orig_rate = origR;
      newSplit.pg_charges = parseFloat(pgChrg.toFixed(2));
      newSplit.settled_amount = parseFloat(estSettled.toFixed(2));
      newSplit.profit = parseFloat(grossSpread.toFixed(2));
    }
    const updated = [...swipeSplits, newSplit];
    const nextAutoCharges = updated.reduce(
      (acc, s) => acc + ((parseFloat(s.amount) || 0) * (parseFloat(s.cust_rate) || 0)) / 100,
      0
    );
    setSwipeSplits(updated);
    setTotalCustomerCharges(nextAutoCharges.toFixed(2));
    setNewSwipeAmount('');

    try {
      setSaveStatus('Autosaving swipe...');
      const patchRes = await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        swipe_splits: updated,
        total_customer_charges: Number(nextAutoCharges.toFixed(2)),
        charges_payment_mode: chargesPaymentMode,
      });
      if (Array.isArray(patchRes?.data?.swipe_splits)) {
        setSwipeSplits(patchRes.data.swipe_splits);
      }
      setSaveStatus('✓ Autosaved & Credited to Bill Wallet');
      setTimeout(() => setSaveStatus(''), 3000);
      await refreshBillingWallets();
      if (onReload) onReload();
    } catch (err) {
      console.error('Autosave error:', err);
      const msg = err.response?.data?.detail || err.response?.data?.swipe_splits || 'Autosave failed';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
      setSaveStatus('Autosave failed');
      setSwipeSplits(swipeSplits);
    }
  };

  // Remove a Swipe split with autosave
  const handleRemoveSwipeSplit = async (splitId) => {
    setError('');
    const updated = swipeSplits.filter((s) => s.id !== splitId);
    const nextAutoCharges = updated.reduce(
      (acc, s) => acc + ((parseFloat(s.amount) || 0) * (parseFloat(s.cust_rate) || 0)) / 100,
      0
    );
    setSwipeSplits(updated);
    setTotalCustomerCharges(updated.length > 0 ? nextAutoCharges.toFixed(2) : '');

    try {
      setSaveStatus('Autosaving removal...');
      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        swipe_splits: updated,
        total_customer_charges: Number(nextAutoCharges.toFixed(2)),
        charges_payment_mode: chargesPaymentMode,
      });
      setSaveStatus('✓ Autosaved');
      setTimeout(() => setSaveStatus(''), 3000);
      await refreshBillingWallets();
      if (onReload) onReload();
    } catch (err) {
      console.error('Autosave error:', err);
    }
  };

  // Save all changes back to single master record
  const handleSave = async () => {
    const billAmt = parseFloat(totalBill);
    if (isNaN(billAmt) || billAmt <= 0) {
      setError('Please enter a valid Total Bill Due amount.');
      return;
    }
    if (billAmt < totalPaid - 0.01) {
      setError(
        `Total Bill Due (₹${billAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}) cannot be less than total payments already recorded (₹${totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}).`
      );
      return;
    }
    if (billAmt < totalSwipe - 0.01) {
      setError(
        `Total Bill Due (₹${billAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}) cannot be less than total card swipes already recorded (₹${totalSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}).`
      );
      return;
    }

    setLoading(true);
    setError('');

    try {
      const finalChargesAmt =
        totalCustomerCharges !== '' && !isNaN(parseFloat(totalCustomerCharges))
          ? parseFloat(totalCustomerCharges)
          : Number(autoCustomerCharges.toFixed(2));

      const targetPayoutAmt = Number(customerPayoutAmount || 0);
      let finalPayoutSplits = [...payoutSplits];
      if (payoutMode === 'full') {
        if (targetPayoutAmt > 0) {
          finalPayoutSplits = [
            {
              gateway: String(fullPayoutGateway || gatewayOptions[0] || 'BANKPAY').trim().toUpperCase(),
              payment_method: String(payoutDest || 'IMPS').trim().toUpperCase(),
              amount: Number(targetPayoutAmt.toFixed(2)),
              date: todayDateStr,
            },
          ];
        } else {
          finalPayoutSplits = [];
        }
      } else {
        const draftAmt = Number(splitDraftAmount || 0);
        if (draftAmt > 0 && finalPayoutSplits.length === 0) {
          finalPayoutSplits.push({
            gateway: String(splitDraftGateway || gatewayOptions[0] || 'BANKPAY').trim().toUpperCase(),
            payment_method: String(splitDraftMethod || payoutDest || 'IMPS').trim().toUpperCase(),
            amount: Number(draftAmt.toFixed(2)),
            date: todayDateStr,
          });
        }
      }
      const derivedPayoutDest =
        payoutDest ||
        Array.from(new Set(finalPayoutSplits.map((s) => s.payment_method).filter(Boolean))).join(', ');
      const derivedPayoutGw =
        finalPayoutSplits[0]?.gateway || fullPayoutGateway || item.payout_gateway || '';

      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        customer_name: customer.trim(),
        customer_phone: phone.trim(),
        total_bill_amount: billAmt,
        bill_splits: billSplits,
        swipe_splits: swipeSplits,
        total_customer_charges: finalChargesAmt,
        charges_payment_mode: chargesPaymentMode,
        customer_payout_amount: Number((targetPayoutAmt > 0 ? targetPayoutAmt : finalPayoutSplits.reduce((a, s) => a + Number(s.amount || 0), 0)).toFixed(2)),
        payout_gateway: String(derivedPayoutGw).trim().toUpperCase(),
        payout_dest: String(derivedPayoutDest || '').trim().toUpperCase(),
        payout_splits: finalPayoutSplits,
        cc_bank: bank.trim(),
        card_type: cardType,
        cc_variant: variant.trim(),
        cc_last_4: last4.trim(),
        remarks,
      });
      await refreshBillingWallets();
      if (onReload) onReload();
      onSuccess();
    } catch (err) {
      console.error('Error saving billing record:', err);
      const msg = err.response?.data?.detail || err.response?.data?.bill_splits || err.message || 'Failed to save changes.';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto font-sans">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl p-6 space-y-6 my-8 max-h-[92vh] overflow-y-auto custom-scrollbar">
        {/* Header */}
        <div className="flex justify-between items-start border-b pb-4">
          <div>
            <div className="flex items-center space-x-2.5">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="px-2.5 py-1 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg transition flex items-center space-x-1"
                  title="Return to Step 1"
                >
                  <span>←</span>
                  <span>Step 1</span>
                </button>
              )}
              <h4 className="text-xl font-bold text-slate-900">
                Manage Billing &amp; Rolling: {customer}
              </h4>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                {item.branch}
              </span>
              {saveStatus && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full animate-pulse">
                  {saveStatus}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Add multiple bill payment splits until pending reaches ₹0, then record card withdrawal swipes in this single transaction.
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold text-2xl leading-none" title="Close">
            &times;
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-medium">
            {error}
          </div>
        )}

        {copyNotification && (
          <div className="p-2.5 bg-purple-50 border border-purple-200 rounded-xl text-purple-800 text-xs font-bold flex items-center justify-between">
            <span>{copyNotification}</span>
            <span className="text-[10px] text-purple-600 font-normal">Ready to paste into gateway or swipe machine</span>
          </div>
        )}

        {/* Live Progress Balance Banner */}
        <div className="bg-slate-900 text-white rounded-2xl p-5 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="text-slate-400 uppercase text-[10px] font-bold">Total Bill Due</span>
              <p className="text-2xl font-black text-white mt-0.5">
                ₹{Number(totalBill).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div>
              <span className="text-blue-300 uppercase text-[10px] font-bold">Total Paid So Far</span>
              <p className="text-2xl font-black text-blue-400 mt-0.5">
                ₹{totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div>
              <span className="text-amber-300 uppercase text-[10px] font-bold">Outstanding Pending</span>
              <p className={`text-2xl font-black mt-0.5 ${pending <= 0.01 ? 'text-emerald-400' : 'text-amber-400'}`}>
                ₹{pending.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div>
              <span className="text-purple-300 uppercase text-[10px] font-bold">Swiped Out</span>
              <p className="text-2xl font-black text-purple-300 mt-0.5">
                ₹{totalSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-purple-200/80 font-medium">
                {remainingSwipe <= 0.01
                  ? '✓ 100% Swiped Out'
                  : `₹${remainingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })} left to swipe`}
              </span>
            </div>
            {isAdmin && (
              <div>
                <span className="text-emerald-300 uppercase text-[10px] font-bold">Net Profit</span>
                <p className="text-2xl font-black text-emerald-400 mt-0.5">
                  ₹{totalProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </p>
              </div>
            )}
          </div>

          {/* Pending / Completed Status Bar */}
          <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {pending <= 0.01 ? (
                <span className="inline-flex items-center space-x-1.5 text-emerald-400 font-bold bg-emerald-950/70 border border-emerald-800/80 px-3 py-1 rounded-full">
                  <span>✓</span>
                  <span>Bill Payment Completed! Pending Balance is ₹0.00. Ready for card rolling.</span>
                </span>
              ) : (
                <span className="inline-flex items-center space-x-1.5 text-amber-300 font-bold bg-amber-950/70 border border-amber-800/80 px-3 py-1 rounded-full">
                  <span>⏳</span>
                  <span>₹{pending.toLocaleString('en-IN', { minimumFractionDigits: 2 })} Remaining to complete bill</span>
                </span>
              )}

              {remainingSwipe <= 0.01 && (
                <span className="inline-flex items-center space-x-1.5 text-purple-300 font-bold bg-purple-950/70 border border-purple-800/80 px-3 py-1 rounded-full">
                  <span>✓</span>
                  <span>Card Rolling 100% Swiped Out!</span>
                </span>
              )}
            </div>

            <div className="flex items-center space-x-2">
              {pending > 0 && (
                <button
                  type="button"
                  onClick={() => setNewPayAmount(pending.toFixed(2))}
                  className="text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 px-2.5 py-1 rounded-lg transition"
                >
                  Auto-fill Remaining Due (₹{pending.toFixed(2)})
                </button>
              )}
              {remainingSwipe > 0 && (
                <button
                  type="button"
                  onClick={() => setNewSwipeAmount(remainingSwipe.toFixed(2))}
                  className="text-[11px] font-bold bg-purple-600 hover:bg-purple-500 text-white px-2.5 py-1 rounded-lg transition"
                >
                  Auto-fill Remaining Swipe (₹{remainingSwipe.toFixed(2)})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* SECTION 1: BILL PAYMENT SPLITS (PAYING THE DUE) */}
        <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-5 space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h5 className="font-bold text-slate-900 text-sm">
                1. Bill Payment Tranches (Clearing the Due)
              </h5>
              <p className="text-xs text-slate-500">
                Record each partial payment through various gateways (e.g., ₹30k Central QR, ₹25k N1Pay).
              </p>
            </div>
            <span className="text-xs font-bold text-blue-700 bg-blue-100 px-2.5 py-1 rounded-md">
              {billSplits.length} {billSplits.length === 1 ? 'Split' : 'Splits'} Recorded
            </span>
          </div>

          {/* Table of Bill Splits */}
          <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-2.5">Tranche #</th>
                  <th className="p-2.5">Amount (₹)</th>
                  <th className="p-2.5">Gateway / Platform</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {billSplits.length > 0 ? (
                  billSplits.map((s, idx) => (
                    <tr key={s.id || idx} className="hover:bg-slate-50">
                      <td className="p-2.5 font-bold text-slate-500">Split {idx + 1}</td>
                      <td className="p-2.5 font-extrabold text-blue-700">
                        ₹{Number(s.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-2.5">
                        <span className="bg-slate-100 border border-slate-200 text-slate-800 px-2 py-0.5 rounded font-bold">
                          {s.gateway}
                        </span>
                      </td>
                      <td className="p-2.5 text-slate-600">{s.date || '—'}</td>
                      <td className="p-2.5 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setNewSwipeAmount(String(s.amount));
                            handleCopyAmount(s.amount, `Tranche Split`);
                          }}
                          className="text-purple-600 hover:text-purple-800 font-bold text-[11px] bg-purple-50 hover:bg-purple-100 border border-purple-200 px-2 py-0.5 rounded transition"
                          title="Fill and copy this tranche amount into Swipe Amount"
                        >
                          📋 Copy to Swipe
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveBillSplit(s.id)}
                          className="text-red-500 hover:text-red-700 font-bold text-[11px]"
                          title="Remove split"
                        >
                          ✕ Remove
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-slate-400 font-sans">
                      No payment splits recorded yet. Add one below.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Add Split Form */}
          {pending <= 0.001 ? (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3.5 rounded-xl text-xs font-semibold flex items-center space-x-2">
              <span className="text-base">✓</span>
              <span>
                Bill payment is 100% completed! Outstanding pending balance is ₹0.00. No further payment splits are allowed.
              </span>
            </div>
          ) : (
            <form onSubmit={handleAddBillSplit} className="bg-white p-3.5 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end font-sans">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                  Payment Amount (₹) *
                  <span className="text-amber-700 font-bold ml-1.5 lowercase text-[10px]">
                    (max: ₹{pending.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
                  </span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  max={pending}
                  value={newPayAmount}
                  onChange={(e) => setNewPayAmount(e.target.value)}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder={`Max ₹${pending.toFixed(2)}`}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                  Pay From Bill Wallet / Mode
                </label>
                <select
                  aria-label="Pay Bill From Website Wallet"
                  value={newPayGateway}
                  onChange={(e) => setNewPayGateway(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white font-medium"
                >
                  {gatewayOptions.map((g) => (
                    <option key={g} value={g}>
                      {formatBillingWalletLabel(g)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                  Date Paid {(role === 'staff' || role === 'team_lead') && <span className="text-[10px] text-indigo-600 font-bold">(Today)</span>}
                </label>
                <input
                  type="date"
                  value={newPayDate}
                  onChange={(e) => setNewPayDate(e.target.value)}
                  disabled={role === 'staff' || role === 'team_lead'}
                  className={`w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm ${
                    (role === 'staff' || role === 'team_lead') ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div>
                <button
                  type="submit"
                  className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-sm transition"
                >
                  + Add Payment Split
                </button>
              </div>
            </form>
          )}
        </div>

        {/* SECTION 2: CARD SWIPE / WITHDRAWAL (ROLLING BACK MONEY) */}
        <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-5 space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h5 className="font-bold text-slate-900 text-sm">
                2. Card Swipes &amp; Withdrawals (Rolling Money Back)
              </h5>
              <p className="text-xs text-slate-500">
                Track card swipe withdrawals via N1Pay, Central QR, etc., with customer &amp; our fee percentages.
              </p>
            </div>
            <span className="text-xs font-bold text-purple-700 bg-purple-100 px-2.5 py-1 rounded-md">
              {swipeSplits.length} {swipeSplits.length === 1 ? 'Swipe' : 'Swipes'} Recorded
            </span>
          </div>

          {/* Table of Swipe Splits */}
          <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-2.5">Swipe #</th>
                  <th className="p-2.5">Amount (₹)</th>
                  <th className="p-2.5">Gateway / Sub-Gateway</th>
                  <th className="p-2.5">Payment Method</th>
                  <th className="p-2.5">Cust %</th>
                  <th className="p-2.5 bg-indigo-50 text-indigo-900">Cust Chrg (₹)</th>
                  {isAdmin && <th className="p-2.5">Our %</th>}
                  {isAdmin && <th className="p-2.5">PG Charges</th>}
                  {isAdmin && <th className="p-2.5">Profit (₹)</th>}
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {swipeSplits.length > 0 ? (
                  swipeSplits.map((sw, idx) => (
                    <tr key={sw.id || idx} className="hover:bg-slate-50">
                      <td className="p-2.5 font-bold text-slate-500">Swipe {idx + 1}</td>
                      <td className="p-2.5 font-extrabold text-purple-800">
                        <div>₹{Number(sw.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                        {sw.settled_amount !== undefined && sw.settled_amount !== null && (
                          <div className="text-[10px] font-bold text-emerald-700">
                            Wallet +₹{Number(sw.settled_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">
                        <span className="bg-slate-100 border border-slate-200 text-slate-800 px-2 py-0.5 rounded font-bold">
                          {sw.gateway}
                        </span>
                        {sw.sub_gateway && (
                          <span className="ml-1 bg-indigo-50 border border-indigo-200 text-indigo-700 px-2 py-0.5 rounded font-bold">
                            {sw.sub_gateway}
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 text-slate-600">{sw.payment_method || '—'}</td>
                      <td className="p-2.5">{sw.cust_rate}%</td>
                      <td className="p-2.5 font-extrabold text-indigo-800 bg-indigo-50/40">
                        ₹{Number(
                          sw.cust_charge !== undefined
                            ? sw.cust_charge
                            : (Number(sw.amount || 0) * Number(sw.cust_rate || 0)) / 100
                        ).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      {isAdmin && <td className="p-2.5">{sw.orig_rate}%</td>}
                      {isAdmin && <td className="p-2.5 text-rose-600 font-medium">₹{Number(sw.pg_charges || 0).toFixed(2)}</td>}
                      {isAdmin && <td className="p-2.5 font-extrabold text-emerald-700">₹{Number(sw.profit || 0).toFixed(2)}</td>}
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveSwipeSplit(sw.id)}
                          className="text-red-500 hover:text-red-700 font-bold"
                          title="Remove swipe"
                        >
                          ✕ Remove
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={isAdmin ? 10 : 7} className="p-4 text-center text-slate-400 font-sans">
                      No card swipe withdrawals recorded yet. Add one below once card limit is restored.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Add Swipe Split Form */}
          {remainingSwipe <= 0.001 ? (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3.5 rounded-xl text-xs font-semibold flex items-center space-x-2">
              <span className="text-base">✓</span>
              <span>
                Card swipe withdrawals 100% completed! Total swiped out matches total bill due (₹0.00 remaining to swipe). No further card swipes allowed.
              </span>
            </div>
          ) : (
            <form onSubmit={handleAddSwipeSplit} className={`bg-white p-3.5 rounded-xl border border-slate-200 grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-6' : 'sm:grid-cols-5'} gap-3 items-end font-sans`}>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold uppercase text-slate-700">
                    Swipe Amount (₹) <span className="text-rose-600 font-black">*</span>
                  </label>
                  {newSwipeAmount && (
                    <button
                      type="button"
                      onClick={() => handleCopyAmount(newSwipeAmount, 'Swipe amount')}
                      className="text-[10px] font-bold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-1.5 py-0.5 rounded transition flex items-center space-x-1"
                      title="Copy swipe amount to clipboard"
                    >
                      <span>{copiedSwipe ? '✓ Copied' : '📋 Copy'}</span>
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    max={remainingSwipe}
                    value={newSwipeAmount}
                    onChange={(e) => setNewSwipeAmount(e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder={`Max ₹${remainingSwipe.toFixed(2)}`}
                    className="w-full pl-3 pr-16 py-1.5 border border-slate-300 rounded-lg text-sm font-mono font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyAmount(newSwipeAmount, 'Swipe amount')}
                    disabled={!newSwipeAmount}
                    className="absolute right-1 top-1/2 -translate-y-1/2 px-2 py-0.5 text-[10px] font-bold rounded bg-purple-100 hover:bg-purple-200 text-purple-800 disabled:opacity-40 transition"
                    title="Copy swipe amount"
                  >
                    {copiedSwipe ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <span className="block text-purple-700 font-bold lowercase text-[10px] mt-0.5">
                  (max: ₹{remainingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                  Gateway <span className="text-rose-600 font-black">*</span>
                </label>
                <select
                  aria-label="Swipe Gateway"
                  value={newSwipeGateway}
                  onChange={(e) => setNewSwipeGateway(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white font-medium"
                >
                  {gatewayOptions.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                  Sub-Gateway {swipeSubGatewayOptions.length > 0 && <span className="text-rose-600 font-black">*</span>}
                </label>
                <select
                  aria-label="Swipe Sub-Gateway"
                  value={newSwipeSubGateway}
                  onChange={(e) => setNewSwipeSubGateway(e.target.value)}
                  disabled={swipeSubGatewayOptions.length === 0}
                  required={swipeSubGatewayOptions.length > 0}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white font-medium disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {swipeSubGatewayOptions.length > 0 ? (
                    swipeSubGatewayOptions.map((sub) => (
                      <option key={sub.name} value={sub.name}>
                        {sub.name}{isAdmin ? ` (${Number(sub.charge_percent).toFixed(2)}%)` : ''}
                      </option>
                    ))
                  ) : (
                    <option value="">No sub-gateways</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                  Payment Method
                </label>
                <input
                  type="text"
                  list="billing-payment-method-options"
                  value={newPaymentMethod}
                  onChange={(e) => setNewPaymentMethod(e.target.value)}
                  placeholder="IMPS / NEFT / UPI"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-medium"
                />
                <datalist id="billing-payment-method-options">
                  <option value="IMPS" />
                  <option value="NEFT" />
                  <option value="RTGS" />
                  <option value="UPI" />
                  <option value="BANK TRANSFER" />
                  <option value="CASH" />
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                  Cust Chrg (%) <span className="text-rose-600 font-black">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newCustRate}
                  onChange={(e) => setNewCustRate(e.target.value)}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder="2.00"
                  required
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>

              {isAdmin && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    Our / PG (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={newOrigRate}
                    onChange={(e) => setNewOrigRate(e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="2.35"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
              )}

              <div className={isAdmin ? 'sm:col-span-6 flex justify-end' : ''}>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold shadow-sm transition"
                >
                  + Add Swipe Split
                </button>
              </div>
            </form>
          )}
        </div>

        {/* SECTION 3: CUSTOMER CHARGES TO COLLECT & PAYMENT STATUS (ALL ROLES) */}
        <div className="bg-indigo-50/70 border-2 border-indigo-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="font-extrabold text-indigo-950 text-sm">
                3. Customer Charges to Collect &amp; Payment Status
              </h5>
              <p className="text-xs text-slate-600">
                Total service charges to collect from the customer across all swipe splits, and how the customer paid those charges.
              </p>
            </div>
            <div className="bg-indigo-600 text-white px-3.5 py-1.5 rounded-xl text-xs font-extrabold shadow-xs">
              Take From Customer: ₹{(
                totalCustomerCharges !== '' && !isNaN(parseFloat(totalCustomerCharges))
                  ? parseFloat(totalCustomerCharges)
                  : autoCustomerCharges
              ).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>

          {swipeSplits.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {swipeSplits.map((sw, idx) => {
                const splitChrg =
                  sw.cust_charge !== undefined
                    ? Number(sw.cust_charge)
                    : (Number(sw.amount || 0) * Number(sw.cust_rate || 0)) / 100;
                return (
                  <span
                    key={sw.id || idx}
                    className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-indigo-200 text-indigo-900"
                  >
                    {sw.gateway}{sw.sub_gateway ? ` (${sw.sub_gateway})` : ''}: ₹{Number(sw.amount).toLocaleString('en-IN')} × {sw.cust_rate}% = ₹{splitChrg.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start bg-white p-4 rounded-xl border border-indigo-100">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="billingTotalChargesInput" className="block text-xs font-bold uppercase text-slate-700">
                  Total Charges (₹) (Auto-Filled)
                </label>
                {autoCustomerCharges > 0 && Number(totalCustomerCharges || 0) !== Number(autoCustomerCharges.toFixed(2)) && (
                  <button
                    type="button"
                    onClick={() => setTotalCustomerCharges(autoCustomerCharges.toFixed(2))}
                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    ↺ Reset to ₹{autoCustomerCharges.toFixed(2)}
                  </button>
                )}
              </div>
              <input
                id="billingTotalChargesInput"
                aria-label="Total Charges"
                type="number"
                step="0.01"
                value={totalCustomerCharges}
                onChange={(e) => setTotalCustomerCharges(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                placeholder={autoCustomerCharges > 0 ? autoCustomerCharges.toFixed(2) : '0.00'}
                className="w-full px-3 py-2 border border-indigo-300 rounded-xl text-base font-mono font-extrabold text-indigo-950 focus:ring-2 focus:ring-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Auto-computed from every swipe&apos;s Customer Rate (%). Employee collects this amount from customer.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                Status of Charges (Received Mode) *
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleChargesPaymentModeChange('CASH')}
                  className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    chargesPaymentMode === 'CASH'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  💵 Cash
                </button>
                <button
                  type="button"
                  onClick={() => handleChargesPaymentModeChange('CENTRAL_QR')}
                  className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    chargesPaymentMode === 'CENTRAL_QR'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  📱 Central QR
                </button>
                <button
                  type="button"
                  onClick={() => handleChargesPaymentModeChange('DEBTS')}
                  className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    chargesPaymentMode === 'DEBTS'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  📝 Debts
                </button>
              </div>
              {chargesPaymentMode === 'DEBTS' && (
                <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg mt-2">
                  📒 Saved to Debts page automatically for {customer || 'Customer'} ({phone || 'No Phone'})!
                </p>
              )}
            </div>
          </div>
        </div>

        {/* SECTION 4: HOW ARE YOU PAYING THE CUSTOMER? (FROM WEBSITE WALLET) */}
        <div className="bg-indigo-50/60 border-2 border-indigo-200 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-sm font-black uppercase tracking-wider text-indigo-950">
                💸 4. How Are You Paying the Customer? (From Website Wallet)
              </h5>
              <p className="text-xs text-slate-600">
                Money you send to the customer automatically subtracts from that Website&apos;s Wallet balance.
              </p>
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
                  if (!splitDraftGateway) setSplitDraftGateway(fullPayoutGateway || gatewayOptions[0] || 'BANKPAY');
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

          {payoutMode === 'full' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white p-3.5 rounded-xl border border-indigo-100 items-end">
              <div>
                <label htmlFor="billingPayoutWalletSelect" className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                  Send Money From Website Wallet
                </label>
                <select
                  id="billingPayoutWalletSelect"
                  aria-label="Send Money From Website Wallet"
                  value={fullPayoutGateway}
                  onChange={(e) => setFullPayoutGateway(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-semibold focus:ring-2 focus:ring-indigo-500"
                >
                  {gatewayOptions.map((gw) => (
                    <option key={gw} value={gw}>
                      {formatBillingWalletLabel(gw)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="billingCustomerPaymentMethodInput" className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                  Payment Method
                </label>
                <input
                  id="billingCustomerPaymentMethodInput"
                  aria-label="Customer Payout Payment Method"
                  type="text"
                  list="billing-customer-payout-method-options"
                  value={payoutDest}
                  onChange={(e) => setPayoutDest(e.target.value)}
                  placeholder="e.g. IMPS, NEFT, UPI, Bank Transfer"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 font-medium"
                />
                <datalist id="billing-customer-payout-method-options">
                  <option value="IMPS" />
                  <option value="NEFT" />
                  <option value="RTGS" />
                  <option value="UPI" />
                  <option value="BANK TRANSFER" />
                  <option value="CASH" />
                </datalist>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="billingCustomerPayoutAmountInput" className="block text-[11px] font-bold uppercase text-slate-600">
                    Amount to Pay Customer (₹)
                  </label>
                  {totalSwipe > totalPaid && (
                    <button
                      type="button"
                      onClick={() => setCustomerPayoutAmount((totalSwipe - totalPaid).toFixed(2))}
                      className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Fill Diff ₹{(totalSwipe - totalPaid).toLocaleString('en-IN')}
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    id="billingCustomerPayoutAmountInput"
                    aria-label="Customer Payout Amount"
                    type="number"
                    step="0.01"
                    value={customerPayoutAmount}
                    onChange={(e) => setCustomerPayoutAmount(e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="e.g. 0.00"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    data-testid="billing-save-payout-btn"
                    onClick={handleSaveFullCustomerPayout}
                    className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-extrabold whitespace-nowrap cursor-pointer shadow-xs transition"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 bg-white p-3.5 rounded-xl border border-amber-200">
              {/* 3-Box Payout Tracker */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-2">
                  <label htmlFor="billingPartialTargetInput" className="block text-[10px] font-bold uppercase text-blue-700">
                    To Give Customer (₹)
                  </label>
                  <input
                    id="billingPartialTargetInput"
                    aria-label="To Give Customer"
                    type="number"
                    step="0.01"
                    value={customerPayoutAmount}
                    onChange={(e) => setCustomerPayoutAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full mt-0.5 text-center bg-white border border-blue-200 rounded px-1.5 py-0.5 text-sm font-black text-blue-900"
                  />
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2 flex flex-col justify-center">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Paid So Far</div>
                  <div className="text-sm font-black text-emerald-800">
                    ₹{totalDraftSplitsPaid.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className={`border rounded-lg p-2 flex flex-col justify-center ${pendingAfterDraftSplits > 0.01 ? 'bg-amber-50 border-amber-300' : 'bg-emerald-50 border-emerald-300'}`}>
                  <div className={`text-[10px] font-bold uppercase ${pendingAfterDraftSplits > 0.01 ? 'text-amber-800' : 'text-emerald-700'}`}>
                    Pending to Pay
                  </div>
                  <div className={`text-sm font-black ${pendingAfterDraftSplits > 0.01 ? 'text-amber-900' : 'text-emerald-800'}`}>
                    ₹{pendingAfterDraftSplits.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              {/* Add Part Payment Row */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                    From Website
                  </label>
                  <select
                    aria-label="Billing Part Payout Website"
                    value={splitDraftGateway}
                    onChange={(e) => setSplitDraftGateway(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                  >
                    {gatewayOptions.map((gw) => (
                      <option key={gw} value={gw}>
                        {formatBillingWalletLabel(gw)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                    Payment Method
                  </label>
                  <input
                    type="text"
                    list="billing-customer-payout-method-options"
                    value={splitDraftMethod}
                    onChange={(e) => {
                      setSplitDraftMethod(e.target.value);
                      setPayoutDest(e.target.value);
                    }}
                    placeholder="IMPS / UPI"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-semibold"
                  />
                </div>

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
                  <input
                    type="number"
                    step="0.01"
                    aria-label="Billing Part Payout Amount"
                    value={splitDraftAmount}
                    onChange={(e) => setSplitDraftAmount(e.target.value)}
                    placeholder="e.g. 30000"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleAddPayoutSplitDraft}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-extrabold transition cursor-pointer"
                >
                  + Add Payment
                </button>
              </div>

              {payoutSplits.length > 0 && (
                <div className="space-y-1 pt-1">
                  {payoutSplits.map((sp, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg text-xs"
                    >
                      <span className="font-bold text-emerald-900">
                        {idx + 1}. Sent ₹{Number(sp.amount).toLocaleString('en-IN')} from {sp.gateway} ({sp.payment_method})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemovePayoutSplitDraft(idx)}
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

        {/* SECTION 5: CARD & CUSTOMER DETAILS */}
        <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-5 space-y-3">
          <h5 className="font-bold text-slate-900 text-sm">
            5. Customer &amp; Card Reference Information
          </h5>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">Customer Name</label>
              <input
                type="text"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs uppercase"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">Card Bank</label>
              <input
                type="text"
                value={bank}
                onChange={(e) => setBank(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs uppercase"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">Card Last 4 Digits</label>
              <input
                type="text"
                maxLength={4}
                value={last4}
                onChange={(e) => setLast4(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">Total Bill Due (₹)</label>
              <input
                type="number"
                step="0.01"
                value={totalBill}
                onChange={(e) => setTotalBill(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">Card Type</label>
              <input
                type="text"
                value={cardType}
                onChange={(e) => setCardType(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs uppercase"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">Card Variant</label>
              <input
                type="text"
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs uppercase"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">Call / Lead Status</label>
              <select
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value="NOT ANSWER">NOT ANSWER</option>
                <option value="CALL BACK">CALL BACK</option>
                <option value="PAID TODAY">PAID TODAY</option>
                <option value="COMPLETED">COMPLETED</option>
              </select>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap justify-between items-center gap-3 pt-4 border-t">
          <div className="flex items-center space-x-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 transition flex items-center space-x-1"
              >
                <span>←</span>
                <span>Back to Step 1</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              Done &amp; Close
            </button>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={loading}
            className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition disabled:opacity-50 flex items-center space-x-2"
          >
            <span>💾</span>
            <span>{loading ? 'Saving Master Record...' : 'Save & Update Billing Case'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
