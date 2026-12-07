from decimal import Decimal
import datetime
from django.db import models

class Transaction(models.Model):
    title = models.CharField(max_length=200, blank=True, default='')
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    transaction_type = models.CharField(max_length=100, default='Income', blank=True)
    client_name = models.CharField(max_length=150, blank=True, default='')
    customer_name = models.CharField(max_length=150, blank=True, default='')
    source_id = models.CharField(max_length=100, blank=True, default='')
    payment_mode = models.CharField(max_length=100, blank=True, default='')
    sub_gateway = models.CharField(max_length=120, blank=True, default='')
    rate = models.DecimalField(max_digits=6, decimal_places=2, default=0.00, blank=True, null=True)
    original_charges = models.DecimalField(max_digits=6, decimal_places=2, default=0.00, blank=True, null=True)
    platform_charge = models.DecimalField(max_digits=10, decimal_places=2, default=0.00, blank=True, null=True)
    profit_made = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, blank=True, null=True)
    bank_issuer = models.CharField(max_length=255, blank=True, default='')
    network = models.CharField(max_length=100, blank=True, default='')
    card_variant = models.CharField(max_length=255, blank=True, default='')
    last_4_digits = models.CharField(max_length=120, blank=True, default='')
    payout_dest = models.CharField(max_length=150, blank=True, default='')
    swipe_splits = models.JSONField(default=list, blank=True)
    payout_splits = models.JSONField(default=list, blank=True)
    total_customer_paid = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    pending_customer_payout = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    wallet_settled = models.BooleanField(default=False)
    settled_wallet_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    date = models.DateField(default=datetime.date.today, blank=True)
    is_verified = models.BooleanField(default=False)

    def __str__(self):
        return f"[{self.branch}] {self.title or self.client_name} - {self.amount}"

class Directory(models.Model):
    name = models.CharField(max_length=150)
    username = models.CharField(max_length=100, blank=True, null=True, unique=True)
    password = models.CharField(max_length=128, blank=True, null=True, default='staff123')
    phone = models.CharField(max_length=20, blank=True, null=True)
    email = models.EmailField(blank=True, null=True)
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    category = models.CharField(max_length=50, default='Staff')
    monthly_salary = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    trusted_device_id = models.CharField(max_length=128, blank=True, default='')
    device_bound_at = models.DateTimeField(null=True, blank=True)
    recovery_code = models.CharField(max_length=128, blank=True, default='')
    can_access_billing = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.name} ({self.username or 'no-user'} - {self.branch}) - {'Active' if self.is_active else 'Inactive'}"

class PlatformCharge(models.Model):
    name = models.CharField(max_length=120, unique=True)
    charge_type = models.CharField(max_length=20, default='flat', choices=[('flat', 'Flat (₹)'), ('percent', 'Percentage (%)')])
    charge_value = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    sub_gateways = models.JSONField(default=list, blank=True)
    description = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.name} - {self.charge_value} ({self.charge_type})"

