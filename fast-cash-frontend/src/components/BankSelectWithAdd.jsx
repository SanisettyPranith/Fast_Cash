import React, { useMemo, useRef, useState } from 'react';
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

const SHORT_BANK_ACRONYMS = new Set([
  'HDFC',
  'SBI',
  'ICICI',
  'RBL',
  'BOB',
  'PNB',
  'AMEX',
  'IDFC',
  'IDBI',
  'HSBC',
  'DBS',
  'DCB',
  'CSB',
  'CUB',
  'KVB',
  'TMB',
  'IOB',
  'UCO',
  'JKB',
  'APGB',
  'APGVB',
  'TGB',
  'KGB',
  'NSDL',
  'AU',
  'YES',
]);

const EXACT_TYPO_MAP = {
  grammeena: 'Grameena',
  grammena: 'Grameena',
  garmeena: 'Grameena',
  grameenaa: 'Grameena',
  gramena: 'Grameena',
  grammin: 'Gramin',
  grameen: 'Grameen',
  gramina: 'Gramina',
  andhraa: 'Andhra',
  andra: 'Andhra',
  andrah: 'Andhra',
  pragati: 'Pragathi',
  prgathi: 'Pragathi',
  chaitnya: 'Chaitanya',
  chaitaniya: 'Chaitanya',
  godavri: 'Godavari',
  godavary: 'Godavari',
  saptagri: 'Saptagiri',
  sapthagiri: 'Saptagiri',
  telengana: 'Telangana',
  telenagana: 'Telangana',
  maharastra: 'Maharashtra',
  maharasthra: 'Maharashtra',
  karnatka: 'Karnataka',
  karntaka: 'Karnataka',
  barooda: 'Baroda',
  baroad: 'Baroda',
  coperative: 'Cooperative',
  cooprative: 'Cooperative',
  coopretive: 'Cooperative',
  cooperatve: 'Cooperative',
  kanara: 'Canara',
  canra: 'Canara',
  panjab: 'Punjab',
  punjb: 'Punjab',
  syndiacte: 'Syndicate',
  sindicate: 'Syndicate',
  fedral: 'Federal',
  federel: 'Federal',
  indusend: 'IndusInd',
  kotack: 'Kotak',
  karoor: 'Karur',
  vysaya: 'Vysya',
  vyasya: 'Vysya',
  sarswat: 'Saraswat',
  saraswath: 'Saraswat',
  laxmi: 'Lakshmi',
  lakshimi: 'Lakshmi',
  mercentile: 'Mercantile',
  mercantil: 'Mercantile',
  fianance: 'Finance',
  finace: 'Finance',
  financ: 'Finance',
  fincorp: 'FinCorp',
  bharat: 'Bharat',
  bharath: 'Bharat',
  bharatiya: 'Bharatiya',
  vikash: 'Vikas',
  vikass: 'Vikas',
  bandan: 'Bandhan',
  equitass: 'Equitas',
  ujjwan: 'Ujjivan',
  ujivan: 'Ujjivan',
  dhanlakshmi: 'Dhanlaxmi',
  dhanlaxmi: 'Dhanlaxmi',
  tamilnadu: 'Tamilnad',
  kashmeer: 'Kashmir',
  nanital: 'Nainital',
  alahabad: 'Allahabad',
  allahbad: 'Allahabad',
  centrel: 'Central',
  cental: 'Central',
  oversea: 'Overseas',
  oversease: 'Overseas',
  indain: 'Indian',
  nationl: 'National',
  natonal: 'National',
  unoin: 'Union',
  baank: 'Bank',
  bnk: 'Bank',
};

