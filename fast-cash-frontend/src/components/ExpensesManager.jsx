import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createExpense, updateExpense, deleteExpense, setExpenseStatus, resolveMediaUrl } from '../api';
import BackdatePermissionBanner from './BackdatePermissionBanner';
import AmountInput from './AmountInput';

const getCurrentTimeHHMM = () => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ExpensesManager({
  expenses = [],
  activeBranch = 'Vijayawada',
  role = 'staff',
  currentUser = 'Staff',
  reloadData,
}) {
  const isAdmin = (role || '').toLowerCase() === 'admin';
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayStr);
  const [expenseTime, setExpenseTime] = useState(getCurrentTimeHHMM);
  const [branch, setBranch] = useState(activeBranch);
  const [category, setCategory] = useState('LOCAL_OPS');
  const [paymentSource, setPaymentSource] = useState('CASH_DRAWER');
  const [remark, setRemark] = useState('');
  const [receiptFile, setReceiptFile] = useState(null);
  const [backdateApprovalId, setBackdateApprovalId] = useState(null);
  const [teamLeadBackdateReason, setTeamLeadBackdateReason] = useState('');
  const [editingExpense, setEditingExpense] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Filters
  const [filterDate, setFilterDate] = useState(() => (isAdmin ? '' : todayStr));
  const prevIsAdminRef = useRef(isAdmin);
  useEffect(() => {
    if (prevIsAdminRef.current !== isAdmin) {
      prevIsAdminRef.current = isAdmin;
      setFilterDate(isAdmin ? '' : todayStr);
    }
  }, [isAdmin, todayStr]);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewReceipt, setPreviewReceipt] = useState(null);

  const effectiveBranch = role === 'staff' ? activeBranch : branch || activeBranch;

  const filteredExpenses = useMemo(() => {
    return (expenses || []).filter((exp) => {
      const expDate = String(exp.expense_date || '').slice(0, 10);
      if (filterDate && expDate !== filterDate) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${exp.logged_by || ''} ${exp.remark || ''} ${exp.branch || ''} ${exp.amount || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, filterDate, searchQuery]);

  const totalAmount = useMemo(() => {
    return filteredExpenses
      .filter((e) => (e.status || 'APPROVED') !== 'REJECTED')
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  }, [filteredExpenses]);

  const handleStartEdit = (exp) => {
    setEditingExpense(exp);
    setAmount(exp.amount !== undefined && exp.amount !== null ? String(exp.amount) : '');
    setExpenseDate(String(exp.expense_date || todayStr).slice(0, 10));
    setExpenseTime(exp.expense_time ? String(exp.expense_time).slice(0, 5) : getCurrentTimeHHMM());
    setBranch(exp.branch || activeBranch);
    setCategory(exp.category || 'LOCAL_OPS');
    setPaymentSource(exp.payment_source || 'CASH_DRAWER');
    setRemark(exp.remark || '');
    setReceiptFile(null);
    setFeedback({ type: '', text: '' });
  };

  const handleCancelEdit = () => {
    setEditingExpense(null);
    setAmount('');
    setRemark('');
    setReceiptFile(null);
    setExpenseDate(todayStr);
    setExpenseTime(getCurrentTimeHHMM());
    setFeedback({ type: '', text: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });

    const amtNum = parseFloat(String(amount || '').replace(/,/g, ''));
    if (isNaN(amtNum) || amtNum <= 0) {
      setFeedback({ type: 'error', text: 'Please enter a valid expense amount greater than ₹0.' });
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('amount', amtNum.toFixed(2));
      formData.append('expense_date', expenseDate || todayStr);
      formData.append('date', expenseDate || todayStr);
      formData.append('expense_time', expenseTime || getCurrentTimeHHMM());
      formData.append('branch', effectiveBranch);
      formData.append('category', category || 'LOCAL_OPS');
      formData.append('payment_source', paymentSource || 'CASH_DRAWER');
      formData.append('remark', remark.trim());
      if (backdateApprovalId) {
        formData.append('backdate_approval_id', String(backdateApprovalId));
      }
      if ((role || '').toLowerCase() === 'team_lead' && teamLeadBackdateReason.trim()) {
        formData.append('backdate_reason', teamLeadBackdateReason.trim());
        formData.append('team_lead_override', 'true');
      }
      if (receiptFile) {
        formData.append('receipt', receiptFile);
      }

      if (editingExpense && editingExpense.id) {
        await updateExpense(editingExpense.id, formData);
        setEditingExpense(null);
        setFeedback({ type: 'success', text: `✓ Expense of ${formatINR(amtNum)} updated cleanly.` });
      } else {
        await createExpense(formData);
        setFeedback({ type: 'success', text: `✓ Expense of ${formatINR(amtNum)} recorded cleanly.` });
      }
      setAmount('');
      setRemark('');
      setReceiptFile(null);
      setExpenseDate(todayStr);
      setExpenseTime(getCurrentTimeHHMM());
      if (reloadData) await reloadData();
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.amount?.[0] ||
        err.message ||
        'Failed to save expense.';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id, newStatus) => {
    try {
      await setExpenseStatus(id, newStatus);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to update expense status.');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this expense entry?')) return;
    try {
      await deleteExpense(id);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete expense.');
    }
  };

  const isPdfUrl = (url) => /\.pdf(\?|$)/i.test(url || '');

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header + Add Expense Form */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                {activeBranch} Branch Expenses &amp; Receipts
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                All Roles Shared Ledger
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Log branch operational expenses in ₹ (INR) with locked operator identity and receipt attachments.
            </p>
          </div>

          <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-2 text-right">
            <span className="text-[10px] uppercase font-bold text-rose-700 block">
              {isAdmin ? 'Filtered Branch Expenses' : "Today's Branch Expenses"}
            </span>
            <p className="text-lg font-extrabold text-rose-700">{formatINR(totalAmount)}</p>
          </div>
        </div>

        {/* Add Expense Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
            <h4 className="text-sm font-extrabold text-slate-900">
              {editingExpense ? `✏️ Edit Expense #${editingExpense.id}` : '💸 Add Expense'}
            </h4>
            <div className="flex items-center gap-2">
              {editingExpense && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="text-xs font-bold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 px-2.5 py-0.5 rounded-full cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
              <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                🔒 Logged By Locked to Session
              </span>
            </div>
          </div>

          {feedback.text && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="expense-amount-input"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
              >
                Amount (₹) *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-extrabold text-slate-500">
                  ₹
                </span>
                <AmountInput
                  id="expense-amount-input"
                  value={amount}
                  onChange={setAmount}
                  placeholder="1,000"
                  className="w-full pl-8 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-lg font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="expense-logged-by"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
              >
                Logged By / Employee Name *
              </label>
              <input
                id="expense-logged-by"
                type="text"
                value={currentUser || 'Staff'}
                readOnly
                disabled
                aria-readonly="true"
                className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-300 rounded-xl text-sm font-bold text-slate-700 cursor-not-allowed"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <BackdatePermissionBanner
              targetDate={expenseDate}
              entryType="EXPENSE"
              branch={effectiveBranch}
              role={role}
              summary={`Expense ₹${amount || 0} (${category})`}
              onApprovalReady={setBackdateApprovalId}
              onTeamLeadReasonChange={setTeamLeadBackdateReason}
            />
            <div>
              <label
                htmlFor="expense-date-input"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
              >
                Expense Date *
              </label>
              <input
                id="expense-date-input"
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label
                htmlFor="expense-time-input"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
              >
                Expense Time *
              </label>
              <input
                id="expense-time-input"
                type="time"
                value={expenseTime}
                onChange={(e) => setExpenseTime(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label
                htmlFor="expense-branch-select"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
              >
                Branch *
              </label>
              {role === 'staff' ? (
                <input
                  id="expense-branch-select"
                  type="text"
                  value={activeBranch}
                  readOnly
                  disabled
                  className="w-full px-3 py-2 bg-slate-100 border border-slate-300 rounded-xl text-sm font-bold text-slate-700 cursor-not-allowed"
                />
              ) : (
                <select
                  id="expense-branch-select"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="Vijayawada">Vijayawada</option>
                  <option value="Bhavanipuram">Bhavanipuram</option>
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="expense-category-select" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Expense Category
              </label>
              <select
                id="expense-category-select"
                aria-label="Expense Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800"
              >
                <option value="LOCAL_OPS">Local Operations / Courier / Supplies</option>
                <option value="TRAVEL">Travel / Conveyance</option>
                <option value="FOOD">Food / Tea &amp; Snacks</option>
                <option value="UTILITY">Utility / Internet / Electricity</option>
                <option value="RENT_OVERHEAD">Rent &amp; Branch Overhead</option>
                <option value="MISC">Miscellaneous</option>
              </select>
            </div>
            <div>
              <label htmlFor="expense-source-select" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Paid From (Source)
              </label>
              <select
                id="expense-source-select"
                aria-label="Payment Source"
                value={paymentSource}
                onChange={(e) => setPaymentSource(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800"
              >
                <option value="CASH_DRAWER">Cash Drawer</option>
                <option value="BANK_TRANSFER">Bank Account</option>
                <option value="CENTRAL_QR">Central QR</option>
                <option value="STAFF_REIMBURSE">Staff Out-of-Pocket (Reimburse)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="expense-remark-input"
              className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
            >
              Remark
            </label>
            <textarea
              id="expense-remark-input"
              rows={2}
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="e.g. Tea/snacks for customer, courier charges, office supplies..."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="expense-receipt-upload"
                className="inline-flex items-center space-x-2 px-3.5 py-2 bg-white hover:bg-indigo-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 cursor-pointer shadow-2xs transition"
              >
                <span>📎</span>
                <span>{receiptFile ? `Receipt: ${receiptFile.name}` : 'Attach Receipt'}</span>
                <input
                  id="expense-receipt-upload"
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
              {receiptFile && (
                <button
                  type="button"
                  onClick={() => setReceiptFile(null)}
                  className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {editingExpense && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-sm font-bold cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-sm transition disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving Expense...' : editingExpense ? 'Save Changes' : 'Save Expense'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Expense Ledger Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <h4 className="text-base font-bold text-slate-900">
              Expense Ledger ({filteredExpenses.length} {filteredExpenses.length === 1 ? 'Entry' : 'Entries'})
            </h4>
            <p className="text-xs text-slate-500">
              {filterDate ? `Recorded expenses for ${filterDate}` : 'All recorded expenses across dates'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <input
              type="date"
              aria-label="Filter expenses by date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            />
            {isAdmin && filterDate && (
              <button
                type="button"
                onClick={() => setFilterDate('')}
                className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded-lg cursor-pointer"
              >
                ✕ All Dates
              </button>
            )}
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employee or remark..."
              className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 w-full sm:w-56"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 border-collapse mobile-compact-table">
            <thead className="bg-slate-900 text-white uppercase text-[11px]">
              <tr>
                <th className="p-3">Date &amp; Time</th>
                <th className="p-3">Branch</th>
                <th className="p-3">Category / Source</th>
                <th className="p-3">Logged By</th>
                <th className="p-3 text-right">Amount (₹)</th>
                <th className="p-3">Remark</th>
                <th className="p-3 text-center">Receipt</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.length > 0 ? (
                filteredExpenses.map((exp) => {
                  const recUrl = resolveMediaUrl(exp.receipt_url || exp.receipt);
                  const st = (exp.status || 'APPROVED').toUpperCase();
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50">
                      <td className="p-3 font-semibold text-slate-800">
                        <div>{exp.expense_date}</div>
                        <div className="text-[10px] text-slate-500">
                          {String(exp.expense_time || '').slice(0, 5)}
                        </div>
                      </td>
                      <td className="p-3 font-semibold">{exp.branch}</td>
                      <td className="p-3">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                          {exp.category || 'LOCAL_OPS'}
                        </span>
                        <span className="block text-[10px] text-slate-500 mt-0.5">
                          {exp.payment_source || 'CASH_DRAWER'}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="font-bold text-slate-900 uppercase">{exp.logged_by}</span>
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 uppercase font-semibold">
                          {exp.logged_by_role === 'team_lead' ? 'Team Lead' : exp.logged_by_role || 'Staff'}
                        </span>
                      </td>
                      <td className="p-3 text-right font-extrabold text-rose-700">
                        {formatINR(exp.amount)}
                      </td>
                      <td className="p-3 text-slate-600 max-w-[240px] truncate" title={exp.remark}>
                        {exp.remark || '—'}
                      </td>
                      <td className="p-3 text-center">
                        {recUrl ? (
                          <div className="inline-flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewReceipt({ url: recUrl, exp })}
                              className="px-2 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 font-bold text-[11px] cursor-pointer"
                            >
                              View Receipt
                            </button>
                            <a
                              href={recUrl}
                              download
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-1 rounded bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 font-semibold text-[11px]"
                            >
                              Download
                            </a>
                          </div>
                        ) : (
                          <span className="text-slate-400">No Receipt</span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            st === 'REJECTED'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : st === 'PENDING'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {st}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="inline-flex items-center space-x-1">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(exp)}
                            className="px-2 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold cursor-pointer"
                          >
                            Edit
                          </button>
                          {isAdmin && st !== 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(exp.id, 'APPROVED')}
                              className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          {isAdmin && st !== 'REJECTED' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(exp.id, 'REJECTED')}
                              className="px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDelete(exp.id)}
                              className="px-2 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    No expenses recorded for the selected view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Receipt Preview Modal */}
      {previewReceipt && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setPreviewReceipt(null)}
        >
          <div
            className="bg-white rounded-2xl p-4 max-w-lg w-full space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2">
              <h4 className="font-bold text-slate-900 text-sm">
                🧾 Receipt — {formatINR(previewReceipt.exp?.amount)} ({previewReceipt.exp?.logged_by})
              </h4>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="text-slate-500 hover:text-slate-800 font-bold text-lg cursor-pointer"
              >
                ×
              </button>
            </div>
            {isPdfUrl(previewReceipt.url) ? (
              <div className="p-6 bg-slate-50 rounded-xl text-center space-y-3">
                <p className="text-xs text-slate-600">PDF Receipt attached.</p>
                <a
                  href={previewReceipt.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold"
                >
                  Open PDF Receipt
                </a>
              </div>
            ) : (
              <img
                src={previewReceipt.url}
                alt="Expense receipt"
                className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-100"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
