import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { API_BASE_URL, getGatewayWallets, getBankAccounts, setBillingSettlement, formatTimestampIST, floorRupees } from '../api';
import GatewayWalletProfitGrid from './GatewayWalletProfitGrid';
import BackdatePermissionBanner from './BackdatePermissionBanner';
import BankSelectWithAdd from './BankSelectWithAdd';
import AmountInput from './AmountInput';

const isWithChargesSwipe = (sw) =>
  Boolean(sw?.with_charges) || String(sw?.swipe_mode || '').toUpperCase() === 'WITH_CHARGES';

const getWithChargesFactor = (ratePct) => {
  const p = (parseFloat(ratePct) || 0) / 100;
  return 1 + p + p * p;
};

const getSwipePrincipal = (sw) => {
  const amt = parseFloat(sw?.amount) || 0;
  if (!isWithChargesSwipe(sw)) return amt;
  if (sw?.base_amount !== undefined && sw?.base_amount !== null) {
    return parseFloat(sw.base_amount) || 0;
  }
  if (sw?.cust_charge !== undefined && sw?.cust_charge !== null) {
    return Math.max(0, amt - (parseFloat(sw.cust_charge) || 0));
  }
  const rate = parseFloat(sw?.cust_rate) || 0;
  return rate > 0 ? amt / getWithChargesFactor(rate) : amt;
};

const getSwipeCustCharge = (sw) => {
  if (sw?.cust_charge !== undefined && sw?.cust_charge !== null) {
    return Number(sw.cust_charge) || 0;
  }
  const amt = Number(sw?.amount || 0);
  const rate = Number(sw?.cust_rate || 0);
  if (isWithChargesSwipe(sw)) {
    return Math.max(0, amt - getSwipePrincipal(sw));
  }
  return (amt * rate) / 100;
};

