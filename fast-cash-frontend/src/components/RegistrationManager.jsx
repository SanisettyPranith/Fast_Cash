import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  getRegistrations,
  createRegistration,
  addCustomerCard,
  deleteRegistration,
  resolveMediaUrl,
} from '../api';

const BANK_OPTIONS = [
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

const NETWORK_OPTIONS = ['RUPAY', 'VISA', 'MASTER', 'AMEX'];

const EMPTY_LIST = [];

export default function RegistrationManager({
  initialRegistrations = EMPTY_LIST,
  activeBranch = 'Vijayawada',
  role = 'staff',
  currentUser = 'Staff',
  reloadData,
}) {
  const isAdmin = (role || '').toLowerCase() === 'admin';

  const [customers, setCustomers] = useState(initialRegistrations);
  const [activeMode, setActiveMode] = useState('new-customer'); // 'new-customer' | 'new-card'
  const [searchQuery, setSearchQuery] = useState('');
  const [previewDoc, setPreviewDoc] = useState(null); // { title, url }

  // Tab 1: New Customer Registration state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [aadhaarFile, setAadhaarFile] = useState(null);
  const [panNumber, setPanNumber] = useState('');
  const [panFile, setPanFile] = useState(null);
  const [bankName, setBankName] = useState('HDFC');
  const [cardNetwork, setCardNetwork] = useState('RUPAY');
  const [cardVariant, setCardVariant] = useState('');
  const [last4Digits, setLast4Digits] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Tab 2: New Card Entry for Existing Customer state (Mobile Number Search Box)
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [searchMobileInput, setSearchMobileInput] = useState('');
  const [lookedUpCustomer, setLookedUpCustomer] = useState(null);
  const [searchingPhone, setSearchingPhone] = useState(false);
  const [newCardBank, setNewCardBank] = useState('SBI');
  const [newCardNetwork, setNewCardNetwork] = useState('VISA');
  const [newCardVariant, setNewCardVariant] = useState('');
  const [newCardLast4, setNewCardLast4] = useState('');
  const [savingCard, setSavingCard] = useState(false);

  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadRegistrations = useCallback(async () => {
    try {
      const res = await getRegistrations({ branch: activeBranch });
      if (Array.isArray(res?.data)) {
        setCustomers(res.data);
      }
    } catch {
      // Keep local/initial list if offline
    }
  }, [activeBranch]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  // Live fetch registered customer details whenever 10-digit mobile number is typed in New Card Entry
  useEffect(() => {
    const cleanDigits = String(searchMobileInput || '').replace(/\D/g, '');
    if (cleanDigits.length !== 10) {
      setLookedUpCustomer(null);
      setSelectedCustomerId('');
      return;
    }

    const localMatch = (customers || []).find((c) => String(c.phone || '') === cleanDigits) || null;
    if (localMatch) {
      setLookedUpCustomer(localMatch);
      setSelectedCustomerId(String(localMatch.id));
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingPhone(true);
      try {
        const res = await getRegistrations({ phone: cleanDigits });
        if (!cancelled && Array.isArray(res?.data) && res.data.length > 0) {
          const foundCust = res.data[0];
          setLookedUpCustomer(foundCust);
          setSelectedCustomerId(String(foundCust.id));
          if (!localMatch) {
            setCustomers((prev) =>
              prev.some((c) => String(c.id) === String(foundCust.id))
                ? prev
                : [foundCust, ...prev]
            );
          }
        } else if (!cancelled && !localMatch) {
          setLookedUpCustomer(null);
          setSelectedCustomerId('');
        }
      } catch {
        // Keep local match fallback if API unreachable
      } finally {
        if (!cancelled) setSearchingPhone(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchMobileInput, customers]);

  const totalCardsCount = useMemo(
    () => (customers || []).reduce((acc, c) => acc + (Array.isArray(c.cards) ? c.cards.length : 0), 0),
    [customers]
  );

  const selectedCustomer = useMemo(() => {
    if (lookedUpCustomer && String(lookedUpCustomer.phone || '') === String(searchMobileInput || '')) {
      return (
        (customers || []).find((c) => String(c.id) === String(lookedUpCustomer.id)) || lookedUpCustomer
      );
    }
    return (customers || []).find((c) => String(c.id) === String(selectedCustomerId)) || null;
  }, [customers, selectedCustomerId, lookedUpCustomer, searchMobileInput]);

  const partialPhoneMatches = useMemo(() => {
    const clean = String(searchMobileInput || '').replace(/\D/g, '');
    if (clean.length < 3 || clean.length >= 10) return [];
    return (customers || []).filter((c) => String(c.phone || '').includes(clean)).slice(0, 5);
  }, [customers, searchMobileInput]);

  const existingCustomerBanks = useMemo(() => {
    if (!selectedCustomer || !Array.isArray(selectedCustomer.cards)) return [];
    return selectedCustomer.cards.map((card) => String(card.bank_name || '').trim().toUpperCase());
  }, [selectedCustomer]);

  const existingCustomerLast4s = useMemo(() => {
    if (!selectedCustomer || !Array.isArray(selectedCustomer.cards)) return [];
    return selectedCustomer.cards.map((card) => String(card.last_4_digits || '').trim());
  }, [selectedCustomer]);

  const filteredCustomers = useMemo(() => {
    if (!searchQuery.trim()) return customers || [];
    const q = searchQuery.trim().toLowerCase();
    return (customers || []).filter((c) => {
      const cardHay = (c.cards || [])
        .map((cd) => `${cd.bank_name} ${cd.card_network} ${cd.card_variant} ${cd.last_4_digits}`)
        .join(' ');
      const hay = `${c.full_name || ''} ${c.phone || ''} ${c.aadhaar_number || ''} ${c.pan_number || ''} ${c.registered_by || ''} ${cardHay}`.toLowerCase();
      return hay.includes(q);
    });
  }, [customers, searchQuery]);

  const resetCustomerForm = () => {
    setFullName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setAadhaarNumber('');
    setAadhaarFile(null);
    setPanNumber('');
    setPanFile(null);
    setBankName('HDFC');
    setCardNetwork('RUPAY');
    setCardVariant('');
    setLast4Digits('');
  };

  const handleRegisterCustomer = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });

    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const cleanLast4 = String(last4Digits || '').replace(/\D/g, '');
    if (!fullName.trim()) {
      setFeedback({ type: 'error', text: 'Customer full name is required.' });
      return;
    }
    if (cleanPhone.length !== 10) {
      setFeedback({ type: 'error', text: 'Mobile number must be strictly 10 digits.' });
      return;
    }
    const alreadyRegistered = (customers || []).find((c) => String(c.phone || '') === cleanPhone);
    if (alreadyRegistered) {
      setFeedback({
        type: 'error',
        text: `Mobile number ${cleanPhone} is already registered (${alreadyRegistered.full_name}). Switch to "New Card Entry" to add another card.`,
      });
      return;
    }
    if (!aadhaarFile) {
      setFeedback({ type: 'error', text: 'Please upload the Aadhaar Card photo or document.' });
      return;
    }
    if (!panFile) {
      setFeedback({ type: 'error', text: 'Please upload the PAN Card photo or document.' });
      return;
    }
    if (cleanLast4.length !== 4) {
      setFeedback({ type: 'error', text: 'Card last 4 digits must be strictly 4 digits.' });
      return;
    }

    setSavingCustomer(true);
    try {
      const formData = new FormData();
      formData.append('branch', activeBranch);
      formData.append('full_name', fullName.trim());
      formData.append('phone', cleanPhone);
      formData.append('email', email.trim());
      formData.append('address', address.trim());
      formData.append('aadhaar_number', aadhaarNumber.trim());
      formData.append('aadhaar_document', aadhaarFile);
      formData.append('pan_number', panNumber.trim().toUpperCase());
      formData.append('pan_document', panFile);
      formData.append('bank_name', bankName);
      formData.append('card_network', cardNetwork);
      formData.append('card_variant', cardVariant.trim());
      formData.append('last_4_digits', cleanLast4);

      const res = await createRegistration(formData);
      if (res?.data) {
        setCustomers((prev) => [res.data, ...prev.filter((item) => item.id !== res.data.id)]);
      } else {
        await loadRegistrations();
      }
      resetCustomerForm();
      setFeedback({
        type: 'success',
        text: `✓ Customer "${fullName.trim()}" registered with KYC docs and ${bankName} [${cleanLast4}].`,
      });
      if (reloadData) await reloadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || err.message || 'Failed to register customer.',
      });
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleOpenNewCardForCustomer = (cust) => {
    setActiveMode('new-card');
    setSearchMobileInput(String(cust.phone || ''));
    setLookedUpCustomer(cust);
    setSelectedCustomerId(String(cust.id));
    setNewCardLast4('');
    setNewCardVariant('');
    const usedBanks = (cust.cards || []).map((cd) => String(cd.bank_name || '').trim().toUpperCase());
    const nextBank = BANK_OPTIONS.find((b) => !usedBanks.includes(b)) || 'HDFC';
    setNewCardBank(nextBank);
    setFeedback({ type: '', text: '' });
  };

  const handleAddNewCard = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });

    if (!selectedCustomer) {
      setFeedback({ type: 'error', text: 'Please enter a valid registered customer 10-digit mobile number first.' });
      return;
    }

    const cleanLast4 = String(newCardLast4 || '').replace(/\D/g, '');
    const bankUpper = String(newCardBank || '').trim().toUpperCase();

    if (cleanLast4.length !== 4) {
      setFeedback({ type: 'error', text: 'Card last 4 digits must be strictly 4 digits.' });
      return;
    }
    if (existingCustomerLast4s.includes(cleanLast4)) {
      setFeedback({
        type: 'error',
        text: `Error: Card ending in [${cleanLast4}] already exists for ${selectedCustomer.full_name}. Please enter a different card.`,
      });
      return;
    }
    if (existingCustomerBanks.includes(bankUpper)) {
      setFeedback({
        type: 'error',
        text: `Error: Bank "${bankUpper}" is already registered for ${selectedCustomer.full_name}. Please select a different bank.`,
      });
      return;
    }

    setSavingCard(true);
    try {
      const res = await addCustomerCard(selectedCustomer.id, {
        bank_name: bankUpper,
        card_network: newCardNetwork,
        card_variant: newCardVariant.trim(),
        last_4_digits: cleanLast4,
      });
      if (res?.data) {
        setLookedUpCustomer(res.data);
        setCustomers((prev) =>
          prev.map((c) => (String(c.id) === String(res.data.id) ? res.data : c))
        );
      } else {
        await loadRegistrations();
      }
      setNewCardLast4('');
      setNewCardVariant('');
      setFeedback({
        type: 'success',
        text: `✓ New card ${bankUpper} [${cleanLast4}] added to ${selectedCustomer.full_name}.`,
      });
      if (reloadData) await reloadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || err.message || 'Failed to add new card.',
      });
    } finally {
      setSavingCard(false);
    }
  };

  const handleDeleteCustomer = async (cust) => {
    if (!window.confirm(`Remove registration record for "${cust.full_name}" (${cust.phone})?`)) return;
    try {
      await deleteRegistration(cust.id);
      setCustomers((prev) => prev.filter((c) => c.id !== cust.id));
      if (String(selectedCustomerId) === String(cust.id)) {
        setSelectedCustomerId('');
      }
      if (reloadData) await reloadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete registration.');
    }
  };

  const isImageUrl = (url) => /\.(png|jpe?g|gif|webp|bmp)(\?|$)/i.test(url || '');

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header + Mode Switcher Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                {activeBranch} Customer KYC Registration &amp; Cards
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                Aadhaar + PAN + Multi-Card
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Register new customers with Aadhaar &amp; PAN documents, or use New Card Entry to add additional unique bank cards later.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-right">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Customers</span>
              <p className="text-base font-extrabold text-slate-900">{customers.length}</p>
            </div>
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-3.5 py-2 text-right">
              <span className="text-[10px] uppercase font-bold text-indigo-700 block">Total Cards</span>
              <p className="text-base font-extrabold text-indigo-700">{totalCardsCount}</p>
            </div>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => {
              setActiveMode('new-customer');
              setFeedback({ type: '', text: '' });
            }}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer ${
              activeMode === 'new-customer'
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            🆔 New Customer Registration
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMode('new-card');
              setFeedback({ type: '', text: '' });
            }}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer ${
              activeMode === 'new-card'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            💳 New Card Entry (Existing Customer)
          </button>
        </div>

        {feedback.text && (
          <div
            role="alert"
            className={`p-3 rounded-xl text-xs font-semibold border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {activeMode === 'new-customer' ? (
          <form onSubmit={handleRegisterCustomer} className="space-y-4">
            {/* Step A: Customer Basic Info */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  1. Customer Personal Details
                </h4>
                <span className="text-[11px] font-semibold text-slate-500">
                  Staff: <strong>{currentUser}</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="reg-full-name" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Full Name *
                  </label>
                  <input
                    id="reg-full-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rajesh Kumar"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Mobile Number (10 Digits) *
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    maxLength={10}
                    inputMode="numeric"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="e.g. 9876543210"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Email (Optional)
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="customer@email.com"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label htmlFor="reg-address" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Address (Optional)
                  </label>
                  <input
                    id="reg-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="City / Area"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Step B: KYC Document Uploads (Aadhaar & PAN) */}
            <div className="bg-indigo-50/50 border border-indigo-200 rounded-2xl p-4 space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-950">
                2. KYC Documents Upload (Aadhaar &amp; PAN Photos / PDF / Docs)
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-indigo-100 rounded-xl p-3.5 space-y-2.5">
                  <div>
                    <label htmlFor="reg-aadhaar-num" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Aadhaar Number (Optional)
                    </label>
                    <input
                      id="reg-aadhaar-num"
                      type="text"
                      maxLength={14}
                      value={aadhaarNumber}
                      onChange={(e) => setAadhaarNumber(e.target.value)}
                      placeholder="12-digit Aadhaar No."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-aadhaar-file" className="block text-xs font-bold uppercase text-indigo-900 mb-1">
                      Aadhaar Card Photo / Document *
                    </label>
                    <input
                      id="reg-aadhaar-file"
                      type="file"
                      accept="image/*,.pdf,.doc,.docx"
                      onChange={(e) => setAadhaarFile(e.target.files?.[0] || null)}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
                    />
                    {aadhaarFile && (
                      <span className="inline-block mt-1 text-[11px] font-bold text-emerald-700">
                        ✓ Attached: {aadhaarFile.name}
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-indigo-100 rounded-xl p-3.5 space-y-2.5">
                  <div>
                    <label htmlFor="reg-pan-num" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      PAN Number (Optional)
                    </label>
                    <input
                      id="reg-pan-num"
                      type="text"
                      maxLength={10}
                      value={panNumber}
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      placeholder="e.g. ABCDE1234F"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-pan-file" className="block text-xs font-bold uppercase text-indigo-900 mb-1">
                      PAN Card Photo / Document *
                    </label>
                    <input
                      id="reg-pan-file"
                      type="file"
                      accept="image/*,.pdf,.doc,.docx"
                      onChange={(e) => setPanFile(e.target.files?.[0] || null)}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
                    />
                    {panFile && (
                      <span className="inline-block mt-1 text-[11px] font-bold text-emerald-700">
                        ✓ Attached: {panFile.name}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Step C: Initial Credit Card Details */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                3. Primary Credit Card Details
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div>
                  <label htmlFor="reg-bank-select" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Bank Name *
                  </label>
                  <select
                    id="reg-bank-select"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-bold"
                  >
                    {BANK_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="reg-network-select" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Card Network
                  </label>
                  <select
                    id="reg-network-select"
                    value={cardNetwork}
                    onChange={(e) => setCardNetwork(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold"
                  >
                    {NETWORK_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="reg-variant-input" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Card Variant
                  </label>
                  <input
                    id="reg-variant-input"
                    type="text"
                    value={cardVariant}
                    onChange={(e) => setCardVariant(e.target.value)}
                    placeholder="e.g. Millennia / Coral"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="reg-last4-input" className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Card Last 4 Digits *
                  </label>
                  <input
                    id="reg-last4-input"
                    type="text"
                    maxLength={4}
                    value={last4Digits}
                    onChange={(e) => setLast4Digits(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="e.g. 4567"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold"
                    required
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingCustomer}
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-extrabold shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {savingCustomer ? 'Registering...' : '✓ Register Customer & Save Card'}
              </button>
            </div>
          </form>
        ) : (
          /* Mode 2: New Card Entry for Existing Customer */
          <form onSubmit={handleAddNewCard} className="bg-emerald-50/40 border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  💳 Add New Card to Registered Customer
                </h4>
                <p className="text-xs text-slate-600">
                  Duplicate card last 4 digits or selecting the same bank already registered for this customer is strictly blocked.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="newcard-phone-search" className="block text-xs font-bold uppercase text-slate-700">
                Search Customer Mobile Number (10 Digits) *
              </label>
              <div className="relative">
                <input
                  id="newcard-phone-search"
                  type="tel"
                  maxLength={10}
                  inputMode="numeric"
                  value={searchMobileInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setSearchMobileInput(digits);
                    setFeedback({ type: '', text: '' });
                  }}
                  placeholder="Enter 10-digit mobile number to fetch customer details..."
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-emerald-500"
                  required
                />
                {searchMobileInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMobileInput('');
                      setLookedUpCustomer(null);
                      setSelectedCustomerId('');
                      setFeedback({ type: '', text: '' });
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    ✕ Clear
                  </button>
                )}
              </div>

              {searchingPhone && (
                <p className="text-[11px] font-semibold text-indigo-600">Searching registered customer...</p>
              )}

              {partialPhoneMatches.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {partialPhoneMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleOpenNewCardForCustomer(m)}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                    >
                      {m.full_name} ({m.phone}) • {(m.cards || []).length} card{(m.cards || []).length === 1 ? '' : 's'}
                    </button>
                  ))}
                </div>
              )}

              {searchMobileInput.length === 10 && !searchingPhone && !selectedCustomer && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-amber-900">
                    No registered customer found with mobile <strong>{searchMobileInput}</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPhone(searchMobileInput);
                      setActiveMode('new-customer');
                      setFeedback({ type: '', text: '' });
                    }}
                    className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-bold text-[11px] hover:bg-indigo-700 cursor-pointer"
                  >
                    + Register This Customer Now
                  </button>
                </div>
              )}
            </div>

            {selectedCustomer && (
              <div className="bg-white border border-emerald-200 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-extrabold text-slate-900 uppercase">
                      ✓ {selectedCustomer.full_name}
                    </span>
                    <span className="ml-2 text-xs font-mono font-bold text-indigo-700">
                      ({selectedCustomer.phone})
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCustomer.aadhaar_document_url && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        ✓ Aadhaar Uploaded
                      </span>
                    )}
                    {selectedCustomer.pan_document_url && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        ✓ PAN Uploaded
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase text-slate-500 block mb-1">
                    Existing Registered Cards:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(selectedCustomer.cards || []).map((cd) => (
                      <span
                        key={cd.id || `${cd.bank_name}-${cd.last_4_digits}`}
                        className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200"
                      >
                        {cd.bank_name} • {cd.card_network} [{cd.last_4_digits}]
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label htmlFor="newcard-bank-select" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  New Card Bank *
                </label>
                <select
                  id="newcard-bank-select"
                  value={newCardBank}
                  onChange={(e) => setNewCardBank(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-bold"
                >
                  {BANK_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}{existingCustomerBanks.includes(b) ? ' (Already Exists)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="newcard-network-select" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Card Network
                </label>
                <select
                  id="newcard-network-select"
                  value={newCardNetwork}
                  onChange={(e) => setNewCardNetwork(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold"
                >
                  {NETWORK_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="newcard-variant-input" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Card Variant
                </label>
                <input
                  id="newcard-variant-input"
                  type="text"
                  value={newCardVariant}
                  onChange={(e) => setNewCardVariant(e.target.value)}
                  placeholder="e.g. SimplySAVE / Amazon Pay"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div>
                <label htmlFor="newcard-last4-input" className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  New Card Last 4 Digits *
                </label>
                <input
                  id="newcard-last4-input"
                  type="text"
                  maxLength={4}
                  value={newCardLast4}
                  onChange={(e) => setNewCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="e.g. 8899"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingCard}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-extrabold shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {savingCard ? 'Adding Card...' : '+ Add New Card to Customer'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Registered Customers & Card Locker Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm sm:text-base font-bold text-slate-900">
              Registered Customers &amp; Card Directory ({filteredCustomers.length})
            </h4>
            <p className="text-xs text-slate-500">
              View uploaded Aadhaar &amp; PAN documents and add additional unique bank cards anytime.
            </p>
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, mobile, bank, last 4..."
            className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs w-full sm:w-64 focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 mobile-compact-table">
            <thead className="bg-slate-900 text-white uppercase text-[11px]">
              <tr>
                <th className="p-3">Customer</th>
                <th className="p-3">Mobile &amp; Info</th>
                <th className="p-3">KYC Documents</th>
                <th className="p-3">Registered Cards</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCustomers.length > 0 ? (
                filteredCustomers.map((cust) => {
                  const aadhaarUrl = resolveMediaUrl(cust.aadhaar_document_url || cust.aadhaar_document);
                  const panUrl = resolveMediaUrl(cust.pan_document_url || cust.pan_document);
                  return (
                    <tr key={cust.id} className="hover:bg-slate-50 transition">
                      <td className="p-3">
                        <span className="font-extrabold text-slate-900 uppercase block">{cust.full_name}</span>
                        <span className="text-[10px] text-slate-400">
                          By {cust.registered_by || 'Staff'}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="font-mono font-bold text-indigo-800 block">{cust.phone}</span>
                        {cust.address && <span className="text-[11px] text-slate-500">{cust.address}</span>}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1.5">
                          {aadhaarUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc({ title: `${cust.full_name} — Aadhaar Document`, url: aadhaarUrl })}
                              className="px-2 py-1 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                            >
                              📄 Aadhaar
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">No Aadhaar</span>
                          )}
                          {panUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc({ title: `${cust.full_name} — PAN Document`, url: panUrl })}
                              className="px-2 py-1 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                            >
                              📄 PAN
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">No PAN</span>
                          )}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(cust.cards || []).map((cd) => (
                            <span
                              key={cd.id || `${cd.bank_name}-${cd.last_4_digits}`}
                              className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-300"
                            >
                              {cd.bank_name} • {cd.card_network} [{cd.last_4_digits}]
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => handleOpenNewCardForCustomer(cust)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100 cursor-pointer"
                        >
                          + New Card Entry
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomer(cust)}
                            className="text-rose-600 hover:text-rose-800 font-bold text-[11px] cursor-pointer"
                          >
                            🗑️ Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-slate-400">
                    No registered customers found in {activeBranch}. Register a new customer above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h4 className="text-sm font-extrabold text-slate-900">{previewDoc.title}</h4>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 flex flex-col items-center justify-center max-h-[65vh] overflow-auto">
              {isImageUrl(previewDoc.url) ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.title}
                  className="max-w-full max-h-[58vh] rounded-lg object-contain"
                />
              ) : (
                <div className="text-center py-8 space-y-3">
                  <p className="text-xs text-slate-600">Preview ready — open or download document below:</p>
                  <a
                    href={previewDoc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700"
                  >
                    ⬇ Open / Download Document
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
