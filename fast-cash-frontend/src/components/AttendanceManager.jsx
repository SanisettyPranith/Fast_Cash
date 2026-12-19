import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  getDeviceId,
  getBranchConfigs,
  updateBranchConfig,
  getMyNetworkIp,
  getAttendanceRecords,
  selfCheckInAttendance,
  selfCheckOutAttendance,
  adminMarkAttendance,
  finalizeDayAttendance,
  getAttendanceSummary,
  resetEmployeeDevice,
  resolveMediaUrl,
  getSalaryPayouts,
  generateSalaryPayouts,
  recordSalaryPayment,
} from '../api';
import AttendanceSalarySummaryCard from './AttendanceSalarySummaryCard';

const STATUS_BADGE = {
  PRESENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HALF_DAY: 'bg-amber-50 text-amber-800 border-amber-200',
  ABSENT: 'bg-rose-50 text-rose-700 border-rose-200',
  HOLIDAY: 'bg-blue-50 text-blue-700 border-blue-200',
  WEEK_OFF: 'bg-purple-50 text-purple-700 border-purple-200',
};

const STATUS_LABELS = {
  PRESENT: 'Present',
  HALF_DAY: 'Half Day',
  ABSENT: 'Absent',
  HOLIDAY: 'Holiday',
  WEEK_OFF: 'Week Off',
};

