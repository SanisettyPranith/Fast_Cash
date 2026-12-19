import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import {
  API_BASE_URL,
  getInactivityAlerts,
  updateInactivityConfig,
  acknowledgeInactivityAlert,
  formatTimestampIST,
} from '../api';
import ThemePicker from './ThemePicker';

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
  const [nowDate, setNowDate] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNowDate(new Date());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const currentDate = nowDate.toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  });
  const currentTime = nowDate.toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true
  });

  const titleSuffix =
    role === 'staff' || role === 'team_lead'
      ? 'Staff Hub & Orbit'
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
  const [shiftEnded, setShiftEnded] = useState(false);
  const [inactivityCfg, setInactivityCfg] = useState({
    threshold_minutes: 210,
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
        setShiftEnded(Boolean(res.data.shift_ended));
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
        threshold_minutes: Number(inactivityCfg.threshold_minutes || 210),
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
    <header
      className="sticky top-0 z-30 border-b min-h-16 px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs shrink-0"
      style={{
        backgroundColor: 'var(--header-bg)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderColor: 'var(--border)',
        color: 'var(--text)',
      }}
    >
      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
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
          } items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border shrink-0 cursor-pointer transition`}
          style={{
            backgroundColor: 'var(--surface-2)',
            borderColor: 'var(--border)',
            color: 'var(--text)',
          }}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          {sidebarCollapsed && (
            <span className="hidden md:inline text-xs font-bold">Pages</span>
          )}
        </button>

        {/* Small FC logo mark + Branch / Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs tracking-tight shrink-0 shadow-xs border"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--primary-contrast)',
              borderColor: 'var(--border)',
            }}
            aria-hidden="true"
          >
            FC
          </span>
          <h2 className="text-sm sm:text-base font-bold truncate" style={{ color: 'var(--text)' }}>
            <span>{activeBranch} Branch</span>{' '}
            <span style={{ color: 'var(--text-muted)' }}>&bull; {titleSuffix}</span>
          </h2>
        </div>

        <span
          className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold px-2.5 py-1 rounded-full border shrink-0"
          style={{
            backgroundColor: 'var(--success-soft)',
            color: 'var(--success)',
            borderColor: 'var(--border)',
          }}
        >
          <span className="w-2 h-2 rounded-full animate-pulse shrink-0" style={{ backgroundColor: 'var(--success)' }} />
          <span className="hidden sm:inline">Live Sync &bull; {activeBranch}</span>
          <span className="sm:hidden">Live</span>
        </span>
      </div>
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {onChangeTheme && (
          <ThemePicker
            themeKey={themeKey}
            onChangeTheme={onChangeTheme}
            themeSyncState={themeSyncState}
          />
        )}
        {role === 'admin' && (
          <button
            type="button"
            onClick={() => {
              setShowInactivityModal(true);
              loadInactivity();
            }}
            className="relative text-xs font-bold border px-2.5 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5"
            style={{
              backgroundColor: activeAlertCount > 0 ? 'var(--danger-soft)' : 'var(--surface-2)',
              color: activeAlertCount > 0 ? 'var(--danger)' : 'var(--text)',
              borderColor: 'var(--border)',
            }}
            title="Employee Inactivity Notifications (3-4 Hr Monitor)"
          >
            <span>Idle Alerts</span>
            {activeAlertCount > 0 && (
              <span
                className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 text-[11px] font-extrabold text-white rounded-full"
                style={{ backgroundColor: 'var(--danger)' }}
              >
                {activeAlertCount}
              </span>
            )}
          </button>
        )}
        {role === 'admin' && (
          <button
            type="button"
            onClick={openChangePassword}
            className="text-xs font-bold border px-2.5 py-1.5 rounded-lg transition cursor-pointer"
            style={{
              backgroundColor: 'var(--primary-soft)',
              color: 'var(--text)',
              borderColor: 'var(--border)',
            }}
            title="Change Admin Password & Recovery Code"
          >
            🔑 Change Password
          </button>
        )}
        <div
          className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border tabular-nums"
          style={{
            backgroundColor: 'var(--surface-2)',
            borderColor: 'var(--border)',
            color: 'var(--text-muted)',
          }}
        >
          <span>{currentDate}</span>
          <span>&bull;</span>
          <span style={{ color: 'var(--text)' }}>{currentTime}</span>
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
                Shows &ldquo;Absent&rdquo; when attendance is not marked today, and flags idle staff after the configured window post check-in. Alerts clear automatically at shift end.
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
                    value={String(inactivityCfg.threshold_minutes || 210)}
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
                  {shiftEnded
                    ? "Shift has ended — today's idle and absent alerts have been cleared."
                    : `No absent or idle employees beyond ${Math.round(Number(inactivityCfg.threshold_minutes || 210) / 60 * 10) / 10} hours after check-in right now.`}
                </div>
              ) : (
                inactivityAlerts.map((al) => {
                  const isAbsent =
                    al.alert_type === 'ABSENT' ||
                    String(al.episode_key || '').endsWith(':ABSENT');
                  const displayTitle =
                    al.display_title ||
                    (isAbsent ? `${al.employee_name} Absent` : al.employee_name);
                  return (
                    <div
                      key={al.id}
                      className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border ${
                        al.status === 'ACTIVE'
                          ? 'bg-rose-50/70 border-rose-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{displayTitle}</span>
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
                            {al.status === 'ACTIVE' ? (isAbsent ? 'ABSENT' : 'IDLE') : al.status}
                          </span>
                        </div>
                        {isAbsent ? (
                          <p className="text-xs text-slate-600">
                            <span className="font-semibold text-rose-700">Attendance not marked today</span>
                            {al.last_activity_at && (
                              <>
                                {' '}&bull; Last Activity:{' '}
                                <span className="font-mono font-semibold text-slate-800">
                                  {formatTimestampIST(al.last_activity_at)}
                                </span>
                                {Number(al.idle_minutes || 0) > 0 && (
                                  <>
                                    {' '}&bull;{' '}
                                    <span className="font-bold text-rose-700">
                                      {formatIdleDuration(al.idle_minutes)}
                                    </span>
                                  </>
                                )}
                              </>
                            )}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-600">
                            Checked in / Last Activity:{' '}
                            <span className="font-mono font-semibold text-slate-800">
                              {formatTimestampIST(al.last_activity_at)}
                            </span>
                            {' '}&bull;{' '}
                            <span className="font-bold text-rose-700">
                              {formatIdleDuration(al.idle_minutes)}
                            </span>
                          </p>
                        )}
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
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}