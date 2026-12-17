import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import App from './App';
import Dashboard from './components/Dashboard';
import TransactionsTable from './components/TransactionsTable';
import ChargesManager from './components/ChargesManager';
import BillingManager from './components/BillingManager';
import Reports from './components/Reports';
import EmployeeDetails from './components/EmployeeDetails';
import PendingTransactions from './components/PendingTransactions';
import WalletToAccountManager from './components/WalletToAccountManager';
import CashManager from './components/CashManager';
import QrManager from './components/QrManager';
import DebtsManager from './components/DebtsManager';
import CardToCardPayment from './components/CardToCardPayment';
import AttendanceManager from './components/AttendanceManager';

const getLocalTodayStr = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};

test('renders Fast Cash Login by default', () => {
  render(<App />);
  const brandElements = screen.getAllByText(/FAST CASH/i);
  expect(brandElements.length).toBeGreaterThan(0);
  expect(screen.getByText(/Welcome Back/i)).toBeInTheDocument();
});

test('renders Dashboard with progress bar chart and staff leaderboard', () => {
  const sampleTransactions = [
    {
      id: 1,
      title: 'Vijayawada - LAKSHMI - Customer 1',
      branch: 'Vijayawada',
      client_name: 'LAKSHMI',
      customer_name: 'Customer 1',
      amount: '50000.00',
      rate: '2.00',
      original_charges: '1.20',
      profit_made: '400.00',
      date: getLocalTodayStr(),
    },
    {
      id: 2,
      title: 'Vijayawada - KAVYA - Customer 2',
      branch: 'Vijayawada',
      client_name: 'KAVYA',
      customer_name: 'Customer 2',
      amount: '25000.00',
      rate: '1.80',
      original_charges: '1.00',
      profit_made: '200.00',
      date: getLocalTodayStr(),
    },
  ];

  render(<Dashboard transactions={sampleTransactions} activeBranch="Vijayawada" />);
  expect(screen.getByText(/Today's Transaction Progress/i)).toBeInTheDocument();
  expect(screen.getByText(/Staff Leaderboard/i)).toBeInTheDocument();
  expect(screen.getAllByText('LAKSHMI').length).toBeGreaterThan(0);
  expect(screen.getAllByText('KAVYA').length).toBeGreaterThan(0);
});

test('renders TransactionsTable with staff field, delete action, and branch-specific modal', () => {
  const sampleTransactions = [
    {
      id: 1,
      branch: 'Vijayawada',
      client_name: 'PRATHYUSHA',
      customer_name: 'Rajesh',
      source_id: '49000.00',
      payment_mode: 'UPI',
      amount: '50000.00',
      rate: '2.00',
      original_charges: '1.00',
      profit_made: '500.00',
      bank_issuer: 'HDFC',
      network: 'RUPAY',
      payout_dest: 'Lavanya',
    },
  ];

  render(
    <TransactionsTable
      transactions={sampleTransactions}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  // Table headers & row data
  expect(screen.getByText('Staff')).toBeInTheDocument();
  expect(screen.getByText('Customer Amt')).toBeInTheDocument();
  expect(screen.getByText('Gateway / Sub-Gateway')).toBeInTheDocument();
  expect(screen.getByText('Bank / Network')).toBeInTheDocument();
  expect(screen.getByText('Payment Method')).toBeInTheDocument();
  expect(screen.getByText('Card Verification')).toBeInTheDocument();
  expect(screen.getByText('Rajesh')).toBeInTheDocument();
  expect(screen.getByText('Delete')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Download CSV/i })).toBeInTheDocument();

  // Open modal and test auto-calculation
  const addBtn = screen.getByText(/\+ New Swipe Entry/i);
  fireEvent.click(addBtn);

  const principalInput = screen.getByPlaceholderText(/e\.g\. 99999/i);
  const custRateInput = screen.getByPlaceholderText(/e\.g\. 1\.50/i);
  const origRateInput = screen.getByPlaceholderText(/e\.g\. 0\.80/i);

  fireEvent.change(principalInput, { target: { value: '10000' } });
  fireEvent.change(custRateInput, { target: { value: '2' } });
  fireEvent.change(origRateInput, { target: { value: '1.2' } });

  // Customer Amount = 10000 - (10000 * 2 / 100) = 9800.00
  // Profit Made = 10000 * ((2 - 1.2) / 100) = 80.00
  expect(screen.getByDisplayValue('₹ 9800.00')).toBeInTheDocument();
  expect(screen.getByDisplayValue('₹ 80.00')).toBeInTheDocument();
});

test('changes staff options when switching between Vijayawada and Bhavanipuram based on directory', () => {
  const sampleDirectoryVijayawada = [
    { id: 1, name: 'NITHIN', branch: 'Vijayawada' },
  ];
  const sampleDirectoryBhavanipuram = [
    { id: 2, name: 'KISHORE', branch: 'Bhavanipuram' },
  ];

  const { rerender } = render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      directory={sampleDirectoryVijayawada}
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
  expect(screen.getByText('NITHIN')).toBeInTheDocument();
  expect(screen.queryByText('PRATHYUSHA')).not.toBeInTheDocument();

  rerender(
    <TransactionsTable
      transactions={[]}
      currentSheet="Bhavanipuram"
      role="admin"
      directory={sampleDirectoryBhavanipuram}
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
  expect(screen.getByText('KISHORE')).toBeInTheDocument();
  expect(screen.queryByText('RAMYA')).not.toBeInTheDocument();
});

test('auto-deducts platform charge from profit in TransactionsTable', () => {
  const sampleCharges = [
    { id: 1, name: 'IMPS', charge_type: 'flat', charge_value: '5.00' },
  ];
  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
      platformCharges={sampleCharges}
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

  const principalInput = screen.getByPlaceholderText(/e\.g\. 99999/i);
  const custRateInput = screen.getByPlaceholderText(/e\.g\. 1\.50/i);
  const origRateInput = screen.getByPlaceholderText(/e\.g\. 0\.80/i);

  fireEvent.change(principalInput, { target: { value: '10000' } });
  fireEvent.change(custRateInput, { target: { value: '2' } });
  fireEvent.change(origRateInput, { target: { value: '1.2' } });

  // Gross profit = 10000 * (2 - 1.2)% = 80.00
  // Minus IMPS charge (5.00) = 75.00
  expect(screen.getByDisplayValue('₹ 75.00')).toBeInTheDocument();
});

test('renders ChargesManager for admin with platform charges and add modal', () => {
  const sampleCharges = [
    { id: 1, name: 'IMPS', charge_type: 'flat', charge_value: '5.00' },
    { id: 2, name: 'NEFT', charge_type: 'flat', charge_value: '2.50' },
  ];

  render(
    <ChargesManager
      platformCharges={sampleCharges}
      role="admin"
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText(/Platform & Gateway Charges/i)).toBeInTheDocument();
  expect(screen.getByText('IMPS')).toBeInTheDocument();
  expect(screen.getByText('NEFT')).toBeInTheDocument();
  expect(screen.getByText('₹5.00')).toBeInTheDocument();
  expect(screen.getByText('₹2.50')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /⚡ Add Platform Charge/i })).toBeInTheDocument();
});

test('hides month pill buttons and filters transactions cleanly via calendar date picker', () => {
  const sampleTransactions = [
    {
      id: 1,
      date: '2026-11-19',
      client_name: 'NITHIN',
      customer_name: 'Nov Customer',
      amount: '50000.00',
      profit_made: '1000.00',
      branch: 'Vijayawada',
    },
    {
      id: 2,
      date: '2026-12-05',
      client_name: 'NITHIN',
      customer_name: 'Dec Customer',
      amount: '75000.00',
      profit_made: '1500.00',
      branch: 'Vijayawada',
    },
  ];

  render(
    <TransactionsTable
      transactions={sampleTransactions}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  // Month filter pills are removed
  expect(screen.queryByText(/^MONTH:$/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Nov/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Dec/i })).not.toBeInTheDocument();

  // Both records visible initially across All Years
  expect(screen.getByText('Nov Customer')).toBeInTheDocument();
  expect(screen.getByText('Dec Customer')).toBeInTheDocument();

  // Filter using Calendar Date picker
  const dateInput = screen.getByLabelText(/Filter by Date/i);
  fireEvent.change(dateInput, { target: { value: '2026-11-19' } });
  expect(screen.getByText('Nov Customer')).toBeInTheDocument();
  expect(screen.queryByText('Dec Customer')).not.toBeInTheDocument();

  fireEvent.change(dateInput, { target: { value: '2026-12-05' } });
  expect(screen.queryByText('Nov Customer')).not.toBeInTheDocument();
  expect(screen.getByText('Dec Customer')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Clear Date/i }));
  expect(screen.getByText('Nov Customer')).toBeInTheDocument();
  expect(screen.getByText('Dec Customer')).toBeInTheDocument();
});

test('triggers CSV download when clicking Download CSV button', () => {
  const sampleTransactions = [
    {
      id: 1,
      date: '2026-11-19',
      client_name: 'NITHIN',
      customer_name: 'Rajesh',
      amount: '50000.00',
      profit_made: '1000.00',
      branch: 'Vijayawada',
    },
  ];

  render(
    <TransactionsTable
      transactions={sampleTransactions}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  const downloadBtn = screen.getByRole('button', { name: /Download CSV/i });
  expect(downloadBtn).toBeInTheDocument();
  expect(downloadBtn).not.toBeDisabled();
  fireEvent.click(downloadBtn);
});

test('renders BillingManager with Excel grid, pending amount, and status pill', () => {
  const sampleBilling = [
    {
      id: 1,
      branch: 'Vijayawada',
      date: '2026-11-20',
      employee_name: 'NITHIN',
      customer_name: 'SHAIK CHINNA',
      customer_phone: '9704417786',
      total_bill_amount: '148000.00',
      total_paid_amount: '100000.00',
      pending_amount: '48000.00',
      bill_status: 'PARTIAL',
      bill_splits: [
        { id: '1', date: '2026-11-20', amount: 50000, gateway: 'CENTRAL QR' },
        { id: '2', date: '2026-11-20', amount: 50000, gateway: 'N1PAY 9' },
      ],
      total_swipe_amount: '148000.00',
      swipe_splits: [
        { id: '1', amount: 148000, gateway: 'N1PAY 9', pg_charges: 250 },
      ],
      cc_bank: 'SBI',
      card_type: 'MASTER',
      cc_variant: 'PULSE',
      cc_last_4: '2409',
      mode_of_pay: 'CENTRAL QR',
      customer_rate: '2.00',
      our_rate: '1.20',
      total_pg_charges: '250.00',
      total_profit: '934.00',
      remarks: 'Pending 48k balance',
    },
  ];

  render(
    <BillingManager
      billingTransactions={sampleBilling}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
      platformCharges={[{ id: 1, name: 'CENTRAL QR', charge_value: '0.00' }]}
    />
  );

  // Headers and UI elements
  expect(screen.getByText(/Vijayawada Credit Bill Payment & Rolling Ledger/i)).toBeInTheDocument();
  expect(screen.getByText('SHAIK CHINNA')).toBeInTheDocument();
  expect(screen.getByText(/48,000.00 PENDING/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Download CSV/i })).toBeInTheDocument();

  // Test opening Edit modal
  const editBtn = screen.getByRole('button', { name: /Edit \/ Splits/i });
  fireEvent.click(editBtn);
  expect(screen.getByText(/Manage Billing & Rolling: SHAIK CHINNA/i)).toBeInTheDocument();
  expect(screen.getByText(/Bill Payment Tranches/i)).toBeInTheDocument();
  expect(screen.getByText(/Card Swipes & Withdrawals/i)).toBeInTheDocument();
});

test('renders Employee Management with interactive active login toggle and restricts to admin', () => {
  const sampleDirectory = [
    { id: 1, name: 'Suresh Kumar', username: 'suresh', branch: 'Vijayawada', is_active: true },
    { id: 2, name: 'Ramesh Naidu', username: 'ramesh', branch: 'Vijayawada', is_active: false },
  ];

  const ClientsManager = require('./components/ClientsManager').default;
  const { rerender } = render(
    <ClientsManager
      directory={sampleDirectory}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  // Admin view: renders Employee Management header, employee cards, and interactive toggles
  expect(screen.getByText(/Vijayawada Employee Management/i)).toBeInTheDocument();
  expect(screen.getByText('Suresh Kumar')).toBeInTheDocument();
  expect(screen.getByText('Ramesh Naidu')).toBeInTheDocument();
  expect(screen.getByText(/• Active Login/i)).toBeInTheDocument();
  expect(screen.getByText(/• Login Blocked/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /\+ Add New Employee/i })).toBeInTheDocument();

  // Staff view: strictly restricted
  rerender(
    <ClientsManager
      directory={sampleDirectory}
      activeBranch="Vijayawada"
      role="staff"
      reloadData={jest.fn()}
    />
  );
  expect(screen.getByText(/Restricted Access/i)).toBeInTheDocument();
  expect(screen.queryByText(/Vijayawada Employee Management/i)).not.toBeInTheDocument();
});

test('renders Edit button on platform charge cards and opens edit modal', () => {
  const sampleCharges = [
    { id: 1, name: 'UPI GATEWAY', charge_type: 'flat', charge_value: '0.00' },
  ];

  render(
    <ChargesManager
      platformCharges={sampleCharges}
      role="admin"
      reloadData={jest.fn()}
    />
  );

  const editBtn = screen.getByRole('button', { name: /✏️ Edit/i });
  expect(editBtn).toBeInTheDocument();
  fireEvent.click(editBtn);

  expect(screen.getByText(/Edit Charge: UPI GATEWAY/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Save Changes/i })).toBeInTheDocument();
});

test('allows Admin to delete platform charge and update state immediately', async () => {
  const sampleCharges = [
    { id: 1, name: 'UPI GATEWAY', charge_type: 'flat', charge_value: '0.00' },
    { id: 2, name: 'N1PAY 9', charge_type: 'flat', charge_value: '20.00' },
  ];

  const confirmSpy = jest.spyOn(window, 'confirm').mockImplementation(() => true);
  const deleteSpy = jest.spyOn(axios, 'delete').mockResolvedValueOnce({ data: { success: true } });

  render(
    <ChargesManager
      platformCharges={sampleCharges}
      role="admin"
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText('N1PAY 9')).toBeInTheDocument();
  const deleteBtns = screen.getAllByRole('button', { name: /Delete Charge/i });
  expect(deleteBtns.length).toBe(2);

  // Click delete on second item (N1PAY 9)
  fireEvent.click(deleteBtns[1]);

  expect(confirmSpy).toHaveBeenCalledWith('Are you sure you want to delete platform charge for "N1PAY 9"?');
  expect(deleteSpy).toHaveBeenCalledWith('http://127.0.0.1:8000/api/platform-charges/2/');

  // N1PAY 9 should disappear from UI immediately
  await waitFor(() => {
    expect(screen.queryByText('N1PAY 9')).not.toBeInTheDocument();
  });
  expect(screen.getByText('UPI GATEWAY')).toBeInTheDocument();

  confirmSpy.mockRestore();
  deleteSpy.mockRestore();
});

test('renders Sidebar with Bills Management and hides active branch switcher for staff', () => {
  const Sidebar = require('./components/Sidebar').default;
  const { rerender } = render(
    <Sidebar
      role="admin"
      user="Administrator"
      currentTab="dashboard"
      setCurrentTab={jest.fn()}
      currentSheet="Vijayawada"
      setCurrentSheet={jest.fn()}
      onLogout={jest.fn()}
    />
  );

  // Admin sees Dashboard, Card Swipe, Bills Management, Employee Management, Employee Details, Charges, Reports & P&L, and dropdown
  expect(screen.getByText('Dashboard')).toBeInTheDocument();
  expect(screen.getByText('Credit Swipe')).toBeInTheDocument();
  expect(screen.getByText('Credit Bill Payment')).toBeInTheDocument();
  expect(screen.getByText('Employee Management')).toBeInTheDocument();
  expect(screen.getByText('Employee Details')).toBeInTheDocument();
  expect(screen.getByText('Reports & P&L')).toBeInTheDocument();
  expect(screen.getByRole('combobox')).toBeInTheDocument();

  // Staff: Credit Swipe and Pending Transactions are visible; Credit Bill Payment is hidden unless granted by Admin
  rerender(
    <Sidebar
      role="staff"
      user="Nithin"
      currentTab="transactions"
      setCurrentTab={jest.fn()}
      currentSheet="Bhavanipuram"
      setCurrentSheet={jest.fn()}
      onLogout={jest.fn()}
    />
  );

  expect(screen.getByText('Dashboard')).toBeInTheDocument();
  expect(screen.getByText('Credit Swipe')).toBeInTheDocument();
  expect(screen.getByText('Pending Transactions')).toBeInTheDocument();
  expect(screen.queryByText('Credit Bill Payment')).not.toBeInTheDocument();
  expect(screen.queryByText('Reports & P&L')).not.toBeInTheDocument();
  expect(screen.queryByText('Employee Management')).not.toBeInTheDocument();
  expect(screen.queryByText('Employee Details')).not.toBeInTheDocument();
  expect(screen.queryByText('Charges')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.getByText('Assigned Branch')).toBeInTheDocument();
  expect(screen.getByText('Locked')).toBeInTheDocument();
  expect(screen.getByText('Bhavanipuram')).toBeInTheDocument();

  // When Admin enables Credit Bill Payment access for this Staff member, it appears
  rerender(
    <Sidebar
      role="staff"
      user="Nithin"
      currentTab="transactions"
      setCurrentTab={jest.fn()}
      currentSheet="Bhavanipuram"
      setCurrentSheet={jest.fn()}
      canAccessBilling={true}
      onLogout={jest.fn()}
    />
  );
  expect(screen.getByText('Credit Bill Payment')).toBeInTheDocument();
});

test('restricts staff to today-only transactions and removes Month filter controls', () => {
  const todayStr = new Date().toISOString().split('T')[0];
  const sampleTransactions = [
    {
      id: 1,
      date: todayStr,
      client_name: 'NITHIN',
      customer_name: 'Today Customer',
      amount: '50000.00',
      profit_made: '1000.00',
      branch: 'Vijayawada',
    },
    {
      id: 2,
      date: '2025-01-01',
      client_name: 'NITHIN',
      customer_name: 'Past Customer',
      amount: '30000.00',
      profit_made: '500.00',
      branch: 'Vijayawada',
    },
  ];

  render(
    <TransactionsTable
      transactions={sampleTransactions}
      currentSheet="Vijayawada"
      role="staff"
      reloadData={jest.fn()}
    />
  );

  // Month filter controls should be absent
  expect(screen.queryByText(/Filter by Month:/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Nov/i })).not.toBeInTheDocument();

  // Today's banner should be present
  expect(screen.getByText(/Today's Ledger Entries/i)).toBeInTheDocument();
  expect(screen.getByText('Today Customer')).toBeInTheDocument();
  expect(screen.queryByText('Past Customer')).not.toBeInTheDocument();
});

test('renders card verification radio options in Add Transaction modal', () => {
  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
  expect(screen.getByText(/Card Details Verification/i)).toBeInTheDocument();
  expect(screen.getByText(/Verified \(Checked\)/i)).toBeInTheDocument();
  expect(screen.getByText(/Unverified \(Unchecked\)/i)).toBeInTheDocument();
  const radios = screen.getAllByRole('radio');
  expect(radios[0]).toBeChecked();
  expect(radios[1]).not.toBeChecked();
  fireEvent.click(radios[1]);
  expect(radios[1]).toBeChecked();
});

test('opens New Billing Case with 2-step flow without cancel button and auto-advances to splits', async () => {
  const axios = require('axios');
  const mockCreatedCase = {
    id: 99,
    branch: 'Vijayawada',
    date: '2026-11-22',
    employee_name: 'NITHIN',
    customer_name: 'KIRAN REDDY',
    customer_phone: '9876543210',
    total_bill_amount: '40000.00',
    total_paid_amount: '0.00',
    pending_amount: '40000.00',
    bill_status: 'PENDING',
    bill_splits: [],
    swipe_splits: [],
    cc_bank: 'SBI',
    card_type: 'MASTER',
    cc_variant: 'PULSE',
    cc_last_4: '1234',
    remarks: 'NOT ANSWER',
  };
  const postSpy = jest.spyOn(axios, 'post').mockResolvedValueOnce({ data: mockCreatedCase });

  render(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
      platformCharges={[{ id: 1, name: 'CENTRAL QR', charge_value: '0.00' }]}
    />
  );

  // Click "+ New Billing Case"
  fireEvent.click(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i }));

  // Step 1 assertions
  expect(screen.getByText(/New Credit Card Bill Payment \(Vijayawada\)/i)).toBeInTheDocument();
  expect(screen.getByText(/Step 1 of 2/i)).toBeInTheDocument();
  // Cancel button should NOT exist on this page
  expect(screen.queryByRole('button', { name: /^Cancel$/i })).not.toBeInTheDocument();
  // Only Total Card Bill Due is present in due card, no initial payment or initial gateway
  expect(screen.getByText(/💳 Total Card Bill Due/i)).toBeInTheDocument();
  expect(screen.queryByText(/Initial Paid Today/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Paid Via Gateway/i)).not.toBeInTheDocument();

  // Next button is present
  const nextBtn = screen.getByRole('button', { name: /Next: Splits & Payment Tranches/i });
  expect(nextBtn).toBeInTheDocument();

  // Fill in mandatory fields (phone 1st priority, last 4 digits, customer name, bank, and total due)
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. SHAIK CHINNA/i), {
    target: { value: 'KIRAN REDDY' },
  });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 9704414567/i), {
    target: { value: '9704414567' },
  });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 4567/i), {
    target: { value: '4567' },
  });
  fireEvent.change(screen.getByLabelText(/Billing Card Bank/i), {
    target: { value: 'SBI' },
  });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 148000/i), {
    target: { value: '40000' },
  });

  // Click Next
  fireEvent.click(nextBtn);

  // Verifies POST was called to autosave
  expect(postSpy).toHaveBeenCalled();

  // Step 2 opens showing Image 3 interface
  const manageTitle = await screen.findByText(/Manage Billing & Rolling: KIRAN REDDY/i);
  expect(manageTitle).toBeInTheDocument();
  expect(screen.getByText(/1\. Bill Payment Tranches/i)).toBeInTheDocument();
  expect(screen.getByText(/2\. Card Swipes & Withdrawals/i)).toBeInTheDocument();
  expect(screen.getByText(/3\. Customer Charges to Collect & Payment Status/i)).toBeInTheDocument();
  expect(screen.queryByText(/How Are You Paying the Customer\?/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/4\. Customer & Card Reference Information/i)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Back to Step 1/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Done & Close/i })).toBeInTheDocument();

  postSpy.mockRestore();
});

test('prevents adding payment tranche exceeding the remaining bill due', async () => {
  const axios = require('axios');
  const patchSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: {} });

  const sampleCase = [
    {
      id: 55,
      branch: 'Vijayawada',
      date: '2026-11-22',
      employee_name: 'NITHIN',
      customer_name: 'RAMESH',
      customer_phone: '9988776655',
      total_bill_amount: '100000.00',
      total_paid_amount: '70000.00',
      pending_amount: '30000.00',
      bill_status: 'PARTIAL',
      bill_splits: [
        { id: 1, amount: 30000, gateway: 'N1PAY 9', date: '2026-11-22' },
        { id: 2, amount: 40000, gateway: 'N1PAY 9', date: '2026-11-22' },
      ],
      swipe_splits: [],
      cc_bank: 'SBI',
      card_type: 'MASTER',
      cc_variant: 'PULSE',
      cc_last_4: '1234',
      remarks: 'NOT ANSWER',
    },
  ];

  render(
    <BillingManager
      billingTransactions={sampleCase}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
      platformCharges={[{ id: 1, name: 'CENTRAL QR', charge_value: '0.00' }]}
    />
  );

  // Open Edit modal
  fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));

  // Confirm remaining due is 30,000.00
  expect(screen.getByText(/30,000\.00 Remaining to complete bill/i)).toBeInTheDocument();

  // Try to enter 400000.00 (which exceeds the 30k remaining limit)
  const payInput = screen.getByPlaceholderText(/Max ₹30000\.00/i);
  fireEvent.change(payInput, { target: { value: '400000' } });

  const addSplitBtn = screen.getByRole('button', { name: /\+ Add Payment Split/i });
  fireEvent.click(addSplitBtn);

  // Error message displayed
  expect(screen.getByText(/Cannot add payment split of ₹4,00,000\.00/i)).toBeInTheDocument();
  expect(screen.getByText(/Maximum allowed is remaining due of ₹30,000\.00/i)).toBeInTheDocument();

  // Axios patch should NOT be called with the 400k split
  expect(patchSpy).not.toHaveBeenCalled();

  // Now enter valid split of remaining 30000
  fireEvent.change(payInput, { target: { value: '30000' } });
  fireEvent.click(addSplitBtn);

  // Should succeed and call patch
  expect(patchSpy).toHaveBeenCalledWith(
    'http://127.0.0.1:8000/api/billing/55/',
    expect.objectContaining({
      bill_splits: expect.arrayContaining([
        expect.objectContaining({ amount: 30000 }),
      ]),
    })
  );

  patchSpy.mockRestore();
});

test('renders Dashboard with bills management activity, showing staff, volume, and profit for today', () => {
  const todayStr = getLocalTodayStr();
  const sampleBilling = [
    {
      id: 1,
      branch: 'Vijayawada',
      date: todayStr,
      employee_name: 'NITHIN',
      customer_name: 'MANOHAR',
      total_bill_amount: '100000.00',
      total_paid_amount: '30000.00',
      pending_amount: '70000.00',
      total_swipe_amount: '49000.00',
      total_profit: '406.70',
      total_pg_charges: '769.30',
      bill_splits: [{ amount: 30000 }],
      swipe_splits: [{ amount: 49000, profit: 406.70 }],
    },
  ];

  render(
    <Dashboard
      transactions={[]}
      billingTransactions={sampleBilling}
      activeBranch="Vijayawada"
    />
  );

  // Check metrics
  expect(screen.getAllByText(/₹49,000\.00/i).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/₹406\.70/i).length).toBeGreaterThan(0);
  expect(screen.getAllByText('NITHIN').length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: /All Operations/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Bills Management/i })).toBeInTheDocument();

  // Filter to Card Swipes: NITHIN should be absent since no card swipes yet
  fireEvent.click(screen.getByRole('button', { name: /Card Swipes/i }));
  expect(screen.getByText(/No activity recorded today/i)).toBeInTheDocument();

  // Filter back to Bills Management: NITHIN is present
  fireEvent.click(screen.getByRole('button', { name: /Bills Management/i }));
  expect(screen.getAllByText('NITHIN').length).toBeGreaterThan(0);
});

test('BillingManager strictly caps card swipe withdrawals to Total Bill Due and dynamically labels remaining limit', async () => {
  const patchSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { success: true } });

  const sampleCase = [
    {
      id: 77,
      date: '2026-11-22',
      branch: 'Vijayawada',
      employee_name: 'NITHIN',
      customer_name: 'KIRAN',
      customer_phone: '9876543210',
      total_bill_amount: '500000.00',
      total_paid_amount: '500000.00',
      pending_amount: '0.00',
      total_swipe_amount: '49000.00',
      total_profit: '406.70',
      total_pg_charges: '769.30',
      bill_splits: [
        { id: 1, amount: 50000, gateway: 'N1PAY 9', date: '2026-11-22' },
        { id: 2, amount: 450000, gateway: 'EASEBUZZ', date: '2026-11-22' },
      ],
      swipe_splits: [
        { id: 101, amount: 49000, gateway: 'BANK PAY', cust_rate: 2.4, orig_rate: 1.57, pg_charges: 769.30, profit: 406.70 },
      ],
      cc_bank: 'SBI',
      card_type: 'MASTER',
      cc_variant: 'PULSE',
      cc_last_4: '1234',
      remarks: 'NOT ANSWER',
    },
  ];

  render(
    <BillingManager
      billingTransactions={sampleCase}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
      platformCharges={[{ id: 1, name: 'EASEBUZZ', charge_value: '0.00' }]}
    />
  );

  // Open Edit modal
  fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));

  // Check Swiped Out and remaining swipeable
  expect(screen.getAllByText(/₹49,000\.00/i).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/4,51,000\.00 left to swipe/i).length).toBeGreaterThan(0);

  // Dynamic max label and placeholder check: remaining is 5,00,000 - 49,000 = 4,51,000
  expect(screen.getByText(/max: ₹4,51,000\.00/i)).toBeInTheDocument();
  const swipeInput = screen.getByPlaceholderText(/Max ₹451000\.00/i);
  expect(swipeInput).toBeInTheDocument();

  // Attempt to enter ₹5,00,000.00 (which exceeds the 4,51,000 limit)
  fireEvent.change(swipeInput, { target: { value: '500000' } });

  const addSwipeBtn = screen.getByRole('button', { name: /\+ Add Swipe Split/i });
  fireEvent.click(addSwipeBtn);

  // Error message displayed and patch blocked
  expect(screen.getByText(/Cannot add card swipe of ₹5,00,000\.00/i)).toBeInTheDocument();
  expect(screen.getByText(/Maximum allowed swipe limit is remaining ₹4,51,000\.00/i)).toBeInTheDocument();
  expect(patchSpy).not.toHaveBeenCalled();

  // Now enter remaining valid amount: 451000
  fireEvent.change(swipeInput, { target: { value: '451000' } });
  fireEvent.click(addSwipeBtn);

  // Should succeed and call patch
  expect(patchSpy).toHaveBeenCalledWith(
    'http://127.0.0.1:8000/api/billing/77/',
    expect.objectContaining({
      swipe_splits: expect.arrayContaining([
        expect.objectContaining({ amount: 451000 }),
      ]),
    })
  );

  patchSpy.mockRestore();
});

test('renders Team Lead role switcher on Login page without Quick Fill credentials', () => {
  const Login = require('./components/Login').default;
  render(<Login onLogin={jest.fn()} />);

  expect(screen.queryByText(/Quick Fill Credentials/i)).not.toBeInTheDocument();
  const teamLeadBtn = screen.getByRole('button', { name: /Team Lead/i });
  fireEvent.click(teamLeadBtn);
  expect(screen.getByPlaceholderText('team lead')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('team lead').value).toBe('');
});

