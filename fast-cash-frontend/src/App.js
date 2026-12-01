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
import CardToCardPayment from './components/CardToCardPayment';
import DebtsManager from './components/DebtsManager';
import RegistrationManager from './components/RegistrationManager';
import { 
  getTransactions, 
  getDirectory, 
  getPlatformCharges, 
  getBillingTransactions,
  getBillingApprovals,
  getExpenses,
  getCardToCardPayments,
  setAuthHeaders 
} from './api';

const AUTH_SESSION_KEY = 'fastcash_auth_session';
const SESSION_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour session timeout

const isTabAllowedForRole = (role, tab) => {
  if (!tab) return false;
  if (role === 'admin') return true;
  if (role === 'team_lead') {
    return ['transactions', 'billing', 'card-to-card', 'registration', 'attendance', 'expenses', 'debts', 'charges'].includes(tab);
  }
  return ['transactions', 'billing', 'card-to-card', 'registration', 'attendance', 'expenses', 'debts'].includes(tab);
};

const readSavedSession = () => {
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.isAuthenticated || !parsed.userRole) return null;
    const expiresAt = parsed.expiresAt || ((parsed.loginTimestamp || 0) + SESSION_TIMEOUT_MS);
    if (!expiresAt || Date.now() >= expiresAt) {
      window.localStorage.removeItem(AUTH_SESSION_KEY);
      return null;
    }
    return { ...parsed, expiresAt };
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
  const [sessionExpiresAt, setSessionExpiresAt] = useState(() => savedSession?.expiresAt || 0);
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
  const [cardToCardPayments, setCardToCardPayments] = useState([]);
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

    // 7. Fetch Card to Card payments
    try {
      const c2cRes = await getCardToCardPayments(queryParams);
      if (Array.isArray(c2cRes.data)) {
        setCardToCardPayments(c2cRes.data);
      }
    } catch (c2cErr) {
      console.warn('Could not fetch card-to-card payments:', c2cErr);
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

  const branchCardToCard = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return cardToCardPayments.filter((rec) => {
      const b = (rec.branch || '').toLowerCase();
      const target = currentSheet.toLowerCase();
      const matchBranch = b ? (b.includes(target) || target.includes(b)) : target === 'vijayawada';
      if (!matchBranch) return false;
      if (userRole === 'staff' || userRole === 'team_lead') {
        return String(rec.date || '').slice(0, 10) === todayStr;
      }
      return true;
    });
  }, [cardToCardPayments, currentSheet, userRole]);

  const handleLogout = useCallback(() => {
    try {
      window.localStorage.removeItem(AUTH_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
    setAuthHeaders({});
    setIsAuthenticated(false);
    setLoginUsername('');
    setUserProfile(null);
    setSessionExpiresAt(0);
    setCurrentTab('dashboard');
  }, []);

  // Automatically log out after 1 hour of login
  useEffect(() => {
    if (!isAuthenticated || !sessionExpiresAt) return;
    const remainingMs = sessionExpiresAt - Date.now();
    if (remainingMs <= 0) {
      handleLogout();
      return;
    }
    const timer = setTimeout(() => {
      handleLogout();
    }, remainingMs);
    return () => clearTimeout(timer);
  }, [isAuthenticated, sessionExpiresAt, handleLogout]);

  // Persist authenticated session & active tab/branch across page reloads (with 1-hr expiry)
  useEffect(() => {
    try {
      if (isAuthenticated) {
        const exp = sessionExpiresAt || Date.now() + SESSION_TIMEOUT_MS;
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
            expiresAt: exp,
          })
        );
      } else {
        window.localStorage.removeItem(AUTH_SESSION_KEY);
      }
    } catch {
      // ignore storage quota/privacy mode errors
    }
  }, [isAuthenticated, userRole, currentUser, loginUsername, userProfile, currentTab, currentSheet, sessionExpiresAt]);

  const handleLogin = (role, branch, name, username, profile = null) => {
    const assignedRole = role || 'staff';
    const assignedBranch = branch || 'Vijayawada';
    const assignedName = name || 'Administrator';
    const loginUser = username || assignedName;
    const defaultTab = assignedRole === 'admin' ? 'dashboard' : 'transactions';
    const expiresAt = Date.now() + SESSION_TIMEOUT_MS;

    setUserRole(assignedRole);
    setCurrentSheet(assignedBranch);
    setCurrentUser(assignedName);
    setLoginUsername(loginUser);
    setUserProfile(profile);
    setSessionExpiresAt(expiresAt);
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
          expiresAt,
        })
      );
    } catch {
      // ignore storage errors
    }
    setIsAuthenticated(true);
  };

  const handleSetCurrentTab = (tab) => {
    if (!isTabAllowedForRole(userRole, tab)) {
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
          {currentTab === 'card-to-card' && (
            <CardToCardPayment
              cardToCardPayments={branchCardToCard}
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              directory={branchDirectory}
              platformCharges={platformCharges}
              reloadData={loadData}
            />
          )}
          {currentTab === 'registration' && (
            <RegistrationManager
              activeBranch={currentSheet}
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
          {currentTab === 'debts' && (
            <DebtsManager
              billingTransactions={branchBillingTransactions}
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
