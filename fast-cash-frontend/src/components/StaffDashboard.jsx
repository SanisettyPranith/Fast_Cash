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

function OrbitIcon({ id }) {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: 'w-5 h-5 sm:w-[22px] sm:h-[22px] text-white',
    'aria-hidden': 'true',
  };
  switch (id) {
    case 'qr':
      return (
        <svg {...props}>
          <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2" />
          <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.2" />
          <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.2" />
          <path d="M14 14h2.5v2.5H14zM18.5 14v3.5M14 19h4.5M20.5 19v1.5" />
        </svg>
      );
    case 'cash':
      return (
        <svg {...props}>
          <rect x="2.5" y="6" width="19" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.75" />
          <path d="M6 9.5h.01M18 14.5h.01" />
        </svg>
      );
    case 'pending':
      return (
        <svg {...props}>
          <path d="M6.5 3.5h11M6.5 20.5h11" />
          <path d="M8 3.5c0 4 4 6 4 8.5s-4 4.5-4 8.5M16 3.5c0 4-4 6-4 8.5s4 4.5 4 8.5" />
        </svg>
      );
    case 'attendance':
      return (
        <svg {...props}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.2" />
          <path d="M8 3v4M16 3v4M3.5 9.5h17M9 14.5l2 2 4-4" />
        </svg>
      );
    case 'targets-performance':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'transactions':
      return (
        <svg {...props}>
          <rect x="2.5" y="5.5" width="19" height="13" rx="2.2" />
          <path d="M2.5 10h19M6.5 14.5h4" />
        </svg>
      );
    case 'card-to-card':
      return (
        <svg {...props}>
          <path d="M7 7h11l-2.5-2.5M17 17H6l2.5 2.5" />
          <path d="M18 7l-2.5 2.5M6 17l2.5-2.5" />
        </svg>
      );
    case 'billing':
    default:
      return (
        <svg {...props}>
          <path d="M6 3.5h12v17l-2.5-1.6L13 20.5l-2.5-1.6L8 20.5 6 19z" />
          <path d="M9.5 8.5h5M9.5 12h5M9.5 15.5h3" />
        </svg>
      );
  }
}