const haversineMeters = (lat1, lon1, lat2, lon2) => {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export default function AttendanceManager({
  activeBranch = 'Vijayawada',
  role = 'staff',
  currentUser = '',
  directory = [],
  userProfile = null,
  reloadData,
}) {
  const isAdmin = (role || '').toLowerCase() === 'admin';
  const deviceId = useMemo(() => getDeviceId(), []);
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const defaultMonth = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [historyDateFilter, setHistoryDateFilter] = useState('');
  const [historyEmployeeFilter, setHistoryEmployeeFilter] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('');
  const [records, setRecords] = useState([]);
  const [branchSummaries, setBranchSummaries] = useState([]);
  const [branchConfigs, setBranchConfigs] = useState([]);
  const [detectedIp, setDetectedIp] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Self Check-in & Check-out (Out / Logout Time) state (Staff & Team Lead)
  const [checkInStatus, setCheckInStatus] = useState('PRESENT');
  const [checkInRemarks, setCheckInRemarks] = useState('');
  const [checkOutRemarks, setCheckOutRemarks] = useState('');
  const [gpsCoords, setGpsCoords] = useState({ lat: null, lng: null, accuracy: null, error: '' });
  const [capturingGps, setCapturingGps] = useState(false);
  const [submittingCheckIn, setSubmittingCheckIn] = useState(false);
  const [submittingCheckOut, setSubmittingCheckOut] = useState(false);
  const [finalizingDay, setFinalizingDay] = useState(false);
  const [checkInFeedback, setCheckInFeedback] = useState({ type: '', text: '' });

  // Live Camera Selfie state
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [selfieDataUrl, setSelfieDataUrl] = useState('');
  const [selfieFile, setSelfieFile] = useState(null);

  // Admin: Mark / Edit Attendance state
  const [adminEmpId, setAdminEmpId] = useState('');
  const [adminDate, setAdminDate] = useState(todayStr);
  const [adminStatus, setAdminStatus] = useState('PRESENT');
  const [adminDebits, setAdminDebits] = useState('0');
  const [adminBonus, setAdminBonus] = useState('0');
  const [adminOtHours, setAdminOtHours] = useState('0');
  const [adminOtWages, setAdminOtWages] = useState('0');
  const [adminRemarks, setAdminRemarks] = useState('');
  const [adminSaving, setAdminSaving] = useState(false);
  const [inspectEmpId, setInspectEmpId] = useState('');

  // Admin: Branch Geofence & IP Settings
  const [showGeofenceConfig, setShowGeofenceConfig] = useState(false);
  const [cfgLat, setCfgLat] = useState('');
  const [cfgLng, setCfgLng] = useState('');
  const [cfgRadius, setCfgRadius] = useState('100');
  const [cfgAllowedIps, setCfgAllowedIps] = useState('');
  const [cfgRequireSelfie, setCfgRequireSelfie] = useState(false);
  const [cfgSaving, setCfgSaving] = useState(false);

  // Audit selfie preview modal
  const [previewSelfieUrl, setPreviewSelfieUrl] = useState('');

  // Salary Payouts state
  const [salaryPayouts, setSalaryPayouts] = useState([]);
  const [commissionPct, setCommissionPct] = useState('0');
  const [generatingPayouts, setGeneratingPayouts] = useState(false);
  const [payModalRow, setPayModalRow] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('CASH');
  const [payUtr, setPayUtr] = useState('');
  const [payAdvanceDed, setPayAdvanceDed] = useState('');
  const [payBonusAmt, setPayBonusAmt] = useState('');
  const [payRemarks, setPayRemarks] = useState('');
  const [savingPayout, setSavingPayout] = useState(false);

  const loggedInEmployee = useMemo(() => {
    const clean = (currentUser || '').trim().toLowerCase();
    const matched = (directory || []).find(
      (d) =>
        (d.username || '').trim().toLowerCase() === clean ||
        (d.name || '').trim().toLowerCase() === clean
    );
    if (userProfile && userProfile.id) {
      return { ...(matched || {}), ...userProfile };
    }
    if (matched) return matched;
    if (userProfile && (userProfile.id || userProfile.name)) {
      return userProfile;
    }
    return null;
  }, [directory, currentUser, userProfile]);

  const branchEmployees = useMemo(() => {
    return (directory || []).filter(
      (d) => String(d.category || '').trim().toLowerCase() !== 'admin'
    );
  }, [directory]);

  const historyEmployeeOptions = useMemo(() => {
    const byKey = new Map();
    (branchEmployees || []).forEach((emp) => {
      if (!emp || !emp.name) return;
      const key = String(emp.id ?? emp.name.trim().toLowerCase());
      byKey.set(key, { id: String(emp.id ?? ''), name: emp.name.trim() });
    });
    (records || []).forEach((r) => {
      const name = String(r.employee_name || '').trim();
      if (!name) return;
      const key = String(r.employee ?? name.toLowerCase());
      if (!byKey.has(key)) {
        byKey.set(key, { id: String(r.employee ?? ''), name });
      }
    });
    return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [branchEmployees, records]);

  const filteredRecords = useMemo(() => {
    return (records || []).filter((r) => {
      if (historyDateFilter && String(r.date || '').slice(0, 10) !== historyDateFilter) {
        return false;
      }
      if (historyEmployeeFilter) {
        const recEmpId = r.employee !== undefined && r.employee !== null ? String(r.employee) : '';
        const recEmpName = String(r.employee_name || '').trim().toLowerCase();
        const sel = historyEmployeeFilter.trim();
        if (recEmpId && recEmpId === sel) {
          // matched by employee ID
        } else if (recEmpName !== sel.toLowerCase()) {
          return false;
        }
      }
      if (historyStatusFilter) {
        const st = String(r.status || '').toUpperCase();
        if (historyStatusFilter === 'PAID_LEAVE') {
          if (st !== 'PAID_LEAVE' && st !== 'WEEK_OFF' && st !== 'HOLIDAY') return false;
        } else if (st !== historyStatusFilter) {
          return false;
        }
      }
      return true;
    });
  }, [records, historyDateFilter, historyEmployeeFilter, historyStatusFilter]);

  const selectedHistoryEmpLabel = useMemo(() => {
    if (!historyEmployeeFilter) return '';
    const match = historyEmployeeOptions.find(
      (opt) => (opt.id && opt.id === historyEmployeeFilter) || opt.name === historyEmployeeFilter
    );
    return match ? match.name : historyEmployeeFilter;
  }, [historyEmployeeFilter, historyEmployeeOptions]);

  const attendanceBreakdown = useMemo(() => {
    let present = 0;
    let halfDay = 0;
    let paidLeave = 0;
    let absent = 0;
    (filteredRecords || []).forEach((r) => {
      const st = String(r.status || '').toUpperCase();
      if (st === 'PRESENT') present += 1;
      else if (st === 'HALF_DAY') halfDay += 1;
      else if (st === 'PAID_LEAVE' || st === 'WEEK_OFF' || st === 'HOLIDAY') paidLeave += 1;
      else if (st === 'ABSENT') absent += 1;
    });
    return { present, halfDay, paidLeave, absent, total: (filteredRecords || []).length };
  }, [filteredRecords]);

  const activeConfig = useMemo(() => {
    return (branchConfigs || []).find(
      (c) => String(c.branch || '').toLowerCase() === String(activeBranch || '').toLowerCase()
    ) || null;
  }, [branchConfigs, activeBranch]);

  useEffect(() => {
    if (activeConfig) {
      setCfgLat(activeConfig.latitude !== null && activeConfig.latitude !== undefined ? String(activeConfig.latitude) : '');
      setCfgLng(activeConfig.longitude !== null && activeConfig.longitude !== undefined ? String(activeConfig.longitude) : '');
      setCfgRadius(String(activeConfig.radius_meters || 100));
      setCfgAllowedIps(activeConfig.allowed_ips || '');
      setCfgRequireSelfie(Boolean(activeConfig.require_selfie));
    }
  }, [activeConfig]);

  useEffect(() => {
    if (isAdmin && branchEmployees.length > 0) {
      if (!adminEmpId || !branchEmployees.some((e) => String(e.id) === String(adminEmpId))) {
        setAdminEmpId(String(branchEmployees[0].id));
      }
      if (!inspectEmpId || !branchEmployees.some((e) => String(e.id) === String(inspectEmpId))) {
        setInspectEmpId(String(branchEmployees[0].id));
      }
    }
  }, [isAdmin, branchEmployees, adminEmpId, inspectEmpId]);

  const loadAttendanceData = useCallback(async () => {
    setLoading(true);
    try {
      const params = isAdmin
        ? { branch: activeBranch, month: selectedMonth }
        : { month: selectedMonth };

      const [recRes, cfgRes, ipRes] = await Promise.allSettled([
        getAttendanceRecords(params),
        getBranchConfigs({ branch: activeBranch }),
        getMyNetworkIp(),
      ]);

      if (recRes.status === 'fulfilled' && Array.isArray(recRes.value?.data)) {
        setRecords(recRes.value.data);
      }
      if (cfgRes.status === 'fulfilled' && Array.isArray(cfgRes.value?.data)) {
        setBranchConfigs(cfgRes.value.data);
      }
      if (ipRes.status === 'fulfilled' && ipRes.value?.data?.ip) {
        setDetectedIp(ipRes.value.data.ip);
      }

      if (isAdmin) {
        try {
          const sumRes = await getAttendanceSummary({ branch: activeBranch, month: selectedMonth });
          if (Array.isArray(sumRes?.data)) {
            setBranchSummaries(sumRes.data);
          }
        } catch {
          setBranchSummaries([]);
        }
      }
      try {
        const payRes = await getSalaryPayouts(
          isAdmin ? { branch: activeBranch, month: selectedMonth } : { month: selectedMonth }
        );
        if (Array.isArray(payRes?.data)) {
          setSalaryPayouts(payRes.data);
        }
      } catch {
        // ignore if offline / mocked
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin, activeBranch, selectedMonth]);

  useEffect(() => {
    loadAttendanceData();
  }, [loadAttendanceData, refreshTick]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleCaptureGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsCoords((prev) => ({ ...prev, error: 'Geolocation not supported in this browser.' }));
      return;
    }
    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          error: '',
        });
        setCapturingGps(false);
      },
      (err) => {
        setGpsCoords((prev) => ({
          ...prev,
          error: err.message || 'Location permission denied.',
        }));
        setCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  useEffect(() => {
    if (!isAdmin) {
      handleCaptureGps();
    }
  }, [isAdmin, handleCaptureGps]);

  const startLiveCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live camera API unavailable on this browser/connection. Use Upload Snapshot if needed.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch (err) {
      setCameraError(err.message || 'Could not access front camera. Allow camera permission.');
    }
  };

  const snapSelfiePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 360;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    setSelfieDataUrl(dataUrl);
    setSelfieFile(null);
    stopCamera();
  };

  const todayOwnRecord = useMemo(() => {
    if (!loggedInEmployee) return null;
    return (records || []).find(
      (r) => String(r.date || '').slice(0, 10) === todayStr && Number(r.employee) === Number(loggedInEmployee.id)
    ) || null;
  }, [records, loggedInEmployee, todayStr]);

  const gpsDistanceMeters = useMemo(() => {
    if (
      gpsCoords.lat !== null &&
      gpsCoords.lng !== null &&
      activeConfig &&
      activeConfig.latitude !== null &&
      activeConfig.longitude !== null
    ) {
      return haversineMeters(
        gpsCoords.lat,
        gpsCoords.lng,
        Number(activeConfig.latitude),
        Number(activeConfig.longitude)
      );
    }
    return null;
  }, [gpsCoords, activeConfig]);

  const formatClockTime = (raw) => {
    if (!raw) return '';
    try {
      const d = new Date(raw);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const buildAntiProxyFormData = (remarksVal) => {
    const formData = new FormData();
    formData.append('device_id', deviceId);
    if (gpsCoords.lat !== null && gpsCoords.lng !== null) {
      formData.append('latitude', String(gpsCoords.lat));
      formData.append('longitude', String(gpsCoords.lng));
    }
    if (String(remarksVal || '').trim()) {
      formData.append('remarks', String(remarksVal).trim());
    }
    if (selfieFile) {
      formData.append('selfie_photo', selfieFile);
    } else if (selfieDataUrl) {
      formData.append('selfie_data', selfieDataUrl);
    }
    return formData;
  };

  const handleSelfCheckIn = async (e) => {
    e.preventDefault();
    setCheckInFeedback({ type: '', text: '' });

    if (activeConfig?.require_selfie && !selfieFile && !selfieDataUrl) {
      setCheckInFeedback({
        type: 'error',
        text: 'Live Camera Selfie Snapshot is required for branch attendance check-in.',
      });
      return;
    }

    setSubmittingCheckIn(true);
    try {
      const formData = buildAntiProxyFormData(checkInRemarks);
      formData.append('status', checkInStatus);

      const res = await selfCheckInAttendance(formData);
      setCheckInFeedback({
        type: 'success',
        text: `✓ Today's attendance marked (${STATUS_LABELS[res.data?.status] || checkInStatus}). Trusted device verified.`,
      });
      setSelfieDataUrl('');
      setSelfieFile(null);
      setCheckInRemarks('');
      setRefreshTick((t) => t + 1);
      if (reloadData) await reloadData();
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.message ||
        'Attendance check-in rejected by anti-proxy validation.';
      setCheckInFeedback({ type: 'error', text: msg });
    } finally {
      setSubmittingCheckIn(false);
    }
  };

  const handleSelfCheckOut = async (e) => {
    e.preventDefault();
    setCheckInFeedback({ type: '', text: '' });

    if (activeConfig?.require_selfie && !selfieFile && !selfieDataUrl) {
      setCheckInFeedback({
        type: 'error',
        text: 'Live Camera Selfie Snapshot is required for Out / Logout attendance.',
      });
      return;
    }

    setSubmittingCheckOut(true);
    try {
      const formData = buildAntiProxyFormData(checkOutRemarks);
      const res = await selfCheckOutAttendance(formData);
      const outTimeTxt = formatClockTime(res.data?.check_out_time);
      setCheckInFeedback({
        type: 'success',
        text: `🏠 Out / Logout attendance recorded${outTimeTxt ? ` at ${outTimeTxt}` : ''}. Have a safe trip home!`,
      });
      setSelfieDataUrl('');
      setSelfieFile(null);
      setCheckOutRemarks('');
      setRefreshTick((t) => t + 1);
      if (reloadData) await reloadData();
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.message ||
        'Out / Logout attendance rejected by anti-proxy validation.';
      setCheckInFeedback({ type: 'error', text: msg });
    } finally {
      setSubmittingCheckOut(false);
    }
  };

  const handleAdminMarkAttendance = async (e) => {
    e.preventDefault();
    if (!adminEmpId) {
      alert('Please select an employee.');
      return;
    }
    setAdminSaving(true);
    try {
      await adminMarkAttendance({
        employee_id: Number(adminEmpId),
        date: adminDate,
        status: adminStatus,
        debits: Number(adminDebits || 0),
        bonus: Number(adminBonus || 0),
        ot_hours: Number(adminOtHours || 0),
        ot_wages: Number(adminOtWages || 0),
        remarks: adminRemarks.trim(),
      });
      setInspectEmpId(String(adminEmpId));
      setAdminRemarks('');
      setRefreshTick((t) => t + 1);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || err.message || 'Failed to update attendance.');
    } finally {
      setAdminSaving(false);
    }
  };

  const handleSaveBranchConfig = async (e) => {
    e.preventDefault();
    if (!activeConfig?.id) return;
    setCfgSaving(true);
    try {
      await updateBranchConfig(activeConfig.id, {
        latitude: cfgLat.trim() === '' ? null : Number(cfgLat),
        longitude: cfgLng.trim() === '' ? null : Number(cfgLng),
        radius_meters: Number(cfgRadius || 100),
        allowed_ips: cfgAllowedIps.trim(),
        require_selfie: cfgRequireSelfie,
      });
      setRefreshTick((t) => t + 1);
      alert(`Updated ${activeBranch} anti-proxy geofence & IP configuration.`);
    } catch (err) {
      alert(err.response?.data?.detail || err.message || 'Failed to save branch location config.');
    } finally {
      setCfgSaving(false);
    }
  };

  const handleResetDeviceFromAttendance = async (empId, empName) => {
    if (!window.confirm(`Reset trusted device binding for ${empName}?`)) return;
    try {
      await resetEmployeeDevice(empId);
      setRefreshTick((t) => t + 1);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to reset bound device.');
    }
  };

  const handleAdminFinalizeDay = async () => {
    if (
      !window.confirm(
        `Finalize today's (${todayStr}) attendance for ${activeBranch}? Employees who haven't checked in will be marked Absent, and open shifts will be auto out-logged.`
      )
    ) {
      return;
    }
    setFinalizingDay(true);
    try {
      const res = await finalizeDayAttendance({
        branch: activeBranch,
        date: todayStr,
        include_today: true,
      });
      const d = res?.data || {};
      alert(
        `Day finalized: ${d.absent_marked || 0} employee(s) marked Absent, ${d.auto_checked_out || 0} shift(s) auto out-logged.`
      );
      setRefreshTick((t) => t + 1);
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to finalize day attendance.');
    } finally {
      setFinalizingDay(false);
    }
  };

  const inspectedEmployee = useMemo(() => {
    return branchEmployees.find((e) => String(e.id) === String(inspectEmpId)) || branchEmployees[0] || null;
  }, [branchEmployees, inspectEmpId]);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Page Header */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                {activeBranch} Attendance &amp; Anti-Proxy Check-In
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                {isAdmin ? 'Admin Roster Control' : 'Self Check-In Only'}
              </span>
              {loading && (
                <span className="text-xs font-semibold text-indigo-600 animate-pulse">Syncing...</span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {isAdmin
                ? 'Manage branch attendance, salary adjustments, trusted device bindings, geofence coordinates, and selfie audits.'
                : 'Mark your own attendance for today. Protected by Trusted Device Binding, Branch GPS/IP verification, and Camera Selfie Audit.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={handleAdminFinalizeDay}
                  disabled={finalizingDay}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition cursor-pointer disabled:opacity-50"
                  title="Mark missing staff Absent and auto out-log unclosed check-ins for today"
                >
                  {finalizingDay ? 'Finalizing...' : '🌙 Finalize Day Attendance'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGeofenceConfig((prev) => !prev)}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition cursor-pointer"
                >
                  📍 {showGeofenceConfig ? 'Hide Branch Geofence Settings' : 'Branch Geofence & IP Settings'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 shadow-sm cursor-pointer"
            >
              🔄 Refresh
            </button>
          </div>
        </div>

        {/* Non-Admin: Strict Self Check-In + Anti-Proxy Verification Panel */}
        {!isAdmin && (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  🛡️ Today&apos;s Anti-Proxy Self Check-In ({todayStr})
                </h4>
                <p className="text-xs text-slate-500">
                  Employee: <strong className="text-indigo-700 uppercase">{loggedInEmployee?.name || currentUser}</strong> ({activeBranch})
                </p>
              </div>
              {todayOwnRecord ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                      STATUS_BADGE[todayOwnRecord.status] || 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    ✓ Today Marked: {STATUS_LABELS[todayOwnRecord.status] || todayOwnRecord.status}
                    {todayOwnRecord.check_in_time ? ` (In: ${formatClockTime(todayOwnRecord.check_in_time)})` : ''}
                  </span>
                  {todayOwnRecord.check_out_time ? (
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-indigo-50 text-indigo-800 border border-indigo-200">
                      🏠 Out: {formatClockTime(todayOwnRecord.check_out_time)}
                    </span>
                  ) : (
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      ⏳ Out / Logout Pending
                    </span>
                  )}
                </div>
              ) : (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  ⏳ Not Checked In Yet
                </span>
              )}
            </div>

            {/* 3 Anti-Proxy Shields Status Row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">
                  1. Trusted Device Binding
                </span>
                <p className="font-mono font-bold text-indigo-700 truncate" title={deviceId}>
                  {deviceId}
                </p>
                <p className="text-[11px] text-slate-500">
                  {loggedInEmployee?.trusted_device_id
                    ? loggedInEmployee.trusted_device_id === deviceId
                      ? '✓ Matches bound trusted device'
                      : '⚠️ Different from bound device (check-in blocked)'
                    : 'Auto-binds permanently on your first check-in'}
                </p>
              </div>

              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase text-slate-500">
                    2. Branch GPS / IP Check
                  </span>
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    disabled={capturingGps}
                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    {capturingGps ? 'Locating...' : 'Refresh GPS'}
                  </button>
                </div>
                <p className="font-semibold text-slate-800">
                  {gpsCoords.lat !== null
                    ? `${gpsCoords.lat.toFixed(5)}, ${gpsCoords.lng.toFixed(5)}`
                    : gpsCoords.error || 'Waiting for GPS / IP...'}
                </p>
                <p className="text-[11px] text-slate-500">
                  IP: <strong className="font-mono">{detectedIp || 'Local'}</strong>
                  {gpsDistanceMeters !== null &&
                    ` • ${Math.round(gpsDistanceMeters)}m from branch (max ${activeConfig?.radius_meters || 100}m)`}
                </p>
              </div>

              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase text-slate-500">
                    3. Live Camera Selfie Audit
                  </span>
                  {activeConfig?.require_selfie && (
                    <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded">
                      Required
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!cameraActive && !selfieDataUrl && (
                    <button
                      type="button"
                      onClick={startLiveCamera}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold text-xs hover:bg-indigo-100 cursor-pointer"
                    >
                      📸 Open Camera
                    </button>
                  )}
                  <label className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-xs hover:bg-slate-200 cursor-pointer">
                    <span>📁 Upload Selfie</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="user"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setSelfieFile(f);
                          setSelfieDataUrl(URL.createObjectURL(f));
                          stopCamera();
                        }
                      }}
                    />
                  </label>
                  {selfieDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelfieDataUrl('');
                        setSelfieFile(null);
                      }}
                      className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {cameraError && <p className="text-[11px] text-rose-600">{cameraError}</p>}
              </div>
            </div>

            {cameraActive && (
              <div className="bg-slate-900 rounded-xl p-3 flex flex-col items-center gap-3">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full max-w-xs rounded-lg border border-slate-700 bg-black"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={snapSelfiePhoto}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    📸 Capture Selfie Snapshot
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-3 py-1.5 rounded-lg bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Cancel Camera
                  </button>
                </div>
              </div>
            )}

            {selfieDataUrl && (
              <div className="flex items-center space-x-3 bg-white p-2.5 rounded-xl border border-emerald-200 w-fit">
                <img
                  src={selfieDataUrl}
                  alt="Selfie preview"
                  className="w-16 h-16 object-cover rounded-lg border border-slate-200"
                />
                <div className="text-xs">
                  <p className="font-bold text-emerald-700">✓ Selfie Ready for Audit</p>
                  <p className="text-slate-500">Will attach with check-in timestamp.</p>
                </div>
              </div>
            )}

            {checkInFeedback.text && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold border ${
                  checkInFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                {checkInFeedback.text}
              </div>
            )}

            {!todayOwnRecord && (
              <form onSubmit={handleSelfCheckIn} className="flex flex-wrap items-end gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Attendance Status (Today Only)
                  </label>
                  <div className="flex items-center space-x-2">
                    {[
                      { val: 'PRESENT', label: '✓ Present' },
                      { val: 'HALF_DAY', label: '◐ Half Day' },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setCheckInStatus(opt.val)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          checkInStatus === opt.val
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Optional Note
                  </label>
                  <input
                    type="text"
                    value={checkInRemarks}
                    onChange={(e) => setCheckInRemarks(e.target.value)}
                    placeholder="e.g. On-time branch shift"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingCheckIn}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition disabled:opacity-50 cursor-pointer"
                >
                  {submittingCheckIn ? 'Verifying & Marking...' : '🛡️ Check In Now'}
                </button>
              </form>
            )}

            {todayOwnRecord && !todayOwnRecord.check_out_time && (
              <form
                onSubmit={handleSelfCheckOut}
                data-testid="attendance-checkout-form"
                className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5 flex flex-wrap items-end gap-3"
              >
                <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-indigo-200/70">
                  <span className="text-xs font-extrabold text-indigo-950">
                    🏠 Leaving for Home? Mark Out / Logout Attendance
                  </span>
                  {todayOwnRecord.check_in_time && (
                    <span className="text-[11px] font-bold text-emerald-700 bg-white border border-emerald-200 px-2 py-0.5 rounded-md">
                      Checked In: {formatClockTime(todayOwnRecord.check_in_time)}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-[220px]">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Going-Home / Logout Note (Optional)
                  </label>
                  <input
                    type="text"
                    aria-label="Logout Note"
                    value={checkOutRemarks}
                    onChange={(e) => setCheckOutRemarks(e.target.value)}
                    placeholder="e.g. Shift completed, closing branch"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingCheckOut}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition disabled:opacity-50 cursor-pointer"
                >
                  {submittingCheckOut ? 'Recording Out Time...' : '🏠 Mark Out / Logout Attendance'}
                </button>
              </form>
            )}

            {todayOwnRecord && todayOwnRecord.check_out_time && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-xs font-bold text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  ✓ Today&apos;s shift completed — In Time:{' '}
                  <strong>{formatClockTime(todayOwnRecord.check_in_time) || '—'}</strong> • Out / Logout Time:{' '}
                  <strong>{formatClockTime(todayOwnRecord.check_out_time)}</strong>
                </span>
                {todayOwnRecord.check_out_remarks && (
                  <span className="text-emerald-700 font-medium">
                    Note: {todayOwnRecord.check_out_remarks}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Admin: Branch Geofence & IP Configuration */}
        {isAdmin && showGeofenceConfig && (
          <form
            onSubmit={handleSaveBranchConfig}
            className="bg-indigo-50/50 border border-indigo-200 rounded-2xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-indigo-950">
                  📍 {activeBranch} Anti-Proxy Geofence &amp; Network Settings
                </h4>
                <p className="text-xs text-indigo-700">
                  Employees off branch IP must be within {cfgRadius || 100}m of these branch coordinates.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (navigator.geolocation) {
                      navigator.geolocation.getCurrentPosition((pos) => {
                        setCfgLat(pos.coords.latitude.toFixed(6));
                        setCfgLng(pos.coords.longitude.toFixed(6));
                      });
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-xs font-bold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                >
                  📌 Use My Current GPS
                </button>
                {detectedIp && (
                  <button
                    type="button"
                    onClick={() => {
                      const list = cfgAllowedIps
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (!list.includes(detectedIp)) list.push(detectedIp);
                      setCfgAllowedIps(list.join(', '));
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-xs font-bold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                  >
                    🌐 Add My IP ({detectedIp})
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 uppercase mb-1">Latitude</label>
                <input
                  type="text"
                  value={cfgLat}
                  onChange={(e) => setCfgLat(e.target.value)}
                  placeholder="e.g. 16.5062"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 uppercase mb-1">Longitude</label>
                <input
                  type="text"
                  value={cfgLng}
                  onChange={(e) => setCfgLng(e.target.value)}
                  placeholder="e.g. 80.6480"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 uppercase mb-1">Radius (Meters)</label>
                <input
                  type="number"
                  min="10"
                  value={cfgRadius}
                  onChange={(e) => setCfgRadius(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 uppercase mb-1">Allowed IPs (CSV)</label>
                <input
                  type="text"
                  value={cfgAllowedIps}
                  onChange={(e) => setCfgAllowedIps(e.target.value)}
                  placeholder="e.g. 103.10.20.30"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono"
                />
              </div>
              <div className="flex flex-col justify-end">
                <label className="inline-flex items-center space-x-2 mb-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfgRequireSelfie}
                    onChange={(e) => setCfgRequireSelfie(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  <span className="font-bold text-slate-700">Require Selfie</span>
                </label>
                <button
                  type="submit"
                  disabled={cfgSaving}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {cfgSaving ? 'Saving...' : 'Save Branch Policy'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Admin: Mark or Edit Employee Attendance */}
        {isAdmin && (
          <form
            onSubmit={handleAdminMarkAttendance}
            className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <h4 className="text-sm font-extrabold text-slate-800">
              ✏️ Admin Attendance &amp; Payroll Adjustment Entry ({activeBranch})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label htmlFor="admin-att-emp" className="block font-bold uppercase text-slate-600 mb-1">
                  Employee *
                </label>
                <select
                  id="admin-att-emp"
                  value={adminEmpId}
                  onChange={(e) => {
                    setAdminEmpId(e.target.value);
                    setInspectEmpId(e.target.value);
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold"
                  required
                >
                  {branchEmployees.length > 0 ? (
                    branchEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.category})
                      </option>
                    ))
                  ) : (
                    <option value="">No employees in {activeBranch}</option>
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="admin-att-date" className="block font-bold uppercase text-slate-600 mb-1">
                  Date *
                </label>
                <input
                  id="admin-att-date"
                  type="date"
                  value={adminDate}
                  onChange={(e) => setAdminDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold"
                  required
                />
              </div>

              <div>
                <label htmlFor="admin-att-status" className="block font-bold uppercase text-slate-600 mb-1">
                  Status *
                </label>
                <select
                  id="admin-att-status"
                  value={adminStatus}
                  onChange={(e) => setAdminStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold"
                >
                  <option value="PRESENT">Present</option>
                  <option value="HALF_DAY">Half Day</option>
                  <option value="ABSENT">Absent</option>
                  <option value="HOLIDAY">Holiday</option>
                  <option value="WEEK_OFF">Week Off</option>
                </select>
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Remarks</label>
                <input
                  type="text"
                  value={adminRemarks}
                  onChange={(e) => setAdminRemarks(e.target.value)}
                  placeholder="Optional note"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Debits (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adminDebits}
                  onChange={(e) => setAdminDebits(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Bonus (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adminBonus}
                  onChange={(e) => setAdminBonus(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">OT Hours</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={adminOtHours}
                  onChange={(e) => setAdminOtHours(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block font-bold uppercase text-slate-600 mb-1">OT Wages (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={adminOtWages}
                    onChange={(e) => setAdminOtWages(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                  />
                </div>
                <button
                  type="submit"
                  disabled={adminSaving || !adminEmpId}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-sm transition disabled:opacity-50 cursor-pointer"
                >
                  {adminSaving ? 'Saving...' : 'Save Attendance'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Strict Monthly Attendance & Pro-Rated Salary Breakdown */}
      {(isAdmin ? inspectedEmployee : loggedInEmployee) && (
        <AttendanceSalarySummaryCard
          employee={isAdmin ? inspectedEmployee : loggedInEmployee}
          role={role}
          currentUser={currentUser}
          selectedMonth={selectedMonth}
          onChangeMonth={setSelectedMonth}
          records={records}
          refreshKey={refreshTick}
        />
      )}

      {/* Admin Monthly Payroll Overview Table */}
      {isAdmin && branchSummaries.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div>
              <h4 className="text-base font-bold text-slate-900">
                {activeBranch} Staff Salary &amp; Attendance Summary ({selectedMonth})
              </h4>
              <p className="text-xs text-slate-500">Click any employee to inspect their full monthly card.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 border-collapse mobile-compact-table">
              <thead className="bg-slate-900 text-white uppercase text-[11px]">
                <tr>
                  <th className="p-3">Employee</th>
                  <th className="p-3 text-right">Monthly Salary</th>
                  <th className="p-3 text-right">Per Day</th>
                  <th className="p-3 text-center">Present</th>
                  <th className="p-3 text-center">Half Day</th>
                  <th className="p-3 text-center">Absent</th>
                  <th className="p-3 text-right">Earned Till Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchSummaries.map((s) => (
                  <tr
                    key={s.employee_id}
                    onClick={() => setInspectEmpId(String(s.employee_id))}
                    className={`cursor-pointer hover:bg-indigo-50/60 transition ${
                      String(s.employee_id) === String(inspectEmpId) ? 'bg-indigo-50/80' : ''
                    }`}
                  >
                    <td className="p-3 font-bold text-slate-900">{s.employee_name}</td>
                    <td className="p-3 text-right font-semibold">
                      ₹{Number(s.monthly_salary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right text-slate-600">
                      ₹{Number(s.per_day_salary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-center font-bold text-emerald-700">{s.present_days}</td>
                    <td className="p-3 text-center font-bold text-amber-700">{s.half_days}</td>
                    <td className="p-3 text-center font-bold text-rose-700">{s.absent_days}</td>
                    <td className="p-3 text-right font-extrabold text-emerald-700">
                      ₹{Number(s.earned_salary_till_date || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <h4 className="text-base font-bold text-slate-900">
              {isAdmin ? `Branch Attendance & Anti-Proxy Audit Log (${selectedMonth})` : `My Attendance History (${selectedMonth})`}
            </h4>
            <p className="text-xs text-slate-500">
              Logs check-in timestamp, bound device ID, IP address, branch location verification, and audit selfie.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                Present: {attendanceBreakdown.present}
              </span>
              <span className="text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full">
                Half Day: {attendanceBreakdown.halfDay}
              </span>
              <span className="text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full">
                Paid Leave / Off: {attendanceBreakdown.paidLeave}
              </span>
              <span className="text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full">
                Absent: {attendanceBreakdown.absent}
              </span>
              <span className="text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full">
                Total Days: {attendanceBreakdown.total}
              </span>
              {selectedHistoryEmpLabel && (
                <span className="text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full">
                  {selectedHistoryEmpLabel} &bull; {selectedMonth}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-bold text-slate-600 uppercase">Month</label>
              <input
                type="month"
                aria-label="Filter Attendance Month"
                value={selectedMonth}
                onChange={(e) => {
                  setSelectedMonth(e.target.value);
                  setHistoryDateFilter('');
                }}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
              />
            </div>
            {isAdmin && (
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-bold text-slate-600 uppercase">Employee</label>
                <select
                  aria-label="Filter Attendance Employee"
                  value={historyEmployeeFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHistoryEmployeeFilter(val);
                    if (val && /^\d+$/.test(val)) {
                      setInspectEmpId(val);
                    }
                  }}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white min-w-[140px]"
                >
                  <option value="">All Employees</option>
                  {historyEmployeeOptions.map((opt) => (
                    <option key={opt.id || opt.name} value={opt.id || opt.name}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-bold text-slate-600 uppercase">Status</label>
              <select
                aria-label="Filter Attendance Status"
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
              >
                <option value="">All Status</option>
                <option value="PRESENT">Present</option>
                <option value="ABSENT">Absent</option>
                <option value="HALF_DAY">Half Day</option>
                <option value="PAID_LEAVE">Paid Leave / Off</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-bold text-slate-600 uppercase">Date</label>
              <input
                type="date"
                aria-label="Filter Attendance Date"
                value={historyDateFilter}
                onChange={(e) => setHistoryDateFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
              />
            </div>
            {(historyDateFilter || historyEmployeeFilter || historyStatusFilter) && (
              <button
                type="button"
                onClick={() => {
                  setHistoryDateFilter('');
                  setHistoryEmployeeFilter('');
                  setHistoryStatusFilter('');
                }}
                className="px-2.5 py-1.5 text-[11px] font-bold bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg cursor-pointer"
              >
                Clear Filters
              </button>
            )}
            <span className="text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg">
              {filteredRecords.length} {filteredRecords.length === 1 ? 'Record' : 'Records'}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 border-collapse mobile-compact-table">
            <thead className="bg-slate-900 text-white uppercase text-[11px]">
              <tr>
                <th className="p-3">Date &amp; In / Out Time</th>
                <th className="p-3">Employee</th>
                <th className="p-3">Status</th>
                <th className="p-3">Anti-Proxy Device &amp; IP</th>
                <th className="p-3">Location Verification</th>
                <th className="p-3 text-center">Selfie Audit</th>
                {isAdmin && <th className="p-3 text-center">Admin Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length > 0 ? (
                filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="p-3 font-semibold text-slate-800 whitespace-nowrap">
                      <div>{rec.date}</div>
                      {rec.status !== 'ABSENT' && rec.status !== 'HOLIDAY' && rec.status !== 'WEEK_OFF' ? (
                        <>
                          {rec.check_in_time && (
                            <div className="text-[10px] text-emerald-700 font-bold">
                              In: {formatClockTime(rec.check_in_time)}
                            </div>
                          )}
                          {rec.check_out_time ? (
                            <div className="text-[10px] text-indigo-700 font-bold">
                              Out: {formatClockTime(rec.check_out_time)}
                              {String(rec.check_out_location_note || '').includes('Auto Out-Log') && (
                                <span className="ml-1 px-1 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px]">
                                  Auto
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="text-[10px] text-amber-600 font-semibold">
                              Out: Pending
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-[10px] text-slate-500">
                          {rec.marked_by === 'System (Auto-Absent)' ? 'Auto-Absent (Day End)' : rec.marked_by || 'System'}
                        </div>
                      )}
                    </td>
                    <td className="p-3 font-bold text-slate-900">
                      <div>{rec.employee_name || loggedInEmployee?.name}</div>
                      <div className="text-[10px] text-slate-500">{rec.branch}</div>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                          STATUS_BADGE[rec.status] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {STATUS_LABELS[rec.status] || rec.status}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[11px]">
                      <div className="text-indigo-700 truncate max-w-[160px]" title={rec.device_id}>
                        {rec.device_id || 'Admin Entry'}
                      </div>
                      <div className="text-slate-500">IP: {rec.ip_address || '—'}</div>
                    </td>
                    <td className="p-3 text-[11px]">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold ${
                          rec.location_verified
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {rec.location_note || (rec.location_verified ? 'Verified' : 'Logged')}
                      </span>
                    </td>
                    <td className="p-3 text-center space-y-1">
                      {rec.selfie_url || rec.check_out_selfie_url ? (
                        <div className="flex flex-col items-center gap-1">
                          {rec.selfie_url && (
                            <button
                              type="button"
                              onClick={() => setPreviewSelfieUrl(resolveMediaUrl(rec.selfie_url))}
                              className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-[11px] font-bold cursor-pointer"
                            >
                              <span>🖼️ In Selfie</span>
                            </button>
                          )}
                          {rec.check_out_selfie_url && (
                            <button
                              type="button"
                              onClick={() => setPreviewSelfieUrl(resolveMediaUrl(rec.check_out_selfie_url))}
                              className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-[11px] font-bold cursor-pointer"
                            >
                              <span>🖼️ Out Selfie</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleResetDeviceFromAttendance(rec.employee, rec.employee_name)}
                          className="text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-1 rounded-lg cursor-pointer"
                          title="Reset employee bound device"
                        >
                          Reset Device
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="p-8 text-center text-slate-400">
                    No attendance records found
                    {selectedHistoryEmpLabel ? ` for ${selectedHistoryEmpLabel}` : ''}
                    {historyStatusFilter ? ` with status ${STATUS_LABELS[historyStatusFilter] || historyStatusFilter}` : ''}
                    {historyDateFilter ? ` on ${historyDateFilter}` : ` for ${selectedMonth}`}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Monthly Salary Payouts Ledger (Pending / Partial / Paid + Commission & Advances) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h4 className="text-base font-extrabold text-slate-900">
              💰 Salary Payouts, Commission &amp; Advance Ledger ({selectedMonth})
            </h4>
            <p className="text-xs text-slate-500">
              Track net payable salary, sales commissions, advance deductions, and Cash/Bank/QR payouts.
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
                <label htmlFor="salaryCommissionPctInput" className="text-[11px] font-bold text-slate-600">
                  Comm %:
                </label>
                <input
                  id="salaryCommissionPctInput"
                  type="number"
                  step="0.1"
                  min="0"
                  value={commissionPct}
                  onChange={(e) => setCommissionPct(e.target.value)}
                  className="w-14 px-1.5 py-0.5 border border-slate-300 rounded text-xs font-bold bg-white"
                />
              </div>
              <button
                type="button"
                disabled={generatingPayouts}
                onClick={async () => {
                  setGeneratingPayouts(true);
                  try {
                    await generateSalaryPayouts({
                      branch: activeBranch,
                      month: selectedMonth,
                      commission_percent: parseFloat(commissionPct) || 0,
                    });
                    setRefreshTick((t) => t + 1);
                  } catch (err) {
                    alert(err?.response?.data?.detail || 'Failed to generate salary payouts.');
                  } finally {
                    setGeneratingPayouts(false);
                  }
                }}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {generatingPayouts ? 'Generating...' : '🔄 Generate / Sync Month Payroll'}
              </button>
            </div>
          )}
        </div>

        {salaryPayouts.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-900 text-white uppercase text-[10px]">
                <tr>
                  <th className="p-2.5">Employee</th>
                  <th className="p-2.5 text-right">Base Earned</th>
                  <th className="p-2.5 text-right">Commission</th>
                  <th className="p-2.5 text-right">Bonus</th>
                  <th className="p-2.5 text-right">Advance Ded.</th>
                  <th className="p-2.5 text-right">Net Payable</th>
                  <th className="p-2.5 text-right">Paid</th>
                  <th className="p-2.5 text-right">Pending</th>
                  <th className="p-2.5">Status</th>
                  {isAdmin && <th className="p-2.5 text-center">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salaryPayouts.map((sp) => (
                  <tr key={sp.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-900">{sp.employee_name}</td>
                    <td className="p-2.5 text-right">₹{Number(sp.base_earned || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="p-2.5 text-right text-indigo-700 font-semibold">+₹{Number(sp.commission_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="p-2.5 text-right text-emerald-700 font-semibold">+₹{Number(sp.bonus_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="p-2.5 text-right text-rose-600">-₹{Number(sp.advance_deducted || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="p-2.5 text-right font-extrabold">₹{Number(sp.net_payable || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="p-2.5 text-right text-emerald-700 font-bold">₹{Number(sp.amount_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="p-2.5 text-right text-amber-700 font-bold">₹{Number(sp.pending_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        sp.payout_status === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : sp.payout_status === 'PARTIAL'
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}>
                        {sp.payout_status}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setPayModalRow(sp);
                            setPayAmount(String(sp.pending_amount || sp.net_payable || ''));
                            setPayMode(sp.payment_mode || 'CASH');
                            setPayUtr('');
                            setPayAdvanceDed(String(sp.advance_deducted || 0));
                            setPayBonusAmt(String(sp.bonus_amount || 0));
                            setPayRemarks('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          💸 Pay
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            {isAdmin
              ? 'Click "Generate / Sync Month Payroll" above to calculate net payable salaries, commissions, and track payouts.'
              : 'No salary payout records generated yet for this month.'}
          </p>
        )}
      </div>

      {/* Record Salary Payment Modal */}
      {payModalRow && isAdmin && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h4 className="text-base font-bold text-slate-900">💸 Record Salary Payout — {payModalRow.employee_name}</h4>
              <button type="button" onClick={() => setPayModalRow(null)} className="text-slate-400 hover:text-slate-700 text-xl font-bold">&times;</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingPayout(true);
                try {
                  await recordSalaryPayment(payModalRow.id, {
                    amount: parseFloat(payAmount) || 0,
                    payment_mode: payMode,
                    utr_reference: payUtr.trim(),
                    advance_deducted: parseFloat(payAdvanceDed) || 0,
                    bonus_amount: parseFloat(payBonusAmt) || 0,
                    remarks: payRemarks.trim(),
                  });
                  setPayModalRow(null);
                  setRefreshTick((t) => t + 1);
                  if (reloadData) await reloadData();
                } catch (err) {
                  alert(err?.response?.data?.detail || 'Failed to record salary payment.');
                } finally {
                  setSavingPayout(false);
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Pay Amount (₹) *</label>
                  <input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-bold" required />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Payment Mode</label>
                  <select value={payMode} onChange={(e) => setPayMode(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold bg-white">
                    <option value="CASH">Cash Drawer</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CENTRAL_QR">Central QR</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Advance Deducted (₹)</label>
                  <input type="number" step="0.01" value={payAdvanceDed} onChange={(e) => setPayAdvanceDed(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Bonus / Incentive (₹)</label>
                  <input type="number" step="0.01" value={payBonusAmt} onChange={(e) => setPayBonusAmt(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">UTR / Reference</label>
                <input type="text" value={payUtr} onChange={(e) => setPayUtr(e.target.value)} placeholder="Optional bank / UPI ref" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Remarks</label>
                <input type="text" value={payRemarks} onChange={(e) => setPayRemarks(e.target.value)} placeholder="Optional note" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setPayModalRow(null)} className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-bold">Cancel</button>
                <button type="submit" disabled={savingPayout} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-extrabold disabled:opacity-50">
                  {savingPayout ? 'Saving...' : 'Confirm Salary Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Selfie Audit Lightbox Modal */}
      {previewSelfieUrl && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setPreviewSelfieUrl('')}
        >
          <div
            className="bg-white rounded-2xl p-4 max-w-md w-full space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2">
              <h4 className="font-bold text-slate-900 text-sm">📸 Attendance Selfie Audit</h4>
              <button
                type="button"
                onClick={() => setPreviewSelfieUrl('')}
                className="text-slate-500 hover:text-slate-800 font-bold text-lg cursor-pointer"
              >
                ×
              </button>
            </div>
            <img
              src={previewSelfieUrl}
              alt="Attendance check-in selfie"
              className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}
