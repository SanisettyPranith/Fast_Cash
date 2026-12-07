import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../api';

const API_CHARGES_URL = `${API_BASE_URL}platform-charges/`;

export default function ChargesManager({ platformCharges = [], role = 'admin', reloadData }) {
  const canManage = role === 'admin' || role === 'team_lead';
  const [charges, setCharges] = useState(platformCharges || []);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingCharge, setEditingCharge] = useState(null);

  // Add Form state
  const [platformName, setPlatformName] = useState('');
  const [chargeType, setChargeType] = useState('flat');
  const [chargeValue, setChargeValue] = useState('0');
  const [description, setDescription] = useState('');
  const [subGateways, setSubGateways] = useState([{ name: '', charge_percent: '' }]);
  const [slabRules, setSlabRules] = useState([]);
  const [intlSurcharge, setIntlSurcharge] = useState('');
  const [amexRate, setAmexRate] = useState('');

  // Edit Form state
  const [editName, setEditName] = useState('');
  const [editChargeType, setEditChargeType] = useState('flat');
  const [editChargeValue, setEditChargeValue] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editSubGateways, setEditSubGateways] = useState([]);
  const [editSlabRules, setEditSlabRules] = useState([]);
  const [editIntlSurcharge, setEditIntlSurcharge] = useState('');
  const [editAmexRate, setEditAmexRate] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const fetchCharges = useCallback(async () => {
    try {
      const res = await axios.get(API_CHARGES_URL);
      if (Array.isArray(res.data)) {
        setCharges(res.data);
      }
    } catch (err) {
      console.warn('Direct fetch of platform charges failed:', err);
    }
  }, []);

  useEffect(() => {
    fetchCharges();
  }, [fetchCharges]);

  useEffect(() => {
    if (Array.isArray(platformCharges) && platformCharges.length > 0) {
      setCharges(platformCharges);
    }
  }, [platformCharges]);

  const openEditModal = (charge) => {
    setError('');
    setEditingCharge(charge);
    setEditName(charge.name || '');
    setEditChargeType(charge.charge_type || 'flat');
    setEditChargeValue(charge.charge_value !== undefined ? String(charge.charge_value) : '0');
    setEditDescription(charge.description || '');
    const existingSubs = Array.isArray(charge.sub_gateways) ? charge.sub_gateways : [];
    setEditSubGateways(
      existingSubs.length > 0
        ? existingSubs.map((s) => ({
            name: s.name || '',
            charge_percent: s.charge_percent !== undefined ? String(s.charge_percent) : '0',
          }))
        : []
    );
    const existingSlabs = Array.isArray(charge.slab_rules) ? charge.slab_rules : [];
    setEditSlabRules(
      existingSlabs.map((s) => ({
        min_amount: String(s.min_amount ?? ''),
        max_amount: String(s.max_amount ?? ''),
        extra_percent: String(s.extra_percent ?? ''),
        flat_fee: String(s.flat_fee ?? ''),
      }))
    );
    const netRates = charge.network_rates && typeof charge.network_rates === 'object' ? charge.network_rates : {};
    setEditIntlSurcharge(netRates.INTERNATIONAL_SURCHARGE !== undefined ? String(netRates.INTERNATIONAL_SURCHARGE) : '');
    setEditAmexRate(netRates.AMEX !== undefined ? String(netRates.AMEX) : '');
  };

  const buildNetworkRatesPayload = (amexVal, intlVal) => {
    const out = {};
    if (String(amexVal ?? '').trim() !== '') out.AMEX = Number(amexVal) || 0;
    if (String(intlVal ?? '').trim() !== '') out.INTERNATIONAL_SURCHARGE = Number(intlVal) || 0;
    return out;
  };

  const buildSlabRulesPayload = (rows) =>
    (rows || [])
      .filter((r) => String(r.min_amount ?? '').trim() !== '' || String(r.max_amount ?? '').trim() !== '' || String(r.extra_percent ?? '').trim() !== '' || String(r.flat_fee ?? '').trim() !== '')
      .map((r) => ({
        min_amount: Number(r.min_amount || 0),
        max_amount: Number(r.max_amount || 0),
        extra_percent: Number(r.extra_percent || 0),
        flat_fee: Number(r.flat_fee || 0),
      }));

  const normalizeSubGatewaysPayload = (rows) => {
    const cleaned = [];
    for (const row of rows || []) {
      const subName = String(row.name || '').trim().toUpperCase();
      const rawPct = String(row.charge_percent ?? '').trim();
      if (!subName && !rawPct) continue;
      if (!subName) {
        return { error: 'Every sub-gateway row must have a name.' };
      }
      const pct = parseFloat(rawPct || '0');
      if (isNaN(pct) || pct < 0) {
        return { error: `Invalid percentage for sub-gateway "${subName}".` };
      }
      cleaned.push({ name: subName, charge_percent: pct });
    }
    return { data: cleaned };
  };

  const handleAddCharge = async (e) => {
    e.preventDefault();
    if (!canManage) {
      alert('Unauthorized: Only administrators and team leads can configure platform charges.');
      return;
    }

    const cleanName = platformName.trim();
    const val = parseFloat(chargeValue === '' ? '0' : chargeValue);

    if (!cleanName) {
      setError('Please provide a gateway name (e.g. N1 PAY, BANKPAY, DIGISEVA).');
      return;
    }
    if (isNaN(val) || val < 0) {
      setError('Please enter a valid positive IMPS/transfer charge amount or percentage.');
      return;
    }

    const parsedSubs = normalizeSubGatewaysPayload(subGateways);
    if (parsedSubs.error) {
      setError(parsedSubs.error);
      return;
    }

    setLoading(true);
    setError('');

    try {
      await axios.post(API_CHARGES_URL, {
        name: cleanName.toUpperCase(),
        charge_type: chargeType,
        charge_value: val,
        sub_gateways: parsedSubs.data,
        slab_rules: buildSlabRulesPayload(slabRules),
        network_rates: buildNetworkRatesPayload(amexRate, intlSurcharge),
        description: description.trim(),
      });

      setPlatformName('');
      setChargeValue('0');
      setDescription('');
      setChargeType('flat');
      setSubGateways([{ name: '', charge_percent: '' }]);
      setSlabRules([]);
      setIntlSurcharge('');
      setAmexRate('');
      setShowAddModal(false);

      await fetchCharges();
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error adding platform charge:', err);
      const msg =
        err.response?.data?.name?.[0] ||
        err.response?.data?.detail ||
        err.message ||
        'Failed to add platform charge. Check backend connection.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateCharge = async (e) => {
    e.preventDefault();
    if (!editingCharge || !canManage) return;

    const cleanName = editName.trim();
    const val = parseFloat(editChargeValue === '' ? '0' : editChargeValue);

    if (!cleanName) {
      setError('Please provide a gateway name.');
      return;
    }
    if (isNaN(val) || val < 0) {
      setError('Please enter a valid positive IMPS/transfer charge amount or percentage.');
      return;
    }

    const parsedSubs = normalizeSubGatewaysPayload(editSubGateways);
    if (parsedSubs.error) {
      setError(parsedSubs.error);
      return;
    }

    setLoading(true);
    setError('');

    try {
      await axios.patch(`${API_CHARGES_URL}${editingCharge.id}/`, {
        name: cleanName.toUpperCase(),
        charge_type: editChargeType,
        charge_value: val,
        sub_gateways: parsedSubs.data,
        slab_rules: buildSlabRulesPayload(editSlabRules),
        network_rates: buildNetworkRatesPayload(editAmexRate, editIntlSurcharge),
        description: editDescription.trim(),
      });

      setEditingCharge(null);

      await fetchCharges();
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error updating platform charge:', err);
      const msg =
        err.response?.data?.name?.[0] ||
        err.response?.data?.detail ||
        err.message ||
        'Failed to update platform charge. Check backend connection.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCharge = async (chargeId, name) => {
    if (!canManage) {
      alert('Unauthorized: Only administrators and team leads can delete platform charges.');
      return;
    }

    if (!window.confirm(`Are you sure you want to delete platform charge for "${name}"?`)) return;

    try {
      await axios.delete(`${API_CHARGES_URL}${chargeId}/`);
      setCharges((prev) => prev.filter((c) => c.id !== chargeId));
      if (reloadData) await reloadData();
    } catch (err) {
      console.error('Error deleting platform charge:', err);
      const isNet = err.message === 'Network Error' || !err.response;
      const msg = isNet
        ? 'Failed to delete: Django backend server is offline. Please start it with: python manage.py runserver'
        : (err.response?.data?.detail || err.message || 'Failed to delete platform charge.');
      alert(msg);
    }
  };

  const handleRestoreDefaults = async () => {
    if (!canManage) return;
    try {
      setLoading(true);
      await axios.post(`${API_CHARGES_URL}restore-defaults/`);
      await fetchCharges();
      if (reloadData) await reloadData();
    } catch (err) {
      console.warn('Could not restore defaults:', err);
    } finally {
      setLoading(false);
    }
  };

  const displayCharges = charges.length > 0 ? charges : platformCharges;

  const filteredCharges = displayCharges.filter((item) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    const subsMatch = Array.isArray(item.sub_gateways)
      ? item.sub_gateways.some((s) => (s.name || '').toLowerCase().includes(term))
      : false;
    return (
      (item.name || '').toLowerCase().includes(term) ||
      (item.description || '').toLowerCase().includes(term) ||
      (item.charge_type || '').toLowerCase().includes(term) ||
      subsMatch
    );
  });

  const renderSubGatewayEditor = (rows, setRows) => (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
            Sub-Gateways &amp; Our Charges (%)
          </label>
          <p className="text-[11px] text-slate-500">
            When staff select this gateway and a sub-gateway, Our Charge (%) auto-applies silently.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRows([...rows, { name: '', charge_percent: '' }])}
          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition"
        >
          + Add Sub-Gateway
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-slate-400 italic py-1">
          No sub-gateways added. Click &quot;+ Add Sub-Gateway&quot; to add sub-options (e.g. N TRAVEL at 1.56%).
        </p>
      ) : (
        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
          {rows.map((row, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
              <div className="col-span-7">
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) => {
                    const next = [...rows];
                    next[idx] = { ...next[idx], name: e.target.value };
                    setRows(next);
                  }}
                  placeholder="Sub-Gateway (e.g. N TRAVEL)"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold uppercase bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="col-span-4">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={row.charge_percent}
                  onChange={(e) => {
                    const next = [...rows];
                    next[idx] = { ...next[idx], charge_percent: e.target.value };
                    setRows(next);
                  }}
                  placeholder="Our % (e.g. 1.56)"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="col-span-1 text-right">
                <button
                  type="button"
                  onClick={() => setRows(rows.filter((_, rIdx) => rIdx !== idx))}
                  className="text-rose-500 hover:text-rose-700 font-bold text-sm px-1.5 py-1 rounded hover:bg-rose-50 transition"
                  title="Remove sub-gateway"
                  aria-label="Remove sub-gateway"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderSlabAndNetworkEditor = (slabs, setSlabs, amexVal, setAmexVal, intlVal, setIntlVal) => (
    <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-amber-900">
            Slab MDR &amp; Card Network Surcharges (Optional)
          </label>
          <p className="text-[11px] text-amber-800">
            Configure International card surcharge, AMEX base rate, or amount-slab extra fees.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSlabs([...(slabs || []), { min_amount: '', max_amount: '', extra_percent: '', flat_fee: '' }])}
          className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 transition cursor-pointer"
        >
          + Add Slab
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">AMEX Base Rate (%)</label>
          <input
            type="number"
            step="0.01"
            value={amexVal}
            onChange={(e) => setAmexVal(e.target.value)}
            placeholder="e.g. 2.90"
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">International Surcharge (+%)</label>
          <input
            type="number"
            step="0.01"
            value={intlVal}
            onChange={(e) => setIntlVal(e.target.value)}
            placeholder="e.g. 1.00"
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
          />
        </div>
      </div>
      {(slabs || []).map((sl, sIdx) => (
        <div key={sIdx} className="grid grid-cols-9 gap-1.5 items-center">
          <input
            type="number"
            placeholder="Min ₹"
            value={sl.min_amount}
            onChange={(e) => {
              const next = [...slabs];
              next[sIdx] = { ...next[sIdx], min_amount: e.target.value };
              setSlabs(next);
            }}
            className="col-span-2 px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
          />
          <input
            type="number"
            placeholder="Max ₹"
            value={sl.max_amount}
            onChange={(e) => {
              const next = [...slabs];
              next[sIdx] = { ...next[sIdx], max_amount: e.target.value };
              setSlabs(next);
            }}
            className="col-span-2 px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
          />
          <input
            type="number"
            step="0.01"
            placeholder="+%"
            value={sl.extra_percent}
            onChange={(e) => {
              const next = [...slabs];
              next[sIdx] = { ...next[sIdx], extra_percent: e.target.value };
              setSlabs(next);
            }}
            className="col-span-2 px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
          />
          <input
            type="number"
            step="0.01"
            placeholder="+₹"
            value={sl.flat_fee}
            onChange={(e) => {
              const next = [...slabs];
              next[sIdx] = { ...next[sIdx], flat_fee: e.target.value };
              setSlabs(next);
            }}
            className="col-span-2 px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
          />
          <button
            type="button"
            onClick={() => setSlabs(slabs.filter((_, i) => i !== sIdx))}
            className="col-span-1 text-rose-600 font-bold text-xs cursor-pointer"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-6 space-y-4 sm:space-y-6">
      {/* Header & Add Button */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">Platform &amp; Gateway Charges</h3>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
              Admin &amp; Team Lead
            </span>
            <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
              {displayCharges.length} Gateways
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Configure primary gateways (N1 PAY, BANKPAY, DIGISEVA, FINKEDA, PAYBIJILI 9), IMPS transfer fees, and sub-gateway Our Charge (%) rates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search gateway or sub-gateway..."
            className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm w-full sm:w-60"
          />
          {canManage && (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto mobile-stack-actions">
              <button
                onClick={handleRestoreDefaults}
                className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-semibold shadow-sm transition flex items-center space-x-1.5 whitespace-nowrap cursor-pointer"
                title="Load or restore default gateways and sub-gateways"
              >
                <span>↺</span>
                <span>Restore Defaults</span>
              </button>
              <button
                onClick={() => {
                  setError('');
                  setSubGateways([{ name: '', charge_percent: '' }]);
                  setChargeValue('0');
                  setShowAddModal(true);
                }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-sm font-semibold shadow-sm transition flex items-center space-x-2 whitespace-nowrap cursor-pointer"
              >
                <span>⚡ Add Platform Charge</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Charges Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredCharges.length > 0 ? (
          filteredCharges.map((item) => {
            const subs = Array.isArray(item.sub_gateways) ? item.sub_gateways : [];
            return (
              <div
                key={item.id}
                className="bg-slate-50/70 border border-slate-200/90 rounded-2xl p-5 hover:shadow-md transition-shadow duration-200 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <div className="flex items-center space-x-2.5">
                      <div className="w-9 h-9 rounded-xl bg-indigo-100/70 text-indigo-700 flex items-center justify-center font-bold text-sm">
                        ⚡
                      </div>
                      <div>
                        <h4 className="font-extrabold text-slate-900 text-base">{item.name}</h4>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-700">
                          {item.charge_type === 'percent' ? 'Percentage %' : 'IMPS / Flat Fee (₹)'}
                        </span>
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex items-center space-x-1.5">
                        <button
                          onClick={() => openEditModal(item)}
                          className="flex items-center space-x-1 text-slate-600 hover:text-indigo-600 px-2 py-1 rounded-lg hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 transition text-xs font-semibold cursor-pointer"
                          title="Edit Platform Charge"
                        >
                          <span>✏️</span>
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => handleDeleteCharge(item.id, item.name)}
                          className="text-slate-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition text-xs cursor-pointer"
                          title="Delete Charge"
                          aria-label="Delete Charge"
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 space-y-3">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-slate-500 font-medium">IMPS / Transfer Fee:</span>
                      <span className="text-xl font-extrabold text-rose-600 font-mono">
                        {item.charge_type === 'percent'
                          ? `${Number(item.charge_value)}%`
                          : `₹${Number(item.charge_value).toFixed(2)}`}
                      </span>
                    </div>

                    {/* Sub-Gateways List */}
                    <div className="bg-white border border-slate-200/80 rounded-xl p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <span>Sub-Gateways ({subs.length})</span>
                        <span>Our Charge</span>
                      </div>
                      {subs.length > 0 ? (
                        <div className="divide-y divide-slate-100">
                          {subs.map((sub, sIdx) => (
                            <div
                              key={`${sub.name}-${sIdx}`}
                              className="py-1 flex items-center justify-between text-xs"
                            >
                              <span className="font-semibold text-slate-800">{sub.name}</span>
                              <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                                {Number(sub.charge_percent).toFixed(2)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-400 italic">
                          No sub-gateways configured. Click Edit to add.
                        </p>
                      )}
                    </div>

                    {item.description && (
                      <p className="text-[11px] text-slate-500 italic">{item.description}</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Auto-calculates Our Chrg &amp; Profit</span>
                  <span className="font-semibold text-emerald-600">Active</span>
                </div>
              </div>
            );
          })
        ) : (
          <div className="col-span-3 text-center py-12 text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl bg-white">
            <p className="font-semibold text-slate-700">
              {searchTerm ? `No gateways match "${searchTerm}".` : 'No gateway charges configured yet.'}
            </p>
            <p className="text-xs mt-1 text-slate-400">
              {searchTerm ? (
                <button onClick={() => setSearchTerm('')} className="text-indigo-600 underline font-semibold">
                  Clear search
                </button>
              ) : (
                'Click "Restore Defaults" or "+ Add Platform Charge" above to configure gateways.'
              )}
            </p>
          </div>
        )}
      </div>

      {/* Add Platform Charge Modal */}
      {showAddModal && canManage && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6 space-y-5 my-8">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h4 className="text-lg font-bold text-slate-900">Add Gateway &amp; Sub-Gateway Charges</h4>
                <p className="text-xs text-slate-500">Configure IMPS transfer fee and sub-gateway Our Charge (%) rates.</p>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl leading-none"
              >
                &times;
              </button>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleAddCharge} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Gateway Name *
                </label>
                <input
                  type="text"
                  value={platformName}
                  onChange={(e) => setPlatformName(e.target.value)}
                  placeholder="e.g. N1 PAY, BANKPAY, DIGISEVA, FINKEDA"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    IMPS / Fee Type
                  </label>
                  <select
                    value={chargeType}
                    onChange={(e) => setChargeType(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="flat">Flat IMPS Fee (₹)</option>
                    <option value="percent">Percentage (%)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    IMPS / Fee Amount ({chargeType === 'percent' ? '%' : '₹'}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={chargeValue}
                    onChange={(e) => setChargeValue(e.target.value)}
                    placeholder={chargeType === 'percent' ? 'e.g. 1.25' : 'e.g. 20.00'}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
              </div>

              {renderSubGatewayEditor(subGateways, setSubGateways)}

              {renderSlabAndNetworkEditor(slabRules, setSlabRules, amexRate, setAmexRate, intlSurcharge, setIntlSurcharge)}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Optional Description / Notes
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. N1 Pay portal transfer & IMPS charges"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow-sm transition disabled:opacity-50"
                >
                  {loading ? 'Saving...' : 'Add Platform Charge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Platform Charge Modal */}
      {editingCharge && canManage && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6 space-y-5 my-8">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h4 className="text-lg font-bold text-slate-900">Edit Charge: {editingCharge.name}</h4>
                <p className="text-xs text-slate-500">Update IMPS fee and sub-gateway Our Charge (%) rates.</p>
              </div>
              <button
                onClick={() => setEditingCharge(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl leading-none"
              >
                &times;
              </button>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleUpdateCharge} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Gateway Name *
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    IMPS / Fee Type
                  </label>
                  <select
                    value={editChargeType}
                    onChange={(e) => setEditChargeType(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="flat">Flat IMPS Fee (₹)</option>
                    <option value="percent">Percentage (%)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    IMPS / Fee Amount ({editChargeType === 'percent' ? '%' : '₹'}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editChargeValue}
                    onChange={(e) => setEditChargeValue(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
              </div>

              {renderSubGatewayEditor(editSubGateways, setEditSubGateways)}

              {renderSlabAndNetworkEditor(editSlabRules, setEditSlabRules, editAmexRate, setEditAmexRate, editIntlSurcharge, setEditIntlSurcharge)}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Optional Description / Notes
                </label>
                <input
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditingCharge(null)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow-sm transition disabled:opacity-50"
                >
                  {loading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
