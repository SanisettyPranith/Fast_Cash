import React, { useState, useMemo } from 'react';

export default function Dashboard({
  transactions = [],
  billingTransactions = [],
  cardToCardPayments = [],
  activeBranch = 'Vijayawada',
}) {
  const [activityFilter, setActivityFilter] = useState('all'); // 'all', 'swipes', 'bills'

  // Check if a transaction date matches today (or fallback to true if date isn't set)
  const isToday = (dateStr) => {
    if (!dateStr) return true;
    const now = new Date();
    const todayYear = now.getFullYear();
    const todayMonth = String(now.getMonth() + 1).padStart(2, '0');
    const todayDay = String(now.getDate()).padStart(2, '0');
    const todayStr = `${todayYear}-${todayMonth}-${todayDay}`;

    // Match YYYY-MM-DD from start of string
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return match[0] === todayStr;
    }

    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return true;
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  };

  const todaySwipes = useMemo(
    () => (transactions || []).filter((tx) => isToday(tx.date || tx.created_at)),
    [transactions]
  );

  const todayBills = useMemo(
    () => (billingTransactions || []).filter((b) => isToday(b.date || b.created_at)),
    [billingTransactions]
  );

  const todayC2C = useMemo(
    () => (cardToCardPayments || []).filter((c) => isToday(c.date || c.created_at)),
    [cardToCardPayments]
  );

  // Card Swipes progress aggregated by staff
  const swipesProgress = useMemo(() => {
    const map = {};
    todaySwipes.forEach((tx) => {
      const rawName =
        tx.client_name ||
        (tx.title && tx.title.includes(' - ') ? tx.title.split(' - ')[0] : tx.title) ||
        'UNASSIGNED';
      const key = String(rawName).trim().toUpperCase();
      if (!map[key]) {
        map[key] = { name: key, count: 0, volume: 0, profit: 0 };
      }
      map[key].count += 1;
      map[key].volume += Number(tx.amount || tx.principal_amount || 0);
      map[key].profit += Number(tx.profit_made || 0);
    });
    return Object.values(map).sort((a, b) => b.count - a.count || b.volume - a.volume);
  }, [todaySwipes]);

  // Bills Management progress aggregated by staff
  const billsProgress = useMemo(() => {
    const map = {};
    todayBills.forEach((b) => {
      const rawName = b.employee_name || 'UNASSIGNED';
      const key = String(rawName).trim().toUpperCase();
      const vol =
        Number(b.total_swipe_amount || 0) > 0
          ? Number(b.total_swipe_amount)
          : Number(b.total_bill_amount || 0);
      if (!map[key]) {
        map[key] = { name: key, count: 0, volume: 0, profit: 0 };
      }
      map[key].count += 1;
      map[key].volume += vol;
      map[key].profit += Number(b.total_profit || 0);
    });
    return Object.values(map).sort((a, b) => b.count - a.count || b.volume - a.volume);
  }, [todayBills]);

  // Normalize both Card Swipes and Bills Management into a unified activity feed for totals
  const activeRecords = useMemo(() => {
    const list = [];

    if (activityFilter === 'all' || activityFilter === 'swipes') {
      todaySwipes.forEach((tx) => {
        const rawName =
          tx.client_name ||
          (tx.title && tx.title.includes(' - ') ? tx.title.split(' - ')[0] : tx.title) ||
          'UNASSIGNED';
        list.push({
          id: `swipe-${tx.id}`,
          type: 'swipe',
          staffName: String(rawName).trim().toUpperCase(),
          customerName: tx.customer_name || 'Customer',
          volume: Number(tx.amount || tx.principal_amount || 0),
          profit: Number(tx.profit_made || 0),
          date: tx.date || tx.created_at,
        });
      });
    }

    if (activityFilter === 'all' || activityFilter === 'bills') {
      todayBills.forEach((b) => {
        const staff = b.employee_name || 'UNASSIGNED';
        const vol =
          Number(b.total_swipe_amount || 0) > 0
            ? Number(b.total_swipe_amount)
            : Number(b.total_bill_amount || 0);

        list.push({
          id: `bill-${b.id}`,
          type: 'bill',
          staffName: String(staff).trim().toUpperCase(),
          customerName: b.customer_name || 'Customer',
          volume: vol,
          profit: Number(b.total_profit || 0),
          date: b.date || b.created_at,
        });
      });
    }

    if (activityFilter === 'all') {
      todayC2C.forEach((c) => {
        const staff = c.staff_name || 'UNASSIGNED';
        list.push({
          id: `c2c-${c.id}`,
          type: 'c2c',
          staffName: String(staff).trim().toUpperCase(),
          customerName: c.customer_name || 'Customer',
          volume: Number(c.principal_amount || 0),
          profit: Number(c.profit_made || 0),
          date: c.date || c.created_at,
        });
      });
    }

    return list;
  }, [activityFilter, todaySwipes, todayBills, todayC2C]);

  // Combined client progress for leaderboard
  const clientProgress = useMemo(() => {
    const map = {};

    activeRecords.forEach((item) => {
      const clientKey = item.staffName;

      if (!map[clientKey]) {
        map[clientKey] = {
          name: clientKey,
          count: 0,
          volume: 0,
          profit: 0,
          swipesCount: 0,
          billsCount: 0,
          c2cCount: 0,
          c2cVolume: 0,
        };
      }

      map[clientKey].count += 1;
      map[clientKey].volume += item.volume;
      map[clientKey].profit += item.profit;
      if (item.type === 'bill') {
        map[clientKey].billsCount += 1;
      } else if (item.type === 'c2c') {
        map[clientKey].c2cCount += 1;
        map[clientKey].c2cVolume += item.volume;
      } else {
        map[clientKey].swipesCount += 1;
      }
    });

    return Object.values(map).sort((a, b) => b.count - a.count || b.volume - a.volume);
  }, [activeRecords]);

  // Y-axis ticks helper
  const getScaleInfo = (items) => {
    const m = Math.max(...items.map((i) => i.count), 0);
    let max = 4;
    if (m > 12) max = Math.ceil(m / 4) * 4;
    else if (m > 8) max = 12;
    else if (m > 4) max = 8;

    const step = max <= 4 ? 1 : max <= 8 ? 2 : max <= 12 ? 3 : Math.ceil(max / 4);
    const ticks = [];
    for (let v = max; v >= 0; v -= step) {
      ticks.push(v);
    }
    if (!ticks.includes(0)) ticks.push(0);
    return { chartMax: max, yTicks: ticks };
  };

  const swipesScale = useMemo(() => getScaleInfo(swipesProgress), [swipesProgress]);
  const billsScale = useMemo(() => getScaleInfo(billsProgress), [billsProgress]);

  const maxVolume = useMemo(() => {
    if (clientProgress.length === 0) return 1;
    return Math.max(...clientProgress.map((item) => item.volume), 1);
  }, [clientProgress]);

  // Top summary metrics
  const totalVolume = activeRecords.reduce((acc, curr) => acc + curr.volume, 0);
  const totalProfit = activeRecords.reduce((acc, curr) => acc + curr.profit, 0);
  const totalCount = activeRecords.length;
  const netPayout = Math.max(0, totalVolume - totalProfit);

  const swipesVol = todaySwipes.reduce((acc, tx) => acc + Number(tx.amount || tx.principal_amount || 0), 0);
  const swipesProfit = todaySwipes.reduce((acc, tx) => acc + Number(tx.profit_made || 0), 0);

  const billsVol = todayBills.reduce((acc, b) => {
    const vol = Number(b.total_swipe_amount || 0) > 0 ? Number(b.total_swipe_amount) : Number(b.total_bill_amount || 0);
    return acc + vol;
  }, 0);
  const billsProfit = todayBills.reduce((acc, b) => acc + Number(b.total_profit || 0), 0);
  const c2cProfit = todayC2C.reduce((acc, c) => acc + Number(c.profit_made || 0), 0);

  const totalHistoricalCount = (transactions || []).length + (billingTransactions || []).length + (cardToCardPayments || []).length;

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  // Reusable Bar Graph Renderer
  const renderBarChart = ({ title, subtitle, badge, theme, items, scaleInfo, emptyMsg }) => {
    const isIndigo = theme === 'indigo';
    const barGradient = isIndigo
      ? 'from-indigo-600 to-blue-500 group-hover:from-indigo-700 group-hover:to-blue-600'
      : 'from-emerald-600 to-teal-500 group-hover:from-emerald-700 group-hover:to-teal-600';
    const badgeColor = isIndigo
      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';
    const numBadge = isIndigo
      ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
      : 'bg-emerald-100 text-emerald-800 border-emerald-200';

    return (
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/80 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h4 className="font-bold text-slate-900 text-base flex items-center space-x-2">
              <span>{title}</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
          <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${badgeColor}`}>
            {badge}
          </span>
        </div>

        {items.length > 0 ? (
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[280px] sm:min-w-[360px]">
              {/* Plot Area */}
              <div className="flex items-stretch">
                {/* Y-Axis Numbers */}
                <div className="w-8 shrink-0 flex flex-col justify-between items-end pr-2.5 py-1 text-xs font-extrabold text-slate-600 border-r-2 border-slate-300">
                  {scaleInfo.yTicks.map((tick) => (
                    <span key={tick} className="leading-none select-none">
                      {tick}
                    </span>
                  ))}
                </div>

                {/* Bars Canvas */}
                <div className="flex-1 relative h-48">
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                    {scaleInfo.yTicks.map((tick, i) => (
                      <div
                        key={tick}
                        className={`w-full ${
                          i === scaleInfo.yTicks.length - 1
                            ? 'border-b border-transparent'
                            : 'border-b border-dashed border-slate-200'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="relative h-full flex items-end justify-around px-3">
                    {items.map((item, idx) => {
                      const heightPercent = Math.min(
                        Math.max(Math.round((item.count / scaleInfo.chartMax) * 100), 12),
                        100
                      );

                      return (
                        <div
                          key={item.name}
                          className="flex-1 max-w-[85px] h-full flex flex-col items-center justify-end group z-10"
                        >
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded mb-1.5 shadow-xs transition ${badgeColor}`}>
                            {item.count} {item.count === 1 ? 'txn' : 'txns'}
                          </span>

                          <div className="w-10 sm:w-12 flex items-end justify-center h-36 bg-slate-100/70 rounded-xl p-1 border border-slate-200/60">
                            <div
                              style={{ height: `${heightPercent}%` }}
                              title={`${item.name}: ${item.count} operations | Volume: ₹${Math.round(item.volume).toLocaleString('en-IN')} | Profit: ₹${Math.round(item.profit).toLocaleString('en-IN')}`}
                              className={`w-full bg-gradient-to-t ${barGradient} rounded-lg transition-all duration-300 shadow-sm cursor-pointer`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* X-Axis Labels */}
              <div className="flex items-start">
                <div className="w-8 shrink-0 flex justify-end pr-2.5 pt-2 text-xs font-bold text-slate-400">
                  0
                </div>
                <div className="flex-1 border-t-2 border-slate-300 flex justify-around px-3 pt-2">
                  {items.map((item, idx) => (
                    <div key={item.name} className="flex-1 max-w-[85px] text-center">
                      <div className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-bold mb-1 border ${numBadge}`}>
                        {idx + 1}
                      </div>
                      <p className="text-xs font-bold text-slate-800 truncate" title={item.name}>
                        {item.name}
                      </p>
                      <p className="text-[10px] text-slate-500 font-semibold truncate">
                        ₹{Math.round(item.volume).toLocaleString('en-IN')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="h-48 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
            <p className="font-semibold text-xs text-slate-600">{emptyMsg || 'No activity recorded today.'}</p>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header with Title & Activity Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl shadow-sm border border-slate-200/80">
        <div>
          <div className="flex items-center space-x-2">
            <h3 className="text-xl font-extrabold text-slate-900 tracking-tight">
              {activeBranch} Dashboard &amp; Today's P&amp;L
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200">
              Live Sync
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time operations overview across Card Swipes and Bills Management ({todayFormatted})
          </p>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-sans w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActivityFilter('all')}
            className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 ${
              activityFilter === 'all'
                ? 'bg-white text-indigo-700 shadow-sm border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>🌐 All Operations</span>
            <span className="bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded text-[10px] font-extrabold border border-indigo-200">
              {todaySwipes.length + todayBills.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActivityFilter('swipes')}
            className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 ${
              activityFilter === 'swipes'
                ? 'bg-white text-indigo-700 shadow-sm border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>💳 Card Swipes</span>
            <span className="bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-extrabold">
              {todaySwipes.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActivityFilter('bills')}
            className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 ${
              activityFilter === 'bills'
                ? 'bg-white text-indigo-700 shadow-sm border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>📄 Bills Management</span>
            <span className="bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-extrabold">
              {todayBills.length}
            </span>
          </button>
        </div>
      </div>

      {/* Top Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* Principal Volume */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/80 hover:shadow-md transition-shadow duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Today's Principal Volume
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-600 font-bold text-sm">
              ₹
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-2.5">
            ₹{totalVolume.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h3>
          <div className="mt-3 flex items-center space-x-1.5">
            <span className="inline-block text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200/70 px-2 py-0.5 rounded-md">
              {totalCount} {totalCount === 1 ? 'Transaction' : 'Transactions'} Today ({todaySwipes.length} Swipes • {todayBills.length} Bills{todayC2C.length > 0 ? ` • ${todayC2C.length} C2C` : ''})
            </span>
          </div>
        </div>

        {/* Active Staff */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/80 hover:shadow-md transition-shadow duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Active Staff
            </span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200/60 flex items-center justify-center text-indigo-600 font-bold text-sm">
              👥
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-2.5">
            {clientProgress.length}
          </h3>
          <div className="mt-3 flex items-center space-x-1.5">
            <span className="inline-block text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100 px-2 py-0.5 rounded-md">
              {activeBranch} &bull; {todayFormatted}
            </span>
          </div>
        </div>

        {/* Profit Made */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/80 hover:shadow-md transition-shadow duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Today's Profit Made
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-600 font-bold text-sm">
              📈
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-extrabold text-emerald-600 tracking-tight mt-2.5">
            ₹{totalProfit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h3>
          <div className="mt-3 flex items-center space-x-1.5">
            <span className="inline-block text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100 px-2 py-0.5 rounded-md">
              Swipes: ₹{swipesProfit.toLocaleString('en-IN')} • Bills: ₹{billsProfit.toLocaleString('en-IN')}{c2cProfit !== 0 ? ` • C2C: ₹${c2cProfit.toLocaleString('en-IN')}` : ''}
            </span>
          </div>
        </div>

        {/* Net Payout Flow */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/80 hover:shadow-md transition-shadow duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Net Payout Flow
            </span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600 font-bold text-sm">
              ↗
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-2.5">
            ₹{netPayout.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h3>
          <div className="mt-3 flex items-center space-x-1.5">
            <span className="inline-block text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-100 px-2 py-0.5 rounded-md">
              Disbursed / Cleared for Customers
            </span>
          </div>
        </div>
      </div>

      {/* Main Analytics: Distinct Graphs for Card Swipes vs Bills Management */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Graphs Area */}
        <div className="lg:col-span-2 space-y-6">
          {/* Main header banner for the graphs */}
          <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white p-4 rounded-2xl shadow-sm flex flex-wrap justify-between items-center gap-2">
            <div>
              <h4 className="font-extrabold text-white text-base">
                Operations &amp; Volume Analytics ({activeBranch})
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">
                Differentiated progress charts comparing Card Swipes vs. Credit Card Bills Management
              </p>
            </div>
            <div className="flex items-center space-x-2 text-xs">
              <span className="bg-indigo-900/80 text-indigo-200 border border-indigo-700 px-2.5 py-1 rounded-lg font-bold">
                💳 {todaySwipes.length} Swipes (₹{Math.round(swipesVol).toLocaleString('en-IN')})
              </span>
              <span className="bg-emerald-900/80 text-emerald-200 border border-emerald-700 px-2.5 py-1 rounded-lg font-bold">
                📄 {todayBills.length} Bills (₹{Math.round(billsVol).toLocaleString('en-IN')})
              </span>
            </div>
          </div>

          {/* If activityFilter is 'all': Render BOTH distinct graphs stacked */}
          {activityFilter === 'all' && (
            <div className="space-y-6">
              {renderBarChart({
                title: "💳 Today's Transaction Progress: Card Swipes",
                subtitle: `Staff performance in customer withdrawal card swipes (${activeBranch})`,
                badge: `${todaySwipes.length} Swipes Today`,
                theme: 'indigo',
                items: swipesProgress,
                scaleInfo: swipesScale,
                emptyMsg: `No card swipe activity recorded today for ${activeBranch} branch yet.`,
              })}

              {renderBarChart({
                title: "📄 Today's Bills Management Progress: Rolling Ledger",
                subtitle: `Staff performance in multi-split credit card bill payments & rolling (${activeBranch})`,
                badge: `${todayBills.length} Bills Today`,
                theme: 'emerald',
                items: billsProgress,
                scaleInfo: billsScale,
                emptyMsg: `No bills management activity recorded today for ${activeBranch} branch yet.`,
              })}
            </div>
          )}

          {/* If activityFilter is 'swipes': Render only Card Swipes Graph */}
          {activityFilter === 'swipes' && (
            <div>
              {todaySwipes.length > 0 ? (
                renderBarChart({
                  title: "💳 Today's Transaction Progress: Card Swipes",
                  subtitle: `Staff performance in customer withdrawal card swipes (${activeBranch})`,
                  badge: `${todaySwipes.length} Swipes Today`,
                  theme: 'indigo',
                  items: swipesProgress,
                  scaleInfo: swipesScale,
                  emptyMsg: `No activity recorded today for ${activeBranch} branch yet.`,
                })
              ) : (
                <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200/80 text-center space-y-2">
                  <p className="font-semibold text-sm text-slate-600">
                    No activity recorded today for {activeBranch} branch yet.
                  </p>
                  <p className="text-xs text-slate-400">
                    Add entries in Card Swipe to see today's {activeBranch} staff bar graph.
                  </p>
                  {totalHistoricalCount > 0 && (
                    <p className="text-xs text-indigo-600 font-medium">
                      ({(transactions || []).length} card swipe entries recorded on previous dates)
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* If activityFilter is 'bills': Render only Bills Management Graph */}
          {activityFilter === 'bills' && (
            <div>
              {todayBills.length > 0 ? (
                renderBarChart({
                  title: "📄 Today's Transaction Progress: Bills Management & Rolling",
                  subtitle: `Staff performance in multi-split bill payments & rolling (${activeBranch})`,
                  badge: `${todayBills.length} Bills Today`,
                  theme: 'emerald',
                  items: billsProgress,
                  scaleInfo: billsScale,
                  emptyMsg: `No activity recorded today for ${activeBranch} branch yet.`,
                })
              ) : (
                <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200/80 text-center space-y-2">
                  <p className="font-semibold text-sm text-slate-600">
                    No activity recorded today for {activeBranch} branch yet.
                  </p>
                  <p className="text-xs text-slate-400">
                    Add entries in Bills Management to see today's {activeBranch} staff bar graph.
                  </p>
                  {totalHistoricalCount > 0 && (
                    <p className="text-xs text-indigo-600 font-medium">
                      ({(billingTransactions || []).length} billing entries recorded on previous dates)
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right 1 Col: Staff Leaderboard */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200/80 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h4 className="font-bold text-slate-900 text-lg">
                {activeBranch} Staff Leaderboard
              </h4>
              <span className="text-[11px] bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded-md border border-slate-200">
                Ranked
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Today's operations count, volume &amp; profit breakdown by employee
            </p>

            {clientProgress.length > 0 ? (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {clientProgress.map((item, idx) => {
                  const volPercent = Math.min(
                    Math.round((item.volume / maxVolume) * 100),
                    100
                  );

                  return (
                    <div
                      key={item.name}
                      className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 hover:bg-slate-50 hover:border-indigo-200 transition space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2.5">
                          <span
                            className={`w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center ${
                              idx === 0
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : idx === 1
                                ? 'bg-slate-200 text-slate-700'
                                : idx === 2
                                ? 'bg-orange-100 text-orange-800 border border-orange-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div>
                            <p className="text-sm font-bold text-slate-800 leading-tight">
                              {item.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 font-medium mt-0.5">
                              <span className="text-indigo-700 font-semibold">{item.swipesCount} Swipes</span>
                              <span>&bull;</span>
                              <span className="text-emerald-700 font-semibold">{item.billsCount} Bills</span>
                              {item.c2cCount > 0 && (
                                <>
                                  <span>&bull;</span>
                                  <span className="text-purple-700 font-semibold">
                                    {item.c2cCount} C2C (₹{item.c2cVolume.toLocaleString('en-IN')})
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-800 text-xs font-extrabold shadow-xs">
                          {item.count} {item.count === 1 ? 'Txn' : 'Txns'}
                        </span>
                      </div>

                      <div className="flex justify-between text-[11px] text-slate-600 font-medium pt-1 border-t border-slate-200/60">
                        <span>Vol: ₹{item.volume.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        <span className="text-emerald-700 font-bold">Profit: ₹{item.profit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>

                      {/* Progress bar showing volume proportion */}
                      <div className="w-full bg-slate-200/80 rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
                          style={{ width: `${volPercent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-12 text-slate-400 text-sm">
                No activity yet today.
              </div>
            )}
          </div>

          <div className="mt-6 pt-3 border-t border-slate-100 text-xs text-slate-400 flex justify-between">
            <span>Synced with Django DB</span>
            <span>Daily Operations View</span>
          </div>
        </div>
      </div>
    </div>
  );
}
