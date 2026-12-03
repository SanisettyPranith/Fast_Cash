import React from 'react';

export default function Sidebar({
  role,
  user,
  currentTab,
  setCurrentTab,
  currentSheet,
  setCurrentSheet,
  pendingApprovalsCount = 0,
  pendingTransactionsCount = 0,
  canAccessBilling = false,
  onLogout,
  isOpen = false,
  onClose,
}) {
  const isAdmin = role === 'admin';
  const isAdminOrLead = role === 'admin' || role === 'team_lead';
  const showBillingTab = isAdminOrLead || Boolean(canAccessBilling);
  const menuItems = [
    ...(isAdmin ? [
      { id: 'dashboard', label: 'Dashboard', icon: '📊' },
    ] : []),
    { id: 'transactions', label: 'Credit Swipe', icon: '💳' },
    { id: 'pending', label: 'Pending Transactions', icon: '⏳' },
    { id: 'cash', label: 'Cash', icon: '💵' },
    { id: 'qr', label: 'QR', icon: '📱' },
    ...(showBillingTab ? [
      { id: 'billing', label: 'Credit Bill Payment', icon: '🧾' },
    ] : []),
    { id: 'card-to-card', label: 'Card to Card Payment', icon: '🔄' },
    { id: 'registration', label: 'Registration', icon: '🆔' },
    { id: 'attendance', label: 'Attendance', icon: '🗓️' },
    ...(isAdminOrLead ? [
      { id: 'expenses', label: 'Expenses', icon: '💸' },
    ] : []),
    { id: 'debts', label: 'Debts', icon: '📒' },
    ...(isAdmin ? [
      { id: 'clients', label: 'Employee Management', icon: '👥' },
      { id: 'employee-details', label: 'Employee Details', icon: '🪪' },
    ] : []),
    ...(isAdminOrLead ? [
      { id: 'charges', label: 'Charges', icon: '⚡' },
    ] : []),
    ...(isAdmin ? [
      { id: 'reports', label: 'Reports & P&L', icon: '📈' },
    ] : []),
  ];

  const handleNavClick = (tabId) => {
    setCurrentTab(tabId);
    if (onClose) onClose();
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-40 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] md:static md:w-64 bg-slate-900 text-slate-300 flex flex-col justify-between border-r border-slate-800 transform transition-transform duration-200 ease-out overflow-y-auto ${
          isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          {/* Brand / Title */}
          <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-white tracking-wider">FAST CASH</h1>
              <p className="text-xs text-slate-400 mt-1">Live Ledger & P&L Suite</p>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation menu"
                className="md:hidden text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition"
              >
                ✕
              </button>
            )}
          </div>

          {/* Branch / Sheet Selector */}
          <div className="p-4 mx-3 my-4 bg-slate-800/50 rounded-xl border border-slate-700/50">
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">
                {isAdminOrLead ? 'Active Branch' : 'Assigned Branch'}
              </label>
              {!isAdminOrLead && (
                <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-700 text-slate-300 px-1.5 py-0.5 rounded">
                  Locked
                </span>
              )}
            </div>
            {isAdminOrLead ? (
              <select 
                value={currentSheet} 
                onChange={(e) => {
                  setCurrentSheet(e.target.value);
                  if (onClose) onClose();
                }}
                className="w-full bg-slate-900 text-white text-sm rounded-lg px-3 py-2 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium cursor-pointer"
              >
                <option value="Vijayawada">Vijayawada (VJA)</option>
                <option value="Bhavanipuram">Bhavanipuram (BVP)</option>
              </select>
            ) : (
              <div className="flex items-center space-x-2 bg-slate-900 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-700/80 font-medium">
                <span className="text-indigo-400">📍</span>
                <span className="font-semibold">{currentSheet}</span>
              </div>
            )}
          </div>

          {/* Navigation Tabs */}
          <nav className="px-3 space-y-1">
            {menuItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition duration-150 ${
                  currentTab === item.id 
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30' 
                    : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-200'
                }`}
              >
                <span className="flex items-center space-x-3">
                  <span className="text-base">{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {item.id === 'billing' && pendingApprovalsCount > 0 && isAdminOrLead && (
                  <span
                    title={`${pendingApprovalsCount} pending approval request(s)`}
                    className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-amber-400 text-slate-950 animate-pulse"
                  >
                    {pendingApprovalsCount}
                  </span>
                )}
                {item.id === 'pending' && pendingTransactionsCount > 0 && (
                  <span
                    title={`${pendingTransactionsCount} pending transaction(s)`}
                    className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-amber-400 text-slate-950"
                  >
                    {pendingTransactionsCount}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        {/* Footer / Logout */}
        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center justify-between mb-3 px-1">
            <div className="truncate pr-2">
              <span className="text-xs text-slate-400">Operator: </span>
              <strong className="text-slate-200 text-xs truncate capitalize">{user || role}</strong>
              <span className="block text-[10px] uppercase font-bold text-indigo-400">
                {role === 'team_lead' ? 'Team Lead' : role}
              </span>
            </div>
            <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0 animate-pulse" title="System Online" />
          </div>
          <button 
            onClick={() => {
              if (onClose) onClose();
              onLogout();
            }}
            className="w-full bg-red-500/10 text-red-400 hover:bg-red-600 hover:text-white transition py-2 rounded-xl text-xs font-bold border border-red-500/20"
          >
            Sign Out
          </button>
        </div>
      </aside>
    </>
  );
}
