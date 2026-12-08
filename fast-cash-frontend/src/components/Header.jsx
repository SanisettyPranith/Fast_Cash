import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import {
  API_BASE_URL,
  getInactivityAlerts,
  updateInactivityConfig,
  acknowledgeInactivityAlert,
  formatTimestampIST,
} from '../api';
import { THEME_OPTIONS, getThemeMeta } from '../themes';

const formatIdleDuration = (mins) => {
  const m = Math.max(0, Number(mins || 0));
  const hrs = Math.floor(m / 60);
  const rem = m % 60;
  if (hrs > 0) return `${hrs}h ${rem}m idle`;
  return `${rem}m idle`;
};

export default function Header({
  activeBranch = 'Vijayawada',
  role = 'admin',
  onMenuClick,
  sidebarCollapsed = false,
  onToggleSidebar,
  themeKey = 'classic',
  themeSyncState = null,
  onChangeTheme,
}) {
  const currentDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
  const titleSuffix =
    role === 'staff'
      ? 'Staff Hub & Orbit'
      : role === 'team_lead'
        ? 'Credit Swipe, Credit Bill Payment & Charges'
        : 'Dashboard & P&L';

  const [showAdminPwdModal, setShowAdminPwdModal] = useState(false);
  const [newPwd, setNewPwd] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState({ type: '', text: '' });

  const [showInactivityModal, setShowInactivityModal] = useState(false);
  const [inactivityAlerts, setInactivityAlerts] = useState([]);
  const [activeAlertCount, setActiveAlertCount] = useState(0);
  const [inactivityCfg, setInactivityCfg] = useState({
    threshold_minutes: 180,
    work_start_hour: 9,
    work_end_hour: 21,
  });
  const [inactivityLoading, setInactivityLoading] = useState(false);
  const [inactivityFeedback, setInactivityFeedback] = useState('');

  const loadInactivity = useCallback(async () => {
    if (role !== 'admin') return;
    setInactivityLoading(true);
    try {
      const res = await getInactivityAlerts({
        branch: activeBranch && activeBranch !== 'All' ? activeBranch : '',
      });
      if (res?.data) {
        setInactivityAlerts(Array.isArray(res.data.alerts) ? res.data.alerts : []);
        setActiveAlertCount(Number(res.data.active_count || 0));
        if (res.data.config) setInactivityCfg(res.data.config);
      }
    } catch {
      setInactivityAlerts((prev) => prev);
    } finally {
      setInactivityLoading(false);
    }
  }, [role, activeBranch]);

  useEffect(() => {
    if (role !== 'admin') return undefined;
    loadInactivity();
    const timer = setInterval(loadInactivity, 120000);
    return () => clearInterval(timer);
  }, [role, loadInactivity]);

  const handleSaveInactivityConfig = async (e) => {
    e.preventDefault();
    setInactivityFeedback('');
    try {
      const res = await updateInactivityConfig({
        threshold_minutes: Number(inactivityCfg.threshold_minutes || 180),
        work_start_hour: Number(inactivityCfg.work_start_hour ?? 9),
        work_end_hour: Number(inactivityCfg.work_end_hour ?? 21),
      });
      if (res?.data) setInactivityCfg(res.data);
      setInactivityFeedback('Settings saved');
      await loadInactivity();
    } catch (err) {
      setInactivityFeedback(err?.response?.data?.detail || 'Failed to save inactivity settings.');
    }
  };

  const handleAcknowledgeAlert = async (alertId) => {
    try {
      await acknowledgeInactivityAlert(alertId);
      await loadInactivity();
    } catch {
      setInactivityFeedback('Could not acknowledge alert.');
    }
  };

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
          onClick={() => {
            if (typeof window !== 'undefined' && window.innerWidth >= 768 && onToggleSidebar) {
              onToggleSidebar();
            } else if (onMenuClick) {
              onMenuClick();
            }
          }}
          aria-label="Open navigation menu"
          title={sidebarCollapsed ? 'Show Sidebar Pages' : 'Toggle Sidebar'}
          className={`${
            sidebarCollapsed ? 'inline-flex' : 'md:hidden inline-flex'
          } items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:bg-slate-200 shrink-0 cursor-pointer`}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          {sidebarCollapsed && (
            <span className="hidden md:inline text-xs font-bold">Pages</span>
          )}
        </button>
        <h2 className="text-sm sm:text-lg font-bold text-slate-800 truncate">
          {activeBranch} Branch &bull; {titleSuffix}
        </h2>
        <span className="text-[11px] sm:text-xs bg-emerald-50 text-emerald-600 font-semibold px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-emerald-200 shrink-0">
          Live Sync &bull; {activeBranch}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {onChangeTheme && (
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl border border-slate-300 bg-slate-50 shadow-xs">
            <span
              className="w-4 h-4 rounded-md border border-black/15 shrink-0"
              style={{ background: getThemeMeta(themeKey).previewBg }}
              title={`Active theme: ${getThemeMeta(themeKey).name}`}
            />
            <span className="hidden sm:inline text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              Theme
            </span>
            <select
              aria-label="Select Web Theme"
              value={themeKey}
              onChange={(e) => onChangeTheme(e.target.value)}
              className="bg-transparent text-xs font-extrabold text-slate-800 cursor-pointer focus:outline-none pr-1"
              title="Switch Web App Theme"
            >
              {THEME_OPTIONS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.name}
                </option>
              ))}
            </select>
            {themeSyncState?.saving && (
              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">
                Saving...
              </span>
            )}
            {themeSyncState?.saved && !themeSyncState?.saving && (
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                Saved
              </span>
            )}
            {themeSyncState?.error && (
              <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded-full" title={themeSyncState.error}>
                {themeSyncState.error}
              </span>
            )}
          </div>
        )}
        {role === 'admin' && (
          <button
            type="button"
            onClick={() => {
              setShowInactivityModal(true);
              loadInactivity();
            }}
            className={`relative text-xs font-bold border px-2.5 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
              activeAlertCount > 0
                ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border-rose-300'
                : 'text-slate-700 bg-slate-50 hover:bg-slate-100 border-slate-200'
            }`}
            title="Employee Inactivity Notifications (3-4 Hr Monitor)"
          >
            <span>Idle Alerts</span>
            {activeAlertCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 text-[11px] font-extrabold text-white bg-rose-600 rounded-full">
                {activeAlertCount}
              </span>
            )}
          </button>
        )}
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

    {showInactivityModal && role === 'admin' && (
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b bg-slate-50">
            <div>
              <h4 className="text-base font-extrabold text-slate-900">Employee Inactivity Monitor</h4>
              <p className="text-xs text-slate-500">
                Alerts when staff or team leads have no recorded work during active shift hours.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowInactivityModal(false)}
              className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none cursor-pointer"
            >
              &times;
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4">
            <form onSubmit={handleSaveInactivityConfig} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Inactivity Window</label>
                  <select
                    value={String(inactivityCfg.threshold_minutes || 180)}
                    onChange={(e) => setInactivityCfg((p) => ({ ...p, threshold_minutes: Number(e.target.value) }))}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
                  >
                    <option value="180">3 Hours (180 mins)</option>
                    <option value="210">3.5 Hours (210 mins)</option>
                    <option value="240">4 Hours (240 mins)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Shift Start Hr</label>
                  <input
                    type="number"
                    min="0"
                    max="23"
                    value={inactivityCfg.work_start_hour ?? 9}
                    onChange={(e) => setInactivityCfg((p) => ({ ...p, work_start_hour: Number(e.target.value) }))}
                    className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Shift End Hr</label>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={inactivityCfg.work_end_hour ?? 21}
                    onChange={(e) => setInactivityCfg((p) => ({ ...p, work_end_hour: Number(e.target.value) }))}
                    className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                  />
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Save Window
                  </button>
                  <button
                    type="button"
                    onClick={loadInactivity}
                    disabled={inactivityLoading}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    {inactivityLoading ? 'Checking...' : 'Check Now'}
                  </button>
                </div>
              </div>
              {inactivityFeedback && (
                <p className="text-xs font-bold text-indigo-700">{inactivityFeedback}</p>
              )}
            </form>

            <div className="space-y-2">
              {inactivityAlerts.length === 0 ? (
                <div className="text-center py-8 border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                  No inactive employees beyond {Math.round(Number(inactivityCfg.threshold_minutes || 180) / 60 * 10) / 10} hours right now.
                </div>
              ) : (
                inactivityAlerts.map((al) => (
                  <div
                    key={al.id}
                    className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border ${
                      al.status === 'ACTIVE'
                        ? 'bg-rose-50/70 border-rose-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{al.employee_name}</span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                          {al.employee_role}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                          {al.branch}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            al.status === 'ACTIVE'
                              ? 'bg-rose-600 text-white'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {al.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        Last Activity: <span className="font-mono font-semibold text-slate-800">{formatTimestampIST(al.last_activity_at)}</span>
                        {' '}&bull;{' '}
                        <span className="font-bold text-rose-700">{formatIdleDuration(al.idle_minutes)}</span>
                      </p>
                      {al.acknowledged_by && (
                        <p className="text-[11px] text-slate-500">
                          Acknowledged by {al.acknowledged_by} at {formatTimestampIST(al.acknowledged_at)}
                        </p>
                      )}
                    </div>
                    {al.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => handleAcknowledgeAlert(al.id)}
                        className="px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 rounded-lg text-xs font-bold cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}