class BillingTransaction(models.Model):
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    date = models.DateField(default=datetime.date.today, blank=True)
    employee_name = models.CharField(max_length=150, blank=True, default='')
    customer_name = models.CharField(max_length=150, blank=True, default='')
    customer_phone = models.CharField(max_length=50, blank=True, default='')

    # Bill Payment (Paying the Card Due)
    total_bill_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    total_paid_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    pending_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    bill_status = models.CharField(max_length=50, default='PENDING', blank=True)
    bill_splits = models.JSONField(default=list, blank=True)

    # Card Swipe / Withdrawal (Rolling back the money)
    total_swipe_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    swipe_splits = models.JSONField(default=list, blank=True)

    # Credit Card Details
    cc_bank = models.CharField(max_length=100, blank=True, default='')
    card_type = models.CharField(max_length=100, blank=True, default='')
    cc_variant = models.CharField(max_length=100, blank=True, default='')
    cc_last_4 = models.CharField(max_length=20, blank=True, default='')
    mode_of_pay = models.CharField(max_length=100, blank=True, default='')

    # Charges & Profit
    customer_rate = models.DecimalField(max_digits=6, decimal_places=2, default=0.00, blank=True, null=True)
    our_rate = models.DecimalField(max_digits=6, decimal_places=2, default=0.00, blank=True, null=True)
    total_pg_charges = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, blank=True, null=True)
    total_profit = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, blank=True, null=True)
    total_customer_charges = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, blank=True, null=True)
    charges_payment_mode = models.CharField(max_length=30, blank=True, default='')
    charges_qr_account = models.CharField(max_length=255, blank=True, default='')
    include_pending_swipe = models.BooleanField(default=False)

    # Customer Payout from Website Wallet (Section 4)
    customer_payout_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    payout_gateway = models.CharField(max_length=100, blank=True, default='')
    payout_dest = models.CharField(max_length=150, blank=True, default='')
    payout_splits = models.JSONField(default=list, blank=True)
    total_customer_paid = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    pending_customer_payout = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    remarks = models.CharField(max_length=255, blank=True, default='NOT ANSWER')
    is_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        # Auto-calculate total paid from bill_splits if provided
        if self.bill_splits and isinstance(self.bill_splits, list):
            try:
                splits_sum = sum(float(s.get('amount', 0)) for s in self.bill_splits)
                self.total_paid_amount = Decimal(str(f"{splits_sum:.2f}"))
            except Exception:
                pass
        
        # Calculate pending amount
        try:
            total_bill = float(self.total_bill_amount or 0)
            total_paid = float(self.total_paid_amount or 0)
            pending = max(0.0, total_bill - total_paid)
            self.pending_amount = Decimal(f"{pending:.2f}")
            if pending <= 0.01 and total_bill > 0:
                self.bill_status = 'COMPLETED'
            elif total_paid > 0:
                self.bill_status = 'PARTIAL'
            else:
                self.bill_status = 'PENDING'
        except Exception:
            pass

        # Auto-calculate total swipe from swipe_splits if provided
        if self.swipe_splits and isinstance(self.swipe_splits, list):
            try:
                swipe_sum = sum(float(s.get('amount', 0)) for s in self.swipe_splits)
                self.total_swipe_amount = Decimal(str(f"{swipe_sum:.2f}"))
                profit_sum = sum(float(s.get('profit', 0)) for s in self.swipe_splits)
                if any(s.get('profit') is not None for s in self.swipe_splits):
                    self.total_profit = Decimal(f"{profit_sum:.2f}")
                pg_sum = sum(float(s.get('pg_charges', 0)) for s in self.swipe_splits)
                if any(s.get('pg_charges') is not None for s in self.swipe_splits):
                    self.total_pg_charges = Decimal(f"{pg_sum:.2f}")
            except Exception:
                pass

        super().save(*args, **kwargs)

    def __str__(self):
        return f"[{self.branch}] Billing: {self.customer_name} - Due: ₹{self.total_bill_amount} (Pending: ₹{self.pending_amount})"


class BillingApprovalRequest(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
    ]

    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    date = models.DateField(default=datetime.date.today, blank=True)
    requested_by = models.CharField(max_length=150, blank=True, default='')
    customer_name = models.CharField(max_length=150, blank=True, default='')
    customer_phone = models.CharField(max_length=50, blank=True, default='')
    cc_last_4 = models.CharField(max_length=20, blank=True, default='')
    cc_bank = models.CharField(max_length=100, blank=True, default='')
    card_type = models.CharField(max_length=100, blank=True, default='MASTER')
    cc_variant = models.CharField(max_length=100, blank=True, default='')
    total_bill_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    remarks = models.CharField(max_length=255, blank=True, default='NOT ANSWER')
    reason = models.CharField(max_length=255, blank=True, default='')
    status = models.CharField(max_length=20, default='PENDING', choices=STATUS_CHOICES)
    reviewed_by = models.CharField(max_length=150, blank=True, default='')
    reviewed_role = models.CharField(max_length=30, blank=True, default='')
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"[{self.branch}] Approval ({self.status}): {self.customer_phone or self.cc_last_4} by {self.requested_by}"


class BranchOfficeConfig(models.Model):
    branch = models.CharField(max_length=100, unique=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    radius_meters = models.PositiveIntegerField(default=100)
    allowed_ips = models.CharField(max_length=500, blank=True, default='')
    require_selfie = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"[{self.branch}] Geofence ({self.radius_meters}m)"


class AttendanceRecord(models.Model):
    STATUS_CHOICES = [
        ('PRESENT', 'Present'),
        ('HALF_DAY', 'Half Day'),
        ('ABSENT', 'Absent'),
        ('HOLIDAY', 'Holiday'),
        ('WEEK_OFF', 'Week Off'),
    ]

    employee = models.ForeignKey(Directory, on_delete=models.CASCADE, related_name='attendance_records')
    date = models.DateField(default=datetime.date.today)
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PRESENT')

    # Salary adjustments (Admin-controlled)
    debits = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    bonus = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    ot_hours = models.DecimalField(max_digits=6, decimal_places=2, default=0.00)
    ot_wages = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)

    # Anti-proxy & audit metadata
    device_id = models.CharField(max_length=128, blank=True, default='')
    ip_address = models.CharField(max_length=64, blank=True, default='')
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    location_verified = models.BooleanField(default=False)
    location_note = models.CharField(max_length=255, blank=True, default='')
    selfie_photo = models.FileField(upload_to='attendance_selfies/', blank=True, null=True)
    check_in_time = models.DateTimeField(auto_now_add=True)
    check_out_time = models.DateTimeField(null=True, blank=True)
    check_out_latitude = models.FloatField(null=True, blank=True)
    check_out_longitude = models.FloatField(null=True, blank=True)
    check_out_ip = models.CharField(max_length=64, blank=True, default='')
    check_out_location_verified = models.BooleanField(default=False)
    check_out_location_note = models.CharField(max_length=255, blank=True, default='')
    check_out_selfie_photo = models.FileField(upload_to='attendance_selfies/', blank=True, null=True)
    check_out_remarks = models.CharField(max_length=255, blank=True, default='')
    updated_at = models.DateTimeField(auto_now=True)
    marked_by = models.CharField(max_length=150, blank=True, default='')
    remarks = models.CharField(max_length=255, blank=True, default='')

    class Meta:
        unique_together = ('employee', 'date')
        ordering = ['-date', '-id']

    def __str__(self):
        return f"[{self.branch}] {self.employee.name} ({self.date}): {self.status}"


