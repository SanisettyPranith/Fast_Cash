import React, { useState } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../api';

export default function Header({ activeBranch = 'Vijayawada', role = 'admin', onMenuClick }) {
  const currentDate = new Date().toLocaleDateString('en-US', { 
    weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' 
  });
  const titleSuffix =
    role === 'staff'
      ? 'Credit Swipe & Credit Bill Payment'
      : role === 'team_lead'
        ? 'Credit Swipe, Credit Bill Payment & Charges'
        : 'Dashboard & P&L';

  const [showAdminPwdModal, setShowAdminPwdModal] = useState(false);
  const [newPwd, setNewPwd] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState({ type: '', text: '' });

  const openChangePassword = async () => {
    setPwdFeedback({ type: '', text: '' });
    setNewPwd('');
    setShowAdminPwdModal(true);
    try {
      const res = await axios.get(`${API_BASE_URL}admin-password/`);
      if (res?.data?.recovery_code !== undefined) {
        setRecoveryCode(res.data.recovery_code || '');
      }
    } catch {
      // ignore offline
    }
  };

  const handleSaveAdminPassword = async (e) => {
    e.preventDefault();
    if (!newPwd.trim()) {
      setPwdFeedback({ type: 'error', text: 'Please enter a new password.' });
      return;
    }
    setSavingPwd(true);
    setPwdFeedback({ type: '', text: '' });
    try {
      await axios.post(`${API_BASE_URL}admin-password/`, {
        password: newPwd.trim(),
        recovery_code: recoveryCode.trim(),
      });
      setPwdFeedback({ type: 'success', text: '✓ Admin password & recovery code updated!' });
      setNewPwd('');
      setTimeout(() => setShowAdminPwdModal(false), 1200);
    } catch (err) {
      setPwdFeedback({
        type: 'error',
        text: err?.response?.data?.detail || err?.message || 'Failed to update admin password.',
      });
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <>
    <header className="bg-white border-b border-slate-200 min-h-16 px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm shrink-0">
      <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          className="md:hidden inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:bg-slate-200 shrink-0"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <h2 className="text-sm sm:text-lg font-bold text-slate-800 truncate">
          {activeBranch} Branch &bull; {titleSuffix}
        </h2>
        <span className="text-[11px] sm:text-xs bg-emerald-50 text-emerald-600 font-semibold px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-emerald-200 shrink-0">
          Live Sync &bull; {activeBranch}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {role === 'admin' && (
          <button
            type="button"
            onClick={openChangePassword}
            className="text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
            title="Change Admin Password & Recovery Code"
          >
            🔑 Change Password
          </button>
        )}
        <div className="hidden md:block text-sm font-medium text-slate-500">
          {currentDate}
        </div>
      </div>
    </header>

    {showAdminPwdModal && (
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
          <div className="flex items-center justify-between border-b pb-3">
            <div>
              <h4 className="text-base font-extrabold text-slate-900">🔑 Change Admin Password</h4>
              <p className="text-xs text-slate-500">Update master password and optional Forgot-Password Recovery Code.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowAdminPwdModal(false)}
              className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none cursor-pointer"
            >
              &times;
            </button>
          </div>
          {pwdFeedback.text && (
            <div
              className={`p-2.5 rounded-xl text-xs font-bold border ${
                pwdFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {pwdFeedback.text}
            </div>
          )}
          <form onSubmit={handleSaveAdminPassword} className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold uppercase text-slate-700">New Admin Password *</label>
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="text-[11px] font-semibold text-indigo-600 cursor-pointer"
                >
                  {showPwd ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                type={showPwd ? 'text' : 'password'}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Enter new admin password"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Recovery Code (Optional)
              </label>
              <input
                type="text"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="e.g. FC-9876 (for Forgot Password on Login)"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setShowAdminPwdModal(false)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPwd}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingPwd ? 'Saving...' : 'Save Password'}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}
    </>
  );
}