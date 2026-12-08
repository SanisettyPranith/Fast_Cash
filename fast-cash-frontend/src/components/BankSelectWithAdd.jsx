import React, { useMemo, useState } from 'react';
import { createBank } from '../api';

export const DEFAULT_BANK_NAMES = [
  'HDFC',
  'SBI',
  'ICICI',
  'AXIS',
  'KOTAK',
  'RBL',
  'YES',
  'INDUSIND',
  'FEDERAL',
  'IDFC FIRST',
  'BOB',
  'CANARA',
  'PNB',
  'AMEX',
  'OTHER',
];

export default function BankSelectWithAdd({
  id,
  value = '',
  onChange,
  banks = [],
  onBankAdded,
  label = 'Bank Issuer',
  required = false,
  disabled = false,
  ariaLabel = 'Bank Issuer',
  selectClassName = '',
  placeholder = 'Select Bank',
  showLabel = false,
  extraOptions = [],
}) {
  const [adding, setAdding] = useState(false);
  const [newBankName, setNewBankName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const options = useMemo(() => {
    const names = new Set(DEFAULT_BANK_NAMES);
    (banks || []).forEach((item) => {
      const n = typeof item === 'string' ? item : item?.name;
      if (n && String(n).trim()) {
        names.add(String(n).trim().toUpperCase());
      }
    });
    if (value && String(value).trim()) {
      names.add(String(value).trim().toUpperCase());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [banks, value]);

  const handleSaveNewBank = async () => {
    const cleaned = newBankName.trim().toUpperCase();
    if (!cleaned) {
      setErrorMsg('Enter bank name.');
      return;
    }
    const exists = options.some((opt) => opt.toUpperCase() === cleaned);
    if (exists) {
      if (typeof onChange === 'function') onChange(cleaned);
      setAdding(false);
      setNewBankName('');
      setErrorMsg('');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      let created = { id: Date.now(), name: cleaned, is_active: true };
      try {
        const res = await createBank({ name: cleaned });
        if (res?.data?.name) {
          created = res.data;
        }
      } catch (err) {
        if (err?.response?.status === 400) {
          const detail = err?.response?.data?.name?.[0] || err?.response?.data?.detail;
          if (detail) {
            setErrorMsg(String(detail));
            setSaving(false);
            return;
          }
        }
      }
      if (typeof onBankAdded === 'function') {
        onBankAdded(created);
      }
      if (typeof onChange === 'function') {
        onChange(created.name || cleaned);
      }
      setAdding(false);
      setNewBankName('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-1.5">
      {showLabel && (
        <label className="block text-[11px] font-bold uppercase text-slate-600">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}
      <div className="flex items-center gap-1.5">
        <select
          id={id}
          aria-label={ariaLabel}
          value={value ? String(value).trim().toUpperCase() : ''}
          onChange={(e) => {
            if (e.target.value === '__ADD_NEW__') {
              setAdding(true);
              setErrorMsg('');
              return;
            }
            if (typeof onChange === 'function') onChange(e.target.value);
          }}
          disabled={disabled}
          className={
            selectClassName ||
            'flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500'
          }
        >
          <option value="">{placeholder}</option>
          {(extraOptions || []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
          {options.map((bankName) => (
            <option key={bankName} value={bankName}>
              {bankName}
            </option>
          ))}
          <option value="__ADD_NEW__">+ Add New Bank...</option>
        </select>
        {!disabled && (
          <button
            type="button"
            onClick={() => {
              setAdding((prev) => !prev);
              setErrorMsg('');
            }}
            className="px-2.5 py-2 rounded-lg text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 whitespace-nowrap cursor-pointer"
            title="Add New Bank"
          >
            {adding ? 'Cancel' : '+ New Bank'}
          </button>
        )}
      </div>

      {adding && !disabled && (
        <div className="flex flex-wrap items-center gap-1.5 bg-indigo-50/70 border border-indigo-200 rounded-lg p-2">
          <input
            type="text"
            aria-label="New Bank Name"
            value={newBankName}
            onChange={(e) => {
              setNewBankName(e.target.value.toUpperCase());
              setErrorMsg('');
            }}
            placeholder="e.g. AU SMALL FINANCE"
            className="flex-1 min-w-[140px] px-2.5 py-1.5 border border-indigo-300 rounded-md text-xs font-bold uppercase bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveNewBank}
            className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Bank'}
          </button>
          {errorMsg && (
            <span className="w-full text-[11px] font-semibold text-rose-600">{errorMsg}</span>
          )}
        </div>
      )}
    </div>
  );
}