test('allows staff (employees), team_lead, and admin to download CSV in BillingManager and TransactionsTable', () => {
  const sampleBilling = [
    {
      id: 1,
      branch: 'Vijayawada',
      date: new Date().toISOString().split('T')[0],
      employee_name: 'Nithin',
      customer_name: 'Rajesh',
      total_bill_amount: '50000.00',
      total_paid_amount: '50000.00',
      pending_amount: '0.00',
      bill_status: 'COMPLETED',
      total_profit: '500.00',
      bill_splits: [],
      swipe_splits: [],
    },
  ];

  // 1. Staff in BillingManager (with billing access enabled): Download CSV button MUST exist and work
  const { rerender } = render(
    <BillingManager
      billingTransactions={sampleBilling}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="Nithin"
      canAccessBilling={true}
      reloadData={jest.fn()}
    />
  );
  const staffBillingDownloadBtn = screen.getByRole('button', { name: /Download CSV/i });
  expect(staffBillingDownloadBtn).toBeInTheDocument();
  expect(staffBillingDownloadBtn).not.toBeDisabled();
  fireEvent.click(staffBillingDownloadBtn);

  // 2. Team Lead in BillingManager: Download CSV button MUST exist
  rerender(
    <BillingManager
      billingTransactions={sampleBilling}
      activeBranch="Vijayawada"
      role="team_lead"
      reloadData={jest.fn()}
    />
  );
  expect(screen.getByRole('button', { name: /Download CSV/i })).toBeInTheDocument();

  // 3. Admin in BillingManager: Download CSV button MUST exist
  rerender(
    <BillingManager
      billingTransactions={sampleBilling}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );
  expect(screen.getByRole('button', { name: /Download CSV/i })).toBeInTheDocument();

  // 4. Staff in TransactionsTable: Download CSV button MUST exist and work
  const sampleTxns = [
    {
      id: 1,
      branch: 'Vijayawada',
      date: new Date().toISOString().split('T')[0],
      client_name: 'NITHIN',
      customer_name: 'Customer 1',
      amount: '10000.00',
      profit_made: '200.00',
    },
  ];
  rerender(
    <TransactionsTable
      transactions={sampleTxns}
      currentSheet="Vijayawada"
      role="staff"
      currentUser="Nithin"
      reloadData={jest.fn()}
    />
  );
  const staffTxnDownloadBtns = screen.getAllByRole('button', { name: /Download.*CSV/i });
  expect(staffTxnDownloadBtns.length).toBeGreaterThan(0);
  expect(staffTxnDownloadBtns[0]).not.toBeDisabled();
  fireEvent.click(staffTxnDownloadBtns[0]);

  // 5. Team Lead in TransactionsTable: Download CSV button MUST exist
  rerender(
    <TransactionsTable
      transactions={sampleTxns}
      currentSheet="Vijayawada"
      role="team_lead"
      reloadData={jest.fn()}
    />
  );
  expect(screen.getAllByRole('button', { name: /Download.*CSV/i }).length).toBeGreaterThan(0);

  // 6. Staff, Team Lead, and Admin in CardToCardPayment: Download CSV button MUST exist and work
  const CardToCardPayment = require('./components/CardToCardPayment').default;
  const sampleC2C = [
    {
      id: 10,
      branch: 'Vijayawada',
      date: new Date().toISOString().split('T')[0],
      staff_name: 'Nithin',
      customer_name: 'Customer C2C',
      customer_phone: '9876543210',
      source_card_bank: 'HDFC',
      source_card_network: 'RUPAY',
      source_card_last4: '1111',
      target_card_bank: 'ICICI',
      target_card_network: 'VISA',
      target_card_last4: '2222',
      gateway: 'N1 PAY',
      principal_amount: '25000.00',
      customer_charge_rate: '2.50',
      customer_payout_amount: '24375.00',
      our_charge_rate: '1.20',
      profit_made: '325.00',
    },
  ];
  rerender(
    <CardToCardPayment
      cardToCardPayments={sampleC2C}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="Nithin"
      reloadData={jest.fn()}
    />
  );
  const staffC2CDownloadBtn = screen.getByRole('button', { name: /Download CSV/i });
  expect(staffC2CDownloadBtn).toBeInTheDocument();
  expect(staffC2CDownloadBtn).not.toBeDisabled();
  fireEvent.click(staffC2CDownloadBtn);

  rerender(
    <CardToCardPayment
      cardToCardPayments={sampleC2C}
      activeBranch="Vijayawada"
      role="team_lead"
      reloadData={jest.fn()}
    />
  );
  expect(screen.getByRole('button', { name: /Download CSV/i })).toBeInTheDocument();

  rerender(
    <CardToCardPayment
      cardToCardPayments={sampleC2C}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );
  expect(screen.getByRole('button', { name: /Download CSV/i })).toBeInTheDocument();
});

test('defaults Team Lead to today and allows viewing previous days via Calendar Date picker', () => {
  const todayStr = new Date().toISOString().split('T')[0];
  const sampleTransactions = [
    {
      id: 1,
      date: todayStr,
      client_name: 'NITHIN',
      customer_name: 'Today Customer',
      amount: '50000.00',
      profit_made: '1000.00',
      branch: 'Vijayawada',
    },
    {
      id: 2,
      date: '2025-01-01',
      client_name: 'NITHIN',
      customer_name: 'Past Customer',
      amount: '30000.00',
      profit_made: '500.00',
      branch: 'Vijayawada',
    },
  ];

  const { rerender } = render(
    <TransactionsTable
      transactions={sampleTransactions}
      currentSheet="Vijayawada"
      role="team_lead"
      reloadData={jest.fn()}
    />
  );

  // Today's transaction must be visible by default, past hidden until date is picked
  expect(screen.getByText('Today Customer')).toBeInTheDocument();
  expect(screen.queryByText('Past Customer')).not.toBeInTheDocument();
  expect(screen.queryByText(/Filter by Month:/i)).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(/Filter by Date/i), { target: { value: '2025-01-01' } });
  expect(screen.getByText('Past Customer')).toBeInTheDocument();
  expect(screen.queryByText('Today Customer')).not.toBeInTheDocument();

  // Also verify in BillingManager
  const sampleBilling = [
    {
      id: 1,
      branch: 'Vijayawada',
      date: todayStr,
      employee_name: 'Nithin',
      customer_name: 'Today Bill Case',
      total_bill_amount: '50000.00',
      total_paid_amount: '50000.00',
      pending_amount: '0.00',
      bill_status: 'COMPLETED',
    },
    {
      id: 2,
      branch: 'Vijayawada',
      date: '2025-01-01',
      employee_name: 'Nithin',
      customer_name: 'Past Bill Case',
      total_bill_amount: '50000.00',
      total_paid_amount: '50000.00',
      pending_amount: '0.00',
      bill_status: 'COMPLETED',
    },
  ];

  rerender(
    <BillingManager
      billingTransactions={sampleBilling}
      activeBranch="Vijayawada"
      role="team_lead"
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText('Today Bill Case')).toBeInTheDocument();
  expect(screen.queryByText('Past Bill Case')).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(/Filter by Date/i), { target: { value: '2025-01-01' } });
  expect(screen.getByText('Past Bill Case')).toBeInTheDocument();
  expect(screen.queryByText('Today Bill Case')).not.toBeInTheDocument();
});

test('allows Admin to create Team Lead in ClientsManager with Role dropdown and displays Team Lead badge', () => {
  const ClientsManager = require('./components/ClientsManager').default;
  const sampleDirectory = [
    { id: 1, name: 'Kiran Lead', username: 'kiran', branch: 'Vijayawada', category: 'Team Lead', is_active: true },
    { id: 2, name: 'Suresh Staff', username: 'suresh', branch: 'Vijayawada', category: 'Staff', is_active: true },
  ];

  render(
    <ClientsManager
      directory={sampleDirectory}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  // Check Team Lead badge
  expect(screen.getByText(/⭐ Vijayawada • Team Lead/i)).toBeInTheDocument();
  expect(screen.getByText(/Vijayawada • Staff/i)).toBeInTheDocument();

  // Click "+ Add New Employee"
  fireEvent.click(screen.getByRole('button', { name: /\+ Add New Employee/i }));

  // Check Role / Designation dropdown
  expect(screen.getByText(/Role \/ Designation \*/i)).toBeInTheDocument();
  expect(screen.getByRole('option', { name: /Team Lead/i })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: /Branch Staff/i })).toBeInTheDocument();
});

test('Team Lead sees Dashboard, Card Swipe, Bills Management, Charges, and branch switcher, while Employee Management and Reports & P&L are hidden', () => {
  const Sidebar = require('./components/Sidebar').default;
  render(
    <Sidebar
      role="team_lead"
      user="Kiran Lead"
      currentTab="dashboard"
      setCurrentTab={jest.fn()}
      currentSheet="Vijayawada"
      setCurrentSheet={jest.fn()}
      onLogout={jest.fn()}
    />
  );

  // Team Lead sees Dashboard, Card Swipe, Bills Management, and Charges
  expect(screen.getByText('Dashboard')).toBeInTheDocument();
  expect(screen.getByText('Credit Swipe')).toBeInTheDocument();
  expect(screen.getByText('Credit Bill Payment')).toBeInTheDocument();
  expect(screen.getByText('Charges')).toBeInTheDocument();

  // Employee Management, Employee Details, and Reports & P&L are hidden for Team Lead
  expect(screen.queryByText('Employee Management')).not.toBeInTheDocument();
  expect(screen.queryByText('Employee Details')).not.toBeInTheDocument();
  expect(screen.queryByText('Reports & P&L')).not.toBeInTheDocument();

  // Branch switcher is active (combobox) and not locked
  expect(screen.getByRole('combobox')).toBeInTheDocument();
  expect(screen.queryByText('Locked')).not.toBeInTheDocument();
  expect(screen.getByText(/Active Branch/i)).toBeInTheDocument();
  expect(screen.getByText('Team Lead')).toBeInTheDocument();
});

test('BillingManager Step 1: Phone number 1st priority, mandatory Card Last 4 digits side-by-side, manual Card Bank text input, and Previous Bills entry box', async () => {
  const getSpy = jest.spyOn(axios, 'get').mockImplementation((url) => {
    if (url.includes('/api/customer-lookup/')) {
      return Promise.resolve({
        data: {
          found: true,
          previous_bills_count: 5,
          previous_swipes_count: 12,
          customer_name: 'CHANTI',
          customer_phone: '9704414567',
          cc_bank: 'AXIS',
          card_type: 'RUPAY',
          cc_variant: 'PULSE',
          cc_last_4: '4567',
        },
      });
    }
    return Promise.resolve({ data: [] });
  });

  render(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
    />
  );

  // Open modal
  fireEvent.click(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i }));

  // 1. Phone number and Last 4 digits have only * symbol (1st Priority & Mandatory badges removed)
  expect(screen.getByText(/Customer Mobile Number \*/i)).toBeInTheDocument();
  expect(screen.queryByText(/1st Priority/i)).not.toBeInTheDocument();
  expect(screen.getByText(/Card Last 4 Digits \*/i)).toBeInTheDocument();
  expect(screen.queryByText(/^Mandatory$/i)).not.toBeInTheDocument();

  const bankSelect = screen.getByLabelText(/Billing Card Bank/i);
  expect(bankSelect.tagName).toBe('SELECT');

  expect(screen.getByText(/No\. of Previous Bills/i)).toBeInTheDocument();
  const prevBillsBox = screen.getByDisplayValue(/Enter phone or 4-digit card\.\.\./i);
  expect(prevBillsBox).toBeInTheDocument();

  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 9704414567/i), {
    target: { value: '9704414567' },
  });

  await screen.findByDisplayValue(/5 Previous Bills/i);
  expect(screen.getByDisplayValue('CHANTI')).toBeInTheDocument();
  expect(bankSelect.value).toBe('AXIS');
  expect(screen.getByDisplayValue('4567')).toBeInTheDocument();
  expect(screen.getByText(/12 Swipes/i)).toBeInTheDocument();

  getSpy.mockRestore();
});


test('BillingManager: Restricts Staff from adding case for new customer with 0 previous bills, while allowing Admin and Team Lead', async () => {
  const getSpy = jest.spyOn(axios, 'get').mockResolvedValue({
    data: {
      found: false,
      previous_bills_count: 0,
      previous_swipes_count: 2, // has swipe history, but 0 bills
      customer_name: 'NEW CUSTOMER',
      customer_phone: '9988776655',
      cc_bank: 'HDFC',
      card_type: 'VISA',
      cc_variant: 'REGALIA',
      cc_last_4: '8899',
    },
  });

  // Render as Staff (with billing access granted by Admin)
  const { rerender } = render(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      reloadData={jest.fn()}
      directory={[{ id: 1, name: 'STAFF1', branch: 'Vijayawada' }]}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i }));

  // Enter phone to fetch customer
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 9704414567/i), {
    target: { value: '9988776655' },
  });

  await screen.findByDisplayValue(/0 Previous Bills/i);

  // Staff sees restriction banner and Next button is disabled
  expect(screen.getByText(/New Customer Billing Restriction/i)).toBeInTheDocument();
  expect(screen.getByText(/0 previous billing records/i)).toBeInTheDocument();
  const nextBtn = screen.getByRole('button', { name: /Next: Splits & Payment Tranches/i });
  expect(nextBtn).toBeDisabled();

  // Close and re-render as Team Lead
  fireEvent.click(screen.getByTitle('Close'));

  rerender(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="team_lead"
      reloadData={jest.fn()}
      directory={[{ id: 1, name: 'LEAD1', branch: 'Vijayawada' }]}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i }));
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 9704414567/i), {
    target: { value: '9988776655' },
  });

  await screen.findByDisplayValue(/0 Previous Bills/i);

  // Team Lead has authorization for 0 bills
  expect(screen.getByText(/First-time customer onboarding authorized for Team Lead \/ Admin/i)).toBeInTheDocument();
  const leadNextBtn = screen.getByRole('button', { name: /Next: Splits & Payment Tranches/i });
  expect(leadNextBtn).not.toBeDisabled();

  getSpy.mockRestore();
});


test('BillingManager Step 2: Provides Back to Step 1 button, Swipe Amount copy button, and Tranche Copy to Swipe', async () => {
  const mockItem = {
    id: 99,
    branch: 'Vijayawada',
    customer_name: 'TEST CUSTOMER',
    customer_phone: '9876543210',
    total_bill_amount: '50000.00',
    total_paid_amount: '20000.00',
    pending_amount: '30000.00',
    total_swipe_amount: '0.00',
    bill_splits: [
      { id: 1, amount: 20000, gateway: 'CENTRAL QR', date: '2026-11-23' },
    ],
    swipe_splits: [],
    cc_bank: 'AXIS',
    card_type: 'RUPAY',
    cc_variant: 'PULSE',
    cc_last_4: '4567',
  };

  render(
    <BillingManager
      billingTransactions={[mockItem]}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  // Open Edit / Step 2
  fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));

  // Check Back to Step 1 / Previous navigation buttons are available in Edit / Step 2
  expect(screen.getByRole('button', { name: /Previous/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Back to Step 1/i })).toBeInTheDocument();

  // Check Copy to Swipe button on payment tranche
  expect(screen.getByRole('button', { name: /📋 Copy to Swipe/i })).toBeInTheDocument();

  // Click Copy to Swipe: sets Swipe Amount to 20000
  fireEvent.click(screen.getByRole('button', { name: /📋 Copy to Swipe/i }));

  const swipeInput = screen.getByDisplayValue('20,000');
  expect(swipeInput).toBeInTheDocument();

  // Check Copy button beside swipe amount
  expect(screen.getAllByRole('button', { name: /Copy/i }).length).toBeGreaterThan(0);
});

test('Dashboard: Differentiates Card Swipes from Bills Management with separate graphs and metrics', () => {
  const todayStr = getLocalTodayStr();
  const sampleSwipes = [
    {
      id: 1,
      title: 'Vijayawada - LAKSHMI - Customer A',
      branch: 'Vijayawada',
      client_name: 'LAKSHMI',
      amount: '35000.00',
      profit_made: '350.00',
      date: todayStr,
    },
  ];

  const sampleBills = [
    {
      id: 10,
      branch: 'Vijayawada',
      employee_name: 'NITHIN',
      customer_name: 'Customer B',
      total_bill_amount: '60000.00',
      total_swipe_amount: '60000.00',
      total_profit: '1200.00',
      date: todayStr,
    },
  ];

  render(
    <Dashboard
      transactions={sampleSwipes}
      billingTransactions={sampleBills}
      activeBranch="Vijayawada"
    />
  );

  // Verify separate graphs are present in All Operations view
  expect(screen.getByText(/💳 Today's Transaction Progress: Card Swipes/i)).toBeInTheDocument();
  expect(screen.getByText(/📄 Today's Bills Management Progress: Rolling Ledger/i)).toBeInTheDocument();

  // Verify separate metrics are shown
  expect(screen.getByText(/1 Swipes Today/i)).toBeInTheDocument();
  expect(screen.getByText(/1 Bills Today/i)).toBeInTheDocument();
  expect(screen.getByText(/Swipes: ₹350 • Bills: ₹1,200/i)).toBeInTheDocument();
});

test("TransactionsTable: defaults staff/employee to logged-in currentUser instead of directory default", () => {
  const directoryWithNithin = [{ id: 1, name: 'nithin', branch: 'Vijayawada' }];

  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      currentUser="Administrator"
      directory={directoryWithNithin}
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

  const staffSelect = screen.getByLabelText(/Staff \/ Employee/i);
  expect(staffSelect.value).toBe('Administrator');
  expect(screen.getByRole('option', { name: 'Administrator' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'nithin' })).toBeInTheDocument();
});

test("BillingManager: defaults employee to logged-in currentUser instead of directory default", () => {
  const directoryWithNithin = [{ id: 1, name: 'nithin', branch: 'Vijayawada' }];

  render(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="admin"
      currentUser="Administrator"
      directory={directoryWithNithin}
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i }));

  const employeeSelect = screen.getByLabelText(/Staff \/ Employee/i);
  expect(employeeSelect.value).toBe('Administrator');
  expect(screen.getByRole('option', { name: 'Administrator' })).toBeInTheDocument();
});

test("Card Swipe Modal: Phone 1st priority & Last 4 digits side-by-side, no permission needed for new customers", async () => {
  const getSpy = jest.spyOn(axios, 'get').mockResolvedValue({
    data: {
      found: false,
      previous_bills_count: 0,
      previous_swipes_count: 0,
    },
  });

  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="staff"
      currentUser="Nithin"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

  // Check Phone number and Last 4 digits use * mark without 1st Priority / ★ Mandatory badges
  expect(screen.getByText(/Customer Mobile Number \*/i)).toBeInTheDocument();
  expect(screen.getByText(/Card Last 4 Digits \*/i)).toBeInTheDocument();
  expect(screen.queryByText(/1st Priority/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/★ Mandatory/i)).not.toBeInTheDocument();
  const phoneInput = screen.getByPlaceholderText(/10 digits/i);
  const last4Input = screen.getByPlaceholderText(/4567/i);
  expect(phoneInput).toBeInTheDocument();
  expect(last4Input).toBeInTheDocument();

  // Enter phone to trigger auto-lookup for new customer
  fireEvent.change(phoneInput, { target: { value: '9876543210' } });
  fireEvent.change(last4Input, { target: { value: '4567' } });

  // Await new customer badge
  const newCustomerBadge = await screen.findByText(/New Customer — Instant swipe permitted. No permission or approval required/i);
  expect(newCustomerBadge).toBeInTheDocument();

  // Verify Step 1 Save button is NOT disabled for Staff even though customer is new with 0 bills,
  // while Confirm Payout & Finish remains locked until Save is clicked
  expect(screen.getByTestId('save-swipe-to-wallet-btn')).not.toBeDisabled();
  expect(screen.getByRole('button', { name: /Confirm Payout & Finish/i })).toBeDisabled();

  getSpy.mockRestore();
});


test("Card Swipe Modal: Customer Amount is copiable with copy button and Date is fixed today", () => {
  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      currentUser="Administrator"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

  // Verify date is fixed to today and disabled
  const dateInput = screen.getByDisplayValue(new Date().toISOString().split('T')[0]);
  expect(dateInput).toBeDisabled();
  expect(screen.getByText(/Fixed: Today/i)).toBeInTheDocument();

  // Enter Principal Amount & Charges to calculate Customer Amount
  const principalInput = screen.getByPlaceholderText(/e\.g\. 99999/i);
  const custRateInput = screen.getByPlaceholderText(/e\.g\. 1\.50/i);

  fireEvent.change(principalInput, { target: { value: '99999' } });
  fireEvent.change(custRateInput, { target: { value: '2.4' } });

  // 99999 - (99999 * 2.4 / 100) = 97599.024 -> floored to 97599.00 (paise removed)
  expect(screen.getByDisplayValue('₹ 97599.00')).toBeInTheDocument();

  // Verify dedicated Copy Amount button exists and triggers copy feedback
  const copyBtn = screen.getByRole('button', { name: /Copy Amount/i });
  expect(copyBtn).toBeInTheDocument();

  fireEvent.click(copyBtn);
  expect(screen.getByText(/Copied!/i)).toBeInTheDocument();
});

test("Card Swipe Modal: Cancelling resets all form inputs completely so reopening shows a fresh form", () => {
  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      currentUser="Administrator"
      reloadData={jest.fn()}
    />
  );

  // 1. Open modal
  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

  const phoneInput = screen.getByPlaceholderText(/10 digits/i);
  const last4Input = screen.getByPlaceholderText(/4567/i);
  const customerNameInput = screen.getByPlaceholderText(/Rajesh Kumar/i);
  const principalInput = screen.getByPlaceholderText(/e\.g\. 99999/i);

  // 2. Type customer phone, last 4 digits, name, and principal
  fireEvent.change(phoneInput, { target: { value: '9704414567' } });
  fireEvent.change(last4Input, { target: { value: '4567' } });
  fireEvent.change(customerNameInput, { target: { value: 'cHANTI' } });
  fireEvent.change(principalInput, { target: { value: '50000' } });

  expect(phoneInput.value).toBe('9704414567');
  expect(last4Input.value).toBe('4567');
  expect(customerNameInput.value).toBe('cHANTI');
  expect(principalInput.value).toBe('50,000');

  // 3. Click Cancel button
  fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

  // Modal should be closed
  expect(screen.queryByText(/💳 New Swipe Entry \(Vijayawada\)/i)).not.toBeInTheDocument();

  // 4. Click Add New again
  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

  // Modal should be open with completely clean fields
  expect(screen.getByText(/💳 New Swipe Entry \(Vijayawada\)/i)).toBeInTheDocument();
  const reopenedPhone = screen.getByPlaceholderText(/10 digits/i);
  const reopenedLast4 = screen.getByPlaceholderText(/4567/i);
  const reopenedCustomerName = screen.getByPlaceholderText(/Rajesh Kumar/i);
  const reopenedPrincipal = screen.getByPlaceholderText(/e\.g\. 99999/i);

  expect(reopenedPhone.value).toBe('');
  expect(reopenedLast4.value).toBe('');
  expect(reopenedCustomerName.value).toBe('');
  expect(reopenedPrincipal.value).toBe('');
});

test("Card Swipe Modal: Backspacing or clearing phone number allows deletion and does not resurrect previous number", async () => {
  const getSpy = jest.spyOn(axios, 'get').mockResolvedValue({
    data: {
      found: true,
      previous_bills_count: 2,
      previous_swipes_count: 1,
      customer_name: 'cHANTI',
      customer_phone: '9704414567',
      cc_last_4: '4567',
      cc_bank: 'AXIS',
      card_type: 'RUPAY',
      cc_variant: 'PULSE',
    },
  });

  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      currentUser="Administrator"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

  const phoneInput = screen.getByPlaceholderText(/10 digits/i);
  const last4Input = screen.getByPlaceholderText(/4567/i);

  // 1. Enter 10 digit number -> triggers auto-lookup
  fireEvent.change(phoneInput, { target: { value: '9704414567' } });

  await screen.findByText(/Existing Customer \(cHANTI\)/i);
  expect(last4Input.value).toBe('4567');
  expect(screen.getByDisplayValue('cHANTI')).toBeInTheDocument();

  // 2. Backspace/edit the phone number
  fireEvent.change(phoneInput, { target: { value: '970441456' } });
  expect(phoneInput.value).toBe('970441456');

  // 3. Clear phone number completely
  fireEvent.change(phoneInput, { target: { value: '' } });
  expect(phoneInput.value).toBe('');

  // 4. Verify auto-filled last 4 and customer name are cleared and phone is NOT restored
  expect(last4Input.value).toBe('');
  expect(phoneInput.value).toBe('');

  getSpy.mockRestore();
});


test("BillingManager Modal: Backspacing or clearing phone number allows deletion without resurrecting previous number", async () => {
  const getSpy = jest.spyOn(axios, 'get').mockResolvedValue({
    data: {
      found: true,
      previous_bills_count: 3,
      previous_swipes_count: 0,
      customer_name: 'cHANTI',
      customer_phone: '9704414567',
      cc_last_4: '4567',
      cc_bank: 'AXIS',
      card_type: 'RUPAY',
      cc_variant: 'PULSE',
    },
  });

  render(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="admin"
      currentUser="Administrator"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i }));

  const phoneInput = screen.getByPlaceholderText(/e\.g\. 9704414567/i);
  const last4Input = screen.getByPlaceholderText(/^e\.g\. 4567$/i);

  // 1. Enter phone -> auto-lookup triggers
  fireEvent.change(phoneInput, { target: { value: '9704414567' } });

  await screen.findByDisplayValue(/3 Previous Bills/i);
  expect(last4Input.value).toBe('4567');
  expect(screen.getByDisplayValue('cHANTI')).toBeInTheDocument();

  // 2. Backspace/clear phone
  fireEvent.change(phoneInput, { target: { value: '' } });
  expect(phoneInput.value).toBe('');
  expect(last4Input.value).toBe('');

  getSpy.mockRestore();
});

test('allows Admin to click + Add Team Lead, open dedicated Team Lead modal, and edit password with dedicated modal', async () => {
  const ClientsManager = require('./components/ClientsManager').default;
  const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true } });
  const patchSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { success: true } });

  const sampleDirectory = [
    { id: 10, name: 'Suresh Lead', username: 'sureshlead', branch: 'Vijayawada', category: 'Team Lead', password: 'oldpass123', is_active: true },
    { id: 11, name: 'Ramesh Staff', username: 'ramesh', branch: 'Vijayawada', category: 'Staff', password: 'staffpass', is_active: true },
  ];

  render(
    <ClientsManager
      directory={sampleDirectory}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  // 1. Verify "+ Add Team Lead" button is rendered for admin
  const addLeadBtn = screen.getByRole('button', { name: /\+ Add Team Lead/i });
  expect(addLeadBtn).toBeInTheDocument();

  // Click "+ Add Team Lead"
  fireEvent.click(addLeadBtn);
  expect(screen.getByText(/Add New Team Lead \(Vijayawada\)/i)).toBeInTheDocument();

  // Role dropdown has Team Lead selected
  const roleSelect = screen.getByLabelText(/Role \/ Designation \*/i);
  expect(roleSelect.value).toBe('Team Lead');

  // Close add modal
  fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

  // 2. Verify "Edit Password" buttons exist on each card
  const editPasswordBtns = screen.getAllByRole('button', { name: /Edit Password/i });
  expect(editPasswordBtns.length).toBeGreaterThan(0);

  // Click "Edit Password" on Suresh Lead's card
  fireEvent.click(editPasswordBtns[0]);

  // Dedicated Password Modal opens
  expect(screen.getByText(/Edit Password: Suresh Lead/i)).toBeInTheDocument();
  const newPassInput = screen.getByPlaceholderText(/Enter new password/i);
  expect(newPassInput).toBeInTheDocument();

  // Change password and submit
  fireEvent.change(newPassInput, { target: { value: 'brandnewpass2026' } });
  const updateBtn = screen.getByRole('button', { name: /Update Password/i });
  fireEvent.click(updateBtn);

  expect(patchSpy).toHaveBeenCalledWith(
    'http://127.0.0.1:8000/api/directory/10/',
    expect.objectContaining({ password: 'brandnewpass2026' })
  );

  // 3. Verify Admin Master Password edit button
  const editAdminBtn = screen.getByRole('button', { name: /Edit Admin Password/i });
  expect(editAdminBtn).toBeInTheDocument();
  fireEvent.click(editAdminBtn);

  expect(screen.getByText(/Edit Administrator Password/i)).toBeInTheDocument();
  const adminPassInput = screen.getByPlaceholderText(/Enter new admin password/i);
  fireEvent.change(adminPassInput, { target: { value: 'admin2026!' } });
  fireEvent.click(screen.getByRole('button', { name: /Update Admin Password/i }));

  expect(postSpy).toHaveBeenCalledWith(
    'http://127.0.0.1:8000/api/admin-password/',
    expect.objectContaining({ password: 'admin2026!' })
  );

  postSpy.mockRestore();
  patchSpy.mockRestore();
});

test('BillingManager: provides calendar date picker and year dropdown to filter specific day records', () => {
  const sampleBills = [
    {
      id: 1,
      customer_name: 'July Customer',
      customer_phone: '9999911111',
      total_bill_amount: '100000.00',
      total_paid_amount: '50000.00',
      pending_amount: '50000.00',
      total_swipe_amount: '50000.00',
      total_profit: '500.00',
      bill_status: 'PENDING',
      date: '2025-07-15',
      employee_name: 'NITHIN',
      branch: 'Vijayawada',
    },
    {
      id: 2,
      customer_name: 'November Customer',
      customer_phone: '9999922222',
      total_bill_amount: '200000.00',
      total_paid_amount: '200000.00',
      pending_amount: '0.00',
      total_swipe_amount: '200000.00',
      total_profit: '1200.00',
      bill_status: 'COMPLETED',
      date: '2026-11-22',
      employee_name: 'NITHIN',
      branch: 'Vijayawada',
    },
    {
      id: 3,
      customer_name: 'Another November Day',
      customer_phone: '9999933333',
      total_bill_amount: '50000.00',
      total_paid_amount: '50000.00',
      pending_amount: '0.00',
      total_swipe_amount: '50000.00',
      total_profit: '300.00',
      bill_status: 'COMPLETED',
      date: '2026-11-25',
      employee_name: 'NITHIN',
      branch: 'Vijayawada',
    },
  ];

  render(
    <BillingManager
      billingTransactions={sampleBills}
      activeBranch="Vijayawada"
      role="admin"
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
      reloadData={jest.fn()}
    />
  );

  // Both records visible initially (All months, all years)
  expect(screen.getByText('July Customer')).toBeInTheDocument();
  expect(screen.getByText('November Customer')).toBeInTheDocument();
  expect(screen.getByText('Another November Day')).toBeInTheDocument();

  // Find Calendar Date Picker
  const dateInput = screen.getByLabelText(/Filter by Date/i);
  expect(dateInput).toBeInTheDocument();

  // Select specific date in calendar: 2026-11-22
  fireEvent.change(dateInput, { target: { value: '2026-11-22' } });

  // Only records for that specific calendar day are displayed
  expect(screen.getByText('November Customer')).toBeInTheDocument();
  expect(screen.queryByText('July Customer')).not.toBeInTheDocument();
  expect(screen.queryByText('Another November Day')).not.toBeInTheDocument();

  // Clear Date button appears and clears back to all
  const clearBtn = screen.getByRole('button', { name: /Clear Date/i });
  expect(clearBtn).toBeInTheDocument();
  fireEvent.click(clearBtn);

  expect(screen.getByText('July Customer')).toBeInTheDocument();
  expect(screen.getByText('November Customer')).toBeInTheDocument();

  // Test Year selector
  const yearSelect = screen.getByLabelText(/Filter by Year/i);
  expect(yearSelect).toBeInTheDocument();
  fireEvent.change(yearSelect, { target: { value: '2025' } });

  // Only 2025 records should be displayed
  expect(screen.getByText('July Customer')).toBeInTheDocument();
  expect(screen.queryByText('November Customer')).not.toBeInTheDocument();
});