class Expense(models.Model):
    STATUS_CHOICES = [
        ('APPROVED', 'Approved'),
        ('PENDING', 'Pending'),
        ('REJECTED', 'Rejected'),
    ]

    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    logged_by = models.CharField(max_length=150)
    logged_by_username = models.CharField(max_length=100, blank=True, default='')
    logged_by_role = models.CharField(max_length=30, blank=True, default='staff')
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    expense_date = models.DateField(default=datetime.date.today)
    expense_time = models.TimeField(default=datetime.time(9, 0))
    remark = models.CharField(max_length=500, blank=True, default='')
    receipt = models.FileField(upload_to='expense_receipts/', blank=True, null=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='APPROVED')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-expense_date', '-expense_time', '-id']

    def __str__(self):
        return f"[{self.branch}] ₹{self.amount} by {self.logged_by} on {self.expense_date}"


class CardToCardPayment(models.Model):
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    date = models.DateField(default=datetime.date.today, blank=True)
    staff_name = models.CharField(max_length=150, blank=True, default='')
    customer_name = models.CharField(max_length=150, blank=True, default='')
    customer_phone = models.CharField(max_length=10, blank=True, default='')

    # Source Card (Swiped Card) & Gateway
    source_card_bank = models.CharField(max_length=100, blank=True, default='')
    source_card_network = models.CharField(max_length=100, blank=True, default='')
    source_card_last4 = models.CharField(max_length=4, blank=True, default='')
    gateway = models.CharField(max_length=100, blank=True, default='')
    sub_gateway = models.CharField(max_length=120, blank=True, default='')

    # Target Card (Bill Paid To)
    target_card_bank = models.CharField(max_length=100, blank=True, default='')
    target_card_network = models.CharField(max_length=100, blank=True, default='')
    target_card_last4 = models.CharField(max_length=4, blank=True, default='')

    # Amounts & Charges
    principal_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    customer_charge_rate = models.DecimalField(max_digits=6, decimal_places=2, default=0.00)
    customer_payout_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    our_charge_rate = models.DecimalField(max_digits=6, decimal_places=2, default=0.00, blank=True, null=True)
    platform_charge = models.DecimalField(max_digits=10, decimal_places=2, default=0.00, blank=True, null=True)
    profit_made = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, blank=True, null=True)

    payment_method = models.CharField(max_length=100, blank=True, default='IMPS')
    payout_gateway = models.CharField(max_length=100, blank=True, default='')
    payout_splits = models.JSONField(default=list, blank=True)
    total_customer_paid = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    pending_customer_payout = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    wallet_settled = models.BooleanField(default=True)
    settled_wallet_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    remarks = models.CharField(max_length=255, blank=True, default='')
    is_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-id']

    def __str__(self):
        return f"[{self.branch}] C2C: {self.source_card_last4} -> {self.target_card_last4} (₹{self.principal_amount})"


