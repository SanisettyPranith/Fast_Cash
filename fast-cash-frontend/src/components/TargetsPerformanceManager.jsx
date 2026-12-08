import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  getTargets,
  createTarget,
  updateTarget,
  deleteTarget,
  evaluateAllTargets,
  getMyTargetProgress,
  getAchievementBonuses,
  createAchievementBonus,
  syncBonusToSalary,
  deleteAchievementBonus,
  formatTimestampIST,
} from '../api';
import AmountInput from './AmountInput';

const formatINR = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const METRIC_LABELS = {
  TX_COUNT: 'Transaction Count',
  VOLUME: 'Total Volume (₹)',
  PROFIT: 'Profit Generated (₹)',
};

export default function TargetsPerformanceManager({
  activeBranch = 'Vijayawada',
  role = 'staff',
  currentUser = '',
  directory = [],
  reloadData,
}) {
  const isAdmin = (role || '').toLowerCase() === 'admin';
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const currentMonth = useMemo(() => todayStr.slice(0, 7), [todayStr]);

  const [targets, setTargets] = useState([]);
  const [bonuses, setBonuses] = useState([]);
  const [myProgress, setMyProgress] = useState({
    employee: null,
    targets: [],
    bonuses: [],
    total_earned_bonus: 0,
    recent_activity: [],
  });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const [inspectEmpId, setInspectEmpId] = useState('');
  const [editingTargetId, setEditingTargetId] = useState(null);

  const [title, setTitle] = useState('');
  const [targetBranch, setTargetBranch] = useState(activeBranch || 'Vijayawada');
  const [targetEmpId, setTargetEmpId] = useState('');
  const [periodType, setPeriodType] = useState('MONTHLY');
  const [metricType, setMetricType] = useState('TX_COUNT');
  const [targetValue, setTargetValue] = useState('30');
  const [targetBonusAmount, setTargetBonusAmount] = useState('2500');
  const [startDate, setStartDate] = useState(() => `${todayStr.slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(todayStr);
  const [milestoneTiers, setMilestoneTiers] = useState([
    { label: 'Milestone 5', threshold: '5', bonus_amount: '500' },
    { label: 'Milestone 30', threshold: '30', bonus_amount: '3000' },
  ]);

  const [grantEmpId, setGrantEmpId] = useState('');
  const [grantTitle, setGrantTitle] = useState('');
  const [grantAmount, setGrantAmount] = useState('');
  const [grantMonth, setGrantMonth] = useState(currentMonth);
  const [grantNote, setGrantNote] = useState('');
  const [grantSyncSalary, setGrantSyncSalary] = useState(true);

  const selectableEmployees = useMemo(
    () =>
      (directory || []).filter(
        (d) => d && d.is_active !== false && String(d.category || '').toLowerCase() !== 'admin'
      ),
    [directory]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const branchParam = activeBranch && activeBranch !== 'All' ? activeBranch : '';
      const progParams = isAdmin && inspectEmpId ? { employee_id: inspectEmpId } : {};
      const calls = [getMyTargetProgress(progParams)];
      if (isAdmin) {
        calls.push(getTargets({ branch: branchParam }));
        calls.push(getAchievementBonuses({ branch: branchParam }));
      }
      const [progRes, tgtRes, bonRes] = await Promise.all(calls);
      if (progRes?.data) setMyProgress(progRes.data);
      if (isAdmin && Array.isArray(tgtRes?.data)) setTargets(tgtRes.data);
      if (isAdmin && Array.isArray(bonRes?.data)) setBonuses(bonRes.data);
    } catch {
      setFeedback((prev) => prev);
    } finally {
      setLoading(false);
    }
  }, [activeBranch, isAdmin, inspectEmpId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddTierRow = () => {
    setMilestoneTiers((prev) => [...prev, { label: '', threshold: '', bonus_amount: '' }]);
  };

  const handleUpdateTierRow = (idx, field, val) => {
    setMilestoneTiers((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
  };

  const handleRemoveTierRow = (idx) => {
    setMilestoneTiers((prev) => prev.filter((_, i) => i !== idx));
  };

  const resetTargetForm = () => {
    setEditingTargetId(null);
    setTitle('');
    setTargetBranch(activeBranch || 'Vijayawada');
    setTargetEmpId('');
    setPeriodType('MONTHLY');
    setMetricType('TX_COUNT');
    setTargetValue('30');
    setTargetBonusAmount('2500');
    setStartDate(`${todayStr.slice(0, 7)}-01`);
    setEndDate(todayStr);
    setMilestoneTiers([
      { label: 'Milestone 5', threshold: '5', bonus_amount: '500' },
      { label: 'Milestone 30', threshold: '30', bonus_amount: '3000' },
    ]);
  };

  const handleStartEditTarget = (tgt) => {
    if (!tgt) return;
    setEditingTargetId(tgt.id);
    setTitle(tgt.title || '');
    setTargetBranch(tgt.branch || activeBranch || 'Vijayawada');
    setTargetEmpId(tgt.employee ? String(tgt.employee) : '');
    setPeriodType(tgt.period_type || 'MONTHLY');
    setMetricType(tgt.metric_type || 'TX_COUNT');
    setTargetValue(String(tgt.target_value ?? ''));
    setTargetBonusAmount(String(tgt.target_bonus_amount ?? '0'));
    setStartDate(String(tgt.start_date || todayStr).slice(0, 10));
    setEndDate(String(tgt.end_date || todayStr).slice(0, 10));
    const tiers = Array.isArray(tgt.milestone_tiers)
      ? tgt.milestone_tiers.map((m) => ({
          label: m.label || '',
          threshold: String(m.threshold ?? ''),
          bonus_amount: String(m.bonus_amount ?? '0'),
        }))
      : [];
    setMilestoneTiers(tiers);
    setFeedback({ type: '', text: '' });
  };

  const handleSaveTarget = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    if (!title.trim() || !(Number(targetValue) > 0)) {
      setFeedback({ type: 'error', text: 'Please enter a Target Title and positive Target Value.' });
      return;
    }
    const cleanTiers = milestoneTiers
      .filter((t) => Number(t.threshold) > 0)
      .map((t) => ({
        label: String(t.label || '').trim() || `Milestone ${t.threshold}`,
        threshold: Number(t.threshold),
        bonus_amount: Number(t.bonus_amount) || 0,
      }));
    const payload = {
      title: title.trim(),
      branch: targetBranch || activeBranch || 'Vijayawada',
      employee: targetEmpId ? Number(targetEmpId) : null,
      period_type: periodType,
      metric_type: metricType,
      target_value: Number(targetValue),
      target_bonus_amount: Number(targetBonusAmount) || 0,
      milestone_tiers: cleanTiers,
      start_date: startDate,
      end_date: endDate,
      is_active: true,
    };
    try {
      if (editingTargetId) {
        await updateTarget(editingTargetId, payload);
        setFeedback({ type: 'success', text: 'Target updated and milestones re-evaluated.' });
      } else {
        await createTarget(payload);
        setFeedback({ type: 'success', text: 'Target & special milestone tiers created.' });
      }
      resetTargetForm();
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.detail || (editingTargetId ? 'Failed to update target.' : 'Failed to create target.'),
      });
    }
  };

  const handleEvaluateAll = async () => {
    setFeedback({ type: '', text: '' });
    try {
      const res = await evaluateAllTargets({ branch: activeBranch === 'All' ? '' : activeBranch });
      const count = Number(res?.data?.new_bonuses_awarded || 0);
      setFeedback({
        type: 'success',
        text: `Evaluated ${res?.data?.evaluated_targets || 0} target(s). ${count} new milestone bonus(es) unlocked.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.detail || 'Evaluation failed.' });
    }
  };

  const handleDeleteTarget = async (id) => {
    if (!window.confirm('Delete this target?')) return;
    try {
      await deleteTarget(id);
      await loadAll();
    } catch {
      setFeedback({ type: 'error', text: 'Failed to delete target.' });
    }
  };

  const handleGrantBonus = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    if (!grantEmpId || !grantTitle.trim() || !(Number(grantAmount) > 0)) {
      setFeedback({ type: 'error', text: 'Employee, Title, and positive Bonus Amount are required.' });
      return;
    }
    try {
      await createAchievementBonus({
        employee: Number(grantEmpId),
        title: grantTitle.trim(),
        bonus_amount: Number(grantAmount),
        month: grantMonth || currentMonth,
        note: grantNote.trim(),
        sync_to_salary: Boolean(grantSyncSalary),
      });
      setGrantTitle('');
      setGrantAmount('');
      setGrantNote('');
      setFeedback({ type: 'success', text: 'Achievement bonus granted.' });
      await loadAll();
      if (reloadData) await reloadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.detail || 'Failed to grant achievement bonus.' });
    }
  };

  const handleSyncSalary = async (bonusId) => {
    try {
      await syncBonusToSalary(bonusId);
      setFeedback({ type: 'success', text: 'Bonus synced to monthly salary payout.' });
      await loadAll();
      if (reloadData) await reloadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.detail || 'Failed to link bonus to salary.' });
    }
  };

  const handleDeleteBonus = async (bonusId) => {
    if (!window.confirm('Delete this bonus entry?')) return;
    try {
      await deleteAchievementBonus(bonusId);
      await loadAll();
    } catch {
      setFeedback({ type: 'error', text: 'Failed to delete bonus.' });
    }
  };

  const formatMetricValue = (metric, val) => {
    if (metric === 'TX_COUNT') return `${Math.round(Number(val) || 0)} txns`;
    return formatINR(val);
  };

  const unlockedMilestonesCount = useMemo(() => {
    return (myProgress.targets || []).reduce((acc, card) => {
      const tiers = card?.progress?.milestone_tiers || [];
      return acc + tiers.filter((t) => t.unlocked).length;
    }, 0);
  }, [myProgress]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-slate-900">
            Targets, Special Milestones &amp; Performance
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isAdmin
              ? `Configure branch/staff targets, custom milestone tiers (e.g. 5 & 30), and grant achievement bonuses for ${activeBranch}.`
              : `Your assigned targets, special milestone progress, earned bonuses, and recent timestamped activity.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={handleEvaluateAll}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              Evaluate Milestones
            </button>
          )}
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold cursor-pointer"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {feedback.text && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-bold border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-base font-bold text-slate-900">
                {editingTargetId ? `✏️ Edit Target #${editingTargetId}` : 'Create Target & Special Milestone Tiers'}
              </h4>
              {editingTargetId && (
                <button
                  type="button"
                  onClick={resetTargetForm}
                  className="text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>
            <form onSubmit={handleSaveTarget} className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Target Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. December Swipe Milestone Drive"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-medium"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Branch</label>
                  <select
                    value={targetBranch}
                    onChange={(e) => setTargetBranch(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                  >
                    <option value="Vijayawada">Vijayawada</option>
                    <option value="Bhavanipuram">Bhavanipuram</option>
                    <option value="ALL">All Branches</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Assigned Employee</label>
                  <select
                    value={targetEmpId}
                    onChange={(e) => setTargetEmpId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                  >
                    <option value="">All Employees in Branch</option>
                    {selectableEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.branch})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Period</label>
                  <select
                    value={periodType}
                    onChange={(e) => setPeriodType(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                  >
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="CUSTOM">Custom</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Metric</label>
                  <select
                    value={metricType}
                    onChange={(e) => setMetricType(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                  >
                    <option value="TX_COUNT">Txn Count</option>
                    <option value="VOLUME">Volume (₹)</option>
                    <option value="PROFIT">Profit (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Target Value *</label>
                  {metricType === 'TX_COUNT' ? (
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                      required
                    />
                  ) : (
                    <AmountInput
                      value={targetValue}
                      onChange={setTargetValue}
                      placeholder="e.g. 5,00,000"
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                      required
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Goal Bonus (₹)</label>
                  <AmountInput
                    value={targetBonusAmount}
                    onChange={setTargetBonusAmount}
                    placeholder="2,500"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">End Date</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold"
                    required
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-slate-700">Special Milestone Tiers</span>
                  <button
                    type="button"
                    onClick={handleAddTierRow}
                    className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                  >
                    + Add Tier
                  </button>
                </div>
                {milestoneTiers.map((tier, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={tier.label}
                      onChange={(e) => handleUpdateTierRow(idx, 'label', e.target.value)}
                      placeholder="Label (e.g. Milestone 5)"
                      className="col-span-5 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                    />
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={tier.threshold}
                      onChange={(e) => handleUpdateTierRow(idx, 'threshold', e.target.value)}
                      placeholder="Threshold"
                      className="col-span-3 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={tier.bonus_amount}
                      onChange={(e) => handleUpdateTierRow(idx, 'bonus_amount', e.target.value)}
                      placeholder="Bonus ₹"
                      className="col-span-3 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveTierRow(idx)}
                      className="col-span-1 text-rose-600 hover:text-rose-800 text-sm font-bold cursor-pointer"
                      title="Remove tier"
                    >
                      &times;
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                {editingTargetId ? 'Save Target Changes' : 'Save Target & Milestones'}
              </button>
            </form>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
            <h4 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-2">
              Grant Achievement Bonus
            </h4>
            <form onSubmit={handleGrantBonus} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Employee *</label>
                  <select
                    value={grantEmpId}
                    onChange={(e) => setGrantEmpId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                    required
                  >
                    <option value="">Select Employee</option>
                    {selectableEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.branch})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Pay Month *</label>
                  <input
                    type="month"
                    value={grantMonth}
                    onChange={(e) => setGrantMonth(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Achievement Title *</label>
                  <input
                    type="text"
                    value={grantTitle}
                    onChange={(e) => setGrantTitle(e.target.value)}
                    placeholder="e.g. 30 Swipes Star Performer"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Bonus Amount (₹) *</label>
                  <AmountInput
                    value={grantAmount}
                    onChange={setGrantAmount}
                    placeholder="e.g. 2,000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Note</label>
                <input
                  type="text"
                  value={grantNote}
                  onChange={(e) => setGrantNote(e.target.value)}
                  placeholder="Optional remark"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={grantSyncSalary}
                  onChange={(e) => setGrantSyncSalary(e.target.checked)}
                />
                Add directly to Employee Salary Payout bonus for selected month
              </label>

              <button
                type="submit"
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Grant Achievement Bonus
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                Preview Employee Progress View
              </label>
              <select
                value={inspectEmpId}
                onChange={(e) => setInspectEmpId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white"
              >
                <option value="">Select Employee to Inspect Progress...</option>
                {selectableEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.category} &bull; {emp.branch})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {isAdmin && (() => {
        const activeTargets = (targets || []).filter((t) => !t.end_date || String(t.end_date).slice(0, 10) >= todayStr);
        return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-base font-bold text-slate-900">
              Configured Targets ({activeTargets.length})
            </h4>
            <span className="text-[11px] font-semibold text-slate-500">
              Expired targets auto-clear once their deadline completes
            </span>
          </div>
          {activeTargets.length > 0 ? (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-900 text-white uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Target</th>
                    <th className="p-3">Scope</th>
                    <th className="p-3">Window</th>
                    <th className="p-3">Metric &amp; Goal</th>
                    <th className="p-3">Special Milestones</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeTargets.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">{t.title}</td>
                      <td className="p-3">
                        <span className="font-semibold text-indigo-700">
                          {t.employee_name || `${t.branch} (All Staff)`}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-[11px]">
                        <div>{t.period_type}</div>
                        <div className="text-slate-500">{t.start_date} to {t.end_date}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold">{METRIC_LABELS[t.metric_type] || t.metric_type}</div>
                        <div className="font-mono text-indigo-700">
                          Goal: {formatMetricValue(t.metric_type, t.target_value)}
                          {Number(t.target_bonus_amount) > 0 ? ` (+${formatINR(t.target_bonus_amount)})` : ''}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(t.milestone_tiers || []).map((tier, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200"
                            >
                              {tier.label || tier.threshold}: {tier.threshold} &rarr; {formatINR(tier.bonus_amount)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap space-x-3">
                        <button
                          type="button"
                          onClick={() => handleStartEditTarget(t)}
                          className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTarget(t.id)}
                          className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center py-6 text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No active targets configured right now.
            </div>
          )}
        </div>
        );
      })()}

      {(!isAdmin || inspectEmpId || myProgress.employee) && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <span className="text-[11px] font-bold uppercase text-slate-500">Employee</span>
              <p className="text-base font-extrabold text-slate-900 mt-1">
                {myProgress.employee?.name || currentUser || '—'}
              </p>
              <span className="text-xs text-slate-500">{myProgress.employee?.branch || activeBranch}</span>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <span className="text-[11px] font-bold uppercase text-slate-500">Active Targets</span>
              <p className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">
                {(myProgress.targets || []).length}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <span className="text-[11px] font-bold uppercase text-slate-500">Milestones Unlocked</span>
              <p className="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">
                {unlockedMilestonesCount}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <span className="text-[11px] font-bold uppercase text-slate-500">Achievement Bonuses</span>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                {formatINR(myProgress.total_earned_bonus)}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
            <h4 className="text-base font-bold text-slate-900">Assigned Targets &amp; Milestone Tiers</h4>
            {(myProgress.targets || []).length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {myProgress.targets.map(({ target, progress }) => (
                  <div key={target.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h5 className="text-sm font-extrabold text-slate-900">{target.title}</h5>
                        <p className="text-[11px] text-slate-500">
                          {target.period_type} &bull; {target.start_date} to {target.end_date}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                          progress.target_achieved
                            ? 'bg-emerald-600 text-white'
                            : 'bg-indigo-100 text-indigo-800'
                        }`}
                      >
                        {progress.target_achieved ? 'Achieved' : `${progress.progress_percent}%`}
                      </span>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                        <span>{METRIC_LABELS[target.metric_type] || target.metric_type}</span>
                        <span className="font-mono">
                          {formatMetricValue(target.metric_type, progress.current_value)} /{' '}
                          {formatMetricValue(target.metric_type, progress.target_value)}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            progress.target_achieved ? 'bg-emerald-600' : 'bg-indigo-600'
                          }`}
                          style={{ width: `${Math.min(100, Number(progress.progress_percent || 0))}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10px] font-bold">
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-indigo-800">
                          Swipes ({progress.swipe_count || 0}): {formatINR(progress.swipe_volume || 0)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-purple-200 text-purple-800">
                          Card to Card ({progress.c2c_count || 0}): {formatINR(progress.c2c_volume || 0)}
                        </span>
                        {(progress.bill_count || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800">
                            Bills ({progress.bill_count || 0}): {formatINR(progress.bill_volume || 0)}
                          </span>
                        )}
                      </div>
                    </div>

                    {Array.isArray(progress.milestone_tiers) && progress.milestone_tiers.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[11px] font-bold uppercase text-slate-600 block">
                          Special Milestone Tiers
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {progress.milestone_tiers.map((tier, idx) => (
                            <div
                              key={idx}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-2 ${
                                tier.unlocked
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                  : 'bg-white border-slate-200 text-slate-600'
                              }`}
                            >
                              <span>{tier.label || `Milestone ${tier.threshold}`}</span>
                              <span className="font-mono text-[11px]">
                                ({tier.threshold}) &rarr; {formatINR(tier.bonus_amount)}
                              </span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-extrabold ${
                                  tier.unlocked ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {tier.unlocked ? 'Unlocked' : 'Locked'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-6 text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No targets assigned right now.
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
            <h4 className="text-base font-bold text-slate-900">
              {isAdmin ? `Achievement Bonuses Ledger (${bonuses.length})` : 'My Earned Achievement Bonuses'}
            </h4>
            {(isAdmin ? bonuses : myProgress.bonuses || []).length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-900 text-white uppercase text-[11px]">
                    <tr>
                      <th className="p-3">Awarded At</th>
                      <th className="p-3">Employee</th>
                      <th className="p-3">Achievement</th>
                      <th className="p-3">Month</th>
                      <th className="p-3 text-right">Bonus (₹)</th>
                      <th className="p-3">Status</th>
                      {isAdmin && <th className="p-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(isAdmin ? bonuses : myProgress.bonuses || []).map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono text-[11px] whitespace-nowrap">{formatTimestampIST(b.awarded_at)}</td>
                        <td className="p-3 font-bold">{b.employee_name}</td>
                        <td className="p-3 font-semibold text-slate-900">{b.title}</td>
                        <td className="p-3 font-mono">{b.month}</td>
                        <td className="p-3 text-right font-extrabold text-emerald-700 tabular-nums">
                          {formatINR(b.bonus_amount)}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              b.synced_to_salary
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            }`}
                          >
                            {b.synced_to_salary ? 'Synced to Salary' : b.status}
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="p-3 text-right whitespace-nowrap space-x-2">
                            {!b.synced_to_salary && (
                              <button
                                type="button"
                                onClick={() => handleSyncSalary(b.id)}
                                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-bold cursor-pointer"
                              >
                                Sync to Salary
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteBonus(b.id)}
                              className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-6 text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No achievement bonuses recorded yet.
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
            <h4 className="text-base font-bold text-slate-900">Recent Timestamped Activity</h4>
            {(myProgress.recent_activity || []).length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-900 text-white uppercase text-[11px]">
                    <tr>
                      <th className="p-3">Timestamp (IST)</th>
                      <th className="p-3">Flow</th>
                      <th className="p-3">Customer / Title</th>
                      <th className="p-3 text-right">Amount (₹)</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myProgress.recent_activity.map((act) => (
                      <tr key={`${act.type}-${act.id}`} className="hover:bg-slate-50">
                        <td className="p-3 font-mono text-[11px] whitespace-nowrap">
                          {act.created_at ? formatTimestampIST(act.created_at) : act.date}
                        </td>
                        <td className="p-3 font-bold">{act.type}</td>
                        <td className="p-3 font-semibold uppercase">{act.title}</td>
                        <td className="p-3 text-right font-bold tabular-nums">{formatINR(act.amount)}</td>
                        <td className="p-3 font-bold">{act.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-6 text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No recent activity recorded for this account.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