const BANK_DICTIONARY = [
  'Andhra',
  'Pragathi',
  'Grameena',
  'Gramin',
  'Gramina',
  'Rural',
  'Cooperative',
  'Karnataka',
  'Maharashtra',
  'Telangana',
  'Chaitanya',
  'Godavari',
  'Saptagiri',
  'Krishna',
  'Baroda',
  'Canara',
  'Punjab',
  'National',
  'Union',
  'Central',
  'Indian',
  'Overseas',
  'Syndicate',
  'Federal',
  'IndusInd',
  'Kotak',
  'Mahindra',
  'Axis',
  'Bandhan',
  'Equitas',
  'Ujjivan',
  'Suryoday',
  'Dhanlaxmi',
  'Lakshmi',
  'Vilas',
  'Karur',
  'Vysya',
  'Tamilnad',
  'Mercantile',
  'Saraswat',
  'Cosmos',
  'Abhyudaya',
  'Nainital',
  'Kashmir',
  'Small',
  'Finance',
  'Bank',
  'Bharatiya',
  'Vikas',
  'South',
  'North',
  'East',
  'West',
  'Deccan',
  'Konkan',
  'Vidarbha',
  'Saurashtra',
  'Barclays',
  'Standard',
  'Chartered',
  'Citibank',
  'Deutsche',
  'Paytm',
  'Airtel',
  'Fino',
];

const editDistance = (a, b) => {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
};

const formatWordFirstCapital = (word) => {
  if (!word) return '';
  const upper = word.toUpperCase();
  if (SHORT_BANK_ACRONYMS.has(upper)) return upper;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
};

const formatBankTitleCase = (raw) =>
  String(raw || '')
    .split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) ? part : formatWordFirstCapital(part)))
    .join('');

