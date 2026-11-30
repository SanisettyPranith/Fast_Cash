import React from 'react';

export default function Header({ activeBranch = 'Vijayawada', role = 'admin', onMenuClick }) {
  const currentDate = new Date().toLocaleDateString('en-US', { 
    weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' 
  });
  const titleSuffix =
    role === 'staff'
      ? 'Credit Swipe & Credit Bill Payment'
      : role === 'team_lead'
        ? 'Credit Swipe, Credit Bill Payment & Charges'
        : 'Dashboard & P&L';

  return (
    <header className="bg-white border-b border-slate-200 min-h-16 px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm shrink-0">
      <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          className="md:hidden inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:bg-slate-200 shrink-0"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <h2 className="text-sm sm:text-lg font-bold text-slate-800 truncate">
          {activeBranch} Branch &bull; {titleSuffix}
        </h2>
        <span className="text-[11px] sm:text-xs bg-emerald-50 text-emerald-600 font-semibold px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-emerald-200 shrink-0">
          Live Sync &bull; {activeBranch}
        </span>
      </div>
      <div className="hidden md:block text-sm font-medium text-slate-500 shrink-0">
        {currentDate}
      </div>
    </header>
  );
}