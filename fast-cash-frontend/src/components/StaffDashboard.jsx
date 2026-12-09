import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getDeviceId,
  getMyTargetProgress,
  getAttendanceRecords,
  selfCheckInAttendance,
  getInternalMessages,
  createInternalMessage,
  formatTimestampIST,
} from '../api';
import { THEME_OPTIONS } from '../themes';

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const DAILY_ENTRY_LIMIT = 40;

const SAKURA_PETALS = [
  { left: '6%', delay: '0s', duration: '9s', size: 10 },
  { left: '14%', delay: '2.1s', duration: '11s', size: 8 },
  { left: '23%', delay: '4.4s', duration: '10s', size: 11 },
  { left: '34%', delay: '1.2s', duration: '12s', size: 9 },
  { left: '46%', delay: '3.5s', duration: '9.5s', size: 10 },
  { left: '57%', delay: '0.8s', duration: '11.5s', size: 8 },
  { left: '68%', delay: '5.1s', duration: '10.5s', size: 11 },
  { left: '78%', delay: '2.7s', duration: '9.8s', size: 9 },
  { left: '86%', delay: '4.0s', duration: '11.2s', size: 10 },
  { left: '93%', delay: '1.6s', duration: '10.2s', size: 8 },
];

const CONFETTI_DOTS = [
  { cx: '-32px', cy: '-38px', color: '#10B981' },
  { cx: '34px', cy: '-34px', color: '#F59E0B' },
  { cx: '-18px', cy: '-48px', color: '#3B82F6' },
  { cx: '18px', cy: '-46px', color: '#EC4899' },
  { cx: '-44px', cy: '-18px', color: '#8B5CF6' },
  { cx: '44px', cy: '-16px', color: '#22D3EE' },
  { cx: '0px', cy: '-52px', color: '#F97316' },
  { cx: '-26px', cy: '14px', color: '#10B981' },
  { cx: '28px', cy: '16px', color: '#FACC15' },
];

function useCountUp(targetValue, duration = 550) {
  const numericTarget = Number(targetValue) || 0;
  const [display, setDisplay] = useState(numericTarget);
  const prevRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      setDisplay(numericTarget);
      prevRef.current = numericTarget;
      return undefined;
    }

    const startVal = prevRef.current;
    const diff = numericTarget - startVal;
    if (Math.abs(diff) < 0.01) {
      setDisplay(numericTarget);
      return undefined;
    }
    let startTs = null;
    let rafId = null;

    const tick = (ts) => {
      if (startTs === null) startTs = ts;
      const elapsed = ts - startTs;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - (1 - t) * (1 - t);
      setDisplay(startVal + diff * eased);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        prevRef.current = numericTarget;
        setDisplay(numericTarget);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [numericTarget, duration]);

  return display;
}

function OrbitIcon({ id }) {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: 'w-5 h-5 sm:w-[22px] sm:h-[22px]',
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
      className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.15]"
      aria-hidden="true"
    >
      <g stroke="var(--accent)" strokeWidth="0.9" fill="none">
        <polyline points="24,42 96,18 64,132 24,42" />
        <polyline points="96,18 190,68 145,148 64,132" />
        <polyline points="38,340 118,290 165,375 38,340" />
        <polyline points="118,290 220,328 285,395" />
        <polyline points="620,38 710,92 670,185 785,140" />
        <polyline points="980,45 1085,22 1140,108 1045,148 980,45" />
        <polyline points="860,340 945,275 1035,332 1165,288 1120,388 1035,332" />
        <polyline points="645,355 742,315 805,382 645,355" />
      </g>
      <g fill="var(--text)">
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
      </g>
    </svg>
  );
}