test('TransactionsTable: provides calendar date picker and year dropdown to filter specific day records', () => {
  const sampleTransactions = [
    {
      id: 1,
      customer_name: 'July Swiper',
      amount: '50000.00',
      rate: '2.0',
      original_charges: '1.0',
      profit_made: '500.00',
      date: '2025-07-10',
      client_name: 'NITHIN',
      branch: 'Vijayawada',
    },
    {
      id: 2,
      customer_name: 'November Swiper 22',
      amount: '100000.00',
      rate: '2.0',
      original_charges: '1.0',
      profit_made: '1000.00',
      date: '2026-11-22',
      client_name: 'NITHIN',
      branch: 'Vijayawada',
    },
    {
      id: 3,
      customer_name: 'November Swiper 25',
      amount: '30000.00',
      rate: '2.0',
      original_charges: '1.0',
      profit_made: '300.00',
      date: '2026-11-25',
      client_name: 'NITHIN',
      branch: 'Vijayawada',
    },
  ];

  render(
    <TransactionsTable
      transactions={sampleTransactions}
      currentSheet="Vijayawada"
      role="admin"
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText('July Swiper')).toBeInTheDocument();
  expect(screen.getByText('November Swiper 22')).toBeInTheDocument();
  expect(screen.getByText('November Swiper 25')).toBeInTheDocument();

  // Find Calendar Date Picker
  const dateInput = screen.getByLabelText(/Filter by Date/i);
  expect(dateInput).toBeInTheDocument();

  // Filter to specific day: 2026-11-22
  fireEvent.change(dateInput, { target: { value: '2026-11-22' } });

  expect(screen.getByText('November Swiper 22')).toBeInTheDocument();
  expect(screen.queryByText('July Swiper')).not.toBeInTheDocument();
  expect(screen.queryByText('November Swiper 25')).not.toBeInTheDocument();

  // Clear date
  const clearBtn = screen.getByRole('button', { name: /Clear Date/i });
  expect(clearBtn).toBeInTheDocument();
  fireEvent.click(clearBtn);

  expect(screen.getByText('July Swiper')).toBeInTheDocument();
  expect(screen.getByText('November Swiper 22')).toBeInTheDocument();

  // Filter by Year 2025
  const yearSelect = screen.getByLabelText(/Filter by Year/i);
  fireEvent.change(yearSelect, { target: { value: '2025' } });

  expect(screen.getByText('July Swiper')).toBeInTheDocument();
  expect(screen.queryByText('November Swiper 22')).not.toBeInTheDocument();
});

test('BillingManager displays Upload CSV button only for Admin and handles file upload', async () => {
  const reloadDataMock = jest.fn();
  window.alert = jest.fn();

  // 1. Staff does not see Upload CSV button
  const { rerender } = render(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="staff"
      reloadData={reloadDataMock}
    />
  );
  expect(screen.queryByRole('button', { name: /Upload CSV/i })).not.toBeInTheDocument();

  // 2. Team Lead does not see Upload CSV button
  rerender(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="team_lead"
      reloadData={reloadDataMock}
    />
  );
  expect(screen.queryByRole('button', { name: /Upload CSV/i })).not.toBeInTheDocument();

  // 3. Admin sees Upload CSV button
  rerender(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={reloadDataMock}
    />
  );
  const uploadBtn = screen.getByRole('button', { name: /Upload CSV/i });
  expect(uploadBtn).toBeInTheDocument();

  // Mock axios.post for upload
  jest.spyOn(axios, 'post').mockResolvedValueOnce({
    data: { success: true, created_count: 2, message: 'Successfully imported 2 billing records.' },
  });

  const fileInput = screen.getByTestId('billing-csv-upload-input');
  const file = new File(['Date,Customer Name\n2026-11-22,Chanti'], 'bills.csv', { type: 'text/csv' });
  fireEvent.change(fileInput, { target: { files: [file] } });

  await waitFor(() => {
    expect(axios.post).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/billing/upload-csv/',
      expect.any(FormData),
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-User-Role': 'admin',
          'X-User-Branch': 'Vijayawada',
        }),
      })
    );
    expect(reloadDataMock).toHaveBeenCalled();
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Successfully imported 2 billing records'));
  });
});

test('TransactionsTable displays Upload CSV button only for Admin and handles file upload', async () => {
  const reloadDataMock = jest.fn();
  window.alert = jest.fn();

  // 1. Staff does not see Upload CSV button
  const { rerender } = render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="staff"
      reloadData={reloadDataMock}
    />
  );
  expect(screen.queryByRole('button', { name: /Upload CSV/i })).not.toBeInTheDocument();

  // 2. Admin sees Upload CSV button
  rerender(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={reloadDataMock}
    />
  );
  const uploadBtn = screen.getByRole('button', { name: /Upload CSV/i });
  expect(uploadBtn).toBeInTheDocument();

  // Mock axios.post for upload
  jest.spyOn(axios, 'post').mockResolvedValueOnce({
    data: { success: true, created_count: 1, message: 'Successfully imported 1 transaction entries.' },
  });

  const fileInput = screen.getByTestId('transactions-csv-upload-input');
  const file = new File(['Date,Customer Name\n2026-11-22,Vamsi'], 'transactions.csv', { type: 'text/csv' });
  fireEvent.change(fileInput, { target: { files: [file] } });

  await waitFor(() => {
    expect(axios.post).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/transactions/upload-csv/',
      expect.any(FormData),
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-User-Role': 'admin',
          'X-User-Branch': 'Vijayawada',
        }),
      })
    );
    expect(reloadDataMock).toHaveBeenCalled();
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Successfully imported 1 transaction entries'));
  });
});

test('Reports supports date-range filtering and displays date-wise profit breakdown', () => {
  const sampleTransactions = [
    { id: 1, date: '2026-01-01', amount: '10000.00', profit_made: '150.00' },
    { id: 2, date: '2026-01-15', amount: '20000.00', profit_made: '300.00' },
    { id: 3, date: '2026-02-10', amount: '50000.00', profit_made: '500.00' },
  ];
  const sampleBills = [
    { id: 10, date: '2026-01-15', total_bill_amount: '40000.00', total_swipe_amount: '40000.00', total_profit: '200.00' },
    { id: 11, date: '2026-02-05', total_bill_amount: '30000.00', total_swipe_amount: '0.00', total_profit: '250.00' },
    { id: 12, date: '2026-03-01', total_bill_amount: '80000.00', total_swipe_amount: '80000.00', total_profit: '900.00' },
  ];

  render(
    <Reports
      transactions={sampleTransactions}
      billingTransactions={sampleBills}
      activeBranch="Vijayawada"
      role="admin"
    />
  );

  // Initially shows All Dates totals: Swipes 950 + Bills 1350 = 2300.00 profit, 6 Entries
  expect(screen.getByText('6 Entries')).toBeInTheDocument();
  expect(screen.getAllByText('₹2,300.00').length).toBeGreaterThan(0);
  expect(screen.getByText(/Date-Wise Profit & Volume Breakdown/i)).toBeInTheDocument();

  // Filter from 2026-01-01 to 2026-02-05
  const fromInput = screen.getByLabelText(/From Date/i);
  const toInput = screen.getByLabelText(/To Date/i);
  fireEvent.change(fromInput, { target: { value: '2026-01-01' } });
  fireEvent.change(toInput, { target: { value: '2026-02-05' } });

  // Should include Jan 01 (150), Jan 15 (300+200=500), Feb 05 (250) -> 4 Entries, 900.00 profit, 100000 volume
  expect(screen.getByText('4 Entries')).toBeInTheDocument();
  expect(screen.getAllByText('₹900.00').length).toBeGreaterThan(0);
  expect(screen.getAllByText('₹1,00,000.00').length).toBeGreaterThan(0);
  expect(screen.getByText(/3 days/i)).toBeInTheDocument();

  // Invalid range: from > to shows warning
  fireEvent.change(fromInput, { target: { value: '2026-02-15' } });
  expect(screen.getByText(/From Date cannot be later than To Date/i)).toBeInTheDocument();
  expect(screen.getByText('0 Entries')).toBeInTheDocument();

  // Clear Range restores all records
  fireEvent.click(screen.getByRole('button', { name: /Clear Range/i }));
  expect(screen.getByText('6 Entries')).toBeInTheDocument();
});

test('Staff login lands directly on Staff Dashboard with Eclipse Orbit and Theme Store', async () => {
  window.localStorage.removeItem('fastcash_auth_session');
  jest.spyOn(axios, 'post').mockResolvedValueOnce({
    data: {
      authenticated: true,
      role: 'staff',
      username: 'nithin',
      name: 'Nithin',
      branch: 'Vijayawada',
      category: 'Staff',
    },
  });

  const { unmount } = render(<App />);

  fireEvent.click(screen.getByRole('button', { name: /Branch Staff/i }));
  fireEvent.change(screen.getByPlaceholderText('staff'), { target: { value: 'nithin' } });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'password123' } });
  fireEvent.click(screen.getByRole('button', { name: /Sign In to Dashboard/i }));

  await waitFor(() => {
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Credit Swipe').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pending Transactions').length).toBeGreaterThan(0);
    expect(screen.queryByText('Credit Bill Payment')).not.toBeInTheDocument();
    expect(screen.queryByText('Reports & P&L')).not.toBeInTheDocument();
    expect(screen.getByTestId('staff-eclipse-orbit')).toBeInTheDocument();
    expect(screen.getAllByText(/Theme Store/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: /Vijayawada Branch\s*•\s*Staff Hub & Orbit/i })).toBeInTheDocument();
  });
  unmount();
  window.localStorage.removeItem('fastcash_auth_session');
});

test('Team Lead login lands directly on Staff Hub Dashboard with Orbit, Card Swipe, Bills Management, and Charges', async () => {
  window.localStorage.removeItem('fastcash_auth_session');
  jest.spyOn(axios, 'post').mockResolvedValueOnce({
    data: {
      authenticated: true,
      role: 'team_lead',
      username: 'teamlead',
      name: 'Team Lead',
      branch: 'Vijayawada',
      category: 'Team Lead',
    },
  });

  const { unmount } = render(<App />);

  fireEvent.click(screen.getByRole('button', { name: /Team Lead/i }));
  fireEvent.change(screen.getByPlaceholderText('team lead'), { target: { value: 'teamlead' } });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'lead123' } });
  fireEvent.click(screen.getByRole('button', { name: /Sign In to Dashboard/i }));

  await waitFor(() => {
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Credit Swipe').length).toBeGreaterThan(0);
    expect(screen.getByText('Credit Bill Payment')).toBeInTheDocument();
    expect(screen.getByText('Charges')).toBeInTheDocument();
    expect(screen.queryByText('Employee Management')).not.toBeInTheDocument();
    expect(screen.queryByText('Reports & P&L')).not.toBeInTheDocument();
    expect(screen.getByTestId('staff-eclipse-orbit')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Vijayawada Branch\s*•\s*Staff Hub & Orbit/i })).toBeInTheDocument();
  });
  unmount();
  window.localStorage.removeItem('fastcash_auth_session');
});

test('TransactionsTable supports Gateway + Sub-Gateway auto-charges for Admin and hides Our Charges & Profit from Staff', () => {
  const sampleCharges = [
    {
      id: 1,
      name: 'N1 PAY',
      charge_type: 'flat',
      charge_value: '20.00',
      sub_gateways: [
        { name: 'N TRAVEL', charge_percent: 1.56 },
        { name: 'E PAY BUSINESS', charge_percent: 2.40 },
      ],
    },
  ];
  const sampleTransactions = [
    {
      id: 1,
      date: new Date().toISOString().split('T')[0],
      client_name: 'Nithin',
      customer_name: 'Rajesh',
      source_id: '9744.00',
      payment_mode: 'N1 PAY',
      sub_gateway: 'N TRAVEL',
      amount: '10000.00',
      rate: '2.56',
      original_charges: '1.56',
      platform_charge: '20.00',
      profit_made: '80.00',
      payout_dest: 'IMPS',
    },
  ];

  // 1. Admin view: sees Our Chrg (%), Profit (₹), and sub-gateway auto-fill in modal
  const { rerender } = render(
    <TransactionsTable
      transactions={sampleTransactions}
      currentSheet="Vijayawada"
      role="admin"
      platformCharges={sampleCharges}
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText('Our Chrg (%)')).toBeInTheDocument();
  expect(screen.getByText('Profit (₹)')).toBeInTheDocument();
  expect(screen.getByText('Payment Method')).toBeInTheDocument();
  expect(screen.getByText('N TRAVEL')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
  // Sub-gateway N TRAVEL auto-fills Our / Original Charges (%) to 1.56
  expect(screen.getByPlaceholderText(/e\.g\. 0\.80/i).value).toBe('1.56');
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '10000' } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 1\.50/i), { target: { value: '2.56' } });
  expect(screen.getByDisplayValue('₹ 80.00')).toBeInTheDocument();

  // Switch sub-gateway to E PAY BUSINESS (2.40%) -> Our Charge updates to 2.4
  fireEvent.change(screen.getByLabelText(/Sub-Gateway/i), { target: { value: 'E PAY BUSINESS' } });
  expect(screen.getByPlaceholderText(/e\.g\. 0\.80/i).value).toBe('2.4');
  fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

  // 2. Staff view: sees Our Chrg (%) and sub-gateway % (read-only), while Profit remains hidden
  rerender(
    <TransactionsTable
      transactions={sampleTransactions}
      currentSheet="Vijayawada"
      role="staff"
      platformCharges={sampleCharges}
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText('Our Chrg (%)')).toBeInTheDocument();
  expect(screen.queryByText('Profit (₹)')).not.toBeInTheDocument();
  expect(screen.queryByText(/Net Profit:/i)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
  expect(screen.getByLabelText(/^Gateway/i)).toBeInTheDocument();
  const staffSubSelect = screen.getByLabelText(/Sub-Gateway/i);
  expect(staffSubSelect).toBeInTheDocument();
  expect(staffSubSelect).toHaveTextContent('N TRAVEL (1.56%)');
  expect(staffSubSelect).toHaveTextContent('E PAY BUSINESS (2.40%)');
  expect(screen.getByTestId('save-swipe-to-wallet-btn')).toHaveTextContent(/^Save$/i);
  expect(screen.queryByLabelText(/Payment Method/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Our \/ Original Charges/i)).not.toBeInTheDocument();
  expect(screen.queryByPlaceholderText(/e\.g\. 0\.80/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Profit Made/i)).not.toBeInTheDocument();
});

test('BillingManager hides PG Charges and Profit from Staff while showing Our % and Sub-Gateway percentages', () => {
  const sampleCharges = [
    {
      id: 1,
      name: 'N1 PAY',
      charge_type: 'flat',
      charge_value: '20.00',
      sub_gateways: [{ name: 'N TRAVEL', charge_percent: 1.56 }],
    },
  ];
  const sampleBilling = [
    {
      id: 10,
      branch: 'Vijayawada',
      date: new Date().toISOString().split('T')[0],
      employee_name: 'Nithin',
      customer_name: 'Chanti',
      total_bill_amount: '50000.00',
      total_paid_amount: '50000.00',
      pending_amount: '0.00',
      total_swipe_amount: '10000.00',
      total_pg_charges: '176.00',
      total_profit: '80.00',
      bill_splits: [],
      swipe_splits: [
        { id: 1, amount: 10000, gateway: 'N1 PAY', sub_gateway: 'N TRAVEL', payment_method: 'BANK TRANSFER', cust_rate: 2.56, orig_rate: 1.56 },
      ],
    },
  ];

  render(
    <BillingManager
      billingTransactions={sampleBilling}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      platformCharges={sampleCharges}
      reloadData={jest.fn()}
    />
  );

  expect(screen.queryByText('Net Profit Made')).not.toBeInTheDocument();
  expect(screen.queryByText('PG Charges')).not.toBeInTheDocument();
  expect(screen.queryByText('Profit (₹)')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));
  expect(screen.getByLabelText(/Swipe Gateway/i)).toBeInTheDocument();
  const billingSubSelect = screen.getByLabelText(/Swipe Sub-Gateway/i);
  expect(billingSubSelect).toBeInTheDocument();
  expect(billingSubSelect).toHaveTextContent('N TRAVEL (1.56%)');
  expect(screen.getByText('Our %')).toBeInTheDocument();
  expect(screen.getByText(/Our \/ PG/i)).toBeInTheDocument();
});

test('BillingManager 0-previous-bills approval flow: Staff sends approval request, Team Lead approves, Staff continues', async () => {
  const getSpy = jest.spyOn(axios, 'get').mockImplementation((url) => {
    if (url.includes('/api/customer-lookup/')) {
      return Promise.resolve({
        data: {
          found: false,
          previous_bills_count: 0,
          previous_swipes_count: 0,
          approval_request: null,
        },
      });
    }
    if (url.includes('/api/billing-approvals/501/')) {
      return Promise.resolve({
        data: {
          id: 501,
          status: 'APPROVED',
          reviewed_by: 'teamlead',
          reviewed_role: 'team_lead',
        },
      });
    }
    if (url.includes('/api/billing-approvals/')) {
      return Promise.resolve({
        data: [
          {
            id: 501,
            branch: 'Vijayawada',
            requested_by: 'nithin',
            customer_name: 'NEW CLIENT',
            customer_phone: '9346097371',
            cc_last_4: '4567',
            cc_bank: 'HDFC',
            total_bill_amount: '25000.00',
            status: 'PENDING',
          },
        ],
      });
    }
    return Promise.resolve({ data: [] });
  });

  const postSpy = jest.spyOn(axios, 'post').mockImplementation((url) => {
    if (url.includes('/api/billing-approvals/501/approve/')) {
      return Promise.resolve({
        data: {
          id: 501,
          status: 'APPROVED',
          reviewed_by: 'teamlead',
          reviewed_role: 'team_lead',
        },
      });
    }
    if (url.includes('/api/billing-approvals/')) {
      return Promise.resolve({
        data: {
          id: 501,
          status: 'PENDING',
          requested_by: 'nithin',
          customer_phone: '9346097371',
        },
      });
    }
    return Promise.resolve({ data: {} });
  });

  // 1. Staff (with billing access granted) opens New Billing Case for 0-bill customer and sends approval request
  const { rerender } = render(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      currentUser="nithin"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i }));
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 9704414567/i), {
    target: { value: '9346097371' },
  });

  await screen.findByDisplayValue(/0 Previous Bills/i);
  const sendReqBtn = screen.getByRole('button', {
    name: /Send Approval Request to Team Lead \/ Admin/i,
  });
  expect(sendReqBtn).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Next: Splits & Payment Tranches/i })).toBeDisabled();

  fireEvent.click(sendReqBtn);

  await screen.findByText(/Approval Request Sent — Waiting for Team Lead or Admin/i);

  // Check Status picks up Team Lead's approval and unlocks Next button
  fireEvent.click(screen.getByRole('button', { name: /Check Status/i }));
  await screen.findByText(/Approved for New Customer Billing/i);
  expect(screen.getByRole('button', { name: /Next: Splits & Payment Tranches/i })).not.toBeDisabled();

  // 2. Team Lead sees pending approval banner and can click Approve
  rerender(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="team_lead"
      currentUser="teamlead"
      reloadData={jest.fn()}
    />
  );

  await screen.findByText(/Pending New-Customer Approval Requests \(1\)/i);
  fireEvent.click(screen.getByRole('button', { name: /✓ Approve/i }));

  await waitFor(() => {
    expect(postSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/billing-approvals/501/approve/'),
      expect.objectContaining({ reviewed_by: 'teamlead' }),
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-User-Role': 'team_lead',
          'X-User-Branch': 'Vijayawada',
        }),
      })
    );
  });

  // 3. Staff sees approved request bar and clicks Continue & Edit Case -> opens modal with saved details pre-filled
  window.localStorage.clear();
  getSpy.mockImplementation((url) => {
    if (url.includes('/api/billing-approvals/')) {
      return Promise.resolve({
        data: [
          {
            id: 501,
            branch: 'Vijayawada',
            requested_by: 'nithin',
            customer_name: 'NEW CLIENT',
            customer_phone: '9346097371',
            cc_last_4: '4567',
            cc_bank: 'HDFC',
            card_type: 'VISA',
            cc_variant: 'REGALIA',
            total_bill_amount: '25000.00',
            remarks: 'CALL BACK',
            status: 'APPROVED',
            reviewed_by: 'teamlead',
          },
        ],
      });
    }
    return Promise.resolve({ data: {} });
  });

  rerender(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      currentUser="nithin"
      reloadData={jest.fn()}
    />
  );

  await screen.findByText(/My New-Customer Approval Requests \(1\)/i);
  fireEvent.click(screen.getByRole('button', { name: /Continue & Edit Case/i }));

  expect(screen.getByDisplayValue('9346097371')).toBeInTheDocument();
  expect(screen.getByDisplayValue('4567')).toBeInTheDocument();
  expect(screen.getByDisplayValue('NEW CLIENT')).toBeInTheDocument();
  expect(screen.getByDisplayValue('HDFC')).toBeInTheDocument();
  expect(screen.getByDisplayValue('25,000.00')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Next: Splits & Payment Tranches/i })).not.toBeDisabled();

  getSpy.mockRestore();
  postSpy.mockRestore();
});

test('EmployeeDetails lets Admin search an employee and inspect lifetime career work and transactions', async () => {
  const sampleDir = [
    { id: 1, name: 'Nithin Kumar', username: 'nithin', branch: 'Vijayawada', category: 'Staff', is_active: true },
    { id: 2, name: 'Kishore', username: 'kishore', branch: 'Bhavanipuram', category: 'Staff', is_active: true },
  ];
  const sampleSwipes = [
    {
      id: 11,
      date: '2026-01-10',
      branch: 'Vijayawada',
      client_name: 'nithin',
      customer_name: 'Ravi',
      payment_mode: 'N1 PAY',
      sub_gateway: 'N TRAVEL',
      amount: '10000.00',
      rate: '2.56',
      original_charges: '1.56',
      profit_made: '80.00',
      is_verified: true,
    },
    {
      id: 12,
      date: '2026-02-01',
      branch: 'Bhavanipuram',
      client_name: 'Kishore',
      customer_name: 'Suresh',
      payment_mode: 'BANKPAY',
      amount: '20000.00',
      profit_made: '200.00',
      is_verified: true,
    },
  ];
  const sampleBills = [
    {
      id: 21,
      date: '2026-02-05',
      branch: 'Vijayawada',
      employee_name: 'Nithin Kumar',
      customer_name: 'Chanti',
      total_bill_amount: '40000.00',
      total_swipe_amount: '40000.00',
      total_profit: '320.00',
      bill_status: 'COMPLETED',
      swipe_splits: [{ gateway: 'BANKPAY', sub_gateway: 'QR', cust_rate: 1.65, orig_rate: 0.85 }],
    },
  ];

  const getSpy = jest.spyOn(axios, 'get').mockImplementation((url) => {
    if (url.includes('/api/directory/')) return Promise.resolve({ data: sampleDir });
    if (url.includes('/api/transactions/')) return Promise.resolve({ data: sampleSwipes });
    if (url.includes('/api/billing/')) return Promise.resolve({ data: sampleBills });
    return Promise.resolve({ data: [] });
  });

  const { rerender } = render(
    <EmployeeDetails
      directory={sampleDir}
      transactions={sampleSwipes}
      billingTransactions={sampleBills}
      activeBranch="Vijayawada"
      role="admin"
    />
  );

  // Search for Nithin
  fireEvent.change(screen.getByLabelText(/Search Employee/i), { target: { value: 'Nithin' } });

  await waitFor(() => {
    expect(screen.getByText('2 Entries')).toBeInTheDocument();
  });
  expect(screen.getByText(/1 Card Swipes • 1 Bills/i)).toBeInTheDocument();
  expect(screen.getByText('₹50,000.00')).toBeInTheDocument();
  expect(screen.getByText('₹400.00')).toBeInTheDocument();
  expect(screen.getByText('Ravi')).toBeInTheDocument();
  expect(screen.getByText('Chanti')).toBeInTheDocument();
  expect(screen.queryByText('Suresh')).not.toBeInTheDocument();

  // Restricted for non-admin
  rerender(<EmployeeDetails role="staff" />);
  expect(screen.getByText(/strictly restricted to Administrators/i)).toBeInTheDocument();

  getSpy.mockRestore();
});

test('BillingManager shows remaining Left to Swipe amount when paid bill is partially swiped and Fully Swiped when matched', () => {
  const bills = [
    {
      id: 101,
      date: '2026-11-28',
      branch: 'Vijayawada',
      employee_name: 'NITHIN',
      customer_name: 'Partial Swipe Client',
      customer_phone: '9876543210',
      total_bill_amount: '100000.00',
      total_paid_amount: '100000.00',
      pending_amount: '0.00',
      total_swipe_amount: '97000.00',
      bill_status: 'PENDING',
      card_bank: 'AXIS',
      card_network: 'VISA',
      swipe_splits: [
        { gateway: 'N1 PAY', sub_gateway: 'N TRAVEL', amount: 49000 },
        { gateway: 'N1 PAY', sub_gateway: 'N TRAVEL', amount: 48000 },
      ],
    },
    {
      id: 102,
      date: '2026-11-28',
      branch: 'Vijayawada',
      employee_name: 'NITHIN',
      customer_name: 'Full Swipe Client',
      customer_phone: '9876543211',
      total_bill_amount: '100000.00',
      total_paid_amount: '100000.00',
      pending_amount: '0.00',
      total_swipe_amount: '100000.00',
      bill_status: 'COMPLETED',
      card_bank: 'AXIS',
      card_network: 'VISA',
      swipe_splits: [
        { gateway: 'BANKPAY', sub_gateway: 'PG 33', amount: 100000 },
      ],
    },
  ];

  render(
    <BillingManager
      billingTransactions={bills}
      activeBranch="Vijayawada"
      role="admin"
      directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
      reloadData={jest.fn()}
    />
  );

  // Month filter pills are also removed in BillingManager
  expect(screen.queryByText(/^MONTH:$/i)).not.toBeInTheDocument();

  // KPI summary card shows combined Pending Swipe Balance (200,000 - 197,000 = 3,000)
  const pendingSwipeCard = screen.getByTestId('pending-swipe-balance-card');
  expect(pendingSwipeCard).toHaveTextContent('Pending Swipe Balance');
  expect(pendingSwipeCard).toHaveTextContent('₹3,000.00');
  expect(pendingSwipeCard).toHaveTextContent(/1 bill left to swipe/i);

  // Per-row indicators for 97k swiped out of 100k vs 100k swiped out of 100k
  expect(screen.getByText(/₹3,000\.00 Left to Swipe/i)).toBeInTheDocument();
  expect(screen.getByText(/✓ Fully Swiped/i)).toBeInTheDocument();
});

test('Header hamburger button and Sidebar mobile drawer open and close on tab selection', () => {
  const Header = require('./components/Header').default;
  const Sidebar = require('./components/Sidebar').default;
  const onMenuClick = jest.fn();
  const onClose = jest.fn();
  const setCurrentTab = jest.fn();

  const { rerender } = render(
    <>
      <Header activeBranch="Bhavanipuram" role="staff" onMenuClick={onMenuClick} />
      <Sidebar
        role="staff"
        user="nithin"
        currentTab="transactions"
        setCurrentTab={setCurrentTab}
        currentSheet="Bhavanipuram"
        setCurrentSheet={jest.fn()}
        onLogout={jest.fn()}
        isOpen={false}
        onClose={onClose}
      />
    </>
  );

  // Mobile menu toggle exists on Header and fires onMenuClick
  fireEvent.click(screen.getByRole('button', { name: /Open navigation menu/i }));
  expect(onMenuClick).toHaveBeenCalledTimes(1);

  // When closed, drawer has off-screen mobile translate class
  expect(screen.getByRole('complementary')).toHaveClass('-translate-x-full');

  // Re-render open drawer
  rerender(
    <>
      <Header activeBranch="Bhavanipuram" role="staff" onMenuClick={onMenuClick} />
      <Sidebar
        role="staff"
        user="nithin"
        currentTab="transactions"
        setCurrentTab={setCurrentTab}
        currentSheet="Bhavanipuram"
        setCurrentSheet={jest.fn()}
        canAccessBilling={true}
        onLogout={jest.fn()}
        isOpen={true}
        onClose={onClose}
      />
    </>
  );

  expect(screen.getByRole('complementary')).toHaveClass('translate-x-0');

  // Selecting Bills Management switches tab and closes mobile drawer
  fireEvent.click(screen.getByRole('button', { name: /Credit Bill Payment/i }));
  expect(setCurrentTab).toHaveBeenCalledWith('billing');
  expect(onClose).toHaveBeenCalled();

  // Explicit close button also closes drawer
  fireEvent.click(screen.getByRole('button', { name: /Close navigation menu/i }));
  expect(onClose).toHaveBeenCalledTimes(2);
});

test('ClientsManager requires SALARY / MONTH (₹) * when adding a new employee account', async () => {
  const ClientsManager = require('./components/ClientsManager').default;
  const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: { id: 99 } });
  const reloadMock = jest.fn();

  render(
    <ClientsManager
      directory={[]}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={reloadMock}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ Add New Employee/i }));
  const salaryInput = screen.getByLabelText(/SALARY \/ MONTH \(₹\) \*/i);
  expect(salaryInput).toBeInTheDocument();
  expect(salaryInput).toBeRequired();

  fireEvent.change(screen.getByPlaceholderText(/e\.g\. Suresh Kumar/i), { target: { value: 'Pranith' } });
  fireEvent.change(screen.getByPlaceholderText(/^e\.g\. suresh$/i), { target: { value: 'pranith' } });
  fireEvent.change(screen.getByPlaceholderText(/lead123/i), { target: { value: 'secret123' } });
  fireEvent.change(salaryInput, { target: { value: '15000' } });

  fireEvent.click(screen.getByRole('button', { name: /Save & Activate/i }));

  await waitFor(() => {
    expect(postSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/directory/'),
      expect.objectContaining({
        name: 'Pranith',
        username: 'pranith',
        monthly_salary: 15000,
      })
    );
  });
  postSpy.mockRestore();
});

test('AttendanceSalarySummaryCard enforces visibility and calculates pro-rated ₹ salary accurately', () => {
  const AttendanceSalarySummaryCard = require('./components/AttendanceSalarySummaryCard').default;
  const emp = {
    id: 5,
    name: 'Manohar',
    username: 'manohar',
    monthly_salary: '15000.00',
    category: 'Staff',
  };
  const recs = [
    { id: 1, employee: 5, date: '2026-11-01', status: 'PRESENT', debits: 0, bonus: 0, ot_hours: 0, ot_wages: 0 },
    { id: 2, employee: 5, date: '2026-11-02', status: 'HALF_DAY', debits: 50, bonus: 100, ot_hours: 1, ot_wages: 150 },
  ];

  // Different non-admin employee cannot inspect Manohar's salary
  const { rerender } = render(
    <AttendanceSalarySummaryCard
      employee={emp}
      role="staff"
      currentUser="otherstaff"
      selectedMonth="2026-11"
      records={recs}
    />
  );
  expect(screen.getByText(/Attendance & Salary Access Restricted/i)).toBeInTheDocument();

  // Self login sees Nov 2026: 1 Present (500) + 1 Half Day (250) - 50 + 100 + 150 = ₹950.00
  rerender(
    <AttendanceSalarySummaryCard
      employee={emp}
      role="staff"
      currentUser="manohar"
      selectedMonth="2026-11"
      records={recs}
    />
  );
  expect(screen.getByText('₹950.00')).toBeInTheDocument();
  expect(screen.getByText('28')).toBeInTheDocument(); // 30 - 2 = 28 Not set days
});