export default function BillingManager({
  billingTransactions = [],
  transactions = [],
  activeBranch = 'Vijayawada',
  directory = [],
  platformCharges = [],
  banks = [],
  onBankAdded,
  role = 'admin',
  currentUser = '',
  canAccessBilling = false,
  reloadData,
  resumeRequest = null,
  onClearResumeRequest,
  onOpenHistory,
}) {
  const isAdmin = role === 'admin';
  const hasBillingAccess = role !== 'staff' || Boolean(canAccessBilling);
  const canApprove = role === 'admin' || role === 'team_lead';
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  // Filters state
  const [selectedYear, setSelectedYear] = useState('ALL');
  const [selectedDate, setSelectedDate] = useState(() => (role === 'admin' ? '' : todayStr));
  const prevRoleRef = useRef(role);
  useEffect(() => {
    if (prevRoleRef.current !== role) {
      prevRoleRef.current = role;
      setSelectedDate(role === 'admin' ? '' : todayStr);
      setSelectedYear('ALL');
    }
  }, [role, todayStr]);
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL, PENDING, COMPLETED
  const [searchQuery, setSearchQuery] = useState('');
  const [walletBalances, setWalletBalances] = useState([]);

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [resumeDraft, setResumeDraft] = useState(null);
  const [editingItem, setEditingItem] = useState(null); // active item being edited
  const [editingInitialStep, setEditingInitialStep] = useState(2);
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);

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
      setEditingInitialStep(resumeRequest.action === 'edit' ? 1 : 2);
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
      // Role scoping: Staff & Team Lead filter by calendar date & own entries when logged in
      if (role === 'staff' || role === 'team_lead') {
        if (selectedDate && item.date !== selectedDate) return false;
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
  }, [billingTransactions, selectedDate, selectedYear, statusFilter, searchQuery, role, currentUser]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const totalDue = filteredRecords.reduce((acc, r) => acc + (Number(r.total_bill_amount) || 0), 0);
    const totalPaid = filteredRecords.reduce((acc, r) => acc + (Number(r.total_paid_amount) || 0), 0);
    const totalPending = filteredRecords.reduce((acc, r) => acc + (Number(r.pending_amount) || 0), 0);
    const totalSwipe = filteredRecords.reduce((acc, r) => acc + (Number(r.total_swipe_amount) || 0), 0);
    const getRecordSwipedPrincipal = (r) => {
      if (Array.isArray(r.swipe_splits) && r.swipe_splits.length > 0) {
        return r.swipe_splits.reduce((s, sw) => s + getSwipePrincipal(sw), 0);
      }
      return Number(r.total_swipe_amount) || 0;
    };
    const getRecordPendingSwipe = (r) => {
      if (r?.include_pending_swipe) return 0;
      return Math.max(0, (Number(r.total_bill_amount) || 0) - getRecordSwipedPrincipal(r));
    };
    const totalPendingSwipe = filteredRecords.reduce(
      (acc, r) => acc + getRecordPendingSwipe(r),
      0
    );
    const pendingSwipeBillsCount = filteredRecords.filter(
      (r) => getRecordPendingSwipe(r) > 0.01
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

  // Export CSV Handler (Admin, Team Lead & Staff — non-admin exports omit profit columns and scope to own records)
  const handleExportCSV = () => {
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
          <button
            onClick={handleExportCSV}
            disabled={filteredRecords.length === 0}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 hover:border-slate-400 px-3.5 py-2 rounded-lg text-sm font-semibold shadow-sm transition flex items-center space-x-2 disabled:opacity-50"
          >
            <span>📥</span>
            <span>Download CSV</span>
          </button>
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
        onOpenHistory={onOpenHistory}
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
          /* Staff & Team Lead Calendar Date Filter Bar */
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center space-x-1.5 bg-white border border-indigo-200 rounded-lg px-2.5 py-1 shadow-sm">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center space-x-1">
                  <span>📅</span>
                  <span>Calendar Date:</span>
                </span>
                <input
                  type="date"
                  aria-label="Filter by Date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value || todayStr)}
                  className="text-xs font-semibold text-slate-800 focus:outline-none bg-transparent cursor-pointer"
                />
                {selectedDate !== todayStr && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayStr)}
                    className="ml-1 text-[11px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded font-bold transition cursor-pointer"
                    title="Jump to today's bills"
                  >
                    Today
                  </button>
                )}
              </div>
              <span className="text-xs font-bold text-indigo-900 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-xl">
                {selectedDate === todayStr
                  ? `Today's Bills (${selectedDate})`
                  : selectedDate
                    ? `Bills (${selectedDate})`
                    : 'All Dates Bills'}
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
                      <div>{item.date || '—'}</div>
                      {item.created_at && (
                        <div
                          className="text-[10px] text-slate-400 font-sans mt-0.5"
                          title={`Created ${formatTimestampIST(item.created_at)} IST`}
                        >
                          {formatTimestampIST(item.created_at, { timeOnly: true })}
                        </div>
                      )}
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
                        const swipedPrincipal = swipeSplits.length > 0
                          ? swipeSplits.reduce((acc, sw) => acc + getSwipePrincipal(sw), 0)
                          : Number(item.total_swipe_amount || 0);
                        const rawLeftToSwipe = Math.max(
                          0,
                          Number(item.total_bill_amount || 0) - swipedPrincipal
                        );
                        const settledWithCharges = Boolean(item.include_pending_swipe) && rawLeftToSwipe > 0.01;
                        return rawLeftToSwipe > 0.01 && !settledWithCharges ? (
                          <div className="mt-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                              ⏳ ₹{rawLeftToSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })} Left to Swipe
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              {settledWithCharges
                                ? `✓ Settled (+₹${rawLeftToSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })} in Charges)`
                                : '✓ Fully Swiped'}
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
                          (acc, sw) => acc + getSwipeCustCharge(sw),
                          0
                        );
                        const chrgAmt =
                          Number(item.total_customer_charges || 0) > 0
                            ? Number(item.total_customer_charges)
                            : calcFromSwipes;
                        const cSplits = Array.isArray(item.charges_splits) ? item.charges_splits : [];
                        const mode = String(item.charges_payment_mode || '').toUpperCase();
                        const swipeGatewayList = Array.from(
                          new Set(swipeSplits.map((sw) => String(sw.gateway || '').trim()).filter(Boolean))
                        ).join(', ');
                        return (
                          <div>
                            <div className="font-extrabold text-indigo-900">
                              ₹{chrgAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            {cSplits.length > 1 ? (
                              <div className="mt-0.5 flex flex-wrap justify-end gap-1">
                                {cSplits.map((csp, idx) => {
                                  const m = String(csp.mode || '').toUpperCase();
                                  const cls =
                                    m === 'CASH'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : m === 'CENTRAL_QR'
                                        ? 'bg-blue-100 text-blue-800 border-blue-300'
                                        : 'bg-rose-100 text-rose-800 border-rose-300';
                                  const lbl = m === 'CASH' ? '💵' : m === 'CENTRAL_QR' ? '📱 QR' : '📝 Debt';
                                  return (
                                    <span
                                      key={`${m}-${idx}`}
                                      className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-extrabold border ${cls}`}
                                    >
                                      {lbl}: ₹{Number(csp.amount || 0).toLocaleString('en-IN')}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : mode === 'DEBTS' ? (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                                📝 DEBTS
                              </span>
                            ) : mode === 'WEB_GATEWAY' ? (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-purple-100 text-purple-800 border border-purple-300">
                                🌐 {swipeGatewayList || 'WEB GATEWAY'}
                              </span>
                            ) : mode === 'CENTRAL_QR' ? (
                              <div>
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-blue-100 text-blue-800 border border-blue-300">
                                  📱 CENTRAL QR
                                </span>
                                {item.charges_qr_account && (
                                  <span className="block text-[9px] font-semibold text-blue-700 mt-0.5">
                                    {item.charges_qr_account}
                                  </span>
                                )}
                              </div>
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
                      {item.bill_category && item.bill_category !== 'CREDIT_CARD' && (
                        <span className="block text-[9px] font-bold text-indigo-700 mt-0.5">
                          {item.bill_category}{item.consumer_id ? ` • ${item.consumer_id}` : ''}
                        </span>
                      )}
                      {(() => {
                        const sst = String(item.settlement_status || 'SUCCESS').toUpperCase();
                        const bad = sst === 'FAILED' || sst === 'REFUNDED';
                        return (
                          <button
                            type="button"
                            onClick={async () => {
                              const next = bad ? 'SUCCESS' : 'REFUNDED';
                              if (!window.confirm(`Mark bill #${item.id} as ${next}?`)) return;
                              try {
                                await setBillingSettlement(item.id, { settlement_status: next });
                                if (reloadData) await reloadData();
                              } catch (err) {
                                alert(err?.response?.data?.detail || 'Failed to update status.');
                              }
                            }}
                            className={`mt-1 block px-1.5 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                              bad
                                ? 'bg-rose-50 text-rose-700 border-rose-300'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                            title="Toggle Bill Settlement Status (Success / Refunded)"
                          >
                            {sst}
                          </button>
                        );
                      })()}
                    </td>

                    {/* Actions */}
                    <td className="p-2.5 text-center whitespace-nowrap space-x-1.5 font-sans">
                      <button
                        onClick={() => {
                          setEditingInitialStep(2);
                          setEditingItem(JSON.parse(JSON.stringify(item)));
                        }}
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
                  {isAdmin && (selectedDate || selectedYear !== 'ALL' || searchQuery || statusFilter !== 'ALL') && (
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
                  {!isAdmin && (searchQuery || statusFilter !== 'ALL') && (
                    <button
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('ALL');
                      }}
                      className="mt-3 inline-flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold transition"
                    >
                      <span>✕</span>
                      <span>Reset Search &amp; Status Filters</span>
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showAddModal && (
        <AddBillingModal
          key={resumeDraft?.id || 'new'}
          activeBranch={activeBranch}
          staffOptions={staffOptions}
          gatewayOptions={gatewayOptions}
          platformCharges={platformCharges}
          banks={banks}
          onBankAdded={onBankAdded}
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

      {editingItem && (
        <EditBillingModal
          item={editingItem}
          initialStep={editingInitialStep}
          gatewayOptions={gatewayOptions}
          platformCharges={platformCharges}
          banks={banks}
          onBankAdded={onBankAdded}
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
  banks = [],
  onBankAdded,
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
  const [unlockBackdate, setUnlockBackdate] = useState(false);
  const [backdateApprovalId, setBackdateApprovalId] = useState(null);
  const [teamLeadBackdateReason, setTeamLeadBackdateReason] = useState('');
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

  // Row 5: Bill Category & Card Bank (Manual Text Input) & Card Network
  const [billCategory, setBillCategory] = useState(() => seed?.bill_category || 'CREDIT_CARD');
  const [billerName, setBillerName] = useState(() => seed?.biller_name || '');
  const [consumerId, setConsumerId] = useState(() => seed?.consumer_id || '');
  const [billingCycle, setBillingCycle] = useState(() => seed?.billing_cycle || '');
  const [receiptRef, setReceiptRef] = useState(() => seed?.receipt_ref || '');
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
            bill_category: billCategory || 'CREDIT_CARD',
            biller_name: billerName.trim(),
            consumer_id: consumerId.trim(),
            billing_cycle: billingCycle.trim(),
            receipt_ref: receiptRef.trim(),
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
        const createPayload = {
          branch: activeBranch,
          date,
          employee_name: employee,
          customer_name: customer.trim(),
          customer_phone: phone.trim(),
          bill_category: billCategory || 'CREDIT_CARD',
          biller_name: billerName.trim(),
          consumer_id: consumerId.trim(),
          billing_cycle: billingCycle.trim(),
          receipt_ref: receiptRef.trim(),
          total_bill_amount: billAmt,
          bill_splits: [],
          swipe_splits: [],
          cc_bank: bank.trim(),
          card_type: cardType,
          cc_variant: variant.trim(),
          cc_last_4: last4.trim(),
          remarks,
        };
        if (backdateApprovalId) {
          createPayload.backdate_approval_id = backdateApprovalId;
        }
        if (role === 'team_lead' && teamLeadBackdateReason.trim()) {
          createPayload.backdate_reason = teamLeadBackdateReason.trim();
          createPayload.team_lead_override = true;
        }
        const response = await axios.post(
          `${API_BASE_URL}billing/`,
          createPayload,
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
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold uppercase text-slate-700">
                  Date * {(role === 'staff' || role === 'team_lead') && !unlockBackdate && <span className="text-[10px] text-indigo-600 font-bold">(Today Only)</span>}
                </label>
                {(role === 'staff' || role === 'team_lead') && (
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockBackdate((v) => {
                        const next = !v;
                        if (!next) setDate(new Date().toISOString().split('T')[0]);
                        return next;
                      });
                    }}
                    className="text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded cursor-pointer"
                  >
                    {unlockBackdate ? 'Lock Today' : 'Backdated Date?'}
                  </button>
                )}
              </div>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={(role === 'staff' || role === 'team_lead') && !unlockBackdate}
                className={`w-full px-3 py-2 border border-slate-300 rounded-xl text-sm ${
                  (role === 'staff' || role === 'team_lead') && !unlockBackdate ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : ''
                }`}
                required
              />
            </div>
            <BackdatePermissionBanner
              targetDate={date}
              entryType="BILLING"
              branch={activeBranch}
              role={role}
              summary={`Bill Payment ₹${totalBill || 0} (${customer || 'Customer'})`}
              onApprovalReady={setBackdateApprovalId}
              onTeamLeadReasonChange={setTeamLeadBackdateReason}
            />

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
              <AmountInput
                value={totalBill}
                onChange={setTotalBill}
                placeholder="e.g. 148000 / 50000"
                className="w-full px-3 py-2.5 border border-amber-300 rounded-xl text-base font-mono font-bold text-slate-900 bg-white"
                required
              />
              <p className="text-[11px] text-amber-700 mt-1 font-medium">
                Mandatory total card bill due amount. Payment splits and swipe withdrawals will be configured in Step 2.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Card Bank *
              </label>
              <BankSelectWithAdd
                ariaLabel="Billing Card Bank"
                value={bank}
                onChange={setBank}
                banks={banks}
                onBankAdded={onBankAdded}
                placeholder="Select Bank"
                selectClassName="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-semibold uppercase text-slate-800 bg-white focus:ring-2 focus:ring-indigo-500"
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
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Bill Category</label>
              <select
                aria-label="Bill Category"
                value={billCategory}
                onChange={(e) => setBillCategory(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white font-semibold"
              >
                <option value="CREDIT_CARD">Credit Card Bill</option>
                <option value="ELECTRICITY">Electricity Bill</option>
                <option value="WATER">Water Bill</option>
                <option value="GAS">Gas / Piped Gas</option>
                <option value="TELECOM">Telecom / Postpaid</option>
                <option value="BROADBAND">Broadband / Fiber</option>
                <option value="DTH">DTH / Cable</option>
                <option value="MUNICIPAL">Municipal / Tax</option>
                <option value="OTHER">Other Utility</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Receipt / BBPS Ref No</label>
              <input
                type="text"
                aria-label="Receipt Reference"
                value={receiptRef}
                onChange={(e) => setReceiptRef(e.target.value)}
                placeholder="Optional receipt / bank ref"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
              />
            </div>

            {billCategory !== 'CREDIT_CARD' && (
              <>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Biller / Operator Name</label>
                  <input
                    type="text"
                    aria-label="Biller Name"
                    value={billerName}
                    onChange={(e) => setBillerName(e.target.value)}
                    placeholder="e.g. APSPDCL / Airtel / Tata Play"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Consumer ID / Account No</label>
                  <input
                    type="text"
                    aria-label="Consumer ID"
                    value={consumerId}
                    onChange={(e) => setConsumerId(e.target.value)}
                    placeholder="Service No / Consumer ID"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Billing Cycle</label>
                  <input
                    type="text"
                    aria-label="Billing Cycle"
                    value={billingCycle}
                    onChange={(e) => setBillingCycle(e.target.value)}
                    placeholder="e.g. Dec 2026 / Monthly"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
              </>
            )}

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
  initialStep = 2,
  gatewayOptions,
  platformCharges = [],
  banks = [],
  onBankAdded,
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
  const [newPaymentMethod, setNewPaymentMethod] = useState('BANK TRANSFER');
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

  // Swipe Mode: 'WITHOUT_CHARGES' (existing) vs 'WITH_CHARGES' (bill paid + customer charges)
  const [swipeMode, setSwipeMode] = useState(() => {
    const hasWithCharges = (item.swipe_splits || []).some((s) => isWithChargesSwipe(s));
    if (hasWithCharges || String(item.charges_payment_mode || '').toUpperCase() === 'WEB_GATEWAY') {
      return 'WITH_CHARGES';
    }
    return 'WITHOUT_CHARGES';
  });

  // Customer Charges (Section 3)
  const initialSwipeChargeSum = (item.swipe_splits || []).reduce(
    (acc, s) => acc + getSwipeCustCharge(s),
    0
  );
  const initialSwipedPrincipalSum = (item.swipe_splits || []).reduce(
    (acc, s) => acc + getSwipePrincipal(s),
    0
  );
  const initialRemainingSwipeSum = Math.max(
    0,
    (parseFloat(item.total_bill_amount) || 0) - initialSwipedPrincipalSum
  );
  const [includePendingSwipe, setIncludePendingSwipe] = useState(() => {
    if (Boolean(item.include_pending_swipe) && initialRemainingSwipeSum > 0.01) {
      return true;
    }
    const existing = Number(item.total_customer_charges || 0);
    return (
      initialRemainingSwipeSum > 0.01 &&
      existing > 0 &&
      Math.abs(existing - (initialSwipeChargeSum + initialRemainingSwipeSum)) <= 0.05
    );
  });
  const initialIsWithCharges =
    (item.swipe_splits || []).some((s) => isWithChargesSwipe(s)) ||
    String(item.charges_payment_mode || '').toUpperCase() === 'WEB_GATEWAY';
  const [totalCustomerCharges, setTotalCustomerCharges] = useState(() => {
    const existing = Number(item.total_customer_charges || 0);
    if (existing > 0) return existing.toFixed(2);
    if (initialSwipeChargeSum > 0) {
      return (initialIsWithCharges ? initialSwipeChargeSum : floorRupees(initialSwipeChargeSum)).toFixed(2);
    }
    return '';
  });
  const [chargesPaymentMode, setChargesPaymentMode] = useState(() => {
    const hasWithCharges = (item.swipe_splits || []).some((s) => isWithChargesSwipe(s));
    if (hasWithCharges || String(item.charges_payment_mode || '').toUpperCase() === 'WEB_GATEWAY') {
      return 'WEB_GATEWAY';
    }
    const existingSplits = Array.isArray(item.charges_splits) ? item.charges_splits : [];
    if (existingSplits.length > 0) {
      return String(existingSplits[existingSplits.length - 1]?.mode || 'CASH').toUpperCase();
    }
    return item.charges_payment_mode || 'CASH';
  });
  const [chargesSplits, setChargesSplits] = useState(() => {
    const existingSplits = Array.isArray(item.charges_splits) ? item.charges_splits : [];
    if (existingSplits.length <= 1) return [];
    // Keep all prior splits except the last active one (which sits in the Customer Amount input)
    return existingSplits.slice(0, -1).map((s) => ({
      mode: String(s.mode || 'CASH').toUpperCase(),
      amount: Number(s.amount || 0),
      ...(s.qr_account ? { qr_account: s.qr_account } : {}),
    }));
  });
  const [customerChargeAmountInput, setCustomerChargeAmountInput] = useState(() => {
    const existingSplits = Array.isArray(item.charges_splits) ? item.charges_splits : [];
    if (existingSplits.length > 0) {
      const lastAmt = Number(existingSplits[existingSplits.length - 1]?.amount || 0);
      return lastAmt > 0 ? lastAmt.toFixed(2) : '';
    }
    const existing = Number(item.total_customer_charges || 0);
    if (existing > 0) return existing.toFixed(2);
    if (initialSwipeChargeSum > 0) {
      return (initialIsWithCharges ? initialSwipeChargeSum : floorRupees(initialSwipeChargeSum)).toFixed(2);
    }
    return '';
  });
  const [chargeInputCustomized, setChargeInputCustomized] = useState(() => {
    const existingSplits = Array.isArray(item.charges_splits) ? item.charges_splits : [];
    return existingSplits.length > 1;
  });
  const [chargesQrAccount, setChargesQrAccount] = useState(() => {
    if (item.charges_qr_account) return item.charges_qr_account;
    const existingSplits = Array.isArray(item.charges_splits) ? item.charges_splits : [];
    const qrSplit = existingSplits.find((s) => String(s.mode || '').toUpperCase() === 'CENTRAL_QR' && s.qr_account);
    return qrSplit?.qr_account || '';
  });
  const [savedQrAccounts, setSavedQrAccounts] = useState([]);

  useEffect(() => {
    let cancelled = false;
    getBankAccounts({ branch: item.branch || 'Vijayawada' })
      .then((res) => {
        if (!cancelled && Array.isArray(res?.data)) {
          setSavedQrAccounts(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [item.branch]);
  const [editingStep, setEditingStep] = useState(initialStep);

  useEffect(() => {
    setEditingStep(initialStep);
  }, [initialStep, item?.id]);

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

  const swipedPrincipal = useMemo(() => {
    return swipeSplits.reduce((acc, s) => acc + getSwipePrincipal(s), 0);
  }, [swipeSplits]);

  const remainingSwipe = useMemo(() => {
    return Math.max(0, (parseFloat(totalBill) || 0) - swipedPrincipal);
  }, [totalBill, swipedPrincipal]);

  const remainingBaseForWithCharges = useMemo(() => {
    const baseTarget = totalPaid > 0 ? totalPaid : (parseFloat(totalBill) || 0);
    return Math.max(0, baseTarget - swipedPrincipal);
  }, [totalPaid, totalBill, swipedPrincipal]);

  const custRateNum = useMemo(() => parseFloat(newCustRate) || 0, [newCustRate]);

  const withChargesFirstFee = useMemo(() => {
    return Number((remainingBaseForWithCharges * (custRateNum / 100)).toFixed(2));
  }, [remainingBaseForWithCharges, custRateNum]);

  const withChargesSecondFee = useMemo(() => {
    return Number((withChargesFirstFee * (custRateNum / 100)).toFixed(2));
  }, [withChargesFirstFee, custRateNum]);

  const withChargesAddedFee = useMemo(() => {
    return Number((withChargesFirstFee + withChargesSecondFee).toFixed(2));
  }, [withChargesFirstFee, withChargesSecondFee]);

  const maxSwipeWithCharges = useMemo(() => {
    return Number((remainingBaseForWithCharges + withChargesAddedFee).toFixed(2));
  }, [remainingBaseForWithCharges, withChargesAddedFee]);

  const activeMaxSwipe = swipeMode === 'WITH_CHARGES' ? maxSwipeWithCharges : remainingSwipe;

  const totalProfit = useMemo(() => {
    return swipeSplits.reduce((acc, s) => acc + (parseFloat(s.profit) || 0), 0);
  }, [swipeSplits]);

  const autoCustomerCharges = useMemo(() => {
    return swipeSplits.reduce((acc, s) => acc + getSwipeCustCharge(s), 0);
  }, [swipeSplits]);

  const effectivePendingSwipe = useMemo(() => {
    if (swipeMode !== 'WITHOUT_CHARGES' || !includePendingSwipe) return 0;
    return Number(remainingSwipe.toFixed(2));
  }, [swipeMode, includePendingSwipe, remainingSwipe]);

  const recommendedTotalCharges = useMemo(() => {
    return floorRupees(autoCustomerCharges + effectivePendingSwipe);
  }, [autoCustomerCharges, effectivePendingSwipe]);

  const effectiveWithChargesTotal = useMemo(() => {
    if (swipeSplits.length > 0) {
      return Number(autoCustomerCharges.toFixed(2));
    }
    const entered = parseFloat(newSwipeAmount);
    if (!isNaN(entered) && entered > 0) {
      if (Math.abs(entered - maxSwipeWithCharges) <= 0.02) {
        return withChargesAddedFee;
      }
      if (custRateNum > 0) {
        const base = entered / getWithChargesFactor(custRateNum);
        return Number(Math.max(0, entered - base).toFixed(2));
      }
    }
    return withChargesAddedFee;
  }, [swipeSplits.length, autoCustomerCharges, newSwipeAmount, maxSwipeWithCharges, withChargesAddedFee, custRateNum]);

  const autoFilledWebGateways = useMemo(() => {
    const gws = Array.from(
      new Set(
        swipeSplits
          .filter((s) => isWithChargesSwipe(s))
          .map((s) => String(s.gateway || '').trim())
          .filter(Boolean)
      )
    );
    if (gws.length > 0) return gws.join(', ');
    return newSwipeGateway || gatewayOptions[0] || 'WEB GATEWAY';
  }, [swipeSplits, newSwipeGateway, gatewayOptions]);

  // Auto-fetch swipable amount (bill paid + charges) when Swipe With Charges is active
  useEffect(() => {
    if (swipeMode !== 'WITH_CHARGES') return;
    if (remainingBaseForWithCharges <= 0.001) {
      setNewSwipeAmount('');
      return;
    }
    setNewSwipeAmount(maxSwipeWithCharges.toFixed(2));
  }, [swipeMode, maxSwipeWithCharges, remainingBaseForWithCharges]);

  // Keep Step 3 auto-filled with charges and Web Gateway when Swipe With Charges is active
  useEffect(() => {
    if (swipeMode !== 'WITH_CHARGES') return;
    setChargesPaymentMode('WEB_GATEWAY');
    setChargesSplits([]);
    setChargeInputCustomized(false);
    const valStr = effectiveWithChargesTotal > 0 ? effectiveWithChargesTotal.toFixed(2) : '0.00';
    setTotalCustomerCharges(valStr);
    setCustomerChargeAmountInput(valStr);
  }, [swipeMode, effectiveWithChargesTotal]);

  const effectiveTotalChargesToCollect = useMemo(() => {
    if (totalCustomerCharges !== '' && !isNaN(parseFloat(totalCustomerCharges))) {
      return Math.max(0, Number(parseFloat(totalCustomerCharges).toFixed(2)));
    }
    return swipeMode === 'WITH_CHARGES' ? effectiveWithChargesTotal : recommendedTotalCharges;
  }, [totalCustomerCharges, swipeMode, effectiveWithChargesTotal, recommendedTotalCharges]);

  // Sync Customer Amount input automatically when total charges change and user hasn't customized split
  useEffect(() => {
    if (swipeMode === 'WITH_CHARGES') return;
    if (!chargeInputCustomized && chargesSplits.length === 0) {
      setCustomerChargeAmountInput(
        effectiveTotalChargesToCollect > 0 ? effectiveTotalChargesToCollect.toFixed(2) : ''
      );
    }
  }, [effectiveTotalChargesToCollect, chargeInputCustomized, chargesSplits.length, swipeMode]);

  const committedSplitsTotal = useMemo(
    () => chargesSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0),
    [chargesSplits]
  );

  const remainingForActiveChargeMode = useMemo(
    () => Math.max(0, Number((effectiveTotalChargesToCollect - committedSplitsTotal).toFixed(2))),
    [effectiveTotalChargesToCollect, committedSplitsTotal]
  );

  const buildEffectiveChargePayload = useCallback(
    (modeOverride = chargesPaymentMode, splitsOverride = chargesSplits, inputOverride = customerChargeAmountInput, qrAccOverride = chargesQrAccount, totalOverride = null) => {
      const totalAmt = totalOverride !== null ? totalOverride : effectiveTotalChargesToCollect;
      if (swipeMode === 'WITH_CHARGES' || modeOverride === 'WEB_GATEWAY') {
        return {
          total_customer_charges: totalAmt,
          charges_payment_mode: 'WEB_GATEWAY',
          charges_qr_account: '',
          charges_splits: [],
        };
      }
      const cleanBase = (splitsOverride || [])
        .filter((s) => s && Number(s.amount) > 0.005)
        .map((s) => ({
          mode: String(s.mode || 'CASH').toUpperCase(),
          amount: Number(Number(s.amount).toFixed(2)),
          ...(String(s.mode || '').toUpperCase() === 'CENTRAL_QR' && (s.qr_account || qrAccOverride)
            ? { qr_account: String(s.qr_account || qrAccOverride || '').trim() }
            : {}),
        }));
      const enteredAmt = parseFloat(inputOverride);
      const activeAmt = !isNaN(enteredAmt) && enteredAmt > 0.005 ? Number(enteredAmt.toFixed(2)) : 0;

      const mergedMap = new Map();
      cleanBase.forEach((s) => {
        const prev = mergedMap.get(s.mode);
        mergedMap.set(s.mode, {
          mode: s.mode,
          amount: Number(((prev?.amount || 0) + s.amount).toFixed(2)),
          ...(s.qr_account ? { qr_account: s.qr_account } : {}),
        });
      });

      if (activeAmt > 0) {
        const prev = mergedMap.get(modeOverride);
        mergedMap.set(modeOverride, {
          mode: modeOverride,
          amount: Number(((prev?.amount || 0) + activeAmt).toFixed(2)),
          ...(modeOverride === 'CENTRAL_QR' && qrAccOverride.trim() ? { qr_account: qrAccOverride.trim() } : prev?.qr_account ? { qr_account: prev.qr_account } : {}),
        });
      }

      const finalSplits = Array.from(mergedMap.values()).filter((s) => s.amount > 0.005);
      const finalMode =
        finalSplits.length > 1
          ? 'SPLIT'
          : finalSplits.length === 1
            ? finalSplits[0].mode
            : modeOverride;
      const qrSplit = finalSplits.find((s) => s.mode === 'CENTRAL_QR');
      return {
        total_customer_charges: totalAmt,
        charges_payment_mode: finalMode,
        charges_qr_account: qrSplit ? (qrSplit.qr_account || qrAccOverride.trim()) : (finalMode === 'CENTRAL_QR' ? qrAccOverride.trim() : ''),
        charges_splits: finalSplits,
      };
    },
    [chargesPaymentMode, chargesSplits, customerChargeAmountInput, chargesQrAccount, effectiveTotalChargesToCollect, swipeMode]
  );

  const handleSwipeModeChange = (nextMode) => {
    setError('');
    setSwipeMode(nextMode);
    if (nextMode === 'WITH_CHARGES') {
      setChargesPaymentMode('WEB_GATEWAY');
      setChargesSplits([]);
      setChargeInputCustomized(false);
      if (remainingBaseForWithCharges > 0.001) {
        setNewSwipeAmount(maxSwipeWithCharges.toFixed(2));
      } else {
        setNewSwipeAmount('');
      }
    } else {
      if (chargesPaymentMode === 'WEB_GATEWAY') {
        setChargesPaymentMode('CASH');
      }
      setNewSwipeAmount('');
      const nextTotal = floorRupees(autoCustomerCharges + (includePendingSwipe ? remainingSwipe : 0));
      setTotalCustomerCharges(nextTotal > 0 ? nextTotal.toFixed(2) : '');
      setChargesSplits([]);
      setChargeInputCustomized(false);
      setCustomerChargeAmountInput(nextTotal > 0 ? nextTotal.toFixed(2) : '');
    }
  };

  const handleToggleIncludePendingSwipe = async (checked) => {
    setIncludePendingSwipe(checked);
    setError('');
    const nextPending = checked ? Number(remainingSwipe.toFixed(2)) : 0;
    const nextTotal = floorRupees(autoCustomerCharges + nextPending);
    setTotalCustomerCharges(nextTotal > 0 ? nextTotal.toFixed(2) : '');
    setChargesSplits([]);
    setChargeInputCustomized(false);
    setCustomerChargeAmountInput(nextTotal > 0 ? nextTotal.toFixed(2) : '');
    if (!item?.id) return;
    const chargePayload = buildEffectiveChargePayload(
      chargesPaymentMode,
      [],
      nextTotal > 0 ? nextTotal.toFixed(2) : '',
      chargesQrAccount,
      nextTotal
    );
    try {
      setSaveStatus('Autosaving charges...');
      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        ...chargePayload,
        include_pending_swipe: checked,
      });
      setSaveStatus('✓ Autosaved');
      setTimeout(() => setSaveStatus(''), 3000);
      if (onReload) onReload();
    } catch (err) {
      console.error('Pending swipe charge autosave error:', err);
      setSaveStatus('Save failed');
    }
  };

  const persistChargeState = async (modeArg, splitsArg, inputArg, qrAccArg) => {
    if (!item?.id) return;
    const chargePayload = buildEffectiveChargePayload(modeArg, splitsArg, inputArg, qrAccArg);
    try {
      setSaveStatus('Autosaving charges status...');
      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        ...chargePayload,
        include_pending_swipe: Boolean(swipeMode === 'WITHOUT_CHARGES' && includePendingSwipe && remainingSwipe > 0.01),
      });
      setSaveStatus('✓ Autosaved');
      setTimeout(() => setSaveStatus(''), 3000);
      if (onReload) onReload();
    } catch (err) {
      console.error('Charges status autosave error:', err);
      setSaveStatus('Save failed');
    }
  };

  const handleRemoveChargeSplit = async (modeToRemove) => {
    const nextSplits = chargesSplits.filter((s) => s.mode !== modeToRemove);
    setChargesSplits(nextSplits);
    const nextCommittedSum = nextSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
    const nextRem = Math.max(0, Number((effectiveTotalChargesToCollect - nextCommittedSum).toFixed(2)));
    const nextInput = nextRem > 0 ? nextRem.toFixed(2) : '';
    setCustomerChargeAmountInput(nextInput);
    if (nextSplits.length === 0) setChargeInputCustomized(false);
    await persistChargeState(chargesPaymentMode, nextSplits, nextInput, chargesQrAccount);
  };

  const handleChargesPaymentModeChange = async (newMode) => {
    setError('');
    const totalToCollect = effectiveTotalChargesToCollect;
    const enteredAmt = parseFloat(customerChargeAmountInput);
    const hasPartialEntered =
      newMode !== chargesPaymentMode &&
      !isNaN(enteredAmt) &&
      enteredAmt > 0.005 &&
      enteredAmt < remainingForActiveChargeMode - 0.005;

    let nextSplits = [...chargesSplits];
    let nextInput = customerChargeAmountInput;

    if (hasPartialEntered) {
      const existingIdx = nextSplits.findIndex((s) => s.mode === chargesPaymentMode);
      const addedVal = Number(enteredAmt.toFixed(2));
      const newEntry = {
        mode: chargesPaymentMode,
        amount: existingIdx >= 0 ? Number((nextSplits[existingIdx].amount + addedVal).toFixed(2)) : addedVal,
        ...(chargesPaymentMode === 'CENTRAL_QR' && chargesQrAccount.trim() ? { qr_account: chargesQrAccount.trim() } : {}),
      };
      if (existingIdx >= 0) {
        nextSplits[existingIdx] = newEntry;
      } else {
        nextSplits.push(newEntry);
      }
      // If user already had a split for newMode, pull it back into the active input so they can edit it cleanly
      const targetExistingIdx = nextSplits.findIndex((s) => s.mode === newMode);
      let carriedVal = 0;
      if (targetExistingIdx >= 0) {
        carriedVal = Number(nextSplits[targetExistingIdx].amount || 0);
        nextSplits.splice(targetExistingIdx, 1);
      }
      const nextCommittedSum = nextSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
      const remAfterCommit = Math.max(0, Number((totalToCollect - nextCommittedSum).toFixed(2)));
      nextInput = remAfterCommit > 0 ? remAfterCommit.toFixed(2) : (carriedVal > 0 ? carriedVal.toFixed(2) : '0.00');
      setChargesSplits(nextSplits);
      setChargeInputCustomized(true);
    } else if (newMode !== chargesPaymentMode) {
      // Switching mode when full remaining amount is in the box (or editing existing split)
      const targetIdx = nextSplits.findIndex((s) => s.mode === newMode);
      if (targetIdx >= 0) {
        // Bring existing split amount + any remaining into the active box
        const existingAmt = Number(nextSplits[targetIdx].amount || 0);
        nextSplits.splice(targetIdx, 1);
        setChargesSplits(nextSplits);
        const nextCommittedSum = nextSplits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
        const rem = Math.max(0, Number((totalToCollect - nextCommittedSum).toFixed(2)));
        nextInput = rem > 0 ? rem.toFixed(2) : existingAmt.toFixed(2);
      } else {
        const rem = Math.max(0, Number((totalToCollect - committedSplitsTotal).toFixed(2)));
        nextInput = rem > 0 ? rem.toFixed(2) : '';
      }
    }

    setChargesPaymentMode(newMode);
    setCustomerChargeAmountInput(nextInput);
    await persistChargeState(newMode, nextSplits, nextInput, chargesQrAccount);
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

    if (remainingSwipe <= 0.001 || activeMaxSwipe <= 0.001) {
      setError('Card rolling is already 100% swiped out! Total swiped out matches bill due.');
      return;
    }

    if (amt > activeMaxSwipe + 0.01) {
      const limitDetail =
        swipeMode === 'WITH_CHARGES'
          ? `₹${activeMaxSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (₹${remainingBaseForWithCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })} bill + ₹${withChargesAddedFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })} charges)`
          : `₹${remainingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (Total Bill Due: ₹${Number(totalBill).toLocaleString('en-IN', { minimumFractionDigits: 2 })}, Swiped Out: ₹${totalSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })})`;
      setError(
        `Cannot add card swipe of ₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}. Maximum allowed swipe limit is remaining ${limitDetail}.`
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

    const isWithCharges = swipeMode === 'WITH_CHARGES';
    let baseAmt = amt;
    let custChrg = parseFloat(((amt * custR) / 100).toFixed(2));
    if (isWithCharges) {
      if (Math.abs(amt - maxSwipeWithCharges) <= 0.02) {
        baseAmt = Number(remainingBaseForWithCharges.toFixed(2));
      } else {
        baseAmt = Number((custR > 0 ? amt / getWithChargesFactor(custR) : amt).toFixed(2));
      }
      custChrg = Number(Math.max(0, amt - baseAmt).toFixed(2));
    }

    const pgChrg = amt * (origR / 100) + gatewayImpsFee;
    const estSettled = Math.max(0, amt - pgChrg);
    const grossSpread = custChrg - pgChrg;

    const newSplit = {
      id: Date.now(),
      amount: amt,
      with_charges: isWithCharges,
      swipe_mode: swipeMode,
      ...(isWithCharges ? { base_amount: baseAmt } : {}),
      gateway: newSwipeGateway,
      sub_gateway: newSwipeSubGateway,
      payment_method: newPaymentMethod,
      cust_rate: custR,
      cust_charge: custChrg,
    };
    if (isAdmin) {
      newSplit.orig_rate = origR;
      newSplit.pg_charges = parseFloat(pgChrg.toFixed(2));
      newSplit.settled_amount = parseFloat(estSettled.toFixed(2));
      newSplit.profit = parseFloat(grossSpread.toFixed(2));
    }
    const updated = [...swipeSplits, newSplit];
    const nextAutoCharges = updated.reduce((acc, s) => acc + getSwipeCustCharge(s), 0);
    const nextSwipedPrincipal = updated.reduce((acc, s) => acc + getSwipePrincipal(s), 0);
    const nextRemainingSwipe = Math.max(0, (parseFloat(totalBill) || 0) - nextSwipedPrincipal);
    const nextKeepPending = !isWithCharges && includePendingSwipe && nextRemainingSwipe > 0.01;
    const nextPendingAdd = nextKeepPending ? Number(nextRemainingSwipe.toFixed(2)) : 0;
    const nextTotalToCollect = isWithCharges
      ? Number((nextAutoCharges + nextPendingAdd).toFixed(2))
      : floorRupees(nextAutoCharges + nextPendingAdd);
    const nextChargesMode = isWithCharges ? 'WEB_GATEWAY' : chargesPaymentMode;
    setSwipeSplits(updated);
    if (!isWithCharges && includePendingSwipe && nextRemainingSwipe <= 0.01) {
      setIncludePendingSwipe(false);
    }
    setChargesPaymentMode(nextChargesMode);
    setTotalCustomerCharges(nextTotalToCollect > 0 ? nextTotalToCollect.toFixed(2) : '');
    setNewSwipeAmount('');

    try {
      setSaveStatus('Autosaving swipe...');
      const patchRes = await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        swipe_splits: updated,
        total_customer_charges: nextTotalToCollect,
        charges_payment_mode: nextChargesMode,
        include_pending_swipe: nextKeepPending,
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
    const nextAutoCharges = updated.reduce((acc, s) => acc + getSwipeCustCharge(s), 0);
    const nextSwipedPrincipal = updated.reduce((acc, s) => acc + getSwipePrincipal(s), 0);
    const nextRemainingSwipe = Math.max(0, (parseFloat(totalBill) || 0) - nextSwipedPrincipal);
    const nextPendingAdd =
      swipeMode === 'WITHOUT_CHARGES' && includePendingSwipe ? Number(nextRemainingSwipe.toFixed(2)) : 0;
    const nextTotalToCollect = swipeMode === 'WITH_CHARGES'
      ? Number((nextAutoCharges + nextPendingAdd).toFixed(2))
      : floorRupees(nextAutoCharges + nextPendingAdd);
    setSwipeSplits(updated);
    setTotalCustomerCharges(nextTotalToCollect > 0 ? nextTotalToCollect.toFixed(2) : '');

    try {
      setSaveStatus('Autosaving removal...');
      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        swipe_splits: updated,
        total_customer_charges: nextTotalToCollect,
        charges_payment_mode: chargesPaymentMode,
        include_pending_swipe: Boolean(swipeMode === 'WITHOUT_CHARGES' && includePendingSwipe && nextRemainingSwipe > 0.01),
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
    if (billAmt < swipedPrincipal - 0.01) {
      setError(
        `Total Bill Due (₹${billAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}) cannot be less than total card swipes already recorded (₹${swipedPrincipal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}).`
      );
      return;
    }

    setLoading(true);
    setError('');

    try {
      const chargePayload = buildEffectiveChargePayload();

      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        customer_name: customer.trim(),
        customer_phone: phone.trim(),
        total_bill_amount: billAmt,
        bill_splits: billSplits,
        swipe_splits: swipeSplits,
        ...chargePayload,
        include_pending_swipe: Boolean(swipeMode === 'WITHOUT_CHARGES' && includePendingSwipe && remainingSwipe > 0.01),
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

  const handleBackToPreviousPage = () => {
    if (onBack) {
      onBack();
    } else {
      setError('');
      setEditingStep(1);
    }
  };

  const handleSaveStep1AndNext = async (e) => {
    e.preventDefault();
    const billAmt = parseFloat(totalBill) || 0;
    if (!customer.trim() || !phone.trim() || !bank.trim() || !last4.trim() || billAmt <= 0) {
      setError('Customer Name, Phone, Bank, Last 4 Digits, and positive Bill Amount are required.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await axios.patch(`${API_BASE_URL}billing/${item.id}/`, {
        customer_name: customer.trim().toUpperCase(),
        customer_phone: phone.trim(),
        total_bill_amount: billAmt,
        cc_bank: bank.trim().toUpperCase(),
        card_type: cardType,
        cc_variant: variant.trim().toUpperCase(),
        cc_last_4: last4.trim(),
        remarks,
      });
      if (onReload) onReload();
      setEditingStep(2);
    } catch (err) {
      console.error('Error updating step 1 billing details:', err);
      const msg = err.response?.data?.detail || err.message || 'Failed to update Step 1 details.';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  if (!onBack && editingStep === 1) {
    return (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto font-sans">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden my-auto border border-slate-200">
          <div className="flex justify-between items-center border-b p-5 shrink-0 bg-slate-50/70">
            <div>
              <div className="flex items-center space-x-2">
                <h4 className="text-lg font-bold text-slate-900">
                  Credit Card Bill Payment ({item.branch})
                </h4>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Step 1 of 2
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Customer details &amp; total bill due. Click Next to return to payment splits &amp; rolling.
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

          <form onSubmit={handleSaveStep1AndNext} className="flex flex-col min-h-0 flex-1 overflow-hidden">
            <div className="p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={item.date || ''}
                    disabled
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-slate-100 text-slate-500 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Staff / Employee
                  </label>
                  <input
                    type="text"
                    value={item.employee_name || item.employee || ''}
                    disabled
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-slate-100 text-slate-500 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Customer Mobile Number *
                  </label>
                  <input
                    type="tel"
                    maxLength={10}
                    inputMode="numeric"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 9704414567 (10 digits)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Card Last 4 Digits *
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={last4}
                    onChange={(e) => setLast4(e.target.value)}
                    placeholder="e.g. 4567"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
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

                <div className="sm:col-span-2 bg-amber-50/70 border border-amber-200/80 p-3.5 rounded-xl">
                  <label className="block text-xs font-extrabold uppercase text-amber-900 mb-1">
                    💳 Total Card Bill Due (₹) *
                  </label>
                  <AmountInput
                    value={totalBill}
                    onChange={setTotalBill}
                    placeholder="e.g. 148000 / 50000"
                    className="w-full px-3 py-2.5 border border-amber-300 rounded-xl text-base font-mono font-bold text-slate-900 bg-white"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                    Card Bank *
                  </label>
                  <BankSelectWithAdd
                    ariaLabel="Edit Billing Card Bank"
                    value={bank}
                    onChange={setBank}
                    banks={banks}
                    onBankAdded={onBankAdded}
                    placeholder="Select Bank"
                    selectClassName="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-semibold uppercase text-slate-800 bg-white focus:ring-2 focus:ring-indigo-500"
                  />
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
              </div>
            </div>

            <div className="flex justify-between items-center p-4 border-t bg-slate-50 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition flex items-center space-x-2 disabled:opacity-50"
              >
                <span>{loading ? 'Saving...' : 'Next: Splits & Payment Tranches →'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto font-sans">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl p-6 space-y-6 my-8 max-h-[92vh] overflow-y-auto custom-scrollbar">
        {/* Header */}
        <div className="flex justify-between items-start border-b pb-4">
          <div>
            <div className="flex items-center space-x-2.5">
              <button
                type="button"
                onClick={handleBackToPreviousPage}
                className="px-2.5 py-1 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg transition flex items-center space-x-1"
                title="Return to Previous Page (Step 1)"
              >
                <span>←</span>
                <span>Previous</span>
              </button>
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
              {activeMaxSwipe > 0 && (
                <button
                  type="button"
                  onClick={() => setNewSwipeAmount(activeMaxSwipe.toFixed(2))}
                  className="text-[11px] font-bold bg-purple-600 hover:bg-purple-500 text-white px-2.5 py-1 rounded-lg transition"
                >
                  Auto-fill Remaining Swipe (₹{activeMaxSwipe.toFixed(2)})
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
                            const amtToFill =
                              swipeMode === 'WITH_CHARGES'
                                ? (Number(s.amount || 0) * getWithChargesFactor(custRateNum)).toFixed(2)
                                : String(s.amount);
                            setNewSwipeAmount(amtToFill);
                            handleCopyAmount(amtToFill, `Tranche Split`);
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
                <AmountInput
                  value={newPayAmount}
                  onChange={setNewPayAmount}
                  placeholder={`Max ₹${pending.toFixed(2)}`}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono font-bold"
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
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h5 className="font-bold text-slate-900 text-sm">
                2. Card Swipes &amp; Withdrawals (Rolling Money Back)
              </h5>
              <p className="text-xs text-slate-500">
                Choose whether the customer swipes only the bill amount or bill + charges together.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 shadow-xs">
                <button
                  type="button"
                  onClick={() => handleSwipeModeChange('WITHOUT_CHARGES')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    swipeMode === 'WITHOUT_CHARGES'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Swipe Without Charges
                </button>
                <button
                  type="button"
                  onClick={() => handleSwipeModeChange('WITH_CHARGES')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    swipeMode === 'WITH_CHARGES'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Swipe With Charges
                </button>
              </div>
              <span className="text-xs font-bold text-purple-700 bg-purple-100 px-2.5 py-1 rounded-md">
                {swipeSplits.length} {swipeSplits.length === 1 ? 'Swipe' : 'Swipes'} Recorded
              </span>
            </div>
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
                  <th className="p-2.5 min-w-[90px] whitespace-nowrap">Cust %</th>
                  <th className="p-2.5 bg-indigo-50 text-indigo-900 min-w-[125px] whitespace-nowrap">Cust Chrg (₹)</th>
                  <th className="p-2.5 min-w-[85px] whitespace-nowrap">Our %</th>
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
                        {isWithChargesSwipe(sw) && (
                          <div className="text-[10px] font-bold text-indigo-600">
                            Incl. ₹{getSwipeCustCharge(sw).toLocaleString('en-IN', { minimumFractionDigits: 2 })} chrg
                          </div>
                        )}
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
                        ₹{getSwipeCustCharge(sw).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="p-2.5">{sw.orig_rate !== undefined && sw.orig_rate !== null ? `${sw.orig_rate}%` : '—'}</td>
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
                    <td colSpan={isAdmin ? 10 : 8} className="p-4 text-center text-slate-400 font-sans">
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
            <form onSubmit={handleAddSwipeSplit} className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 items-end font-sans">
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
                  <AmountInput
                    value={newSwipeAmount}
                    onChange={setNewSwipeAmount}
                    placeholder={
                      swipeMode === 'WITH_CHARGES'
                        ? `Auto ₹${maxSwipeWithCharges.toFixed(2)}`
                        : `Max ₹${remainingSwipe.toFixed(2)}`
                    }
                    className="w-full pl-3 pr-14 py-1.5 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono font-bold"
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
                  {swipeMode === 'WITH_CHARGES'
                    ? `(max: ₹${maxSwipeWithCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })} = ₹${remainingBaseForWithCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })} + ₹${withChargesFirstFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })} + ₹${withChargesSecondFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })} chrg)`
                    : `(max: ₹${remainingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })})`}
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
                        {sub.name} ({Number(sub.charge_percent).toFixed(2)}%)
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
                  placeholder="BANK TRANSFER / CASH"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-medium"
                />
                <datalist id="billing-payment-method-options">
                  <option value="BANK TRANSFER" />
                  <option value="CASH" />
                </datalist>
              </div>

              <div className="min-w-[150px]">
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1 whitespace-nowrap">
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
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-base font-mono font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                  Our / PG (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newOrigRate}
                  onChange={(e) => {
                    if (isAdmin) setNewOrigRate(e.target.value);
                  }}
                  onWheel={(e) => e.currentTarget.blur()}
                  readOnly={!isAdmin}
                  placeholder="2.35"
                  className={`w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                    !isAdmin ? 'bg-slate-100 text-slate-700 font-semibold cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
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
                {swipeMode === 'WITH_CHARGES'
                  ? 'Charges and Web Gateway are auto-filled directly from your Swipe With Charges entry.'
                  : 'Total service charges to collect from the customer across all swipe splits, and how the customer paid those charges.'}
              </p>
            </div>
            <div className="bg-indigo-600 text-white px-3.5 py-1.5 rounded-xl text-xs font-extrabold shadow-xs">
              Take From Customer: ₹{(
                totalCustomerCharges !== '' && !isNaN(parseFloat(totalCustomerCharges))
                  ? parseFloat(totalCustomerCharges)
                  : (swipeMode === 'WITH_CHARGES' ? effectiveWithChargesTotal : recommendedTotalCharges)
              ).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>

          {(swipeSplits.length > 0 || (swipeMode === 'WITHOUT_CHARGES' && includePendingSwipe && remainingSwipe > 0.01)) && (
            <div className="flex flex-wrap gap-2">
              {swipeSplits.map((sw, idx) => {
                const splitChrg = getSwipeCustCharge(sw);
                const splitBase = isWithChargesSwipe(sw) ? getSwipePrincipal(sw) : Number(sw.amount || 0);
                return (
                  <span
                    key={sw.id || idx}
                    className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-indigo-200 text-indigo-900"
                  >
                    {sw.gateway}{sw.sub_gateway ? ` (${sw.sub_gateway})` : ''}: ₹{splitBase.toLocaleString('en-IN')} × {sw.cust_rate}% = ₹{splitChrg.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                );
              })}
              {swipeMode === 'WITHOUT_CHARGES' && includePendingSwipe && remainingSwipe > 0.01 && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 border border-amber-300 text-amber-900">
                  + Pending Swipe: ₹{remainingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              )}
            </div>
          )}

          {swipeMode === 'WITHOUT_CHARGES' && remainingSwipe > 0.01 && (
            <label
              data-testid="pending-swipe-collect-card"
              className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border-2 cursor-pointer transition ${
                includePendingSwipe
                  ? 'bg-amber-50 border-amber-400 shadow-xs'
                  : 'bg-white border-purple-200 hover:border-purple-300'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  aria-label="Include Pending Swipe Amount"
                  checked={includePendingSwipe}
                  onChange={(e) => handleToggleIncludePendingSwipe(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                />
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wide text-slate-900 block">
                    ⏳ Pending Swipe Amount (Collect With Customer Charges)
                  </span>
                  <span className="text-[11px] text-slate-600">
                    {includePendingSwipe
                      ? `Added ₹${remainingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2 })} to Total Charges. Swiping more in Section 2 automatically reduces this amount.`
                      : 'Check this box to add the remaining un-swiped amount to Total Charges collected from customer.'}
                  </span>
                </div>
              </div>
              <div className="bg-purple-50 border border-purple-200 px-3 py-1.5 rounded-lg text-right shrink-0">
                <span className="block text-[9px] font-bold uppercase text-purple-700">Pending Swipe</span>
                <span className="text-sm font-black text-purple-900">
                  ₹{remainingSwipe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </label>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start bg-white p-4 rounded-xl border border-indigo-100">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="billingTotalChargesInput" className="block text-xs font-bold uppercase text-slate-700">
                  Total Charges (₹) (Auto-Filled)
                </label>
                {swipeMode === 'WITHOUT_CHARGES' &&
                  recommendedTotalCharges > 0 &&
                  Number(totalCustomerCharges || 0) !== recommendedTotalCharges && (
                  <button
                    type="button"
                    onClick={() => setTotalCustomerCharges(recommendedTotalCharges.toFixed(2))}
                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    ↺ Reset to ₹{recommendedTotalCharges.toFixed(2)}
                  </button>
                )}
              </div>
              <input
                id="billingTotalChargesInput"
                aria-label="Total Charges"
                type="number"
                step="0.01"
                readOnly={swipeMode === 'WITH_CHARGES'}
                value={totalCustomerCharges}
                onChange={(e) => setTotalCustomerCharges(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                placeholder={
                  swipeMode === 'WITH_CHARGES'
                    ? effectiveWithChargesTotal.toFixed(2)
                    : (recommendedTotalCharges > 0 ? recommendedTotalCharges.toFixed(2) : '0.00')
                }
                className={`w-full px-3 py-2 border border-indigo-300 rounded-xl text-base font-mono font-extrabold text-indigo-950 focus:ring-2 focus:ring-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                  swipeMode === 'WITH_CHARGES' ? 'bg-indigo-50/70 cursor-default' : ''
                }`}
              />
              <p className="text-[11px] text-slate-500 mt-1">
                {swipeMode === 'WITH_CHARGES'
                  ? 'Auto-filled directly from Swipe With Charges (included in card swipe).'
                  : "Auto-computed from every swipe's Customer Rate (%). Employee collects this amount from customer."}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                Status of Charges (Received Mode) *
              </label>
              {swipeMode === 'WITH_CHARGES' ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    className="w-full py-2.5 px-3 rounded-xl text-xs font-extrabold border bg-purple-600 text-white border-purple-600 shadow-sm flex items-center justify-center space-x-2 cursor-default"
                  >
                    <span>🌐</span>
                    <span>Web Gateway (Auto-Filled: {autoFilledWebGateways})</span>
                  </button>
                  <p className="text-[11px] text-purple-700 font-semibold">
                    Charges collected directly via {autoFilledWebGateways} swipe.
                  </p>
                </div>
              ) : (
                <>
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

                  {/* Customer Amount input for active mode + Split support */}
                  <div className="mt-2.5 bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="billingCustomerAmountInput" className="block text-[11px] font-bold uppercase text-slate-700">
                        Customer Amount ({chargesPaymentMode === 'CASH' ? 'Cash' : chargesPaymentMode === 'CENTRAL_QR' ? 'Central QR' : 'Debts'}) (₹)
                      </label>
                      {remainingForActiveChargeMode > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const fullVal = remainingForActiveChargeMode.toFixed(2);
                            setCustomerChargeAmountInput(fullVal);
                            persistChargeState(chargesPaymentMode, chargesSplits, fullVal, chargesQrAccount);
                          }}
                          className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                        >
                          Fill Remaining (₹{remainingForActiveChargeMode.toFixed(2)})
                        </button>
                      )}
                    </div>
                    <input
                      id="billingCustomerAmountInput"
                      aria-label="Customer Amount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={customerChargeAmountInput}
                      onChange={(e) => {
                        setChargeInputCustomized(true);
                        setCustomerChargeAmountInput(e.target.value);
                      }}
                      onBlur={() => {
                        if (item?.id) {
                          persistChargeState(chargesPaymentMode, chargesSplits, customerChargeAmountInput, chargesQrAccount);
                        }
                      }}
                      onWheel={(e) => e.currentTarget.blur()}
                      placeholder={remainingForActiveChargeMode.toFixed(2)}
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-mono font-extrabold text-slate-900 focus:ring-2 focus:ring-indigo-500"
                    />
                    {(() => {
                      const enteredNow = parseFloat(customerChargeAmountInput) || 0;
                      const remAfterEntered = Math.max(
                        0,
                        Number((effectiveTotalChargesToCollect - committedSplitsTotal - enteredNow).toFixed(2))
                      );
                      return (
                        <div className="space-y-1.5">
                          {remAfterEntered > 0.01 && (
                            <p className="text-[11px] font-semibold text-amber-700">
                              Remaining ₹{remAfterEntered.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} — click Central QR, Cash, or Debts above to auto-fetch it.
                            </p>
                          )}
                          {chargesSplits.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {chargesSplits.map((sp) => (
                                <span
                                  key={sp.mode}
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${
                                    sp.mode === 'CASH'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : sp.mode === 'CENTRAL_QR'
                                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                                        : 'bg-rose-50 text-rose-800 border-rose-200'
                                  }`}
                                >
                                  <span>
                                    {sp.mode === 'CASH' ? '💵 Cash' : sp.mode === 'CENTRAL_QR' ? '📱 Central QR' : '📝 Debts'}: ₹{Number(sp.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Remove ${sp.mode} charge split`}
                                    onClick={() => handleRemoveChargeSplit(sp.mode)}
                                    className="hover:opacity-70 font-black cursor-pointer"
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {(chargesPaymentMode === 'CENTRAL_QR' || chargesSplits.some((s) => s.mode === 'CENTRAL_QR')) && (
                    <div className="mt-2 bg-blue-50 border border-blue-200 rounded-xl p-2.5 space-y-1">
                      <label htmlFor="billing-qr-account-input" className="block text-[11px] font-bold uppercase text-blue-900">
                        QR Account Details (Transferred To) *
                      </label>
                      <input
                        id="billing-qr-account-input"
                        type="text"
                        list="billing-qr-accounts-list"
                        value={chargesQrAccount}
                        onChange={(e) => setChargesQrAccount(e.target.value)}
                        onBlur={() => {
                          if (item?.id) {
                            persistChargeState(chargesPaymentMode, chargesSplits, customerChargeAmountInput, chargesQrAccount);
                          }
                        }}
                        placeholder="e.g. HDFC Business QR - A/c 1234 / PhonePe QR"
                        className="w-full px-3 py-1.5 bg-white border border-blue-300 rounded-lg text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                      <datalist id="billing-qr-accounts-list">
                        {savedQrAccounts.map((acc) => (
                          <option
                            key={acc.id}
                            value={`${acc.bank_name} - ${acc.account_no} (${acc.account_holder_name})`}
                          />
                        ))}
                      </datalist>
                    </div>
                  )}
                  {(chargesPaymentMode === 'DEBTS' || chargesSplits.some((s) => s.mode === 'DEBTS')) && (
                    <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg mt-2">
                      📒 Saved to Debts page automatically for {customer || 'Customer'} ({phone || 'No Phone'})!
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap justify-between items-center gap-3 pt-4 border-t">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handleBackToPreviousPage}
              className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 transition flex items-center space-x-1"
            >
              <span>←</span>
              <span>Back to Step 1</span>
            </button>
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