const correctWordOnce = (word) => {
  if (!word || !/^[a-zA-Z]+$/.test(word)) return { corrected: word, changed: false };
  const lower = word.toLowerCase();
  if (SHORT_BANK_ACRONYMS.has(word.toUpperCase())) {
    return { corrected: word.toUpperCase(), changed: false };
  }
  if (EXACT_TYPO_MAP[lower]) {
    const target = EXACT_TYPO_MAP[lower];
    return { corrected: target, changed: lower !== target.toLowerCase() };
  }
  if (lower.length >= 5) {
    let bestWord = null;
    let bestDist = 99;
    for (let i = 0; i < BANK_DICTIONARY.length; i += 1) {
      const cand = BANK_DICTIONARY[i];
      if (cand.toLowerCase() === lower) return { corrected: cand, changed: false };
      if (Math.abs(cand.length - lower.length) > 2) continue;
      if (cand.charAt(0).toLowerCase() !== lower.charAt(0)) continue;
      const dist = editDistance(lower, cand.toLowerCase());
      const maxAllowed = lower.length >= 7 ? 2 : 1;
      if (dist > 0 && dist <= maxAllowed && dist < bestDist) {
        bestDist = dist;
        bestWord = cand;
      }
    }
    if (bestWord) {
      return { corrected: bestWord, changed: true };
    }
  }
  return { corrected: formatWordFirstCapital(word), changed: false };
};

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
  const autoCorrectedOnceRef = useRef(false);
  const suppressAutoCorrectRef = useRef(false);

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

  const resetAddSession = () => {
    autoCorrectedOnceRef.current = false;
    suppressAutoCorrectRef.current = false;
    setNewBankName('');
    setErrorMsg('');
  };

  const applyTitleAndOptionalCorrect = (rawVal, finalizeLastWord = false) => {
    const hasTrailingSpace = /\s$/.test(rawVal);
    const parts = rawVal.split(/(\s+)/);
    const nonSpaceIndices = parts
      .map((p, idx) => (!/^\s*$/.test(p) ? idx : -1))
      .filter((idx) => idx >= 0);
    const lastWordIdx = nonSpaceIndices.length > 0 ? nonSpaceIndices[nonSpaceIndices.length - 1] : -1;

    const mapped = parts.map((part, idx) => {
      if (/^\s*$/.test(part)) return part;
      const shouldSpellCheck =
        !suppressAutoCorrectRef.current &&
        !autoCorrectedOnceRef.current &&
        (finalizeLastWord || hasTrailingSpace || idx < lastWordIdx);
      if (shouldSpellCheck) {
        const res = correctWordOnce(part);
        if (res.changed) {
          autoCorrectedOnceRef.current = true;
        }
        return res.corrected;
      }
      return formatWordFirstCapital(part);
    });
    return mapped.join('');
  };

  const handleNewBankChange = (rawVal) => {
    setErrorMsg('');
    if (rawVal.length < newBankName.length && autoCorrectedOnceRef.current) {
      suppressAutoCorrectRef.current = true;
    }
    if (suppressAutoCorrectRef.current) {
      setNewBankName(formatBankTitleCase(rawVal));
      return;
    }
    setNewBankName(applyTitleAndOptionalCorrect(rawVal, false));
  };

  const handleNewBankKeyDown = (e) => {
    if ((e.key === 'Backspace' || e.key === 'Delete') && autoCorrectedOnceRef.current) {
      suppressAutoCorrectRef.current = true;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveNewBank();
    }
  };

  const handleSaveNewBank = async () => {
    const formatted = suppressAutoCorrectRef.current
      ? formatBankTitleCase(newBankName).trim()
      : applyTitleAndOptionalCorrect(newBankName, true).trim();
    const cleanedUpper = formatted.toUpperCase();
    if (!cleanedUpper) {
      setErrorMsg('Enter bank name.');
      return;
    }
    const exists = options.some((opt) => opt.toUpperCase() === cleanedUpper);
    if (exists) {
      if (typeof onChange === 'function') onChange(cleanedUpper);
      setAdding(false);
      resetAddSession();
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      let created = { id: Date.now(), name: cleanedUpper, is_active: true };
      try {
        const res = await createBank({ name: cleanedUpper });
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
        onChange(created.name || cleanedUpper);
      }
      setAdding(false);
      resetAddSession();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative space-y-1.5">
      {showLabel && (
        <div className="flex items-center justify-between gap-2">
          <label className="block text-[11px] font-bold uppercase text-slate-600">
            {label} {required && <span className="text-rose-500">*</span>}
          </label>
          {!disabled && (
            <button
              type="button"
              onClick={() => {
                if (adding) {
                  setAdding(false);
                  resetAddSession();
                } else {
                  resetAddSession();
                  setAdding(true);
                }
              }}
              className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap"
            >
              {adding ? 'Close' : '+ New Bank'}
            </button>
          )}
        </div>
      )}
      <div className="w-full">
        <select
          id={id}
          aria-label={ariaLabel}
          value={value ? String(value).trim().toUpperCase() : ''}
          onChange={(e) => {
            if (e.target.value === '__ADD_NEW__') {
              resetAddSession();
              setAdding(true);
              return;
            }
            if (typeof onChange === 'function') onChange(e.target.value);
          }}
          disabled={disabled}
          className={
            selectClassName ||
            'w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500'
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
        {!showLabel && !disabled && (
          <div className="flex justify-end mt-1">
            <button
              type="button"
              onClick={() => {
                if (adding) {
                  setAdding(false);
                  resetAddSession();
                } else {
                  resetAddSession();
                  setAdding(true);
                }
              }}
              className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded cursor-pointer whitespace-nowrap"
            >
              {adding ? 'Close' : '+ New Bank'}
            </button>
          </div>
        )}
      </div>

      {adding && !disabled && (
        <div className="sm:absolute sm:left-0 sm:top-full sm:mt-1 z-30 w-full sm:min-w-[300px] bg-white border-2 border-indigo-300 shadow-xl rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase text-indigo-900">
              Add New Bank Name
            </span>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                resetAddSession();
              }}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <input
            type="text"
            aria-label="New Bank Name"
            value={newBankName}
            onChange={(e) => handleNewBankChange(e.target.value)}
            onKeyDown={handleNewBankKeyDown}
            onBlur={() => {
              if (!suppressAutoCorrectRef.current && newBankName.trim()) {
                setNewBankName((prev) => applyTitleAndOptionalCorrect(prev, true));
              }
            }}
            placeholder="e.g. Andhra Pragathi Grameena Bank"
            className="w-full px-3 py-2 border border-indigo-300 rounded-lg text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {errorMsg && (
            <div className="text-[11px] font-semibold text-rose-600">{errorMsg}</div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                resetAddSession();
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveNewBank}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Bank'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