test('ExpensesManager locks Logged By to current user and Reports deducts expenses from Net P&L', async () => {
  const ExpensesManager = require('./components/ExpensesManager').default;
  const todayStr = new Date().toISOString().split('T')[0];

  render(
    <ExpensesManager
      expenses={[
        {
          id: 1,
          branch: 'Vijayawada',
          logged_by: 'Manohar',
          logged_by_role: 'staff',
          amount: '1000.00',
          expense_date: todayStr,
          expense_time: '14:57:00',
          remark: 'Courier charges',
          status: 'APPROVED',
        },
      ]}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="Manohar"
      reloadData={jest.fn()}
    />
  );

  const loggedByInput = screen.getByLabelText(/Logged By \/ Employee Name \*/i);
  expect(loggedByInput).toHaveValue('Manohar');
  expect(loggedByInput).toBeDisabled();
  expect(screen.getByText('Courier charges')).toBeInTheDocument();

  render(
    <Reports
      transactions={[{ id: 1, date: '2026-11-29', amount: '50000.00', profit_made: '2500.00' }]}
      billingTransactions={[]}
      expenses={[{ id: 1, expense_date: '2026-11-29', amount: '1000.00', status: 'APPROVED' }]}
      activeBranch="Vijayawada"
      role="admin"
    />
  );

  expect(screen.getByText('Total Branch Expenses')).toBeInTheDocument();
  expect(screen.getAllByText('₹1,500.00').length).toBeGreaterThan(0); // 2500 profit - 1000 expense
});

test('TransactionsTable and BillingManager show identical Website Gateway Wallet Balances without "Profit" word for both Admin and Staff', async () => {
  const sampleSwipes = [
    { id: 1, date: '2026-11-30', branch: 'Vijayawada', payment_mode: 'BANKPAY', amount: '10000.00', profit_made: '30.00' },
    { id: 2, date: '2026-11-30', branch: 'Vijayawada', payment_mode: 'N1 PAY', amount: '20000.00', profit_made: '150.00' },
  ];
  const sampleBills = [
    {
      id: 11,
      date: '2026-11-30',
      branch: 'Vijayawada',
      total_bill_amount: '50000.00',
      total_paid_amount: '50000.00',
      pending_amount: '0.00',
      total_swipe_amount: '50000.00',
      total_profit: '270.00',
      swipe_splits: [
        { gateway: 'BANKPAY', amount: 20000, profit: 70 },
        { gateway: 'PAYBIJILI 9', amount: 30000, profit: 200 },
      ],
    },
  ];
  const charges = [
    { id: 1, name: 'N1 PAY', charge_value: '20.00' },
    { id: 2, name: 'BANKPAY', charge_value: '30.00' },
    { id: 3, name: 'DIGISEVA', charge_value: '20.00' },
    { id: 4, name: 'FINKEDA', charge_value: '15.00' },
    { id: 5, name: 'PAYBIJILI 9', charge_value: '0.00' },
  ];

  const { unmount } = render(
    <TransactionsTable
      transactions={sampleSwipes}
      billingTransactions={sampleBills}
      currentSheet="Vijayawada"
      role="admin"
      platformCharges={charges}
      reloadData={jest.fn()}
    />
  );

  // Card Swipe page: Swipe wallet is separate from Billing (BANKPAY = ₹30.00, N1 PAY = ₹150.00, Total = ₹180.00), no "Profit" word
  const swipeGrid = screen.getByTestId('gateway-wallet-balance-grid');
  expect(swipeGrid).toHaveTextContent(/Website Gateway Wallet Balances \(Swipe \+ Card to Card\)/i);
  expect(swipeGrid).toHaveTextContent(/Total Wallet Balance: ₹180\.00/i);
  expect(swipeGrid.textContent.toLowerCase()).not.toContain('profit');
  expect(screen.getByTestId('wallet-card-BANKPAY')).toHaveTextContent('BANKPAY Wallet');
  expect(screen.getByTestId('wallet-card-BANKPAY')).toHaveTextContent('₹30.00');
  expect(screen.getByTestId('wallet-card-N1 PAY')).toHaveTextContent('₹150.00');
  unmount();

  // Bills Management page for Admin AND Staff (with access) shows separate Credit Bill Payment wallets without "Profit"
  const API = require('./api').default;
  const getSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (url.includes('gateway-wallets')) {
      return Promise.resolve({
        data: {
          branch: 'Vijayawada',
          wallet_scope: 'BILLING',
          total_balance: 270,
          wallets: [
            { gateway: 'N1 PAY', wallet_title: 'N1 PAY Wallet', swipe_balance: 0, bill_balance: 0, total_balance: 0, tx_count: 0 },
            { gateway: 'BANKPAY', wallet_title: 'BANKPAY Wallet', swipe_balance: 0, bill_balance: 70, total_balance: 70, tx_count: 1 },
            { gateway: 'DIGISEVA', wallet_title: 'DIGISEVA Wallet', swipe_balance: 0, bill_balance: 0, total_balance: 0, tx_count: 0 },
            { gateway: 'FINKEDA', wallet_title: 'FINKEDA Wallet', swipe_balance: 0, bill_balance: 0, total_balance: 0, tx_count: 0 },
            { gateway: 'PAYBIJILI 9', wallet_title: 'PAYBIJILI 9 Wallet', swipe_balance: 0, bill_balance: 200, total_balance: 200, tx_count: 1 },
          ],
        },
      });
    }
    return Promise.resolve({ data: [] });
  });

  const { rerender } = render(
    <BillingManager
      transactions={sampleSwipes}
      billingTransactions={sampleBills}
      activeBranch="Vijayawada"
      role="admin"
      platformCharges={charges}
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByTestId('wallet-card-BANKPAY')).toHaveTextContent('₹70.00');
  expect(screen.getByTestId('gateway-wallet-balance-grid').textContent.toLowerCase()).not.toContain('profit');

  // Staff with access also sees Gateway Wallet Balances grid populated from gateway-wallets API without "Profit"
  rerender(
    <BillingManager
      transactions={[]}
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      platformCharges={charges}
      reloadData={jest.fn()}
    />
  );

  await waitFor(() => {
    expect(screen.getByTestId('wallet-card-BANKPAY')).toHaveTextContent('₹70.00');
  });
  expect(screen.getByTestId('gateway-wallet-balance-grid').textContent.toLowerCase()).not.toContain('profit');
  getSpy.mockRestore();
});

test('Reloading page preserves active user session, branch, and current tab instead of redirecting to Login', async () => {
  window.localStorage.removeItem('fastcash_auth_session');
  const postSpy = jest.spyOn(axios, 'post').mockResolvedValueOnce({
    data: {
      authenticated: true,
      role: 'admin',
      username: 'admin',
      name: 'Administrator',
      branch: 'Vijayawada',
      category: 'Admin',
    },
  });

  const { unmount } = render(<App />);

  // Log in as Admin and navigate to Bills Management + switch branch to Bhavanipuram
  fireEvent.change(screen.getByPlaceholderText('admin'), { target: { value: 'admin' } });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'admin123' } });
  fireEvent.click(screen.getByRole('button', { name: /Sign In to Dashboard/i }));

  await waitFor(() => {
    expect(screen.getByText('Credit Bill Payment')).toBeInTheDocument();
  });

  fireEvent.click(screen.getAllByRole('button', { name: /Credit Bill Payment/i })[0]);
  const sidebarSelect = screen.getByRole('complementary').querySelector('select');
  fireEvent.change(sidebarSelect, { target: { value: 'Bhavanipuram' } });
  expect(screen.getByText(/Bhavanipuram Credit Bill Payment & Rolling Ledger/i)).toBeInTheDocument();

  // Simulate full browser reload (unmount + remount <App />)
  unmount();
  render(<App />);

  // Should remain on Bhavanipuram Bills Management, NOT redirect to Welcome Back login
  expect(screen.queryByText(/Welcome Back/i)).not.toBeInTheDocument();
  expect(screen.getByText(/Bhavanipuram Credit Bill Payment & Rolling Ledger/i)).toBeInTheDocument();

  // Clicking Sign Out clears saved session and returns to Login
  fireEvent.click(screen.getByRole('button', { name: /Sign Out/i }));
  expect(screen.getByText(/Welcome Back/i)).toBeInTheDocument();
  expect(window.localStorage.getItem('fastcash_auth_session')).toBeNull();

  postSpy.mockRestore();
});

test('TransactionsTable strictly limits phone to 10 digits and waits for Customer Charges (%) before showing Customer Amount', () => {
  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

  // 1. Entering 11+ digits strictly truncates at 10 digits
  const phoneInput = screen.getByPlaceholderText(/10 digits/i);
  fireEvent.change(phoneInput, { target: { value: '987654321098' } });
  expect(phoneInput.value).toBe('9876543210');
  expect(phoneInput).toHaveAttribute('maxLength', '10');

  // 2. Entering Principal Amount alone keeps Customer Amount empty until Customer Charges (%) is filled
  const principalInput = screen.getByPlaceholderText(/e\.g\. 99999/i);
  const custAmountInput = screen.getByPlaceholderText(/Enter Customer Charges %/i);
  fireEvent.change(principalInput, { target: { value: '10000' } });
  expect(custAmountInput.value).toBe('');

  // 3. Now enter Customer Charges = 2.5 -> Customer Amount displays ₹ 9750.00
  const custRateInput = screen.getByPlaceholderText(/e\.g\. 1\.50/i);
  fireEvent.change(custRateInput, { target: { value: '2.5' } });
  expect(screen.getByDisplayValue('₹ 9750.00')).toBeInTheDocument();
});

test('Session expires after 1 hour and redirects back to Login on reload', () => {
  const expiredTime = Date.now() - 1000;
  window.localStorage.setItem(
    'fastcash_auth_session',
    JSON.stringify({
      isAuthenticated: true,
      userRole: 'admin',
      currentUser: 'Administrator',
      currentTab: 'billing',
      currentSheet: 'Vijayawada',
      expiresAt: expiredTime,
    })
  );

  render(<App />);
  expect(screen.getByText(/Welcome Back/i)).toBeInTheDocument();
  expect(window.localStorage.getItem('fastcash_auth_session')).toBeNull();
});

test('CardToCardPayment page renders, enforces 10-digit mobile, and calculates net transfer after Customer Charges %', () => {
  const CardToCardPayment = require('./components/CardToCardPayment').default;
  const Sidebar = require('./components/Sidebar').default;

  const { unmount } = render(
    <Sidebar
      role="staff"
      user="nithin"
      currentTab="card-to-card"
      setCurrentTab={jest.fn()}
      currentSheet="Vijayawada"
      setCurrentSheet={jest.fn()}
      onLogout={jest.fn()}
    />
  );
  expect(screen.getByText('Credit Swipe')).toBeInTheDocument();
  expect(screen.getByText('Pending Transactions')).toBeInTheDocument();
  expect(screen.queryByText('Credit Bill Payment')).not.toBeInTheDocument();
  expect(screen.getByText('Card to Card Payment')).toBeInTheDocument();
  unmount();

  render(
    <CardToCardPayment
      cardToCardPayments={[]}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="nithin"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Card to Card Payment/i }));
  const phoneInput = screen.getByPlaceholderText(/e\.g\. 9876543210/i);
  fireEvent.change(phoneInput, { target: { value: '91234567899' } });
  expect(phoneInput.value).toBe('9123456789');

  const principalInput = screen.getByPlaceholderText(/e\.g\. 50000/i);
  const payoutInput = screen.getByPlaceholderText(/Enter Customer Charges %/i);
  fireEvent.change(principalInput, { target: { value: '50000' } });
  expect(payoutInput.value).toBe('');

  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 2\.50/i), { target: { value: '2.5' } });
  expect(screen.getByDisplayValue('₹ 48750.00')).toBeInTheDocument();
});

test('Payment Method is placed below Customer Amount and supports Split Payout + Pay Pending + Wallet Deduction', async () => {
  const axios = require('axios');
  const API = require('./api').default;
  const GatewayWalletProfitGrid = require('./components/GatewayWalletProfitGrid');
  const { computeGatewayWalletProfits } = GatewayWalletProfitGrid;
  const computed = computeGatewayWalletProfits({
    transactions: [
      {
        id: 501,
        payment_mode: 'BANKPAY',
        profit_made: 100,
        date: new Date().toISOString().split('T')[0],
        payout_splits: [{ gateway: 'BANKPAY', payment_method: 'IMPS', amount: 30000 }],
      },
    ],
  });
  const bpWallet = computed.find((w) => w.gateway === 'BANKPAY');
  expect(bpWallet.paidOut).toBe(30000);
  expect(bpWallet.totalBalance).toBe(-29900);

  const pendingRowTx = {
    id: 501,
    date: new Date().toISOString().split('T')[0],
    client_name: 'Manohar',
    customer_name: 'Ravi',
    amount: '50000.00',
    source_id: '50000.00',
    payment_mode: 'BANKPAY',
    rate: '0.00',
    payout_splits: [{ gateway: 'BANKPAY', payment_method: 'IMPS', amount: 30000 }],
    total_customer_paid: '30000.00',
    pending_customer_payout: '20000.00',
  };

  const { container } = render(
    <TransactionsTable
      transactions={[pendingRowTx]}
      currentSheet="Vijayawada"
      role="staff"
      currentUser="Manohar"
      reloadData={jest.fn()}
    />
  );

  // Zero "Profit" wording inside Wallet Balance Grid
  const walletGrid = screen.getByTestId('gateway-wallet-balance-grid');
  expect(walletGrid.textContent).not.toMatch(/profit/i);
  expect(screen.getByRole('button', { name: /\+ Add Wallet Money/i })).toBeInTheDocument();

  // Table row shows Pending: ₹20,000.00 and Pay Pending button
  expect(screen.getByText(/Pending: ₹20,000\.00/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Pay Pending/i }));
  expect(screen.getByText(/Pay Pending Money to Customer/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Pending Amount Sending Now/i).value).toBe('20,000.00');
  fireEvent.click(screen.getAllByRole('button', { name: /Cancel/i })[0]);

  // Open + New Swipe Entry: Step 2 Customer Payout is gated until Save is clicked
  const getApiSpy = jest.spyOn(API, 'get').mockResolvedValue({ data: { wallets: [] } });
  const getAxiosSpy = jest.spyOn(axios, 'get').mockResolvedValue({ data: { found: false } });
  const postAxiosSpy = jest.spyOn(axios, 'post').mockResolvedValue({
    data: { id: 502, payment_mode: 'BANKPAY', settled_wallet_amount: '50000.00' },
  });

  try {
    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    expect(container.querySelector('#swipePaymentMethodInput')).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/10 digits/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 4567/i), { target: { value: '4567' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Rajesh Kumar/i), { target: { value: 'Ravi' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '50000' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 1\.50/i), { target: { value: '0' } });

    // Click Save first -> adds amount to wallet and unlocks Step 2 (How Are You Paying the Customer?)
    fireEvent.click(screen.getByTestId('save-swipe-to-wallet-btn'));
    await waitFor(() => expect(postAxiosSpy).toHaveBeenCalledTimes(1));

    const custAmtEl = screen.getByPlaceholderText(/Enter Customer Charges %/i);
    const paymentMethodEl = await waitFor(() => {
      const el = container.querySelector('#swipePaymentMethodInput');
      expect(el).toBeInTheDocument();
      return el;
    });
    const orderMask = custAmtEl.compareDocumentPosition(paymentMethodEl);
    expect(orderMask & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Switch to Pay in Parts & pay ₹30,000
    fireEvent.click(screen.getByRole('button', { name: /Pay in Parts \/ Pending/i }));
    fireEvent.change(screen.getByLabelText(/Part Payout Website/i), { target: { value: 'BANKPAY' } });
    fireEvent.change(screen.getByLabelText(/Part Payout Amount/i), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Payment/i }));
    expect(screen.getByText(/Sent ₹30,000 from BANKPAY/i)).toBeInTheDocument();
    expect(screen.getByText(/₹20,000\.00 will stay as "Pending to Pay"/i)).toBeInTheDocument();
  } finally {
    getApiSpy.mockRestore();
    getAxiosSpy.mockRestore();
    postAxiosSpy.mockRestore();
  }
});

test('Credit Bill Payment computes ₹2,725 customer charges for Employee, moves Section 4 down, and Debts page merges same customer multi-date debts', () => {
  const Sidebar = require('./components/Sidebar').default;
  const DebtsManager = require('./components/DebtsManager').default;

  // 1. Sidebar includes Debts tab for Staff
  const { unmount } = render(
    <Sidebar
      role="staff"
      user="G SANDEEP"
      currentTab="debts"
      setCurrentTab={jest.fn()}
      currentSheet="Vijayawada"
      setCurrentSheet={jest.fn()}
      onLogout={jest.fn()}
    />
  );
  expect(screen.getByText('Debts')).toBeInTheDocument();
  unmount();

  // 2. Credit Bill Payment Edit modal for Staff shows ₹1,225 + ₹1,500 = ₹2,725, Cash/Central QR/Debts options, and Section 4 at bottom
  const billingTodayStr = new Date().toISOString().split('T')[0];
  const sampleBill = {
    id: 88,
    branch: 'Vijayawada',
    date: billingTodayStr,
    employee_name: 'G SANDEEP',
    customer_name: 'PRANITH',
    customer_phone: '9346097375',
    total_bill_amount: '100000.00',
    total_paid_amount: '100000.00',
    pending_amount: '0.00',
    bill_splits: [{ id: 1, amount: 100000, gateway: 'DIGISEVA', date: billingTodayStr }],
    swipe_splits: [
      { id: 10, amount: 50000, gateway: 'BANKPAY', sub_gateway: 'PG 33', payment_method: 'IMPS', cust_rate: 2.45 },
      { id: 11, amount: 50000, gateway: 'FINKEDA', sub_gateway: 'GOLD', payment_method: 'IMPS', cust_rate: 3.0 },
    ],
    cc_bank: 'ICICI',
    card_type: 'VISA',
    cc_variant: 'Pulse',
    cc_last_4: '4567',
    charges_payment_mode: 'DEBTS',
    remarks: 'COMPLETED',
  };

  const { unmount: unmountBill } = render(
    <BillingManager
      billingTransactions={[sampleBill]}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      currentUser="G SANDEEP"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));
  expect(screen.getByText(/Take From Customer: ₹2,725\.00/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Total Charges/i).value).toBe('2725.00');
  expect(screen.getByRole('button', { name: /💵 Cash/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /📱 Central QR/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /📝 Debts/i })).toBeInTheDocument();
  expect(screen.getByText(/3\. Customer Charges to Collect & Payment Status/i)).toBeInTheDocument();
  expect(screen.queryByText(/How Are You Paying the Customer\?/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/4\. Customer & Card Reference Information/i)).not.toBeInTheDocument();
  unmountBill();

  // 3. DebtsManager combines two different-date DEBTS bills (5k + 2k = 7k) for same customer & locks Staff Name to login user
  render(
    <DebtsManager
      billingTransactions={[
        {
          id: 101,
          date: '2026-11-30',
          employee_name: 'G SANDEEP',
          customer_name: 'RAVI',
          customer_phone: '9876543210',
          cc_bank: 'HDFC',
          card_type: 'VISA',
          cc_last_4: '1234',
          total_customer_charges: '5000.00',
          charges_payment_mode: 'DEBTS',
        },
        {
          id: 102,
          date: '2026-12-01',
          employee_name: 'M SUPRIYA',
          customer_name: 'RAVI',
          customer_phone: '9876543210',
          cc_bank: 'ICICI',
          card_type: 'RUPAY',
          cc_last_4: '5678',
          total_customer_charges: '2000.00',
          charges_payment_mode: 'DEBTS',
        },
      ]}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="G SANDEEP"
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText(/1\. Pending Charges From Customers \(1\)/i)).toBeInTheDocument();
  expect(screen.getAllByText(/₹7,000\.00/).length).toBeGreaterThan(0);
  expect(screen.getByText(/2 Combined Bills/i)).toBeInTheDocument();
  expect(screen.getByText(/2\. Debt Payments Received History/i)).toBeInTheDocument();
  expect(screen.getByText(/3\. Receive Customized Debt Payment/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Staff Name \(Auto-Fetched from Login\)/i).value).toBe('G SANDEEP');
});

test('Auto-filled Card Last 4 Digits can be backspaced and changed to a second card for the same phone number without bouncing back', async () => {
  const axios = require('axios');
  const getSpy = jest.spyOn(axios, 'get').mockImplementation((url) => {
    if (String(url).includes('customer-lookup')) {
      return Promise.resolve({
        data: {
          found: true,
          previous_bills_count: 1,
          previous_swipes_count: 1,
          customer_name: 'Dummy',
          customer_phone: '9346097378',
          cc_bank: 'HDFC',
          card_type: 'RUPAY',
          cc_variant: 'Millennia',
          cc_last_4: '4567',
        },
      });
    }
    return Promise.resolve({ data: [] });
  });

  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="staff"
      currentUser="Pranith"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
  const phoneInput = screen.getByPlaceholderText(/10 digits/i);
  const last4Input = screen.getByPlaceholderText(/e\.g\. 4567/i);

  // Step 1: Enter existing phone -> auto-fills Card Last 4 = 4567
  fireEvent.change(phoneInput, { target: { value: '9346097378' } });
  await waitFor(() => expect(last4Input.value).toBe('4567'), { timeout: 1500 });

  // Step 2: Backspace Card Last 4 digit by digit (456 -> 45 -> 4 -> '') -> must stay empty even after 300ms lookup debounce
  fireEvent.change(last4Input, { target: { value: '456' } });
  fireEvent.change(last4Input, { target: { value: '45' } });
  fireEvent.change(last4Input, { target: { value: '4' } });
  fireEvent.change(last4Input, { target: { value: '' } });
  await new Promise((r) => setTimeout(r, 400));
  expect(last4Input.value).toBe('');

  // Step 3: Enter customer's 2nd card (9988) -> must keep 9988 and Customer Name Dummy
  fireEvent.change(last4Input, { target: { value: '9988' } });
  await new Promise((r) => setTimeout(r, 400));
  expect(last4Input.value).toBe('9988');
  expect(screen.getByDisplayValue('Dummy')).toBeInTheDocument();

  // Step 4: Clicking "+ New Card" clears 9988 cleanly and does not revert to 4567
  fireEvent.click(screen.getByRole('button', { name: /\+ New Card/i }));
  await new Promise((r) => setTimeout(r, 400));
  expect(last4Input.value).toBe('');

  getSpy.mockRestore();
});

test('Registration page renders KYC uploads, supports New Card Entry, and blocks duplicate last 4 digits or duplicate bank', () => {
  const Sidebar = require('./components/Sidebar').default;
  const RegistrationManager = require('./components/RegistrationManager').default;

  // 1. Sidebar displays Registration for Staff
  const { unmount } = render(
    <Sidebar
      role="staff"
      user="G SANDEEP"
      currentTab="registration"
      setCurrentTab={jest.fn()}
      currentSheet="Vijayawada"
      setCurrentSheet={jest.fn()}
      onLogout={jest.fn()}
    />
  );
  expect(screen.getByText('Registration')).toBeInTheDocument();
  unmount();

  // 2. Render RegistrationManager with an existing registered customer having HDFC [4567]
  render(
    <RegistrationManager
      initialRegistrations={[
        {
          id: 1,
          branch: 'Vijayawada',
          full_name: 'Suresh Babu',
          phone: '9123456780',
          aadhaar_document_url: '/media/kyc_documents/aadhaar/a.png',
          pan_document_url: '/media/kyc_documents/pan/p.pdf',
          registered_by: 'G SANDEEP',
          cards: [
            { id: 10, bank_name: 'HDFC', card_network: 'RUPAY', card_variant: 'Millennia', last_4_digits: '4567' },
          ],
        },
      ]}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="G SANDEEP"
      reloadData={jest.fn()}
    />
  );

  // Verify KYC file inputs and customer row are present
  expect(screen.getByLabelText(/Aadhaar Card Photo \/ Document/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/PAN Card Photo \/ Document/i)).toBeInTheDocument();
  expect(screen.getByText('Suresh Babu')).toBeInTheDocument();
  expect(screen.getByText(/HDFC • RUPAY \[4567\]/i)).toBeInTheDocument();

  // Switch to "New Card Entry (Existing Customer)" and search customer by 10-digit mobile input box (no customer dropdown)
  fireEvent.click(screen.getByRole('button', { name: /New Card Entry \(Existing Customer\)/i }));
  const searchMobileBox = screen.getByLabelText(/Search Customer Mobile Number/i);
  expect(screen.queryByLabelText(/Select Registered Customer/i)).not.toBeInTheDocument();
  fireEvent.change(searchMobileBox, { target: { value: '9123456780' } });
  expect(screen.getByText(/✓ Suresh Babu/i)).toBeInTheDocument();

  // Duplicate last 4 [4567] with SBI -> throws error
  fireEvent.change(screen.getByLabelText(/New Card Bank/i), { target: { value: 'SBI' } });
  fireEvent.change(screen.getByLabelText(/New Card Last 4 Digits/i), { target: { value: '4567' } });
  fireEvent.click(screen.getByRole('button', { name: /\+ Add New Card to Customer/i }));
  expect(screen.getByRole('alert')).toHaveTextContent(/already exists/i);
});

test('TransactionsTable Save Swipe adds net amount to Website Wallet once, locks Save button, and leaves remaining balance after customer payout', async () => {
  const axios = require('axios');
  const API = require('./api').default;
  const { computeGatewayWalletProfits } = require('./components/GatewayWalletProfitGrid');

  // 1. Unit verify net remaining balance when wallet_settled=true (1,00,000 - 2% = 98,000 credited, 97,000 paid out -> 1,000 left)
  const netRows = computeGatewayWalletProfits({
    transactions: [
      {
        id: 901,
        branch: 'Vijayawada',
        payment_mode: 'FINKEDA',
        sub_gateway: 'GOLD',
        amount: '100000.00',
        profit_made: '1000.00',
        wallet_settled: true,
        settled_wallet_amount: '98000.00',
        payout_splits: [{ gateway: 'FINKEDA', payment_method: 'IMPS', amount: 97000 }],
      },
    ],
    billingTransactions: [],
    platformCharges: [{ name: 'FINKEDA', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'GOLD', charge_percent: 2.0 }] }],
  });
  const finkedaSummary = netRows.find((w) => w.gateway === 'FINKEDA');
  expect(finkedaSummary.totalBalance).toBe(1000);

  // 2. UI flow verify one-time Save Swipe to Wallet button + locked repeat click + PATCH on final submit
  const getApiSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (url.includes('gateway-wallets')) {
      return Promise.resolve({
        data: {
          branch: 'Vijayawada',
          total_balance: 98000,
          wallets: [
            { gateway: 'FINKEDA', wallet_title: 'FINKEDA Wallet', total_balance: 98000 },
          ],
        },
      });
    }
    return Promise.resolve({ data: {} });
  });
  const getAxiosSpy = jest.spyOn(axios, 'get').mockResolvedValue({ data: { found: false } });
  const postAxiosSpy = jest.spyOn(axios, 'post').mockResolvedValue({
    data: {
      id: 901,
      branch: 'Vijayawada',
      payment_mode: 'FINKEDA',
      sub_gateway: 'GOLD',
      amount: '100000.00',
      rate: '3.00',
      customer_amount: '97000.00',
      wallet_settled: true,
      settled_wallet_amount: '98000.00',
      payout_splits: [],
    },
  });
  const patchAxiosSpy = jest.spyOn(axios, 'patch').mockResolvedValue({
    data: {
      id: 901,
      wallet_settled: true,
      settled_wallet_amount: '98000.00',
      payout_splits: [{ gateway: 'FINKEDA', payment_method: 'IMPS', amount: 97000 }],
    },
  });

  try {
    const reloadMock = jest.fn();
    render(
      <TransactionsTable
        transactions={[]}
        billingTransactions={[]}
        currentSheet="Vijayawada"
        role="staff"
        currentUser="G SANDEEP"
        platformCharges={[
          { name: 'FINKEDA', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'GOLD', charge_percent: 2.0 }] },
        ]}
        reloadData={reloadMock}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));

    fireEvent.change(screen.getByPlaceholderText(/10 digits/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 4567/i), { target: { value: '1234' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Rajesh Kumar/i), { target: { value: 'Rajesh' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '100000' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 1\.50/i), { target: { value: '3' } });

    expect(screen.getByDisplayValue('₹ 97000.00')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Gateway/i), { target: { value: 'FINKEDA' } });
    fireEvent.change(screen.getByLabelText(/^Sub-Gateway/i), { target: { value: 'GOLD' } });

    // Step 1 green card must be removed, Customer Payout & Confirm must stay locked until Save is clicked
    expect(screen.queryByText(/Step 1: Swipe Card & Add Net Amount to Website Wallet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/How Are You Paying the Customer/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm Payout & Finish/i })).toBeDisabled();

    const saveWalletBtn = screen.getByTestId('save-swipe-to-wallet-btn');
    expect(saveWalletBtn).toBeEnabled();
    expect(saveWalletBtn).toHaveTextContent(/^Save$/i);

    // Click Save once -> POSTs with wallet_settled: true, payout_splits: []
    fireEvent.click(saveWalletBtn);
    await waitFor(() => expect(postAxiosSpy).toHaveBeenCalledTimes(1));

    const [, postPayload] = postAxiosSpy.mock.calls[0];
    expect(postPayload.wallet_settled).toBe(true);
    expect(postPayload.payout_splits).toEqual([]);
    expect(postPayload.payment_mode).toBe('FINKEDA');
    expect(postPayload.sub_gateway).toBe('GOLD');

    // Save button becomes permanently disabled & cannot credit a second time, and Step 2 unlocks
    await waitFor(() => expect(screen.getByTestId('save-swipe-to-wallet-btn')).toBeDisabled());
    expect(screen.getByTestId('save-swipe-to-wallet-btn')).toHaveTextContent(/Saved/i);
    fireEvent.click(screen.getByTestId('save-swipe-to-wallet-btn'));
    expect(postAxiosSpy).toHaveBeenCalledTimes(1);

    // Live wallet selector below unlocks & reflects 98,000 credited from FINKEDA Gold
    await waitFor(() => {
      const walletSelect = screen.getByLabelText(/Send Money From Website Wallet/i);
      expect(walletSelect.textContent).toContain('98,000');
    });
    expect(screen.getByRole('button', { name: /Confirm Payout & Finish/i })).toBeEnabled();

    // Final submit updates existing saved transaction 901 via PATCH instead of duplicating POST
    fireEvent.click(screen.getByRole('button', { name: /Confirm Payout & Finish/i }));
    await waitFor(() => expect(patchAxiosSpy).toHaveBeenCalledTimes(1));

    const [patchUrl, patchPayload] = patchAxiosSpy.mock.calls[0];
    expect(patchUrl).toMatch(/\/api\/transactions\/901\/$/);
    expect(patchPayload.payout_splits).toEqual([
      expect.objectContaining({ gateway: 'FINKEDA', amount: 97000 }),
    ]);
    expect(postAxiosSpy).toHaveBeenCalledTimes(1);
  } finally {
    getApiSpy.mockRestore();
    getAxiosSpy.mockRestore();
    postAxiosSpy.mockRestore();
    patchAxiosSpy.mockRestore();
  }
});

