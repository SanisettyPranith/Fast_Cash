from rest_framework import serializers
from .models import (
    Transaction,
    Directory,
    PlatformCharge,
    BillingTransaction,
    BillingApprovalRequest,
    BranchOfficeConfig,
    AttendanceRecord,
    Expense,
    CardToCardPayment,
    CompanyBankAccount,
    WalletLedgerEntry,
    CustomerDebtCharge,
    CustomerDebtPayment,
    RegisteredCustomer,
    RegisteredCustomerCard,
    PendingTransactionDraft,
    CashShiftClose,
    SalaryPayout,
    InternalMessage,
    AuditLog,
    InactivityConfig,
    InactivityAlert,
    BackdatedEntryApproval,
    EmployeeTarget,
    AchievementBonus,
    BankOption,
)


def _requester_meta(context):
    request = context.get('request') if context else None
    if not request:
        return '', ''
    role = (request.headers.get('X-User-Role') or request.query_params.get('role') or '').strip().lower()
    username = (request.headers.get('X-User-Name') or request.query_params.get('username') or '').strip()
    return role, username


def _is_restricted_role(context):
    role, _ = _requester_meta(context)
    return role in ('staff', 'team_lead')


class TransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Transaction
        fields = '__all__'

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if _is_restricted_role(self.context):
            data.pop('platform_charge', None)
            data.pop('profit_made', None)
            if isinstance(data.get('swipe_splits'), list):
                sanitized_swipes = []
                for sw in data['swipe_splits']:
                    if isinstance(sw, dict):
                        s_copy = dict(sw)
                        s_copy.pop('pg_charges', None)
                        s_copy.pop('profit', None)
                        sanitized_swipes.append(s_copy)
                    else:
                        sanitized_swipes.append(sw)
                data['swipe_splits'] = sanitized_swipes
        return data


class DirectorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Directory
        fields = '__all__'

    def validate_monthly_salary(self, value):
        if value is None or value < 0:
            raise serializers.ValidationError("Monthly salary cannot be negative.")
        return value

    def validate(self, attrs):
        # Mandatory monthly_salary (> 0) when creating a new Employee / Team Lead account
        if self.instance is None:
            salary = attrs.get('monthly_salary')
            category = str(attrs.get('category') or 'Staff').strip().lower()
            if category != 'admin' and (salary is None or float(salary) <= 0):
                raise serializers.ValidationError({
                    'monthly_salary': 'SALARY / MONTH (₹) * is mandatory and must be greater than 0.'
                })
        return super().validate(attrs)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        role, req_username = _requester_meta(self.context)
        if role in ('staff', 'team_lead'):
            data.pop('recovery_code', None)
            own_user = (instance.username or '').strip().lower()
            own_name = (instance.name or '').strip().lower()
            req_clean = (req_username or '').strip().lower()
            is_self = bool(req_clean and req_clean in (own_user, own_name))
            if not is_self:
                data.pop('monthly_salary', None)
                data.pop('trusted_device_id', None)
                data.pop('device_bound_at', None)
                data.pop('password', None)
        return data


class PlatformChargeSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlatformCharge
        fields = '__all__'

    def validate_sub_gateways(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError("sub_gateways must be a list.")
        cleaned = []
        for item in value:
            if not isinstance(item, dict):
                raise serializers.ValidationError("Each sub-gateway entry must be an object.")
            name = str(item.get('name') or '').strip().upper()
            if not name:
                raise serializers.ValidationError("Each sub-gateway must have a name.")
            try:
                pct = float(item.get('charge_percent', 0) or 0)
            except (TypeError, ValueError):
                raise serializers.ValidationError(f"Invalid charge_percent for sub-gateway '{name}'.")
            if pct < 0:
                raise serializers.ValidationError(f"charge_percent for '{name}' cannot be negative.")
            cleaned.append({
                'name': name,
                'charge_percent': round(pct, 4),
            })
        return cleaned

    def validate_slab_rules(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError("slab_rules must be a list.")
        cleaned = []
        for item in value:
            if not isinstance(item, dict):
                continue
            try:
                min_amt = float(item.get('min_amount', 0) or 0)
                max_amt = float(item.get('max_amount', 0) or 0)
                extra_pct = float(item.get('extra_percent', 0) or 0)
                flat_fee = float(item.get('flat_fee', 0) or 0)
            except (TypeError, ValueError):
                raise serializers.ValidationError("Invalid numeric values in slab_rules.")
            cleaned.append({
                'min_amount': round(max(0.0, min_amt), 2),
                'max_amount': round(max(0.0, max_amt), 2),
                'extra_percent': round(extra_pct, 4),
                'flat_fee': round(flat_fee, 2),
            })
        return cleaned

    def validate_network_rates(self, value):
        if value is None:
            return {}
        if not isinstance(value, dict):
            raise serializers.ValidationError("network_rates must be an object.")
        cleaned = {}
        for k, v in value.items():
            key = str(k or '').strip().upper()
            if not key or v in ('', None):
                continue
            try:
                cleaned[key] = round(float(v), 4)
            except (TypeError, ValueError):
                raise serializers.ValidationError(f"Invalid rate for network '{key}'.")
        return cleaned


class BillingTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = BillingTransaction
        fields = '__all__'

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if _is_restricted_role(self.context):
            data.pop('total_pg_charges', None)
            data.pop('total_profit', None)
            if isinstance(data.get('swipe_splits'), list):
                sanitized_swipes = []
                for sw in data['swipe_splits']:
                    if isinstance(sw, dict):
                        sw_copy = dict(sw)
                        sw_copy.pop('pg_charges', None)
                        sw_copy.pop('profit', None)
                        sanitized_swipes.append(sw_copy)
                    else:
                        sanitized_swipes.append(sw)
                data['swipe_splits'] = sanitized_swipes
        return data

    def validate(self, attrs):
        total_bill = attrs.get('total_bill_amount')
        if total_bill is None and self.instance:
            total_bill = self.instance.total_bill_amount

        bill_splits = attrs.get('bill_splits')
        if bill_splits is None and self.instance:
            bill_splits = self.instance.bill_splits

        if bill_splits is not None:
            if not isinstance(bill_splits, list):
                raise serializers.ValidationError({"detail": "bill_splits must be a list."})
            splits_sum = sum(float(s.get('amount', 0)) for s in bill_splits)
            total_bill_val = float(total_bill or 0)
            if total_bill_val > 0 and splits_sum > (total_bill_val + 0.01):
                raise serializers.ValidationError({
                    "detail": f"Total payment splits (₹{splits_sum:,.2f}) cannot exceed total card bill due of ₹{total_bill_val:,.2f}."
                })

        swipe_splits = attrs.get('swipe_splits')
        if swipe_splits is None and self.instance:
            swipe_splits = self.instance.swipe_splits

        if swipe_splits is not None:
            if not isinstance(swipe_splits, list):
                raise serializers.ValidationError({"detail": "swipe_splits must be a list."})

            def _swipe_principal(sw):
                if not isinstance(sw, dict):
                    return 0.0
                amt = float(sw.get('amount') or 0)
                is_wc = bool(sw.get('with_charges')) or str(sw.get('swipe_mode') or '').strip().upper() == 'WITH_CHARGES'
                if not is_wc:
                    return amt
                cust_r = float(sw.get('cust_rate') or 0)
                p = cust_r / 100.0
                factor = 1.0 + p + (p * p)
                expected_base = round(amt / factor, 2) if cust_r > 0 else amt
                if sw.get('base_amount') is not None:
                    return max(float(sw.get('base_amount') or 0), max(0.0, expected_base - 0.05))
                if sw.get('cust_charge') is not None:
                    return max(max(0.0, amt - float(sw.get('cust_charge') or 0)), max(0.0, expected_base - 0.05))
                return expected_base

            swipe_principal_sum = sum(_swipe_principal(s) for s in swipe_splits)
            total_bill_val = float(total_bill or 0)
            if total_bill_val > 0 and swipe_principal_sum > (total_bill_val + 0.01):
                raise serializers.ValidationError({
                    "detail": f"Total card swipe principal (₹{swipe_principal_sum:,.2f}) cannot exceed total card bill due of ₹{total_bill_val:,.2f}."
                })

        return super().validate(attrs)


class BillingApprovalRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = BillingApprovalRequest
        fields = '__all__'


class BranchOfficeConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = BranchOfficeConfig
        fields = '__all__'


class AttendanceRecordSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.name', read_only=True)
    employee_username = serializers.CharField(source='employee.username', read_only=True)
    employee_category = serializers.CharField(source='employee.category', read_only=True)
    selfie_url = serializers.SerializerMethodField()
    check_out_selfie_url = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceRecord
        fields = '__all__'

    def get_selfie_url(self, obj):
        if not obj.selfie_photo:
            return None
        url = obj.selfie_photo.url
        request = self.context.get('request') if self.context else None
        return request.build_absolute_uri(url) if request else url

    def get_check_out_selfie_url(self, obj):
        if not obj.check_out_selfie_photo:
            return None
        url = obj.check_out_selfie_photo.url
        request = self.context.get('request') if self.context else None
        return request.build_absolute_uri(url) if request else url


class ExpenseSerializer(serializers.ModelSerializer):
    receipt_url = serializers.SerializerMethodField()
    expense_time = serializers.TimeField(required=False)

    class Meta:
        model = Expense
        fields = '__all__'
        read_only_fields = ('logged_by', 'logged_by_username', 'logged_by_role', 'created_at', 'updated_at')

    def get_receipt_url(self, obj):
        if not obj.receipt:
            return None
        url = obj.receipt.url
        request = self.context.get('request') if self.context else None
        return request.build_absolute_uri(url) if request else url

    def validate_amount(self, value):
        if value is None or float(value) <= 0:
            raise serializers.ValidationError("Expense amount must be greater than ₹0.")
        return value


class CardToCardPaymentSerializer(serializers.ModelSerializer):
    principal_account_label = serializers.SerializerMethodField()

    class Meta:
        model = CardToCardPayment
        fields = '__all__'

    def get_principal_account_label(self, obj):
        acc = getattr(obj, 'principal_account', None)
        if not acc:
            return ''
        tail = str(acc.account_no or '')[-4:]
        return f"{acc.bank_name} ({'****' + tail if tail else ''})".strip()

    def validate_customer_phone(self, value):
        digits = ''.join(c for c in str(value or '') if c.isdigit())
        if len(digits) != 10:
            raise serializers.ValidationError('Customer mobile number must be strictly 10 digits.')
        return digits

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if _is_restricted_role(self.context):
            data.pop('platform_charge', None)
            data.pop('profit_made', None)
        return data


class CompanyBankAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = CompanyBankAccount
        fields = '__all__'

    def validate_account_no(self, value):
        clean = str(value or '').strip()
        if not clean:
            raise serializers.ValidationError("Account number is required.")
        return clean

    def validate_ifsc_code(self, value):
        clean = str(value or '').strip().upper()
        if not clean:
            raise serializers.ValidationError("IFSC code is required.")
        return clean

    def validate_account_holder_name(self, value):
        clean = str(value or '').strip().upper()
        if not clean:
            raise serializers.ValidationError("Account holder name is required.")
        return clean

    def validate_bank_name(self, value):
        clean = str(value or '').strip().upper()
        if not clean:
            raise serializers.ValidationError("Bank name is required.")
        return clean


class WalletLedgerEntrySerializer(serializers.ModelSerializer):
    class Meta:
        model = WalletLedgerEntry
        fields = '__all__'

    def validate_amount(self, value):
        if value is None or float(value) <= 0:
            raise serializers.ValidationError("Amount must be greater than ₹0.")
        return value


class CustomerDebtChargeSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerDebtCharge
        fields = '__all__'


class CustomerDebtPaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerDebtPayment
        fields = '__all__'


class RegisteredCustomerCardSerializer(serializers.ModelSerializer):
    class Meta:
        model = RegisteredCustomerCard
        fields = '__all__'

    def validate_bank_name(self, value):
        clean = str(value or '').strip().upper()
        if not clean:
            raise serializers.ValidationError("Bank name is required.")
        return clean

    def validate_last_4_digits(self, value):
        digits = ''.join(c for c in str(value or '') if c.isdigit())
        if len(digits) != 4:
            raise serializers.ValidationError("Card last 4 digits must be strictly 4 digits.")
        return digits


class RegisteredCustomerSerializer(serializers.ModelSerializer):
    cards = RegisteredCustomerCardSerializer(many=True, read_only=True)
    aadhaar_document_url = serializers.SerializerMethodField()
    pan_document_url = serializers.SerializerMethodField()

    class Meta:
        model = RegisteredCustomer
        fields = '__all__'

    def _build_file_url(self, file_field):
        if not file_field:
            return None
        url = file_field.url
        request = self.context.get('request') if self.context else None
        return request.build_absolute_uri(url) if request else url

    def get_aadhaar_document_url(self, obj):
        return self._build_file_url(obj.aadhaar_document)

    def get_pan_document_url(self, obj):
        return self._build_file_url(obj.pan_document)

    def validate_phone(self, value):
        digits = ''.join(c for c in str(value or '') if c.isdigit())
        if len(digits) != 10:
            raise serializers.ValidationError("Customer mobile number must be strictly 10 digits.")
        return digits


class PendingTransactionDraftSerializer(serializers.ModelSerializer):
    class Meta:
        model = PendingTransactionDraft
        fields = '__all__'


class CashShiftCloseSerializer(serializers.ModelSerializer):
    class Meta:
        model = CashShiftClose
        fields = '__all__'


class SalaryPayoutSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.name', read_only=True)
    employee_username = serializers.CharField(source='employee.username', read_only=True)
    employee_category = serializers.CharField(source='employee.category', read_only=True)

    class Meta:
        model = SalaryPayout
        fields = '__all__'


class InternalMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = InternalMessage
        fields = '__all__'
        read_only_fields = ('sender_name', 'sender_role', 'acknowledged_by', 'replies', 'created_at', 'updated_at')


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = '__all__'


class InactivityConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = InactivityConfig
        fields = '__all__'


class InactivityAlertSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.name', read_only=True)
    employee_username = serializers.CharField(source='employee.username', read_only=True)
    employee_category = serializers.CharField(source='employee.category', read_only=True)
    employee_role = serializers.CharField(source='employee.category', read_only=True)
    alert_type = serializers.SerializerMethodField()
    display_title = serializers.SerializerMethodField()

    class Meta:
        model = InactivityAlert
        fields = '__all__'

    def get_alert_type(self, obj):
        return 'ABSENT' if str(obj.episode_key or '').endswith(':ABSENT') else 'IDLE'

    def get_display_title(self, obj):
        name = obj.employee.name if obj.employee else f"Employee #{obj.employee_id}"
        if self.get_alert_type(obj) == 'ABSENT':
            return f"{name} Absent"
        return name


class BackdatedEntryApprovalSerializer(serializers.ModelSerializer):
    class Meta:
        model = BackdatedEntryApproval
        fields = '__all__'
        read_only_fields = (
            'requested_by',
            'requested_username',
            'requested_role',
            'reviewed_by',
            'reviewed_role',
            'reviewed_at',
            'used_entity_id',
            'created_at',
            'updated_at',
        )


class EmployeeTargetSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.name', read_only=True)

    class Meta:
        model = EmployeeTarget
        fields = '__all__'

    def validate_milestone_tiers(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError('milestone_tiers must be a list.')
        cleaned = []
        for idx, item in enumerate(value):
            if not isinstance(item, dict):
                continue
            try:
                threshold = float(item.get('threshold', 0) or 0)
                bonus_amt = float(item.get('bonus_amount', 0) or 0)
            except (TypeError, ValueError):
                raise serializers.ValidationError('Invalid threshold or bonus_amount in milestone_tiers.')
            if threshold <= 0:
                continue
            label = str(item.get('label') or f'Milestone {threshold:g}').strip()
            cleaned.append({
                'label': label,
                'threshold': round(threshold, 2),
                'bonus_amount': round(max(0.0, bonus_amt), 2),
            })
        cleaned.sort(key=lambda x: x['threshold'])
        return cleaned


class AchievementBonusSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.name', read_only=True)
    target_title = serializers.CharField(source='target.title', read_only=True)
    synced_to_salary = serializers.SerializerMethodField()

    class Meta:
        model = AchievementBonus
        fields = '__all__'

    def get_synced_to_salary(self, obj):
        return obj.status == 'PAID'


class BankOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = BankOption
        fields = '__all__'

    def validate_name(self, value):
        clean = ' '.join(str(value or '').strip().upper().split())
        if not clean:
            raise serializers.ValidationError('Bank name is required.')
        qs = BankOption.objects.filter(name__iexact=clean)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(f'Bank "{clean}" already exists.')
        return clean




