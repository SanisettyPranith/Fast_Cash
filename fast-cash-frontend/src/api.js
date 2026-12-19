import axios from 'axios';

const rawApiUrl = process.env.REACT_APP_API_URL || 'http://127.0.0.1:8000/api/';
export const API_BASE_URL = rawApiUrl.endsWith('/') ? rawApiUrl : `${rawApiUrl}/`;
export const MEDIA_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

export const resolveMediaUrl = (url) => {
    if (!url) return '';
    if (/^(https?:|data:|blob:)/i.test(url)) return url;
    return `${MEDIA_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
};

export const getDeviceId = () => {
    const key = 'fastcash_device_id';
    try {
        let id = window.localStorage.getItem(key);
        if (!id) {
            const rand =
                typeof crypto !== 'undefined' && crypto.randomUUID
                    ? crypto.randomUUID()
                    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
            id = `fc-dev-${rand}`;
            window.localStorage.setItem(key, id);
        }
        return id;
    } catch {
        return 'fc-dev-ephemeral';
    }
};

const API = axios.create({
    baseURL: API_BASE_URL,
});

export const setAuthHeaders = ({ role, branch, username, token } = {}) => {
    const deviceId = getDeviceId();
    const targets = [API.defaults.headers.common, axios.defaults.headers.common];
    targets.forEach((headers) => {
        if (!headers) return;
        headers['X-Device-Id'] = deviceId;
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        } else if (role === undefined && branch === undefined && username === undefined) {
            delete headers['Authorization'];
        }
        if (role) {
            headers['X-User-Role'] = role;
        } else {
            delete headers['X-User-Role'];
        }
        if (branch) {
            headers['X-User-Branch'] = branch;
        } else {
            delete headers['X-User-Branch'];
        }
        if (username) {
            headers['X-User-Name'] = username;
        } else {
            delete headers['X-User-Name'];
        }
    });
};

export const loginUser = (data) => API.post('login/', data);
export const resetAdminPassword = (data) => API.post('admin-password/reset/', data);
export const getMyPermissions = () => API.get('my-permissions/');
export const getMyThemePreference = () => API.get('my-preferences/theme/');
export const updateMyThemePreference = (preferred_theme) => API.patch('my-preferences/theme/', { preferred_theme });
export const lookupCustomerHistory = (params) => API.get('customer-lookup/', { params });

export const getTransactions = (params) => API.get('transactions/', { params });
export const createTransaction = (data) => API.post('transactions/', data);
export const updateTransaction = (id, data) => API.patch(`transactions/${id}/`, data);
export const addTransactionPayout = (id, data) => API.post(`transactions/${id}/add-payout/`, data);
export const deleteTransaction = (id) => API.delete(`transactions/${id}/`);

export const getDirectory = (params) => API.get('directory/', { params });
export const createDirectory = (data) => API.post('directory/', data);
export const updateDirectory = (id, data) => API.patch(`directory/${id}/`, data);
export const deleteDirectory = (id) => API.delete(`directory/${id}/`);
export const resetEmployeeDevice = (id) => API.post(`directory/${id}/reset-device/`);

export const getPlatformCharges = () => API.get('platform-charges/');
export const createPlatformCharge = (data) => API.post('platform-charges/', data);
export const updatePlatformCharge = (id, data) => API.patch(`platform-charges/${id}/`, data);
export const deletePlatformCharge = (id) => API.delete(`platform-charges/${id}/`);

export const getBillingTransactions = (params) => API.get('billing/', { params });
export const createBillingTransaction = (data) => API.post('billing/', data);
export const updateBillingTransaction = (id, data) => API.patch(`billing/${id}/`, data);
export const addBillingPayout = (id, data) => API.post(`billing/${id}/add-payout/`, data);
export const deleteBillingTransaction = (id) => API.delete(`billing/${id}/`);

export const getBillingApprovals = (params) => API.get('billing-approvals/', { params });

export const getBranchConfigs = (params) => API.get('branch-config/', { params });
export const updateBranchConfig = (id, data) => API.patch(`branch-config/${id}/`, data);
export const getMyNetworkIp = () => API.get('branch-config/my-network/');

export const getAttendanceRecords = (params) => API.get('attendance/', { params });
export const selfCheckInAttendance = (data) => API.post('attendance/check-in/', data);
export const selfCheckOutAttendance = (data) => API.post('attendance/check-out/', data);
export const adminMarkAttendance = (data) => API.post('attendance/admin-mark/', data);
export const finalizeDayAttendance = (data) => API.post('attendance/finalize-day/', data);
export const getAttendanceSummary = (params) => API.get('attendance/summary/', { params });

export const getExpenses = (params) => API.get('expenses/', { params });
export const createExpense = (data) => API.post('expenses/', data);
export const updateExpense = (id, data) => API.patch(`expenses/${id}/`, data);
export const deleteExpense = (id) => API.delete(`expenses/${id}/`);
export const setExpenseStatus = (id, status) => API.post(`expenses/${id}/set-status/`, { status });

export const getGatewayWallets = (params) => API.get('gateway-wallets/', { params });
export const getWalletHistory = (params) => API.get('wallet-history/', { params });
export const topUpGatewayWallet = (data) => API.post('gateway-wallets/topup/', data);
export const getWalletLedger = (params) => API.get('wallet-ledger/', { params });

export const getTodayIST = () => {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch {
    return new Date().toISOString().split('T')[0];
  }
};

export const getBankAccounts = (params) => API.get('bank-accounts/', { params });
export const createBankAccount = (data) => API.post('bank-accounts/', data);
export const updateBankAccount = (id, data) => API.patch(`bank-accounts/${id}/`, data);
export const deleteBankAccount = (id) => API.delete(`bank-accounts/${id}/`);

export const getCardToCardPayments = (params) => API.get('card-to-card/', { params });
export const createCardToCardPayment = (data) => API.post('card-to-card/', data);
export const updateCardToCardPayment = (id, data) => API.patch(`card-to-card/${id}/`, data);
export const deleteCardToCardPayment = (id) => API.delete(`card-to-card/${id}/`);
export const addCardToCardPayout = (id, data) => API.post(`card-to-card/${id}/add-payout/`, data);

export const getPendingDrafts = (params) => API.get('pending-drafts/', { params });
export const autosavePendingDraft = (data) => API.post('pending-drafts/autosave/', data);
export const discardPendingDraft = (draftKey) => API.post('pending-drafts/discard/', { draft_key: draftKey });

const LOCAL_PENDING_DRAFTS_KEY = 'fastcash_pending_drafts_v1';

export const readLocalPendingDrafts = () => {
  try {
    const raw = window.localStorage.getItem(LOCAL_PENDING_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const saveLocalPendingDraft = (draft) => {
  if (!draft || !draft.draft_key) return;
  try {
    const existing = readLocalPendingDrafts().filter((d) => d && d.draft_key !== draft.draft_key);
    const next = [{ ...draft, updated_at: new Date().toISOString() }, ...existing].slice(0, 30);
    window.localStorage.setItem(LOCAL_PENDING_DRAFTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
};

export const removeLocalPendingDraft = (draftKey) => {
  if (!draftKey) return;
  try {
    const next = readLocalPendingDrafts().filter((d) => d && d.draft_key !== draftKey);
    window.localStorage.setItem(LOCAL_PENDING_DRAFTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
};

export const getDebtsSummary = (params) => API.get('debts/summary/', { params });
export const recordDebtPayment = (data) => API.post('debts/record-payment/', data);
export const addDebtCharge = (data) => API.post('debts/add-charge/', data);
export const deleteDebtCharge = (id) => API.delete(`debt-charges/${id}/`);
export const deleteDebtPayment = (id) => API.delete(`debt-payments/${id}/`);

export const getRegistrations = (params) => API.get('registrations/', { params });
export const createRegistration = (formData) => API.post('registrations/', formData);
export const addCustomerCard = (customerId, data) => API.post(`registrations/${customerId}/add-card/`, data);
export const deleteRegistration = (id) => API.delete(`registrations/${id}/`);

export const setTransactionSettlement = (id, data) => API.post(`transactions/${id}/set-settlement/`, data);
export const setCardToCardSettlement = (id, data) => API.post(`card-to-card/${id}/set-settlement/`, data);
export const setBillingSettlement = (id, data) => API.post(`billing/${id}/set-settlement/`, data);
export const reconcileWalletEntry = (id, data) => API.post(`wallet-ledger/${id}/reconcile/`, data);

export const getCashShifts = (params) => API.get('cash-shifts/', { params });
export const createCashShiftClose = (data) => API.post('cash-shifts/', data);

export const getSalaryPayouts = (params) => API.get('salary-payouts/', { params });
export const generateSalaryPayouts = (data) => API.post('salary-payouts/generate-month/', data);
export const recordSalaryPayment = (id, data) => API.post(`salary-payouts/${id}/record-payment/`, data);

export const getInternalMessages = (params) => API.get('messages/', { params });
export const createInternalMessage = (data) => API.post('messages/', data);
export const acknowledgeInternalMessage = (id) => API.post(`messages/${id}/acknowledge/`);
export const replyInternalMessage = (id, text) => API.post(`messages/${id}/reply/`, { text });
export const resolveInternalMessage = (id) => API.post(`messages/${id}/resolve/`);

export const getAuditLogs = (params) => API.get('audit-logs/', { params });
export const getProfitReport = (params) => API.get('profit-report/', { params });

export const formatTimestampIST = (isoStr, { timeOnly = false, includeDate = true } = {}) => {
  if (!isoStr) return '—';
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return String(isoStr);
    if (timeOnly) {
      return dt.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    }
    if (!includeDate) {
      return dt.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      });
    }
    return dt.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return String(isoStr);
  }
};

export const getInactivityConfig = () => API.get('inactivity/config/');
export const updateInactivityConfig = (data) => API.patch('inactivity/config/', data);
export const getInactivityAlerts = (params) => API.get('inactivity/alerts/', { params });
export const acknowledgeInactivityAlert = (id, data = {}) => API.post(`inactivity/alerts/${id}/acknowledge/`, data);

export const getBackdateApprovals = (params) => API.get('backdate-approvals/', { params });
export const createBackdateApproval = (data) => API.post('backdate-approvals/', data);
export const approveBackdateRequest = (id) => API.post(`backdate-approvals/${id}/approve/`);
export const rejectBackdateRequest = (id, rejection_note = '') => API.post(`backdate-approvals/${id}/reject/`, { rejection_note });

export const getTargets = (params) => API.get('targets/', { params });
export const createTarget = (data) => API.post('targets/', data);
export const updateTarget = (id, data) => API.patch(`targets/${id}/`, data);
export const deleteTarget = (id) => API.delete(`targets/${id}/`);
export const evaluateAllTargets = (data = {}) => API.post('targets/evaluate-all/', data);
export const getMyTargetProgress = (params) => API.get('targets/my-progress/', { params });

export const getAchievementBonuses = (params) => API.get('achievement-bonuses/', { params });
export const createAchievementBonus = (data) => API.post('achievement-bonuses/', data);
export const syncBonusToSalary = (id) => API.post(`achievement-bonuses/${id}/sync-to-salary/`);
export const deleteAchievementBonus = (id) => API.delete(`achievement-bonuses/${id}/`);

export const getBanks = () => API.get('banks/');
export const createBank = (data) => API.post('banks/', data);

export const exportWalletLedgerCsv = (params) => API.get('wallet-ledger/export-csv/', { params, responseType: 'blob' });
export const exportCashExcel = (params) => API.get('cash/export-excel/', { params, responseType: 'blob' });
export const exportQrExcel = (params) => API.get('qr/export-excel/', { params, responseType: 'blob' });
export const exportDebtsExcel = (params) => API.get('debts/export-excel/', { params, responseType: 'blob' });

export const escapeCSV = (value) => {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

export const downloadBlobFile = (blobData, filename) => {
  const blob = blobData instanceof Blob ? blobData : new Blob([blobData]);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportRowsToExcelXML = (filename, sheets) => {
  const xmlEsc = (val) => String(val === null || val === undefined ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const worksheets = (sheets || []).map((sheet, idx) => {
    const title = xmlEsc(String(sheet.title || `Sheet${idx + 1}`).slice(0, 31));
    const headerRow = (sheet.headers || []).length
      ? `<Row>${sheet.headers.map((h) => `<Cell><Data ss:Type="String">${xmlEsc(h)}</Data></Cell>`).join('')}</Row>`
      : '';
    const dataRows = (sheet.rows || []).map((row) => {
      const cells = (row || []).map((cell) => {
        const isNum = typeof cell === 'number' && Number.isFinite(cell);
        return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${xmlEsc(cell)}</Data></Cell>`;
      }).join('');
      return `<Row>${cells}</Row>`;
    }).join('');
    const totalsRow = sheet.totals
      ? `<Row>${sheet.totals.map((cell) => {
          const isNum = typeof cell === 'number' && Number.isFinite(cell);
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${xmlEsc(cell)}</Data></Cell>`;
        }).join('')}</Row>`
      : '';
    return `<Worksheet ss:Name="${title}"><Table>${headerRow}${dataRows}${totalsRow}</Table></Worksheet>`;
  }).join('');
  const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${worksheets}</Workbook>`;
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  downloadBlobFile(blob, filename);
};

export const floorRupees = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(Number(num.toFixed(2)));
};

export default API;