test('TransactionsTable supports Partial Swipe on the same card across multiple Website Wallets', async () => {
  const axios = require('axios');
  const API = require('./api').default;
  const { computeGatewayWalletProfits } = require('./components/GatewayWalletProfitGrid');

  // 1. Unit verify computeGatewayWalletProfits credits each swipe_split to its own Website Wallet
  const walletRows = computeGatewayWalletProfits({
    transactions: [
      {
        id: 905,
        branch: 'Vijayawada',
        payment_mode: 'FINKEDA',
        amount: '70000.00',
        wallet_settled: true,
        settled_wallet_amount: '68600.00',
        swipe_splits: [
          { id: 1, gateway: 'FINKEDA', sub_gateway: 'GOLD', amount: 30000, settled_amount: 29400 },
          { id: 2, gateway: 'N1 PAY', sub_gateway: 'N TRAVEL', amount: 40000, settled_amount: 39200 },
        ],
        payout_splits: [],
      },
    ],
    billingTransactions: [],
    platformCharges: [
      { name: 'FINKEDA', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'GOLD', charge_percent: 2.0 }] },
      { name: 'N1 PAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'N TRAVEL', charge_percent: 2.0 }] },
    ],
  });
  expect(walletRows.find((w) => w.gateway === 'FINKEDA').totalBalance).toBe(29400);
  expect(walletRows.find((w) => w.gateway === 'N1 PAY').totalBalance).toBe(39200);

  // 2. UI flow verify "+ Add Swipe" modal adds remaining 40k part to N1 PAY on an existing partial swipe
  const todayStr = new Date().toISOString().split('T')[0];
  const partialTx = {
    id: 905,
    date: todayStr,
    branch: 'Vijayawada',
    client_name: 'G SANDEEP',
    customer_name: 'Kiran',
    last_4_digits: '4567',
    payment_mode: 'FINKEDA',
    sub_gateway: 'GOLD',
    amount: '70000.00',
    rate: '3.00',
    wallet_settled: true,
    settled_wallet_amount: '29400.00',
    swipe_splits: [
      { id: 1, gateway: 'FINKEDA', sub_gateway: 'GOLD', amount: 30000, settled_amount: 29400, date: todayStr },
    ],
    payout_splits: [],
  };

  const getApiSpy = jest.spyOn(API, 'get').mockResolvedValue({
    data: {
      branch: 'Vijayawada',
      total_balance: 68600,
      wallets: [
        { gateway: 'FINKEDA', wallet_title: 'FINKEDA Wallet', total_balance: 29400 },
        { gateway: 'N1 PAY', wallet_title: 'N1 PAY Wallet', total_balance: 39200 },
      ],
    },
  });
  const patchAxiosSpy = jest.spyOn(axios, 'patch').mockResolvedValue({
    data: {
      id: 905,
      wallet_settled: true,
      settled_wallet_amount: '68600.00',
      swipe_splits: [
        { id: 1, gateway: 'FINKEDA', sub_gateway: 'GOLD', amount: 30000, settled_amount: 29400 },
        { id: 2, gateway: 'N1 PAY', sub_gateway: 'N TRAVEL', amount: 40000, settled_amount: 39200 },
      ],
      payout_splits: [],
    },
  });

  try {
    render(
      <TransactionsTable
        transactions={[partialTx]}
        billingTransactions={[]}
        currentSheet="Vijayawada"
        role="staff"
        currentUser="G SANDEEP"
        platformCharges={[
          { name: 'FINKEDA', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'GOLD', charge_percent: 2.0 }] },
          { name: 'N1 PAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'N TRAVEL', charge_percent: 2.0 }] },
        ]}
        reloadData={jest.fn()}
      />
    );

    // New Swipe Entry has NO "Partial Swipe (Same Card)" card, only Save button
    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    expect(screen.queryByRole('button', { name: /Partial Swipe \(Same Card\)/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('save-swipe-to-wallet-btn')).toHaveTextContent(/^Save$/i);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    // Existing partial swipe row still supports "+ Add Swipe" for remaining 40k
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Swipe/i }));
    fireEvent.change(screen.getByLabelText(/Swipe More Gateway/i), { target: { value: 'N1 PAY' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Swipe & Credit Wallet/i }));

    await waitFor(() => expect(patchAxiosSpy).toHaveBeenCalledTimes(1));
    const [patchUrl, patchPayload] = patchAxiosSpy.mock.calls[0];
    expect(patchUrl).toMatch(/\/api\/transactions\/905\/$/);
    expect(patchPayload.swipe_splits).toHaveLength(2);
    expect(patchPayload.swipe_splits[1]).toEqual(
      expect.objectContaining({ gateway: 'N1 PAY', amount: 40000 })
    );
  } finally {
    getApiSpy.mockRestore();
    patchAxiosSpy.mockRestore();
  }
});

test('Requirement 1: Logged-in person sees only their own transactions on that day (Lakshmi sees only Lakshmi)', () => {
  const todayStr = getLocalTodayStr();
  const mixedTransactions = [
    {
      id: 1,
      date: todayStr,
      branch: 'Vijayawada',
      client_name: 'Lakshmi',
      customer_name: 'Lakshmi Customer',
      amount: '25000.00',
    },
    {
      id: 2,
      date: todayStr,
      branch: 'Vijayawada',
      client_name: 'Manohar',
      customer_name: 'Manohar Customer',
      amount: '40000.00',
    },
  ];

  render(
    <TransactionsTable
      transactions={mixedTransactions}
      currentSheet="Vijayawada"
      role="staff"
      currentUser="Lakshmi"
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText('Lakshmi Customer')).toBeInTheDocument();
  expect(screen.queryByText('Manohar Customer')).not.toBeInTheDocument();
});

test('Requirement 2: Staff blocked from Credit Bill Payment by default and Admin has toggle button in Employee Management', async () => {
  const ClientsManager = require('./components/ClientsManager').default;
  const patchSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { id: 12, can_access_billing: true } });

  // 1. Staff without access sees Restricted Access on BillingManager
  const { unmount } = render(
    <BillingManager
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="Lakshmi"
      canAccessBilling={false}
      reloadData={jest.fn()}
    />
  );
  expect(screen.getByText(/Credit Bill Payment Access Restricted/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /\+ New Credit Card Bill Payment/i })).not.toBeInTheDocument();
  unmount();

  // 2. Admin sees Credit Bill Payment toggle button on Staff cards in ClientsManager
  render(
    <ClientsManager
      directory={[
        { id: 12, name: 'Lakshmi', username: 'lakshmi', branch: 'Vijayawada', category: 'Staff', monthly_salary: 15000, is_active: true, can_access_billing: false },
      ]}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );
  const toggleBtn = screen.getByTestId('billing-access-toggle-12');
  expect(toggleBtn).toHaveTextContent(/Bill Access: OFF/i);
  fireEvent.click(toggleBtn);

  await waitFor(() => {
    expect(patchSpy).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/directory/12/',
      { can_access_billing: true }
    );
  });
  patchSpy.mockRestore();
});

test('Requirement 3 & 4: CardToCard shares Swipe wallet with exact formula and supports Edit for both Swipe and CardToCard', async () => {
  const CardToCardPayment = require('./components/CardToCardPayment').default;
  const { computeGatewayWalletProfits } = require('./components/GatewayWalletProfitGrid');
  const todayStr = getLocalTodayStr();

  // Verify shared wallet computation: Swipe + C2C both contribute (Principal - our_charges) - (Principal - cust_charges)
  const sharedWallets = computeGatewayWalletProfits({
    walletScope: 'SWIPE',
    transactions: [
      {
        id: 1,
        date: todayStr,
        payment_mode: 'N1 PAY',
        amount: '100000.00',
        rate: '3.00',
        original_charges: '2.00',
        wallet_settled: true,
        settled_wallet_amount: '98000.00',
        payout_splits: [{ gateway: 'N1 PAY', payment_method: 'IMPS', amount: 97000 }],
      },
    ],
    cardToCardPayments: [
      {
        id: 2,
        date: todayStr,
        gateway: 'N1 PAY',
        payout_gateway: 'N1 PAY',
        principal_amount: '50000.00',
        customer_charge_rate: '3.00',
        our_charge_rate: '2.00',
        platform_charge: '0.00',
        wallet_settled: true,
        settled_wallet_amount: '49000.00',
        customer_payout_amount: '48500.00',
      },
    ],
    billingTransactions: [
      {
        id: 3,
        date: todayStr,
        total_bill_amount: '50000.00',
        bill_splits: [{ gateway: 'N1 PAY', amount: 50000 }],
        swipe_splits: [{ gateway: 'N1 PAY', amount: 50000, orig_rate: 2.0, pg_charges: 1000 }],
      },
    ],
  });

  const n1Swipe = sharedWallets.find((w) => w.gateway === 'N1 PAY');
  expect(n1Swipe.totalBalance).toBe(1500); // 1000 from Swipe + 500 from C2C; Billing is completely separate!

  // 1. Test Edit on Credit Swipe (TransactionsTable)
  const patchAxiosSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { id: 1 } });
  const { unmount } = render(
    <TransactionsTable
      transactions={[
        {
          id: 1,
          date: todayStr,
          branch: 'Vijayawada',
          client_name: 'Lakshmi',
          customer_name: 'Ravi',
          title: 'Vijayawada - Lakshmi - Ravi (9876543210)',
          amount: '10000.00',
          rate: '3.00',
          original_charges: '2.00',
          payment_mode: 'N1 PAY',
          last_4_digits: '1234',
          is_verified: true,
        },
      ]}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /Edit/i }));
  expect(screen.getByText(/Edit Swipe Entry #1/i)).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '20000' } });
  fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

  await waitFor(() => expect(patchAxiosSpy).toHaveBeenCalledTimes(1));
  expect(patchAxiosSpy.mock.calls[0][0]).toMatch(/\/api\/transactions\/1\/$/);
  expect(patchAxiosSpy.mock.calls[0][1].amount).toBe(20000);
  unmount();
  patchAxiosSpy.mockRestore();

  // 2. Test Edit + Wallet Grid on CardToCardPayment
  const API = require('./api').default;
  const patchApiSpy = jest.spyOn(API, 'patch').mockResolvedValue({ data: { id: 22 } });
  render(
    <CardToCardPayment
      cardToCardPayments={[
        {
          id: 22,
          date: todayStr,
          branch: 'Vijayawada',
          staff_name: 'Lakshmi',
          customer_name: 'Suresh',
          customer_phone: '9876543210',
          source_card_bank: 'HDFC',
          source_card_network: 'RUPAY',
          source_card_last4: '1111',
          target_card_bank: 'ICICI',
          target_card_network: 'VISA',
          target_card_last4: '2222',
          gateway: 'N1 PAY',
          payout_gateway: 'N1 PAY',
          principal_amount: '50000.00',
          customer_charge_rate: '3.00',
          customer_payout_amount: '48500.00',
          our_charge_rate: '2.00',
          profit_made: '500.00',
        },
      ]}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByTestId('gateway-wallet-balance-grid')).toHaveTextContent(/Swipe \+ Card to Card/i);
  fireEvent.click(screen.getByRole('button', { name: /Edit/i }));
  expect(screen.getByText(/Edit Card to Card Payment #22/i)).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 50000/i), { target: { value: '60000' } });
  fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

  await waitFor(() => expect(patchApiSpy).toHaveBeenCalledTimes(1));
  expect(patchApiSpy.mock.calls[0][0]).toBe('card-to-card/22/');
  expect(patchApiSpy.mock.calls[0][1].principal_amount).toBe(60000);
  patchApiSpy.mockRestore();
});

test('Requirement 5: EmployeeDetails includes Card-to-Card transactions in employee totals and career table', async () => {
  const getSpy = jest.spyOn(axios, 'get').mockResolvedValue({ data: [] });

  render(
    <EmployeeDetails
      directory={[
        { id: 1, name: 'Lakshmi', username: 'lakshmi', branch: 'Vijayawada', category: 'Staff', is_active: true },
      ]}
      transactions={[
        { id: 1, date: '2026-12-01', branch: 'Vijayawada', client_name: 'Lakshmi', customer_name: 'Cust 1', amount: '10000.00', profit_made: '100.00' },
      ]}
      billingTransactions={[
        { id: 2, date: '2026-12-01', branch: 'Vijayawada', employee_name: 'Lakshmi', customer_name: 'Cust 2', total_bill_amount: '20000.00', total_swipe_amount: '20000.00', total_profit: '200.00' },
      ]}
      cardToCardPayments={[
        { id: 3, date: '2026-12-01', branch: 'Vijayawada', staff_name: 'Lakshmi', customer_name: 'Cust 3', source_card_bank: 'HDFC', source_card_last4: '1111', target_card_bank: 'ICICI', target_card_last4: '2222', gateway: 'N1 PAY', principal_amount: '30000.00', customer_charge_rate: '3.00', our_charge_rate: '2.00', profit_made: '300.00' },
      ]}
      activeBranch="Vijayawada"
      role="admin"
      currentUser="Administrator"
    />
  );

  expect(screen.getByText('3 Entries')).toBeInTheDocument();
  expect(screen.getByText(/1 Card Swipes • 1 Bills • 1 C2C/i)).toBeInTheDocument();
  expect(screen.getByText('₹60,000.00')).toBeInTheDocument();
  expect(screen.getByText('₹600.00')).toBeInTheDocument();
  expect(screen.getByText('Cust 3')).toBeInTheDocument();
  getSpy.mockRestore();
});

test('Requirement 6: Auto-saves swipe entry on power cut and resumes it from PendingTransactions page', () => {
  window.localStorage.clear();
  const PendingTransactions = require('./components/PendingTransactions').default;
  const { saveLocalPendingDraft, readLocalPendingDrafts } = require('./api');

  // 1. Simulate Lakshmi typing in New Swipe Entry before sudden power cut
  const { unmount } = render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="staff"
      currentUser="Lakshmi"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
  fireEvent.change(screen.getByPlaceholderText(/10 digits/i), { target: { value: '9876543210' } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. Rajesh Kumar/i), { target: { value: 'Power Cut Customer' } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '55000' } });

  // Verify draft was auto-saved to localStorage immediately
  const savedDrafts = readLocalPendingDrafts();
  expect(savedDrafts.length).toBe(1);
  expect(savedDrafts[0].customer_name).toBe('Power Cut Customer');
  expect(savedDrafts[0].amount).toBe(55000);
  unmount();

  // 2. After power returns, PendingTransactions lists the saved draft and clicking Resume opens Swipe modal prefilled
  const onResumeMock = jest.fn();
  const { unmount: unmountPending } = render(
    <PendingTransactions
      drafts={savedDrafts}
      transactions={[]}
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="Lakshmi"
      onResume={onResumeMock}
      onReload={jest.fn()}
    />
  );

  expect(screen.getByText('Power Cut Customer')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Resume Entry/i }));
  expect(onResumeMock).toHaveBeenCalledWith(
    expect.objectContaining({
      targetTab: 'transactions',
      draft: expect.objectContaining({ customer_name: 'Power Cut Customer' }),
    })
  );
  unmountPending();

  // 3. Passing resumeRequest back to TransactionsTable reopens the modal with all fields intact
  render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="staff"
      currentUser="Lakshmi"
      reloadData={jest.fn()}
      resumeRequest={{ targetTab: 'transactions', draft: savedDrafts[0] }}
      onClearResumeRequest={jest.fn()}
    />
  );
  expect(screen.getByDisplayValue('Power Cut Customer')).toBeInTheDocument();
  expect(screen.getByDisplayValue('55,000')).toBeInTheDocument();
  expect(screen.getByDisplayValue('9876543210')).toBeInTheDocument();
  window.localStorage.clear();
  saveLocalPendingDraft(null);
});

