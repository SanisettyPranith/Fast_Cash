import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getMyTargetProgress,
  getAttendanceRecords,
  getInternalMessages,
  createInternalMessage,
  formatTimestampIST,
} from '../api';
import { THEME_OPTIONS, getThemeMeta } from '../themes';

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function StaffDashboard({
  activeBranch = 'Vijayawada',
  role = 'staff',
  currentUser = '',
  loginUsername = '',
  transactions = [],
  cardToCardPayments = [],
  pendingTransactionsCount = 0,
  canAccessBilling = false,
  themeKey = 'classic',
  onChangeTheme,
  onNavigate,
  onOrbitNavigate,
}) {
  const todayStr = useMemo(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  }, []);
  const currentMonth = useMemo(() => todayStr.slice(0, 7), [todayStr]);
  const themeMeta = useMemo(() => getThemeMeta(themeKey), [themeKey]);

  const [targetData, setTargetData] = useState({
    targets: [],
    bonuses: [],
    total_earned_bonus: 0,
  });
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [commsMessages, setCommsMessages] = useState([]);
  const [showCommsPopup, setShowCommsPopup] = useState(false);
  const [commsTitle, setCommsTitle] = useState('');
  const [commsBody, setCommsBody] = useState('');
  const [sendingComms, setSendingComms] = useState(false);
  const [showThemeStoreModal, setShowThemeStoreModal] = useState(false);

  const loadWidgets = useCallback(async () => {
    const [tgtRes, attRes, commRes] = await Promise.allSettled([
      getMyTargetProgress({}),
      getAttendanceRecords({ month: currentMonth }),
      getInternalMessages({ branch: activeBranch }),
    ]);
    if (tgtRes.status === 'fulfilled' && tgtRes.value?.data) {
      setTargetData(tgtRes.value.data);
    }
    if (attRes.status === 'fulfilled' && Array.isArray(attRes.value?.data)) {
      setAttendanceRecords(attRes.value.data);
    }
    if (commRes.status === 'fulfilled' && Array.isArray(commRes.value?.data)) {
      setCommsMessages(commRes.value.data);
    }
  }, [currentMonth, activeBranch]);

  useEffect(() => {
    loadWidgets();
  }, [loadWidgets]);

  const myTodayStats = useMemo(() => {
    const clean = (currentUser || '').trim().toLowerCase();
    const cleanLogin = (loginUsername || '').trim().toLowerCase();
    const todaySwipes = (transactions || []).filter((t) => {
      if (String(t.date || '').slice(0, 10) !== todayStr) return false;
      const owner = String(t.client_name || '').trim().toLowerCase();
      return !clean || owner === clean || owner === cleanLogin;
    });
    const todayC2C = (cardToCardPayments || []).filter((c) => {
      if (String(c.date || '').slice(0, 10) !== todayStr) return false;
      const owner = String(c.staff_name || '').trim().toLowerCase();
      return !clean || owner === clean || owner === cleanLogin;
    });
    const swipeVol = todaySwipes.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const c2cVol = todayC2C.reduce((acc, c) => acc + (Number(c.principal_amount) || 0), 0);
    return {
      swipeCount: todaySwipes.length,
      c2cCount: todayC2C.length,
      swipeVol,
      c2cVol,
      totalVol: swipeVol + c2cVol,
    };
  }, [transactions, cardToCardPayments, currentUser, loginUsername, todayStr]);

  const attendanceStats = useMemo(() => {
    let present = 0;
    let halfDay = 0;
    let absent = 0;
    let todayRecord = null;
    (attendanceRecords || []).forEach((rec) => {
      if (String(rec.date || '').slice(0, 10) === todayStr) {
        todayRecord = rec;
      }
      const st = String(rec.status || '').toUpperCase();
      if (st === 'PRESENT') present += 1;
      else if (st === 'HALF_DAY') halfDay += 1;
      else if (st === 'ABSENT') absent += 1;
    });
    return {
      present,
      halfDay,
      absent,
      todayRecord,
      totalDays: (attendanceRecords || []).length,
    };
  }, [attendanceRecords, todayStr]);

  const primaryTarget = useMemo(() => {
    const list = Array.isArray(targetData.targets) ? targetData.targets : [];
    return list[0] || null;
  }, [targetData]);

  const orbitNodes = useMemo(() => {
    const items = [
      { id: 'transactions', label: 'Credit Swipe', icon: '💳' },
      { id: 'card-to-card', label: 'Card to Card', icon: '🔄' },
      ...(canAccessBilling ? [{ id: 'billing', label: 'Bill Pay', icon: '🧾' }] : []),
      { id: 'qr', label: 'QR Collect', icon: '📱' },
      { id: 'cash', label: 'Cash', icon: '💵' },
      { id: 'pending', label: 'Pending', icon: '⏳' },
      { id: 'attendance', label: 'Attendance', icon: '🗓️' },
      { id: 'targets-performance', label: 'Targets', icon: '🎯' },
    ];
    return items.map((item, idx) => ({
      ...item,
      angle: -90 + (360 / items.length) * idx,
    }));
  }, [canAccessBilling]);

  const handleOrbitClick = (tabId) => {
    if (typeof onOrbitNavigate === 'function') {
      onOrbitNavigate(tabId);
    } else if (typeof onNavigate === 'function') {
      onNavigate(tabId);
    }
  };

  const handleSendQuickComms = async (e) => {
    e.preventDefault();
    if (!commsBody.trim()) return;
    setSendingComms(true);
    try {
      await createInternalMessage({
        branch: activeBranch || 'Vijayawada',
        message_type: 'CLARIFICATION',
        recipient_role: 'ALL',
        subject: commsTitle.trim() || 'Staff Update',
        body: commsBody.trim(),
      });
      setCommsTitle('');
      setCommsBody('');
      await loadWidgets();
    } catch {
      setCommsBody((prev) => prev);
    } finally {
      setSendingComms(false);
    }
  };

  const navGo = (tabId) => {
    if (typeof onNavigate === 'function') onNavigate(tabId);
  };

  return (
    <div className="space-y-6">
      <div
        className="rounded-2xl p-5 sm:p-7 text-white shadow-xl relative overflow-hidden border border-white/10"
        style={{ background: themeMeta.heroGradient }}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 space-y-4 z-10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/15 border border-white/20 backdrop-blur-xs">
                {activeBranch} Branch &bull; {role === 'team_lead' ? 'Team Lead' : 'Staff Hub'}
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-400/20 text-emerald-200 border border-emerald-300/30">
                Theme: {themeMeta.name}
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                Welcome back, {currentUser || 'Team Member'}
              </h2>
              <p className="text-xs sm:text-sm text-white/80 mt-1.5 max-w-xl">
                Jump straight to any workflow using the Eclipse Orbit launcher or check your live targets, attendance, and team updates below.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleOrbitClick('transactions')}
                className="px-4 py-2 rounded-full text-xs font-extrabold bg-rose-600 hover:bg-rose-500 text-white shadow-lg transition cursor-pointer"
              >
                Credit Swipe &rarr;
              </button>
              <button
                type="button"
                onClick={() => handleOrbitClick('card-to-card')}
                className="px-4 py-2 rounded-full text-xs font-extrabold bg-white/15 hover:bg-white/25 text-white border border-white/25 transition cursor-pointer"
              >
                Card to Card (C2C)
              </button>
              <button
                type="button"
                onClick={() => setShowThemeStoreModal(true)}
                className="px-4 py-2 rounded-full text-xs font-extrabold bg-indigo-500/30 hover:bg-indigo-500/45 text-white border border-indigo-300/40 transition cursor-pointer"
              >
                Theme Store
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2 max-w-md">
              <div className="bg-white/10 border border-white/15 rounded-xl p-2.5 backdrop-blur-xs">
                <span className="text-[10px] uppercase font-bold text-white/70 block">Today Volume</span>
                <span className="text-sm font-black tabular-nums">{formatINR(myTodayStats.totalVol)}</span>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-2.5 backdrop-blur-xs">
                <span className="text-[10px] uppercase font-bold text-white/70 block">Swipes / C2C</span>
                <span className="text-sm font-black tabular-nums">
                  {myTodayStats.swipeCount} / {myTodayStats.c2cCount}
                </span>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-2.5 backdrop-blur-xs">
                <span className="text-[10px] uppercase font-bold text-white/70 block">Pending</span>
                <span className="text-sm font-black tabular-nums">{pendingTransactionsCount}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col items-center justify-center">
            <div
              data-testid="staff-eclipse-orbit"
              className="orbit-stage relative w-[320px] h-[320px] sm:w-[370px] sm:h-[370px] flex items-center justify-center select-none"
            >
              <div
                className="absolute inset-6 rounded-full border pointer-events-none opacity-45"
                style={{
                  borderColor: themeMeta.orbitRingColor,
                  boxShadow: `0 0 48px ${themeMeta.orbitGlow}`,
                }}
              />

              <div className="orbit-wheel absolute inset-0">
                <div
                  className="absolute inset-[52px] rounded-full border-2 pointer-events-none"
                  style={{
                    borderColor: themeMeta.orbitRingColor,
                    boxShadow: `inset 0 0 24px ${themeMeta.orbitGlow}, 0 0 24px ${themeMeta.orbitGlow}`,
                  }}
                />
                <div
                  className="absolute inset-[92px] rounded-full border border-dashed pointer-events-none opacity-75"
                  style={{
                    borderColor: themeMeta.orbitRingColor,
                  }}
                />

                <svg
                  viewBox="0 0 360 360"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  <defs>
                    <marker
                      id="fcInwardArrow"
                      viewBox="0 0 10 10"
                      refX="7"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto"
                    >
                      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={themeMeta.orbitArrowColor || '#ffffff'} />
                    </marker>
                  </defs>
                  {orbitNodes.map((node) => {
                    const rad = (node.angle * Math.PI) / 180;
                    const x1 = 180 + Math.cos(rad) * 104;
                    const y1 = 180 + Math.sin(rad) * 104;
                    const x2 = 180 + Math.cos(rad) * 62;
                    const y2 = 180 + Math.sin(rad) * 62;
                    return (
                      <line
                        key={`arrow-${node.id}`}
                        x1={x1.toFixed(1)}
                        y1={y1.toFixed(1)}
                        x2={x2.toFixed(1)}
                        y2={y2.toFixed(1)}
                        stroke={themeMeta.orbitArrowColor || '#ffffff'}
                        strokeWidth="1.7"
                        strokeOpacity="0.85"
                        markerEnd="url(#fcInwardArrow)"
                        className="orbit-arrow-flow"
                      />
                    );
                  })}
                </svg>

                {orbitNodes.map((node) => {
                  const rad = (node.angle * Math.PI) / 180;
                  const r = 128;
                  const x = Math.cos(rad) * r;
                  const y = Math.sin(rad) * r;
                  return (
                    <div
                      key={node.id}
                      style={{
                        left: `calc(50% + ${x.toFixed(1)}px)`,
                        top: `calc(50% + ${y.toFixed(1)}px)`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="absolute z-20"
                    >
                      <div className="orbit-counter">
                        <button
                          type="button"
                          aria-label={`Orbit ${node.label}`}
                          onClick={() => handleOrbitClick(node.id)}
                          className="flex flex-col items-center justify-center w-[62px] h-[56px] sm:w-[70px] sm:h-[62px] rounded-2xl bg-slate-900/75 hover:bg-white hover:text-slate-900 text-white border border-white/30 backdrop-blur-md shadow-xl transition transform hover:scale-110 cursor-pointer px-1"
                          title={`Open ${node.label} (auto-hides sidebar)`}
                        >
                          <span className="text-base sm:text-lg leading-none">{node.icon}</span>
                          <span className="text-[9px] sm:text-[10px] font-bold mt-1 leading-tight text-center truncate w-full">
                            {node.label}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="relative z-30 flex flex-col items-center justify-center pointer-events-none">
                <span className="mb-[-10px] z-40 px-2.5 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 shadow">
                  &#10003; All Data in FC
                </span>
                <div
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center shadow-2xl border-[5px] border-white/95"
                  style={{
                    backgroundColor: themeMeta.orbitCoreBg,
                    color: themeMeta.orbitCoreText,
                    boxShadow: `0 0 38px ${themeMeta.orbitGlow}, inset 0 0 18px ${themeMeta.orbitGlow}`,
                  }}
                >
                  <span className="text-2xl sm:text-3xl font-black tracking-tight leading-none">FC</span>
                  <span className="text-[8px] font-extrabold uppercase tracking-widest opacity-85 mt-1">
                    Fast Cash
                  </span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-white/80 font-medium text-center mt-1">
              Orbit revolves around Fast Cash (hover to pause). Click any page to launch cleanly &amp; auto-hide the sidebar.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
                🎯 Target To Be Achieved
              </h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                {(targetData.targets || []).length} Active
              </span>
            </div>

            {primaryTarget ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>{primaryTarget.target?.title || 'Monthly Target'}</span>
                  <span className="text-indigo-700 font-black">
                    {primaryTarget.progress?.target_achieved ? 'Achieved!' : `${primaryTarget.progress?.progress_percent || 0}%`}
                  </span>
                </div>
                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      primaryTarget.progress?.target_achieved ? 'bg-emerald-600' : 'bg-indigo-600'
                    }`}
                    style={{ width: `${Math.min(100, Number(primaryTarget.progress?.progress_percent || 0))}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">Achieved</span>
                    <span className="font-black text-slate-900 tabular-nums">
                      {primaryTarget.target?.metric_type === 'TX_COUNT'
                        ? `${primaryTarget.progress?.current_value || 0} txns`
                        : formatINR(primaryTarget.progress?.current_value || 0)}
                    </span>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">Target Goal</span>
                    <span className="font-black text-indigo-700 tabular-nums">
                      {primaryTarget.target?.metric_type === 'TX_COUNT'
                        ? `${primaryTarget.progress?.target_value || 0} txns`
                        : formatINR(primaryTarget.progress?.target_value || 0)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-slate-600">
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                    Swipes: {formatINR(primaryTarget.progress?.swipe_volume || 0)}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200">
                    C2C: {formatINR(primaryTarget.progress?.c2c_volume || 0)}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-3">
                No active target assigned right now. Keep logging Swipes &amp; Card-to-Card entries!
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <span className="font-bold text-emerald-700">
              Earned Bonus: {formatINR(targetData.total_earned_bonus || 0)}
            </span>
            <button
              type="button"
              onClick={() => navGo('targets-performance')}
              className="font-extrabold text-indigo-700 hover:underline cursor-pointer"
            >
              View Targets &rarr;
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
                🗓️ My Attendance
              </h3>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                  attendanceStats.todayRecord
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {attendanceStats.todayRecord ? attendanceStats.todayRecord.status : 'Not Marked Today'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                <span className="text-[10px] font-bold text-emerald-700 uppercase block">Present</span>
                <span className="text-lg font-black text-emerald-800">{attendanceStats.present}</span>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                <span className="text-[10px] font-bold text-amber-700 uppercase block">Half Day</span>
                <span className="text-lg font-black text-amber-800">{attendanceStats.halfDay}</span>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                <span className="text-[10px] font-bold text-rose-700 uppercase block">Absent</span>
                <span className="text-lg font-black text-rose-800">{attendanceStats.absent}</span>
              </div>
            </div>

            {attendanceStats.todayRecord?.check_in_time && (
              <div className="text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                In: {formatTimestampIST(attendanceStats.todayRecord.check_in_time, { timeOnly: true })}
                {attendanceStats.todayRecord.check_out_time
                  ? ` • Out: ${formatTimestampIST(attendanceStats.todayRecord.check_out_time, { timeOnly: true })}`
                  : ' • Active Shift'}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <span className="text-slate-500 font-semibold">{currentMonth} ({attendanceStats.totalDays} logs)</span>
            <button
              type="button"
              onClick={() => navGo('attendance')}
              className="font-extrabold text-indigo-700 hover:underline cursor-pointer"
            >
              Open Attendance &rarr;
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
                💬 Team Comms Pop-Up
              </h3>
              <button
                type="button"
                onClick={() => setShowCommsPopup(true)}
                className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                Open Pop-Up
              </button>
            </div>

            {commsMessages.length > 0 ? (
              <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                {commsMessages.slice(0, 3).map((m) => (
                  <div key={m.id} className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900 truncate">{m.subject || m.title || m.sender_name || 'Team Notice'}</span>
                      <span className="text-[10px] font-bold text-indigo-700 uppercase">{m.message_type || 'MSG'}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 truncate mt-0.5">{m.body}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-3">
                No recent announcements or chat messages for {activeBranch}.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <span className="text-slate-500 font-semibold">{commsMessages.length} recent thread(s)</span>
            <button
              type="button"
              onClick={() => navGo('communications')}
              className="font-extrabold text-indigo-700 hover:underline cursor-pointer"
            >
              All Messages &rarr;
            </button>
          </div>
        </div>

        <div className="md:col-span-2 lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
                🎨 Theme Store Box ({THEME_OPTIONS.length} Themes)
              </h3>
              <p className="text-xs text-slate-500">
                Pick any colourful theme below to re-skin the entire Fast Cash web app while keeping every layout unchanged.
              </p>
            </div>
            <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg">
              Active: {themeMeta.name}
            </span>
          </div>

          <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {THEME_OPTIONS.map((t) => {
                const active = t.key === themeKey;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => onChangeTheme && onChangeTheme(t.key)}
                    className={`p-2.5 rounded-xl border-2 text-left transition cursor-pointer space-y-1.5 bg-white ${
                      active ? 'border-indigo-600 ring-2 ring-indigo-300 shadow-sm' : 'border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <div className="h-8 rounded-lg border border-black/10 flex items-center justify-between px-1.5" style={{ background: t.previewBg }}>
                      <span className="text-[9px] font-black text-white drop-shadow">{active ? '✓' : ''}</span>
                      <span className="w-3.5 h-3.5 rounded-full border border-white/70 shadow-xs" style={{ backgroundColor: t.previewAccent }} />
                    </div>
                    <div className="text-xs font-extrabold text-slate-900 truncate">{t.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">{t.badge}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
            ⚡ Quick Branch Actions
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleOrbitClick('pending')}
              className="p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-left text-xs font-bold text-amber-900 cursor-pointer"
            >
              ⏳ Pending ({pendingTransactionsCount})
            </button>
            <button
              type="button"
              onClick={() => handleOrbitClick('wallet-to-account')}
              className="p-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-left text-xs font-bold text-indigo-900 cursor-pointer"
            >
              🏦 Wallet Transfer
            </button>
            <button
              type="button"
              onClick={() => handleOrbitClick('debts')}
              className="p-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-left text-xs font-bold text-rose-900 cursor-pointer"
            >
              📒 Customer Debts
            </button>
            <button
              type="button"
              onClick={() => handleOrbitClick('registration')}
              className="p-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-left text-xs font-bold text-emerald-900 cursor-pointer"
            >
              🆔 Registration
            </button>
          </div>
        </div>
      </div>

      {showCommsPopup && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => setShowCommsPopup(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h4 className="text-base font-extrabold text-slate-900">💬 Team Comms Pop-Up ({activeBranch})</h4>
                <p className="text-xs text-slate-500">Latest announcements &amp; quick message to Team Lead / Admin.</p>
              </div>
              <button
                type="button"
                aria-label="Close Team Comms Pop-Up"
                onClick={() => setShowCommsPopup(false)}
                className="text-slate-500 hover:text-slate-800 text-xl font-bold cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {commsMessages.length > 0 ? (
                commsMessages.slice(0, 6).map((m) => (
                  <div key={m.id} className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-900">{m.sender_name || m.title}</span>
                      <span className="text-[10px] text-slate-500">{m.created_at ? formatTimestampIST(m.created_at) : ''}</span>
                    </div>
                    <p className="text-slate-700">{m.body}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500 text-center py-4">No messages yet.</p>
              )}
            </div>

            <form onSubmit={handleSendQuickComms} className="space-y-2 pt-2 border-t border-slate-100">
              <input
                type="text"
                value={commsTitle}
                onChange={(e) => setCommsTitle(e.target.value)}
                placeholder="Subject (Optional)"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
              />
              <textarea
                rows={2}
                value={commsBody}
                onChange={(e) => setCommsBody(e.target.value)}
                placeholder="Type message for Team Lead / Branch..."
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                required
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setShowCommsPopup(false);
                    navGo('communications');
                  }}
                  className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                >
                  Open Full Comms Tab
                </button>
                <button
                  type="submit"
                  disabled={sendingComms}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {sendingComms ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showThemeStoreModal && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => setShowThemeStoreModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h4 className="text-base font-extrabold text-slate-900">🎨 Fast Cash Theme Store</h4>
                <p className="text-xs text-slate-500">Pick a visual theme — applies across every page immediately.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowThemeStoreModal(false)}
                className="text-slate-500 hover:text-slate-800 text-xl font-bold cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {THEME_OPTIONS.map((t) => {
                const active = t.key === themeKey;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      if (onChangeTheme) onChangeTheme(t.key);
                      setShowThemeStoreModal(false);
                    }}
                    className={`p-3 rounded-xl border-2 text-left transition cursor-pointer flex items-center gap-3 ${
                      active ? 'border-indigo-600 bg-indigo-50/40' : 'border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <div
                      className="w-12 h-12 rounded-xl shrink-0 border border-black/10 flex items-center justify-center"
                      style={{ background: t.previewBg }}
                    >
                      <span className="w-4 h-4 rounded-full" style={{ backgroundColor: t.previewAccent }} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900">{t.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{t.tagline}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
