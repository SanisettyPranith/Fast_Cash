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
import PendingTransactions, { computePendingTransactionsSummary } from './components/PendingTransactions';
import CashManager from './components/CashManager';
import QrManager from './components/QrManager';
import WalletToAccountManager from './components/WalletToAccountManager';
import CommunicationsManager from './components/CommunicationsManager';
import AuditLogViewer from './components/AuditLogViewer';
import TargetsPerformanceManager from './components/TargetsPerformanceManager';
import { 
  getTransactions, 
  getDirectory, 
  getPlatformCharges, 
  getBillingTransactions,
  getBillingApprovals,
  getExpenses,
  getCardToCardPayments,
  getPendingDrafts,
  getMyPermissions,
  getSalaryPayouts,
  readLocalPendingDrafts,
  setAuthHeaders 
} from './api';

const AUTH_SESSION_KEY = 'fastcash_auth_session';
const SESSION_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour session timeout

const isTabAllowedForRole = (role, tab, canAccessBilling = false) => {
  if (!tab) return false;
  if (role === 'admin') return true;
  if (role === 'team_lead') {
    return ['transactions', 'pending', 'cash', 'qr', 'billing', 'card-to-card', 'wallet-to-account', 'registration', 'attendance', 'targets-performance', 'expenses', 'communications', 'debts', 'charges'].includes(tab);
  }
  const staffTabs = ['transactions', 'pending', 'cash', 'qr', 'card-to-card', 'wallet-to-account', 'registration', 'attendance', 'targets-performance', 'communications', 'debts'];
  if (canAccessBilling) staffTabs.push('billing');
  return staffTabs.includes(tab);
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
  const [canAccessBilling, setCanAccessBilling] = useState(() => {
    const r = savedSession?.userRole || 'admin';
    if (r === 'admin' || r === 'team_lead') return true;
    return Boolean(savedSession?.canAccessBilling ?? savedSession?.userProfile?.can_access_billing);
  });
  const [sessionExpiresAt, setSessionExpiresAt] = useState(() => savedSession?.expiresAt || 0);
  const [currentSheet, setCurrentSheet] = useState(() => savedSession?.currentSheet || 'Vijayawada');
  const [currentTab, setCurrentTab] = useState(() => {
    const r = savedSession?.userRole || 'admin';
    const t = savedSession?.currentTab;
    const billingAllowed = r !== 'staff' || Boolean(savedSession?.canAccessBilling ?? savedSession?.userProfile?.can_access_billing);
    if (isTabAllowedForRole(r, t, billingAllowed)) return t;
    return r === 'admin' ? 'dashboard' : 'transactions';
  });

  // Restore API auth headers immediately when reloading an authenticated session
  useMemo(() => {
    if (savedSession?.isAuthenticated) {
      setAuthHeaders({
        role: savedSession.userRole,
        branch: savedSession.currentSheet || 'Vijayawada',
        username: savedSession.loginUsername || savedSession.currentUser || 'Administrator',
        token: savedSession.userProfile?.token || '',
      });
    }
  }, [savedSession]);
  
  const [transactions, setTransactions] = useState([]);
  const [billingTransactions, setBillingTransactions] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [platformCharges, setPlatformCharges] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [cardToCardPayments, setCardToCardPayments] = useState([]);
  const [salaryPayouts, setSalaryPayouts] = useState([]);
  const [pendingDrafts, setPendingDrafts] = useState(() => readLocalPendingDrafts());
  const [resumeRequest, setResumeRequest] = useState(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const matchesLoggedInUser = useCallback(
    (rawOwner) => {
      const ownerClean = String(rawOwner || '').trim().toLowerCase();
      if (!ownerClean) return false;
      const candidates = [
        currentUser,
        loginUsername,
        userProfile?.name,
        userProfile?.username,
      ]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);
      if (candidates.length === 0) return true;
      const ownerCompact = ownerClean.replace(/\s+/g, '');
      return candidates.some(
        (c) => c === ownerClean || c.replace(/\s+/g, '') === ownerCompact
      );
    },
    [currentUser, loginUsername, userProfile]
  );

  const refreshLocalDrafts = useCallback(() => {
    const localList = readLocalPendingDrafts();
    setPendingDrafts((prev) => {
      const serverOnly = (prev || []).filter((d) => d && d._source === 'server');
      const map = new Map();
      serverOnly.forEach((d) => map.set(d.draft_key, d));
      localList.forEach((d) => {
        if (d && d.draft_key) {
          const existing = map.get(d.draft_key);
          if (!existing || String(d.updated_at || '') >= String(existing.updated_at || '')) {
            map.set(d.draft_key, { ...d, _source: 'local' });
          }
        }
      });
      return Array.from(map.values());
    });
  }, []);

  const loadData = useCallback(async () => {
    const isStaff = userRole === 'staff';
    const isTeamLead = userRole === 'team_lead';
    const activeUsername = loginUsername || currentUser || '';
    const queryParams = (isStaff || isTeamLead)
      ? { role: userRole, branch: currentSheet, username: activeUsername }
      : { branch: currentSheet };

    // Refresh staff permissions live so Admin toggle takes effect immediately
    let effectiveBillingAccess = userRole !== 'staff' || canAccessBilling;
    if (isStaff) {
      try {
        const permRes = await getMyPermissions();
        if (permRes?.data && typeof permRes.data.can_access_billing === 'boolean') {
          effectiveBillingAccess = permRes.data.can_access_billing;
          setCanAccessBilling(effectiveBillingAccess);
          if (!effectiveBillingAccess && currentTab === 'billing') {
            setCurrentTab('transactions');
          }
        }
      } catch {
        // ignore if offline / mocked
      }
    } else {
      setCanAccessBilling(true);
    }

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

    // 4. Fetch billing transactions (skip if staff without billing access)
    if (!isStaff || effectiveBillingAccess) {
      try {
        const billRes = await getBillingTransactions(queryParams);
        if (Array.isArray(billRes.data)) {
          setBillingTransactions(billRes.data);
        }
      } catch (bErr) {
        console.warn('Could not fetch billing transactions:', bErr);
      }
    } else {
      setBillingTransactions([]);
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

    // 7b. Fetch Salary Payouts (Admin only for P&L / Payroll overview)
    if (userRole === 'admin') {
      try {
        const salRes = await getSalaryPayouts({ branch: currentSheet });
        if (Array.isArray(salRes?.data)) {
          setSalaryPayouts(salRes.data);
        }
      } catch {
        // ignore if offline
      }
    }

    // 8. Fetch Pending Transaction Drafts (merged with localStorage power-cut drafts)
    try {
      const draftRes = await getPendingDrafts(queryParams);
      const serverDrafts = Array.isArray(draftRes?.data)
        ? draftRes.data.map((d) => ({ ...d, _source: 'server' }))
        : [];
      const localDrafts = readLocalPendingDrafts();
      const map = new Map();
      serverDrafts.forEach((d) => {
        if (d && d.draft_key) map.set(d.draft_key, d);
      });
      localDrafts.forEach((d) => {
        if (d && d.draft_key) {
          const existing = map.get(d.draft_key);
          if (!existing || String(d.updated_at || '') >= String(existing.updated_at || '')) {
            map.set(d.draft_key, { ...d, _source: 'local' });
          }
        }
      });
      setPendingDrafts(Array.from(map.values()));
    } catch {
      refreshLocalDrafts();
    }
  }, [userRole, currentSheet, currentUser, loginUsername, canAccessBilling, currentTab, refreshLocalDrafts]);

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

  // Dynamically filter transactions according to selected branch, role, and logged-in person
  const branchTransactions = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return transactions.filter((tx) => {
      const b = (tx.branch || '').toLowerCase();
      const target = currentSheet.toLowerCase();
      const matchBranch = b ? (b.includes(target) || target.includes(b)) : target === 'vijayawada';
      if (!matchBranch) return false;
      if (userRole === 'staff' || userRole === 'team_lead') {
        return tx.date === todayStr && matchesLoggedInUser(tx.client_name);
      }
      return true;
    });
  }, [transactions, currentSheet, userRole, matchesLoggedInUser]);

  const branchBillingTransactions = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return billingTransactions.filter((tx) => {
      const b = (tx.branch || '').toLowerCase();
      const target = currentSheet.toLowerCase();
      const matchBranch = b ? (b.includes(target) || target.includes(b)) : target === 'vijayawada';
      if (!matchBranch) return false;
      if (userRole === 'staff' || userRole === 'team_lead') {
        return tx.date === todayStr && matchesLoggedInUser(tx.employee_name);
      }
      return true;
    });
  }, [billingTransactions, currentSheet, userRole, matchesLoggedInUser]);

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
        return String(rec.date || '').slice(0, 10) === todayStr && matchesLoggedInUser(rec.staff_name);
      }
      return true;
    });
  }, [cardToCardPayments, currentSheet, userRole, matchesLoggedInUser]);

  const branchPendingDrafts = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return (pendingDrafts || []).filter((d) => {
      if (!d || d.status === 'COMPLETED') return false;
      const b = (d.branch || '').toLowerCase();
      const target = currentSheet.toLowerCase();
      const matchBranch = b ? (b.includes(target) || target.includes(b)) : target === 'vijayawada';
      if (!matchBranch) return false;
      if (userRole === 'staff' || userRole === 'team_lead') {
        const dt = String(d.date || d.updated_at || '').slice(0, 10);
        if (dt && dt !== todayStr) return false;
        return matchesLoggedInUser(d.username || d.staff_name);
      }
      return true;
    });
  }, [pendingDrafts, currentSheet, userRole, matchesLoggedInUser]);

  const pendingTransactionsCount = useMemo(
    () =>
      computePendingTransactionsSummary({
        drafts: branchPendingDrafts,
        transactions: branchTransactions,
        billingTransactions: branchBillingTransactions,
        showBillingItems: userRole !== 'staff' || canAccessBilling,
      }).totalPendingCount,
    [branchPendingDrafts, branchTransactions, branchBillingTransactions, userRole, canAccessBilling]
  );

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
    setCanAccessBilling(false);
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
            canAccessBilling,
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
  }, [isAuthenticated, userRole, currentUser, loginUsername, userProfile, canAccessBilling, currentTab, currentSheet, sessionExpiresAt]);

  const handleLogin = (role, branch, name, username, profile = null) => {
    const assignedRole = role || 'staff';
    const assignedBranch = branch || 'Vijayawada';
    const assignedName = name || 'Administrator';
    const loginUser = username || assignedName;
    const defaultTab = assignedRole === 'admin' ? 'dashboard' : 'transactions';
    const expiresAt = Date.now() + SESSION_TIMEOUT_MS;
    const billingAllowed = assignedRole !== 'staff' || Boolean(profile?.can_access_billing);

    setUserRole(assignedRole);
    setCurrentSheet(assignedBranch);
    setCurrentUser(assignedName);
    setLoginUsername(loginUser);
    setUserProfile(profile);
    setCanAccessBilling(billingAllowed);
    setSessionExpiresAt(expiresAt);
    setCurrentTab(defaultTab);
    setAuthHeaders({
      role: assignedRole,
      branch: assignedBranch,
      username: loginUser,
      token: profile?.token || '',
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
          canAccessBilling: billingAllowed,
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
    if (!isTabAllowedForRole(userRole, tab, canAccessBilling)) {
      return;
    }
    setCurrentTab(tab);
  };

  const handleResumePendingItem = useCallback(
    (payload) => {
      if (!payload) return;
      const targetTab = payload.targetTab || 'transactions';
      if (!isTabAllowedForRole(userRole, targetTab, canAccessBilling)) {
        return;
      }
      setResumeRequest({ ...payload, _ts: Date.now() });
      setCurrentTab(targetTab);
    },
    [userRole, canAccessBilling]
  );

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
        pendingTransactionsCount={pendingTransactionsCount}
        canAccessBilling={canAccessBilling}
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
              cardToCardPayments={branchCardToCard}
              activeBranch={currentSheet} 
            />
          )}
          {currentTab === 'transactions' && (
            <TransactionsTable 
              transactions={branchTransactions} 
              billingTransactions={branchBillingTransactions}
              cardToCardPayments={branchCardToCard}
              currentSheet={currentSheet} 
              role={userRole} 
              currentUser={currentUser}
              loginUsername={loginUsername}
              reloadData={loadData} 
              directory={branchDirectory}
              platformCharges={platformCharges}
              resumeRequest={resumeRequest?.targetTab === 'transactions' ? resumeRequest : null}
              onClearResumeRequest={() => setResumeRequest(null)}
              onDraftsChanged={refreshLocalDrafts}
            />
          )}
          {currentTab === 'pending' && (
            <PendingTransactions
              drafts={branchPendingDrafts}
              transactions={branchTransactions}
              billingTransactions={branchBillingTransactions}
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              canAccessBilling={canAccessBilling}
              onResume={handleResumePendingItem}
              onReload={loadData}
              onDraftsChanged={refreshLocalDrafts}
            />
          )}
          {currentTab === 'cash' && (
            <CashManager
              transactions={branchTransactions}
              billingTransactions={branchBillingTransactions}
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              reloadData={loadData}
            />
          )}
          {currentTab === 'qr' && (
            <QrManager
              transactions={branchTransactions}
              billingTransactions={branchBillingTransactions}
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              reloadData={loadData}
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
              canAccessBilling={canAccessBilling}
              reloadData={loadData}
              resumeRequest={resumeRequest?.targetTab === 'billing' ? resumeRequest : null}
              onClearResumeRequest={() => setResumeRequest(null)}
            />
          )}
          {currentTab === 'card-to-card' && (
            <CardToCardPayment
              cardToCardPayments={branchCardToCard}
              transactions={branchTransactions}
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              loginUsername={loginUsername}
              directory={branchDirectory}
              platformCharges={platformCharges}
              reloadData={loadData}
              resumeRequest={resumeRequest?.targetTab === 'card-to-card' ? resumeRequest : null}
              onClearResumeRequest={() => setResumeRequest(null)}
              onDraftsChanged={refreshLocalDrafts}
            />
          )}
          {currentTab === 'wallet-to-account' && (
            <WalletToAccountManager
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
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
          {currentTab === 'targets-performance' && (
            <TargetsPerformanceManager
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              directory={branchDirectory}
              reloadData={loadData}
            />
          )}
          {currentTab === 'expenses' && (userRole === 'admin' || userRole === 'team_lead') && (
            <ExpensesManager
              expenses={branchExpenses}
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              reloadData={loadData}
            />
          )}
          {currentTab === 'communications' && (
            <CommunicationsManager
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              loginUsername={loginUsername}
            />
          )}
          {currentTab === 'audit-logs' && userRole === 'admin' && (
            <AuditLogViewer activeBranch={currentSheet} role={userRole} />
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
              cardToCardPayments={cardToCardPayments}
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
              cardToCardPayments={branchCardToCard}
              expenses={branchExpenses}
              salaryPayouts={salaryPayouts}
              activeBranch={currentSheet}
              role={userRole}
            />
          )}
        </div>
      </main>
    </div>
  );
}