test('Wallet Flow: Save adds 98k before Customer Charges %, Payout deducts 97k leaving 1k for Swipe & C2C, plus existing rows', async () => {
  const API = require('./api').default;
  const CardToCardPayment = require('./components/CardToCardPayment').default;
  const { computeGatewayWalletProfits } = require('./components/GatewayWalletProfitGrid');

  // 1. Existing Swipe (wallet_settled=false) + Existing C2C (settled_wallet_amount=0) both compute 98k - 97k = 1k each (2k total), NOT Billing
  const existingBuckets = computeGatewayWalletProfits({
    transactions: [
      {
        id: 1,
        date: '2026-11-30',
        payment_mode: 'N1 PAY',
        amount: '100000.00',
        original_charges: '2.00',
        rate: '3.00',
        platform_charge: '0.00',
        profit_made: '1000.00',
        wallet_settled: false,
        payout_splits: [],
      },
    ],
    cardToCardPayments: [
      {
        id: 2,
        date: '2026-12-01',
        gateway: 'N1 PAY',
        payout_gateway: 'N1 PAY',
        principal_amount: '100000.00',
        our_charge_rate: '2.00',
        customer_charge_rate: '3.00',
        customer_payout_amount: '97000.00',
        settled_wallet_amount: '0.00',
        payout_splits: [],
      },
    ],
    walletScope: 'SWIPE',
  });
  const n1Existing = existingBuckets.find((w) => w.gateway === 'N1 PAY');
  expect(n1Existing.earnedBalance).toBe(196000);
  expect(n1Existing.paidOut).toBe(194000);
  expect(n1Existing.totalBalance).toBe(2000);

  // 2. Credit Swipe 2-step flow: click Save Swipe BEFORE entering Customer Charges % -> 98k credited -> enter 3% -> payout 97k
  const getApiSpy = jest.spyOn(API, 'get').mockResolvedValue({
    data: {
      branch: 'Vijayawada',
      wallets: [{ gateway: 'N1 PAY', wallet_title: 'N1 PAY Wallet', total_balance: 98000 }],
    },
  });
  const postApiSpy = jest.spyOn(API, 'post').mockResolvedValue({
    data: { id: 801, gateway: 'N1 PAY', settled_wallet_amount: '98000.00' },
  });
  const patchApiSpy = jest.spyOn(API, 'patch').mockResolvedValue({
    data: { id: 801, settled_wallet_amount: '98000.00', total_customer_paid: '97000.00' },
  });
  const getAxiosSpy = jest.spyOn(axios, 'get').mockResolvedValue({ data: { found: false } });
  const postAxiosSpy = jest.spyOn(axios, 'post').mockResolvedValue({
    data: { id: 701, payment_mode: 'N1 PAY', settled_wallet_amount: '98000.00' },
  });
  const patchAxiosSpy = jest.spyOn(axios, 'patch').mockResolvedValue({
    data: { id: 701, settled_wallet_amount: '98000.00' },
  });

  try {
    const { unmount } = render(
      <TransactionsTable
        transactions={[]}
        currentSheet="Vijayawada"
        role="staff"
        currentUser="Lakshmi"
        platformCharges={[
          { name: 'N1 PAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'N TRAVEL', charge_percent: 2.0 }] },
        ]}
        reloadData={jest.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    fireEvent.change(screen.getByPlaceholderText(/10 digits/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 4567/i), { target: { value: '1234' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Rajesh Kumar/i), { target: { value: 'Lakshmi Cust' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText(/^Gateway/i), { target: { value: 'N1 PAY' } });

    // Click Save Swipe BEFORE entering Customer Charges (%) -> adds 98k to N1 PAY Wallet
    fireEvent.click(screen.getByTestId('save-swipe-to-wallet-btn'));
    await waitFor(() => expect(postAxiosSpy).toHaveBeenCalledTimes(1));
    expect(postAxiosSpy.mock.calls[0][1].payout_splits).toEqual([]);

    // Customer Charges (%) remains editable -> enter 3% -> Customer Amount ₹ 97000.00 -> confirm payout 97k
    const custRateInput = screen.getByPlaceholderText(/e\.g\. 1\.50/i);
    expect(custRateInput).toBeEnabled();
    fireEvent.change(custRateInput, { target: { value: '3' } });
    expect(screen.getByDisplayValue('₹ 97000.00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Payout & Finish/i }));
    await waitFor(() => expect(patchAxiosSpy).toHaveBeenCalledTimes(1));
    expect(patchAxiosSpy.mock.calls[0][1].rate).toBe(3);
    expect(patchAxiosSpy.mock.calls[0][1].payout_splits).toEqual([
      expect.objectContaining({ gateway: 'N1 PAY', amount: 97000 }),
    ]);
    unmount();

    // 3. Card to Card 2-step flow: Step 1 Save -> credits 98k -> enter 3% + Target Card -> Confirm Payout & Finish deducts 97k
    render(
      <CardToCardPayment
        cardToCardPayments={[]}
        activeBranch="Vijayawada"
        role="staff"
        currentUser="Lakshmi"
        platformCharges={[
          { name: 'N1 PAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'N TRAVEL', charge_percent: 2.0 }] },
        ]}
        reloadData={jest.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /\+ New Card to Card Payment/i }));
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 9876543210/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. RAMESH KUMAR/i), { target: { value: 'C2C Cust' } });
    fireEvent.change(screen.getByLabelText(/Source Card Bank/i), { target: { value: 'HDFC' } });
    fireEvent.change(screen.getByPlaceholderText(/Source Last 4/i), { target: { value: '1111' } });
    fireEvent.change(screen.getByLabelText(/C2C Gateway/i), { target: { value: 'N1 PAY' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 50000/i), { target: { value: '100000' } });

    fireEvent.click(screen.getByTestId('c2c-save-swipe-btn'));
    await waitFor(() => {
      const c2cPosts = postApiSpy.mock.calls.filter(([u]) => u === 'card-to-card/');
      expect(c2cPosts).toHaveLength(1);
    });
    const [, c2cPostPayload] = postApiSpy.mock.calls.find(([u]) => u === 'card-to-card/');
    expect(c2cPostPayload.payout_splits).toEqual([]);
    await waitFor(() => expect(screen.getByTestId('c2c-save-swipe-btn')).toBeDisabled());

    fireEvent.change(screen.getByLabelText(/Target Card Bank/i), { target: { value: 'ICICI' } });
    fireEvent.change(screen.getByPlaceholderText(/Target Last 4/i), { target: { value: '2222' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 2\.50/i), { target: { value: '3' } });
    expect(screen.getByDisplayValue('₹ 97000.00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Payout & Finish/i }));
    await waitFor(() => expect(patchApiSpy).toHaveBeenCalledTimes(1));
    expect(patchApiSpy.mock.calls[0][0]).toBe('card-to-card/801/');
    expect(patchApiSpy.mock.calls[0][1].payout_splits).toEqual([
      expect.objectContaining({ gateway: 'N1 PAY', amount: 97000 }),
    ]);
  } finally {
    getApiSpy.mockRestore();
    postApiSpy.mockRestore();
    patchApiSpy.mockRestore();
    getAxiosSpy.mockRestore();
    postAxiosSpy.mockRestore();
    patchAxiosSpy.mockRestore();
  }
});

test('Bill Payment Wallet computes settled swipe amounts (98k) minus bill splits (100k) and displays live wallet balances', () => {
  const { computeGatewayWalletProfits } = require('./components/GatewayWalletProfitGrid');
  const todayStr = getLocalTodayStr();

  const billingBuckets = computeGatewayWalletProfits({
    billingTransactions: [
      {
        id: 101,
        date: todayStr,
        total_bill_amount: '100000.00',
        bill_splits: [{ id: 1, gateway: 'N1 PAY', amount: 100000 }],
        swipe_splits: [
          { id: 1, gateway: 'N1 PAY', amount: 100000, cust_rate: 3.0, profit: 1000, settled_amount: 98000 },
        ],
      },
      {
        id: 102,
        date: '2026-11-30',
        total_bill_amount: '50000.00',
        bill_splits: [{ id: 1, gateway: 'BANKPAY', amount: 50000 }],
        swipe_splits: [
          { id: 1, gateway: 'BANKPAY', amount: 50000, cust_rate: 3.0, profit: 500 },
        ],
      },
    ],
    walletScope: 'BILLING',
  });

  const n1Bill = billingBuckets.find((w) => w.gateway === 'N1 PAY');
  expect(n1Bill.paidOut).toBe(100000);
  expect(n1Bill.earnedBalance).toBe(98000);
  expect(n1Bill.totalBalance).toBe(-2000);

  const bpBill = billingBuckets.find((w) => w.gateway === 'BANKPAY');
  expect(bpBill.paidOut).toBe(50000);
  expect(bpBill.earnedBalance).toBe(49000);
  expect(bpBill.totalBalance).toBe(-1000);

  render(
    <BillingManager
      billingTransactions={[
        {
          id: 101,
          branch: 'Vijayawada',
          date: todayStr,
          employee_name: 'Kiran Lead',
          customer_name: 'Bill Wallet Cust',
          total_bill_amount: '100000.00',
          total_paid_amount: '0.00',
          pending_amount: '100000.00',
          bill_splits: [],
          swipe_splits: [
            { id: 1, gateway: 'BANKPAY', amount: 50000, cust_rate: 3.0, settled_amount: 49000 },
          ],
        },
      ]}
      activeBranch="Vijayawada"
      role="team_lead"
      currentUser="Kiran Lead"
      platformCharges={[{ name: 'BANKPAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'QR', charge_percent: 2.0 }] }]}
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));
  expect(screen.getByLabelText(/Pay Bill From Website Wallet/i).textContent).toContain('49,000');
  expect(screen.getByText(/Wallet \+₹49,000\.00/i)).toBeInTheDocument();
});

test('Customer lookup does not auto-fill mismatched customer or card details when only last 4 digits match', async () => {
  const axios = require('axios');
  const getSpy = jest.spyOn(axios, 'get').mockImplementation((url, config) => {
    if (String(url).includes('customer-lookup')) {
      const p = config?.params?.phone || '';
      const l4 = config?.params?.last_4 || '';
      if (p === '9876543212' && l4 === '1234') {
        return Promise.resolve({
          data: {
            found: true,
            previous_bills_count: 0,
            previous_swipes_count: 1,
            customer_name: 'PRANITH',
            customer_phone: '9876543212',
            cc_bank: 'AXIS',
            card_type: 'VISA',
            cc_variant: 'ACE',
            cc_last_4: '1234',
          },
        });
      }
      if (p === '9876543212' && l4 === '9988') {
        return Promise.resolve({
          data: {
            found: true,
            previous_bills_count: 0,
            previous_swipes_count: 1,
            customer_name: 'PRANITH',
            customer_phone: '9876543212',
            cc_bank: '',
            card_type: '',
            cc_variant: '',
            cc_last_4: '',
          },
        });
      }
      return Promise.resolve({
        data: {
          found: false,
          previous_bills_count: 0,
          previous_swipes_count: 0,
          customer_name: '',
          customer_phone: p,
          cc_bank: '',
          card_type: '',
          cc_variant: '',
          cc_last_4: '',
        },
      });
    }
    return Promise.resolve({ data: [] });
  });

  try {
    render(
      <TransactionsTable
        transactions={[]}
        currentSheet="Vijayawada"
        role="staff"
        currentUser="Pranith"
        reloadData={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    const phoneInput = screen.getByPlaceholderText(/10 digits/i);
    const last4Input = screen.getByPlaceholderText(/e\.g\. 4567/i);
    const nameInput = screen.getByPlaceholderText(/e\.g\. Rajesh Kumar/i);
    const variantInput = screen.getByPlaceholderText(/SIMPLESAVE/i);

    // 1. Different phone 1234657890 + existing last 4 (1234) -> must NOT fill PRANITH or ACE
    fireEvent.change(phoneInput, { target: { value: '1234657890' } });
    fireEvent.change(last4Input, { target: { value: '1234' } });
    await waitFor(() =>
      expect(screen.getByText(/New Customer — Instant swipe permitted/i)).toBeInTheDocument()
    );
    expect(nameInput.value).toBe('');
    expect(variantInput.value).toBe('');

    // 2. Matching phone 9876543212 + matching last 4 (1234) -> auto-fills PRANITH and ACE
    fireEvent.change(phoneInput, { target: { value: '9876543212' } });
    await waitFor(() => expect(nameInput.value).toBe('PRANITH'));
    expect(variantInput.value).toBe('ACE');

    // 3. Same phone 9876543212 + different last 4 (9988) -> clears ACE card variant so old card details don't stick
    fireEvent.change(last4Input, { target: { value: '9988' } });
    await waitFor(() => expect(variantInput.value).toBe(''));
    expect(nameInput.value).toBe('PRANITH');
  } finally {
    getSpy.mockRestore();
  }
});

test('BillingManager removes How Are You Paying section and provides Previous Page (Step 1) navigation from Edit Step 2', async () => {
  const axios = require('axios');
  const patchAxiosSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { id: 201 } });

  try {
    render(
      <BillingManager
        billingTransactions={[
          {
            id: 201,
            branch: 'Vijayawada',
            date: new Date().toISOString().split('T')[0],
            employee_name: 'Kiran Lead',
            customer_name: 'Ravi',
            customer_phone: '9876543210',
            cc_bank: 'HDFC',
            card_type: 'VISA',
            cc_variant: 'MILLENNIA',
            cc_last_4: '1234',
            remarks: 'CALL BACK',
            total_bill_amount: '100000.00',
            total_paid_amount: '50000.00',
            pending_amount: '50000.00',
            total_swipe_amount: '100000.00',
            bill_splits: [{ id: 1, gateway: 'BANKPAY', amount: 50000 }],
            swipe_splits: [{ id: 1, gateway: 'BANKPAY', amount: 100000, settled_amount: 98000 }],
          },
        ]}
        activeBranch="Vijayawada"
        role="team_lead"
        currentUser="Kiran Lead"
        platformCharges={[{ name: 'BANKPAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'QR', charge_percent: 2.0 }] }]}
        reloadData={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));

    // Customer payout section & Step 4 card reference section are both removed
    expect(screen.queryByText(/How Are You Paying the Customer\?/i)).not.toBeInTheDocument();
    expect(screen.getByText(/3\. Customer Charges to Collect & Payment Status/i)).toBeInTheDocument();
    expect(screen.queryByText(/4\. Customer & Card Reference Information/i)).not.toBeInTheDocument();

    // Click Previous / Back to Step 1 from Page 2
    fireEvent.click(screen.getByRole('button', { name: /Previous/i }));

    expect(screen.getByText(/Step 1 of 2/i)).toBeInTheDocument();
    const nextBtn = screen.getByRole('button', { name: /Next: Splits & Payment Tranches/i });
    expect(nextBtn).toBeInTheDocument();

    fireEvent.click(nextBtn);
    await waitFor(() => expect(patchAxiosSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Manage Billing & Rolling: Ravi/i)).toBeInTheDocument();
  } finally {
    patchAxiosSpy.mockRestore();
  }
});

test('TransactionsTable Bank Issuer beside Last 4 supports Add New Card clearing both and allows saving multiple cards from the same bank', async () => {
  const axios = require('axios');
  const getSpy = jest.spyOn(axios, 'get').mockImplementation((url, config) => {
    const u = String(url || '');
    if (u.includes('customer-lookup')) {
      const p = String(config?.params?.phone || '');
      const l4 = String(config?.params?.last_4 || '');
      if (p === '9052019786' && (!l4 || l4 === '0982')) {
        return Promise.resolve({
          data: {
            found: true,
            previous_bills_count: 0,
            previous_swipes_count: 1,
            customer_name: 'SYED MUZEEB',
            customer_phone: '9052019786',
            cc_bank: 'SBI',
            card_type: 'VISA',
            cc_variant: '',
            cc_last_4: '0982',
            cards: [{ last_4: '0982', bank: 'SBI', network: 'VISA', variant: '' }],
          },
        });
      }
      if (p === '9052019786' && l4 === '4567') {
        return Promise.resolve({
          data: {
            found: true,
            previous_bills_count: 0,
            previous_swipes_count: 1,
            customer_name: 'SYED MUZEEB',
            customer_phone: '9052019786',
            cc_bank: '',
            card_type: '',
            cc_variant: '',
            cc_last_4: '',
            cards: [{ last_4: '0982', bank: 'SBI', network: 'VISA', variant: '' }],
          },
        });
      }
    }
    return Promise.resolve({ data: [] });
  });
  const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: { id: 888, settled_wallet_amount: 19600 } });
  const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});

  try {
    render(
      <TransactionsTable
        transactions={[]}
        currentSheet="Vijayawada"
        role="staff"
        currentUser="Pranith"
        platformCharges={[{ name: 'BANKPAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'QR', charge_percent: 2.0 }] }]}
        reloadData={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    const phoneInput = screen.getByPlaceholderText(/10 digits/i);
    const last4Input = screen.getByPlaceholderText(/e\.g\. 4567/i);
    const bankSelect = screen.getByLabelText(/Bank Issuer/i);

    // 1. Entering phone auto-fills last 4 = 0982 and Bank Issuer = SBI
    fireEvent.change(phoneInput, { target: { value: '9052019786' } });
    await waitFor(() => expect(last4Input.value).toBe('0982'));
    expect(bankSelect.value).toBe('SBI');

    // 2. Selecting "+ Add New Card" from Bank Issuer dropdown clears both Last 4 Digits and Bank Issuer
    expect(screen.getByRole('option', { name: /\+ Add New Card/i })).toBeInTheDocument();
    fireEvent.change(bankSelect, { target: { value: '__ADD_NEW_CARD__' } });
    expect(last4Input.value).toBe('');
    expect(bankSelect.value).toBe('');

    // 3. Enter 2nd SBI card last 4 digits (4567) and select SBI -> NO danger error & saves cleanly
    fireEvent.change(last4Input, { target: { value: '4567' } });
    fireEvent.change(bankSelect, { target: { value: 'SBI' } });
    expect(screen.queryByText(/Only another bank should be selected for new last 4-digits/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '20000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(alertSpy).not.toHaveBeenCalled();
    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
  } finally {
    getSpy.mockRestore();
    postSpy.mockRestore();
    alertSpy.mockRestore();
  }
});

test('Single vs Multiple Swipes enforces limit, routes incomplete swipes to Pending in Multiple Swipes without power-cut text, and supports Cash vs Bank Transfer payout & Cash page & Sidebar role rules', async () => {
  const axios = require('axios');
  const API = require('./api').default;
  const Sidebar = require('./components/Sidebar').default;
  const PendingTransactions = require('./components/PendingTransactions').default;
  const CashManager = require('./components/CashManager').default;
  const todayStr = getLocalTodayStr();

  // 1. Sidebar: Cash visible to Staff/Lead/Admin; Expenses hidden for Staff & visible for Team Lead/Admin
  const { unmount: unmountStaffNav } = render(
    <Sidebar role="staff" user="Pranith" currentTab="transactions" setCurrentTab={jest.fn()} currentSheet="Vijayawada" onLogout={jest.fn()} />
  );
  expect(screen.getByText('Cash')).toBeInTheDocument();
  expect(screen.queryByText('Expenses')).not.toBeInTheDocument();
  unmountStaffNav();

  const { unmount: unmountLeadNav } = render(
    <Sidebar role="team_lead" user="Kiran" currentTab="expenses" setCurrentTab={jest.fn()} currentSheet="Vijayawada" onLogout={jest.fn()} />
  );
  expect(screen.getByText('Cash')).toBeInTheDocument();
  expect(screen.getByText('Expenses')).toBeInTheDocument();
  unmountLeadNav();

  // 2. PendingTransactions: shows unfinished Multiple Swipes under Pending in Multiple Swipes with NO power-cut words
  const partialMultiTx = {
    id: 701,
    date: todayStr,
    branch: 'Vijayawada',
    client_name: 'Pranith',
    customer_name: 'Karthik',
    last_4_digits: '5544',
    payment_mode: 'BANKPAY',
    amount: '200000.00',
    source_id: '194000.00',
    pending_customer_payout: '194000.00',
    swipe_splits: [
      { id: 1, gateway: 'BANKPAY', amount: 50000 },
      { id: 2, gateway: 'BANKPAY', amount: 50000 },
      { id: 3, gateway: 'BANKPAY', amount: 50000 },
    ],
  };
  const pendingPayoutTx = {
    id: 703,
    date: todayStr,
    branch: 'Vijayawada',
    client_name: 'Pranith',
    customer_name: 'Syed Muzeeb',
    last_4_digits: '5678',
    payment_mode: 'BANKPAY',
    amount: '100000.00',
    source_id: '97400.00',
    pending_customer_payout: '97400.00',
    swipe_splits: [],
  };
  const pendingResumeSpy = jest.fn();
  const { unmount: unmountPending } = render(
    <PendingTransactions
      drafts={[]}
      transactions={[partialMultiTx, pendingPayoutTx]}
      billingTransactions={[]}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="Pranith"
      onResume={pendingResumeSpy}
      onReload={jest.fn()}
    />
  );
  expect(screen.getAllByText(/Pending in Multiple Swipes/i).length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText(/Karthik \[5544\]/i)).toBeInTheDocument();
  expect(screen.getByText(/₹1,50,000\.00 \(3 splits\)/i)).toBeInTheDocument();
  expect(screen.queryByText(/power[- ]?cut/i)).not.toBeInTheDocument();

  const pendingEditBtns = screen.getAllByRole('button', { name: /Edit/i });
  expect(pendingEditBtns.length).toBe(2);
  fireEvent.click(pendingEditBtns[1]);
  expect(pendingResumeSpy).toHaveBeenCalledWith({
    targetTab: 'transactions',
    tx: pendingPayoutTx,
    action: 'edit',
  });
  unmountPending();

  // 3. TransactionsTable: Multiple Swipes limit guard + completing splits unlocks Payout without Customer Bank Account Details
  const getAxiosSpy = jest.spyOn(axios, 'get').mockResolvedValue({ data: { found: false } });
  const getApiSpy = jest.spyOn(API, 'get').mockImplementation((url, cfg) => {
    if (String(url).includes('gateway-wallets') && cfg?.params?.wallet_scope === 'CASH') {
      return Promise.resolve({
        data: {
          total_balance: 50000,
          added_inflow: 50000,
          bill_cash_inflow: 0,
          swipe_cash_debit: 0,
          recent_topups: [],
        },
      });
    }
    return Promise.resolve({ data: { wallets: [{ gateway: 'BANKPAY', total_balance: 196000 }] } });
  });
  const postAxiosSpy = jest.spyOn(axios, 'post').mockResolvedValue({
    data: { id: 702, settled_wallet_amount: 147000 },
  });
  const patchAxiosSpy = jest.spyOn(axios, 'patch').mockResolvedValue({
    data: { id: 702, settled_wallet_amount: 196000 },
  });
  const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});

  try {
    const { container, unmount: unmountTx } = render(
      <TransactionsTable
        transactions={[]}
        billingTransactions={[]}
        currentSheet="Vijayawada"
        role="staff"
        currentUser="Pranith"
        platformCharges={[{ name: 'BANKPAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'QR', charge_percent: 2.0 }] }]}
        reloadData={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    fireEvent.change(screen.getByPlaceholderText(/10 digits/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 4567/i), { target: { value: '5544' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Rajesh Kumar/i), { target: { value: 'Karthik' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '200000' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 1\.50/i), { target: { value: '3' } });

    // Switch to Multiple Swipes, verify limit guard > 2,00,000, add 1,50,000 & Save -> Payout remains locked
    fireEvent.click(screen.getByRole('button', { name: /Multiple Swipes/i }));
    const splitAmtInput = screen.getByLabelText(/Multiple Swipe Split Amount/i);
    fireEvent.change(splitAmtInput, { target: { value: '250000' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Split/i }));
    expect(screen.getByText(/cannot exceed Principal Amount/i)).toBeInTheDocument();

    fireEvent.change(splitAmtInput, { target: { value: '150000' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Split/i }));
    fireEvent.click(screen.getByTestId('save-swipe-to-wallet-btn'));

    await waitFor(() => expect(postAxiosSpy).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/Pending in Multiple Swipes/i)).toBeInTheDocument();
    expect(screen.queryByText(/How Are You Paying the Customer\?/i)).not.toBeInTheDocument();

    // Complete remaining 50,000 split & Update Splits -> Payout section unlocks without Customer Bank Account Details
    fireEvent.change(screen.getByLabelText(/Multiple Swipe Split Amount/i), { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Split/i }));
    fireEvent.click(screen.getByTestId('save-swipe-to-wallet-btn'));

    await waitFor(() => expect(patchAxiosSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/How Are You Paying the Customer\?/i)).toBeInTheDocument();
    expect(screen.getByText(/Customer Amount \(Auto\): ₹194000\.00/i)).toBeInTheDocument();

    // Customer Bank Account Details removed & Payment Method suggestions keep only BANK TRANSFER & CASH
    expect(screen.queryByText(/Customer Bank Account Details/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Account No\./i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/IFSC/i)).not.toBeInTheDocument();
    const datalistOpts = Array.from(container.querySelectorAll('#swipe-payment-method-options option')).map((o) => o.value);
    expect(datalistOpts).toEqual(['BANK TRANSFER', 'CASH']);

    fireEvent.click(screen.getByRole('button', { name: /Confirm Payout & Finish/i }));

    await waitFor(() => expect(patchAxiosSpy).toHaveBeenCalledTimes(2));
    expect(patchAxiosSpy.mock.calls[1][1].payout_splits[0]).toEqual(
      expect.objectContaining({
        gateway: 'BANKPAY',
        payment_method: 'BANK TRANSFER',
        amount: 194000,
      })
    );
    unmountTx();

    // 4. CashManager shows Cash Inflow, Swipe Cash Payout debit, and Bill Payment Cash charges
    render(
      <CashManager
        transactions={[
          {
            id: 801,
            date: todayStr,
            client_name: 'Pranith',
            customer_name: 'Cash Swipe Cust',
            last_4_digits: '8888',
            amount: '50000.00',
            payout_splits: [{ gateway: 'CASH', payment_method: 'CASH', amount: 48500, date: todayStr }],
          },
        ]}
        billingTransactions={[
          {
            id: 802,
            date: todayStr,
            employee_name: 'Pranith',
            customer_name: 'Cash Bill Cust',
            cc_last_4: '7777',
            total_bill_amount: '40000.00',
            total_customer_charges: '1000.00',
            charges_payment_mode: 'CASH',
          },
        ]}
        activeBranch="Vijayawada"
        role="admin"
        currentUser="Administrator"
        reloadData={jest.fn()}
      />
    );
    expect(screen.getByText(/CASH SWIPE CUST \[8888\]/i)).toBeInTheDocument();
    expect(screen.getByText(/CASH BILL CUST \[7777\]/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ Add Cash Inflow/i })).toBeInTheDocument();
  } finally {
    getAxiosSpy.mockRestore();
    getApiSpy.mockRestore();
    postAxiosSpy.mockRestore();
    patchAxiosSpy.mockRestore();
    alertSpy.mockRestore();
  }
});

test('BillingManager supports Swipe Without Charges vs Swipe With Charges (50k + 4% = 52,080) with auto-filled Step 3 Web Gateway and no Step 4', async () => {
  const axios = require('axios');
  const patchSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: {} });

  try {
    const sampleBill = [
      {
        id: 901,
        branch: 'Vijayawada',
        date: new Date().toISOString().split('T')[0],
        employee_name: 'NITHIN',
        customer_name: 'SURESH',
        customer_phone: '9876543210',
        total_bill_amount: '50000.00',
        total_paid_amount: '50000.00',
        pending_amount: '0.00',
        bill_status: 'COMPLETED',
        bill_splits: [{ id: 1, amount: 50000, gateway: 'BANKPAY', date: '2026-12-03' }],
        swipe_splits: [],
        cc_bank: 'HDFC',
        card_type: 'VISA',
        cc_variant: 'MILLENNIA',
        cc_last_4: '4321',
        remarks: 'PAID TODAY',
      },
    ];

    render(
      <BillingManager
        billingTransactions={sampleBill}
        activeBranch="Vijayawada"
        role="admin"
        reloadData={jest.fn()}
        directory={[{ id: 1, name: 'NITHIN', branch: 'Vijayawada' }]}
        platformCharges={[
          {
            id: 1,
            name: 'BANKPAY',
            charge_type: 'flat',
            charge_value: '0.00',
            sub_gateways: [{ name: 'QR', charge_percent: 2.0 }],
          },
        ]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));

    // Step 4 customer & card reference section is removed
    expect(screen.queryByText(/4\. Customer & Card Reference Information/i)).not.toBeInTheDocument();

    // Default is Swipe Without Charges: Step 3 shows Cash, Central QR, Debts
    expect(screen.getByRole('button', { name: /Swipe Without Charges/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Swipe With Charges/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /💵 Cash/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /📱 Central QR/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /📝 Debts/i })).toBeInTheDocument();

    // Switch to Swipe With Charges and set Cust Chrg (%) to 4
    fireEvent.click(screen.getByRole('button', { name: /Swipe With Charges/i }));
    const custRateInput = screen.getByPlaceholderText('2.00');
    fireEvent.change(custRateInput, { target: { value: '4' } });

    // Swipe Amount auto-fetches 50000 + 2000 + 80 = 52080.00 and max shows 52,080.00
    const swipeAmountInput = screen.getByPlaceholderText(/Auto ₹52080\.00/i);
    expect(swipeAmountInput).toHaveValue('52,080.00');
    expect(screen.getByText(/max: ₹52,080\.00 = ₹50,000\.00 \+ ₹2,000\.00 \+ ₹80\.00 chrg/i)).toBeInTheDocument();

    // Step 3 is direct: Total Charges auto-filled to 2080.00 and only Web Gateway option is shown
    const totalChargesInput = screen.getByLabelText(/Total Charges/i);
    expect(totalChargesInput).toHaveValue(2080);
    expect(totalChargesInput).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: /Web Gateway \(Auto-Filled: BANKPAY\)/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /💵 Cash/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /📱 Central QR/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /📝 Debts/i })).not.toBeInTheDocument();

    // Add Swipe Split -> saves with_charges, base_amount 50000, cust_charge 2080, and WEB_GATEWAY
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Swipe Split/i }));

    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith(
        'http://127.0.0.1:8000/api/billing/901/',
        expect.objectContaining({
          total_customer_charges: 2080,
          charges_payment_mode: 'WEB_GATEWAY',
          swipe_splits: [
            expect.objectContaining({
              amount: 52080,
              base_amount: 50000,
              with_charges: true,
              swipe_mode: 'WITH_CHARGES',
              gateway: 'BANKPAY',
              cust_rate: 4,
              cust_charge: 2080,
            }),
          ],
        })
      )
    );

    // 100% Swiped Out badge should now be visible
    expect(screen.getByText(/Card Rolling 100% Swiped Out!/i)).toBeInTheDocument();
  } finally {
    patchSpy.mockRestore();
  }
});

test('PendingTransactions separates Need to Pay Bill Due vs Leftover Money to Swipe and provides Edit opening Step 1', async () => {
  const PendingTransactions = require('./components/PendingTransactions').default;
  const onResumeSpy = jest.fn();

  const pendingBillDue = {
    id: 955,
    branch: 'Vijayawada',
    date: '2026-12-03',
    employee_name: 'G SANDEEP',
    customer_name: 'PRABHAKARRAO',
    customer_phone: '9876543210',
    total_bill_amount: '112120.00',
    total_paid_amount: '100295.00',
    pending_amount: '11825.00',
    total_swipe_amount: '99995.00',
    bill_splits: [{ id: 1, amount: 100295, gateway: 'BANKPAY', date: '2026-12-03' }],
    swipe_splits: [{ id: 1, amount: 99995, gateway: 'BANKPAY', cust_rate: 2 }],
    cc_bank: 'SBI',
    card_type: 'VISA',
    cc_variant: 'SIMPLYSAVE',
    cc_last_4: '6360',
    remarks: 'PAID TODAY',
  };

  const pendingBillSwipeOnly = {
    id: 956,
    branch: 'Vijayawada',
    date: '2026-12-03',
    employee_name: 'G SANDEEP',
    customer_name: 'KRUPA',
    customer_phone: '9876543211',
    total_bill_amount: '25000.00',
    total_paid_amount: '25000.00',
    pending_amount: '0.00',
    total_swipe_amount: '0.00',
    bill_splits: [{ id: 2, amount: 25000, gateway: 'BANKPAY', date: '2026-12-03' }],
    swipe_splits: [],
    cc_bank: 'HDFC',
    card_type: 'VISA',
    cc_variant: 'MILLENNIA',
    cc_last_4: '8540',
    remarks: 'PAID TODAY',
  };

  const { unmount } = render(
    <PendingTransactions
      drafts={[]}
      transactions={[]}
      billingTransactions={[pendingBillDue, pendingBillSwipeOnly]}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      onResume={onResumeSpy}
      onReload={jest.fn()}
    />
  );

  const payDueHeading = screen.getByText(/Pending Bill Payments — Need to Pay Bill Due/i);
  const swipeLeftHeading = screen.getByText(/Pending Bill Payments — Leftover Money to Swipe/i);
  expect(payDueHeading).toBeInTheDocument();
  expect(swipeLeftHeading).toBeInTheDocument();

  const payDueSection = payDueHeading.closest('.bg-white');
  const swipeLeftSection = swipeLeftHeading.closest('.bg-white');
  expect(payDueSection).toHaveTextContent('PRABHAKARRAO [6360]');
  expect(payDueSection).not.toHaveTextContent('KRUPA [8540]');
  expect(swipeLeftSection).toHaveTextContent('KRUPA [8540]');
  expect(swipeLeftSection).not.toHaveTextContent('PRABHAKARRAO [6360]');

  const editBtns = screen.getAllByRole('button', { name: /✏️ Edit/i });
  const resumeBtns = screen.getAllByRole('button', { name: /▶ Resume Bill/i });

  fireEvent.click(editBtns[0]);
  expect(onResumeSpy).toHaveBeenCalledWith(
    expect.objectContaining({ targetTab: 'billing', billingItem: pendingBillDue, action: 'edit' })
  );

  fireEvent.click(resumeBtns[0]);
  expect(onResumeSpy).toHaveBeenCalledWith(
    expect.objectContaining({ targetTab: 'billing', billingItem: pendingBillDue, action: 'resume' })
  );
  unmount();

  // Verify BillingManager opens Step 1 when action === 'edit'
  render(
    <BillingManager
      billingTransactions={[pendingBillDue]}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      currentUser="G SANDEEP"
      platformCharges={[{ name: 'BANKPAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'QR', charge_percent: 2.0 }] }]}
      resumeRequest={{ targetTab: 'billing', billingItem: pendingBillDue, action: 'edit' }}
      onClearResumeRequest={jest.fn()}
      reloadData={jest.fn()}
    />
  );

  expect(await screen.findByText(/Step 1 of 2/i)).toBeInTheDocument();
  expect(screen.getByDisplayValue('G SANDEEP')).toBeInTheDocument();
  expect(screen.getByDisplayValue('1,12,120.00')).toBeInTheDocument();
});

test('Sidebar includes QR tab and QrManager tracks Central QR inflows, bill charges, debt recoveries, and debits', async () => {
  const axios = require('axios');
  const API = require('./api').default;
  const Sidebar = require('./components/Sidebar').default;
  const QrManager = require('./components/QrManager').default;
  const todayStr = new Date().toISOString().split('T')[0];

  const qrMockRes = {
    data: {
      wallet_scope: 'QR',
      total_balance: 7000,
      added_inflow: 10000,
      bill_qr_inflow: 2499.88,
      debt_qr_inflow: 1500,
      swipe_qr_debit: 4000,
      bill_qr_debit: 3000,
      debt_qr_payments: [
        {
          id: 401,
          payment_date: todayStr,
          staff_name: 'NITHIN',
          customer_name: 'QR Debt Cust',
          customer_phone: '9876543210',
          amount_paid: '1500.00',
          payment_mode: 'CENTRAL_QR',
          remark: 'Cleared balance',
        },
      ],
      recent_topups: [
        {
          id: 1,
          date: todayStr,
          entry_type: 'ADD',
          amount: '10000.00',
          created_by: 'Administrator',
          note: 'Opening Central QR',
        },
      ],
    },
  };
  const getSpy = jest.spyOn(axios, 'get').mockResolvedValue(qrMockRes);
  const getApiSpy = jest.spyOn(API, 'get').mockResolvedValue(qrMockRes);

  try {
    // 1. Sidebar displays QR tab for staff and admin
    const { unmount } = render(
      <Sidebar
        role="staff"
        user="NITHIN"
        currentTab="qr"
        setCurrentTab={jest.fn()}
        currentSheet="Vijayawada"
        onLogout={jest.fn()}
      />
    );
    expect(screen.getByText(/^QR$/i)).toBeInTheDocument();
    unmount();

    // 2. QrManager renders KPIs, Bill Payment Central QR charges, Swipe Central QR debit, and Debt QR recovery
    render(
      <QrManager
        transactions={[
          {
            id: 701,
            date: todayStr,
            client_name: 'NITHIN',
            customer_name: 'QR Swipe Cust',
            last_4_digits: '1122',
            amount: '5000.00',
            payout_splits: [{ gateway: 'CENTRAL QR', payment_method: 'UPI', amount: 4000, date: todayStr }],
          },
        ]}
        billingTransactions={[
          {
            id: 702,
            date: todayStr,
            employee_name: 'NITHIN',
            customer_name: 'QR Bill Cust',
            cc_last_4: '3344',
            total_bill_amount: '50000.00',
            bill_splits: [{ id: 1, amount: 3000, gateway: 'CENTRAL QR', date: todayStr }],
            total_customer_charges: '2499.88',
            charges_payment_mode: 'CENTRAL_QR',
          },
        ]}
        activeBranch="Vijayawada"
        role="admin"
        currentUser="Administrator"
        reloadData={jest.fn()}
      />
    );

    expect(screen.getByText(/Central QR Ledger & Wallet Balance/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ Add QR Inflow/i })).toBeInTheDocument();
    const billCustMatches = await screen.findAllByText(/QR BILL CUST \[3344\]/i);
    expect(billCustMatches.length).toBe(2);
    expect(screen.getByText(/QR SWIPE CUST \[1122\]/i)).toBeInTheDocument();
    expect(await screen.findByText(/QR DEBT CUST/i)).toBeInTheDocument();
    expect(screen.getByTestId('qr-wallet-balance-card')).toHaveTextContent('₹7,000.00');
  } finally {
    getSpy.mockRestore();
    getApiSpy.mockRestore();
  }
});

test('Staff can view previous days via calendar date picker and PendingTransactions shows separate Bill Due Pay & Bill Swipe cards at top', () => {
  const PendingTransactions = require('./components/PendingTransactions').default;
  const todayStr = new Date().toISOString().split('T')[0];

  // 1. Staff views today by default and selects previous date in calendar in TransactionsTable
  const { unmount: unmountTx } = render(
    <TransactionsTable
      transactions={[
        { id: 1, date: todayStr, client_name: 'NITHIN', customer_name: 'Staff Today Cust', amount: '10000.00', branch: 'Vijayawada' },
        { id: 2, date: '2026-11-20', client_name: 'NITHIN', customer_name: 'Staff Prev Cust', amount: '20000.00', branch: 'Vijayawada' },
      ]}
      currentSheet="Vijayawada"
      role="staff"
      currentUser="NITHIN"
      reloadData={jest.fn()}
    />
  );

  expect(screen.getByText('Staff Today Cust')).toBeInTheDocument();
  expect(screen.queryByText('Staff Prev Cust')).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(/Filter by Date/i), { target: { value: '2026-11-20' } });
  expect(screen.getByText('Staff Prev Cust')).toBeInTheDocument();
  expect(screen.queryByText('Staff Today Cust')).not.toBeInTheDocument();
  unmountTx();

  // 2. PendingTransactions shows separate summary cards at top for Bill Due Pay & Bill Swipe
  render(
    <PendingTransactions
      drafts={[]}
      transactions={[]}
      billingTransactions={[
        {
          id: 901,
          date: '2026-12-03',
          employee_name: 'G SANDEEP',
          customer_name: 'BILL DUE CUST',
          total_bill_amount: '100000.00',
          total_paid_amount: '75000.00',
          pending_amount: '25000.00',
          total_swipe_amount: '40000.00',
          bill_splits: [{ id: 1, amount: 75000, gateway: 'BANKPAY' }],
          swipe_splits: [{ id: 1, amount: 40000, gateway: 'BANKPAY', cust_rate: 2 }],
        },
        {
          id: 902,
          date: '2026-12-03',
          employee_name: 'G SANDEEP',
          customer_name: 'BILL SWIPE CUST',
          total_bill_amount: '30000.00',
          total_paid_amount: '30000.00',
          pending_amount: '0.00',
          total_swipe_amount: '0.00',
          bill_splits: [{ id: 2, amount: 30000, gateway: 'BANKPAY' }],
          swipe_splits: [],
        },
      ]}
      activeBranch="Vijayawada"
      role="staff"
      canAccessBilling={true}
      onResume={jest.fn()}
      onReload={jest.fn()}
    />
  );

  const summaryGrid = screen.getByTestId('pending-summary-cards-grid');
  expect(summaryGrid).toBeInTheDocument();
  const billDueCard = screen.getByTestId('pending-bill-due-card');
  const billSwipeCard = screen.getByTestId('pending-bill-swipe-card');
  expect(billDueCard).toHaveTextContent('₹25,000.00');
  expect(billSwipeCard).toHaveTextContent('₹90,000.00');
});

test('Wallet to Account dropdown & page, Sidebar Received Money accordion, and Attendance Out/Logout check-out work end-to-end', async () => {
  const API = require('./api').default;
  const Sidebar = require('./components/Sidebar').default;
  const GatewayWalletProfitGrid = require('./components/GatewayWalletProfitGrid').default;
  const WalletToAccountManager = require('./components/WalletToAccountManager').default;
  const AttendanceManager = require('./components/AttendanceManager').default;
  const todayStr = new Date().toISOString().split('T')[0];

  // 1. Sidebar groups Cash, QR, Debts under Received Money dropdown and includes Wallet to Account
  const setTabMock = jest.fn();
  const { unmount: unmountSidebar } = render(
    <Sidebar
      role="staff"
      user="Nithin"
      currentTab="transactions"
      setCurrentTab={setTabMock}
      currentSheet="Vijayawada"
      setCurrentSheet={jest.fn()}
      onLogout={jest.fn()}
    />
  );
  const groupBtn = screen.getByRole('button', { name: /Received Money/i });
  expect(groupBtn).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Cash')).toBeInTheDocument();
  expect(screen.getByText('QR')).toBeInTheDocument();
  expect(screen.getByText('Debts')).toBeInTheDocument();
  expect(screen.getByText('Wallet to Account')).toBeInTheDocument();

  // Clicking Received Money toggles dropdown closed
  fireEvent.click(groupBtn);
  expect(groupBtn).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Cash')).not.toBeInTheDocument();
  unmountSidebar();

  // 2. GatewayWalletProfitGrid shows "Transfer to Account" + Destination Bank Account dropdown, and WalletToAccountManager manages accounts
  const sampleAccounts = [
    {
      id: 1,
      branch: 'Vijayawada',
      bank_name: 'HDFC BANK',
      account_no: '50100123456789',
      ifsc_code: 'HDFC0001234',
      account_holder_name: 'FAST CASH',
    },
    {
      id: 2,
      branch: 'Vijayawada',
      bank_name: 'ICICI BANK',
      account_no: '000901234567',
      ifsc_code: 'ICIC0000009',
      account_holder_name: 'MAIN ACC',
    },
  ];
  const getSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (String(url).includes('bank-accounts')) {
      return Promise.resolve({ data: sampleAccounts });
    }
    if (String(url).includes('wallet-ledger')) {
      return Promise.resolve({
        data: [
          {
            id: 10,
            date: todayStr,
            wallet_scope: 'SWIPE',
            gateway: 'BANKPAY',
            entry_type: 'DEDUCT',
            amount: '15000.00',
            bank_name: 'HDFC BANK',
            account_no: '50100123456789',
            ifsc_code: 'HDFC0001234',
            account_holder_name: 'FAST CASH',
            created_by: 'Admin',
            note: 'Settlement',
          },
        ],
      });
    }
    if (String(url).includes('gateway-wallets')) {
      return Promise.resolve({ data: { wallets: [{ gateway: 'BANKPAY', total_balance: 32729.69 }] } });
    }
    if (String(url).includes('attendance/')) {
      return Promise.resolve({
        data: [
          {
            id: 50,
            employee: 7,
            employee_name: 'Nithin',
            branch: 'Vijayawada',
            date: todayStr,
            status: 'PRESENT',
            check_in_time: `${todayStr}T09:00:00Z`,
            check_out_time: null,
          },
        ],
      });
    }
    return Promise.resolve({ data: [] });
  });
  const postSpy = jest.spyOn(API, 'post').mockResolvedValue({
    data: {
      id: 50,
      employee: 7,
      date: todayStr,
      status: 'PRESENT',
      check_in_time: `${todayStr}T09:00:00Z`,
      check_out_time: `${todayStr}T18:30:00Z`,
    },
  });

  try {
    const { unmount: unmountGrid } = render(
      <GatewayWalletProfitGrid
        transactions={[]}
        activeBranch="Vijayawada"
        role="admin"
        walletScope="SWIPE"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ Add Wallet Money/i }));
    const transferBtn = screen.getByRole('button', { name: /Transfer to Account/i });
    expect(transferBtn).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove Money/i })).not.toBeInTheDocument();

    fireEvent.click(transferBtn);
    const accSelect = await screen.findByLabelText(/Destination Bank Account/i);
    expect(accSelect).toHaveTextContent('HDFC BANK • 50100123456789 — FAST CASH (HDFC0001234)');
    expect(accSelect).toHaveTextContent('ICICI BANK • 000901234567 — MAIN ACC (ICIC0000009)');

    fireEvent.change(accSelect, { target: { value: '2' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 30000/i), { target: { value: '12000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Wallet Balance/i }));

    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith(
        'gateway-wallets/topup/',
        expect.objectContaining({
          entry_type: 'DEDUCT',
          amount: 12000,
          bank_account_id: 2,
          bank_name: 'ICICI BANK',
        })
      )
    );
    unmountGrid();

    // 3. WalletToAccountManager renders saved accounts & transfer history
    const { unmount: unmountW2A } = render(
      <WalletToAccountManager activeBranch="Vijayawada" role="admin" currentUser="Admin" />
    );
    expect(await screen.findByTestId('bank-account-card-1')).toHaveTextContent('50100123456789');
    expect(screen.getByTestId('bank-account-card-2')).toHaveTextContent('ICIC0000009');
    expect(screen.getAllByText(/₹15,000\.00/i).length).toBeGreaterThanOrEqual(1);
    unmountW2A();

    // 4. AttendanceManager shows Out / Logout Attendance form when checked in without check_out_time
    render(
      <AttendanceManager
        activeBranch="Vijayawada"
        role="staff"
        currentUser="Nithin"
        directory={[{ id: 7, name: 'Nithin', username: 'nithin', branch: 'Vijayawada', category: 'Staff' }]}
        reloadData={jest.fn()}
      />
    );
    expect(await screen.findByTestId('attendance-checkout-form')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Logout Note/i), { target: { value: 'Closing shift' } });
    fireEvent.click(screen.getByRole('button', { name: /Mark Out \/ Logout Attendance/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('attendance/check-out/', expect.any(FormData)));
  } finally {
    getSpy.mockRestore();
    postSpy.mockRestore();
  }
});

test('BillingManager Section 3 shows selectable Pending Swipe card, adds pending amount when checked, and deducts newly swiped amounts automatically', async () => {
  const axios = require('axios');
  const todayStr = new Date().toISOString().split('T')[0];
  const patchSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { id: 888 } });

  const sampleBill = {
    id: 888,
    branch: 'Vijayawada',
    date: todayStr,
    employee_name: 'Nithin',
    customer_name: 'Ramesh',
    customer_phone: '9876543210',
    total_bill_amount: '112218.00',
    total_paid_amount: '112218.00',
    pending_amount: '0.00',
    bill_splits: [{ id: 1, amount: 112218, gateway: 'BANKPAY', date: todayStr }],
    swipe_splits: [
      { id: 10, amount: 62204, gateway: 'PAYBIJILI 9', sub_gateway: 'STANDARD', payment_method: 'IMPS', cust_rate: 2.8 },
      { id: 11, amount: 49992, gateway: 'PAYBIJILI 9', sub_gateway: 'STANDARD', payment_method: 'IMPS', cust_rate: 2.8 },
    ],
    cc_bank: 'HDFC',
    card_type: 'VISA',
    cc_variant: 'MILLENNIA',
    cc_last_4: '1234',
    charges_payment_mode: 'CENTRAL_QR',
  };

  try {
    render(
      <BillingManager
        billingTransactions={[sampleBill]}
        activeBranch="Vijayawada"
        role="staff"
        canAccessBilling={true}
        currentUser="Nithin"
        platformCharges={[
          { name: 'BANKPAY', charge_type: 'flat', charge_value: '0.00', sub_gateways: [{ name: 'QR', charge_percent: 0.85 }] },
        ]}
        reloadData={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));

    // Initially unchecked: Total Charges = floor(1741.71 + 1399.78) = 3141.00; Pending Swipe card shows ₹22.00
    expect(screen.getByText(/Take From Customer: ₹3,141\.00/i)).toBeInTheDocument();
    const pendingCard = screen.getByTestId('pending-swipe-collect-card');
    expect(pendingCard).toHaveTextContent('₹22.00');
    const pendingCheckbox = screen.getByLabelText(/Include Pending Swipe Amount/i);
    expect(pendingCheckbox).not.toBeChecked();

    // Check Pending Swipe box -> adds ₹22.00 => floor(3163.49) = 3163.00
    fireEvent.click(pendingCheckbox);
    expect(pendingCheckbox).toBeChecked();
    expect(screen.getByLabelText(/^Total Charges$/i).value).toBe('3163.00');
    expect(screen.getByText(/Take From Customer: ₹3,163\.00/i)).toBeInTheDocument();

    // Swipe ₹10.00 at 2.00% (= ₹0.20 charge) -> pending ₹22.00 drops to ₹12.00 => floor(3141.69 + 12.00) = 3153.00
    const swipeAmtInput = screen.getByPlaceholderText(/Max ₹22\.00/i);
    fireEvent.change(swipeAmtInput, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Swipe Split/i }));

    await waitFor(() => expect(screen.getByLabelText(/^Total Charges$/i).value).toBe('3153.00'));
    expect(screen.getByTestId('pending-swipe-collect-card')).toHaveTextContent('₹12.00');
    expect(screen.getByText(/Take From Customer: ₹3,153\.00/i)).toBeInTheDocument();

    // Unchecking removes the ₹12.00 pending amount back out => floor(3141.69) = 3141.00
    fireEvent.click(screen.getByLabelText(/Include Pending Swipe Amount/i));
    expect(screen.getByLabelText(/^Total Charges$/i).value).toBe('3141.00');
  } finally {
    patchSpy.mockRestore();
  }
});

test('BillingManager Save persists include_pending_swipe and clears Left to Swipe in table, KPI, and PendingTransactions', async () => {
  const axios = require('axios');
  const todayStr = new Date().toISOString().split('T')[0];
  const patchSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { id: 889 } });

  const baseBill = {
    id: 889,
    branch: 'Vijayawada',
    date: todayStr,
    employee_name: 'Nithin',
    customer_name: 'Kiran',
    customer_phone: '9876500001',
    total_bill_amount: '100295.00',
    total_paid_amount: '100295.00',
    pending_amount: '0.00',
    bill_splits: [{ id: 1, amount: 100295, gateway: 'DIGISEVA', date: todayStr }],
    swipe_splits: [
      { id: 10, amount: 49998, gateway: 'N1 PAY', sub_gateway: 'QR', payment_method: 'IMPS', cust_rate: 2.5 },
      { id: 11, amount: 49997, gateway: 'N1 PAY', sub_gateway: 'QR', payment_method: 'IMPS', cust_rate: 2.5 },
    ],
    total_swipe_amount: '99995.00',
    total_customer_charges: '2499.87',
    charges_payment_mode: 'CASH',
    include_pending_swipe: false,
    cc_bank: 'AXIS',
    card_type: 'VISA',
    cc_variant: 'PULSE',
    cc_last_4: '6360',
  };

  try {
    const { rerender } = render(
      <BillingManager
        billingTransactions={[baseBill]}
        activeBranch="Vijayawada"
        role="staff"
        canAccessBilling={true}
        currentUser="Nithin"
        platformCharges={[]}
        reloadData={jest.fn()}
      />
    );

    // Before settling via charges, table shows Left to Swipe
    expect(screen.getByText(/₹300\.00 Left to Swipe/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));
    fireEvent.click(screen.getByLabelText(/Include Pending Swipe Amount/i));
    expect(screen.getByLabelText(/^Total Charges$/i).value).toBe('2799.00');

    fireEvent.click(screen.getByRole('button', { name: /Save & Update Billing Case/i }));
    await waitFor(() => {
      const saveCall = patchSpy.mock.calls.find(
        ([url, body]) => url.includes('billing/889/') && Object.prototype.hasOwnProperty.call(body, 'cc_bank')
      );
      expect(saveCall).toBeDefined();
      expect(saveCall[1].include_pending_swipe).toBe(true);
      expect(saveCall[1].total_customer_charges).toBe(2799);
    });

    // After reload with include_pending_swipe=true, Left to Swipe is cleared in BillingManager and PendingTransactions
    const savedBill = { ...baseBill, total_customer_charges: '2799.00', include_pending_swipe: true };
    rerender(
      <>
        <BillingManager
          billingTransactions={[savedBill]}
          activeBranch="Vijayawada"
          role="staff"
          canAccessBilling={true}
          currentUser="Nithin"
          platformCharges={[]}
          reloadData={jest.fn()}
        />
        <PendingTransactions
          transactions={[]}
          billingTransactions={[savedBill]}
          activeBranch="Vijayawada"
          role="staff"
          canAccessBilling={true}
        />
      </>
    );

    expect(screen.queryByText(/₹300\.00 Left to Swipe/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('pending-swipe-balance-card')).toHaveTextContent('₹0.00');
    expect(screen.getByText(/✓ Settled \(\+₹300\.00 in Charges\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('pending-bill-swipe-card')).toHaveTextContent('₹0.00');
  } finally {
    patchSpy.mockRestore();
  }
});

test('1-7: QR account details, Team Lead no Clear All Filters, Pending count parity, Pause/Edit splits, Multiple Cards, and Admin Forgot Password', async () => {
  const axios = require('axios');
  const API = require('./api').default;
  const QrManager = require('./components/QrManager').default;
  const DebtsManager = require('./components/DebtsManager').default;
  const Login = require('./components/Login').default;
  const { computePendingTransactionsSummary } = require('./components/PendingTransactions');
  const todayStr = getLocalTodayStr();

  // Req 3: Team Lead does NOT see Clear All Filters (Show All Records) or All Dates button
  const { unmount: unmountLead } = render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="team_lead"
      currentUser="Kiran"
      reloadData={jest.fn()}
    />
  );
  expect(screen.queryByText(/Clear All Filters/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /All Dates/i })).not.toBeInTheDocument();
  unmountLead();

  // Req 4: computePendingTransactionsSummary excludes include_pending_swipe=true bills so Sidebar count matches PendingTransactions page
  const pendingSummary = computePendingTransactionsSummary({
    drafts: [{ draft_key: 'd1', branch: 'Vijayawada', status: 'PENDING' }, { draft_key: 'd2', branch: 'Vijayawada', status: 'PENDING' }],
    transactions: [],
    billingTransactions: [
      { id: 1, total_bill_amount: '100000', pending_amount: '50000', total_swipe_amount: '0', swipe_splits: [] },
      { id: 2, total_bill_amount: '50000', pending_amount: '0', total_swipe_amount: '25000', swipe_splits: [{ id: 1, amount: 25000 }] },
      { id: 3, total_bill_amount: '40000', pending_amount: '0', total_swipe_amount: '30000', swipe_splits: [{ id: 2, amount: 30000 }], include_pending_swipe: true },
    ],
    showBillingItems: true,
  });
  expect(pendingSummary.totalPendingCount).toBe(4);

  // Req 1: QrManager renders QR Account Details column from billing, debts, and manual inflows
  const qrRes = {
    data: {
      wallet_scope: 'QR',
      total_balance: 5000,
      added_inflow: 0,
      bill_qr_inflow: 2500,
      debt_qr_inflow: 1500,
      swipe_qr_debit: 0,
      bill_qr_debit: 0,
      debt_qr_payments: [
        {
          id: 901,
          payment_date: todayStr,
          staff_name: 'Nithin',
          customer_name: 'Debt QR User',
          customer_phone: '9988776655',
          amount_paid: '1500.00',
          payment_mode: 'CENTRAL_QR',
          qr_account_details: 'SBI QR - 9988',
        },
      ],
      recent_topups: [],
    },
  };
  const getAxiosSpy = jest.spyOn(axios, 'get').mockResolvedValue(qrRes);
  const getApiSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (String(url).includes('bank-accounts')) return Promise.resolve({ data: [] });
    if (String(url).includes('debts/summary')) return Promise.resolve({ data: { customers: [], recent_payments: [] } });
    return Promise.resolve(qrRes);
  });

  try {
    const { unmount: unmountQr } = render(
      <QrManager
        transactions={[]}
        billingTransactions={[
          {
            id: 902,
            date: todayStr,
            employee_name: 'Nithin',
            customer_name: 'Bill QR User',
            total_bill_amount: '50000.00',
            total_customer_charges: '2500.00',
            charges_payment_mode: 'CENTRAL_QR',
            charges_qr_account: 'HDFC Business QR - 4455',
          },
        ]}
        activeBranch="Vijayawada"
        role="team_lead"
        currentUser="Nithin"
        reloadData={jest.fn()}
      />
    );
    expect(screen.getByText(/QR Account Details/i)).toBeInTheDocument();
    expect(screen.getByText(/HDFC Business QR - 4455/i)).toBeInTheDocument();
    expect(await screen.findByText(/SBI QR - 9988/i)).toBeInTheDocument();
    unmountQr();

    // DebtsManager shows QR Account Details input when Central QR is selected
    const { unmount: unmountDebts } = render(
      <DebtsManager activeBranch="Vijayawada" role="staff" currentUser="Nithin" reloadData={jest.fn()} />
    );
    fireEvent.change(screen.getByLabelText(/Received Mode/i), { target: { value: 'CENTRAL_QR' } });
    expect(screen.getByLabelText(/QR \/ Account Details \(Transferred To\)/i)).toBeInTheDocument();
    unmountDebts();
  } finally {
    getAxiosSpy.mockRestore();
    getApiSpy.mockRestore();
  }

  // Req 5 & 6: Multiple Cards (30k HDFC + 40k SBI = 70k single payout) & Pause to Pending + Edit Swipe Splits
  const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: { id: 8801, settled_wallet_amount: 68800 } });
  const getMultiSpy = jest.spyOn(axios, 'get').mockResolvedValue({ data: { found: false } });
  const getMultiApiSpy = jest.spyOn(API, 'get').mockResolvedValue({ data: { total_balance: 50000, wallets: [] } });
  try {
    const { unmount: unmountMulti } = render(
      <TransactionsTable
        transactions={[
          {
            id: 575,
            date: todayStr,
            client_name: 'Nithin',
            customer_name: 'Edit Split Cust',
            title: '9876543210',
            amount: '100000.00',
            rate: '5.60',
            payment_mode: 'N1 PAY',
            bank_issuer: 'HDFC',
            last_4_digits: '1234',
            swipe_splits: [{ id: 1, gateway: 'N1 PAY', amount: 40000 }],
          },
        ]}
        currentSheet="Vijayawada"
        role="staff"
        currentUser="Nithin"
        reloadData={jest.fn()}
      />
    );

    // Edit existing transaction shows editable swipe splits
    fireEvent.click(screen.getByRole('button', { name: /Edit/i }));
    expect(screen.getByText(/Swiped ₹40,000 via N1 PAY/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    // Open New Swipe Entry -> Multiple Cards (30k HDFC + 40k SBI = 70k) -> Save unlocks single payout
    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    fireEvent.change(screen.getByPlaceholderText(/10 digits/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Rajesh Kumar/i), { target: { value: 'Multi Card Cust' } });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 1\.50/i), { target: { value: '2.00' } });

    fireEvent.click(screen.getByRole('button', { name: /Multiple Cards/i }));
    fireEvent.change(screen.getByLabelText(/Multi Card Last 4 Digits/i), { target: { value: '1111' } });
    fireEvent.change(screen.getByLabelText(/Multi Card Bank Issuer/i), { target: { value: 'HDFC' } });
    fireEvent.change(screen.getByLabelText(/Multi Card Swipe Amount/i), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Card/i }));

    fireEvent.change(screen.getByLabelText(/Multi Card Last 4 Digits/i), { target: { value: '2222' } });
    fireEvent.change(screen.getByLabelText(/Multi Card Bank Issuer/i), { target: { value: 'SBI' } });
    fireEvent.change(screen.getByLabelText(/Multi Card Swipe Amount/i), { target: { value: '40000' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Card/i }));

    expect(screen.getByDisplayValue('₹ 68600.00')).toBeInTheDocument();
    expect(screen.getByTestId('pause-swipe-to-pending-btn')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('save-swipe-to-wallet-btn'));
    await waitFor(() => expect(postSpy).toHaveBeenCalled());
    const txPostCall = postSpy.mock.calls.find(([url]) => String(url).endsWith('/transactions/'));
    expect(txPostCall).toBeDefined();
    expect(txPostCall[1].amount).toBe(70000);
    expect(txPostCall[1].swipe_splits).toHaveLength(2);
    expect(await screen.findByText(/How Are You Paying the Customer\?/i)).toBeInTheDocument();
    unmountMulti();
  } finally {
    postSpy.mockRestore();
    getMultiSpy.mockRestore();
    getMultiApiSpy.mockRestore();
  }

  // Req 7: Login screen shows Forgot Password? for Admin and submits recovery reset
  const postApiSpy = jest.spyOn(API, 'post').mockResolvedValue({
    data: { success: true, detail: 'Admin password reset successfully! You can now sign in with your new password.' },
  });
  try {
    render(<Login onLogin={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Forgot Password\?/i }));
    expect(screen.getByText(/Forgot Admin Password\?/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Recovery Code/i), { target: { value: 'FC-9999' } });
    fireEvent.change(screen.getByLabelText(/New Admin Password/i), { target: { value: 'NewSecret2026' } });
    fireEvent.click(screen.getByRole('button', { name: /Reset Admin Password/i }));
    await waitFor(() => expect(postApiSpy).toHaveBeenCalledWith('admin-password/reset/', {
      recovery_code: 'FC-9999',
      new_password: 'NewSecret2026',
    }));
    expect(await screen.findByText(/Admin password reset successfully/i)).toBeInTheDocument();
  } finally {
    postApiSpy.mockRestore();
  }
});