class CompanyBankAccount(models.Model):
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    account_no = models.CharField(max_length=64)
    ifsc_code = models.CharField(max_length=32)
    account_holder_name = models.CharField(max_length=150)
    bank_name = models.CharField(max_length=150)
    is_active = models.BooleanField(default=True)
    created_by = models.CharField(max_length=150, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['bank_name', 'account_holder_name', '-id']

    def __str__(self):
        return f"[{self.branch}] {self.bank_name} ({self.account_no}) - {self.account_holder_name}"


class WalletLedgerEntry(models.Model):
    ENTRY_TYPE_CHOICES = [
        ('ADD', 'Add Money'),
        ('DEDUCT', 'Transfer to Account'),
    ]
    WALLET_SCOPE_CHOICES = [
        ('SWIPE', 'Swipe & Card-to-Card'),
        ('BILLING', 'Credit Bill Payment'),
        ('CASH', 'Cash Wallet'),
        ('QR', 'Central QR Wallet'),
    ]
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    wallet_scope = models.CharField(max_length=20, choices=WALLET_SCOPE_CHOICES, default='SWIPE')
    gateway = models.CharField(max_length=100)
    entry_type = models.CharField(max_length=20, choices=ENTRY_TYPE_CHOICES, default='ADD')
    amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    bank_account = models.ForeignKey(
        CompanyBankAccount,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='wallet_transfers',
    )
    account_no = models.CharField(max_length=64, blank=True, default='')
    ifsc_code = models.CharField(max_length=32, blank=True, default='')
    account_holder_name = models.CharField(max_length=150, blank=True, default='')
    bank_name = models.CharField(max_length=150, blank=True, default='')
    note = models.CharField(max_length=255, blank=True, default='')
    created_by = models.CharField(max_length=150, blank=True, default='')
    date = models.DateField(default=datetime.date.today)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-id']

    def __str__(self):
        return f"[{self.branch}] {self.gateway} {self.entry_type} ₹{self.amount} on {self.date}"


class CustomerDebtCharge(models.Model):
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    billing_transaction = models.OneToOneField(
        BillingTransaction,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='debt_charge',
    )
    staff_name = models.CharField(max_length=150, blank=True, default='')
    customer_name = models.CharField(max_length=150, blank=True, default='')
    customer_phone = models.CharField(max_length=20, blank=True, default='')
    card_info = models.CharField(max_length=200, blank=True, default='')
    amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    date = models.DateField(default=datetime.date.today)
    note = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-id']

    def __str__(self):
        return f"[{self.branch}] Debt: {self.customer_name} ({self.customer_phone}) - ₹{self.amount}"


class CustomerDebtPayment(models.Model):
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    customer_name = models.CharField(max_length=150, blank=True, default='')
    customer_phone = models.CharField(max_length=20, blank=True, default='')
    staff_name = models.CharField(max_length=150, blank=True, default='')
    amount_paid = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    payment_date = models.DateField(default=datetime.date.today)
    payment_time = models.TimeField(default=datetime.time(9, 0))
    payment_mode = models.CharField(max_length=50, blank=True, default='CASH')
    qr_account_details = models.CharField(max_length=255, blank=True, default='')
    remark = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-payment_date', '-payment_time', '-id']

    def __str__(self):
        return f"[{self.branch}] Debt Paid: {self.customer_name} ₹{self.amount_paid} by {self.staff_name}"


class RegisteredCustomer(models.Model):
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=10, unique=True)
    email = models.EmailField(blank=True, default='')
    address = models.CharField(max_length=300, blank=True, default='')
    aadhaar_number = models.CharField(max_length=20, blank=True, default='')
    aadhaar_document = models.FileField(upload_to='kyc_documents/aadhaar/', blank=True, null=True)
    pan_number = models.CharField(max_length=20, blank=True, default='')
    pan_document = models.FileField(upload_to='kyc_documents/pan/', blank=True, null=True)
    registered_by = models.CharField(max_length=150, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f"[{self.branch}] {self.full_name} ({self.phone})"


class RegisteredCustomerCard(models.Model):
    customer = models.ForeignKey(
        RegisteredCustomer,
        on_delete=models.CASCADE,
        related_name='cards',
    )
    bank_name = models.CharField(max_length=100)
    card_network = models.CharField(max_length=50, blank=True, default='RUPAY')
    card_variant = models.CharField(max_length=120, blank=True, default='')
    last_4_digits = models.CharField(max_length=4)
    added_by = models.CharField(max_length=150, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f"{self.customer.full_name} - {self.bank_name} [{self.last_4_digits}]"


class PendingTransactionDraft(models.Model):
    ENTRY_TYPE_CHOICES = [
        ('SWIPE', 'Credit Swipe'),
        ('CARD_TO_CARD', 'Card to Card'),
        ('BILLING', 'Credit Bill Payment'),
    ]
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('COMPLETED', 'Completed'),
    ]

    draft_key = models.CharField(max_length=128, unique=True)
    branch = models.CharField(max_length=100, default='Vijayawada', blank=True)
    entry_type = models.CharField(max_length=30, choices=ENTRY_TYPE_CHOICES, default='SWIPE')
    staff_name = models.CharField(max_length=150, blank=True, default='')
    username = models.CharField(max_length=100, blank=True, default='')
    customer_name = models.CharField(max_length=150, blank=True, default='')
    customer_phone = models.CharField(max_length=20, blank=True, default='')
    amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    gateway = models.CharField(max_length=100, blank=True, default='')
    form_data = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    date = models.DateField(default=datetime.date.today)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']

    def __str__(self):
        return f"[{self.branch}] Draft ({self.entry_type}): {self.customer_name or self.customer_phone or self.draft_key}"





