import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  getBankAccounts,
  createBankAccount,
  updateBankAccount,
  deleteBankAccount,
  getWalletLedger,
  topUpGatewayWallet,
  exportWalletLedgerCsv,
  escapeCSV,
  downloadBlobFile,
} from '../api';

const EMPTY_LIST = [];

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function WalletToAccountManager({
  activeBranch = 'Vijayawada',
  role = 'admin',
  currentUser = '',
  platformCharges = EMPTY_LIST,
  reloadData,
}) {
  const [accounts, setAccounts] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(false);

  // Add / Edit Bank Account Modal
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [accountNo, setAccountNo] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountError, setAccountError] = useState('');

  // Quick Transfer to Account Modal
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferScope, setTransferScope] = useState('SWIPE');
  const [transferGateway, setTransferGateway] = useState('BANKPAY');
  const [transferAccountId, setTransferAccountId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [savingTransfer, setSavingTransfer] = useState(false);
  const [transferError, setTransferError] = useState('');

  // Filters
  const [dateFilter, setDateFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const gatewayOptions = useMemo(() => {
    const names = new Set(['BANKPAY', 'N1 PAY', 'DIGISEVA', 'FINKEDA', 'PAYBIJILI 9']);
    (platformCharges || []).forEach((p) => {
      if (p?.name) names.add(String(p.name).trim().toUpperCase());
    });
    return Array.from(names);
  }, [platformCharges]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, ledRes] = await Promise.allSettled([
        getBankAccounts({ branch: activeBranch }),
        getWalletLedger({ branch: activeBranch, entry_type: 'DEDUCT' }),
      ]);
      if (accRes.status === 'fulfilled' && Array.isArray(accRes.value?.data)) {
        setAccounts(accRes.value.data);
      }
      if (ledRes.status === 'fulfilled' && Array.isArray(ledRes.value?.data)) {
        const onlyWalletTransfers = ledRes.value.data.filter(
          (e) => e.wallet_scope === 'SWIPE' || e.wallet_scope === 'BILLING'
        );
        setTransfers(onlyWalletTransfers);
      }
    } finally {
      setLoading(false);
    }
  }, [activeBranch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openAddAccountModal = () => {
    setEditingAccount(null);
    setAccountNo('');
    setIfscCode('');
    setAccountHolderName('');
    setBankName('');
    setAccountError('');
    setShowAccountModal(true);
  };

  const openEditAccountModal = (acc) => {
    setEditingAccount(acc);
    setAccountNo(acc.account_no || '');
    setIfscCode(acc.ifsc_code || '');
    setAccountHolderName(acc.account_holder_name || '');
    setBankName(acc.bank_name || '');
    setAccountError('');
    setShowAccountModal(true);
  };

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    if (!accountNo.trim() || !ifscCode.trim() || !accountHolderName.trim() || !bankName.trim()) {
      setAccountError('Please fill Bank Name, Account Number, IFSC Code, and Account Holder Name.');
      return;
    }
    setSavingAccount(true);
    setAccountError('');
    try {
      const payload = {
        branch: activeBranch || 'Vijayawada',
        account_no: accountNo.trim(),
        ifsc_code: ifscCode.trim().toUpperCase(),
        account_holder_name: accountHolderName.trim().toUpperCase(),
        bank_name: bankName.trim().toUpperCase(),
        created_by: currentUser || role,
      };
      if (editingAccount?.id) {
        await updateBankAccount(editingAccount.id, payload);
      } else {
        await createBankAccount(payload);
      }
      setShowAccountModal(false);
      await loadAll();
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'Could not save bank account.';
      setAccountError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeleteAccount = async (acc) => {
    if (!window.confirm(`Delete bank account ${acc.bank_name} (${acc.account_no})?`)) return;
    try {
      await deleteBankAccount(acc.id);
      await loadAll();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Could not delete bank account.');
    }
  };

  const openTransferModal = () => {
    setTransferScope('SWIPE');
    setTransferGateway(gatewayOptions[0] || 'BANKPAY');
    setTransferAccountId(accounts[0]?.id ? String(accounts[0].id) : '');
    setTransferAmount('');
    setTransferNote('');
    setTransferDate(new Date().toISOString().split('T')[0]);
    setTransferError('');
    setShowTransferModal(true);
  };

  const handleSaveTransfer = async (e) => {
    e.preventDefault();
    const amt = parseFloat(transferAmount);
    if (!amt || amt <= 0) {
      setTransferError('Please enter a transfer amount greater than ₹0.');
      return;
    }
    const chosenAcc = accounts.find((a) => String(a.id) === String(transferAccountId));
    if (!chosenAcc) {
      setTransferError('Please select a destination bank account.');
      return;
    }
    setSavingTransfer(true);
    setTransferError('');
    try {
      await topUpGatewayWallet({
        branch: activeBranch || 'Vijayawada',
        wallet_scope: transferScope,
        gateway: transferGateway,
        entry_type: 'DEDUCT',
        amount: amt.toFixed(2),
        bank_account_id: chosenAcc.id,
        account_no: chosenAcc.account_no,
        ifsc_code: chosenAcc.ifsc_code,
        account_holder_name: chosenAcc.account_holder_name,
        bank_name: chosenAcc.bank_name,
        note: transferNote.trim(),
        created_by: currentUser || role,
        date: transferDate || new Date().toISOString().split('T')[0],
      });
      setShowTransferModal(false);
      await loadAll();
      if (typeof reloadData === 'function') await reloadData();
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'Transfer failed.';
      setTransferError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setSavingTransfer(false);
    }
  };

  const filteredTransfers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (transfers || []).filter((t) => {
      if (dateFilter && String(t.date || '').slice(0, 10) !== dateFilter) return false;
      if (!q) return true;
      const hay = `${t.gateway || ''} ${t.bank_name || ''} ${t.account_no || ''} ${t.ifsc_code || ''} ${t.account_holder_name || ''} ${t.created_by || ''} ${t.note || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [transfers, dateFilter, searchTerm]);

  const totalTransferred = useMemo(
    () => filteredTransfers.reduce((acc, t) => acc + (Number(t.amount) || 0), 0),
    [filteredTransfers]
  );

  const handleDownloadCsv = async () => {
    const branchSlug = (activeBranch || 'All').replace(/\s+/g, '_');
    const filename = `wallet_to_account_transfers_${branchSlug}${dateFilter ? `_${dateFilter}` : ''}.csv`;
    try {
      const res = await exportWalletLedgerCsv({
        branch: activeBranch || 'Vijayawada',
        wallet_scope: 'GATEWAY',
        entry_type: 'DEDUCT',
        date: dateFilter || '',
        q: searchTerm.trim(),
      });
      if (res?.data && (res.data instanceof Blob ? res.data.size > 0 : Boolean(res.data))) {
        downloadBlobFile(res.data, filename);
        return;
      }
    } catch {
    }
    const headers = [
      'Date',
      'Branch',
      'Source Wallet',
      'Wallet Scope',
      'Bank Name',
      'Account Holder',
      'Account No',
      'IFSC',
      'Transferred By',
      'Note',
      'Amount (INR)',
    ];
    const rows = filteredTransfers.map((tr) => [
      tr.date || '',
      tr.branch || activeBranch || '',
      tr.gateway || '',
      tr.wallet_scope || '',
      tr.bank_name || '',
      tr.account_holder_name || '',
      tr.account_no || '',
      tr.ifsc_code || '',
      tr.created_by || '',
      tr.note || '',
      Number(tr.amount || 0).toFixed(2),
    ]);
    const csvLines = [headers, ...rows].map((row) => row.map(escapeCSV).join(','));
    const csvBlob = new Blob(['\ufeff' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    downloadBlobFile(csvBlob, filename);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">
              🏦 Wallet to Account ({activeBranch})
            </h3>
            {loading && <span className="text-xs font-semibold text-indigo-600 animate-pulse">Syncing...</span>}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Add and manage destination bank accounts and track wallet-to-account money transfers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer"
          >
            Download CSV
          </button>
          <button
            type="button"
            onClick={openTransferModal}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer"
          >
            ↗ Transfer Wallet to Account
          </button>
          <button
            type="button"
            onClick={openAddAccountModal}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold shadow-xs transition cursor-pointer"
          >
            + Add Bank Account
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-indigo-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-slate-500">Saved Bank Accounts</p>
          <p className="text-2xl font-black text-indigo-700 mt-1">{accounts.length}</p>
          <p className="text-[11px] text-slate-500 mt-1">Available in Transfer to Account dropdown</p>
        </div>
        <div className="bg-white rounded-xl border border-rose-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-slate-500">Total Transferred to Account</p>
          <p className="text-2xl font-black text-rose-700 mt-1">{formatINR(totalTransferred)}</p>
          <p className="text-[11px] text-slate-500 mt-1">{filteredTransfers.length} transfer(s) matching filter</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-slate-500">Active Branch</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{activeBranch}</p>
          <p className="text-[11px] text-slate-500 mt-1">Scoped bank accounts &amp; wallet ledger</p>
        </div>
      </div>

      {/* Saved Bank Accounts Grid */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-base font-extrabold text-slate-900">🏛️ Saved Bank Accounts</h4>
            <p className="text-xs text-slate-500">
              Add multiple accounts here so staff/admin can select them when transferring money out of any Website Wallet.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddAccountModal}
            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold cursor-pointer"
          >
            + Add Account
          </button>
        </div>

        {accounts.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                data-testid={`bank-account-card-${acc.id}`}
                className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 flex flex-col justify-between"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                      {acc.bank_name}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-slate-500">
                      {acc.ifsc_code}
                    </span>
                  </div>
                  <p className="text-sm font-black text-slate-900 uppercase pt-1">
                    {acc.account_holder_name}
                  </p>
                  <p className="text-xs font-mono font-bold text-slate-700">
                    A/C: {acc.account_no}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => openEditAccountModal(acc)}
                    className="px-2.5 py-1 text-[11px] font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAccount(acc)}
                    className="px-2.5 py-1 text-[11px] font-bold bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-md cursor-pointer"
                  >
                    🗑️ Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
            No bank accounts added yet. Click &quot;+ Add Bank Account&quot; above to add your first destination account.
          </div>
        )}
      </div>

      {/* Wallet to Account Transfer History Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-base font-extrabold text-slate-900">
            📜 Wallet-to-Account Transfer History
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Filter Transfer Date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium bg-white"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="px-2 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg cursor-pointer"
              >
                ✕ Clear Date
              </button>
            )}
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search bank, account, wallet..."
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs w-52"
            />
          </div>
        </div>

        {filteredTransfers.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-900 text-white uppercase text-[11px]">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Source Wallet</th>
                  <th className="p-3">Destination Account</th>
                  <th className="p-3">Transferred By</th>
                  <th className="p-3">Note</th>
                  <th className="p-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransfers.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono">{tr.date}</td>
                    <td className="p-3">
                      <span className="font-extrabold text-slate-900">{tr.gateway}</span>
                      <span className="ml-1.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        {tr.wallet_scope}
                      </span>
                    </td>
                    <td className="p-3">
                      {tr.account_no || tr.bank_name ? (
                        <div>
                          <div className="font-bold text-slate-900 uppercase">
                            {tr.bank_name || 'Bank'} • {tr.account_holder_name || ''}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            A/C {tr.account_no || '—'} {tr.ifsc_code ? `• ${tr.ifsc_code}` : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="p-3 font-semibold uppercase">{tr.created_by || '—'}</td>
                    <td className="p-3">{tr.note || '—'}</td>
                    <td className="p-3 text-right font-black text-rose-700">
                      -{formatINR(tr.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
            No wallet-to-account transfers recorded yet.
          </div>
        )}
      </div>

      {/* Add / Edit Bank Account Modal */}
      {showAccountModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {editingAccount ? '✏️ Edit Bank Account' : '🏦 Add Destination Bank Account'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Saved accounts appear in the Transfer to Account dropdown.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </div>

            {accountError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-lg">
                {accountError}
              </div>
            )}

            <form onSubmit={handleSaveAccount} className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Bank Name *
                </label>
                <input
                  type="text"
                  required
                  aria-label="Bank Name"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value.toUpperCase())}
                  placeholder="e.g. HDFC BANK"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Account Number *
                </label>
                <input
                  type="text"
                  required
                  aria-label="Account Number"
                  value={accountNo}
                  onChange={(e) => setAccountNo(e.target.value)}
                  placeholder="e.g. 50100123456789"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  IFSC Code *
                </label>
                <input
                  type="text"
                  required
                  aria-label="IFSC Code"
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  placeholder="e.g. HDFC0001234"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono uppercase font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Account Holder Name *
                </label>
                <input
                  type="text"
                  required
                  aria-label="Account Holder Name"
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value.toUpperCase())}
                  placeholder="e.g. FAST CASH ENTERPRISES"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase font-semibold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAccount}
                  className="px-4 py-2 text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingAccount ? 'Saving...' : editingAccount ? 'Save Changes' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Wallet to Account Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  ↗ Transfer Wallet Balance to Account
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Deducts the entered amount from the Website Wallet and logs it to the selected bank account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </div>

            {transferError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-lg">
                {transferError}
              </div>
            )}

            <form onSubmit={handleSaveTransfer} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Wallet Section *
                  </label>
                  <select
                    value={transferScope}
                    onChange={(e) => setTransferScope(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                  >
                    <option value="SWIPE">Credit Swipe Wallet</option>
                    <option value="BILLING">Bill Payment Wallet</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Website Wallet *
                  </label>
                  <select
                    value={transferGateway}
                    onChange={(e) => setTransferGateway(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                  >
                    {gatewayOptions.map((gw) => (
                      <option key={gw} value={gw}>{gw} Wallet</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Transfer to Bank Account *
                </label>
                {accounts.length > 0 ? (
                  <select
                    aria-label="Select Destination Account"
                    value={transferAccountId}
                    onChange={(e) => setTransferAccountId(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold bg-white"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.bank_name} • {acc.account_no} — {acc.account_holder_name} ({acc.ifsc_code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg">
                    Please add a bank account first before transferring.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="e.g. 25000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="e.g. Settlement transfer to main account"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTransfer || accounts.length === 0}
                  className="px-4 py-2 text-xs font-extrabold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingTransfer ? 'Transferring...' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