test('QA enhancements: Sidebar tabs, Credit Swipe options, Utility Bill categories, Expenses categories, Cash Shift Close, Comms, Audit Logs & Reports P&L', async () => {
  const API = require('./api').default;
  const Sidebar = require('./components/Sidebar').default;
  const TransactionsTable = require('./components/TransactionsTable').default;
  const BillingManager = require('./components/BillingManager').default;
  const ExpensesManager = require('./components/ExpensesManager').default;
  const CashManager = require('./components/CashManager').default;
  const CommunicationsManager = require('./components/CommunicationsManager').default;
  const AuditLogViewer = require('./components/AuditLogViewer').default;

  // 1. Sidebar includes Team Comms for Staff/Lead, Expenses for Lead/Admin, and Audit Logs for Admin
  const { unmount: unmountStaffSb } = render(
    <Sidebar role="staff" user="Nithin" currentTab="transactions" setCurrentTab={jest.fn()} currentSheet="Vijayawada" setCurrentSheet={jest.fn()} onLogout={jest.fn()} />
  );
  expect(screen.getByText('Team Comms')).toBeInTheDocument();
  expect(screen.queryByText('Expenses')).not.toBeInTheDocument();
  expect(screen.queryByText('Audit Logs')).not.toBeInTheDocument();
  unmountStaffSb();

  const { unmount: unmountAdminSb } = render(
    <Sidebar role="admin" user="Admin" currentTab="dashboard" setCurrentTab={jest.fn()} currentSheet="Vijayawada" setCurrentSheet={jest.fn()} onLogout={jest.fn()} />
  );
  expect(screen.getByText('Audit Logs')).toBeInTheDocument();
  unmountAdminSb();

  // 2. TransactionsTable renders Card Region, Terminal Mode, UTR, and AMEX/DINERS
  const getTxSpy = jest.spyOn(axios, 'get').mockResolvedValue({ data: [] });
  const getTxApiSpy = jest.spyOn(API, 'get').mockResolvedValue({ data: { wallets: [] } });
  try {
    const { unmount: unmountTx } = render(
      <TransactionsTable transactions={[]} currentSheet="Vijayawada" role="admin" currentUser="Admin" reloadData={jest.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    expect(screen.queryByLabelText('Card Region')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Terminal Mode')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('UTR Reference')).not.toBeInTheDocument();
    expect(screen.getAllByRole('option', { name: 'AMEX' }).length).toBeGreaterThan(0);
    unmountTx();
  } finally {
    getTxSpy.mockRestore();
    getTxApiSpy.mockRestore();
  }

  // 3. BillingManager renders Utility Bill Categories & Consumer ID + Receipt Ref
  const getBillSpy = jest.spyOn(axios, 'get').mockResolvedValue({ data: [] });
  const getBillApiSpy = jest.spyOn(API, 'get').mockResolvedValue({ data: [] });
  try {
    const { unmount: unmountBill } = render(
      <BillingManager billingTransactions={[]} activeBranch="Vijayawada" role="admin" currentUser="Admin" reloadData={jest.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: /\+ New Credit Card Bill Payment/i }));
    expect(screen.getByLabelText('Receipt Reference')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Bill Category'), { target: { value: 'ELECTRICITY' } });
    expect(screen.getByLabelText('Biller Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Consumer ID')).toBeInTheDocument();
    expect(screen.getByLabelText('Billing Cycle')).toBeInTheDocument();
    unmountBill();
  } finally {
    getBillSpy.mockRestore();
    getBillApiSpy.mockRestore();
  }

  // 4. ExpensesManager renders Expense Category & Payment Source
  const { unmount: unmountExp } = render(
    <ExpensesManager expenses={[]} activeBranch="Vijayawada" role="staff" currentUser="Nithin" reloadData={jest.fn()} />
  );
  expect(screen.getByLabelText('Expense Category')).toBeInTheDocument();
  expect(screen.getByLabelText('Payment Source')).toBeInTheDocument();
  unmountExp();

  // 5. CashManager opens Drawer Shift Reconciliation Modal
  const getCashApiSpy = jest.spyOn(API, 'get').mockResolvedValue({ data: { total_balance: 5000, added_inflow: 5000, recent_topups: [] } });
  try {
    const { unmount: unmountCash } = render(
      <CashManager transactions={[]} billingTransactions={[]} activeBranch="Vijayawada" role="admin" currentUser="Admin" reloadData={jest.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: /Close Shift & Reconcile Cash/i }));
    expect(screen.getByLabelText(/Physical Cash Counted/i)).toBeInTheDocument();
    unmountCash();
  } finally {
    getCashApiSpy.mockRestore();
  }

  // 6. CommunicationsManager & AuditLogViewer render and submit cleanly
  const msgGetSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (String(url).includes('audit-logs')) {
      return Promise.resolve({
        data: [{ id: 1, created_at: '2026-12-07T10:00:00Z', branch: 'Vijayawada', actor_name: 'admin', actor_role: 'admin', action: 'CREATE', entity_type: 'Transaction', entity_id: '9', summary: 'Created swipe ₹50,000' }],
      });
    }
    return Promise.resolve({
      data: [{ id: 10, message_type: 'ANNOUNCEMENT', recipient_role: 'ALL', sender_name: 'Admin', sender_role: 'admin', subject: 'Daily Cutoff 8 PM', body: 'Close cash drawer before 8 PM', requires_ack: true, acknowledged_by: [], replies: [] }],
    });
  });
  const msgPostSpy = jest.spyOn(API, 'post').mockResolvedValue({ data: { id: 11 } });
  try {
    const { unmount: unmountComm } = render(
      <CommunicationsManager activeBranch="Vijayawada" role="staff" currentUser="Nithin" />
    );
    expect(await screen.findByText(/Daily Cutoff 8 PM/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Message Subject'), { target: { value: 'Need clarification' } });
    fireEvent.change(screen.getByLabelText('Message Body'), { target: { value: 'Checking UTR ref' } });
    fireEvent.click(screen.getByRole('button', { name: /Post Message/i }));
    await waitFor(() => expect(msgPostSpy).toHaveBeenCalled());
    unmountComm();

    const { unmount: unmountAudit } = render(<AuditLogViewer activeBranch="Vijayawada" role="admin" />);
    expect(await screen.findByText(/Created swipe ₹50,000/i)).toBeInTheDocument();
    unmountAudit();
  } finally {
    msgGetSpy.mockRestore();
    msgPostSpy.mockRestore();
  }

  // 7. Reports includes Card-to-Card profit & Salary Payouts in Net P&L + Staff/Gateway filters
  render(
    <Reports
      transactions={[{ id: 1, date: '2026-12-07', client_name: 'Nithin', payment_mode: 'N1 PAY', amount: '50000', profit_made: '2000', platform_charge: '20' }]}
      billingTransactions={[]}
      cardToCardPayments={[{ id: 2, date: '2026-12-07', staff_name: 'Nithin', gateway: 'BANKPAY', principal_amount: '20000', profit_made: '500', platform_charge: '30' }]}
      expenses={[{ id: 3, expense_date: '2026-12-07', logged_by: 'Nithin', amount: '300', status: 'APPROVED' }]}
      salaryPayouts={[{ id: 4, paid_date: '2026-12-07', employee_name: 'Nithin', amount_paid: '1000' }]}
      activeBranch="Vijayawada"
      role="admin"
    />
  );
  expect(screen.getByLabelText('Filter Report by Staff')).toBeInTheDocument();
  expect(screen.getByLabelText('Filter Report by Gateway or Mode')).toBeInTheDocument();
  expect(screen.getByText(/C2C: ₹500/i)).toBeInTheDocument();
  expect(screen.getByText(/Salaries Paid: ₹1,000\.00/i)).toBeInTheDocument();
  expect(screen.getByText(/After Expenses & Salaries:/i)).toBeInTheDocument();
  expect(screen.getByText('₹1,200.00')).toBeInTheDocument(); // 2000 + 500 - 300 - 1000
});

test('Feature Suite: Timestamps, Admin Idle Alerts, Backdated Entry Permission, Targets & Milestones Visibility', async () => {
  const Header = require('./components/Header').default;
  const TargetsPerformanceManager = require('./components/TargetsPerformanceManager').default;
  const AuditLogViewer = require('./components/AuditLogViewer').default;
  const API = require('./api').default;

  const getSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (String(url).includes('inactivity/alerts')) {
      return Promise.resolve({
        data: {
          config: { threshold_minutes: 180, work_start_hour: 9, work_end_hour: 21, enabled: true },
          active_count: 1,
          alerts: [
            {
              id: 77,
              employee_name: 'Raju Staff',
              employee_role: 'Staff',
              branch: 'Vijayawada',
              last_activity_at: '2026-12-07T04:30:00Z',
              idle_minutes: 215,
              status: 'ACTIVE',
            },
          ],
        },
      });
    }
    if (String(url).includes('backdate-approvals')) {
      return Promise.resolve({
        data: [
          {
            id: 501,
            branch: 'Vijayawada',
            entry_type: 'SWIPE',
            target_date: '2026-12-01',
            requested_by: 'Raju Staff',
            reason: 'Server down',
            status: 'PENDING',
            created_at: '2026-12-07T06:00:00Z',
          },
        ],
      });
    }
    if (String(url).includes('targets/my-progress')) {
      return Promise.resolve({
        data: {
          employee: { id: 10, name: 'Raju Staff', branch: 'Vijayawada' },
          total_earned_bonus: 500,
          targets: [
            {
              target: {
                id: 91,
                title: 'December Swipe Drive',
                period_type: 'MONTHLY',
                metric_type: 'TX_COUNT',
                start_date: '2026-12-01',
                end_date: '2026-12-31',
              },
              progress: {
                current_value: 8,
                target_value: 30,
                progress_percent: 26.67,
                target_achieved: false,
                milestone_tiers: [
                  { label: 'Milestone 5', threshold: 5, bonus_amount: 500, unlocked: true },
                  { label: 'Milestone 30', threshold: 30, bonus_amount: 3000, unlocked: false },
                ],
              },
            },
          ],
          bonuses: [
            {
              id: 301,
              employee_name: 'Raju Staff',
              title: 'December Swipe Drive — Milestone 5',
              month: '2026-12',
              bonus_amount: '500.00',
              status: 'EARNED',
              synced_to_salary: false,
              awarded_at: '2026-12-07T07:00:00Z',
            },
          ],
          recent_activity: [
            {
              type: 'SWIPE',
              id: 1,
              date: '2026-12-07',
              created_at: '2026-12-07T08:15:00Z',
              title: 'Rajesh Kumar',
              amount: 25000,
              status: 'SETTLED',
            },
          ],
        },
      });
    }
    if (String(url).includes('targets')) {
      return Promise.resolve({ data: [] });
    }
    if (String(url).includes('achievement-bonuses')) {
      return Promise.resolve({ data: [] });
    }
    if (String(url).includes('audit-logs')) {
      return Promise.resolve({
        data: [
          {
            id: 1,
            created_at: '2026-12-07T09:00:00Z',
            branch: 'Vijayawada',
            actor_name: 'Kiran TL',
            actor_role: 'team_lead',
            action: 'BACKDATE_APPROVE',
            entity_type: 'BackdatedEntryApproval',
            entity_id: 501,
            summary: 'Approved backdated swipe',
          },
        ],
      });
    }
    return Promise.resolve({ data: [] });
  });

  const postSpy = jest.spyOn(API, 'post').mockResolvedValue({ data: { status: 'ACKNOWLEDGED' } });

  try {
    const { unmount: unmountHeader } = render(<Header activeBranch="Vijayawada" role="admin" />);
    const idleBtn = await screen.findByRole('button', { name: /Idle Alerts/i });
    fireEvent.click(idleBtn);
    expect(await screen.findByText(/Employee Inactivity Monitor/i)).toBeInTheDocument();
    expect(screen.getByText(/3h 35m idle/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Acknowledge/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('inactivity/alerts/77/acknowledge/', {}));
    unmountHeader();

    const { unmount: unmountSwipe } = render(
      <TransactionsTable
        transactions={[
          {
            id: 90,
            date: getLocalTodayStr(),
            created_at: `${getLocalTodayStr()}T08:15:00Z`,
            client_name: 'Raju Staff',
            customer_name: 'Test Customer',
            amount: '15000.00',
            rate: '2.00',
            source_id: '14700.00',
            payment_mode: 'N1 PAY',
          },
        ]}
        currentSheet="Vijayawada"
        role="staff"
        currentUser="Raju Staff"
        reloadData={jest.fn()}
      />
    );
    expect(screen.getByText('Test Customer')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    fireEvent.click(screen.getByRole('button', { name: /Backdated Date\?/i }));
    const dateEls = screen.getAllByDisplayValue(getLocalTodayStr());
    fireEvent.change(dateEls[dateEls.length - 1], { target: { value: '2026-12-01' } });
    expect(await screen.findByText(/Mandatory Team Lead Permission Required for Past Date/i)).toBeInTheDocument();
    unmountSwipe();

    const { unmount: unmountPending } = render(
      <PendingTransactions
        transactions={[]}
        billingTransactions={[]}
        drafts={[]}
        activeBranch="Vijayawada"
        role="team_lead"
        currentUser="Kiran TL"
        onReload={jest.fn()}
      />
    );
    expect(await screen.findByText(/Backdated Entry Permission Requests/i)).toBeInTheDocument();
    expect(screen.getByText('Server down')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Approve/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('backdate-approvals/501/approve/'));
    unmountPending();

    const { unmount: unmountTargets } = render(
      <TargetsPerformanceManager
        activeBranch="Vijayawada"
        role="staff"
        currentUser="Raju Staff"
        directory={[]}
      />
    );
    expect(await screen.findByText('December Swipe Drive')).toBeInTheDocument();
    expect(screen.getAllByText(/Milestone 5/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Milestone 30/i).length).toBeGreaterThan(0);
    expect(screen.getByText('Unlocked')).toBeInTheDocument();
    expect(screen.getByText('Locked')).toBeInTheDocument();
    expect(screen.getByText('Rajesh Kumar')).toBeInTheDocument();
    unmountTargets();

    const { unmount: unmountAudit } = render(<AuditLogViewer activeBranch="Vijayawada" role="admin" />);
    expect(await screen.findByText('Approved backdated swipe')).toBeInTheDocument();
    unmountAudit();
  } finally {
    getSpy.mockRestore();
    postSpy.mockRestore();
  }
});

test('10-point checklist UI controls render cleanly and function across Wallet CSV, Attendance, Multi-Card Subgateway, C2C Principal Account, Banks, and Excel exports', async () => {
  const API = require('./api').default;
  const getSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (String(url).includes('bank-accounts')) {
      return Promise.resolve({
        data: [
          {
            id: 77,
            branch: 'Vijayawada',
            bank_name: 'ICICI',
            account_no: '9988776655',
            ifsc_code: 'ICIC0001234',
            account_holder_name: 'FAST CASH PRINCIPAL',
          },
        ],
      });
    }
    if (String(url).includes('wallet-ledger')) {
      return Promise.resolve({
        data: [
          {
            id: 1,
            branch: 'Vijayawada',
            date: getLocalTodayStr(),
            gateway: 'N1 PAY',
            wallet_scope: 'GATEWAY',
            entry_type: 'DEDUCT',
            bank_name: 'ICICI',
            account_holder_name: 'FAST CASH PRINCIPAL',
            account_no: '9988776655',
            ifsc_code: 'ICIC0001234',
            created_by: 'admin',
            note: 'Test payout',
            amount: '5000.00',
          },
        ],
      });
    }
    if (String(url).includes('attendance')) {
      return Promise.resolve({ data: [] });
    }
    if (String(url).includes('debts/summary')) {
      return Promise.resolve({
        data: { branch: 'Vijayawada', total_charged: 0, total_paid: 0, total_pending: 0, customers: [], recent_payments: [] },
      });
    }
    return Promise.resolve({ data: { wallets: [] } });
  });

  try {
    const { unmount: uW } = render(<WalletToAccountManager activeBranch="Vijayawada" role="admin" />);
    expect(await screen.findByRole('button', { name: /Download CSV/i })).toBeInTheDocument();
    uW();

    const { unmount: uCash } = render(<CashManager activeBranch="Vijayawada" role="admin" />);
    expect(screen.getByRole('button', { name: /Download Excel/i })).toBeInTheDocument();
    uCash();

    const { unmount: uQr } = render(<QrManager activeBranch="Vijayawada" role="admin" />);
    expect(screen.getByRole('button', { name: /Download Excel/i })).toBeInTheDocument();
    uQr();

    const { unmount: uDebt } = render(<DebtsManager activeBranch="Vijayawada" role="admin" />);
    expect(screen.getByRole('button', { name: /Download Excel/i })).toBeInTheDocument();
    uDebt();

    const { unmount: uAtt } = render(
      <AttendanceManager
        activeBranch="Vijayawada"
        role="staff"
        currentUser="Raju Staff"
        userProfile={{ id: 55, name: 'Raju Staff', username: 'raju', monthly_salary: '18000.00', branch: 'Vijayawada' }}
      />
    );
    expect(screen.getByLabelText(/Filter Attendance Month/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Filter Attendance Date/i)).toBeInTheDocument();
    uAtt();

    const { unmount: uDash } = render(
      <Dashboard
        activeBranch="Vijayawada"
        transactions={[]}
        billingTransactions={[]}
        cardToCardPayments={[
          {
            id: 501,
            date: getLocalTodayStr(),
            staff_name: 'Raju Staff',
            customer_name: 'Kiran',
            principal_amount: '25000.00',
            profit_made: '250.00',
          },
        ]}
      />
    );
    expect(screen.getByText(/1 C2C \(₹25,000\)/i)).toBeInTheDocument();
    uDash();

    const { unmount: uSwipe } = render(
      <TransactionsTable
        transactions={[]}
        currentSheet="Vijayawada"
        role="admin"
        platformCharges={[
          {
            id: 1,
            name: 'N1 PAY',
            charge_type: 'flat',
            charge_value: '20.00',
            sub_gateways: [
              { name: 'N TRAVEL', charge_percent: 1.5 },
              { name: 'CORP PREMIUM', charge_percent: 2.0 },
            ],
          },
        ]}
        reloadData={jest.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
    fireEvent.click(screen.getByRole('button', { name: /Multiple Cards/i }));
    expect(screen.getByLabelText(/Multi Card Sub-Gateway/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Multi Card Cust Chrg \(%\)/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Multi Card Last 4 Digits/i), { target: { value: '1111' } });
    fireEvent.change(screen.getByLabelText(/Multi Card Cust Chrg \(%\)/i), { target: { value: '2.00' } });
    fireEvent.change(screen.getByLabelText(/Multi Card Swipe Amount/i), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Card/i }));
    fireEvent.change(screen.getByLabelText(/Multi Card Last 4 Digits/i), { target: { value: '2222' } });
    fireEvent.change(screen.getByLabelText(/Multi Card Cust Chrg \(%\)/i), { target: { value: '2.50' } });
    fireEvent.change(screen.getByLabelText(/Multi Card Swipe Amount/i), { target: { value: '40000' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Card/i }));
    expect(screen.getByDisplayValue('₹ 68400.00')).toBeInTheDocument();
    uSwipe();

    const { unmount: uC2C } = render(
      <CardToCardPayment
        cardToCardPayments={[]}
        activeBranch="Vijayawada"
        role="staff"
        currentUser="Raju Staff"
        reloadData={jest.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /\+ New Card to Card/i }));
    expect(screen.getByLabelText(/Source Card Bank/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Target Card Bank/i)).toBeInTheDocument();
    expect(await screen.findByLabelText('Principal Account')).toBeInTheDocument();
    uC2C();
  } finally {
    getSpy.mockRestore();
  }
});

