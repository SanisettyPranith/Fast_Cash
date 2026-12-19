import React, { useState, useEffect } from 'react';

const RECEIVED_MONEY_TABS = new Set(['cash', 'qr', 'debts']);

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
  isCollapsed = false,
  onToggleCollapse,
  onClose,
}) {
  const isAdmin = role === 'admin';
  const isAdminOrLead = role === 'admin' || role === 'team_lead';
  const showBillingTab = isAdminOrLead || Boolean(canAccessBilling);
  const [receivedMoneyOpen, setReceivedMoneyOpen] = useState(true);

  useEffect(() => {
    if (RECEIVED_MONEY_TABS.has(currentTab)) {
      setReceivedMoneyOpen(true);
    }
  }, [currentTab]);

  const receivedMoneyItems = [
    { id: 'cash', label: 'Cash', icon: '💵' },
    { id: 'qr', label: 'QR', icon: '📱' },
    { id: 'debts', label: 'Debts', icon: '📒' },
  ];

  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: '📊' },
    { id: 'transactions', label: 'Credit Swipe', icon: '💳' },
    { id: 'pending', label: 'Pending Transactions', icon: '⏳' },
    ...(showBillingTab ? [
      { id: 'billing', label: 'Credit Bill Payment', icon: '🧾' },
    ] : []),
    { id: 'card-to-card', label: 'Card to Card Payment', icon: '🔄' },
    { id: 'wallet-history', label: 'Wallet History', icon: '🗂️' },
    { id: 'wallet-to-account', label: 'Wallet to Account', icon: '🏦' },
    { id: 'received-money-group', isGroup: true },
    { id: 'registration', label: 'Registration', icon: '🆔' },
    { id: 'attendance', label: 'Attendance', icon: '🗓️' },
    { id: 'targets-performance', label: 'Targets & Performance', icon: '🎯' },
    ...(isAdminOrLead ? [
      { id: 'expenses', label: 'Expenses', icon: '💸' },
    ] : []),
    { id: 'communications', label: 'Team Comms', icon: '💬' },
    { id: 'games', label: 'Brain Games', icon: '🎮' },
    ...(isAdmin ? [
      { id: 'clients', label: 'Employee Management', icon: '👥' },
      { id: 'employee-details', label: 'Employee Details', icon: '🪪' },
    ] : []),
    ...(isAdminOrLead ? [
      { id: 'charges', label: 'Charges', icon: '⚡' },
    ] : []),
    { id: 'reports', label: isAdmin ? 'Reports & P&L' : 'Reports', icon: '📈' },
    ...(isAdmin ? [
      { id: 'audit-logs', label: 'Audit Logs', icon: '📜' },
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
      {!isCollapsed && (
        <aside
          data-testid="app-sidebar"
          className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] md:static md:w-64 flex flex-col justify-between border-r transform transition-transform duration-200 ease-out overflow-y-auto custom-scrollbar ${
            isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
          }`}
          style={{
            backgroundColor: 'var(--sidebar-bg)',
            color: 'var(--sidebar-text)',
            borderColor: 'var(--sidebar-border)',
          }}
        >
          <div>
            <div className="p-5 sm:p-6 border-b flex items-center justify-between" style={{ borderColor: 'var(--sidebar-border)' }}>
              <div>
                <h1 className="text-xl font-bold tracking-wider" style={{ color: 'var(--sidebar-text)' }}>FAST CASH</h1>
                <p className="text-xs mt-1" style={{ color: 'var(--sidebar-muted)' }}>Live Ledger &amp; P&amp;L Suite</p>
              </div>
              <div className="flex items-center gap-1">
                {onToggleCollapse && (
                  <button
                    type="button"
                    onClick={onToggleCollapse}
                    aria-label="Hide sidebar"
                    title="Hide Sidebar"
                    className="hidden md:inline-flex p-1.5 rounded-lg transition cursor-pointer hover:opacity-80"
                    style={{ color: 'var(--sidebar-muted)', backgroundColor: 'var(--primary-soft)' }}
                  >
                    &laquo;
                  </button>
                )}
                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close navigation menu"
                    className="md:hidden p-1.5 rounded-lg transition"
                    style={{ color: 'var(--sidebar-muted)' }}
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

          {/* Branch / Sheet Selector */}
          <div
            className="p-4 mx-3 my-4 rounded-xl border"
            style={{ backgroundColor: 'var(--sidebar-surface)', borderColor: 'var(--sidebar-border)' }}
          >
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--sidebar-muted)' }}>
                {isAdminOrLead ? 'Active Branch' : 'Assigned Branch'}
              </label>
              {!isAdminOrLead && (
                <span
                  className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border"
                  style={{ backgroundColor: 'var(--primary-soft)', color: 'var(--sidebar-text)', borderColor: 'var(--sidebar-border)' }}
                >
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
                className="w-full text-sm rounded-lg px-3 py-2 border focus:outline-none focus:ring-2 font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                  borderColor: 'var(--sidebar-border)',
                }}
              >
                <option value="Vijayawada">Vijayawada (VJA)</option>
                <option value="Bhavanipuram">Bhavanipuram (BVP)</option>
              </select>
            ) : (
              <div
                className="flex items-center space-x-2 text-sm rounded-lg px-3 py-2 border font-medium"
                style={{ backgroundColor: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--sidebar-border)' }}
              >
                <span>📍</span>
                <span className="font-semibold">{currentSheet}</span>
              </div>
            )}
          </div>

          {/* Navigation Tabs */}
          <nav className="px-3 space-y-1">
            {menuItems.map((item) => {
              if (item.isGroup) {
                const groupActive = RECEIVED_MONEY_TABS.has(currentTab);
                return (
                  <div key={item.id} className="pt-0.5 pb-0.5">
                    <button
                      type="button"
                      aria-expanded={receivedMoneyOpen}
                      onClick={() => setReceivedMoneyOpen((prev) => !prev)}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition duration-150 cursor-pointer"
                      style={
                        groupActive && !receivedMoneyOpen
                          ? { backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }
                          : groupActive
                            ? { backgroundColor: 'var(--primary-soft)', color: 'var(--sidebar-text)' }
                            : { color: 'var(--sidebar-muted)' }
                      }
                    >
                      <span className="flex items-center space-x-3">
                        <span className="text-base">💰</span>
                        <span>Received Money</span>
                      </span>
                      <svg
                        className={`w-4 h-4 transition-transform duration-150 ${
                          receivedMoneyOpen ? 'rotate-180' : ''
                        }`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>

                    {receivedMoneyOpen && (
                      <div className="mt-1 ml-5 pl-3 border-l space-y-1" style={{ borderColor: 'var(--sidebar-border)' }}>
                        {receivedMoneyItems.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => handleNavClick(sub.id)}
                            className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-sm font-semibold transition duration-150 cursor-pointer"
                            style={
                              currentTab === sub.id
                                ? { backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)', boxShadow: '0 4px 12px var(--glow)' }
                                : { color: 'var(--sidebar-muted)' }
                            }
                          >
                            <span className="text-base">{sub.icon}</span>
                            <span>{sub.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              const active = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition duration-150 cursor-pointer"
                  style={
                    active
                      ? { backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)', boxShadow: '0 4px 14px var(--glow)' }
                      : { color: 'var(--sidebar-muted)' }
                  }
                >
                  <span className="flex items-center space-x-3">
                    <span className="text-base">{item.icon}</span>
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'billing' && pendingApprovalsCount > 0 && isAdminOrLead && (
                    <span
                      title={`${pendingApprovalsCount} pending approval request(s)`}
                      className="px-2 py-0.5 text-[10px] font-extrabold rounded-full animate-pulse"
                      style={{ backgroundColor: 'var(--warning)', color: '#111827' }}
                    >
                      {pendingApprovalsCount}
                    </span>
                  )}
                  {item.id === 'pending' && pendingTransactionsCount > 0 && (
                    <span
                      title={`${pendingTransactionsCount} pending transaction(s)`}
                      className="px-2 py-0.5 text-[10px] font-extrabold rounded-full"
                      style={{ backgroundColor: 'var(--warning)', color: '#111827' }}
                    >
                      {pendingTransactionsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer / Logout */}
        <div className="p-4 border-t" style={{ borderColor: 'var(--sidebar-border)' }}>
          <div className="flex items-center justify-between mb-3 px-1">
            <div className="truncate pr-2">
              <span className="text-xs" style={{ color: 'var(--sidebar-muted)' }}>Operator: </span>
              <strong className="text-xs truncate capitalize" style={{ color: 'var(--sidebar-text)' }}>{user || role}</strong>
              <span className="block text-[10px] uppercase font-bold" style={{ color: 'var(--accent)' }}>
                {role === 'team_lead' ? 'Team Lead' : role}
              </span>
            </div>
            <span className="h-2 w-2 rounded-full shrink-0 animate-pulse" style={{ backgroundColor: 'var(--success)' }} title="System Online" />
          </div>
          <button 
            onClick={() => {
              if (onClose) onClose();
              onLogout();
            }}
            className="w-full transition py-2 rounded-xl text-xs font-bold border cursor-pointer hover:opacity-90"
            style={{
              backgroundColor: 'var(--danger-soft)',
              color: 'var(--danger)',
              borderColor: 'var(--border)',
            }}
          >
            Sign Out
          </button>
        </div>
      </aside>
      )}
    </>
  );
}
