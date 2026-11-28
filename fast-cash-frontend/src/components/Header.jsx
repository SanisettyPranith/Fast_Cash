import React from 'react';

export default function Header({ activeBranch = 'Vijayawada', role = 'admin' }) {
  const currentDate = new Date().toLocaleDateString('en-US', { 
    weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' 
  });
  const titleSuffix =
    role === 'staff'
      ? 'Card Swipe & Billing'
      : role === 'team_lead'
        ? 'Card Swipe, Billing & Charges'
        : 'Dashboard & P&L';

  return (
    <header className="bg-white border-b border-slate-200 h-16 px-6 flex items-center justify-between shadow-sm">
      <div className="flex items-center space-x-4">
        <h2 className="text-lg font-bold text-slate-800">{activeBranch} Branch &bull; {titleSuffix}</h2>
        <span className="text-xs bg-emerald-50 text-emerald-600 font-semibold px-2.5 py-1 rounded-full border border-emerald-200">
          Live Sync &bull; {activeBranch}
        </span>
      </div>
      <div className="text-sm font-medium text-slate-500">
        {currentDate}
      </div>
    </header>
  );
}