test('Recent 9 refinements: Single/Multi card cleanup, Bank TitleCase once-autocorrect, Expense Edit, C2C strict fields & Indian comma formatting, and Target Edit/Expiry/C2C', async () => {
  const ExpensesManager = require('./components/ExpensesManager').default;
  const TargetsPerformanceManager = require('./components/TargetsPerformanceManager').default;

  const { unmount: uSwipe } = render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      platformCharges={[
        {
          id: 1,
          name: 'N1 PAY',
          charge_type: 'flat',
          charge_value: '20.00',
          sub_gateways: [{ name: 'N TRAVEL', charge_percent: 1.5 }],
        },
      ]}
      reloadData={jest.fn()}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: /\+ New Swipe Entry/i }));
  expect(screen.queryByLabelText('Card Region')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Terminal Mode')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('UTR Reference')).not.toBeInTheDocument();

  const principalInput = screen.getByPlaceholderText(/e\.g\. 99999/i);
  fireEvent.change(principalInput, { target: { value: '100000' } });
  expect(principalInput.value).toBe('1,00,000');

  fireEvent.click(screen.getAllByRole('button', { name: /\+ New Bank/i })[0]);
  const bankNameInput = screen.getByLabelText('New Bank Name');
  fireEvent.change(bankNameInput, { target: { value: 'grammeena ' } });
  expect(bankNameInput.value).toBe('Grameena ');
  fireEvent.keyDown(bankNameInput, { key: 'Backspace' });
  fireEvent.change(bankNameInput, { target: { value: 'grammeena' } });
  expect(bankNameInput.value).toBe('Grammeena');

  fireEvent.click(screen.getByRole('button', { name: /Multiple Cards/i }));
  expect(screen.queryByLabelText('Gateway')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Sub-Gateway')).not.toBeInTheDocument();
  expect(screen.getByLabelText(/Multi Card Sub-Gateway/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Multi Card Cust Chrg \(%\)/i)).toBeInTheDocument();
  uSwipe();

  const { unmount: uExp } = render(
    <ExpensesManager
      expenses={[
        {
          id: 12,
          expense_date: getLocalTodayStr(),
          expense_time: '11:00:00',
          branch: 'Vijayawada',
          category: 'LOCAL_OPS',
          payment_source: 'CASH_DRAWER',
          logged_by: 'Raju Staff',
          amount: '50000.00',
          remark: 'Courier bill',
          status: 'PENDING',
        },
      ]}
      activeBranch="Vijayawada"
      role="staff"
      currentUser="Raju Staff"
      reloadData={jest.fn()}
    />
  );
  const editExpBtn = screen.getByRole('button', { name: /^Edit$/i });
  fireEvent.click(editExpBtn);
  expect(screen.getByText(/Edit Expense #12/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText('1,000').value).toBe('50,000.00');
  uExp();

  const pastDate = '2025-01-10';
  const API = require('./api').default;
  const getSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (String(url).includes('targets/my-progress')) {
      return Promise.resolve({
        data: {
          employee: { id: 10, name: 'Pranith', branch: 'Vijayawada' },
          targets: [
            {
              target: {
                id: 5,
                title: '5L Combined Drive',
                period_type: 'MONTHLY',
                metric_type: 'VOLUME',
                start_date: getLocalTodayStr(),
                end_date: getLocalTodayStr(),
              },
              progress: {
                current_value: 550000,
                target_value: 500000,
                progress_percent: 100,
                target_achieved: true,
                swipe_count: 1,
                swipe_volume: 200000,
                c2c_count: 1,
                c2c_volume: 350000,
                bill_count: 0,
                bill_volume: 0,
                milestone_tiers: [],
              },
            },
          ],
          bonuses: [],
          total_earned_bonus: 5000,
          recent_activity: [],
        },
      });
    }
    if (String(url).includes('targets')) {
      return Promise.resolve({
        data: [
          {
            id: 5,
            title: '5L Combined Drive',
            branch: 'Vijayawada',
            period_type: 'MONTHLY',
            metric_type: 'VOLUME',
            target_value: '500000.00',
            target_bonus_amount: '5000.00',
            start_date: getLocalTodayStr(),
            end_date: getLocalTodayStr(),
            milestone_tiers: [],
          },
          {
            id: 6,
            title: 'Old Expired Drive',
            branch: 'Vijayawada',
            period_type: 'MONTHLY',
            metric_type: 'VOLUME',
            target_value: '100000.00',
            target_bonus_amount: '1000.00',
            start_date: pastDate,
            end_date: pastDate,
            milestone_tiers: [],
          },
        ],
      });
    }
    return Promise.resolve({ data: [] });
  });

  try {
    const { unmount: uTgt } = render(
      <TargetsPerformanceManager
        activeBranch="Vijayawada"
        role="admin"
        currentUser="Admin"
        directory={[{ id: 10, name: 'Pranith', branch: 'Vijayawada', category: 'Staff', is_active: true }]}
      />
    );
    expect(await screen.findByText('Configured Targets (1)')).toBeInTheDocument();
    expect(screen.queryByText('Old Expired Drive')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Edit$/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect(screen.getByText(/Edit Target #5/i)).toBeInTheDocument();
    expect(screen.getByText(/Swipes \(1\): ₹2,00,000\.00/i)).toBeInTheDocument();
    expect(screen.getByText(/Card to Card \(1\): ₹3,50,000\.00/i)).toBeInTheDocument();
    uTgt();
  } finally {
    getSpy.mockRestore();
  }
});

test('Staff Dashboard switches global Theme Store palettes, opens Team Comms pop-up, and Eclipse Orbit hides/restores Sidebar', async () => {
  window.localStorage.removeItem('fastcash_auth_session');
  window.localStorage.removeItem('fastcash_theme');

  const postSpy = jest.spyOn(axios, 'post').mockResolvedValueOnce({
    data: {
      authenticated: true,
      role: 'staff',
      username: 'nithin',
      name: 'Nithin',
      branch: 'Vijayawada',
      category: 'Staff',
    },
  });

  const API = require('./api').default;
  const getSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (String(url).includes('my-progress')) {
      return Promise.resolve({
        data: {
          targets: [
            {
              target: { id: 1, title: 'December Sprint', metric_type: 'VOLUME', scope: 'BRANCH' },
              progress: { current_value: 250000, target_value: 500000, progress_percent: 50, swipe_volume: 150000, c2c_volume: 100000 },
            },
          ],
          total_earned_bonus: 1500,
        },
      });
    }
    if (String(url).includes('attendance')) {
      return Promise.resolve({
        data: [
          {
            id: 1,
            employee_name: 'Nithin',
            date: new Date().toISOString().split('T')[0],
            status: 'PRESENT',
          },
        ],
      });
    }
    if (String(url).includes('messages')) {
      return Promise.resolve({
        data: [
          {
            id: 9,
            subject: 'Morning Shift Huddle',
            body: 'Check Card to Card limits before 11 AM',
            sender_name: 'Team Lead',
            message_type: 'ANNOUNCEMENT',
          },
        ],
      });
    }
    return Promise.resolve({ data: [] });
  });

  try {
    const { container, unmount } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Branch Staff/i }));
    fireEvent.change(screen.getByPlaceholderText('staff'), { target: { value: 'nithin' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Dashboard/i }));

    expect(await screen.findByText(/December Sprint/i)).toBeInTheDocument();
    expect(screen.getByText(/My Attendance/i)).toBeInTheDocument();
    expect(screen.getByText(/Morning Shift Huddle/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Open Pop-Up/i }));
    expect(await screen.findByText(/Latest announcements & quick message/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Check Card to Card limits before 11 AM/i).length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole('button', { name: /Close Team Comms Pop-Up/i }));

    const shell = container.querySelector('.app-shell');
    expect(shell).toHaveAttribute('data-theme', 'classic');
    expect(screen.queryByText(/Theme Store Box/i)).not.toBeInTheDocument();

    const selectPopoverTheme = async (themeLabelRegex) => {
      fireEvent.click(screen.getByLabelText('Select Web Theme'));
      const opt = await screen.findByRole('option', { name: themeLabelRegex });
      fireEvent.click(opt);
    };

    await selectPopoverTheme(/GenZ Neon/i);
    expect(shell).toHaveAttribute('data-theme', 'genz');
    expect(window.localStorage.getItem('fastcash_theme')).toBe('genz');

    await selectPopoverTheme(/Devotion/i);
    expect(shell).toHaveAttribute('data-theme', 'devotion');

    await selectPopoverTheme(/Anime Sakura/i);
    expect(shell).toHaveAttribute('data-theme', 'anime');

    await selectPopoverTheme(/Midnight Galaxy/i);
    expect(shell).toHaveAttribute('data-theme', 'galaxy');

    await selectPopoverTheme(/Oceanic Cyan/i);
    expect(shell).toHaveAttribute('data-theme', 'ocean');

    await selectPopoverTheme(/Royal Emerald/i);
    expect(shell).toHaveAttribute('data-theme', 'emerald');

    await selectPopoverTheme(/Sunset Mango/i);
    expect(shell).toHaveAttribute('data-theme', 'sunset');

    await selectPopoverTheme(/Cyber Lavender/i);
    expect(shell).toHaveAttribute('data-theme', 'lavender');

    fireEvent.click(screen.getByRole('button', { name: /Theme Store/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Light Colours/i }));
    expect(shell).toHaveAttribute('data-theme', 'light');

    const orbitEl = screen.getByTestId('staff-eclipse-orbit');
    expect(orbitEl.querySelector('.orbit-wheel')).not.toBeNull();
    expect(orbitEl.querySelectorAll('line.orbit-arrow-flow').length).toBeGreaterThanOrEqual(7);
    expect(orbitEl.querySelectorAll('.orbit-arrow-inflow').length).toBeGreaterThanOrEqual(7);

    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Orbit Card to Card' }));

    await waitFor(() => {
      expect(screen.queryByTestId('app-sidebar')).not.toBeInTheDocument();
      expect(screen.getByText(/Vijayawada Card to Card Payment/i)).toBeInTheDocument();
    });
    expect(shell).toHaveAttribute('data-theme', 'light');

    fireEvent.click(screen.getByRole('button', { name: /Open navigation menu/i }));
    await waitFor(() => {
      expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Dashboard'));
    await waitFor(() => {
      expect(screen.getByTestId('staff-eclipse-orbit')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Orbit Credit Swipe' }));
    await waitFor(() => {
      expect(screen.queryByTestId('app-sidebar')).not.toBeInTheDocument();
      expect(screen.getByText(/New Swipe Entry/i)).toBeInTheDocument();
    });

    unmount();
  } finally {
    postSpy.mockRestore();
    getSpy.mockRestore();
    window.localStorage.removeItem('fastcash_auth_session');
    window.localStorage.removeItem('fastcash_theme');
  }
}, 20000);

test('Staff theme preference hydrates from DB on login, persists optimistically, and reverts on server error', async () => {
  window.localStorage.removeItem('fastcash_auth_session');
  window.localStorage.removeItem('fastcash_theme');

  const API = require('./api').default;
  const postSpy = jest.spyOn(axios, 'post').mockResolvedValueOnce({
    data: {
      authenticated: true,
      role: 'staff',
      username: 'kiran_theme',
      name: 'Kiran',
      branch: 'Vijayawada',
      category: 'Staff',
      preferred_theme: 'ocean',
      token: 'tok-kiran',
    },
  });
  const getSpy = jest.spyOn(API, 'get').mockImplementation((url) => {
    if (String(url).includes('my-permissions')) {
      return Promise.resolve({ data: { role: 'staff', can_access_billing: false, preferred_theme: 'ocean' } });
    }
    return Promise.resolve({ data: [] });
  });
  const patchSpy = jest.spyOn(API, 'patch').mockImplementation((url, body) => {
    if (String(url).includes('my-preferences/theme')) {
      if (body?.preferred_theme === 'sunset') {
        return Promise.reject({ response: { status: 400, data: { detail: 'Theme rejected by test.' } } });
      }
      return Promise.resolve({ data: { preferred_theme: body?.preferred_theme || 'classic' } });
    }
    return Promise.resolve({ data: {} });
  });

  try {
    const { container, unmount } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Branch Staff/i }));
    fireEvent.change(screen.getByPlaceholderText('staff'), { target: { value: 'kiran_theme' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'pass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Dashboard/i }));

    await waitFor(() => {
      expect(container.querySelector('.app-shell')).toHaveAttribute('data-theme', 'ocean');
      expect(screen.getByLabelText('Select Web Theme')).toHaveTextContent(/Oceanic Cyan/i);
    });

    fireEvent.click(screen.getByLabelText('Select Web Theme'));
    fireEvent.click(await screen.findByRole('option', { name: /GenZ Neon/i }));
    expect(container.querySelector('.app-shell')).toHaveAttribute('data-theme', 'genz');

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('my-preferences/theme/', { preferred_theme: 'genz' });
      expect(screen.getByText('Saved')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Theme Store/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Sunset Mango/i }));
    await waitFor(() => {
      expect(container.querySelector('.app-shell')).toHaveAttribute('data-theme', 'genz');
      expect(screen.getByText(/Theme rejected by test\./i)).toBeInTheDocument();
    });

    unmount();
  } finally {
    postSpy.mockRestore();
    getSpy.mockRestore();
    patchSpy.mockRestore();
    window.localStorage.removeItem('fastcash_auth_session');
    window.localStorage.removeItem('fastcash_theme');
  }
});

test('BillingManager Section 3 supports split customer charges: 2000 Cash + auto-fetched 1000 Central QR', async () => {
  const patchSpy = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { success: true } });
  const sampleCase = [
    {
      id: 211,
      date: '2026-12-09',
      branch: 'Vijayawada',
      employee_name: 'Pranith',
      customer_name: 'Suresh',
      customer_phone: '9988776655',
      total_bill_amount: '150000.00',
      total_paid_amount: '150000.00',
      pending_amount: '0.00',
      total_swipe_amount: '150000.00',
      swipe_splits: [{ id: 1, amount: 150000, gateway: 'PAYBIJILI 9', cust_rate: 2, cust_charge: 3000 }],
      total_customer_charges: '3000.00',
      charges_payment_mode: 'CASH',
      cc_bank: 'HDFC',
      card_type: 'VISA',
      cc_last_4: '1122',
    },
  ];

  try {
    render(
      <BillingManager
        billingTransactions={sampleCase}
        activeBranch="Vijayawada"
        role="team_lead"
        currentUser="Pranith"
        reloadData={jest.fn()}
        directory={[{ id: 1, name: 'Pranith', branch: 'Vijayawada' }]}
        platformCharges={[{ id: 1, name: 'PAYBIJILI 9', charge_value: '0.00' }]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit \/ Splits/i }));

    const custAmtInput = screen.getByLabelText('Customer Amount');
    expect(custAmtInput.value).toBe('3000.00');

    // Backspace and enter 2000 as Cash
    fireEvent.change(custAmtInput, { target: { value: '2000' } });
    expect(screen.getByText(/Remaining ₹1,000\.00/i)).toBeInTheDocument();

    // Switch to Central QR -> remaining 1000.00 is auto-fetched
    fireEvent.click(screen.getByRole('button', { name: /Central QR/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Customer Amount').value).toBe('1000.00');
      expect(screen.getByText(/Cash: ₹2,000\.00/i)).toBeInTheDocument();
      expect(patchSpy).toHaveBeenCalledWith(
        'http://127.0.0.1:8000/api/billing/211/',
        expect.objectContaining({
          charges_payment_mode: 'SPLIT',
          charges_splits: expect.arrayContaining([
            expect.objectContaining({ mode: 'CASH', amount: 2000 }),
            expect.objectContaining({ mode: 'CENTRAL_QR', amount: 1000 }),
          ]),
        })
      );
    });
  } finally {
    patchSpy.mockRestore();
  }
});

test('Team Lead sees StaffDashboard with Monthly Volume, Target without bar, and Brain Games', async () => {
  const StaffDashboard = require('./components/StaffDashboard').default;
  const GamesHub = require('./components/GamesHub').default;

  render(
    <StaffDashboard
      activeBranch="Vijayawada"
      role="team_lead"
      currentUser="Pranith"
      loginUsername="pranith"
      monthlyStats={{ totalVol: 125000, swipeVol: 100000, c2cVol: 25000, billVol: 0, totalCount: 5 }}
      pendingTransactionsCount={1}
      canAccessBilling={true}
      themeKey="classic"
      onNavigate={jest.fn()}
      onOrbitNavigate={jest.fn()}
    />
  );

  expect(screen.getByText(/Vijayawada Branch • Team Lead/i)).toBeInTheDocument();
  expect(screen.getByText(/Monthly Volume/i)).toBeInTheDocument();
  expect(await screen.findByText(/₹1,25,000\.00/i)).toBeInTheDocument();
  expect(screen.getByTestId('staff-eclipse-orbit')).toBeInTheDocument();

  render(<GamesHub />);
  expect(screen.getByText(/Fast Cash Brain Games/i)).toBeInTheDocument();
  expect(screen.getByText(/Brain Out \(EASY\)/i)).toBeInTheDocument();
  expect(screen.getByText(/Puzzle 1 \/ 15/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Clue/i })).not.toBeInTheDocument();

  // Plain question sentence without giveaway highlighted word buttons
  expect(screen.getByText(/The forest camp is freezing at night\. How can you make it warm\?/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /freezing/i })).not.toBeInTheDocument();

  // Dragging the decoy Ice Cube to wood does NOT solve the puzzle
  const iceCube = screen.getByRole('button', { name: 'Ice Cube' });
  fireEvent.mouseDown(iceCube, { clientX: 325, clientY: 162 });
  fireEvent.mouseMove(iceCube, { clientX: 205, clientY: 162 });
  fireEvent.mouseUp(iceCube, { clientX: 205, clientY: 162 });
  expect(screen.queryByText(/Solved!/i)).not.toBeInTheDocument();

  // Dragging Matchbox onto Camp Wood lights the fire and solves the puzzle
  const matchbox = screen.getByRole('button', { name: 'Matchbox' });
  fireEvent.mouseDown(matchbox, { clientX: 325, clientY: 92 });
  fireEvent.mouseMove(matchbox, { clientX: 205, clientY: 162 });
  fireEvent.mouseUp(matchbox, { clientX: 205, clientY: 162 });
  expect(screen.getByText(/Fire lit! The camp is warm and cozy\./i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Medium' }));
  expect(screen.getByText(/Brain Out \(MEDIUM\)/i)).toBeInTheDocument();
  expect(screen.getByText(/Puzzle 1 \/ 15/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Hard' }));
  expect(screen.getByText(/Brain Out \(HARD\)/i)).toBeInTheDocument();
  expect(screen.getByText(/Puzzle 1 \/ 15/i)).toBeInTheDocument();
});

test('TransactionsTable searches previous customer transactions by phone showing card details without profit for Staff and Team Lead', async () => {
  const getSpy = jest.spyOn(axios, 'get').mockResolvedValue({
    data: {
      found: true,
      customer_name: 'Ravi Kumar',
      customer_phone: '9848012345',
      previous_swipes_count: 1,
      previous_bills_count: 1,
      previous_c2c_count: 0,
      cards: [
        { last_4: '8899', bank: 'HDFC', network: 'VISA', variant: 'Regalia' },
        { last_4: '4455', bank: 'ICICI', network: 'MASTERCARD', variant: 'Sapphiro' },
      ],
      previous_transactions: [
        {
          record_type: 'CREDIT_SWIPE',
          record_label: 'Credit Swipe',
          id: 91,
          date: '2026-12-10',
          branch: 'Vijayawada',
          staff_name: 'Nithin',
          customer_name: 'Ravi Kumar',
          customer_phone: '9848012345',
          amount: '25000.00',
          customer_amount: '24375.00',
          customer_charge_rate: '2.50',
          gateway: 'BANKPAY',
          sub_gateway: 'PG 33',
          payment_method: 'IMPS',
          card_details: { bank: 'HDFC', network: 'VISA', variant: 'Regalia', last_4: '8899' },
          swipe_splits: [],
          settlement_status: 'SETTLED',
        },
      ],
    },
  });

  try {
    for (const role of ['staff', 'team_lead']) {
      const { unmount } = render(
        <TransactionsTable
          transactions={[]}
          currentSheet="Vijayawada"
          role={role}
          currentUser="Nithin"
          reloadData={jest.fn()}
        />
      );

      const searchInput = screen.getByLabelText(/Search Customer Transactions by Phone/i);
      fireEvent.change(searchInput, { target: { value: '9848012345' } });
      fireEvent.click(screen.getByRole('button', { name: /Search Number/i }));

      await waitFor(() => {
        expect(screen.getByText('Ravi Kumar')).toBeInTheDocument();
        expect(screen.getByText(/HDFC \/ VISA • \*\*\*\*8899/i)).toBeInTheDocument();
        expect(screen.getByText(/ICICI/i)).toBeInTheDocument();
        expect(screen.getByText(/\*\*\*\*4455/i)).toBeInTheDocument();
        expect(screen.queryByText(/Profit \(₹\)/i)).not.toBeInTheDocument();
      });
      unmount();
    }
  } finally {
    getSpy.mockRestore();
  }
});

test('Sidebar and Reports allow Staff and Team Lead to view Net Amount Reports across Last 7 Days, Last 3 Months, and All Time without profit', () => {
  const Sidebar = require('./components/Sidebar').default;
  const now = new Date();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayDate = fmt(now);
  const d3DaysAgo = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3));
  const d45DaysAgo = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 45));
  const d150DaysAgo = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 150));

  const { unmount: unmountSidebar } = render(
    <Sidebar
      role="staff"
      user="Nithin"
      currentTab="dashboard"
      setCurrentTab={jest.fn()}
      currentSheet="Vijayawada"
      setCurrentSheet={jest.fn()}
      onLogout={jest.fn()}
    />
  );
  expect(screen.getByRole('button', { name: /Reports/i })).toBeInTheDocument();
  expect(screen.queryByText('Reports & P&L')).not.toBeInTheDocument();
  unmountSidebar();

  const swipes = [
    { id: 1, date: todayDate, client_name: 'Nithin', amount: '10000.00', source_id: '9800.00', profit_made: '999.00' },
    { id: 2, date: d3DaysAgo, client_name: 'Nithin', amount: '20000.00', source_id: '19600.00', profit_made: '888.00' },
    { id: 3, date: d45DaysAgo, client_name: 'Nithin', amount: '30000.00', source_id: '29400.00', profit_made: '777.00' },
    { id: 4, date: d150DaysAgo, client_name: 'Nithin', amount: '40000.00', source_id: '39200.00', profit_made: '666.00' },
  ];

  render(
    <Reports
      transactions={swipes}
      billingTransactions={[]}
      cardToCardPayments={[]}
      expenses={[{ id: 1, expense_date: todayDate, amount: '500.00' }]}
      activeBranch="Vijayawada"
      role="team_lead"
    />
  );

  // All Time default shows ₹1,00,000.00 total volume & ₹98,000.00 net customer amount, with NO profit/P&L
  expect(screen.getByText(/Activity & Net Amount Reports/i)).toBeInTheDocument();
  expect(screen.queryByText(/Total Profit Realized/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Net P&L/i)).not.toBeInTheDocument();
  expect(screen.getAllByText('₹1,00,000.00').length).toBeGreaterThan(0);
  expect(screen.getAllByText('₹98,000.00').length).toBeGreaterThan(0);

  // Last 7 Days includes today + 3 days ago = 30,000
  fireEvent.click(screen.getByRole('button', { name: 'Last 7 Days' }));
  expect(screen.getAllByText('₹30,000.00').length).toBeGreaterThan(0);

  // Last 3 Months includes today + 3 days ago + 45 days ago = 60,000
  fireEvent.click(screen.getByRole('button', { name: 'Last 3 Months' }));
  expect(screen.getAllByText('₹60,000.00').length).toBeGreaterThan(0);

  // All Time restores 1,00,000
  fireEvent.click(screen.getByRole('button', { name: 'All Time' }));
  expect(screen.getAllByText('₹1,00,000.00').length).toBeGreaterThan(0);
});

test('TransactionsTable displays default quick date range buttons (Today, Last 7 Days, This Month, Last 3 Months, All Dates) and filters records', () => {
  const now = new Date();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayStr = new Date().toISOString().split('T')[0];
  const d4DaysAgo = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4));
  const d40DaysAgo = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 40));
  const d140DaysAgo = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 140));

  const txList = [
    { id: 1, date: todayStr, client_name: 'Nithin', customer_name: 'Today Cust', amount: '10000.00', profit_made: '100.00', branch: 'Vijayawada' },
    { id: 2, date: d4DaysAgo, client_name: 'Nithin', customer_name: 'Week Cust', amount: '15000.00', profit_made: '150.00', branch: 'Vijayawada' },
    { id: 3, date: d40DaysAgo, client_name: 'Nithin', customer_name: 'Quarter Cust', amount: '20000.00', profit_made: '200.00', branch: 'Vijayawada' },
    { id: 4, date: d140DaysAgo, client_name: 'Nithin', customer_name: 'Older Cust', amount: '25000.00', profit_made: '250.00', branch: 'Vijayawada' },
  ];

  render(
    <TransactionsTable
      transactions={txList}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  // Admin sees All Dates initially (all 4 rows)
  expect(screen.getByText('Today Cust')).toBeInTheDocument();
  expect(screen.getByText('Older Cust')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Last 7 Days' }));
  expect(screen.getByText('Today Cust')).toBeInTheDocument();
  expect(screen.getByText('Week Cust')).toBeInTheDocument();
  expect(screen.queryByText('Quarter Cust')).not.toBeInTheDocument();
  expect(screen.queryByText('Older Cust')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Last 3 Months' }));
  expect(screen.getByText('Quarter Cust')).toBeInTheDocument();
  expect(screen.queryByText('Older Cust')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'All Dates' }));
  expect(screen.getByText('Older Cust')).toBeInTheDocument();
});

test('TransactionsTable and CardToCardPayment floor customer payout to remove paise', () => {
  const { unmount } = render(
    <TransactionsTable
      transactions={[]}
      currentSheet="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );

  fireEvent.click(screen.getByText(/\+ New Swipe Entry/i));
  // 50000 - (50000 * 0.86428 / 100) = 49567.86 -> floored to 49567.00
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 99999/i), { target: { value: '50000' } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 1\.50/i), { target: { value: '0.86428' } });
  expect(screen.getByDisplayValue('₹ 49567.00')).toBeInTheDocument();
  unmount();

  render(
    <CardToCardPayment
      cardToCardPayments={[]}
      activeBranch="Vijayawada"
      role="admin"
      reloadData={jest.fn()}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: /\+ New Card to Card Payment/i }));
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 50000/i), { target: { value: '50000' } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 2\.50/i), { target: { value: '0.86428' } });
  expect(screen.getByDisplayValue('₹ 49567.00')).toBeInTheDocument();
});








