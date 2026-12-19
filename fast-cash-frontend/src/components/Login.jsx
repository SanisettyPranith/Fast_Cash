import React, { useState } from 'react';
import axios from 'axios';
import { API_BASE_URL, resetAdminPassword } from '../api';

export default function Login({ onLogin, onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('admin');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Forgot Admin Password modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetStatus, setResetStatus] = useState({ type: '', text: '' });
  const [resetLoading, setResetLoading] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handleResetAdminPassword = async (e) => {
    e.preventDefault();
    setResetStatus({ type: '', text: '' });
    if (!recoveryCode.trim() || !resetNewPassword.trim()) {
      setResetStatus({ type: 'error', text: 'Please enter both your Recovery Code and New Password.' });
      return;
    }
    setResetLoading(true);
    try {
      const res = await resetAdminPassword({
        recovery_code: recoveryCode.trim(),
        new_password: resetNewPassword.trim(),
      });
      setResetStatus({
        type: 'success',
        text: res?.data?.detail || 'Admin password reset successfully! Sign in with your new password.',
      });
      setUsername('admin');
      setPassword(resetNewPassword.trim());
      setRecoveryCode('');
      setResetNewPassword('');
    } catch (err) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        'Could not reset admin password. Check your Recovery Code or use the server command below.';
      setResetStatus({ type: 'error', text: msg });
    } finally {
      setResetLoading(false);
    }
  };

  const handleCopyResetCmd = async () => {
    const cmd = 'python manage.py reset_admin_password NewPassword123';
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(cmd);
      }
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const selectRole = (selectedRole) => {
    setRole(selectedRole);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim();
    const cleanPass = password.trim();

    if (!cleanUser || !cleanPass) {
      setError('Please provide both username and password.');
      return;
    }

    setLoading(true);

    try {
      let authData = null;

      try {
        const response = await axios.post(`${API_BASE_URL}login/`, {
          username: cleanUser,
          password: cleanPass,
        });
        authData = response.data;
      } catch (apiErr) {
        if (apiErr.response && (apiErr.response.status === 401 || apiErr.response.status === 403 || apiErr.response.status === 400)) {
          throw new Error(apiErr.response.data?.detail || 'Invalid username or password.');
        }
        // Fallback for offline testing
        if (cleanUser === 'admin' && cleanPass === 'admin123') {
          authData = { role: 'admin', name: 'Administrator', branch: 'Vijayawada', username: 'admin' };
        } else if (cleanUser === 'teamlead' && (cleanPass === 'lead123' || cleanPass === 'password123')) {
          authData = { role: 'team_lead', name: 'Team Lead', branch: 'Vijayawada', username: 'teamlead', category: 'Team Lead' };
        } else if (cleanUser === 'nithin' && (cleanPass === 'password123' || cleanPass === 'nithin123')) {
          authData = { role: 'staff', name: 'Nithin', branch: 'Vijayawada', username: 'nithin', category: 'Staff' };
        } else if (role === 'team_lead') {
          authData = { role: 'team_lead', name: cleanUser, branch: 'Vijayawada', username: cleanUser, category: 'Team Lead' };
        } else {
          throw new Error(apiErr.response?.data?.detail || 'Invalid username or password. Check credentials in Employee Management.');
        }
      }

      if (authData) {
        if (onLogin) {
          onLogin(authData.role, authData.branch, authData.name, authData.username || cleanUser, authData);
        }
        if (onLoginSuccess) {
          await onLoginSuccess({ username: cleanUser, password: cleanPass, ...authData });
        }
      }
    } catch (err) {
      console.error('Authentication error:', err);
      setError(err.message || 'Invalid credentials or unable to reach the server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex bg-[#F8FAFC] text-slate-800 antialiased selection:bg-[#10B981] selection:text-white">
      {/* Left Brand Showcase Panel — Obsidian & Emerald Treasury */}
      <div
        className="hidden lg:flex lg:w-1/2 relative text-white p-12 xl:p-16 flex-col justify-between overflow-hidden"
        style={{
          backgroundColor: '#090F14',
          backgroundImage:
            'radial-gradient(circle at 22% 20%, rgba(6, 78, 59, 0.55) 0%, rgba(9, 15, 20, 0) 58%), radial-gradient(circle at 85% 88%, rgba(6, 78, 59, 0.38) 0%, rgba(9, 15, 20, 0) 55%)',
        }}
      >
        {/* Subtle emerald ambient glow */}
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-[#064E3B]/35 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-[#064E3B]/25 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          {/* Logo */}
          <div className="flex items-center space-x-3">
            <div className="h-11 w-11 rounded-xl bg-[#10B981] flex items-center justify-center font-black text-xl text-white shadow-lg shadow-[#10B981]/25 border border-emerald-300/30">
              FC
            </div>
            <div>
              <span className="text-2xl font-black tracking-wider text-white">FAST CASH</span>
              <p className="text-[10px] uppercase font-bold tracking-widest text-[#34D399]">
                Financial Systems
              </p>
            </div>
          </div>

          <div className="mt-16 max-w-lg space-y-4">
            <h1 className="text-3xl xl:text-4xl font-extrabold leading-tight tracking-tight text-white">
              Enterprise Multi-Branch Ledger &amp; P&amp;L Intelligence
            </h1>
            <p className="text-slate-300/90 text-sm xl:text-base leading-relaxed">
              Manage daily branch transactions, customer billing, settlements, and P&amp;L reporting from a unified treasury workspace.
            </p>
          </div>

          {/* Minimal active branches indicator */}
          <div className="mt-10 inline-flex items-center gap-3 bg-white/[0.04] backdrop-blur-md border border-emerald-500/20 rounded-xl px-4 py-3 shadow-lg">
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            <span className="text-[11px] text-slate-400 uppercase font-semibold tracking-wider">
              Active Branches
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-xs text-emerald-300 font-semibold">
              Vijayawada &bull; Bhavanipuram
            </span>
          </div>
        </div>

        {/* Minimal footer */}
        <div className="relative z-10 pt-8 border-t border-white/10 text-xs text-slate-400">
          <span>Fast Cash Financial Systems</span>
        </div>
      </div>

      {/* Right Login Form Panel */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-4 sm:p-12 xl:p-16 bg-[#F8FAFC]">
        <div className="w-full max-w-md bg-[#FFFFFF] rounded-2xl sm:rounded-3xl shadow-xl shadow-slate-200/70 border border-slate-200 p-5 sm:p-10 space-y-5 sm:space-y-6">
          {/* Mobile brand header */}
          <div className="lg:hidden flex items-center space-x-3 mb-2">
            <div className="h-9 w-9 rounded-lg bg-[#10B981] flex items-center justify-center font-bold text-white text-base shadow-sm">
              FC
            </div>
            <span className="text-xl font-bold tracking-wider text-slate-900">FAST CASH</span>
          </div>

          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Welcome Back
            </h2>
            <p className="text-sm text-slate-500 mt-1.5">
              Sign in to manage your branch transactions and view live analytics.
            </p>
          </div>

          {/* Role Segmented Switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 text-[11px] sm:text-xs font-bold">
            <button
              type="button"
              onClick={() => selectRole('admin')}
              className={`py-2 px-1.5 rounded-lg transition-all duration-200 flex items-center justify-center gap-1 cursor-pointer ${
                role === 'admin'
                  ? 'bg-[#10B981] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span aria-hidden="true">🛡️</span>
              <span className="truncate">Admin Access</span>
            </button>
            <button
              type="button"
              onClick={() => selectRole('team_lead')}
              className={`py-2 px-1.5 rounded-lg transition-all duration-200 flex items-center justify-center gap-1 cursor-pointer ${
                role === 'team_lead'
                  ? 'bg-[#10B981] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span aria-hidden="true">👥</span>
              <span className="truncate">Team Lead</span>
            </button>
            <button
              type="button"
              onClick={() => selectRole('staff')}
              className={`py-2 px-1.5 rounded-lg transition-all duration-200 flex items-center justify-center gap-1 cursor-pointer ${
                role === 'staff'
                  ? 'bg-[#10B981] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span aria-hidden="true">💼</span>
              <span className="truncate">Branch Staff</span>
            </button>
          </div>

          {/* Error Notice */}
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-start space-x-2.5 animate-shake">
              <span className="text-sm leading-none">⚠️</span>
              <span>{error}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Username or Operator ID
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-400">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={role === 'admin' ? 'admin' : (role === 'team_lead' ? 'team lead' : 'staff')}
                  autoComplete="username"
                  required
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#10B981] transition shadow-sm"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs font-semibold text-[#059669] hover:text-[#047857] transition cursor-pointer"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-400">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#10B981] transition shadow-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center space-x-2 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-[#10B981] accent-[#10B981] focus:ring-[#10B981] h-4 w-4"
                />
                <span>Remember this workstation</span>
              </label>

              {role === 'admin' ? (
                <button
                  type="button"
                  onClick={() => {
                    setResetStatus({ type: '', text: '' });
                    setShowForgotModal(true);
                  }}
                  className="text-[#059669] hover:text-[#047857] font-semibold cursor-pointer"
                >
                  Forgot Password?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => alert('For password reset, please contact your Fast Cash System Administrator (Employee Management).')}
                  className="text-[#059669] hover:text-[#047857] font-semibold cursor-pointer"
                >
                  Need help?
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] active:bg-[#047857] text-white text-sm font-bold shadow-lg shadow-[#10B981]/25 transition duration-150 flex items-center justify-center space-x-2 disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span>Authenticating...</span>
                </>
              ) : (
                <span>Sign In to Dashboard &rarr;</span>
              )}
            </button>
          </form>

          {/* Card footer */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>Fast Cash Financial Technologies</span>
            <span className="text-[#10B981] font-semibold flex items-center space-x-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              <span>System Operational</span>
            </span>
          </div>
        </div>
      </div>

      {/* Forgot Admin Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 bg-[#090F14]/70 backdrop-blur-xs flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-[#FFFFFF] rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">🔑 Forgot Admin Password?</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reset the Administrator password using your Recovery Code or the 1-line server command.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                aria-label="Close Forgot Password modal"
                className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            {resetStatus.text && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold border ${
                  resetStatus.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {resetStatus.text}
              </div>
            )}

            <form onSubmit={handleResetAdminPassword} className="space-y-3">
              <div>
                <label htmlFor="admin-recovery-code-input" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Recovery Code *
                </label>
                <input
                  id="admin-recovery-code-input"
                  type="text"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  placeholder="Enter your saved Admin Recovery Code"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#10B981]"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="admin-reset-new-password" className="block text-xs font-bold uppercase text-slate-700">
                    New Admin Password *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((v) => !v)}
                    className="text-[11px] font-semibold text-[#059669] hover:underline cursor-pointer"
                  >
                    {showResetPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <input
                  id="admin-reset-new-password"
                  type={showResetPassword ? 'text' : 'password'}
                  value={resetNewPassword}
                  onChange={(e) => setResetNewPassword(e.target.value)}
                  placeholder="Enter new admin password"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#10B981]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={resetLoading}
                className="w-full py-2.5 bg-[#10B981] hover:bg-[#059669] text-white rounded-xl text-sm font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {resetLoading ? 'Resetting...' : 'Reset Admin Password'}
              </button>
            </form>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <p className="text-[11px] font-bold uppercase text-slate-700">
                No Recovery Code set? Reset via 1-Line Command:
              </p>
              <div className="flex items-center justify-between gap-2 bg-[#090F14] text-emerald-300 px-3 py-2 rounded-lg text-[11px] font-mono overflow-x-auto">
                <span className="truncate">python manage.py reset_admin_password NewPassword123</span>
                <button
                  type="button"
                  onClick={handleCopyResetCmd}
                  className="px-2 py-0.5 bg-slate-700 hover:bg-slate-600 text-white rounded text-[10px] font-bold shrink-0 cursor-pointer"
                >
                  {copiedCmd ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Once signed in, click <strong>🔑 Change Password</strong> in the top bar (or <strong>Employee Management → Edit Admin Password</strong>) to change your password or set a Recovery Code anytime.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
