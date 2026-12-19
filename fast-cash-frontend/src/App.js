import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Login from './components/Login';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import StaffDashboard from './components/StaffDashboard';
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
import WalletHistory from './components/WalletHistory';
import CommunicationsManager from './components/CommunicationsManager';
import AuditLogViewer from './components/AuditLogViewer';
import TargetsPerformanceManager from './components/TargetsPerformanceManager';
import GamesHub from './components/GamesHub';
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
  updateMyThemePreference,
  getSalaryPayouts,
  getBackdateApprovals,
  getBanks,
  readLocalPendingDrafts,
  setAuthHeaders 
} from './api';

const AUTH_SESSION_KEY = 'fastcash_auth_session';
const THEME_STORAGE_KEY = 'fastcash_theme';
const SESSION_TIMEOUT_MS = 60 * 60 * 1000;

const isTabAllowedForRole = (role, tab, canAccessBilling = false) => {
  if (!tab) return false;
  if (role === 'admin') return true;
  if (role === 'team_lead') {
    return ['dashboard', 'transactions', 'pending', 'cash', 'qr', 'billing', 'card-to-card', 'wallet-history', 'wallet-to-account', 'registration', 'attendance', 'targets-performance', 'expenses', 'communications', 'debts', 'charges', 'reports', 'games'].includes(tab);
  }
  const staffTabs = ['dashboard', 'transactions', 'pending', 'cash', 'qr', 'card-to-card', 'wallet-history', 'wallet-to-account', 'registration', 'attendance', 'targets-performance', 'communications', 'debts', 'reports', 'games'];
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
    return 'dashboard';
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
  const [banks, setBanks] = useState([]);
  const [pendingDrafts, setPendingDrafts] = useState(() => readLocalPendingDrafts());
  const [resumeRequest, setResumeRequest] = useState(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [pendingBackdateCount, setPendingBackdateCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [themeKey, setThemeKey] = useState(() => {
    try {
      return window.localStorage.getItem(THEME_STORAGE_KEY) || 'classic';
    } catch {
      return 'classic';
    }
  });
  const [themeSyncState, setThemeSyncState] = useState({ saving: false, error: '', saved: false });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', themeKey || 'classic');
    }
  }, [themeKey]);

  const handleBankAdded = useCallback((newBank) => {
    const cleanName = String(typeof newBank === 'string' ? newBank : newBank?.name || '').trim().toUpperCase();
    if (!cleanName) return;
    setBanks((prev) => {
      const exists = (prev || []).some((b) => String(b?.name || b).trim().toUpperCase() === cleanName);
      if (exists) return prev;
      const obj = typeof newBank === 'object' && newBank !== null ? { ...newBank, name: cleanName } : { id: Date.now(), name: cleanName, is_active: true };
      return [...(prev || []), obj].sort((a, b) => String(a?.name || a).localeCompare(String(b?.name || b)));
    });
  }, []);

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

    let effectiveBillingAccess = userRole !== 'staff' || canAccessBilling;
    try {
      const permRes = await getMyPermissions();
      if (isStaff && permRes?.data && typeof permRes.data.can_access_billing === 'boolean') {
        effectiveBillingAccess = permRes.data.can_access_billing;
        setCanAccessBilling(effectiveBillingAccess);
        if (!effectiveBillingAccess && currentTab === 'billing') {
          setCurrentTab('transactions');
        }
      }
      if (permRes?.data?.preferred_theme) {
        const dbTheme = String(permRes.data.preferred_theme).trim().toLowerCase();
        if (dbTheme) {
          setThemeKey(dbTheme);
          try {
            window.localStorage.setItem(THEME_STORAGE_KEY, dbTheme);
          } catch {
          }
        }
      }
    } catch {
    }
    if (!isStaff) {
      setCanAccessBilling(true);
    }

    const canViewDir = userRole === 'admin' || userRole === 'team_lead';
    const canViewBilling = !isStaff || effectiveBillingAccess;

    const [
      txnRes,
      dirRes,
      chargesRes,
      banksRes,
      billRes,
      appRes,
      bdRes,
      expRes,
      c2cRes,
      salRes,
      draftRes,
    ] = await Promise.allSettled([
      getTransactions(queryParams),
      canViewDir ? getDirectory() : Promise.resolve(null),
      getPlatformCharges(),
      getBanks(),
      canViewBilling ? getBillingTransactions(queryParams) : Promise.resolve(null),
      canViewDir ? getBillingApprovals({ branch: currentSheet, status: 'PENDING' }) : Promise.resolve(null),
      getBackdateApprovals({ branch: currentSheet, status: 'PENDING' }),
      getExpenses(queryParams),
      getCardToCardPayments(queryParams),
      userRole === 'admin' ? getSalaryPayouts({ branch: currentSheet }) : Promise.resolve(null),
      getPendingDrafts(queryParams),
    ]);

    if (txnRes.status === 'fulfilled' && Array.isArray(txnRes.value?.data)) {
      setTransactions(txnRes.value.data);
    }

    if (canViewDir) {
      if (dirRes.status === 'fulfilled' && Array.isArray(dirRes.value?.data)) {
        setDirectory(dirRes.value.data);
      }
    } else {
      setDirectory([
        {
          ...(userProfile || {}),
          id: userProfile?.id || 1,
          name: currentUser,
          username: loginUsername || currentUser,
          branch: currentSheet,
          is_active: true,
        },
      ]);
    }

    if (chargesRes.status === 'fulfilled' && Array.isArray(chargesRes.value?.data)) {
      setPlatformCharges(chargesRes.value.data);
    }

    if (banksRes.status === 'fulfilled' && Array.isArray(banksRes.value?.data)) {
      setBanks(banksRes.value.data);
    }

    if (canViewBilling) {
      if (billRes.status === 'fulfilled' && Array.isArray(billRes.value?.data)) {
        setBillingTransactions(billRes.value.data);
      }
    } else {
      setBillingTransactions([]);
    }

    if (canViewDir) {
      if (appRes.status === 'fulfilled' && Array.isArray(appRes.value?.data)) {
        setPendingApprovalsCount(appRes.value.data.length);
      }
    } else {
      setPendingApprovalsCount(0);
    }

    if (bdRes.status === 'fulfilled' && Array.isArray(bdRes.value?.data)) {
      setPendingBackdateCount(bdRes.value.data.length);
    } else {
      setPendingBackdateCount(0);
    }

    if (expRes.status === 'fulfilled' && Array.isArray(expRes.value?.data)) {
      setExpenses(expRes.value.data);
    }

    if (c2cRes.status === 'fulfilled' && Array.isArray(c2cRes.value?.data)) {
      setCardToCardPayments(c2cRes.value.data);
    }

    if (userRole === 'admin' && salRes.status === 'fulfilled' && Array.isArray(salRes.value?.data)) {
      setSalaryPayouts(salRes.value.data);
    }

    if (draftRes.status === 'fulfilled') {
      const serverDrafts = Array.isArray(draftRes.value?.data)
        ? draftRes.value.data.map((d) => ({ ...d, _source: 'server' }))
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
    } else {
      refreshLocalDrafts();
    }
  }, [userRole, currentSheet, currentUser, loginUsername, userProfile, canAccessBilling, currentTab, refreshLocalDrafts]);

  useEffect(() => {
    if (isAuthenticated) {
      loadData();
    }
  }, [isAuthenticated, loadData]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    const timer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      const isApprover = userRole === 'admin' || userRole === 'team_lead';
      const [appRes, bdRes] = await Promise.allSettled([
        isApprover ? getBillingApprovals({ branch: currentSheet, status: 'PENDING' }) : Promise.resolve(null),
        getBackdateApprovals({ branch: currentSheet, status: 'PENDING' }),
      ]);
      if (isApprover && appRes.status === 'fulfilled' && Array.isArray(appRes.value?.data)) {
        setPendingApprovalsCount(appRes.value.data.length);
      }
      if (bdRes.status === 'fulfilled' && Array.isArray(bdRes.value?.data)) {
        setPendingBackdateCount(bdRes.value.data.length);
      }
    }, 10000);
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
        const entryDt = String(d.form_data?.entryDate || d.date || '').slice(0, 10);
        const isBackdatedDraft = Boolean(d.form_data?.unlockBackdate || (entryDt && entryDt < todayStr));
        const dt = String(d.date || d.updated_at || '').slice(0, 10);
        if (!isBackdatedDraft && dt && dt !== todayStr) return false;
        return matchesLoggedInUser(d.username || d.staff_name);
      }
      return true;
    });
  }, [pendingDrafts, currentSheet, userRole, matchesLoggedInUser]);

  const myMonthlyStats = useMemo(() => {
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const targetBranch = currentSheet.toLowerCase();
    const matchesBranch = (rawB) => {
      const b = String(rawB || '').toLowerCase();
      return b ? (b.includes(targetBranch) || targetBranch.includes(b)) : targetBranch === 'vijayawada';
    };

    const mSwipes = (transactions || []).filter((tx) => {
      if (!matchesBranch(tx.branch)) return false;
      if (!String(tx.date || '').startsWith(monthPrefix)) return false;
      return matchesLoggedInUser(tx.client_name);
    });
    const mC2C = (cardToCardPayments || []).filter((c) => {
      if (!matchesBranch(c.branch)) return false;
      if (!String(c.date || '').startsWith(monthPrefix)) return false;
      return matchesLoggedInUser(c.staff_name);
    });
    const mBills = (billingTransactions || []).filter((b) => {
      if (!matchesBranch(b.branch)) return false;
      if (!String(b.date || '').startsWith(monthPrefix)) return false;
      return matchesLoggedInUser(b.employee_name);
    });

    const swipeVol = mSwipes.reduce((acc, tx) => acc + (Number(tx.amount) || 0), 0);
    const c2cVol = mC2C.reduce((acc, c) => acc + (Number(c.principal_amount) || 0), 0);
    const billVol = mBills.reduce((acc, b) => {
      const v = Number(b.total_swipe_amount || 0) > 0 ? Number(b.total_swipe_amount) : Number(b.total_bill_amount || 0);
      return acc + v;
    }, 0);

    return {
      month: monthPrefix,
      swipeVol,
      c2cVol,
      billVol,
      totalVol: swipeVol + c2cVol + billVol,
      totalCount: mSwipes.length + mC2C.length + mBills.length,
    };
  }, [transactions, cardToCardPayments, billingTransactions, currentSheet, matchesLoggedInUser]);

  const pendingTransactionsCount = useMemo(
    () =>
      computePendingTransactionsSummary({
        drafts: branchPendingDrafts,
        transactions: branchTransactions,
        billingTransactions: branchBillingTransactions,
        showBillingItems: userRole !== 'staff' || canAccessBilling,
      }).totalPendingCount + pendingBackdateCount,
    [branchPendingDrafts, branchTransactions, branchBillingTransactions, userRole, canAccessBilling, pendingBackdateCount]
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
    setSidebarCollapsed(false);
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
    const defaultTab = 'dashboard';
    const expiresAt = Date.now() + SESSION_TIMEOUT_MS;
    const billingAllowed = assignedRole !== 'staff' || Boolean(profile?.can_access_billing);

    setUserRole(assignedRole);
    setCurrentSheet(assignedBranch);
    setCurrentUser(assignedName);
    setLoginUsername(loginUser);
    setUserProfile(profile);
    setCanAccessBilling(billingAllowed);
    setSessionExpiresAt(expiresAt);
    setSidebarCollapsed(false);
    setThemeSyncState({ saving: false, error: '', saved: false });
    if (profile?.preferred_theme) {
      const dbTheme = String(profile.preferred_theme).trim().toLowerCase();
      setThemeKey(dbTheme);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, dbTheme);
      } catch {
      }
    }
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

  const handleOrbitNavigate = useCallback(
    (tab) => {
      if (!isTabAllowedForRole(userRole, tab, canAccessBilling)) {
        return;
      }
      setCurrentTab(tab);
      setSidebarCollapsed(true);
    },
    [userRole, canAccessBilling]
  );

  const handleChangeTheme = useCallback(
    async (nextTheme) => {
      const chosen = String(nextTheme || 'classic').trim().toLowerCase() || 'classic';
      const previousTheme = themeKey;
      setThemeKey(chosen);
      setThemeSyncState({ saving: true, error: '', saved: false });
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, chosen);
      } catch {
      }
      if (!isAuthenticated) {
        setThemeSyncState({ saving: false, error: '', saved: false });
        return;
      }
      try {
        const res = await updateMyThemePreference(chosen);
        const persisted = String(res?.data?.preferred_theme || chosen).trim().toLowerCase();
        setThemeKey(persisted);
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, persisted);
        } catch {
        }
        setThemeSyncState({ saving: false, error: '', saved: true });
      } catch (err) {
        if (err?.response) {
          setThemeKey(previousTheme);
          try {
            window.localStorage.setItem(THEME_STORAGE_KEY, previousTheme);
          } catch {
          }
          setThemeSyncState({
            saving: false,
            error: err?.response?.data?.detail || 'Failed to save theme preference. Reverted.',
            saved: false,
          });
        } else {
          setThemeSyncState({ saving: false, error: '', saved: false });
        }
      }
    },
    [themeKey, isAuthenticated]
  );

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

  const handleSetCurrentSheet = (newSheet) => {
    if (userRole === 'staff') {
      return;
    }
    setCurrentSheet(newSheet);
    setAuthHeaders({
      role: userRole,
      branch: newSheet,
      username: loginUsername || currentUser || 'Administrator',
      token: userProfile?.token || '',
    });
  };

  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <div
      data-theme={themeKey}
      className="app-shell bg-slate-50 text-slate-800 antialiased h-screen flex overflow-hidden w-full relative"
    >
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
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />
      <main className="flex-1 flex flex-col min-w-0 bg-slate-100 overflow-hidden">
        <Header
          activeBranch={currentSheet}
          role={userRole}
          onMenuClick={() => setMobileMenuOpen((prev) => !prev)}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
          themeKey={themeKey}
          themeSyncState={themeSyncState}
          onChangeTheme={handleChangeTheme}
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
          {currentTab === 'dashboard' && (userRole === 'staff' || userRole === 'team_lead') && (
            <StaffDashboard
              activeBranch={currentSheet}
              role={userRole}
              currentUser={currentUser}
              loginUsername={loginUsername}
              transactions={branchTransactions}
              billingTransactions={branchBillingTransactions}
              cardToCardPayments={branchCardToCard}
              monthlyStats={myMonthlyStats}
              pendingTransactionsCount={pendingTransactionsCount}
              canAccessBilling={canAccessBilling}
              themeKey={themeKey}
              themeSyncState={themeSyncState}
              onChangeTheme={handleChangeTheme}
              onNavigate={handleSetCurrentTab}
              onOrbitNavigate={handleOrbitNavigate}
              onReload={loadData}
            />
          )}
          {currentTab === 'games' && <GamesHub />}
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
              banks={banks}
              onBankAdded={handleBankAdded}
              resumeRequest={resumeRequest?.targetTab === 'transactions' ? resumeRequest : null}
              onClearResumeRequest={() => setResumeRequest(null)}
              onDraftsChanged={refreshLocalDrafts}
              onOpenHistory={() => setCurrentTab('wallet-history')}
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
              banks={banks}
              onBankAdded={handleBankAdded}
              role={userRole}
              currentUser={currentUser}
              canAccessBilling={canAccessBilling}
              reloadData={loadData}
              resumeRequest={resumeRequest?.targetTab === 'billing' ? resumeRequest : null}
              onClearResumeRequest={() => setResumeRequest(null)}
              onOpenHistory={() => setCurrentTab('wallet-history')}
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
              banks={banks}
              onBankAdded={handleBankAdded}
              reloadData={loadData}
              resumeRequest={resumeRequest?.targetTab === 'card-to-card' ? resumeRequest : null}
              onClearResumeRequest={() => setResumeRequest(null)}
              onDraftsChanged={refreshLocalDrafts}
              onOpenHistory={() => setCurrentTab('wallet-history')}
            />
          )}
          {currentTab === 'wallet-history' && (
            <WalletHistory
              activeBranch={currentSheet}
              role={userRole}
              onOpenTransfer={() => setCurrentTab('wallet-to-account')}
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
              banks={banks}
              onBankAdded={handleBankAdded}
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
          {currentTab === 'reports' && (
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
