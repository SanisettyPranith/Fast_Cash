import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Login from './components/Login';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import TransactionsTable from './components/TransactionsTable';
import BillingManager from './components/BillingManager';
import ClientsManager from './components/ClientsManager';
import EmployeeDetails from './components/EmployeeDetails';
import ChargesManager from './components/ChargesManager';
import Reports from './components/Reports';
import AttendanceManager from './components/AttendanceManager';
import ExpensesManager from './components/ExpensesManager';
import { 
  getTransactions, 
  getDirectory, 
  getPlatformCharges, 
  getBillingTransactions,
  getBillingApprovals,
  getExpenses,
  setAuthHeaders 
} from './api';

const AUTH_SESSION_KEY = 'fastcash_auth_session';

const isTabAllowedForRole = (role, tab) => {
  if (!tab) return false;
  if (role === 'admin') return true;
  if (role === 'team_lead') {
    return ['transactions', 'billing', 'attendance', 'expenses', 'charges'].includes(tab);
  }
  return ['transactions', 'billing', 'attendance', 'expenses'].includes(tab);
};

const readSavedSession = () => {
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.isAuthenticated || !parsed.userRole) return null;
    return parsed;
  } catch {
    return null;
  }
};

export default function App() {
  const savedSession = useMemo(() => readSavedSession(), []);

  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(savedSession?.isAuthenticated));
  const [userRole, setUserRole] = useState(() => savedSession?.userRole || 'admin');
  const [currentUser, setCurrentUser] = useState(() => savedSession?.currentUser || 'Administrator');
  const [loginUsername, setLoginUsername] = useState(() => savedSession?.loginUsername || '');
  const [userProfile, setUserProfile] = useState(() => savedSession?.userProfile || null);
  const [currentSheet, setCurrentSheet] = useState(() => savedSession?.currentSheet || 'Vijayawada');
  const [currentTab, setCurrentTab] = useState(() => {
    const r = savedSession?.userRole || 'admin';
    const t = savedSession?.currentTab;
    if (isTabAllowedForRole(r, t)) return t;
    return r === 'admin' ? 'dashboard' : 'transactions';
  });

  // Restore API auth headers immediately when reloading an authenticated session
  useMemo(() => {
    if (savedSession?.isAuthenticated) {
      setAuthHeaders({
        role: savedSession.userRole,
        branch: savedSession.currentSheet || 'Vijayawada',
        username: savedSession.loginUsername || savedSession.currentUser || 'Administrator',
      });
    }
  }, [savedSession]);
  
  const [transactions, setTransactions] = useState([]);
  const [billingTransactions, setBillingTransactions] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [platformCharges, setPlatformCharges] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadData = useCallback(async () => {
    const isStaff = userRole === 'staff';
    const isTeamLead = userRole === 'team_lead';
    const queryParams = (isStaff || isTeamLead)
      ? { role: userRole, branch: currentSheet } 
      : { branch: currentSheet };

    // 1. Fetch transactions
    try {
      const txnRes = await getTransactions(queryParams);
      if (Array.isArray(txnRes.data)) {
        setTransactions(txnRes.data);
      }
    } catch (tErr) {
      console.warn('Could not fetch transactions:', tErr);
    }

    // 2. Fetch directory (Admin and Team Lead)
    if (userRole === 'admin' || userRole === 'team_lead') {
      try {
        const dirRes = await getDirectory();
        if (Array.isArray(dirRes.data)) {
          setDirectory(dirRes.data);
        }
      } catch (dErr) {
        console.warn('Could not fetch directory:', dErr);
      }
    } else {
      setDirectory([{ id: 1, name: currentUser, username: currentUser, branch: currentSheet, is_active: true }]);
    }

    // 3. Fetch platform charges
    try {
      const chargesRes = await getPlatformCharges();
      if (Array.isArray(chargesRes.data)) {
        setPlatformCharges(chargesRes.data);
      }
    } catch (cErr) {
      console.warn('Could not fetch platform charges:', cErr);
    }

    // 4. Fetch billing transactions
    try {
      const billRes = await getBillingTransactions(queryParams);
      if (Array.isArray(billRes.data)) {
        setBillingTransactions(billRes.data);
      }
    } catch (bErr) {
      console.warn('Could not fetch billing transactions:', bErr);
    }

    // 5. Fetch pending new-customer billing approvals count for Admin & Team Lead
    if (userRole === 'admin' || userRole === 'team_lead') {
      try {
        const appRes = await getBillingApprovals({ branch: currentSheet, status: 'PENDING' });
        if (Array.isArray(appRes.data)) {
          setPendingApprovalsCount(appRes.data.length);
        }
      } catch (aErr) {
        // ignore silently if offline
      }
    } else {
      setPendingApprovalsCount(0);
    }
    // 6. Fetch branch expenses (shared across roles)
    try {
      const expRes = await getExpenses(queryParams);
      if (Array.isArray(expRes.data)) {
        setExpenses(expRes.data);
      }
    } catch (eErr) {
      console.warn('Could not fetch expenses:', eErr);
    }
  }, [userRole, currentSheet, currentUser]);

  useEffect(() => {
    if (isAuthenticated) {
      loadData();
    }
  }, [isAuthenticated, loadData]);

  // Periodically refresh pending approval badge for Admin & Team Lead
  useEffect(() => {
    if (!isAuthenticated || (userRole !== 'admin' && userRole !== 'team_lead')) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const appRes = await getBillingApprovals({ branch: currentSheet, status: 'PENDING' });
        if (Array.isArray(appRes.data)) {
          setPendingApprovalsCount(appRes.data.length);
        }
      } catch (err) {
        // ignore offline polling errors
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [isAuthenticated, userRole, currentSheet]);

  // Dynamically filter transactions according to selected branch and role (Staff & Team Lead: today only)
  const branchTransactions = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return transactions.filter((tx) => {
      const b = (tx.branch || '').toLowerCase();
      const target = currentSheet.toLowerCase();
      const matchBranch = b ? (b.includes(target) || target.includes(b)) : target === 'vijayawada';
      if (!matchBranch) return false;
      if (userRole === 'staff' || userRole === 'team_lead') {
        return tx.date === todayStr;
      }
      return true;
    });
  }, [transactions, currentSheet, userRole]);

  const branchBillingTransactions = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return billingTransactions.filter((tx) => {
      const b = (tx.branch || '').toLowerCase();
      const target = currentSheet.toLowerCase();
      const matchBranch = b ? (b.includes(target) || target.includes(b)) : target === 'vijayawada';
      if (!matchBranch) return false;
      if (userRole === 'staff' || userRole === 'team_lead') {
        return tx.date === todayStr;
      }
      return true;
    });
  }, [billingTransactions, currentSheet, userRole]);

  const branchDirectory = useMemo(() => {
    return directory.filter((d) => {
      const b = (d.branch || '').toLowerCase();
      const target = currentSheet.toLowerCase();
      if (b) {
        return b.includes(target) || target.includes(b);
      }
      return target === 'vijayawada';
    });
  }, [directory, currentSheet]);

  const branchExpenses = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return expenses.filter((exp) => {
      const b = (exp.branch || '').toLowerCase();
      const target = currentSheet.toLowerCase();
      const matchBranch = b ? (b.includes(target) || target.includes(b)) : target === 'vijayawada';
      if (!matchBranch) return false;
      if (userRole === 'staff' || userRole === 'team_lead') {
        return String(exp.expense_date || '').slice(0, 10) === todayStr;
      }
      return true;
    });
  }, [expenses, currentSheet, userRole]);

  // Persist authenticated session & active tab/branch across page reloads
  useEffect(() => {
    try {
      if (isAuthenticated) {
        window.localStorage.setItem(
          AUTH_SESSION_KEY,
          JSON.stringify({
            isAuthenticated: true,
            userRole,
            currentUser,
            loginUsername,
            userProfile,
            currentTab,
            currentSheet,
          })
        );
      } else {
        window.localStorage.removeItem(AUTH_SESSION_KEY);
      }
    } catch {
      // ignore storage quota/privacy mode errors
    }
  }, [isAuthenticated, userRole, currentUser, loginUsername, userProfile, currentTab, currentSheet]);

  const handleLogin = (role, branch, name, username, profile = null) => {
    const assignedRole = role || 'staff';
    const assignedBranch = branch || 'Vijayawada';
    const assignedName = name || 'Administrator';
    const loginUser = username || assignedName;
    const defaultTab = assignedRole === 'admin' ? 'dashboard' : 'transactions';

    setUserRole(assignedRole);
    setCurrentSheet(assignedBranch);
    setCurrentUser(assignedName);
    setLoginUsername(loginUser);
    setUserProfile(profile);
    setCurrentTab(defaultTab);
    setAuthHeaders({
      role: assignedRole,
      branch: assignedBranch,
      username: loginUser,
    });
    try {
      window.localStorage.setItem(
        AUTH_SESSION_KEY,
        JSON.stringify({
          isAuthenticated: true,
          userRole: assignedRole,
          currentUser: assignedName,
          loginUsername: loginUser,
          userProfile: profile,
          currentTab: defaultTab,
          currentSheet: assignedBranch,
        })
      );
    } catch {
      // ignore storage errors
    }
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    try {
      window.localStorage.removeItem(AUTH_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
    setAuthHeaders({});
    setIsAuthenticated(false);
    setLoginUsername('');
    setUserProfile(null);
    setCurrentTab('dashboard');
  };

  const handleSetCurrentTab = (tab) => {
    if (
      userRole === 'staff' &&
      tab !== 'transactions' &&
      tab !== 'billing' &&
      tab !== 'attendance' &&
      tab !== 'expenses'
    ) {
      return;
    }
    if (
      userRole === 'team_lead' &&
      tab !== 'transactions' &&
      tab !== 'billing' &&
      tab !== 'attendance' &&
      tab !== 'expenses' &&
      tab !== 'charges'
    ) {
      return;
    }
    setCurrentTab(tab);
  };

  // Safe sheet setter: enforces strict branch lock for staff
  const handleSetCurrentSheet = (newSheet) => {
    if (userRole === 'staff') {
      return; // Staff cannot change their branch
    }
    setCurrentSheet(newSheet);
  };

  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <div className="app-shell bg-slate-50 text-slate-800 antialiased h-screen flex overflow-hidden w-full relative">
      <Sidebar 
        role={userRole} 
        user={currentUser}
        currentTab={currentTab} 
        setCurrentTab={handleSetCurrentTab} 
        currentSheet={currentSheet} 
        setCurrentSheet={handleSetCurrentSheet} 
        pendingApprovalsCount={pendingApprovalsCount}
        onLogout={handleLogout}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />
      <main className="flex-1 flex flex-col min-w-0 bg-slate-100 overflow-hidden">
        <Header
          activeBranch={currentSheet}
          role={userRole}
          onMenuClick={() => setMobileMenuOpen((prev) => !prev)}
        />
        <div className="flex-1 overflow-y-auto custom-scrollbar p-3 sm:p-6 space-y-4 sm:space-y-6 mobile-main-content">
          {currentTab === 'dashboard' && userRole === 'admin' && (
            <Dashboard 
              transactions={branchTransactions} 
              billingTransactions={branchBillingTransactions}
              activeBranch={currentSheet} 
            />
          )}
          {currentTab === 'transactions' && (
            <TransactionsTable 
              transactions={branchTransactions} 
              billingTransactions={branchBillingTransactions}
              currentSheet={currentSheet} 
              role={userRole} 
              currentUser={currentUser}
              reloadData={loadData} 
              directory={branchDirectory}
              platformCharges={platformCharges}
            />
          )}
          {currentTab === 'billing' && (
            <BillingManager
              billingTransactions={branchBillingTransactions}
              transactions={branchTransactions}
              activeBranch={currentSheet}
              directory={branchDirectory}
              platformCharges={platformCharges}
              role={userRole}
              currentUser={currentUser}
              reloadData={loadData}
            />
          )}
          {currentTab === 'attendance' && (
            <AttendanceManager
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              directory={branchDirectory}
              userProfile={userProfile}
              reloadData={loadData}
            />
          )}
          {currentTab === 'expenses' && (
            <ExpensesManager
              expenses={branchExpenses}
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              reloadData={loadData}
            />
          )}
          {currentTab === 'clients' && userRole === 'admin' && (
            <ClientsManager 
              directory={branchDirectory} 
              activeBranch={currentSheet} 
              role={userRole}
              reloadData={loadData} 
            />
          )}
          {currentTab === 'employee-details' && userRole === 'admin' && (
            <EmployeeDetails
              directory={directory}
              transactions={transactions}
              billingTransactions={billingTransactions}
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
            />
          )}
          {currentTab === 'charges' && (userRole === 'admin' || userRole === 'team_lead') && (
            <ChargesManager 
              platformCharges={platformCharges} 
              role={userRole} 
              reloadData={loadData} 
            />
          )}
          {currentTab === 'reports' && userRole === 'admin' && (
            <Reports 
              transactions={branchTransactions} 
              billingTransactions={branchBillingTransactions}
              expenses={branchExpenses}
              activeBranch={currentSheet}
              role={userRole}
            />
          )}
        </div>
      </main>
    </div>
  );
}