function ThemeHeroDecor({ themeKey }) {
  if (themeKey === 'devotion') {
    return (
      <svg
        viewBox="0 0 400 400"
        className="pointer-events-none absolute -right-12 -top-10 w-[420px] h-[420px] opacity-[0.04]"
        aria-hidden="true"
      >
        <g stroke="#7F1D1D" strokeWidth="1.5" fill="none">
          <circle cx="200" cy="200" r="170" />
          <circle cx="200" cy="200" r="135" strokeDasharray="6 6" />
          <circle cx="200" cy="200" r="100" />
          <circle cx="200" cy="200" r="65" />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 200 200)`}>
              <path d="M200 30 Q220 95 200 135 Q180 95 200 30 Z" />
            </g>
          ))}
        </g>
      </svg>
    );
  }
  if (themeKey === 'anime') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {SAKURA_PETALS.map((p, idx) => (
          <span
            key={`petal-${idx}`}
            className="sakura-petal absolute top-0 rounded-tl-full rounded-br-full"
            style={{
              left: p.left,
              width: `${p.size}px`,
              height: `${Math.round(p.size * 0.72)}px`,
              backgroundColor: 'rgba(244, 114, 182, 0.35)',
              animationDelay: p.delay,
              animationDuration: p.duration,
            }}
          />
        ))}
      </div>
    );
  }
  if (themeKey === 'ocean') {
    return (
      <svg
        viewBox="0 0 1200 120"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0 left-0 right-0 w-full h-16 opacity-20"
        aria-hidden="true"
      >
        <path
          d="M0,64 C240,120 480,10 720,64 C960,118 1080,40 1200,72 L1200,120 L0,120 Z"
          fill="var(--accent)"
        />
      </svg>
    );
  }
  if (themeKey === 'lavender') {
    return (
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.10]"
        aria-hidden="true"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--accent) 1px, transparent 1px), linear-gradient(to bottom, var(--accent) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
    );
  }
  return null;
}

export default function StaffDashboard({
  activeBranch = 'Vijayawada',
  role = 'staff',
  currentUser = '',
  loginUsername = '',
  transactions = [],
  billingTransactions = [],
  cardToCardPayments = [],
  monthlyStats = null,
  pendingTransactionsCount = 0,
  canAccessBilling = false,
  themeKey = 'classic',
  onChangeTheme,
  onNavigate,
  onOrbitNavigate,
  onReload,
}) {
  const todayStr = useMemo(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  }, []);
  const currentMonth = useMemo(() => todayStr.slice(0, 7), [todayStr]);

  const greetingText = useMemo(() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const [widgetsLoading, setWidgetsLoading] = useState(true);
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
  const [hoveredOrbitId, setHoveredOrbitId] = useState(null);
  const [quickAttBusy, setQuickAttBusy] = useState(false);
  const [quickAttNotice, setQuickAttNotice] = useState({ type: '', text: '' });
  const [confettiShownIds, setConfettiShownIds] = useState({});

  const loadWidgets = useCallback(async () => {
    setWidgetsLoading(true);
    try {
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
    } finally {
      setWidgetsLoading(false);
    }
  }, [currentMonth, activeBranch]);

  useEffect(() => {
    loadWidgets();
  }, [loadWidgets]);

  const myTodayStats = useMemo(() => {
    const clean = (currentUser || '').trim().toLowerCase();
    const cleanLogin = (loginUsername || '').trim().toLowerCase();
    const matchName = (raw) => {
      const owner = String(raw || '').trim().toLowerCase();
      return !clean || owner === clean || owner === cleanLogin;
    };
    const todaySwipes = (transactions || []).filter((t) => {
      if (String(t.date || '').slice(0, 10) !== todayStr) return false;
      return matchName(t.client_name);
    });
    const todayC2C = (cardToCardPayments || []).filter((c) => {
      if (String(c.date || '').slice(0, 10) !== todayStr) return false;
      return matchName(c.staff_name);
    });
    const todayBills = (billingTransactions || []).filter((b) => {
      if (String(b.date || '').slice(0, 10) !== todayStr) return false;
      return matchName(b.employee_name);
    });
    const swipeVol = todaySwipes.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const c2cVol = todayC2C.reduce((acc, c) => acc + (Number(c.principal_amount) || 0), 0);
    const billVol = todayBills.reduce((acc, b) => {
      const v = Number(b.total_swipe_amount || 0) > 0 ? Number(b.total_swipe_amount) : Number(b.total_bill_amount || 0);
      return acc + v;
    }, 0);
    const totalEntries = todaySwipes.length + todayC2C.length + todayBills.length;
    return {
      swipeCount: todaySwipes.length,
      c2cCount: todayC2C.length,
      billCount: todayBills.length,
      totalEntries,
      swipeVol,
      c2cVol,
      billVol,
      totalVol: swipeVol + c2cVol + billVol,
    };
  }, [transactions, cardToCardPayments, billingTransactions, currentUser, loginUsername, todayStr]);

  const effectiveMonthlyStats = useMemo(() => {
    if (monthlyStats && typeof monthlyStats.totalVol === 'number') {
      return monthlyStats;
    }
    return {
      totalVol: myTodayStats.totalVol,
      swipeVol: myTodayStats.swipeVol,
      c2cVol: myTodayStats.c2cVol,
      billVol: myTodayStats.billVol,
      totalCount: myTodayStats.totalEntries,
    };
  }, [monthlyStats, myTodayStats]);

  const animTodayVol = useCountUp(myTodayStats.totalVol);
  const animMonthlyVol = useCountUp(effectiveMonthlyStats.totalVol);
  const animEntries = useCountUp(myTodayStats.totalEntries);
  const animPending = useCountUp(pendingTransactionsCount);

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

  const activeTargets = useMemo(() => {
    return Array.isArray(targetData.targets) ? targetData.targets : [];
  }, [targetData]);

  // Trigger celebratory confetti once for any newly achieved 100% target
  useEffect(() => {
    if (activeTargets.length === 0) return;
    activeTargets.forEach((card) => {
      const id = card?.target?.id;
      const pct = Number(card?.progress?.progress_percent || 0);
      if (id && pct >= 100 && !confettiShownIds[id]) {
        setConfettiShownIds((prev) => ({ ...prev, [id]: true }));
      }
    });
  }, [activeTargets, confettiShownIds]);

  const orbitNodes = useMemo(() => {
    const items = [
      {
        id: 'transactions',
        label: 'Credit Swipe',
        desc: `Credit Swipe — ${myTodayStats.swipeCount} today`,
        badge: null,
      },
      {
        id: 'card-to-card',
        label: 'Card to Card',
        desc: `Card to Card — ${myTodayStats.c2cCount} today`,
        badge: null,
      },
      ...(canAccessBilling
        ? [
            {
              id: 'billing',
              label: 'Bill Pay',
              desc: `Bill Pay — ${myTodayStats.billCount} today`,
              badge: null,
            },
          ]
        : []),
      {
        id: 'qr',
        label: 'QR Collect',
        desc: 'Central QR Inflow & Payouts',
        badge: null,
      },
      {
        id: 'cash',
        label: 'Cash',
        desc: 'Branch Cash Drawer Ledger',
        badge: null,
      },
      {
        id: 'pending',
        label: 'Pending',
        desc: `Pending – ${pendingTransactionsCount} ${pendingTransactionsCount === 1 ? 'item' : 'items'}`,
        badge: pendingTransactionsCount > 0 ? String(pendingTransactionsCount) : null,
        badgeTone: 'warning',
      },
      {
        id: 'attendance',
        label: 'Attendance',
        desc: attendanceStats.todayRecord
          ? `Attendance – ${attendanceStats.todayRecord.status}`
          : 'Attendance – Not marked today',
        badge: attendanceStats.todayRecord ? '✓' : '!',
        badgeTone: attendanceStats.todayRecord ? 'success' : 'warning',
      },
      {
        id: 'targets-performance',
        label: 'Targets',
        desc: `Targets – ${activeTargets.length} active`,
        badge: activeTargets.length > 0 ? String(activeTargets.length) : null,
        badgeTone: 'primary',
      },
    ];
    return items.map((item, idx) => ({
      ...item,
      angle: -90 + (360 / items.length) * idx,
    }));
  }, [canAccessBilling, myTodayStats, pendingTransactionsCount, attendanceStats.todayRecord, activeTargets.length]);

  const hoveredOrbitNode = useMemo(
    () => orbitNodes.find((n) => n.id === hoveredOrbitId) || null,
    [orbitNodes, hoveredOrbitId]
  );

  const handleOrbitClick = (tabId) => {
    if (typeof onOrbitNavigate === 'function') {
      onOrbitNavigate(tabId);
    } else if (typeof onNavigate === 'function') {
      onNavigate(tabId);
    }
  };

  const navGo = (tabId) => {
    if (typeof onNavigate === 'function') onNavigate(tabId);
  };

  const handleQuickAttendanceTile = async (statusVal) => {
    if (attendanceStats.todayRecord) {
      navGo('attendance');
      return;
    }
    if (statusVal === 'ABSENT') {
      setQuickAttNotice({
        type: 'info',
        text: 'Self check-in only supports Present or Half Day. Missed days are automatically marked Absent at day end.',
      });
      return;
    }
    setQuickAttBusy(true);
    setQuickAttNotice({ type: '', text: '' });
    try {
      const formData = new FormData();
      formData.append('device_id', getDeviceId());
      formData.append('status', statusVal);
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              formData.append('latitude', String(pos.coords.latitude));
              formData.append('longitude', String(pos.coords.longitude));
              resolve();
            },
            () => resolve(),
            { timeout: 3500 }
          );
        });
      }
      await selfCheckInAttendance(formData);
      setQuickAttNotice({
        type: 'success',
        text: `✓ Marked ${statusVal === 'HALF_DAY' ? 'Half Day' : 'Present'} for today!`,
      });
      await loadWidgets();
      if (onReload) await onReload();
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Open Attendance page to complete GPS / Selfie verification.';
      setQuickAttNotice({ type: 'error', text: msg });
    } finally {
      setQuickAttBusy(false);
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

  const entryPct = Math.min(100, Math.round((myTodayStats.totalEntries / DAILY_ENTRY_LIMIT) * 100));

  return (
    <div className="space-y-6">
      {/* HERO SECTION */}
      <section
        className="rounded-[24px] p-6 sm:p-8 lg:p-12 shadow-2xl relative overflow-hidden border theme-surface"
        style={{
          background: 'var(--hero-bg)',
          borderColor: 'var(--border)',
          color: 'var(--text)',
          boxShadow: '0 20px 50px -15px var(--glow)',
        }}
      >
        {/* Radial glow behind orbit */}
        <div
          className="pointer-events-none absolute -right-12 top-1/2 -translate-y-1/2 w-[420px] h-[420px] rounded-full blur-3xl opacity-45"
          style={{ background: 'radial-gradient(circle, var(--glow) 0%, transparent 70%)' }}
          aria-hidden="true"
        />
        <ConstellationBackdrop />
        <ThemeHeroDecor themeKey={themeKey} />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5 z-10">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="px-3 py-1 rounded-full text-[11px] font-bold border backdrop-blur-xs"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                {activeBranch} Branch &bull; {role === 'team_lead' ? 'Team Lead' : 'Staff Hub'}
              </span>
            </div>

            <div>
              <h2
                className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight"
                style={{ color: 'var(--text)' }}
              >
                {greetingText}, {currentUser || 'Team Member'} 👋
              </h2>
              <p className="text-xs sm:text-sm mt-2 max-w-xl" style={{ color: 'var(--text-muted)' }}>
                Launch any workflow from the orbit, or track your targets and attendance below.
              </p>
            </div>

            {/* Hero Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleOrbitClick('transactions')}
                className="px-5 py-2.5 rounded-full text-xs font-extrabold transition duration-200 hover:-translate-y-0.5 cursor-pointer focus:outline-none focus-visible:ring-2"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--primary-contrast)',
                  boxShadow: '0 8px 24px -4px var(--glow)',
                }}
              >
                Credit Swipe &rarr;
              </button>
              <button
                type="button"
                onClick={() => handleOrbitClick('card-to-card')}
                className="px-4 py-2.5 rounded-full text-xs font-extrabold border transition duration-200 hover:-translate-y-0.5 cursor-pointer focus:outline-none focus-visible:ring-2"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                Card to Card (C2C)
              </button>
              <button
                type="button"
                onClick={() => setShowThemeStoreModal(true)}
                className="px-4 py-2.5 rounded-full text-xs font-extrabold border transition duration-200 hover:-translate-y-0.5 cursor-pointer focus:outline-none focus-visible:ring-2"
                style={{
                  backgroundColor: 'transparent',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                Theme Store
              </button>
              <button
                type="button"
                onClick={() => navGo('games')}
                className="px-4 py-2.5 rounded-full text-xs font-extrabold border transition duration-200 hover:-translate-y-0.5 cursor-pointer focus:outline-none focus-visible:ring-2"
                style={{
                  backgroundColor: 'transparent',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                🎮 Brain Games
              </button>
            </div>

            {/* 4 Glass Stat Cards (Today Volume, Monthly Volume, Entries/Limit, Pending Items) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {/* Today's Volume */}
              <div
                className="fc-stagger-card rounded-2xl p-3.5 border backdrop-blur-md transition"
                style={{
                  animationDelay: '0ms',
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black shrink-0"
                    style={{ backgroundColor: 'var(--primary-soft)', color: 'var(--primary)' }}
                    aria-hidden="true"
                  >
                    ₹
                  </span>
                  <span className="text-[11px] uppercase tracking-wider font-bold" style={{ color: 'var(--text-muted)' }}>
                    Today&apos;s Volume
                  </span>
                </div>
                <div className="mt-2 text-lg sm:text-xl font-black tabular-nums" style={{ color: 'var(--text)' }}>
                  {formatINR(animTodayVol)}
                </div>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {myTodayStats.totalVol > 0
                    ? `Swipes + C2C${myTodayStats.billVol > 0 ? ' + Bills' : ''}`
                    : 'No entries yet today'}
                </p>
              </div>

              {/* Monthly Volume (Required for Employees & Team Leads) */}
              <div
                className="fc-stagger-card rounded-2xl p-3.5 border backdrop-blur-md transition"
                style={{
                  animationDelay: '60ms',
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black shrink-0"
                    style={{ backgroundColor: 'var(--primary-soft)', color: 'var(--accent)' }}
                    aria-hidden="true"
                  >
                    📅
                  </span>
                  <span className="text-[11px] uppercase tracking-wider font-bold" style={{ color: 'var(--text-muted)' }}>
                    Monthly Volume ({currentMonth})
                  </span>
                </div>
                <div className="mt-2 text-lg sm:text-xl font-black tabular-nums" style={{ color: 'var(--text)' }}>
                  {formatINR(animMonthlyVol)}
                </div>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {effectiveMonthlyStats.totalVol > 0
                    ? `${effectiveMonthlyStats.totalCount || 0} entries this month`
                    : 'No entries yet this month'}
                </p>
              </div>

              {/* Entries / Limit */}
              <div
                className="fc-stagger-card rounded-2xl p-3.5 border backdrop-blur-md transition"
                style={{
                  animationDelay: '120ms',
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black shrink-0"
                    style={{ backgroundColor: 'var(--primary-soft)', color: 'var(--primary)' }}
                    aria-hidden="true"
                  >
                    ☰
                  </span>
                  <span className="text-[11px] uppercase tracking-wider font-bold" style={{ color: 'var(--text-muted)' }}>
                    Entries / Limit
                  </span>
                </div>
                <div className="mt-2 text-lg sm:text-xl font-black tabular-nums" style={{ color: 'var(--text)' }}>
                  {Math.round(animEntries)} / {DAILY_ENTRY_LIMIT}
                </div>
                <div className="w-full h-1.5 rounded-full overflow-hidden mt-1.5" style={{ backgroundColor: 'var(--primary-soft)' }}>
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${entryPct}%`, backgroundColor: 'var(--primary)' }}
                  />
                </div>
                <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                  {myTodayStats.totalEntries > 0
                    ? `${myTodayStats.swipeCount} Swipes • ${myTodayStats.c2cCount} C2C`
                    : 'No entries yet today'}
                </p>
              </div>

              {/* Pending Items */}
              <button
                type="button"
                onClick={() => {
                  if (pendingTransactionsCount > 0) handleOrbitClick('pending');
                }}
                className={`fc-stagger-card rounded-2xl p-3.5 border backdrop-blur-md text-left transition ${
                  pendingTransactionsCount > 0 ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'
                }`}
                style={{
                  animationDelay: '180ms',
                  backgroundColor: 'var(--surface-2)',
                  borderColor: pendingTransactionsCount > 0 ? 'var(--warning)' : 'var(--border)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black shrink-0"
                      style={{
                        backgroundColor: pendingTransactionsCount > 0 ? 'var(--warning-soft)' : 'var(--primary-soft)',
                        color: pendingTransactionsCount > 0 ? 'var(--warning)' : 'var(--primary)',
                      }}
                      aria-hidden="true"
                    >
                      ⏳
                    </span>
                    <span className="text-[11px] uppercase tracking-wider font-bold" style={{ color: 'var(--text-muted)' }}>
                      Pending Items
                    </span>
                  </div>
                  {pendingTransactionsCount > 0 && (
                    <span
                      className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
                      style={{ backgroundColor: 'var(--warning)' }}
                      aria-label="Pending items alert"
                    />
                  )}
                </div>
                <div className="mt-2 text-lg sm:text-xl font-black tabular-nums" style={{ color: 'var(--text)' }}>
                  {Math.round(animPending)}
                </div>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {pendingTransactionsCount > 0 ? 'Click to review pending items →' : 'No pending items right now'}
                </p>
              </button>
            </div>
          </div>

          {/* FAST CASH ORBIT LAUNCHER */}
          <div className="lg:col-span-6 flex flex-col items-center justify-center">
            {/* Mobile (<640px) 2x4 Grid Launcher */}
            <div className="sm:hidden w-full space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span
                    className="w-8 h-8 rounded-full flex items-center justify-center font-black text-xs border-2"
                    style={{ backgroundColor: 'var(--core-bg)', color: 'var(--core-fg)', borderColor: 'var(--core-ring)' }}
                  >
                    FC
                  </span>
                  <span className="text-xs font-extrabold" style={{ color: 'var(--text)' }}>
                    Fast Cash Launcher
                  </span>
                </div>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold border"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--success)' }}
                >
                  ✓ All Data in FC
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {orbitNodes.map((node) => (
                  <button
                    key={`mob-${node.id}`}
                    type="button"
                    onClick={() => handleOrbitClick(node.id)}
                    className="relative flex items-center gap-2.5 p-3 rounded-[18px] border text-left cursor-pointer transition active:scale-95"
                    style={{
                      backgroundColor: 'var(--icon-tile-bg)',
                      color: 'var(--icon-tile-fg)',
                      borderColor: 'var(--border)',
                    }}
                  >
                    <OrbitIcon id={node.id} />
                    <span className="text-xs font-bold truncate">{node.label}</span>
                    {node.badge && (
                      <span
                        className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-black"
                        style={{
                          backgroundColor: node.badgeTone === 'success' ? 'var(--success)' : 'var(--warning)',
                          color: '#111827',
                        }}
                      >
                        {node.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Tablet & Desktop Animated Orbit */}
            <div
              data-testid="staff-eclipse-orbit"
              className={`orbit-stage hidden sm:flex relative w-[400px] h-[400px] items-center justify-center select-none ${
                hoveredOrbitId ? 'orbit-paused' : ''
              }`}
            >
              <div
                className="absolute inset-4 rounded-full border pointer-events-none"
                style={{
                  borderColor: 'var(--orbit-line)',
                  boxShadow: '0 0 60px var(--glow)',
                }}
              />
              <div
                className="absolute inset-x-3 inset-y-24 rounded-full border pointer-events-none"
                style={{
                  borderColor: 'var(--orbit-line)',
                  transform: 'rotate(-14deg)',
                }}
              />

              <div className="orbit-wheel absolute inset-0">
                <div
                  className="absolute inset-[52px] rounded-full border pointer-events-none"
                  style={{
                    borderColor: 'var(--orbit-line)',
                    boxShadow: 'inset 0 0 24px var(--glow), 0 0 24px var(--glow)',
                  }}
                />
                <div
                  className="absolute inset-[98px] rounded-full border border-dashed pointer-events-none"
                  style={{
                    borderColor: 'var(--orbit-line)',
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
                      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
                    </marker>
                  </defs>
                  {orbitNodes.map((node, idx) => {
                    const isHovered = hoveredOrbitId === node.id;
                    return (
                      <g key={`arrow-${node.id}`} transform={`rotate(${node.angle} 200 200)`}>
                        <line
                          x1="312"
                          y1="200"
                          x2="262"
                          y2="200"
                          stroke={isHovered ? 'var(--accent)' : 'var(--orbit-line)'}
                          strokeWidth={isHovered ? '2.2' : '1.1'}
                          strokeOpacity={isHovered ? '0.95' : '0.6'}
                          strokeDasharray="3 4"
                        />
                        <g
                          className="orbit-arrow-inflow"
                          style={{ animationDelay: `${(idx * 0.24).toFixed(2)}s` }}
                        >
                          <line
                            x1="316"
                            y1="200"
                            x2="294"
                            y2="200"
                            stroke="var(--accent)"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            markerEnd="url(#fcInwardArrow)"
                            className="orbit-arrow-flow"
                          />
                        </g>
                      </g>
                    );
                  })}
                  <polygon points="338,162 348,154 345,168" fill="var(--accent)" fillOpacity="0.9" />
                </svg>

                {orbitNodes.map((node) => {
                  const rad = (node.angle * Math.PI) / 180;
                  const r = 142;
                  const x = Math.cos(rad) * r;
                  const y = Math.sin(rad) * r;
                  const isHovered = hoveredOrbitId === node.id;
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
                          onMouseEnter={() => setHoveredOrbitId(node.id)}
                          onMouseLeave={() => setHoveredOrbitId(null)}
                          onFocus={() => setHoveredOrbitId(node.id)}
                          onBlur={() => setHoveredOrbitId(null)}
                          className="group relative flex flex-col items-center justify-center cursor-pointer focus:outline-none"
                          title={node.desc}
                        >
                          <span
                            className="relative w-14 h-14 rounded-[18px] border flex items-center justify-center transition duration-200"
                            style={{
                              backgroundColor: 'var(--icon-tile-bg)',
                              color: 'var(--icon-tile-fg)',
                              borderColor: isHovered ? 'var(--accent)' : 'var(--border)',
                              transform: isHovered ? 'scale(1.1)' : 'scale(1)',
                              boxShadow: isHovered
                                ? '0 0 24px var(--glow), 0 10px 22px rgba(0,0,0,0.2)'
                                : '0 8px 20px rgba(0,0,0,0.14)',
                            }}
                          >
                            <OrbitIcon id={node.id} />
                            {node.badge && (
                              <span
                                className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[9px] font-black flex items-center justify-center border"
                                style={{
                                  backgroundColor:
                                    node.badgeTone === 'success'
                                      ? 'var(--success)'
                                      : node.badgeTone === 'primary'
                                        ? 'var(--primary)'
                                        : 'var(--warning)',
                                  color: node.badgeTone === 'primary' ? 'var(--primary-contrast)' : '#111827',
                                  borderColor: 'var(--surface)',
                                }}
                              >
                                {node.badge}
                              </span>
                            )}
                          </span>
                          <span
                            className="mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide whitespace-nowrap border shadow-xs"
                            style={{
                              backgroundColor: 'var(--surface)',
                              color: 'var(--text)',
                              borderColor: isHovered ? 'var(--accent)' : 'var(--border)',
                            }}
                          >
                            {node.label}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* FC Core + "All Data in FC" placed cleanly below core */}
              <div className="relative z-30 flex flex-col items-center justify-center pointer-events-none">
                <div
                  className="orbit-core-breathe w-28 h-28 rounded-full flex flex-col items-center justify-center border-[5px]"
                  style={{
                    backgroundColor: 'var(--core-bg)',
                    color: 'var(--core-fg)',
                    borderColor: 'var(--core-ring)',
                    boxShadow: '0 0 34px var(--glow), inset 0 0 18px rgba(255,255,255,0.08)',
                  }}
                >
                  <span className="text-3xl font-black tracking-tight leading-none">FC</span>
                  <span className="text-[8px] font-extrabold uppercase tracking-widest opacity-85 mt-1">
                    Fast Cash
                  </span>
                </div>
                <span
                  className="mt-2 px-2.5 py-0.5 rounded-full text-[9px] font-bold border shadow-md backdrop-blur-xs"
                  style={{
                    backgroundColor: 'var(--surface)',
                    color: 'var(--success)',
                    borderColor: 'var(--border)',
                  }}
                >
                  &#10003; All Data in FC
                </span>
              </div>

              {/* Hover description tooltip pill */}
              {hoveredOrbitNode && (
                <div
                  className="absolute -bottom-2 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-full text-[11px] font-bold border shadow-lg whitespace-nowrap pointer-events-none"
                  style={{
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                    borderColor: 'var(--accent)',
                  }}
                >
                  {hoveredOrbitNode.desc}
                </div>
              )}
            </div>

            <p className="hidden sm:block text-[11px] font-medium text-center mt-2" style={{ color: 'var(--text-muted)' }}>
              Orbit revolves around Fast Cash (hover to pause). Click any page to launch cleanly &amp; auto-hide the sidebar.
            </p>
          </div>
        </div>
      </section>

      {/* LOWER WIDGET GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* TARGET TO BE ACHIEVED (No horizontal bar, circular ring + full wrapping title + confetti on 100%) */}
        <div
          className="fc-stagger-card rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-4 theme-card"
          style={{
            animationDelay: '120ms',
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            boxShadow: '0 8px 28px -8px var(--glow)',
          }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
              <h3 className="text-sm font-extrabold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text)' }}>
                <span>🎯</span>
                <span>Target To Be Achieved</span>
              </h3>
              <span
                className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border tabular-nums shrink-0"
                style={{
                  backgroundColor: 'var(--primary-soft)',
                  color: 'var(--text)',
                  borderColor: 'var(--border)',
                }}
              >
                {activeTargets.length} Active
              </span>
            </div>

            {widgetsLoading ? (
              <div className="space-y-3" aria-label="Loading targets">
                <div className="h-5 w-2/3 rounded-lg fc-skeleton" />
                <div className="h-20 w-full rounded-xl fc-skeleton" />
              </div>
            ) : activeTargets.length > 0 ? (
              <div className="space-y-3">
                {activeTargets.map((card, tIdx) => {
                  const tgt = card.target || {};
                  const prog = card.progress || {};
                  const pct = Number(prog.progress_percent || 0);
                  const achieved = Number(prog.current_value || 0);
                  const goal = Number(prog.target_value || 0);
                  const remaining = Math.max(0, goal - achieved);
                  const isAchieved = Boolean(prog.target_achieved) || pct >= 100;
                  const ringColor = isAchieved
                    ? 'var(--success)'
                    : pct < 25
                      ? 'var(--warning)'
                      : 'var(--primary)';
                  const isTxCount = tgt.metric_type === 'TX_COUNT';
                  const fullTitle = tgt.title || 'Monthly Target';

                  return (
                    <div
                      key={tgt.id || tIdx}
                      className="relative rounded-xl border p-3.5 space-y-3"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: isAchieved ? 'var(--success)' : 'var(--border)',
                      }}
                    >
                      {/* Confetti burst once when 100% achieved */}
                      {isAchieved && tgt.id && confettiShownIds[tgt.id] && (
                        <div className="pointer-events-none absolute right-8 top-6" aria-hidden="true">
                          {CONFETTI_DOTS.map((d, cIdx) => (
                            <span
                              key={`conf-${cIdx}`}
                              className="fc-confetti-dot absolute w-2 h-2 rounded-full"
                              style={{
                                backgroundColor: d.color,
                                '--cx': d.cx,
                                '--cy': d.cy,
                              }}
                            />
                          ))}
                        </div>
                      )}

                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h4
                            title={fullTitle}
                            className="text-sm font-extrabold break-words leading-snug"
                            style={{ color: 'var(--text)' }}
                          >
                            {fullTitle}
                          </h4>
                          <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            {tgt.period_type || 'MONTHLY'} &bull;{' '}
                            {isTxCount ? 'Transaction Count' : tgt.metric_type === 'PROFIT' ? 'Profit' : 'Volume'}
                          </span>
                        </div>

                        {/* Circular Ring Badge (instead of discouraging horizontal bar) */}
                        <div className="relative w-12 h-12 shrink-0 flex items-center justify-center" title={`${pct}% completed`}>
                          <svg className="w-12 h-12 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                            <circle
                              cx="22"
                              cy="22"
                              r="18"
                              fill="none"
                              stroke="var(--primary-soft)"
                              strokeWidth="4.5"
                            />
                            <circle
                              cx="22"
                              cy="22"
                              r="18"
                              fill="none"
                              stroke={ringColor}
                              strokeWidth="4.5"
                              strokeLinecap="round"
                              strokeDasharray={`${Math.min(100, pct) * 1.131} 113.1`}
                            />
                          </svg>
                          <span
                            className="absolute text-[10px] font-black tabular-nums"
                            style={{ color: ringColor }}
                          >
                            {isAchieved ? '100%' : `${Math.round(pct)}%`}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="rounded-xl border p-2.5" style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}>
                          <span className="text-[10px] font-bold uppercase block" style={{ color: 'var(--text-muted)' }}>
                            Achieved
                          </span>
                          <span className="font-black tabular-nums block mt-0.5" style={{ color: 'var(--text)' }}>
                            {isTxCount ? `${achieved} txns` : formatINR(achieved)}
                          </span>
                        </div>
                        <div className="rounded-xl border p-2.5" style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}>
                          <span className="text-[10px] font-bold uppercase block" style={{ color: 'var(--text-muted)' }}>
                            Target Goal
                          </span>
                          <span className="font-black tabular-nums block mt-0.5" style={{ color: 'var(--primary)' }}>
                            {isTxCount ? `${goal} txns` : formatINR(goal)}
                          </span>
                        </div>
                        <div className="rounded-xl border p-2.5" style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}>
                          <span className="text-[10px] font-bold uppercase block" style={{ color: 'var(--text-muted)' }}>
                            Remaining
                          </span>
                          <span className="font-black tabular-nums block mt-0.5" style={{ color: ringColor }}>
                            {isTxCount ? `${remaining} txns` : formatINR(remaining)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                        <span
                          className="px-2 py-0.5 rounded border tabular-nums"
                          style={{ backgroundColor: 'var(--primary-soft)', color: 'var(--text)', borderColor: 'var(--border)' }}
                        >
                          Swipes: {formatINR(prog.swipe_volume || 0)}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded border tabular-nums"
                          style={{ backgroundColor: 'var(--primary-soft)', color: 'var(--text)', borderColor: 'var(--border)' }}
                        >
                          C2C: {formatINR(prog.c2c_volume || 0)}
                        </span>
                        {Number(prog.bill_volume || 0) > 0 && (
                          <span
                            className="px-2 py-0.5 rounded border tabular-nums"
                            style={{ backgroundColor: 'var(--primary-soft)', color: 'var(--text)', borderColor: 'var(--border)' }}
                          >
                            Bills: {formatINR(prog.bill_volume || 0)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs py-3 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                No active target assigned right now. Keep logging Swipes &amp; Card-to-Card entries!
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t text-xs" style={{ borderColor: 'var(--border)' }}>
            <span
              className="font-bold border px-2.5 py-1 rounded-lg tabular-nums"
              style={{
                backgroundColor: 'var(--success-soft)',
                color: 'var(--success)',
                borderColor: 'var(--border)',
              }}
            >
              Earned Bonus: {formatINR(targetData.total_earned_bonus || 0)}
            </span>
            <button
              type="button"
              onClick={() => navGo('targets-performance')}
              className="font-extrabold hover:underline cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              View Targets &rarr;
            </button>
          </div>
        </div>

        {/* MY ATTENDANCE CARD */}
        <div
          className="fc-stagger-card rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-4 theme-card"
          style={{
            animationDelay: '180ms',
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            boxShadow: '0 8px 28px -8px var(--glow)',
          }}
        >
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
              <h3 className="text-sm font-extrabold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text)' }}>
                <span>🗓️</span>
                <span>My Attendance</span>
              </h3>
              {widgetsLoading ? (
                <span className="h-5 w-24 rounded-full fc-skeleton" />
              ) : (
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                    attendanceStats.todayRecord ? '' : 'animate-pulse'
                  }`}
                  style={
                    attendanceStats.todayRecord
                      ? {
                          backgroundColor:
                            attendanceStats.todayRecord.status === 'ABSENT'
                              ? 'var(--danger-soft)'
                              : attendanceStats.todayRecord.status === 'HALF_DAY'
                                ? 'var(--warning-soft)'
                                : 'var(--success-soft)',
                          color:
                            attendanceStats.todayRecord.status === 'ABSENT'
                              ? 'var(--danger)'
                              : attendanceStats.todayRecord.status === 'HALF_DAY'
                                ? 'var(--warning)'
                                : 'var(--success)',
                          borderColor: 'var(--border)',
                        }
                      : {
                          backgroundColor: 'var(--warning-soft)',
                          color: 'var(--warning)',
                          borderColor: 'var(--warning)',
                        }
                  }
                >
                  {attendanceStats.todayRecord ? attendanceStats.todayRecord.status : 'Not Marked Today'}
                </span>
              )}
            </div>

            {/* Present / Half Day / Absent selectable status tiles */}
            <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
              {[
                {
                  key: 'PRESENT',
                  label: 'Present',
                  icon: '✓',
                  count: attendanceStats.present,
                  color: 'var(--success)',
                  soft: 'var(--success-soft)',
                },
                {
                  key: 'HALF_DAY',
                  label: 'Half Day',
                  icon: '◐',
                  count: attendanceStats.halfDay,
                  color: 'var(--warning)',
                  soft: 'var(--warning-soft)',
                },
                {
                  key: 'ABSENT',
                  label: 'Absent',
                  icon: '✕',
                  count: attendanceStats.absent,
                  color: 'var(--danger)',
                  soft: 'var(--danger-soft)',
                },
              ].map((tile) => {
                const isSelectedToday =
                  String(attendanceStats.todayRecord?.status || '').toUpperCase() === tile.key;
                return (
                  <button
                    key={tile.key}
                    type="button"
                    disabled={quickAttBusy}
                    onClick={() => handleQuickAttendanceTile(tile.key)}
                    title={
                      attendanceStats.todayRecord
                        ? `Today is marked ${attendanceStats.todayRecord.status} — click to open Attendance`
                        : `Mark today as ${tile.label}`
                    }
                    className="relative rounded-2xl p-3 border text-center transition cursor-pointer hover:-translate-y-0.5 disabled:opacity-60"
                    style={
                      isSelectedToday
                        ? {
                            backgroundColor: tile.color,
                            borderColor: tile.color,
                            color: '#FFFFFF',
                            boxShadow: '0 8px 20px -6px var(--glow)',
                          }
                        : {
                            backgroundColor: tile.soft,
                            borderColor: 'var(--border)',
                            color: tile.color,
                          }
                    }
                  >
                    <div className="flex items-center justify-center gap-1 font-extrabold text-[11px] uppercase">
                      <span aria-hidden="true">{tile.icon}</span>
                      <span>{tile.label}</span>
                      {isSelectedToday && <span aria-label="Selected today">✓</span>}
                    </div>
                    <span className="text-xl font-black tabular-nums mt-1 block">
                      {tile.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {quickAttNotice.text && (
              <div
                className="text-[11px] font-semibold rounded-xl px-3 py-2 border flex items-center justify-between gap-2"
                style={{
                  backgroundColor:
                    quickAttNotice.type === 'success'
                      ? 'var(--success-soft)'
                      : quickAttNotice.type === 'error'
                        ? 'var(--danger-soft)'
                        : 'var(--warning-soft)',
                  color:
                    quickAttNotice.type === 'success'
                      ? 'var(--success)'
                      : quickAttNotice.type === 'error'
                        ? 'var(--danger)'
                        : 'var(--warning)',
                  borderColor: 'var(--border)',
                }}
              >
                <span>{quickAttNotice.text}</span>
                {quickAttNotice.type === 'error' && (
                  <button
                    type="button"
                    onClick={() => navGo('attendance')}
                    className="underline font-bold shrink-0 cursor-pointer"
                  >
                    Verify Here
                  </button>
                )}
              </div>
            )}

            {attendanceStats.todayRecord?.check_in_time && (
              <div
                className="text-xs font-semibold border rounded-xl px-3 py-2 tabular-nums"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                In: {formatTimestampIST(attendanceStats.todayRecord.check_in_time, { timeOnly: true })}
                {attendanceStats.todayRecord.check_out_time
                  ? ` • Out: ${formatTimestampIST(attendanceStats.todayRecord.check_out_time, { timeOnly: true })}`
                  : ' • Active Shift'}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t text-xs" style={{ borderColor: 'var(--border)' }}>
            <span className="font-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {currentMonth} ({attendanceStats.totalDays} logs)
            </span>
            <button
              type="button"
              onClick={() => navGo('attendance')}
              className="font-extrabold hover:underline cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              Open Attendance &rarr;
            </button>
          </div>
        </div>

        {/* TEAM COMMS POP-UP */}
        <div
          className="fc-stagger-card rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-4 theme-card"
          style={{
            animationDelay: '240ms',
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            boxShadow: '0 8px 28px -8px var(--glow)',
          }}
        >
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
              <h3 className="text-sm font-extrabold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text)' }}>
                <span>💬</span>
                <span>Team Comms Pop-Up</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCommsPopup(true)}
                className="text-[11px] font-bold px-2.5 py-1 rounded-lg cursor-pointer shrink-0 shadow-xs transition hover:-translate-y-0.5"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--primary-contrast)',
                }}
              >
                Open Pop-Up
              </button>
            </div>

            {widgetsLoading ? (
              <div className="space-y-2">
                <div className="h-12 w-full rounded-xl fc-skeleton" />
                <div className="h-12 w-full rounded-xl fc-skeleton" />
              </div>
            ) : commsMessages.length > 0 ? (
              <div className="space-y-2 max-h-36 overflow-y-auto custom-scrollbar pr-1">
                {commsMessages.slice(0, 3).map((m) => (
                  <div
                    key={m.id}
                    className="border rounded-xl p-2.5 text-xs"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold truncate" style={{ color: 'var(--text)' }}>
                        {m.subject || m.title || m.sender_name || 'Team Notice'}
                      </span>
                      <span
                        className="text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase shrink-0"
                        style={{
                          backgroundColor: 'var(--primary-soft)',
                          color: 'var(--text)',
                          borderColor: 'var(--border)',
                        }}
                      >
                        {m.message_type || 'MSG'}
                      </span>
                    </div>
                    <p className="text-[11px] truncate mt-1" style={{ color: 'var(--text-muted)' }}>
                      {m.body}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs py-3 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                No recent announcements or chat messages for {activeBranch}.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t text-xs" style={{ borderColor: 'var(--border)' }}>
            <span className="font-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {commsMessages.length} recent thread(s)
            </span>
            <button
              type="button"
              onClick={() => navGo('communications')}
              className="font-extrabold hover:underline cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              All Messages &rarr;
            </button>
          </div>
        </div>

        {/* QUICK BRANCH ACTIONS */}
        <div
          className="fc-stagger-card rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-4 theme-card"
          style={{
            animationDelay: '300ms',
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            boxShadow: '0 8px 28px -8px var(--glow)',
          }}
        >
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
              <h3 className="text-sm font-extrabold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text)' }}>
                <span>⚡</span>
                <span>Quick Branch Actions</span>
              </h3>
              <span
                className="text-[11px] font-bold border px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  color: 'var(--text-muted)',
                  borderColor: 'var(--border)',
                }}
              >
                Shortcuts
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleOrbitClick('pending')}
                className="p-3 rounded-xl border text-left text-xs font-bold cursor-pointer transition hover:-translate-y-0.5 shadow-xs"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  borderColor: 'var(--border)',
                  color: 'var(--warning)',
                }}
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
                className="p-3 rounded-xl border text-left text-xs font-bold cursor-pointer transition hover:-translate-y-0.5 shadow-xs"
                style={{
                  backgroundColor: 'var(--primary-soft)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                <span className="block text-[10px] uppercase tracking-wider opacity-75">Banking</span>
                <span className="mt-0.5 block">🏦 Wallet Transfer</span>
              </button>
              <button
                type="button"
                onClick={() => handleOrbitClick('debts')}
                className="p-3 rounded-xl border text-left text-xs font-bold cursor-pointer transition hover:-translate-y-0.5 shadow-xs"
                style={{
                  backgroundColor: 'var(--danger-soft)',
                  borderColor: 'var(--border)',
                  color: 'var(--danger)',
                }}
              >
                <span className="block text-[10px] uppercase tracking-wider opacity-75">Recovery</span>
                <span className="mt-0.5 block">📒 Customer Debts</span>
              </button>
              <button
                type="button"
                onClick={() => handleOrbitClick('games')}
                className="p-3 rounded-xl border text-left text-xs font-bold cursor-pointer transition hover:-translate-y-0.5 shadow-xs"
                style={{
                  backgroundColor: 'var(--success-soft)',
                  borderColor: 'var(--border)',
                  color: 'var(--success)',
                }}
              >
                <span className="block text-[10px] uppercase tracking-wider opacity-75">Break Zone</span>
                <span className="mt-0.5 block">🎮 Brain Games</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t text-[11px] font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
            Click any shortcut to open and focus the workspace cleanly.
          </div>
        </div>
      </div>

      {/* TEAM COMMS MODAL */}
      {showCommsPopup && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => setShowCommsPopup(false)}
        >
          <div
            className="rounded-2xl shadow-2xl border w-full max-w-lg p-5 space-y-4"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border)' }}>
              <div>
                <h4 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>
                  💬 Team Comms Pop-Up ({activeBranch})
                </h4>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Latest announcements &amp; quick message to Team Lead / Admin.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Team Comms Pop-Up"
                onClick={() => setShowCommsPopup(false)}
                className="text-xl font-bold cursor-pointer hover:opacity-75"
                style={{ color: 'var(--text-muted)' }}
              >
                &times;
              </button>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
              {commsMessages.length > 0 ? (
                commsMessages.slice(0, 6).map((m) => (
                  <div
                    key={m.id}
                    className="border rounded-xl p-3 text-xs space-y-1"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold" style={{ color: 'var(--text)' }}>{m.sender_name || m.title}</span>
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {m.created_at ? formatTimestampIST(m.created_at) : ''}
                      </span>
                    </div>
                    <p style={{ color: 'var(--text-muted)' }}>{m.body}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-center py-4" style={{ color: 'var(--text-muted)' }}>
                  No messages yet.
                </p>
              )}
            </div>

            <form onSubmit={handleSendQuickComms} className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <input
                type="text"
                value={commsTitle}
                onChange={(e) => setCommsTitle(e.target.value)}
                placeholder="Subject (Optional)"
                className="w-full px-3 py-2 border rounded-xl text-xs font-semibold"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }}
              />
              <textarea
                rows={2}
                value={commsBody}
                onChange={(e) => setCommsBody(e.target.value)}
                placeholder="Type message for Team Lead / Branch..."
                className="w-full px-3 py-2 border rounded-xl text-xs"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }}
                required
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setShowCommsPopup(false);
                    navGo('communications');
                  }}
                  className="text-xs font-bold hover:underline cursor-pointer"
                  style={{ color: 'var(--primary)' }}
                >
                  Open Full Comms Tab
                </button>
                <button
                  type="submit"
                  disabled={sendingComms}
                  className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
                >
                  {sendingComms ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* THEME STORE MODAL */}
      {showThemeStoreModal && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => setShowThemeStoreModal(false)}
        >
          <div
            className="rounded-2xl shadow-2xl border w-full max-w-xl p-5 space-y-4"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border)' }}>
              <div>
                <h4 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>
                  🎨 Fast Cash Theme Store
                </h4>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Pick a visual theme — applies across every page immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowThemeStoreModal(false)}
                className="text-xl font-bold cursor-pointer hover:opacity-75"
                style={{ color: 'var(--text-muted)' }}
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
                    className="p-3 rounded-xl border-2 text-left transition cursor-pointer flex items-center gap-3"
                    style={{
                      backgroundColor: active ? 'var(--primary-soft)' : 'var(--surface-2)',
                      borderColor: active ? 'var(--primary)' : 'var(--border)',
                      color: 'var(--text)',
                    }}
                  >
                    <div className="w-12 h-12 rounded-xl shrink-0 border border-black/15 overflow-hidden flex flex-col">
                      {stops.map((clr, idx) => (
                        <span key={`${t.key}-m-${idx}`} className="flex-1 w-full" style={{ backgroundColor: clr }} />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold truncate" style={{ color: 'var(--text)' }}>{t.name}</span>
                        {active && (
                          <span
                            className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded shrink-0"
                            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
                          >
                            ✓ Active
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>{t.tagline}</div>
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