function ConstellationBackdrop() {
  return (
    <svg
      viewBox="0 0 1200 420"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
      aria-hidden="true"
    >
      <g stroke="rgba(167, 139, 250, 0.32)" strokeWidth="0.8" fill="none">
        <polyline points="24,42 96,18 64,132 24,42" />
        <polyline points="96,18 190,68 145,148 64,132" />
        <polyline points="38,340 118,290 165,375 38,340" />
        <polyline points="118,290 220,328 285,395" />
        <polyline points="620,38 710,92 670,185 785,140" />
        <polyline points="980,45 1085,22 1140,108 1045,148 980,45" />
        <polyline points="860,340 945,275 1035,332 1165,288 1120,388 1035,332" />
        <polyline points="645,355 742,315 805,382 645,355" />
      </g>
      <g fill="rgba(224, 231, 255, 0.65)">
        <circle cx="24" cy="42" r="1.6" />
        <circle cx="96" cy="18" r="1.4" />
        <circle cx="64" cy="132" r="1.8" />
        <circle cx="190" cy="68" r="1.3" />
        <circle cx="145" cy="148" r="1.5" />
        <circle cx="38" cy="340" r="1.6" />
        <circle cx="118" cy="290" r="1.8" />
        <circle cx="165" cy="375" r="1.3" />
        <circle cx="220" cy="328" r="1.4" />
        <circle cx="620" cy="38" r="1.5" />
        <circle cx="710" cy="92" r="1.3" />
        <circle cx="670" cy="185" r="1.6" />
        <circle cx="785" cy="140" r="1.4" />
        <circle cx="980" cy="45" r="1.6" />
        <circle cx="1085" cy="22" r="1.3" />
        <circle cx="1140" cy="108" r="1.8" />
        <circle cx="1045" cy="148" r="1.4" />
        <circle cx="860" cy="340" r="1.5" />
        <circle cx="945" cy="275" r="1.7" />
        <circle cx="1035" cy="332" r="1.4" />
        <circle cx="1165" cy="288" r="1.6" />
        <circle cx="1120" cy="388" r="1.3" />
        <circle cx="645" cy="355" r="1.5" />
        <circle cx="742" cy="315" r="1.4" />
        <circle cx="805" cy="382" r="1.5" />
        <circle cx="480" cy="64" r="1.2" />
        <circle cx="535" cy="260" r="1.2" />
        <circle cx="1178" cy="195" r="1.3" />
      </g>
    </svg>
  );
}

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
  themeSyncState = null,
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
        className="rounded-2xl p-5 sm:p-8 text-white shadow-2xl relative overflow-hidden border border-indigo-300/15"
        style={{ background: themeMeta.heroGradient }}
      >
        <ConstellationBackdrop />
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-4 z-10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/10 border border-indigo-200/20 backdrop-blur-xs text-indigo-100">
                {activeBranch} Branch &bull; {role === 'team_lead' ? 'Team Lead' : 'Staff Hub'}
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-400/20 text-indigo-100 border border-indigo-300/30">
                Theme: {themeMeta.name}
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight text-white">
                Welcome back, {currentUser || 'Team Member'}
              </h2>
              <p className="text-xs sm:text-sm text-indigo-100/75 mt-1.5 max-w-xl">
                Jump straight to any workflow using the Eclipse Orbit launcher or check your live targets, attendance, and team updates below.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleOrbitClick('transactions')}
                className="px-4 py-2 rounded-full text-xs font-extrabold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-900/40 transition cursor-pointer"
              >
                Credit Swipe &rarr;
              </button>
              <button
                type="button"
                onClick={() => handleOrbitClick('card-to-card')}
                className="px-4 py-2 rounded-full text-xs font-extrabold bg-[#231d5c]/75 hover:bg-[#2f2778] text-indigo-50 border border-indigo-200/25 transition cursor-pointer"
              >
                Card to Card (C2C)
              </button>
              <button
                type="button"
                onClick={() => setShowThemeStoreModal(true)}
                className="px-4 py-2 rounded-full text-xs font-extrabold bg-indigo-500/25 hover:bg-indigo-500/40 text-indigo-50 border border-indigo-300/35 transition cursor-pointer"
              >
                Theme Store
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 max-w-lg">
              <div className="bg-[#231d5c]/60 border border-indigo-200/20 rounded-xl p-3 backdrop-blur-md shadow-inner">
                <span className="text-[10px] uppercase tracking-wider font-bold text-indigo-200/80 block">
                  Today&apos;s Volume
                </span>
                <span className="text-sm sm:text-base font-black tabular-nums text-white mt-0.5 block">
                  {formatINR(myTodayStats.totalVol)}
                </span>
              </div>
              <div className="bg-[#231d5c]/60 border border-indigo-200/20 rounded-xl p-3 backdrop-blur-md shadow-inner">
                <span className="text-[10px] uppercase tracking-wider font-bold text-indigo-200/80 block">
                  Entries / Limit
                </span>
                <span className="text-sm sm:text-base font-black tabular-nums text-white mt-0.5 block">
                  {myTodayStats.swipeCount} / {myTodayStats.c2cCount}
                </span>
              </div>
              <div className="bg-[#231d5c]/60 border border-indigo-200/20 rounded-xl p-3 backdrop-blur-md shadow-inner">
                <span className="text-[10px] uppercase tracking-wider font-bold text-indigo-200/80 block">
                  Pending Items
                </span>
                <span className="text-sm sm:text-base font-black tabular-nums text-white mt-0.5 block">
                  {pendingTransactionsCount}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 flex flex-col items-center justify-center">
            <div
              data-testid="staff-eclipse-orbit"
              className="orbit-stage relative w-[340px] h-[340px] sm:w-[410px] sm:h-[400px] flex items-center justify-center select-none"
            >
              <div
                className="absolute inset-4 rounded-full border pointer-events-none"
                style={{
                  borderColor: 'rgba(167, 139, 250, 0.2)',
                  boxShadow: '0 0 60px rgba(124, 58, 237, 0.22)',
                }}
              />
              <div
                className="absolute inset-x-3 inset-y-24 rounded-full border pointer-events-none"
                style={{
                  borderColor: 'rgba(196, 181, 253, 0.24)',
                  transform: 'rotate(-14deg)',
                }}
              />

              <div className="orbit-wheel absolute inset-0">
                <div
                  className="absolute inset-[52px] rounded-full border pointer-events-none"
                  style={{
                    borderColor: themeMeta.orbitRingColor || 'rgba(167, 139, 250, 0.3)',
                    boxShadow: 'inset 0 0 28px rgba(139, 92, 246, 0.14), 0 0 28px rgba(139, 92, 246, 0.14)',
                  }}
                />
                <div
                  className="absolute inset-[98px] rounded-full border border-dashed pointer-events-none"
                  style={{
                    borderColor: 'rgba(196, 181, 253, 0.24)',
                  }}
                />

                <svg
                  viewBox="0 0 400 400"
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
                      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={themeMeta.orbitArrowColor || '#c4b5fd'} />
                    </marker>
                  </defs>
                  {orbitNodes.map((node) => {
                    const rad = (node.angle * Math.PI) / 180;
                    const x1 = 200 + Math.cos(rad) * 114;
                    const y1 = 200 + Math.sin(rad) * 114;
                    const x2 = 200 + Math.cos(rad) * 68;
                    const y2 = 200 + Math.sin(rad) * 68;
                    return (
                      <line
                        key={`arrow-${node.id}`}
                        x1={x1.toFixed(1)}
                        y1={y1.toFixed(1)}
                        x2={x2.toFixed(1)}
                        y2={y2.toFixed(1)}
                        stroke={themeMeta.orbitArrowColor || '#c4b5fd'}
                        strokeWidth="1.25"
                        strokeOpacity="0.45"
                        markerEnd="url(#fcInwardArrow)"
                        className="orbit-arrow-flow"
                      />
                    );
                  })}
                  <polygon points="338,162 348,154 345,168" fill="#ffffff" fillOpacity="0.92" />
                </svg>

                {orbitNodes.map((node) => {
                  const rad = (node.angle * Math.PI) / 180;
                  const r = 142;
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
                          className="group flex flex-col items-center justify-center cursor-pointer focus:outline-none"
                          title={`Open ${node.label} (auto-hides sidebar)`}
                        >
                          <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#231d5c]/80 group-hover:bg-[#31297a]/95 border border-indigo-200/25 group-hover:border-white/60 backdrop-blur-md shadow-[0_8px_22px_rgba(8,6,28,0.6)] flex items-center justify-center transition duration-200 group-hover:scale-110">
                            <OrbitIcon id={node.id} />
                          </span>
                          <span className="mt-1.5 text-[10px] sm:text-[11px] font-semibold text-indigo-100/95 group-hover:text-white tracking-wide whitespace-nowrap drop-shadow">
                            {node.label}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="relative z-30 flex flex-col items-center justify-center pointer-events-none">
                <span className="mb-1.5 px-2.5 py-0.5 rounded-full text-[9px] font-bold bg-[#231d5c]/90 text-emerald-300 border border-indigo-200/30 shadow-md backdrop-blur-xs">
                  &#10003; All Data in FC
                </span>
                <div
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center border-[6px] border-white"
                  style={{
                    backgroundColor: '#130f40',
                    color: '#ffffff',
                    boxShadow: '0 0 34px rgba(168, 85, 247, 0.52), 0 0 70px rgba(236, 72, 153, 0.22)',
                  }}
                >
                  <span className="text-2xl sm:text-3xl font-black tracking-tight leading-none text-white">FC</span>
                  <span className="text-[8px] font-extrabold uppercase tracking-widest text-indigo-200/90 mt-1">
                    Fast Cash
                  </span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-indigo-200/70 font-medium text-center mt-1">
              Orbit revolves around Fast Cash (hover to pause). Click any page to launch cleanly &amp; auto-hide the sidebar.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl shadow-[0_6px_24px_-6px_rgba(15,23,42,0.08)] border border-slate-200/90 p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <span>🎯</span>
                <span>Target To Be Achieved</span>
              </h3>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 tabular-nums shrink-0">
                {(targetData.targets || []).length} Active
              </span>
            </div>

            {primaryTarget ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>{primaryTarget.target?.title || 'Monthly Target'}</span>
                  <span className="text-indigo-700 font-black tabular-nums">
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
                <div className="grid grid-cols-2 gap-2.5 text-xs">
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
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 tabular-nums">
                    Swipes: {formatINR(primaryTarget.progress?.swipe_volume || 0)}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 tabular-nums">
                    C2C: {formatINR(primaryTarget.progress?.c2c_volume || 0)}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-3 leading-relaxed">
                No active target assigned right now. Keep logging Swipes &amp; Card-to-Card entries!
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
            <span className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg tabular-nums">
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

        <div className="bg-white rounded-2xl shadow-[0_6px_24px_-6px_rgba(15,23,42,0.08)] border border-slate-200/90 p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <span>🗓️</span>
                <span>My Attendance</span>
              </h3>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                  attendanceStats.todayRecord
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {attendanceStats.todayRecord ? attendanceStats.todayRecord.status : 'Not Marked Today'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <span className="text-[10px] font-bold text-emerald-700 uppercase block">Present</span>
                <span className="text-lg font-black text-emerald-800 tabular-nums mt-0.5 block">{attendanceStats.present}</span>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <span className="text-[10px] font-bold text-amber-700 uppercase block">Half Day</span>
                <span className="text-lg font-black text-amber-800 tabular-nums mt-0.5 block">{attendanceStats.halfDay}</span>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                <span className="text-[10px] font-bold text-rose-700 uppercase block">Absent</span>
                <span className="text-lg font-black text-rose-800 tabular-nums mt-0.5 block">{attendanceStats.absent}</span>
              </div>
            </div>

            {attendanceStats.todayRecord?.check_in_time && (
              <div className="text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 tabular-nums">
                In: {formatTimestampIST(attendanceStats.todayRecord.check_in_time, { timeOnly: true })}
                {attendanceStats.todayRecord.check_out_time
                  ? ` • Out: ${formatTimestampIST(attendanceStats.todayRecord.check_out_time, { timeOnly: true })}`
                  : ' • Active Shift'}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-500 font-semibold tabular-nums">{currentMonth} ({attendanceStats.totalDays} logs)</span>
            <button
              type="button"
              onClick={() => navGo('attendance')}
              className="font-extrabold text-indigo-700 hover:underline cursor-pointer"
            >
              Open Attendance &rarr;
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-[0_6px_24px_-6px_rgba(15,23,42,0.08)] border border-slate-200/90 p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <span>💬</span>
                <span>Team Comms Pop-Up</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCommsPopup(true)}
                className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shrink-0 shadow-xs"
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
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 uppercase shrink-0">
                        {m.message_type || 'MSG'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 truncate mt-1">{m.body}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-3 leading-relaxed">
                No recent announcements or chat messages for {activeBranch}.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-500 font-semibold tabular-nums">{commsMessages.length} recent thread(s)</span>
            <button
              type="button"
              onClick={() => navGo('communications')}
              className="font-extrabold text-indigo-700 hover:underline cursor-pointer"
            >
              All Messages &rarr;
            </button>
          </div>
        </div>

        <div className="md:col-span-2 lg:col-span-2 bg-white rounded-2xl shadow-[0_6px_24px_-6px_rgba(15,23,42,0.08)] border border-slate-200/90 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <span>🎨</span>
                <span>Theme Store Box ({THEME_OPTIONS.length} Themes)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose and save your personal web theme to your profile across logins without altering layouts.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {themeSyncState?.saving && (
                <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Saving...
                </span>
              )}
              {themeSyncState?.saved && !themeSyncState?.saving && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  Saved
                </span>
              )}
              <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg">
                Active: {themeMeta.name}
              </span>
            </div>
          </div>

          {themeSyncState?.error && (
            <div className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {themeSyncState.error}
            </div>
          )}

          <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {THEME_OPTIONS.map((t) => {
                const active = t.key === themeKey;
                const stops = Array.isArray(t.swatches) && t.swatches.length === 3
                  ? t.swatches
                  : [t.previewAccent, t.previewAccent, t.previewAccent];
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeTheme && onChangeTheme(t.key)}
                    className={`p-2.5 rounded-xl border-2 text-left transition cursor-pointer space-y-2 bg-white ${
                      active
                        ? 'border-indigo-600 ring-2 ring-indigo-300 shadow-md'
                        : 'border-slate-200 hover:border-indigo-300 hover:shadow-xs'
                    }`}
                  >
                    <div className="flex items-center gap-1 h-7 rounded-lg overflow-hidden border border-black/10 p-0.5 bg-slate-100">
                      {stops.map((clr, idx) => (
                        <span
                          key={`${t.key}-sw-${idx}`}
                          className="flex-1 h-full rounded-sm"
                          style={{ backgroundColor: clr }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-slate-900 truncate">{t.name}</span>
                      {active && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-600 text-white shrink-0">
                          ✓ Active
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 truncate">{t.tagline || t.badge}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-[0_6px_24px_-6px_rgba(15,23,42,0.08)] border border-slate-200/90 p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <span>⚡</span>
                <span>Quick Branch Actions</span>
              </h3>
              <span className="text-[11px] font-bold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full">
                Shortcuts
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleOrbitClick('pending')}
                className="p-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-left text-xs font-bold text-amber-900 cursor-pointer transition hover:-translate-y-0.5 shadow-xs"
              >
                <span className="block text-[10px] uppercase tracking-wider opacity-75">Queue</span>
                <span className="mt-0.5 flex items-center justify-between">
                  <span>⏳ Pending</span>
                  <span className="tabular-nums font-black">({pendingTransactionsCount})</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleOrbitClick('wallet-to-account')}
                className="p-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-left text-xs font-bold text-indigo-900 cursor-pointer transition hover:-translate-y-0.5 shadow-xs"
              >
                <span className="block text-[10px] uppercase tracking-wider opacity-75">Banking</span>
                <span className="mt-0.5 block">🏦 Wallet Transfer</span>
              </button>
              <button
                type="button"
                onClick={() => handleOrbitClick('debts')}
                className="p-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-left text-xs font-bold text-rose-900 cursor-pointer transition hover:-translate-y-0.5 shadow-xs"
              >
                <span className="block text-[10px] uppercase tracking-wider opacity-75">Recovery</span>
                <span className="mt-0.5 block">📒 Customer Debts</span>
              </button>
              <button
                type="button"
                onClick={() => handleOrbitClick('registration')}
                className="p-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-left text-xs font-bold text-emerald-900 cursor-pointer transition hover:-translate-y-0.5 shadow-xs"
              >
                <span className="block text-[10px] uppercase tracking-wider opacity-75">KYC</span>
                <span className="mt-0.5 block">🆔 Registration</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-[11px] font-semibold text-slate-500">
            Click any shortcut to open and focus the workspace cleanly.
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
                const stops = Array.isArray(t.swatches) && t.swatches.length === 3
                  ? t.swatches
                  : [t.previewAccent, t.previewAccent, t.previewAccent];
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      if (onChangeTheme) onChangeTheme(t.key);
                      setShowThemeStoreModal(false);
                    }}
                    className={`p-3 rounded-xl border-2 text-left transition cursor-pointer flex items-center gap-3 ${
                      active ? 'border-indigo-600 ring-2 ring-indigo-300 bg-indigo-50/40' : 'border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-xl shrink-0 border border-black/10 overflow-hidden flex flex-col">
                      {stops.map((clr, idx) => (
                        <span key={`${t.key}-m-${idx}`} className="flex-1 w-full" style={{ backgroundColor: clr }} />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-slate-900 truncate">{t.name}</span>
                        {active && (
                          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-600 text-white shrink-0">
                            ✓ Active
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">{t.tagline}</div>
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
