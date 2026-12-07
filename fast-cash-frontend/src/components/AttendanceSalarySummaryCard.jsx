import React, { useState, useEffect, useMemo } from 'react';
import { getAttendanceSummary } from '../api';

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatMonthLabel = (ym) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

const shiftMonth = (ym, delta) => {
  const [y, m] = (ym || '').split('-').map(Number);
  const base = y && m ? new Date(y, m - 1 + delta, 1) : new Date();
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}`;
};

export function computeLocalSalarySummary(employee, monthStr, records = []) {
  const now = new Date();
  const parts = (monthStr || '').split('-').map(Number);
  const year = parts[0] || now.getFullYear();
  const month = parts[1] || now.getMonth() + 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const targetPrefix = `${year}-${String(month).padStart(2, '0')}`;

  const empId = employee?.id;
  const monthRecords = (records || []).filter((r) => {
    const d = String(r.date || '').slice(0, 7);
    if (d !== targetPrefix) return false;
    if (empId !== undefined && empId !== null && r.employee !== undefined) {
      return Number(r.employee) === Number(empId);
    }
    return true;
  });

  let presentDays = 0;
  let halfDays = 0;
  let absentDays = 0;
  let holidayDays = 0;
  let weekOffDays = 0;
  let debits = 0;
  let bonus = 0;
  let otHours = 0;
  let otWages = 0;

  monthRecords.forEach((r) => {
    if (r.status === 'PRESENT') presentDays += 1;
    else if (r.status === 'HALF_DAY') halfDays += 1;
    else if (r.status === 'ABSENT') absentDays += 1;
    else if (r.status === 'HOLIDAY') holidayDays += 1;
    else if (r.status === 'WEEK_OFF') weekOffDays += 1;
    debits += Number(r.debits || 0);
    bonus += Number(r.bonus || 0);
    otHours += Number(r.ot_hours || 0);
    otWages += Number(r.ot_wages || 0);
  });

  const marked = presentDays + halfDays + absentDays + holidayDays + weekOffDays;
  const notSetDays = Math.max(0, daysInMonth - marked);

  const monthlySalary = Number(employee?.monthly_salary || 0);
  const perDaySalary = Number((monthlySalary / daysInMonth).toFixed(2));
  const halfDaySalary = Number((perDaySalary / 2).toFixed(2));
  const paidFullDays = presentDays + holidayDays + weekOffDays;
  const earnedSalaryTillDate = Number(
    (paidFullDays * perDaySalary + halfDays * halfDaySalary - debits + bonus + otWages).toFixed(2)
  );

  return {
    employee_id: empId,
    employee_name: employee?.name || '',
    month: targetPrefix,
    days_in_month: daysInMonth,
    monthly_salary: monthlySalary,
    per_day_salary: perDaySalary,
    half_day_salary: halfDaySalary,
    present_days: presentDays,
    half_days: halfDays,
    absent_days: absentDays,
    holiday_days: holidayDays,
    week_off_days: weekOffDays,
    not_set_days: notSetDays,
    debits,
    bonus,
    ot_hours: otHours,
    ot_wages: otWages,
    earned_salary_till_date: earnedSalaryTillDate,
  };
}

export default function AttendanceSalarySummaryCard({
  employee,
  role = 'admin',
  currentUser = '',
  selectedMonth,
  onChangeMonth,
  records = [],
  refreshKey = 0,
}) {
  const defaultMonth = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const [internalMonth, setInternalMonth] = useState(selectedMonth || defaultMonth);
  const activeMonth = selectedMonth || internalMonth;
  const setMonth = onChangeMonth || setInternalMonth;

  const isAdmin = (role || '').toLowerCase() === 'admin';
  const cleanCurrentUser = (currentUser || '').trim().toLowerCase();
  const isOwner = Boolean(
    employee &&
      cleanCurrentUser &&
      (cleanCurrentUser === String(employee.username || '').trim().toLowerCase() ||
        cleanCurrentUser === String(employee.name || '').trim().toLowerCase())
  );
  const canView = isAdmin || isOwner;

  const [apiSummary, setApiSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!canView || !employee?.id) {
      setApiSummary(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getAttendanceSummary({ employee_id: employee.id, month: activeMonth })
      .then((res) => {
        if (!cancelled && res?.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
          setApiSummary(res.data);
        }
      })
      .catch(() => {
        if (!cancelled) setApiSummary(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canView, employee?.id, activeMonth, refreshKey]);

  const localSummary = useMemo(
    () => computeLocalSalarySummary(employee, activeMonth, records),
    [employee, activeMonth, records]
  );

  // Prefer server summary when available and month matches; otherwise use deterministic local summary
  const summary =
    apiSummary && apiSummary.month === activeMonth && (Number(apiSummary.monthly_salary || 0) > 0 || records.length === 0)
      ? apiSummary
      : localSummary;

  if (!canView) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-center space-y-1.5">
        <h4 className="text-sm font-bold text-rose-800">🔒 Attendance &amp; Salary Access Restricted</h4>
        <p className="text-xs text-rose-600">
          Only Administrators or that specific logged-in employee can inspect attendance status and earned salary till date.
        </p>
      </div>
    );
  }

  if (!employee) return null;

  const breakdownCards = [
    {
      label: 'Present',
      value: summary.present_days,
      border: 'border-l-4 border-l-emerald-500 border-slate-200',
      textColor: 'text-emerald-700',
      bg: 'bg-emerald-50/40',
    },
    {
      label: 'Absent',
      value: summary.absent_days,
      border: 'border-l-4 border-l-rose-500 border-slate-200',
      textColor: 'text-rose-700',
      bg: 'bg-rose-50/40',
    },
    {
      label: 'Holiday',
      value: summary.holiday_days,
      border: 'border-l-4 border-l-blue-500 border-slate-200',
      textColor: 'text-blue-700',
      bg: 'bg-blue-50/40',
    },
    {
      label: 'Half Day',
      value: summary.half_days,
      border: 'border-l-4 border-l-amber-500 border-slate-200',
      textColor: 'text-amber-700',
      bg: 'bg-amber-50/40',
    },
    {
      label: 'Week Off',
      value: summary.week_off_days,
      border: 'border-l-4 border-l-purple-500 border-slate-200',
      textColor: 'text-purple-700',
      bg: 'bg-purple-50/40',
    },
    {
      label: 'Not set',
      value: summary.not_set_days,
      border: 'border-l-4 border-l-slate-400 border-slate-200',
      textColor: 'text-slate-700',
      bg: 'bg-slate-50',
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-4">
      {/* Header + Month Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-extrabold text-slate-900">
              📅 Attendance &amp; Pro-Rated Salary — {employee.name}
            </h4>
            {loading && (
              <span className="text-[11px] font-semibold text-indigo-600 animate-pulse">
                Syncing...
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Monthly Salary: <strong className="text-slate-800">{formatINR(summary.monthly_salary)}</strong> •{' '}
            {summary.days_in_month} Days in {formatMonthLabel(activeMonth)} ({formatINR(summary.per_day_salary)}/day,{' '}
            {formatINR(summary.half_day_salary)}/half-day)
          </p>
        </div>

        <div className="flex items-center space-x-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            aria-label="Previous Month"
            onClick={() => setMonth(shiftMonth(activeMonth, -1))}
            className="px-2.5 py-1 rounded-lg bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 text-xs font-bold cursor-pointer"
          >
            ‹
          </button>
          <input
            type="month"
            aria-label="Attendance Month"
            value={activeMonth}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="bg-transparent text-xs font-bold text-slate-800 px-2 py-1 focus:outline-none cursor-pointer"
          />
          <button
            type="button"
            aria-label="Next Month"
            onClick={() => setMonth(shiftMonth(activeMonth, 1))}
            className="px-2.5 py-1 rounded-lg bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 text-xs font-bold cursor-pointer"
          >
            ›
          </button>
        </div>
      </div>

      {/* 6 Attendance Status Breakdown Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {breakdownCards.map((c) => (
          <div
            key={c.label}
            className={`p-3 rounded-xl border ${c.border} ${c.bg} shadow-2xs`}
          >
            <p className={`text-xl font-extrabold ${c.textColor}`}>{c.value}</p>
            <p className="text-xs font-semibold text-slate-600 mt-0.5">{c.label}</p>
          </div>
        ))}
      </div>

      {/* Formula Breakdown & Earned Salary Till Date */}
      <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2 text-xs text-slate-600 flex-1">
          <div className="flex flex-wrap gap-x-6 gap-y-1.5 font-medium">
            <span>
              Debits: <strong className="text-rose-700">{formatINR(summary.debits)}</strong>
            </span>
            <span>
              Bonus: <strong className="text-emerald-700">{formatINR(summary.bonus)}</strong>
            </span>
            <span>
              OT Hours: <strong className="text-slate-800">{Number(summary.ot_hours || 0).toFixed(2)}</strong>
            </span>
            <span>
              OT Wages: <strong className="text-indigo-700">{formatINR(summary.ot_wages)}</strong>
            </span>
          </div>
          <div className="bg-white border border-slate-200/80 rounded-lg px-3 py-2 text-[11px] font-mono text-slate-700">
            Formula: ({summary.present_days} Present × {formatINR(summary.per_day_salary)}) + ({summary.half_days} Half Day ×{' '}
            {formatINR(summary.half_day_salary)}) - {formatINR(summary.debits)} + {formatINR(summary.bonus)} +{' '}
            {formatINR(summary.ot_wages)}
          </div>
        </div>

        <div className="bg-emerald-600 text-white rounded-xl px-5 py-3.5 shadow-sm shrink-0 text-left lg:text-right">
          <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-100 block">
            Earned Salary Till Date ({formatMonthLabel(activeMonth)})
          </span>
          <p className="text-2xl font-black tracking-tight mt-0.5">
            {formatINR(summary.earned_salary_till_date)}
          </p>
        </div>
      </div>
    </div>
  );
}
