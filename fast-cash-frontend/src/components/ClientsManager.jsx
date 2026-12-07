import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../api';

export default function ClientsManager({ directory = [], activeBranch = 'Vijayawada', role = 'admin', reloadData }) {
  // Modal states
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null); // Staff being edited
  const [passwordModalStaff, setPasswordModalStaff] = useState(null); // Staff for quick password change

  // Filter state ('all', 'team_lead', 'staff')
  const [roleFilter, setRoleFilter] = useState('all');

  // Add Form state
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [branch, setBranch] = useState(activeBranch);
  const [category, setCategory] = useState('Staff');
  const [monthlySalary, setMonthlySalary] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  // Edit Form state
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editBranch, setEditBranch] = useState('Vijayawada');
  const [editCategory, setEditCategory] = useState('Staff');
  const [editMonthlySalary, setEditMonthlySalary] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');

  // Quick Password Change modal state
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordSaveStatus, setPasswordSaveStatus] = useState('');

  // Master Admin Password state
  const [showAdminPasswordModal, setShowAdminPasswordModal] = useState(false);
  const [currentAdminPassword, setCurrentAdminPassword] = useState('admin123');
  const [adminPasswordValue, setAdminPasswordValue] = useState('');
  const [adminRecoveryCode, setAdminRecoveryCode] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [showAdminModalPassword, setShowAdminModalPassword] = useState(false);
  const [adminSaveStatus, setAdminSaveStatus] = useState('');

  const [loading, setLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [togglingBillingId, setTogglingBillingId] = useState(null);
  const [visiblePasswords, setVisiblePasswords] = useState({});

  const isAdmin = (role || '').toLowerCase() === 'admin';
  const isAdminOrLead = isAdmin || (role || '').toLowerCase() === 'team_lead';

  // Fetch current Master Admin password if admin
  useEffect(() => {
    if (isAdmin) {
      axios
        .get(`${API_BASE_URL}admin-password/`)
        .then((res) => {
          if (res.data?.password) {
            setCurrentAdminPassword(res.data.password);
          }
          if (res.data?.recovery_code !== undefined) {
            setAdminRecoveryCode(res.data.recovery_code || '');
          }
        })
        .catch(() => {
          // offline fallback
        });
    }
  }, [isAdmin]);

  // Counts and filtered directory (must be defined before any early return)
  const leadCount = useMemo(() => {
    return directory.filter((s) => (s.category || '').toLowerCase().includes('lead')).length;
  }, [directory]);

  const staffCount = useMemo(() => {
    return directory.filter((s) => !(s.category || '').toLowerCase().includes('lead')).length;
  }, [directory]);

  const filteredDirectory = useMemo(() => {
    return directory.filter((staff) => {
      const isLead = (staff.category || '').toLowerCase().includes('lead');
      if (roleFilter === 'team_lead') return isLead;
      if (roleFilter === 'staff') return !isLead;
      return true;
    });
  }, [directory, roleFilter]);

  // Strictly block staff users from accessing Employee Management
  if (!isAdminOrLead) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center max-w-lg mx-auto my-12 space-y-4">
        <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl">
          🔒
        </div>
        <h3 className="text-xl font-bold text-slate-900">Restricted Access</h3>
        <p className="text-sm text-slate-500">
          Employee Management is strictly restricted to Administrators and Team Leads. Branch Staff cannot view or modify employee records.
        </p>
      </div>
    );
  }

  const togglePasswordVisibility = (id) => {
    setVisiblePasswords((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Open Edit Modal
  const openEditModal = (staff) => {
    setEditingStaff(staff);
    setEditName(staff.name || '');
    setEditUsername(staff.username || '');
    setEditPassword(staff.password || '');
    setShowEditPassword(false);
    setEditBranch(staff.branch || activeBranch);
    setEditCategory(staff.category || 'Staff');
    setEditMonthlySalary(
      staff.monthly_salary !== undefined && staff.monthly_salary !== null
        ? String(staff.monthly_salary)
        : ''
    );
    setEditEmail(staff.email || '');
    setEditPhone(staff.phone || '');
  };

  // Open Quick Password Modal
  const openPasswordModal = (staff) => {
    setPasswordModalStaff(staff);
    setNewPasswordValue(staff.password || '');
    setShowNewPassword(false);
    setPasswordSaveStatus('');
  };

  // Handle Add Staff / Team Lead
  const handleAddStaff = async (e) => {
    e.preventDefault();
    const cleanUsername = username.trim().toLowerCase();
    const cleanPassword = password.trim();
    const salaryNum = parseFloat(monthlySalary);

    if (!name.trim() || !cleanUsername || !cleanPassword) {
      alert('Please provide name, username, and password.');
      return;
    }
    if (!branch) {
      alert('Please assign a specific branch (e.g. Vijayawada or Bhavanipuram).');
      return;
    }
    if (isNaN(salaryNum) || salaryNum <= 0) {
      alert('Please enter a valid monthly salary (SALARY / MONTH (₹) *).');
      return;
    }

    setLoading(true);
    try {
      await axios.post(`${API_BASE_URL}directory/`, {
        name: name.trim(),
        username: cleanUsername,
        password: cleanPassword,
        email: email.trim(),
        phone: phone.trim(),
        branch: branch,
        category: category || 'Staff',
        monthly_salary: salaryNum,
        is_active: true,
      });
      setName('');
      setUsername('');
      setPassword('');
      setCategory('Staff');
      setMonthlySalary('');
      setEmail('');
      setPhone('');
      setShowAddModal(false);
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error adding employee:', err);
      const msg =
        err.response?.data?.monthly_salary?.[0] ||
        err.response?.data?.username?.[0] ||
        err.response?.data?.detail ||
        err.message ||
        'Failed to add employee. Check backend connection.';
      alert(`Failed to add employee: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  // Handle Update Staff / Team Lead
  const handleUpdateStaff = async (e) => {
    e.preventDefault();
    if (!editingStaff) return;

    const cleanUsername = editUsername.trim().toLowerCase();
    const cleanPassword = editPassword.trim();
    const salaryNum = parseFloat(editMonthlySalary);

    if (!editName.trim() || !cleanUsername || !cleanPassword) {
      alert('Please provide name, username, and password.');
      return;
    }
    if (!editBranch) {
      alert('Please assign a specific branch (e.g. Vijayawada or Bhavanipuram).');
      return;
    }
    if (isNaN(salaryNum) || salaryNum <= 0) {
      alert('Please enter a valid monthly salary (SALARY / MONTH (₹) *).');
      return;
    }

    setLoading(true);
    try {
      await axios.patch(`${API_BASE_URL}directory/${editingStaff.id}/`, {
        name: editName.trim(),
        username: cleanUsername,
        password: cleanPassword,
        email: editEmail.trim(),
        phone: editPhone.trim(),
        branch: editBranch,
        category: editCategory || 'Staff',
        monthly_salary: salaryNum,
      });
      setEditingStaff(null);
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error updating employee:', err);
      const msg =
        err.response?.data?.monthly_salary?.[0] ||
        err.response?.data?.username?.[0] ||
        err.response?.data?.detail ||
        err.message ||
        'Failed to update employee. Check backend connection.';
      alert(`Failed to update employee: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  // Handle Quick Password Update for Employee / Team Lead
  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (!passwordModalStaff) return;
    const cleanPass = newPasswordValue.trim();
    if (!cleanPass) {
      alert('Password cannot be empty.');
      return;
    }

    setPasswordLoading(true);
    try {
      await axios.patch(`${API_BASE_URL}directory/${passwordModalStaff.id}/`, {
        password: cleanPass,
      });
      setPasswordSaveStatus('✓ Password updated successfully!');
      if (reloadData) await reloadData();
      setPasswordModalStaff(null);
      setPasswordSaveStatus('');
    } catch (err) {
      console.error('Error updating password:', err);
      alert(err.response?.data?.detail || err.message || 'Failed to update password.');
    } finally {
      setPasswordLoading(false);
    }
  };

  // Handle Master Admin Password Update
  const handleUpdateAdminPassword = async (e) => {
    e.preventDefault();
    const cleanPass = adminPasswordValue.trim();
    if (!cleanPass) {
      alert('Admin password cannot be empty.');
      return;
    }

    setAdminLoading(true);
    try {
      await axios.post(`${API_BASE_URL}admin-password/`, {
        password: cleanPass,
        recovery_code: adminRecoveryCode.trim(),
      });
      setCurrentAdminPassword(cleanPass);
      setAdminSaveStatus('✓ Master Admin password updated successfully!');
      if (reloadData) await reloadData();
      setShowAdminPasswordModal(false);
      setAdminSaveStatus('');
      setAdminPasswordValue('');
    } catch (err) {
      console.error('Error updating admin password:', err);
      alert(err.response?.data?.detail || err.message || 'Failed to update admin password.');
    } finally {
      setAdminLoading(false);
    }
  };

  // Handle Toggle Active Login
  const handleToggleActiveLogin = async (staff) => {
    const nextStatus = staff.is_active === false ? true : false;
    setTogglingId(staff.id);
    try {
      await axios.patch(`${API_BASE_URL}directory/${staff.id}/`, {
        is_active: nextStatus,
      });
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error toggling login status:', err);
      alert('Failed to update login status. Please ensure backend is reachable.');
    } finally {
      setTogglingId(null);
    }
  };

  // Admin: Toggle Credit Bill Payment Access for Staff
  const handleToggleBillingAccess = async (staff) => {
    const nextAllowed = !Boolean(staff.can_access_billing);
    setTogglingBillingId(staff.id);
    try {
      await axios.patch(`${API_BASE_URL}directory/${staff.id}/`, {
        can_access_billing: nextAllowed,
      });
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error toggling bill payment access:', err);
      alert('Failed to update bill payment access. Ensure backend is reachable.');
    } finally {
      setTogglingBillingId(null);
    }
  };

  // Admin: Reset Employee Trusted Device Binding
  const handleResetDevice = async (staff) => {
    if (!window.confirm(`Reset trusted attendance device for "${staff.name}"? Their next attendance check-in will bind to the new device.`)) {
      return;
    }
    try {
      await axios.post(`${API_BASE_URL}directory/${staff.id}/reset-device/`);
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error resetting device:', err);
      alert(err.response?.data?.detail || 'Failed to reset bound device.');
    }
  };

  // Handle Delete Staff
  const handleDeleteStaff = async (staffId, staffName) => {
    if (!window.confirm(`Are you sure you want to delete employee "${staffName || staffId}"? Their login credentials will be removed.`)) return;
    try {
      await axios.delete(`${API_BASE_URL}directory/${staffId}/`);
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error deleting employee:', err);
      alert('Failed to delete employee. Ensure backend is running.');
    }
  };


  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4 sm:space-y-6">
      {/* Top Admin Master Account Banner (Only visible to Admin) */}
      {isAdmin && (
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-md border border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/30 border border-indigo-400/30 flex items-center justify-center text-xl">
              🛡️
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-bold text-sm text-white">Administrator Master Account</h4>
                <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  Super Admin
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Master login credentials for administrator access across all branches.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <div className="flex items-center space-x-1.5 bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700 font-mono text-xs">
              <span className="text-slate-400 font-medium">admin :</span>
              <span className="font-bold text-slate-100">
                {showAdminPassword ? currentAdminPassword : '••••••••'}
              </span>
              <button
                type="button"
                onClick={() => setShowAdminPassword(!showAdminPassword)}
                className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 ml-1"
              >
                {showAdminPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setAdminPasswordValue(currentAdminPassword);
                setShowAdminPasswordModal(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold shadow transition flex items-center space-x-1.5 cursor-pointer"
            >
              <span>🔑</span>
              <span>Edit Admin Password</span>
            </button>
          </div>
        </div>
      )}

      {/* Header & Action Buttons */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <div className="flex items-center space-x-2">
            <h3 className="text-xl font-bold text-slate-900">{activeBranch} Employee Management</h3>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
              {isAdmin ? 'Admin Control' : 'Team Lead Access'}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage employee access credentials, Team Leads, branch assignments, and active login permissions for {activeBranch} branch.
          </p>
        </div>

        {/* Action Buttons: Add Team Lead and Add Staff */}
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto mobile-stack-actions">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setBranch(activeBranch);
                setCategory('Team Lead');
                setShowAddModal(true);
              }}
              className="bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 rounded-lg text-sm font-semibold shadow transition duration-150 flex items-center space-x-1.5 cursor-pointer"
              title="Create a new Team Lead supervisor for this branch"
            >
              <span>⭐</span>
              <span>+ Add Team Lead</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setBranch(activeBranch);
              setCategory('Staff');
              setShowAddModal(true);
            }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow transition duration-150 flex items-center space-x-1.5 cursor-pointer"
          >
            <span>+ Add New Employee</span>
          </button>
        </div>
      </div>

      {/* Role Filter Tabs */}
      <div className="flex items-center space-x-2 border-b pb-3">
        <button
          type="button"
          onClick={() => setRoleFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 ${
            roleFilter === 'all'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          <span>All Accounts</span>
          <span className="text-[10px] bg-white/20 px-1.5 py-0.2 rounded-full">
            {directory.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setRoleFilter('team_lead')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 ${
            roleFilter === 'team_lead'
              ? 'bg-amber-600 text-white shadow-sm'
              : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
          }`}
        >
          <span>⭐</span>
          <span>Team Leads</span>
          <span className="text-[10px] bg-amber-200/80 text-amber-950 px-1.5 py-0.2 rounded-full font-extrabold">
            {leadCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setRoleFilter('staff')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 ${
            roleFilter === 'staff'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          <span>Branch Staff</span>
          <span className="text-[10px] bg-slate-200 text-slate-800 px-1.5 py-0.2 rounded-full font-extrabold">
            {staffCount}
          </span>
        </button>
      </div>

      {/* Employee Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredDirectory.length > 0 ? (
          filteredDirectory.map((staff, idx) => {
            const staffId = staff.id || idx + 1;
            const isPasswordVisible = visiblePasswords[staff.id];
            const isActive = staff.is_active !== false; // defaults to true
            const isToggling = togglingId === staff.id;
            const isTeamLead = (staff.category || '').toLowerCase().includes('lead');

            return (
              <div
                key={staffId}
                className={`p-5 rounded-2xl transition duration-200 flex flex-col justify-between space-y-4 shadow-xs ${
                  isTeamLead
                    ? 'border-2 border-amber-300 bg-gradient-to-b from-amber-50/50 via-white to-slate-50/80 hover:shadow-md'
                    : 'border border-slate-200/90 bg-slate-50/70 hover:bg-slate-50 hover:shadow-md'
                }`}
              >
                <div>
                  <div className="flex justify-between items-start">
                    <div>
                      <h4 className="font-extrabold text-slate-900 text-base leading-tight flex items-center space-x-1.5">
                        {isTeamLead && <span title="Team Lead Supervisor">⭐</span>}
                        <span>{staff.name || `Employee #${staffId}`}</span>
                      </h4>
                      <div className="flex items-center space-x-1.5 mt-1.5">
                        {isTeamLead ? (
                          <span className="inline-block text-[11px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-md shadow-xs">
                            ⭐ {staff.branch || activeBranch} &bull; Team Lead
                          </span>
                        ) : (
                          <span className="inline-block text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-2 py-0.5 rounded-md">
                            {staff.branch || activeBranch} &bull; Staff
                          </span>
                        )}
                        {!isActive && (
                          <span className="inline-block text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded">
                            Deactivated
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center space-x-1">
                      <button
                        onClick={() => openEditModal(staff)}
                        title="Edit Full Employee Details"
                        className="text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 p-1.5 rounded-lg transition text-xs font-semibold cursor-pointer"
                      >
                        ✏️
                      </button>
                      <button
                        onClick={() => handleDeleteStaff(staff.id, staff.name)}
                        title="Delete Employee Account"
                        className="text-slate-400 hover:text-red-600 hover:bg-red-50 p-1.5 rounded-lg transition text-xs cursor-pointer"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>

                  {/* Login Credentials Box */}
                  <div className="mt-4 p-3 bg-white rounded-xl border border-slate-200/80 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-medium">Username:</span>
                      <span className="font-mono font-bold text-indigo-700 bg-indigo-50/70 px-2 py-0.5 rounded border border-indigo-100">
                        {staff.username || staff.name.toLowerCase().replace(/\s+/g, '')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-medium">Password:</span>
                      <div className="flex items-center space-x-1.5">
                        <span className="font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {isPasswordVisible ? (staff.password || 'staff123') : '••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() => togglePasswordVisibility(staff.id)}
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 px-1 py-0.5 cursor-pointer"
                        >
                          {isPasswordVisible ? 'Hide' : 'Show'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openPasswordModal(staff)}
                          className="text-[11px] font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-0.5 rounded transition flex items-center space-x-1 cursor-pointer"
                          title={`Edit password for ${staff.name}`}
                        >
                          <span>🔑</span>
                          <span>Edit Password</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Contact & Salary Details */}
                  <div className="mt-3 space-y-1 text-xs text-slate-600">
                    <p className="flex items-center space-x-1.5 truncate">
                      <span>✉️</span>
                      <span>{staff.email || 'No email provided'}</span>
                    </p>
                    <p className="flex items-center space-x-1.5">
                      <span>📞</span>
                      <span>{staff.phone || 'No phone provided'}</span>
                    </p>
                    {isAdmin && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                        <span className="inline-flex items-center space-x-1 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md">
                          <span>💰 Salary: ₹{Number(staff.monthly_salary || 0).toLocaleString('en-IN')}/mo</span>
                        </span>
                        {staff.trusted_device_id ? (
                          <button
                            type="button"
                            onClick={() => handleResetDevice(staff)}
                            className="text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded-md transition cursor-pointer"
                            title={`Bound device: ${staff.trusted_device_id}. Click to reset.`}
                          >
                            📱 Reset Device
                          </button>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">
                            📱 Device Unbound
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer with Active Login & Credit Bill Payment Access Toggle */}
                <div className="pt-3 border-t border-slate-200/60 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-500">
                      {isTeamLead ? '⭐ Team Lead' : 'Authorized Operator'}
                    </span>

                    {/* Interactive Active Login Toggle Switch */}
                    <button
                      type="button"
                      onClick={() => handleToggleActiveLogin(staff)}
                      disabled={isToggling}
                      className={`flex items-center space-x-2 px-2.5 py-1 rounded-full text-[11px] font-bold border transition duration-150 cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                      } ${isToggling ? 'opacity-50 cursor-wait' : ''}`}
                      title={isActive ? 'Click to deactivate login for this employee' : 'Click to enable login for this employee'}
                    >
                      <div
                        className={`w-7 h-3.5 flex items-center rounded-full p-0.5 transition duration-200 ${
                          isActive ? 'bg-emerald-500 justify-end' : 'bg-rose-400 justify-start'
                        }`}
                      >
                        <div className="bg-white w-2.5 h-2.5 rounded-full shadow-md transform transition" />
                      </div>
                      <span>{isActive ? '• Active Login' : '• Login Blocked'}</span>
                    </button>
                  </div>

                  {isAdmin && !isTeamLead && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] font-semibold text-slate-500">
                        Credit Bill Payment:
                      </span>
                      <button
                        type="button"
                        data-testid={`billing-access-toggle-${staff.id}`}
                        onClick={() => handleToggleBillingAccess(staff)}
                        disabled={togglingBillingId === staff.id}
                        className={`flex items-center space-x-2 px-2.5 py-1 rounded-full text-[11px] font-bold border transition duration-150 cursor-pointer ${
                          staff.can_access_billing
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                        } ${togglingBillingId === staff.id ? 'opacity-50 cursor-wait' : ''}`}
                        title={
                          staff.can_access_billing
                            ? 'Click to revoke Credit Bill Payment access for this employee'
                            : 'Click to grant Credit Bill Payment access to this employee'
                        }
                      >
                        <div
                          className={`w-7 h-3.5 flex items-center rounded-full p-0.5 transition duration-200 ${
                            staff.can_access_billing ? 'bg-indigo-600 justify-end' : 'bg-slate-400 justify-start'
                          }`}
                        >
                          <div className="bg-white w-2.5 h-2.5 rounded-full shadow-md transform transition" />
                        </div>
                        <span>{staff.can_access_billing ? '🧾 Bill Access: ON' : '🔒 Bill Access: OFF'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <div className="col-span-3 text-center py-12 text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl bg-white">
            <p className="font-semibold text-slate-700">
              No {roleFilter === 'team_lead' ? 'Team Lead' : roleFilter === 'staff' ? 'Staff' : 'employee'} accounts found for {activeBranch}.
            </p>
            <p className="text-xs mt-1 text-slate-400">
              Click &quot;+ Add Team Lead&quot; or &quot;+ Add New Employee&quot; above to create accounts.
            </p>
          </div>
        )}
      </div>

      {/* Add Employee / Team Lead Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto font-sans">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-5 my-8">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h4 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
                  {category === 'Team Lead' ? (
                    <>
                      <span>⭐</span>
                      <span>Add New Team Lead ({activeBranch})</span>
                    </>
                  ) : (
                    <span>Add Employee Account ({activeBranch})</span>
                  )}
                </h4>
                <p className="text-xs text-slate-500">
                  {category === 'Team Lead'
                    ? 'Create a Team Lead account with branch supervision access.'
                    : 'Create employee login credentials and assign their mandatory branch.'}
                </p>
              </div>
              <button 
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleAddStaff} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Employee / Team Lead Full Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!username) {
                        setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''));
                      }
                    }}
                    placeholder={category === 'Team Lead' ? 'e.g. Kiran Kumar (Lead)' : 'e.g. Suresh Kumar'}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Login Username *
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={category === 'Team Lead' ? 'e.g. kiranlead' : 'e.g. suresh'}
                    autoComplete="username"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Login Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showAddPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="e.g. lead123 or pass@2026"
                      autoComplete="new-password"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 pr-14"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowAddPassword(!showAddPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-500 hover:text-slate-800 px-1 cursor-pointer"
                    >
                      {showAddPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="add-role-select" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Role / Designation *
                  </label>
                  <select
                    id="add-role-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold text-slate-800"
                    required
                  >
                    <option value="Staff">Branch Staff</option>
                    <option value="Team Lead">⭐ Team Lead</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Assigned Branch *
                  </label>
                  <select
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800"
                    required
                  >
                    <option value="Vijayawada">Vijayawada (VJA)</option>
                    <option value="Bhavanipuram">Bhavanipuram (BVP)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 9014983544"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. user@fastcash.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="add-monthly-salary"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
                  >
                    SALARY / MONTH (₹) *
                  </label>
                  <input
                    id="add-monthly-salary"
                    type="number"
                    min="1"
                    step="0.01"
                    value={monthlySalary}
                    onChange={(e) => setMonthlySalary(e.target.value)}
                    placeholder="e.g. 15000"
                    className="w-full px-3 py-2 border border-emerald-300 bg-emerald-50/40 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className={`px-5 py-2 text-white rounded-xl text-sm font-semibold shadow transition duration-150 disabled:opacity-50 cursor-pointer ${
                    category === 'Team Lead'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  {loading
                    ? 'Creating...'
                    : category === 'Team Lead'
                    ? `Save & Activate Team Lead in ${branch}`
                    : `Save & Activate in ${branch}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Full Employee / Team Lead Modal */}
      {editingStaff && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto font-sans">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-5 my-8">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h4 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
                  <span>Edit Account:</span>
                  <span className="text-indigo-600">{editingStaff.name}</span>
                </h4>
                <p className="text-xs text-slate-500">Update credentials, role (Staff / Team Lead), and password.</p>
              </div>
              <button 
                onClick={() => setEditingStaff(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleUpdateStaff} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Employee / Team Lead Name *
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Login Username *
                  </label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    autoComplete="username"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Login Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showEditPassword ? 'text' : 'password'}
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 pr-14"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPassword(!showEditPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-500 hover:text-slate-800 px-1 cursor-pointer"
                    >
                      {showEditPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-role-select" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Role / Designation *
                  </label>
                  <select
                    id="edit-role-select"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold text-slate-800"
                    required
                  >
                    <option value="Staff">Branch Staff</option>
                    <option value="Team Lead">⭐ Team Lead</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Assigned Branch *
                  </label>
                  <select
                    value={editBranch}
                    onChange={(e) => setEditBranch(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800"
                    required
                  >
                    <option value="Vijayawada">Vijayawada (VJA)</option>
                    <option value="Bhavanipuram">Bhavanipuram (BVP)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-monthly-salary"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
                  >
                    SALARY / MONTH (₹) *
                  </label>
                  <input
                    id="edit-monthly-salary"
                    type="number"
                    min="1"
                    step="0.01"
                    value={editMonthlySalary}
                    onChange={(e) => setEditMonthlySalary(e.target.value)}
                    placeholder="e.g. 15000"
                    className="w-full px-3 py-2 border border-emerald-300 bg-emerald-50/40 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow transition duration-150 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Change Password Modal for Employee / Team Lead */}
      {passwordModalStaff && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto font-sans">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-5 my-8">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h4 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
                  <span>🔑</span>
                  <span>Edit Password: {passwordModalStaff.name}</span>
                </h4>
                <p className="text-xs text-slate-500">
                  Update login password for {passwordModalStaff.category || 'Staff'} ({passwordModalStaff.branch}).
                </p>
              </div>
              <button 
                onClick={() => setPasswordModalStaff(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            {passwordSaveStatus && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold text-center animate-pulse">
                {passwordSaveStatus}
              </div>
            )}

            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  disabled
                  value={passwordModalStaff.username || passwordModalStaff.name.toLowerCase().replace(/\s+/g, '')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono bg-slate-100 text-slate-600 cursor-not-allowed font-bold"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    New Login Password *
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewPasswordValue(`${(passwordModalStaff.username || 'user').toLowerCase()}@2026`)}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    Suggest Password
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPasswordValue}
                    onChange={(e) => setNewPasswordValue(e.target.value)}
                    placeholder="Enter new password"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 pr-14"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-500 hover:text-slate-800 px-1 cursor-pointer"
                  >
                    {showNewPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  The user will immediately log in using this updated password.
                </p>
              </div>

              <div className="flex justify-end space-x-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setPasswordModalStaff(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordLoading}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow transition duration-150 disabled:opacity-50 cursor-pointer"
                >
                  {passwordLoading ? 'Saving...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Master Admin Password Modal */}
      {showAdminPasswordModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto font-sans">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-5 my-8">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h4 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
                  <span>🛡️</span>
                  <span>Edit Administrator Password</span>
                </h4>
                <p className="text-xs text-slate-500">Update the master login password for the admin account.</p>
              </div>
              <button 
                onClick={() => setShowAdminPasswordModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            {adminSaveStatus && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold text-center animate-pulse">
                {adminSaveStatus}
              </div>
            )}

            <form onSubmit={handleUpdateAdminPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Admin Username
                </label>
                <input
                  type="text"
                  disabled
                  value="admin"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono bg-slate-100 text-slate-600 cursor-not-allowed font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  New Admin Master Password *
                </label>
                <div className="relative">
                  <input
                    type={showAdminModalPassword ? 'text' : 'password'}
                    value={adminPasswordValue}
                    onChange={(e) => setAdminPasswordValue(e.target.value)}
                    placeholder="Enter new admin password"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 pr-14"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminModalPassword(!showAdminModalPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-500 hover:text-slate-800 px-1 cursor-pointer"
                  >
                    {showAdminModalPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  You will need to use this new password on your next login as Administrator.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Recovery Code (For &quot;Forgot Password?&quot; on Login)
                </label>
                <input
                  type="text"
                  value={adminRecoveryCode}
                  onChange={(e) => setAdminRecoveryCode(e.target.value)}
                  placeholder="Optional secret code e.g. FC-9876"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Set a secret Recovery Code so you can reset your password from the Login page if forgotten.
                </p>
              </div>

              <div className="flex justify-end space-x-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setShowAdminPasswordModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adminLoading}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow transition duration-150 disabled:opacity-50 cursor-pointer"
                >
                  {adminLoading ? 'Saving...' : 'Update Admin Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
