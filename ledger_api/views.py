import datetime
import io
import csv
import os
import re
import math
import base64
import uuid
import calendar
from decimal import Decimal, ROUND_FLOOR
from zoneinfo import ZoneInfo
import openpyxl
from rest_framework import viewsets, status
from rest_framework.decorators import api_view, action
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django.core import signing
from django.core.files.base import ContentFile
from django.db import models
from django.db.models.functions import Lower, Replace
from django.http import HttpResponse
from django.utils import timezone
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
from .serializers import (
    TransactionSerializer,
    DirectorySerializer,
    PlatformChargeSerializer,
    BillingTransactionSerializer,
    BillingApprovalRequestSerializer,
    BranchOfficeConfigSerializer,
    AttendanceRecordSerializer,
    ExpenseSerializer,
    CardToCardPaymentSerializer,
    CompanyBankAccountSerializer,
    WalletLedgerEntrySerializer,
    CustomerDebtChargeSerializer,
    CustomerDebtPaymentSerializer,
    RegisteredCustomerSerializer,
    RegisteredCustomerCardSerializer,
    PendingTransactionDraftSerializer,
    CashShiftCloseSerializer,
    SalaryPayoutSerializer,
    InternalMessageSerializer,
    AuditLogSerializer,
    InactivityConfigSerializer,
    InactivityAlertSerializer,
    BackdatedEntryApprovalSerializer,
    EmployeeTargetSerializer,
    AchievementBonusSerializer,
    BankOptionSerializer,
)

def normalize_col(header):
    if not header:
        return ''
    h = str(header).strip().lower()
    h = h.replace('(₹)', '').replace('₹', '').replace('(%)', '').replace('%', '').replace('/', ' ').replace('_', ' ')
    h = ' '.join(h.split())
    if 'date' in h:
        return 'date'
    if 'branch' in h:
        return 'branch'
    if 'staff' in h or 'employee' in h or 'client' in h:
        return 'employee_name'
    if 'customer name' in h or h == 'customer' or h == 'name':
        return 'customer_name'
    if 'customer amount' in h or h == 'source id':
        return 'customer_amount'
    if 'phone' in h or 'mobile' in h or 'number' in h:
        return 'customer_phone'
    if 'due' in h or 'total bill' in h or 'bill amount' in h:
        return 'total_bill_amount'
    if 'paid' in h or 'payment' in h:
        if 'split' in h or 'tranche' in h:
            return 'bill_splits'
        return 'total_paid_amount'
    if 'pending' in h:
        return 'pending_amount'
    if 'swipe' in h:
        if 'split' in h:
            return 'swipe_splits'
        return 'total_swipe_amount'
    if 'status' in h and 'remark' not in h:
        return 'bill_status'
    if 'platform' in h or 'website' in h or 'gateway' in h or 'mode' in h:
        return 'platform'
    if 'principal' in h or h == 'amount':
        return 'amount'
    if 'customer charge' in h or h == 'rate':
        return 'customer_charges'
    if 'original charge' in h:
        return 'original_charges'
    if 'platform charge' in h or 'pg charge' in h:
        return 'platform_charge'
    if 'profit' in h:
        return 'total_profit'
    if 'bank' in h or 'issuer' in h:
        return 'cc_bank'
    if 'network' in h or 'card type' in h or h == 'type':
        return 'card_type'
    if 'variant' in h:
        return 'cc_variant'
    if 'last 4' in h or 'last4' in h:
        return 'cc_last_4'
    if 'payout' in h:
        return 'payout_dest'
    if 'verified' in h:
        return 'card_verified'
    if 'remark' in h or 'call' in h:
        return 'remarks'
    return h

def parse_decimal_safe(val):
    if val is None:
        return Decimal('0.00')
    s = str(val).replace('₹', '').replace(',', '').replace('%', '').strip()
    try:
        f = float(s)
        return Decimal(f"{f:.2f}")
    except (ValueError, TypeError):
        return Decimal('0.00')

def floor_rupees(val):
    """Round an INR amount down to whole rupees (removing paise)."""
    try:
        d = Decimal(str(val or 0)).quantize(Decimal('0.01'))
    except Exception:
        d = parse_decimal_safe(val)
    if d <= Decimal('0.00'):
        return Decimal('0.00')
    return d.to_integral_value(rounding=ROUND_FLOOR).quantize(Decimal('0.01'))

def parse_date_str(val):
    if isinstance(val, (datetime.date, datetime.datetime)):
        return val.date() if isinstance(val, datetime.datetime) else val
    if not val or not str(val).strip():
        return datetime.date.today()
    s = str(val).strip()
    m1 = re.match(r'^(\d{4})-(\d{1,2})-(\d{1,2})', s)
    if m1:
        try:
            return datetime.date(int(m1.group(1)), int(m1.group(2)), int(m1.group(3)))
        except ValueError:
            pass
    m2 = re.match(r'^(\d{1,2})[-/](\d{1,2})[-/](\d{4})', s)
    if m2:
        try:
            return datetime.date(int(m2.group(3)), int(m2.group(2)), int(m2.group(1)))
        except ValueError:
            pass
    return datetime.date.today()

def parse_bill_splits(splits_str, row_date):
    if not splits_str or not str(splits_str).strip():
        return []
    splits = []
    items = [s.strip() for s in str(splits_str).split(';') if s.strip()]
    for idx, item in enumerate(items, 1):
        if ':' in item:
            parts = item.split(':', 1)
            gw = parts[0].strip()
            amt = parse_decimal_safe(parts[1])
        else:
            gw = 'CENTRAL QR'
            amt = parse_decimal_safe(item)
        splits.append({
            'tranche_number': idx,
            'amount': float(amt),
            'gateway': gw or 'CENTRAL QR',
            'date': str(row_date),
        })
    return splits

def parse_swipe_splits(splits_str):
    if not splits_str or not str(splits_str).strip():
        return []
    splits = []
    items = [s.strip() for s in str(splits_str).split(';') if s.strip()]
    for idx, item in enumerate(items, 1):
        gw = 'BANK PAY'
        profit = 0.0
        rest = item
        if ':' in item:
            parts = item.split(':', 1)
            gw = parts[0].strip()
            rest = parts[1].strip()
        p_match = re.search(r'\(P:\s*₹?([\d\.]+)\)', rest, re.IGNORECASE)
        if p_match:
            try:
                profit = float(p_match.group(1))
            except ValueError:
                profit = 0.0
            rest = re.sub(r'\(P:\s*₹?[\d\.]+\)', '', rest).strip()
        amt = parse_decimal_safe(rest)
        splits.append({
            'swipe_number': idx,
            'amount': float(amt),
            'gateway': gw or 'BANK PAY',
            'profit': float(profit),
            'customer_rate': 0.0,
            'our_rate': 0.0,
            'pg_charges': 0.0,
        })
    return splits

def extract_rows_from_file(uploaded_file, filename=''):
    fname = (filename or getattr(uploaded_file, 'name', '') or '').lower()
    if fname.endswith('.xlsx') or fname.endswith('.xls'):
        wb = openpyxl.load_workbook(uploaded_file, data_only=True)
        ws = wb.active
        raw_rows = list(ws.iter_rows(values_only=True))
        if not raw_rows:
            return []
        return [list(r) for r in raw_rows if any(c is not None and str(c).strip() != '' for c in r)]
    else:
        raw_bytes = uploaded_file.read()
        try:
            text = raw_bytes.decode('utf-8-sig')
        except UnicodeDecodeError:
            try:
                text = raw_bytes.decode('utf-8')
            except UnicodeDecodeError:
                text = raw_bytes.decode('latin-1')
        reader = csv.reader(io.StringIO(text))
        return [row for row in reader if any(str(c).strip() != '' for c in row)]

AUTH_TOKEN_SALT = 'fastcash-auth-token-v1'


def issue_auth_token(role, branch, username):
    return signing.dumps(
        {
            'role': (role or 'staff').strip().lower(),
            'branch': (branch or 'Vijayawada').strip(),
            'username': (username or '').strip(),
        },
        salt=AUTH_TOKEN_SALT,
    )


def get_requester_info(request):
    auth_header = (request.headers.get('Authorization') or '').strip()
    if auth_header.lower().startswith('bearer '):
        raw_token = auth_header[7:].strip()
        if raw_token:
            try:
                payload = signing.loads(raw_token, salt=AUTH_TOKEN_SALT, max_age=86400)
                role = str(payload.get('role') or '').strip().lower()
                user_branch = str(payload.get('branch') or '').strip()
                username = str(payload.get('username') or '').strip()
                if role == 'staff' and username:
                    staff_member = Directory.objects.filter(
                        models.Q(username__iexact=username) | models.Q(name__iexact=username)
                    ).first()
                    if staff_member and staff_member.branch:
                        user_branch = staff_member.branch
                elif role in ('admin', 'team_lead'):
                    req_branch = (request.headers.get('X-User-Branch') or request.query_params.get('user_branch') or '').strip()
                    if req_branch:
                        user_branch = req_branch
                return role, user_branch, username
            except Exception:
                pass

    role = (request.headers.get('X-User-Role') or request.query_params.get('role') or '').strip().lower()
    user_branch = (request.headers.get('X-User-Branch') or request.query_params.get('user_branch') or '').strip()
    username = (request.headers.get('X-User-Name') or request.query_params.get('username') or '').strip()
    if role == 'staff' and username:
        staff_member = Directory.objects.filter(
            models.Q(username__iexact=username) | models.Q(name__iexact=username)
        ).first()
        if staff_member and staff_member.branch:
            user_branch = staff_member.branch
    return role, user_branch, username


def log_audit_event(request, action, entity_type, entity_id='', summary='', branch='', details=None):
    try:
        clean_action = str(action or '').strip().upper()
        if clean_action == 'CREATE':
            return
        role, user_branch, username = get_requester_info(request)
        actor = username or ('Administrator' if role == 'admin' else (role or 'System'))
        AuditLog.objects.create(
            branch=(branch or user_branch or 'Vijayawada').strip(),
            actor_name=str(actor)[:150],
            actor_role=str(role or 'system')[:30],
            action=str(action)[:40],
            entity_type=str(entity_type)[:60],
            entity_id=str(entity_id or '')[:60],
            summary=str(summary or '')[:300],
            details=details if isinstance(details, dict) else {},
            ip_address=get_client_ip(request) if request else '',
        )
    except Exception:
        pass


def touch_employee_activity(role, username, activity_dt=None):
    if role not in ('staff', 'team_lead') or not username:
        return
    try:
        emp = resolve_logged_in_employee(username)
        if emp:
            ts = activity_dt or timezone.now()
            emp.last_activity_at = ts
            emp.save(update_fields=['last_activity_at'])
            InactivityAlert.objects.filter(
                employee=emp,
                status__in=['ACTIVE', 'ACKNOWLEDGED'],
            ).update(status='RESOLVED', updated_at=timezone.now())
    except Exception:
        pass


def enforce_backdated_entry_permission(request, entry_type, target_date, branch='', summary=''):
    if not target_date:
        return None
    if isinstance(target_date, str):
        parsed = parse_date_str(target_date)
    else:
        parsed = target_date
    today = datetime.date.today()
    if not parsed or parsed >= today:
        return None

    role, user_branch, username = get_requester_info(request)
    if role in ('admin', ''):
        return None

    branch_val = (branch or user_branch or 'Vijayawada').strip()
    approval_id = request.data.get('backdate_approval_id')
    if approval_id:
        approval = BackdatedEntryApproval.objects.filter(
            id=approval_id,
            status='APPROVED',
            target_date=parsed,
        ).first()
        if approval:
            return approval

    tokens = get_user_identity_tokens(username)
    user_q = models.Q()
    for tok in tokens:
        user_q |= models.Q(requested_username__iexact=tok) | models.Q(requested_by__iexact=tok)

    matching_qs = BackdatedEntryApproval.objects.filter(
        status='APPROVED',
        target_date=parsed,
        entry_type__in=[str(entry_type).upper(), 'ANY'],
        branch__iexact=branch_val,
    )
    if tokens:
        matching_qs = matching_qs.filter(user_q)
    approval = matching_qs.order_by('-id').first()
    if approval:
        return approval

    if role == 'team_lead' and (request.data.get('backdate_reason') or request.data.get('team_lead_override')):
        emp = resolve_logged_in_employee(username)
        actor_name = emp.name if (emp and emp.name) else (username or 'Team Lead')
        approval = BackdatedEntryApproval.objects.create(
            branch=branch_val,
            entry_type=str(entry_type).upper(),
            target_date=parsed,
            requested_by=actor_name,
            requested_username=username or actor_name,
            requested_role='team_lead',
            reason=str(request.data.get('backdate_reason') or 'Team Lead backdated entry').strip()[:300],
            payload_summary=str(summary or '')[:300],
            status='APPROVED',
            reviewed_by=actor_name,
            reviewed_role='team_lead',
            reviewed_at=timezone.now(),
        )
        return approval

    raise PermissionDenied(
        f'Team Lead permission required: {parsed.isoformat()} is a backdated date. Request approval from a Team Lead before committing.'
    )


def mark_backdate_approval_used(request, approval, entity_type, entity_id):
    if not approval:
        return
    try:
        approval.status = 'USED'
        approval.used_entity_id = f"{entity_type}#{entity_id}"
        approval.save(update_fields=['status', 'used_entity_id', 'updated_at'])
        log_audit_event(
            request,
            'BACKDATE_COMMIT',
            entity_type,
            entity_id=entity_id,
            branch=approval.branch,
            summary=f"Committed backdated {entity_type}#{entity_id} for {approval.target_date} (requested by {approval.requested_by}, approved by {approval.reviewed_by})",
            details={
                'approval_id': approval.id,
                'target_date': str(approval.target_date),
                'requested_by': approval.requested_by,
                'reviewed_by': approval.reviewed_by,
                'reviewed_role': approval.reviewed_role,
            },
        )
    except Exception:
        pass


def evaluate_target_progress(emp, target):
    ident = emp.username or emp.name
    tx_qs = filter_queryset_by_user_field(
        Transaction.objects.filter(date__gte=target.start_date, date__lte=target.end_date).exclude(
            settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK']
        ),
        'client_name',
        ident,
    )
    bill_qs = filter_queryset_by_user_field(
        BillingTransaction.objects.filter(date__gte=target.start_date, date__lte=target.end_date).exclude(
            settlement_status__in=['FAILED', 'REFUNDED']
        ),
        'employee_name',
        ident,
    )
    c2c_qs = filter_queryset_by_user_field(
        CardToCardPayment.objects.filter(date__gte=target.start_date, date__lte=target.end_date).exclude(
            settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK']
        ),
        'staff_name',
        ident,
    )
    if target.branch and target.branch.upper() != 'ALL':
        tx_qs = tx_qs.filter(branch__iexact=target.branch)
        bill_qs = bill_qs.filter(branch__iexact=target.branch)
        c2c_qs = c2c_qs.filter(branch__iexact=target.branch)

    tx_count = tx_qs.count() + bill_qs.count() + c2c_qs.count()
    swipe_volume = sum((float(t.amount or 0) for t in tx_qs), 0.0)
    bill_volume = sum(
        (float(b.total_swipe_amount or 0) if float(b.total_swipe_amount or 0) > 0 else float(b.total_bill_amount or 0) for b in bill_qs),
        0.0,
    )
    c2c_volume = sum((float(c.principal_amount or 0) for c in c2c_qs), 0.0)
    total_volume = swipe_volume + bill_volume + c2c_volume
    total_profit = (
        sum((float(t.profit_made or 0) for t in tx_qs), 0.0)
        + sum((float(b.total_profit or 0) for b in bill_qs), 0.0)
        + sum((float(c.profit_made or 0) for c in c2c_qs), 0.0)
    )

    if target.metric_type == 'TX_COUNT':
        current_value = float(tx_count)
    elif target.metric_type == 'PROFIT':
        current_value = round(total_profit, 2)
    else:
        current_value = round(total_volume, 2)

    target_val = float(target.target_value or 0)
    progress_pct = round(min(100.0, (current_value / target_val) * 100.0), 2) if target_val > 0 else 0.0
    target_achieved = target_val > 0 and current_value >= target_val

    tiers_out = []
    tiers = target.milestone_tiers if isinstance(target.milestone_tiers, list) else []
    for t in tiers:
        if not isinstance(t, dict):
            continue
        thresh = float(t.get('threshold') or 0)
        bonus_amt = float(t.get('bonus_amount') or 0)
        label = str(t.get('label') or f'Milestone {thresh:g}')
        tiers_out.append({
            'label': label,
            'threshold': thresh,
            'bonus_amount': bonus_amt,
            'unlocked': thresh > 0 and current_value >= thresh,
        })

    return {
        'current_value': current_value,
        'target_value': target_val,
        'progress_percent': progress_pct,
        'target_achieved': target_achieved,
        'tx_count': tx_count,
        'swipe_count': tx_qs.count(),
        'bill_count': bill_qs.count(),
        'c2c_count': c2c_qs.count(),
        'volume': round(total_volume, 2),
        'swipe_volume': round(swipe_volume, 2),
        'bill_volume': round(bill_volume, 2),
        'c2c_volume': round(c2c_volume, 2),
        'profit': round(total_profit, 2),
        'milestone_tiers': tiers_out,
    }


def sync_target_achievements(target, granted_by='System', employees=None):
    if employees is not None:
        emps = list(employees)
    elif target.employee:
        emps = [target.employee]
    else:
        qs = Directory.objects.exclude(category__iexact='Admin').filter(is_active=True)
        if target.branch and target.branch.upper() != 'ALL':
            qs = qs.filter(branch__iexact=target.branch)
        emps = list(qs)

    created_list = []
    month_tag = target.end_date.strftime('%Y-%m') if target.end_date else datetime.date.today().strftime('%Y-%m')
    for emp in emps:
        prog = evaluate_target_progress(emp, target)
        if prog['target_achieved'] and float(target.target_bonus_amount or 0) > 0:
            m_key = f"TARGET:{target.id}:EMP:{emp.id}:MAIN"
            obj, created = AchievementBonus.objects.get_or_create(
                milestone_key=m_key,
                defaults={
                    'employee': emp,
                    'target': target,
                    'branch': emp.branch or target.branch or 'Vijayawada',
                    'title': f"Target Achieved: {target.title}",
                    'metric_value_achieved': Decimal(str(prog['current_value'])),
                    'bonus_amount': Decimal(str(target.target_bonus_amount)),
                    'month': month_tag,
                    'status': 'EARNED',
                    'granted_by': granted_by,
                },
            )
            if created:
                created_list.append(obj)

        for idx, tier in enumerate(prog['milestone_tiers']):
            if tier['unlocked'] and tier['bonus_amount'] > 0:
                m_key = f"TARGET:{target.id}:EMP:{emp.id}:TIER:{idx}:{tier['threshold']:g}"
                obj, created = AchievementBonus.objects.get_or_create(
                    milestone_key=m_key,
                    defaults={
                        'employee': emp,
                        'target': target,
                        'branch': emp.branch or target.branch or 'Vijayawada',
                        'title': f"{target.title} — {tier['label']}",
                        'metric_value_achieved': Decimal(str(prog['current_value'])),
                        'bonus_amount': Decimal(str(tier['bonus_amount'])),
                        'month': month_tag,
                        'status': 'EARNED',
                        'granted_by': granted_by,
                    },
                )
                if created:
                    created_list.append(obj)
    return created_list


def get_user_identity_tokens(username):
    clean = (username or '').strip()
    if not clean:
        return []
    tokens = {clean.lower(), re.sub(r'\s+', '', clean.lower())}
    emp = Directory.objects.filter(
        models.Q(username__iexact=clean) | models.Q(name__iexact=clean)
    ).first()
    if emp:
        if emp.name:
            n = emp.name.strip().lower()
            tokens.add(n)
            tokens.add(re.sub(r'\s+', '', n))
        if emp.username:
            u = emp.username.strip().lower()
            tokens.add(u)
            tokens.add(re.sub(r'\s+', '', u))
    return [t for t in tokens if t]


def filter_queryset_by_user_field(queryset, field_name, username):
    tokens = get_user_identity_tokens(username)
    if not tokens:
        return queryset
    compact_ann = f"_compact_{field_name}"
    queryset = queryset.annotate(**{compact_ann: Replace(Lower(field_name), models.Value(' '), models.Value(''))})
    user_q = models.Q()
    for tok in tokens:
        user_q |= models.Q(**{f"{field_name}__iexact": tok}) | models.Q(**{compact_ann: tok})
    return queryset.filter(user_q)


VALID_THEMES = (
    'classic',
    'galaxy',
    'genz',
    'devotion',
    'anime',
    'baby_pink',
    'light',
    'ocean',
    'emerald',
    'sunset',
    'lavender',
)


def _find_directory_user(role, username):
    clean = (username or '').strip()
    if clean:
        rec = Directory.objects.filter(
            models.Q(username__iexact=clean) | models.Q(name__iexact=clean)
        ).first()
        if rec:
            return rec
    if role == 'admin' or clean.lower() == 'admin':
        return Directory.objects.filter(
            models.Q(username__iexact='admin') | models.Q(category__iexact='Admin')
        ).first()
    if role == 'team_lead' or clean.lower() == 'teamlead':
        return Directory.objects.filter(
            models.Q(username__iexact='teamlead') | models.Q(name__iexact='Team Lead')
        ).first()
    return None


def resolve_user_preferred_theme(role, username):
    rec = _find_directory_user(role, username)
    theme = (getattr(rec, 'preferred_theme', '') or 'classic').strip().lower()
    return theme if theme in VALID_THEMES else 'classic'


def resolve_user_billing_access(role, username):
    if role in ('admin', 'team_lead', ''):
        return True
    if role == 'staff':
        clean = (username or '').strip()
        if not clean:
            return False
        emp = Directory.objects.filter(
            models.Q(username__iexact=clean) | models.Q(name__iexact=clean)
        ).first()
        return bool(emp and emp.can_access_billing)
    return False

def resolve_gateway_charges(gateway_name, sub_gateway_name='', payment_method='', principal=Decimal('0.00'), network='', card_region='DOMESTIC', pc_cache=None):
    gw_clean = (gateway_name or '').strip()
    sub_clean = (sub_gateway_name or '').strip().lower()
    pm_clean = (payment_method or '').strip().upper()
    net_clean = (network or '').strip().upper()
    region_clean = (card_region or 'DOMESTIC').strip().upper()
    principal_dec = Decimal(str(principal or 0))

    our_rate = Decimal('0.00')
    gateway_fee = Decimal('0.00')

    if not gw_clean:
        return our_rate, gateway_fee

    if isinstance(pc_cache, dict):
        pc = pc_cache.get(gw_clean.lower())
    else:
        pc = PlatformCharge.objects.filter(name__iexact=gw_clean).first()
    if not pc:
        return our_rate, gateway_fee

    if sub_clean and isinstance(pc.sub_gateways, list):
        for sub in pc.sub_gateways:
            if isinstance(sub, dict) and str(sub.get('name') or '').strip().lower() == sub_clean:
                try:
                    our_rate = Decimal(str(sub.get('charge_percent', 0) or 0)).quantize(Decimal('0.01'))
                except Exception:
                    our_rate = Decimal('0.00')
                break

    if isinstance(pc.network_rates, dict) and pc.network_rates:
        if our_rate == Decimal('0.00') and net_clean and net_clean in pc.network_rates:
            try:
                our_rate = Decimal(str(pc.network_rates[net_clean] or 0)).quantize(Decimal('0.01'))
            except Exception:
                pass
        if region_clean == 'INTERNATIONAL' and 'INTERNATIONAL_SURCHARGE' in pc.network_rates:
            try:
                our_rate = (our_rate + Decimal(str(pc.network_rates['INTERNATIONAL_SURCHARGE'] or 0))).quantize(Decimal('0.01'))
            except Exception:
                pass

    # Apply IMPS / gateway fee unless payment method explicitly specifies a non-IMPS rail
    # (and the gateway itself is not that named rail)
    non_imps_methods = {'NEFT', 'RTGS', 'UPI', 'CASH'}
    if pm_clean in non_imps_methods and pc.name.strip().upper() != pm_clean:
        gateway_fee = Decimal('0.00')
    else:
        val = Decimal(str(pc.charge_value or 0))
        if pc.charge_type == 'percent':
            gateway_fee = (principal_dec * (val / Decimal('100'))).quantize(Decimal('0.01'))
        else:
            gateway_fee = val.quantize(Decimal('0.01'))

    # Optional amount slab rules
    if isinstance(pc.slab_rules, list) and principal_dec > Decimal('0.00'):
        p_float = float(principal_dec)
        for slab in pc.slab_rules:
            if not isinstance(slab, dict):
                continue
            min_a = float(slab.get('min_amount') or 0)
            max_a = float(slab.get('max_amount') or 0)
            if p_float >= min_a and (max_a <= 0 or p_float <= max_a):
                try:
                    our_rate = (our_rate + Decimal(str(slab.get('extra_percent') or 0))).quantize(Decimal('0.01'))
                    gateway_fee = (gateway_fee + Decimal(str(slab.get('flat_fee') or 0))).quantize(Decimal('0.01'))
                except Exception:
                    pass
                break

    return our_rate, gateway_fee


DEFAULT_GATEWAYS = [
    {
        'name': 'N1 PAY',
        'charge_type': 'flat',
        'charge_value': Decimal('20.00'),
        'description': 'N1 Pay portal transfer & IMPS charges (₹20/-).',
        'sub_gateways': [
            {'name': 'N TRAVEL', 'charge_percent': 1.56},
            {'name': 'TRAVEL', 'charge_percent': 1.60},
            {'name': 'E PAY BUSINESS', 'charge_percent': 2.40},
            {'name': 'TUTION FEES', 'charge_percent': 1.60},
            {'name': 'BUSINESS', 'charge_percent': 1.60},
        ],
    },
    {
        'name': 'BANKPAY',
        'charge_type': 'flat',
        'charge_value': Decimal('30.00'),
        'description': 'BankPay portal & IMPS charges (₹30/-).',
        'sub_gateways': [
            {'name': 'QR', 'charge_percent': 0.85},
            {'name': 'PG 33', 'charge_percent': 2.25},
        ],
    },
    {
        'name': 'DIGISEVA',
        'charge_type': 'flat',
        'charge_value': Decimal('20.00'),
        'description': 'DigiSeva payment gateway & IMPS charges (₹20/-).',
        'sub_gateways': [
            {'name': 'EDUCATION', 'charge_percent': 1.56},
            {'name': 'PG 2', 'charge_percent': 1.60},
            {'name': 'ROYAL TRAVEL', 'charge_percent': 1.99},
        ],
    },
    {
        'name': 'FINKEDA',
        'charge_type': 'flat',
        'charge_value': Decimal('15.00'),
        'description': 'Finkeda gateway & IMPS charges (₹15/-).',
        'sub_gateways': [
            {'name': 'ELITE', 'charge_percent': 1.60},
            {'name': 'GOLD', 'charge_percent': 2.93},
        ],
    },
    {
        'name': 'PAYBIJILI 9',
        'charge_type': 'flat',
        'charge_value': Decimal('0.00'),
        'description': 'PayBijili 9 gateway tiers.',
        'sub_gateways': [
            {'name': 'STANDARD', 'charge_percent': 1.80},
            {'name': 'PREMIUM', 'charge_percent': 2.25},
        ],
    },
]


class TransactionViewSet(viewsets.ModelViewSet):
    serializer_class = TransactionSerializer

    def _enrich_transaction_data(self, validated_data, role):
        amount = Decimal(str(validated_data.get('amount') or 0))
        rate = Decimal(str(validated_data.get('rate') or 0))
        gateway_name = validated_data.get('payment_mode') or ''
        sub_gateway_name = validated_data.get('sub_gateway') or ''
        payment_method = validated_data.get('payout_dest') or ''
        card_network = validated_data.get('network') or ''
        card_region = validated_data.get('card_region') or 'DOMESTIC'
        settlement_st = str(validated_data.get('settlement_status') or 'SETTLED').strip().upper()
        is_failed_or_rev = settlement_st in ('FAILED', 'REVERSED', 'CHARGEBACK')

        is_restricted = role in ('staff', 'team_lead')
        raw_swipe_splits = validated_data.get('swipe_splits')

        if isinstance(raw_swipe_splits, list) and len(raw_swipe_splits) > 0:
            pc_cache = {str(p.name or '').strip().lower(): p for p in PlatformCharge.objects.all()}
            clean_swipe_splits = []
            seen_ids = set()
            total_swiped = Decimal('0.00')
            total_profit = Decimal('0.00')
            total_pg_fee = Decimal('0.00')
            total_settled = Decimal('0.00')
            total_cust_charge = Decimal('0.00')
            has_per_split_cust_rate = False
            weighted_orig_sum = Decimal('0.00')
            fallback_dt = str(validated_data.get('date') or datetime.date.today().isoformat()).strip()

            for s in raw_swipe_splits:
                if not isinstance(s, dict):
                    continue
                sp_id = s.get('id')
                if sp_id is not None and sp_id in seen_ids:
                    continue
                sp_amt = parse_decimal_safe(s.get('amount'))
                if sp_amt <= Decimal('0.00'):
                    continue
                sp_amt = sp_amt.quantize(Decimal('0.01'))
                if sp_id is not None:
                    seen_ids.add(sp_id)

                sp_gw = str(s.get('gateway') or gateway_name or '').strip().upper()
                sp_sub = str(s.get('sub_gateway') or '').strip()
                sp_pm = str(s.get('payment_method') or payment_method or '').strip()
                sp_net = str(s.get('network') or card_network or '').strip()

                raw_sp_cust_rate = s.get('cust_rate')
                if raw_sp_cust_rate not in (None, ''):
                    sp_cust_rate = parse_decimal_safe(raw_sp_cust_rate)
                    has_per_split_cust_rate = True
                else:
                    sp_cust_rate = rate

                sp_cust_charge = (sp_amt * (sp_cust_rate / Decimal('100'))).quantize(Decimal('0.01'))

                explicit_split_orig = s.get('orig_rate')
                if is_restricted or explicit_split_orig is None:
                    sp_our_rate, sp_fee = resolve_gateway_charges(
                        sp_gw, sp_sub, sp_pm, sp_amt, network=sp_net, card_region=card_region, pc_cache=pc_cache
                    )
                else:
                    sp_our_rate = Decimal(str(explicit_split_orig or 0))
                    sp_fee = (
                        Decimal(str(s.get('pg_charges') or 0))
                        if s.get('pg_charges') is not None
                        else Decimal('0.00')
                    )

                sp_gross = sp_amt * ((sp_cust_rate - sp_our_rate) / Decimal('100'))
                sp_profit = Decimal('0.00') if is_failed_or_rev else (sp_gross - sp_fee).quantize(Decimal('0.01'))
                sp_settled = Decimal('0.00') if is_failed_or_rev else max(
                    Decimal('0.00'),
                    (sp_amt - (sp_amt * (sp_our_rate / Decimal('100'))) - sp_fee).quantize(Decimal('0.01')),
                )
                sp_dt = str(s.get('date') or fallback_dt).strip()

                split_entry = {
                    'id': sp_id if sp_id is not None else len(clean_swipe_splits) + 1,
                    'gateway': sp_gw,
                    'sub_gateway': sp_sub,
                    'amount': float(sp_amt),
                    'cust_rate': float(sp_cust_rate),
                    'cust_charge': float(sp_cust_charge),
                    'orig_rate': float(sp_our_rate),
                    'pg_charges': float(sp_fee),
                    'profit': float(sp_profit),
                    'settled_amount': float(sp_settled),
                    'date': sp_dt,
                }
                for card_key in ('card_last4', 'bank_issuer', 'network', 'card_variant'):
                    if s.get(card_key):
                        split_entry[card_key] = str(s.get(card_key)).strip()
                clean_swipe_splits.append(split_entry)
                total_swiped += sp_amt
                total_profit += sp_profit
                total_pg_fee += sp_fee
                total_settled += sp_settled
                total_cust_charge += sp_cust_charge
                weighted_orig_sum += sp_amt * sp_our_rate

            if clean_swipe_splits:
                if amount > Decimal('0.00') and total_swiped > amount + Decimal('0.01'):
                    raise ValidationError({
                        'swipe_splits': f'Total swiped ₹{total_swiped} exceeds Principal Amount ₹{amount}.'
                    })
                if amount <= Decimal('0.00'):
                    amount = total_swiped
                    validated_data['amount'] = total_swiped

                if has_per_split_cust_rate and total_swiped > Decimal('0.00'):
                    eff_rate = ((total_cust_charge / total_swiped) * Decimal('100')).quantize(Decimal('0.01'))
                    validated_data['rate'] = eff_rate
                    cust_amt = floor_rupees(amount - total_cust_charge)
                    validated_data['source_id'] = str(cust_amt)
                else:
                    cust_amt = floor_rupees(amount - (amount * (rate / Decimal('100'))))
                    if not validated_data.get('source_id'):
                        validated_data['source_id'] = str(cust_amt)

                validated_data['swipe_splits'] = clean_swipe_splits
                validated_data['payment_mode'] = clean_swipe_splits[0]['gateway']
                validated_data['sub_gateway'] = clean_swipe_splits[0]['sub_gateway']
                validated_data['original_charges'] = (
                    (weighted_orig_sum / total_swiped).quantize(Decimal('0.01'))
                    if total_swiped > 0
                    else Decimal('0.00')
                )
                validated_data['platform_charge'] = total_pg_fee.quantize(Decimal('0.01'))
                validated_data['profit_made'] = Decimal('0.00') if is_failed_or_rev else total_profit.quantize(Decimal('0.01'))
                if is_failed_or_rev:
                    validated_data['wallet_settled'] = False
                    validated_data['settled_wallet_amount'] = Decimal('0.00')
                elif validated_data.get('wallet_settled'):
                    validated_data['settled_wallet_amount'] = total_settled.quantize(Decimal('0.01'))
                return validated_data

        cust_amt = floor_rupees(amount - (amount * (rate / Decimal('100'))))
        if not validated_data.get('source_id'):
            validated_data['source_id'] = str(cust_amt)

        explicit_orig = validated_data.get('original_charges')
        if is_restricted or explicit_orig is None:
            our_rate, gateway_fee = resolve_gateway_charges(
                gateway_name, sub_gateway_name, payment_method, amount, network=card_network, card_region=card_region
            )
            gross_profit = (amount - cust_amt) - (amount * (our_rate / Decimal('100')))
            net_profit = Decimal('0.00') if is_failed_or_rev else (gross_profit - gateway_fee).quantize(Decimal('0.01'))
            validated_data['original_charges'] = our_rate
            validated_data['platform_charge'] = gateway_fee
            validated_data['profit_made'] = net_profit
            effective_our_rate = our_rate
            effective_gateway_fee = gateway_fee
        else:
            effective_our_rate = Decimal(str(explicit_orig or 0))
            effective_gateway_fee = Decimal(str(validated_data.get('platform_charge') or 0))
            if is_failed_or_rev:
                validated_data['profit_made'] = Decimal('0.00')

        if is_failed_or_rev:
            validated_data['wallet_settled'] = False
            validated_data['settled_wallet_amount'] = Decimal('0.00')
        elif validated_data.get('wallet_settled'):
            settled_amt = (
                amount - (amount * (effective_our_rate / Decimal('100'))) - effective_gateway_fee
            ).quantize(Decimal('0.01'))
            validated_data['settled_wallet_amount'] = max(Decimal('0.00'), settled_amt)
        return validated_data

    def _compute_payout_summary(self, cust_amt, raw_splits, explicit_splits_provided, fallback_date='', default_user=''):
        cust_amt_dec = Decimal(str(cust_amt or 0)).quantize(Decimal('0.01'))
        if not explicit_splits_provided:
            return [], cust_amt_dec, Decimal('0.00')

        clean_splits = []
        total_paid = Decimal('0.00')
        if isinstance(raw_splits, list):
            for s in raw_splits:
                if not isinstance(s, dict):
                    continue
                amt = parse_decimal_safe(s.get('amount'))
                if amt <= Decimal('0.00'):
                    continue
                gw = str(s.get('gateway') or '').strip().upper()
                pm = str(s.get('payment_method') or '').strip().upper()
                dt = str(s.get('date') or fallback_date or datetime.date.today().isoformat()).strip()
                by = str(s.get('added_by') or default_user or '').strip()
                sp_entry = {
                    'gateway': gw,
                    'payment_method': pm,
                    'amount': float(amt.quantize(Decimal('0.01'))),
                    'date': dt,
                    'added_by': by,
                }
                for opt_k in ('account_no', 'ifsc', 'bank_name', 'account_holder_name'):
                    if s.get(opt_k):
                        sp_entry[opt_k] = str(s.get(opt_k)).strip()
                clean_splits.append(sp_entry)
                total_paid += amt.quantize(Decimal('0.01'))

        total_paid = total_paid.quantize(Decimal('0.01'))
        pending = max(Decimal('0.00'), (cust_amt_dec - total_paid).quantize(Decimal('0.01')))
        return clean_splits, total_paid, pending

    def perform_create(self, serializer):
        role, _, username = get_requester_info(self.request)
        vd = dict(serializer.validated_data)
        tx_target_date = vd.get('date') or datetime.date.today()
        backdate_approval = enforce_backdated_entry_permission(
            self.request,
            'SWIPE',
            tx_target_date,
            branch=vd.get('branch') or '',
            summary=f"Credit Swipe ₹{vd.get('amount') or 0} for {vd.get('customer_name') or vd.get('title') or ''}",
        )
        if role in ('staff', 'team_lead') and username and not vd.get('client_name'):
            emp = resolve_logged_in_employee(username)
            vd['client_name'] = emp.name if (emp and emp.name) else username
        enriched = self._enrich_transaction_data(vd, role)
        enriched['created_by_role'] = role or 'staff'
        cust_amt = parse_decimal_safe(enriched.get('source_id')) or floor_rupees(
            Decimal(str(enriched.get('amount') or 0))
            - (Decimal(str(enriched.get('amount') or 0)) * (Decimal(str(enriched.get('rate') or 0)) / Decimal('100')))
        )
        explicit_splits_provided = 'payout_splits' in self.request.data
        raw_splits = serializer.validated_data.get('payout_splits') if explicit_splits_provided else []
        tx_date = enriched.get('date') or datetime.date.today()
        date_str = tx_date.isoformat() if hasattr(tx_date, 'isoformat') else str(tx_date)
        clean_splits, total_paid, pending = self._compute_payout_summary(
            cust_amt, raw_splits, explicit_splits_provided, fallback_date=date_str, default_user=username
        )
        enriched['payout_splits'] = clean_splits
        enriched['total_customer_paid'] = total_paid
        enriched['pending_customer_payout'] = pending
        if clean_splits and not enriched.get('payout_dest'):
            methods = [s['payment_method'] for s in clean_splits if s.get('payment_method')]
            if methods:
                enriched['payout_dest'] = ', '.join(dict.fromkeys(methods))
        tx = serializer.save(**enriched)
        mark_backdate_approval_used(self.request, backdate_approval, 'Transaction', tx.id)
        touch_employee_activity(role, username or tx.client_name, tx.created_at)
        log_audit_event(
            self.request,
            'CREATE',
            'Transaction',
            entity_id=tx.id,
            branch=tx.branch,
            summary=f"Created Credit Swipe ₹{tx.amount} for {tx.customer_name or tx.title}",
            details={'amount': float(tx.amount or 0), 'gateway': tx.payment_mode, 'status': tx.settlement_status},
        )

        # Auto-save any new card (including another card from the same bank or multi-card swipe splits) onto RegisteredCustomer if matched by phone
        try:
            import re
            phone_hay = f"{tx.title or ''} {tx.payout_dest or ''} {tx.source_id or ''}"
            phone_match = re.search(r'\b(\d{10})\b', phone_hay)
            if phone_match:
                reg_cust = RegisteredCustomer.objects.filter(phone=phone_match.group(1)).first()
                if reg_cust:
                    cards_to_register = []
                    for sw in (tx.swipe_splits if isinstance(tx.swipe_splits, list) else []):
                        if isinstance(sw, dict) and sw.get('card_last4'):
                            cards_to_register.append((
                                sw.get('card_last4'),
                                sw.get('bank_issuer'),
                                sw.get('network'),
                                sw.get('card_variant'),
                            ))
                    if not cards_to_register and tx.last_4_digits:
                        cards_to_register.append((tx.last_4_digits, tx.bank_issuer, tx.network, tx.card_variant))
                    for raw_l4, raw_bk, raw_net, raw_var in cards_to_register:
                        last4_clean = ''.join(c for c in str(raw_l4 or '') if c.isdigit())[-4:]
                        bank_clean = str(raw_bk or '').strip().upper()
                        if len(last4_clean) == 4 and bank_clean and not reg_cust.cards.filter(last_4_digits__iexact=last4_clean).exists():
                            RegisteredCustomerCard.objects.create(
                                customer=reg_cust,
                                bank_name=bank_clean,
                                card_network=str(raw_net or 'RUPAY').strip().upper(),
                                card_variant=str(raw_var or '').strip(),
                                last_4_digits=last4_clean,
                                added_by=_resolve_session_staff_name(self.request),
                            )
        except Exception:
            pass

    def perform_update(self, serializer):
        role, _, username = get_requester_info(self.request)
        instance = serializer.instance
        req_data = self.request.data
        upd_approval = None
        if 'date' in req_data:
            upd_approval = enforce_backdated_entry_permission(
                self.request,
                'SWIPE',
                serializer.validated_data.get('date'),
                branch=instance.branch,
                summary=f"Backdate Credit Swipe #{instance.id}",
            )
        updating_swipe_splits = 'swipe_splits' in req_data
        swipe_edit_keys = {
            'amount', 'original_charges', 'platform_charge',
            'payment_mode', 'sub_gateway', 'swipe_splits',
        }
        updating_swipe_core = any(k in req_data for k in swipe_edit_keys)
        financial_keys = swipe_edit_keys | {'rate', 'payout_dest'}
        updating_financials = any(k in req_data for k in financial_keys)
        amount_or_rate_changed = ('amount' in req_data) or ('rate' in req_data)

        merged = {
            'amount': serializer.validated_data.get('amount', instance.amount),
            'rate': serializer.validated_data.get('rate', instance.rate),
            'payment_mode': serializer.validated_data.get('payment_mode', instance.payment_mode),
            'sub_gateway': serializer.validated_data.get('sub_gateway', instance.sub_gateway),
            'payout_dest': serializer.validated_data.get('payout_dest', instance.payout_dest),
            'source_id': (
                serializer.validated_data.get('source_id')
                if 'source_id' in req_data
                else ('' if amount_or_rate_changed else instance.source_id)
            ),
            'original_charges': serializer.validated_data.get('original_charges', instance.original_charges),
            'platform_charge': serializer.validated_data.get('platform_charge', instance.platform_charge),
            'wallet_settled': instance.wallet_settled or serializer.validated_data.get('wallet_settled', False),
            'date': serializer.validated_data.get('date', instance.date),
        }
        if updating_swipe_splits:
            merged['swipe_splits'] = serializer.validated_data.get('swipe_splits', [])

        save_kwargs = {}
        if updating_financials or role in ('staff', 'team_lead'):
            save_kwargs.update(self._enrich_transaction_data(merged, role))

        if instance.wallet_settled and not updating_swipe_core:
            # Lock settled_wallet_amount once wallet has been credited when swipe terms didn't change
            save_kwargs['wallet_settled'] = True
            save_kwargs['settled_wallet_amount'] = instance.settled_wallet_amount
            if amount_or_rate_changed and instance.settled_wallet_amount is not None:
                # Recompute profit against existing settled net amount if only customer rate changed in Step 2
                eff_amt = Decimal(str(merged['amount'] or 0))
                eff_rate = Decimal(str(merged['rate'] or 0))
                eff_cust = floor_rupees(eff_amt - (eff_amt * (eff_rate / Decimal('100'))))
                save_kwargs['source_id'] = str(eff_cust)
                save_kwargs['profit_made'] = (Decimal(str(instance.settled_wallet_amount)) - eff_cust).quantize(Decimal('0.01'))

        cust_amt = parse_decimal_safe(save_kwargs.get('source_id') or merged['source_id']) or floor_rupees(
            Decimal(str(merged['amount'] or 0))
            - (Decimal(str(merged['amount'] or 0)) * (Decimal(str(merged['rate'] or 0)) / Decimal('100')))
        )

        if 'payout_splits' in req_data:
            raw_splits = serializer.validated_data.get('payout_splits')
            tx_date = serializer.validated_data.get('date', instance.date) or datetime.date.today()
            date_str = tx_date.isoformat() if hasattr(tx_date, 'isoformat') else str(tx_date)
            clean_splits, total_paid, pending = self._compute_payout_summary(
                cust_amt, raw_splits, True, fallback_date=date_str, default_user=username
            )
            save_kwargs['payout_splits'] = clean_splits
            save_kwargs['total_customer_paid'] = total_paid
            save_kwargs['pending_customer_payout'] = pending
        elif amount_or_rate_changed:
            existing_paid = Decimal(str(instance.total_customer_paid or 0)).quantize(Decimal('0.01'))
            save_kwargs['pending_customer_payout'] = max(Decimal('0.00'), (cust_amt - existing_paid).quantize(Decimal('0.01')))

        if save_kwargs:
            tx = serializer.save(**save_kwargs)
        else:
            tx = serializer.save()
        mark_backdate_approval_used(self.request, upd_approval, 'Transaction', tx.id)
        touch_employee_activity(role, username or tx.client_name, tx.updated_at)
        log_audit_event(
            self.request,
            'UPDATE',
            'Transaction',
            entity_id=tx.id,
            branch=tx.branch,
            summary=f"Updated Credit Swipe #{tx.id} (₹{tx.amount})",
            details={'amount': float(tx.amount or 0), 'settlement_status': tx.settlement_status},
        )

    def perform_destroy(self, instance):
        log_audit_event(
            self.request,
            'DELETE',
            'Transaction',
            entity_id=instance.id,
            branch=instance.branch,
            summary=f"Deleted Credit Swipe #{instance.id} (₹{instance.amount} • {instance.customer_name})",
            details={'amount': float(instance.amount or 0), 'customer_name': instance.customer_name},
        )
        instance.delete()

    @action(detail=True, methods=['post'], url_path='set-settlement')
    def set_settlement(self, request, pk=None):
        tx = self.get_object()
        new_status = str(request.data.get('settlement_status') or '').strip().upper()
        if new_status not in ('PENDING', 'SETTLED', 'FAILED', 'REVERSED', 'CHARGEBACK'):
            return Response({'detail': 'Invalid settlement_status.'}, status=status.HTTP_400_BAD_REQUEST)
        utr = str(request.data.get('utr_reference') or '').strip()
        old_status = tx.settlement_status
        tx.settlement_status = new_status
        if utr:
            tx.utr_reference = utr
        if new_status in ('FAILED', 'REVERSED', 'CHARGEBACK'):
            tx.wallet_settled = False
            tx.settled_wallet_amount = Decimal('0.00')
            tx.profit_made = Decimal('0.00')
        elif new_status == 'SETTLED':
            role, _, _ = get_requester_info(request)
            merged = {
                'amount': tx.amount,
                'rate': tx.rate,
                'payment_mode': tx.payment_mode,
                'sub_gateway': tx.sub_gateway,
                'payout_dest': tx.payout_dest,
                'network': tx.network,
                'card_region': tx.card_region,
                'settlement_status': 'SETTLED',
                'wallet_settled': True,
                'swipe_splits': tx.swipe_splits,
                'date': tx.date,
            }
            recalc = self._enrich_transaction_data(merged, role)
            tx.wallet_settled = True
            tx.profit_made = recalc.get('profit_made', tx.profit_made)
            tx.settled_wallet_amount = recalc.get('settled_wallet_amount', tx.settled_wallet_amount)
            if recalc.get('swipe_splits') is not None:
                tx.swipe_splits = recalc['swipe_splits']
        tx.save()
        log_audit_event(
            request,
            'REVERSE' if new_status in ('REVERSED', 'CHARGEBACK', 'FAILED') else 'SETTLE',
            'Transaction',
            entity_id=tx.id,
            branch=tx.branch,
            summary=f"Changed Swipe #{tx.id} settlement {old_status} -> {new_status}",
            details={'old_status': old_status, 'new_status': new_status, 'utr_reference': tx.utr_reference},
        )
        return Response(TransactionSerializer(tx, context={'request': request}).data, status=status.HTTP_200_OK)

    def get_queryset(self):
        queryset = Transaction.objects.all().order_by('-date', '-id')
        role, user_branch, username = get_requester_info(self.request)

        # Scoping for Staff & Team Lead: branch-locked (for staff) & own transactions across dates
        if role in ['staff', 'team_lead']:
            if role == 'staff':
                assigned_branch = user_branch or self.request.query_params.get('branch')
                if assigned_branch:
                    queryset = queryset.filter(branch__iexact=assigned_branch)
            else:
                branch = self.request.query_params.get('branch')
                if branch:
                    queryset = queryset.filter(branch__iexact=branch)
            queryset = filter_queryset_by_user_field(queryset, 'client_name', username)
            month = self.request.query_params.get('month')
            if month:
                queryset = queryset.filter(date__month=month)
            year = self.request.query_params.get('year')
            if year:
                queryset = queryset.filter(date__year=year)
            date_param = self.request.query_params.get('date')
            if date_param:
                queryset = queryset.filter(date=date_param)
            return queryset

        # Admin / general requester: full historical and month/year filtering
        branch = self.request.query_params.get('branch')
        if branch:
            queryset = queryset.filter(branch__iexact=branch)
        month = self.request.query_params.get('month')
        if month:
            queryset = queryset.filter(date__month=month)
        year = self.request.query_params.get('year')
        if year:
            queryset = queryset.filter(date__year=year)
        date_param = self.request.query_params.get('date')
        if date_param:
            queryset = queryset.filter(date=date_param)
        return queryset

    @action(detail=False, methods=['post'], url_path='upload-csv')
    def upload_csv(self, request):
        role, user_branch, _ = get_requester_info(request)
        if role != 'admin':
            raise PermissionDenied('Access Denied: Only Administrators can upload CSV/Excel files directly to the database.')

        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'detail': 'No file uploaded. Please attach a CSV or Excel file.'}, status=status.HTTP_400_BAD_REQUEST)

        default_branch = user_branch or request.data.get('branch') or request.query_params.get('branch') or 'Vijayawada'
        try:
            rows = extract_rows_from_file(uploaded_file, uploaded_file.name)
        except Exception as e:
            return Response({'detail': f'Failed to parse file: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)

        if not rows or len(rows) < 2:
            return Response({'detail': 'Uploaded file is empty or does not contain data rows.'}, status=status.HTTP_400_BAD_REQUEST)

        headers = [str(h or '').strip() for h in rows[0]]
        created_count = 0
        errors = []

        for row_idx, r in enumerate(rows[1:], start=2):
            try:
                row_dict = {}
                for idx, val in enumerate(r):
                    if idx < len(headers):
                        row_dict[headers[idx]] = val
                norm = {normalize_col(k): v for k, v in row_dict.items()}

                date_val = parse_date_str(norm.get('date'))
                branch_val = str(norm.get('branch') or default_branch).strip() or default_branch
                client_name_val = str(norm.get('employee_name') or norm.get('staff') or norm.get('client_name') or '').strip()
                customer_name_val = str(norm.get('customer_name') or '').strip()
                source_id_val = str(norm.get('customer_amount') or norm.get('source_id') or norm.get('customer_phone') or '').strip()
                payment_mode_val = str(norm.get('platform') or norm.get('payment_mode') or 'UPI GATEWAY').strip()
                amount_val = parse_decimal_safe(norm.get('amount') or norm.get('principal_amount') or norm.get('total_swipe_amount'))
                rate_val = parse_decimal_safe(norm.get('customer_charges') or norm.get('rate'))
                orig_charges_val = parse_decimal_safe(norm.get('original_charges'))
                plat_charge_val = parse_decimal_safe(norm.get('platform_charge'))
                profit_val = parse_decimal_safe(norm.get('total_profit') or norm.get('profit_made'))
                bank_val = str(norm.get('cc_bank') or '').strip()
                network_val = str(norm.get('card_type') or '').strip()
                variant_val = str(norm.get('cc_variant') or '').strip()
                last_4_val = str(norm.get('cc_last_4') or '').strip()
                payout_val = str(norm.get('payout_dest') or norm.get('remarks') or '').strip()
                verified_str = str(norm.get('card_verified') or '').upper()
                is_verified_val = verified_str in ['TRUE', 'VERIFIED', '1', 'YES', 'CHECKED']

                cust_amt_val = parse_decimal_safe(source_id_val)
                if cust_amt_val <= Decimal('0.00') and amount_val > Decimal('0.00'):
                    cust_amt_val = max(
                        Decimal('0.00'),
                        (amount_val - (amount_val * (rate_val / Decimal('100')))).quantize(Decimal('0.01')),
                    )
                    source_id_val = str(cust_amt_val)
                if orig_charges_val == Decimal('0.00') and plat_charge_val == Decimal('0.00') and cust_amt_val > Decimal('0.00') and profit_val != Decimal('0.00'):
                    settled_amt_val = max(
                        Decimal('0.00'),
                        (cust_amt_val + profit_val).quantize(Decimal('0.01')),
                    )
                else:
                    settled_amt_val = max(
                        Decimal('0.00'),
                        (amount_val - (amount_val * (orig_charges_val / Decimal('100'))) - plat_charge_val).quantize(Decimal('0.01')),
                    )
                csv_payout_splits = (
                    [{
                        'gateway': payment_mode_val.strip().upper() or 'OTHER',
                        'payment_method': payout_val.strip().upper() or 'IMPS',
                        'amount': float(cust_amt_val),
                        'date': date_val.isoformat(),
                        'added_by': client_name_val or 'CSV',
                    }]
                    if cust_amt_val > Decimal('0.00')
                    else []
                )

                Transaction.objects.create(
                    branch=branch_val,
                    date=date_val,
                    client_name=client_name_val,
                    customer_name=customer_name_val,
                    source_id=source_id_val,
                    payment_mode=payment_mode_val,
                    amount=amount_val,
                    rate=rate_val,
                    original_charges=orig_charges_val,
                    platform_charge=plat_charge_val,
                    profit_made=profit_val,
                    bank_issuer=bank_val,
                    network=network_val,
                    card_variant=variant_val,
                    last_4_digits=last_4_val,
                    payout_dest=payout_val,
                    payout_splits=csv_payout_splits,
                    total_customer_paid=cust_amt_val,
                    pending_customer_payout=Decimal('0.00'),
                    wallet_settled=True,
                    settled_wallet_amount=settled_amt_val,
                    is_verified=is_verified_val,
                )
                created_count += 1
            except Exception as e:
                errors.append(f"Row {row_idx}: {str(e)}")

        return Response({
            'success': True,
            'message': f'Successfully imported {created_count} transaction entries.',
            'created_count': created_count,
            'errors': errors,
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='add-payout')
    def add_payout(self, request, pk=None):
        """
        Record a customer payout installment sent from a Website Wallet (e.g. ₹20,000 from N1 PAY)
        against an existing Credit Swipe transaction with pending customer payout.
        """
        tx = self.get_object()
        _, _, username = get_requester_info(request)

        gateway = str(request.data.get('gateway') or '').strip().upper()
        payment_method = str(request.data.get('payment_method') or '').strip().upper()
        amt = parse_decimal_safe(request.data.get('amount')).quantize(Decimal('0.01'))
        date_str = str(request.data.get('date') or datetime.date.today().isoformat()).strip()
        added_by = str(request.data.get('added_by') or username or tx.client_name or '').strip()

        if not gateway:
            return Response({'detail': 'Please select which Website Wallet you are paying from.'}, status=status.HTTP_400_BAD_REQUEST)
        if amt <= Decimal('0.00'):
            return Response({'detail': 'Payout amount must be greater than ₹0.'}, status=status.HTTP_400_BAD_REQUEST)

        cust_amt = parse_decimal_safe(tx.source_id)
        if cust_amt <= Decimal('0.00'):
            cust_amt = (
                Decimal(str(tx.amount or 0))
                - (Decimal(str(tx.amount or 0)) * (Decimal(str(tx.rate or 0)) / Decimal('100')))
            ).quantize(Decimal('0.01'))

        existing_splits = list(tx.payout_splits) if isinstance(tx.payout_splits, list) else []
        current_paid = sum((parse_decimal_safe(s.get('amount')) for s in existing_splits if isinstance(s, dict)), Decimal('0.00')).quantize(Decimal('0.01'))
        current_pending = max(Decimal('0.00'), (cust_amt - current_paid).quantize(Decimal('0.01')))
        if current_pending <= Decimal('0.00') and tx.pending_customer_payout > Decimal('0.00'):
            current_pending = Decimal(str(tx.pending_customer_payout)).quantize(Decimal('0.01'))

        if amt > current_pending + Decimal('0.01'):
            return Response({
                'detail': f'Cannot pay ₹{amt} — pending amount to customer is only ₹{current_pending}.'
            }, status=status.HTTP_400_BAD_REQUEST)

        new_split_item = {
            'gateway': gateway,
            'payment_method': payment_method,
            'amount': float(amt),
            'date': date_str,
            'added_by': added_by,
        }
        for opt_k in ('account_no', 'ifsc', 'bank_name', 'account_holder_name'):
            if request.data.get(opt_k):
                new_split_item[opt_k] = str(request.data.get(opt_k)).strip()
        existing_splits.append(new_split_item)
        new_total_paid = (current_paid + amt).quantize(Decimal('0.01'))
        new_pending = max(Decimal('0.00'), (cust_amt - new_total_paid).quantize(Decimal('0.01')))

        tx.payout_splits = existing_splits
        tx.total_customer_paid = new_total_paid
        tx.pending_customer_payout = new_pending
        if payment_method:
            existing_methods = [m.strip() for m in str(tx.payout_dest or '').split(',') if m.strip()]
            if payment_method not in existing_methods:
                existing_methods.append(payment_method)
            tx.payout_dest = ', '.join(existing_methods)
        tx.save()

        return Response(TransactionSerializer(tx, context={'request': request}).data, status=status.HTTP_200_OK)

class DirectoryViewSet(viewsets.ModelViewSet):
    serializer_class = DirectorySerializer

    def check_permissions(self, request):
        super().check_permissions(request)
        role, _, _ = get_requester_info(request)
        if role == 'staff':
            raise PermissionDenied('Access to Employee Management is strictly restricted to Administrators and Team Leads.')

    def get_queryset(self):
        role, _, _ = get_requester_info(self.request)
        if role == 'staff':
            return Directory.objects.none()

        queryset = Directory.objects.all().order_by('-id')
        branch = self.request.query_params.get('branch')
        if branch:
            queryset = queryset.filter(branch__iexact=branch)
        return queryset

    @action(detail=True, methods=['post'], url_path='reset-device')
    def reset_device(self, request, pk=None):
        role, _, _ = get_requester_info(request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can reset an employee bound attendance device.')
        emp = self.get_object()
        emp.trusted_device_id = ''
        emp.device_bound_at = None
        emp.save(update_fields=['trusted_device_id', 'device_bound_at'])
        return Response(DirectorySerializer(emp, context={'request': request}).data, status=status.HTTP_200_OK)

def ensure_default_platform_charges():
    # Only seed initial defaults if table is completely empty (e.g. first-time setup)
    if PlatformCharge.objects.exists():
        return
    for item in DEFAULT_GATEWAYS:
        PlatformCharge.objects.create(
            name=item['name'],
            charge_type=item['charge_type'],
            charge_value=item['charge_value'],
            sub_gateways=item['sub_gateways'],
            description=item['description'],
        )

class PlatformChargeViewSet(viewsets.ModelViewSet):
    serializer_class = PlatformChargeSerializer

    def _require_charge_manager(self, request):
        role, _, _ = get_requester_info(request)
        if role == 'staff':
            raise PermissionDenied('Only Administrators and Team Leads can modify gateway charges.')

    def perform_create(self, serializer):
        self._require_charge_manager(self.request)
        obj = serializer.save()
        log_audit_event(self.request, 'CREATE', 'PlatformCharge', entity_id=obj.id, summary=f"Added gateway {obj.name}")

    def perform_update(self, serializer):
        self._require_charge_manager(self.request)
        obj = serializer.save()
        log_audit_event(self.request, 'UPDATE', 'PlatformCharge', entity_id=obj.id, summary=f"Updated gateway {obj.name}")

    def perform_destroy(self, instance):
        self._require_charge_manager(self.request)
        log_audit_event(self.request, 'DELETE', 'PlatformCharge', entity_id=instance.id, summary=f"Deleted gateway {instance.name}")
        instance.delete()

    def get_queryset(self):
        try:
            ensure_default_platform_charges()
        except Exception:
            pass
        return PlatformCharge.objects.all().order_by('name')

    @action(detail=False, methods=['post'], url_path='restore-defaults')
    def restore_defaults(self, request):
        self._require_charge_manager(request)
        restored = 0
        for item in DEFAULT_GATEWAYS:
            existing = PlatformCharge.objects.filter(name__iexact=item['name']).first()
            if not existing:
                PlatformCharge.objects.create(
                    name=item['name'],
                    charge_type=item['charge_type'],
                    charge_value=item['charge_value'],
                    sub_gateways=item['sub_gateways'],
                    description=item['description'],
                )
                restored += 1
            elif not existing.sub_gateways:
                existing.sub_gateways = item['sub_gateways']
                if existing.charge_value == 0 and item['charge_value'] > 0:
                    existing.charge_value = item['charge_value']
                existing.save()
                restored += 1
        return Response({'status': 'ok', 'restored_count': restored}, status=status.HTTP_200_OK)

class BillingTransactionViewSet(viewsets.ModelViewSet):
    serializer_class = BillingTransactionSerializer

    def _enrich_swipe_splits(self, swipe_splits, role):
        if not isinstance(swipe_splits, list):
            return swipe_splits
        is_restricted = role in ('staff', 'team_lead')
        enriched = []
        for sw in swipe_splits:
            if not isinstance(sw, dict):
                enriched.append(sw)
                continue
            item = dict(sw)
            amt = Decimal(str(item.get('amount') or 0))
            cust_r = Decimal(str(item.get('cust_rate') or 0))
            gateway_name = item.get('gateway') or ''
            sub_gateway_name = item.get('sub_gateway') or ''
            payment_method = item.get('payment_method') or ''

            # Always compute & preserve customer charge (₹) for this swipe so Employees can collect exact amount
            is_with_charges = bool(item.get('with_charges')) or str(item.get('swipe_mode') or '').strip().upper() == 'WITH_CHARGES'
            if is_with_charges:
                item['with_charges'] = True
                item['swipe_mode'] = 'WITH_CHARGES'
                if item.get('base_amount') is not None:
                    base_amt = Decimal(str(item.get('base_amount') or 0)).quantize(Decimal('0.01'))
                elif cust_r > Decimal('0.00'):
                    p = cust_r / Decimal('100')
                    factor = Decimal('1') + p + (p * p)
                    base_amt = (amt / factor).quantize(Decimal('0.01'))
                else:
                    base_amt = amt.quantize(Decimal('0.01'))
                item['base_amount'] = float(base_amt)
                cust_chrg = max(Decimal('0.00'), (amt - base_amt).quantize(Decimal('0.01')))
            else:
                cust_chrg = (amt * (cust_r / Decimal('100'))).quantize(Decimal('0.01'))
            item['cust_charge'] = float(cust_chrg)

            if is_restricted or item.get('orig_rate') is None or item.get('profit') is None or item.get('pg_charges') is None:
                our_rate, gateway_fee = resolve_gateway_charges(
                    gateway_name, sub_gateway_name, payment_method, amt
                )
                orig_r = our_rate if (is_restricted or item.get('orig_rate') is None) else Decimal(str(item.get('orig_rate') or 0))
                pg_chrg = (amt * (orig_r / Decimal('100')) + gateway_fee).quantize(Decimal('0.01'))
                profit = (cust_chrg - pg_chrg).quantize(Decimal('0.01'))
                item['orig_rate'] = float(orig_r)
                item['pg_charges'] = float(pg_chrg)
                item['profit'] = float(profit)
            else:
                pg_chrg = Decimal(str(item.get('pg_charges') or 0)).quantize(Decimal('0.01'))

            if amt > Decimal('0.00'):
                item['settled_amount'] = float(max(Decimal('0.00'), (amt - pg_chrg).quantize(Decimal('0.01'))))
            enriched.append(item)
        return enriched

    def _sync_customer_charges_and_debt(self, billing_obj, explicit_total_charges=False):
        splits = billing_obj.swipe_splits if isinstance(billing_obj.swipe_splits, list) else []
        mode = str(billing_obj.charges_payment_mode or '').strip().upper()
        if not explicit_total_charges:
            auto_total = sum(
                (
                    Decimal(str(s.get('cust_charge'))).quantize(Decimal('0.01'))
                    if s.get('cust_charge') is not None
                    else (Decimal(str(s.get('amount') or 0)) * Decimal(str(s.get('cust_rate') or 0)) / Decimal('100')).quantize(Decimal('0.01'))
                )
                for s in splits if isinstance(s, dict)
            )
            if mode != 'WEB_GATEWAY':
                auto_total = floor_rupees(auto_total)
            billing_obj.total_customer_charges = Decimal(str(auto_total)).quantize(Decimal('0.01'))
            billing_obj.save(update_fields=['total_customer_charges'])

        raw_splits = billing_obj.charges_splits if isinstance(billing_obj.charges_splits, list) else []
        clean_charges_splits = []
        for sp in raw_splits:
            if not isinstance(sp, dict):
                continue
            sp_mode = str(sp.get('mode') or '').strip().upper()
            sp_amt = parse_decimal_safe(sp.get('amount')).quantize(Decimal('0.01'))
            if sp_mode in ('CASH', 'CENTRAL_QR', 'DEBTS', 'WEB_GATEWAY') and sp_amt > Decimal('0.00'):
                entry = {'mode': sp_mode, 'amount': float(sp_amt)}
                qr_acc = str(sp.get('qr_account') or '').strip()
                if sp_mode == 'CENTRAL_QR' and qr_acc:
                    entry['qr_account'] = qr_acc
                clean_charges_splits.append(entry)

        if clean_charges_splits != raw_splits:
            billing_obj.charges_splits = clean_charges_splits
            billing_obj.save(update_fields=['charges_splits'])

        mode = str(billing_obj.charges_payment_mode or '').strip().upper()
        charges_amt = Decimal(str(billing_obj.total_customer_charges or 0)).quantize(Decimal('0.01'))
        if clean_charges_splits:
            debts_amt = sum(
                (Decimal(str(sp['amount'])).quantize(Decimal('0.01')) for sp in clean_charges_splits if sp['mode'] == 'DEBTS'),
                Decimal('0.00'),
            ).quantize(Decimal('0.01'))
        else:
            debts_amt = charges_amt if mode == 'DEBTS' else Decimal('0.00')

        if debts_amt > Decimal('0.00'):
            card_parts = [
                str(billing_obj.cc_bank or '').strip(),
                str(billing_obj.card_type or '').strip(),
                str(billing_obj.cc_variant or '').strip(),
            ]
            card_desc = ' '.join(p for p in card_parts if p)
            if billing_obj.cc_last_4:
                card_desc = f"{card_desc} [{billing_obj.cc_last_4}]".strip()
            CustomerDebtCharge.objects.update_or_create(
                billing_transaction=billing_obj,
                defaults={
                    'branch': billing_obj.branch or 'Vijayawada',
                    'staff_name': billing_obj.employee_name or '',
                    'customer_name': billing_obj.customer_name or '',
                    'customer_phone': billing_obj.customer_phone or '',
                    'card_info': card_desc or 'Credit Card',
                    'amount': debts_amt,
                    'date': billing_obj.date or datetime.date.today(),
                    'note': f"Credit Bill ₹{billing_obj.total_bill_amount} charges",
                },
            )
        else:
            CustomerDebtCharge.objects.filter(billing_transaction=billing_obj).delete()

    def _ensure_billing_access(self, request):
        role, _, username = get_requester_info(request)
        if role == 'staff' and not resolve_user_billing_access(role, username):
            raise PermissionDenied(
                'Access Restricted: Credit Bill Payment is restricted to Team Leads and Administrators unless granted by Admin.'
            )

    def _compute_customer_payout_summary(self, cust_amt, raw_splits, fallback_date='', default_user=''):
        cust_amt_dec = max(Decimal('0.00'), Decimal(str(cust_amt or 0)).quantize(Decimal('0.01')))
        clean_splits = []
        total_paid = Decimal('0.00')
        if isinstance(raw_splits, list):
            for s in raw_splits:
                if not isinstance(s, dict):
                    continue
                amt = parse_decimal_safe(s.get('amount'))
                if amt <= Decimal('0.00'):
                    continue
                amt_q = amt.quantize(Decimal('0.01'))
                clean_splits.append({
                    'gateway': str(s.get('gateway') or '').strip().upper() or 'OTHER',
                    'payment_method': str(s.get('payment_method') or 'IMPS').strip().upper(),
                    'amount': float(amt_q),
                    'date': str(s.get('date') or fallback_date or datetime.date.today().isoformat()).strip(),
                    'added_by': str(s.get('added_by') or default_user or '').strip(),
                })
                total_paid += amt_q
        total_paid = total_paid.quantize(Decimal('0.01'))
        if cust_amt_dec <= Decimal('0.00') and total_paid > Decimal('0.00'):
            cust_amt_dec = total_paid
        pending = max(Decimal('0.00'), (cust_amt_dec - total_paid).quantize(Decimal('0.01')))
        return cust_amt_dec, clean_splits, total_paid, pending

    def perform_create(self, serializer):
        self._ensure_billing_access(self.request)
        role, user_branch, username = get_requester_info(self.request)
        bill_target_date = serializer.validated_data.get('date') or datetime.date.today()
        backdate_approval = enforce_backdated_entry_permission(
            self.request,
            'BILLING',
            bill_target_date,
            branch=serializer.validated_data.get('branch') or user_branch or '',
            summary=f"Bill Payment ₹{serializer.validated_data.get('total_bill_amount') or 0} ({serializer.validated_data.get('bill_category') or 'CREDIT_CARD'})",
        )
        if role == 'staff':
            vd = serializer.validated_data
            cust_phone = ''.join(c for c in str(vd.get('customer_phone') or '') if c.isdigit())
            last_4 = ''.join(c for c in str(vd.get('cc_last_4') or '') if c.isdigit())
            branch_val = vd.get('branch') or user_branch or 'Vijayawada'

            bill_q = models.Q()
            app_q = models.Q()
            if len(cust_phone) >= 10:
                key = cust_phone[-10:]
                bill_q |= models.Q(customer_phone__icontains=key)
                app_q |= models.Q(customer_phone__icontains=key)
            elif cust_phone:
                bill_q |= models.Q(customer_phone__icontains=cust_phone)
                app_q |= models.Q(customer_phone__icontains=cust_phone)
            if len(last_4) >= 4:
                bill_q |= models.Q(cc_last_4__iexact=last_4[-4:])
                app_q |= models.Q(cc_last_4__iexact=last_4[-4:])

            has_prev_bill = bool(bill_q) and BillingTransaction.objects.filter(bill_q).exists()
            has_approval = bool(app_q) and BillingApprovalRequest.objects.filter(
                date=datetime.date.today(),
                status='APPROVED',
                branch__iexact=branch_val,
            ).filter(app_q).exists()
            if not has_prev_bill and not has_approval:
                raise PermissionDenied(
                    'Access Restricted: Customer has 0 previous bills. Request approval from Team Lead or Admin first.'
                )

        extra_kwargs = {'created_by_role': role or 'staff'}
        if role in ('staff', 'team_lead') and username and not serializer.validated_data.get('employee_name'):
            emp = resolve_logged_in_employee(username)
            extra_kwargs['employee_name'] = emp.name if (emp and emp.name) else username
        swipes = serializer.validated_data.get('swipe_splits')
        if swipes is not None:
            extra_kwargs['swipe_splits'] = self._enrich_swipe_splits(swipes, role)
        if 'payout_splits' in self.request.data or 'customer_payout_amount' in self.request.data:
            raw_p_splits = serializer.validated_data.get('payout_splits') or []
            raw_cust_amt = serializer.validated_data.get('customer_payout_amount') or 0
            bill_dt = serializer.validated_data.get('date') or datetime.date.today()
            dt_str = bill_dt.isoformat() if hasattr(bill_dt, 'isoformat') else str(bill_dt)
            cust_amt_dec, clean_p, tot_paid, pend = self._compute_customer_payout_summary(
                raw_cust_amt, raw_p_splits, fallback_date=dt_str, default_user=username
            )
            extra_kwargs['customer_payout_amount'] = cust_amt_dec
            extra_kwargs['payout_splits'] = clean_p
            extra_kwargs['total_customer_paid'] = tot_paid
            extra_kwargs['pending_customer_payout'] = pend
            if clean_p and not serializer.validated_data.get('payout_dest'):
                extra_kwargs['payout_dest'] = ', '.join(dict.fromkeys(s['payment_method'] for s in clean_p if s.get('payment_method')))
            if clean_p and not serializer.validated_data.get('payout_gateway'):
                extra_kwargs['payout_gateway'] = clean_p[0]['gateway']
        obj = serializer.save(**extra_kwargs)
        mark_backdate_approval_used(self.request, backdate_approval, 'BillingTransaction', obj.id)
        touch_employee_activity(role, username or obj.employee_name, obj.created_at)
        explicit_total = 'total_customer_charges' in self.request.data and self.request.data.get('total_customer_charges') not in (None, '')
        self._sync_customer_charges_and_debt(obj, explicit_total_charges=explicit_total)
        log_audit_event(
            self.request,
            'CREATE',
            'BillingTransaction',
            entity_id=obj.id,
            branch=obj.branch,
            summary=f"Created Bill Payment #{obj.id} ({obj.bill_category}) ₹{obj.total_bill_amount}",
            details={'category': obj.bill_category, 'amount': float(obj.total_bill_amount or 0)},
        )

    def perform_update(self, serializer):
        self._ensure_billing_access(self.request)
        role, _, username = get_requester_info(self.request)
        instance = serializer.instance
        upd_approval = None
        if 'date' in self.request.data:
            upd_approval = enforce_backdated_entry_permission(
                self.request,
                'BILLING',
                serializer.validated_data.get('date'),
                branch=instance.branch,
                summary=f"Backdate Bill Payment #{instance.id}",
            )
        extra_kwargs = {}
        swipes = serializer.validated_data.get('swipe_splits')
        if swipes is not None:
            extra_kwargs['swipe_splits'] = self._enrich_swipe_splits(swipes, role)
        if 'payout_splits' in self.request.data or 'customer_payout_amount' in self.request.data:
            raw_p_splits = (
                serializer.validated_data.get('payout_splits')
                if 'payout_splits' in self.request.data
                else (instance.payout_splits or [])
            )
            raw_cust_amt = (
                serializer.validated_data.get('customer_payout_amount')
                if 'customer_payout_amount' in self.request.data
                else instance.customer_payout_amount
            )
            bill_dt = serializer.validated_data.get('date', instance.date) or datetime.date.today()
            dt_str = bill_dt.isoformat() if hasattr(bill_dt, 'isoformat') else str(bill_dt)
            cust_amt_dec, clean_p, tot_paid, pend = self._compute_customer_payout_summary(
                raw_cust_amt, raw_p_splits, fallback_date=dt_str, default_user=username
            )
            extra_kwargs['customer_payout_amount'] = cust_amt_dec
            extra_kwargs['payout_splits'] = clean_p
            extra_kwargs['total_customer_paid'] = tot_paid
            extra_kwargs['pending_customer_payout'] = pend
            if clean_p and 'payout_dest' not in self.request.data:
                extra_kwargs['payout_dest'] = ', '.join(dict.fromkeys(s['payment_method'] for s in clean_p if s.get('payment_method')))
            if clean_p and 'payout_gateway' not in self.request.data:
                extra_kwargs['payout_gateway'] = clean_p[0]['gateway']
        obj = serializer.save(**extra_kwargs)
        mark_backdate_approval_used(self.request, upd_approval, 'BillingTransaction', obj.id)
        touch_employee_activity(role, username or obj.employee_name, obj.updated_at)
        explicit_total = 'total_customer_charges' in self.request.data and self.request.data.get('total_customer_charges') not in (None, '')
        self._sync_customer_charges_and_debt(obj, explicit_total_charges=explicit_total)
        log_audit_event(
            self.request,
            'UPDATE',
            'BillingTransaction',
            entity_id=obj.id,
            branch=obj.branch,
            summary=f"Updated Bill Payment #{obj.id}",
        )

    @action(detail=True, methods=['post'], url_path='add-payout')
    def add_payout(self, request, pk=None):
        """Record a customer payout installment sent from a Billing Website Wallet against pending payout."""
        self._ensure_billing_access(request)
        bill = self.get_object()
        _, _, username = get_requester_info(request)

        gateway = str(request.data.get('gateway') or '').strip().upper()
        payment_method = str(request.data.get('payment_method') or '').strip().upper() or 'IMPS'
        amt = parse_decimal_safe(request.data.get('amount')).quantize(Decimal('0.01'))
        date_str = str(request.data.get('date') or datetime.date.today().isoformat()).strip()
        added_by = str(request.data.get('added_by') or username or bill.employee_name or '').strip()

        if not gateway:
            return Response({'detail': 'Please select which Website Wallet you are paying from.'}, status=status.HTTP_400_BAD_REQUEST)
        if amt <= Decimal('0.00'):
            return Response({'detail': 'Payout amount must be greater than ₹0.'}, status=status.HTTP_400_BAD_REQUEST)

        cust_amt = Decimal(str(bill.customer_payout_amount or 0)).quantize(Decimal('0.01'))
        existing_splits = list(bill.payout_splits) if isinstance(bill.payout_splits, list) else []
        current_paid = sum((parse_decimal_safe(s.get('amount')) for s in existing_splits if isinstance(s, dict)), Decimal('0.00')).quantize(Decimal('0.01'))
        current_pending = max(Decimal('0.00'), (cust_amt - current_paid).quantize(Decimal('0.01')))
        if current_pending <= Decimal('0.00') and Decimal(str(bill.pending_customer_payout or 0)) > Decimal('0.00'):
            current_pending = Decimal(str(bill.pending_customer_payout)).quantize(Decimal('0.01'))

        if cust_amt > Decimal('0.00') and amt > current_pending + Decimal('0.01'):
            return Response({
                'detail': f'Cannot pay ₹{amt} — pending amount to customer is only ₹{current_pending}.'
            }, status=status.HTTP_400_BAD_REQUEST)

        new_split_item = {
            'gateway': gateway,
            'payment_method': payment_method,
            'amount': float(amt),
            'date': date_str,
            'added_by': added_by,
        }
        for opt_k in ('account_no', 'ifsc', 'bank_name', 'account_holder_name'):
            if request.data.get(opt_k):
                new_split_item[opt_k] = str(request.data.get(opt_k)).strip()
        existing_splits.append(new_split_item)
        new_total_paid = (current_paid + amt).quantize(Decimal('0.01'))
        if cust_amt <= Decimal('0.00'):
            cust_amt = new_total_paid
        new_pending = max(Decimal('0.00'), (cust_amt - new_total_paid).quantize(Decimal('0.01')))

        bill.customer_payout_amount = cust_amt
        bill.payout_splits = existing_splits
        bill.total_customer_paid = new_total_paid
        bill.pending_customer_payout = new_pending
        if payment_method and not bill.payout_dest:
            bill.payout_dest = payment_method
        if not bill.payout_gateway:
            bill.payout_gateway = gateway
        bill.save(update_fields=[
            'customer_payout_amount',
            'payout_splits',
            'total_customer_paid',
            'pending_customer_payout',
            'payout_dest',
            'payout_gateway',
        ])
        serializer = self.get_serializer(bill)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='set-settlement')
    def set_settlement(self, request, pk=None):
        self._ensure_billing_access(request)
        bill = self.get_object()
        new_status = str(request.data.get('settlement_status') or '').strip().upper()
        if new_status not in ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'):
            return Response({'detail': 'Invalid settlement_status.'}, status=status.HTTP_400_BAD_REQUEST)
        old_status = bill.settlement_status
        bill.settlement_status = new_status
        if request.data.get('receipt_ref'):
            bill.receipt_ref = str(request.data.get('receipt_ref')).strip()
        if new_status in ('FAILED', 'REFUNDED'):
            bill.total_profit = Decimal('0.00')
            if isinstance(bill.swipe_splits, list):
                bill.swipe_splits = [
                    {**sw, 'profit': 0.0, 'settled_amount': 0.0} if isinstance(sw, dict) else sw
                    for sw in bill.swipe_splits
                ]
        bill.save()
        log_audit_event(
            request,
            'REVERSE' if new_status in ('FAILED', 'REFUNDED') else 'SETTLE',
            'BillingTransaction',
            entity_id=bill.id,
            branch=bill.branch,
            summary=f"Bill #{bill.id} settlement {old_status} -> {new_status}",
            details={'old_status': old_status, 'new_status': new_status, 'receipt_ref': bill.receipt_ref},
        )
        return Response(self.get_serializer(bill).data, status=status.HTTP_200_OK)

    def perform_destroy(self, instance):
        self._ensure_billing_access(self.request)
        log_audit_event(
            self.request,
            'DELETE',
            'BillingTransaction',
            entity_id=instance.id,
            branch=instance.branch,
            summary=f"Deleted Bill #{instance.id} (₹{instance.total_bill_amount})",
        )
        instance.delete()

    def get_queryset(self):
        queryset = BillingTransaction.objects.all().order_by('-date', '-id')
        role, user_branch, username = get_requester_info(self.request)

        if role == 'staff' and not resolve_user_billing_access(role, username):
            return BillingTransaction.objects.none()

        # Scoping for Staff & Team Lead: branch-locked (for staff) & own transactions across dates
        if role in ['staff', 'team_lead']:
            if role == 'staff':
                assigned_branch = user_branch or self.request.query_params.get('branch')
                if assigned_branch:
                    queryset = queryset.filter(branch__iexact=assigned_branch)
            else:
                branch = self.request.query_params.get('branch')
                if branch:
                    queryset = queryset.filter(branch__iexact=branch)
            queryset = filter_queryset_by_user_field(queryset, 'employee_name', username)
            month = self.request.query_params.get('month')
            if month:
                queryset = queryset.filter(date__month=month)
            year = self.request.query_params.get('year')
            if year:
                queryset = queryset.filter(date__year=year)
            date_param = self.request.query_params.get('date')
            if date_param:
                queryset = queryset.filter(date=date_param)
            status_param = self.request.query_params.get('status')
            if status_param:
                queryset = queryset.filter(bill_status__iexact=status_param)
            return queryset

        # Admin / general requester: full historical and month/year filtering
        branch = self.request.query_params.get('branch')
        if branch:
            queryset = queryset.filter(branch__iexact=branch)
        month = self.request.query_params.get('month')
        if month:
            queryset = queryset.filter(date__month=month)
        year = self.request.query_params.get('year')
        if year:
            queryset = queryset.filter(date__year=year)
        date_param = self.request.query_params.get('date')
        if date_param:
            queryset = queryset.filter(date=date_param)
        status_param = self.request.query_params.get('status')
        if status_param:
            queryset = queryset.filter(bill_status__iexact=status_param)
        return queryset

    @action(detail=False, methods=['post'], url_path='upload-csv')
    def upload_csv(self, request):
        role, user_branch, _ = get_requester_info(request)
        if role != 'admin':
            raise PermissionDenied('Access Denied: Only Administrators can upload CSV/Excel files directly to the database.')

        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'detail': 'No file uploaded. Please attach a CSV or Excel file.'}, status=status.HTTP_400_BAD_REQUEST)

        default_branch = user_branch or request.data.get('branch') or request.query_params.get('branch') or 'Vijayawada'
        try:
            rows = extract_rows_from_file(uploaded_file, uploaded_file.name)
        except Exception as e:
            return Response({'detail': f'Failed to parse file: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)

        if not rows or len(rows) < 2:
            return Response({'detail': 'Uploaded file is empty or does not contain data rows.'}, status=status.HTTP_400_BAD_REQUEST)

        headers = [str(h or '').strip() for h in rows[0]]
        created_count = 0
        errors = []

        for row_idx, r in enumerate(rows[1:], start=2):
            try:
                row_dict = {}
                for idx, val in enumerate(r):
                    if idx < len(headers):
                        row_dict[headers[idx]] = val
                norm = {normalize_col(k): v for k, v in row_dict.items()}

                date_val = parse_date_str(norm.get('date'))
                branch_val = str(norm.get('branch') or default_branch).strip() or default_branch
                emp_name = str(norm.get('employee_name') or norm.get('staff') or '').strip()
                cust_name = str(norm.get('customer_name') or '').strip()
                cust_phone = str(norm.get('customer_phone') or '').strip()

                total_bill = parse_decimal_safe(norm.get('total_bill_amount'))
                total_paid = parse_decimal_safe(norm.get('total_paid_amount'))
                pending_amt = parse_decimal_safe(norm.get('pending_amount'))
                bill_status = str(norm.get('bill_status') or '').strip().upper()

                bill_splits = parse_bill_splits(norm.get('bill_splits'), date_val)
                if not bill_splits and total_paid > 0:
                    bill_splits = [{
                        'tranche_number': 1,
                        'amount': float(total_paid),
                        'gateway': 'CENTRAL QR',
                        'date': str(date_val),
                    }]

                total_swipe = parse_decimal_safe(norm.get('total_swipe_amount'))
                swipe_splits = parse_swipe_splits(norm.get('swipe_splits'))
                total_pg = parse_decimal_safe(norm.get('total_pg_charges'))
                total_profit = parse_decimal_safe(norm.get('total_profit'))
                default_gw = str(norm.get('mode_of_pay') or (bill_splits[0].get('gateway') if bill_splits else '') or 'BANK PAY').strip().upper()
                if not swipe_splits and total_swipe > 0:
                    settled_csv = max(Decimal('0.00'), (total_swipe - total_pg).quantize(Decimal('0.01')))
                    orig_csv = ((total_pg / total_swipe) * Decimal('100')).quantize(Decimal('0.01')) if total_swipe > 0 else Decimal('0.00')
                    swipe_splits = [{
                        'id': 1,
                        'swipe_number': 1,
                        'amount': float(total_swipe),
                        'gateway': default_gw,
                        'profit': float(total_profit),
                        'cust_rate': 0.0,
                        'orig_rate': float(orig_csv),
                        'pg_charges': float(total_pg),
                        'settled_amount': float(settled_csv),
                    }]
                elif swipe_splits:
                    cleaned_csv_swipes = []
                    for sw in swipe_splits:
                        if not isinstance(sw, dict):
                            continue
                        sw_copy = dict(sw)
                        sw_amt = parse_decimal_safe(sw_copy.get('amount'))
                        if sw_copy.get('orig_rate') is None and sw_copy.get('our_rate') is not None:
                            sw_copy['orig_rate'] = float(parse_decimal_safe(sw_copy.get('our_rate')))
                        pg_c = parse_decimal_safe(sw_copy.get('pg_charges'))
                        if sw_amt > Decimal('0.00') and sw_copy.get('settled_amount') is None:
                            sw_copy['settled_amount'] = float(max(Decimal('0.00'), (sw_amt - pg_c).quantize(Decimal('0.01'))))
                        cleaned_csv_swipes.append(sw_copy)
                    swipe_splits = cleaned_csv_swipes

                cc_bank = str(norm.get('cc_bank') or '').strip()
                card_type = str(norm.get('card_type') or '').strip()
                cc_variant = str(norm.get('cc_variant') or '').strip()
                cc_last_4 = str(norm.get('cc_last_4') or '').strip()
                remarks = str(norm.get('remarks') or 'NOT ANSWER').strip()

                verified_str = str(norm.get('card_verified') or '').upper()
                is_verified_val = verified_str in ['TRUE', 'VERIFIED', '1', 'YES', 'CHECKED']

                bt = BillingTransaction(
                    branch=branch_val,
                    date=date_val,
                    employee_name=emp_name,
                    customer_name=cust_name,
                    customer_phone=cust_phone,
                    total_bill_amount=total_bill,
                    total_paid_amount=total_paid,
                    pending_amount=pending_amt,
                    bill_status=bill_status or 'PENDING',
                    bill_splits=bill_splits,
                    total_swipe_amount=total_swipe,
                    swipe_splits=swipe_splits,
                    cc_bank=cc_bank,
                    card_type=card_type,
                    cc_variant=cc_variant,
                    cc_last_4=cc_last_4,
                    total_profit=total_profit,
                    remarks=remarks,
                    is_verified=is_verified_val,
                )
                bt.save()
                created_count += 1
            except Exception as e:
                errors.append(f"Row {row_idx}: {str(e)}")

        return Response({
            'success': True,
            'message': f'Successfully imported {created_count} billing records.',
            'created_count': created_count,
            'errors': errors,
        }, status=status.HTTP_201_CREATED)

@api_view(['GET'])
def customer_lookup_view(request):
    """
    Lookup customer billing and swiping history across all records.
    Returns:
      - found (bool)
      - previous_bills_count (int)
      - previous_swipes_count (int)
      - customer_name, customer_phone, cc_bank, card_type, cc_variant, cc_last_4
    """
    phone = (request.query_params.get('phone') or '').strip()
    last_4 = (request.query_params.get('last_4') or '').strip()

    phone_digits = ''.join(c for c in phone if c.isdigit())
    last_4_digits = ''.join(c for c in last_4 if c.isdigit())

    if not phone_digits and not last_4_digits:
        return Response({
            'found': False,
            'previous_bills_count': 0,
            'previous_swipes_count': 0,
            'previous_c2c_count': 0,
            'customer_name': '',
            'customer_phone': '',
            'cc_bank': '',
            'card_type': '',
            'cc_variant': '',
            'cc_last_4': '',
            'cards': [],
            'previous_transactions': [],
        })

    # Search BillingTransaction:
    # When phone is provided, strictly scope customer identity to that phone number so
    # sharing the same card last-4 digits with another customer never leaks their details.
    if phone_digits:
        phone_key = phone_digits[-10:] if len(phone_digits) >= 10 else phone_digits
        bills_qs = BillingTransaction.objects.filter(customer_phone__icontains=phone_key).order_by('-date', '-id')
    elif len(last_4_digits) >= 4:
        bills_qs = BillingTransaction.objects.filter(cc_last_4__iexact=last_4_digits[-4:]).order_by('-date', '-id')
    else:
        bills_qs = BillingTransaction.objects.none()

    previous_bills_count = bills_qs.count()
    phone_bill = bills_qs.first()
    if len(last_4_digits) >= 4:
        card_bill = bills_qs.filter(cc_last_4__iexact=last_4_digits[-4:]).first()
    else:
        card_bill = phone_bill

    # Search Transaction (Card Swipes) with the same strict phone scoping
    if phone_digits:
        phone_key = phone_digits[-10:] if len(phone_digits) >= 10 else phone_digits
        swipes_qs = Transaction.objects.filter(
            models.Q(source_id__icontains=phone_key) |
            models.Q(payout_dest__icontains=phone_key) |
            models.Q(title__icontains=phone_key)
        ).order_by('-date', '-id')
    elif len(last_4_digits) >= 4:
        swipes_qs = Transaction.objects.filter(last_4_digits__iexact=last_4_digits[-4:]).order_by('-date', '-id')
    else:
        swipes_qs = Transaction.objects.none()

    previous_swipes_count = swipes_qs.count()
    phone_swipe = swipes_qs.first()
    if len(last_4_digits) >= 4:
        card_swipe = swipes_qs.filter(last_4_digits__iexact=last_4_digits[-4:]).first()
    else:
        card_swipe = phone_swipe

    # Determine customer identity from phone-matched records, and card details ONLY when card also matches
    customer_name = ''
    customer_phone = phone
    cc_bank = ''
    card_type = ''
    cc_variant = ''
    cc_last_4 = ''

    if phone_bill:
        customer_name = phone_bill.customer_name or customer_name
        customer_phone = phone_bill.customer_phone or customer_phone
    if card_bill:
        cc_bank = card_bill.cc_bank or cc_bank
        card_type = card_bill.card_type or card_type
        cc_variant = card_bill.cc_variant or cc_variant
        cc_last_4 = card_bill.cc_last_4 or cc_last_4

    if phone_swipe:
        if not customer_name:
            customer_name = phone_swipe.customer_name or phone_swipe.client_name or ''
        if not customer_phone:
            import re
            m = re.search(r'\b\d{10}\b', f"{phone_swipe.title} {phone_swipe.payout_dest} {phone_swipe.source_id}")
            if m:
                customer_phone = m.group(0)
    if card_swipe:
        if not cc_bank:
            cc_bank = card_swipe.bank_issuer or ''
        if not card_type:
            card_type = card_swipe.network or ''
        if not cc_variant:
            cc_variant = card_swipe.card_variant or ''
        if not cc_last_4:
            cc_last_4 = card_swipe.last_4_digits or ''

    # Also check RegisteredCustomer KYC registry (without inflating previous_bills_count)
    reg_customer = None
    if len(phone_digits) >= 10:
        reg_customer = RegisteredCustomer.objects.prefetch_related('cards').filter(phone=phone_digits[-10:]).first()
    elif not phone_digits and len(last_4_digits) >= 4:
        reg_customer = RegisteredCustomer.objects.prefetch_related('cards').filter(
            cards__last_4_digits__iexact=last_4_digits[-4:]
        ).first()

    if reg_customer:
        if not customer_name:
            customer_name = reg_customer.full_name or ''
        if not customer_phone:
            customer_phone = reg_customer.phone or ''
        reg_cards = list(reg_customer.cards.all())
        chosen_reg_card = None
        if len(last_4_digits) >= 4:
            chosen_reg_card = next(
                (c for c in reg_cards if c.last_4_digits == last_4_digits[-4:]),
                None,
            )
        elif reg_cards:
            chosen_reg_card = reg_cards[-1]
        if chosen_reg_card:
            if not cc_bank:
                cc_bank = chosen_reg_card.bank_name or ''
            if not card_type:
                card_type = chosen_reg_card.card_network or ''
            if not cc_variant:
                cc_variant = chosen_reg_card.card_variant or ''
            if not cc_last_4:
                cc_last_4 = chosen_reg_card.last_4_digits or ''

    found = bool(previous_bills_count > 0 or previous_swipes_count > 0 or customer_name or reg_customer)

    # Check today's approval request status for this customer
    approval_q = models.Q()
    if len(phone_digits) >= 10:
        approval_q = models.Q(customer_phone__icontains=phone_digits[-10:])
    elif phone_digits:
        approval_q = models.Q(customer_phone__icontains=phone_digits)
    elif len(last_4_digits) >= 4:
        approval_q = models.Q(cc_last_4__iexact=last_4_digits[-4:])

    latest_approval = None
    if approval_q:
        app_qs = BillingApprovalRequest.objects.filter(date=datetime.date.today()).filter(approval_q)
        branch_param = (request.query_params.get('branch') or '').strip()
        if branch_param:
            app_qs = app_qs.filter(branch__iexact=branch_param)
        latest_approval = app_qs.order_by('-id').first()

    existing_cards = []
    seen_card_keys = set()

    def _add_card(last4_val, bank_val, network_val='', variant_val=''):
        l4_clean = ''.join(ch for ch in str(last4_val or '') if ch.isdigit())[-4:]
        bank_clean = str(bank_val or '').strip().upper()
        if not l4_clean or not bank_clean:
            return
        key = (l4_clean, bank_clean)
        if key in seen_card_keys:
            return
        seen_card_keys.add(key)
        existing_cards.append({
            'last_4': l4_clean,
            'bank': bank_clean,
            'network': str(network_val or '').strip().upper(),
            'variant': str(variant_val or '').strip(),
        })

    if phone_digits:
        for b in bills_qs:
            _add_card(b.cc_last_4, b.cc_bank, b.card_type, b.cc_variant)
        for sw in swipes_qs:
            _add_card(sw.last_4_digits, sw.bank_issuer, sw.network, sw.card_variant)
        if reg_customer:
            for rc in reg_customer.cards.all():
                _add_card(rc.last_4_digits, rc.bank_name, rc.card_network, rc.card_variant)

    # Also lookup Card-to-Card transactions for this customer
    if phone_digits:
        phone_key = phone_digits[-10:] if len(phone_digits) >= 10 else phone_digits
        c2c_qs = CardToCardPayment.objects.filter(customer_phone__icontains=phone_key).order_by('-date', '-id')
    elif len(last_4_digits) >= 4:
        l4_val = last_4_digits[-4:]
        c2c_qs = CardToCardPayment.objects.filter(
            models.Q(source_card_last4__iexact=l4_val) | models.Q(target_card_last4__iexact=l4_val)
        ).order_by('-date', '-id')
    else:
        c2c_qs = CardToCardPayment.objects.none()

    previous_c2c_count = c2c_qs.count()
    if phone_digits:
        for c2c in c2c_qs:
            _add_card(c2c.source_card_last4, c2c.source_card_bank, c2c.source_card_network, '')
            _add_card(c2c.target_card_last4, c2c.target_card_bank, c2c.target_card_network, '')
            if not customer_name and c2c.customer_name:
                customer_name = c2c.customer_name
            if not customer_phone and c2c.customer_phone:
                customer_phone = c2c.customer_phone

    found = bool(found or previous_c2c_count > 0)

    req_role, _, _ = get_requester_info(request)
    is_admin_viewer = req_role == 'admin'

    def _sanitize_splits(splits):
        if not isinstance(splits, list):
            return []
        cleaned = []
        for sp in splits:
            if not isinstance(sp, dict):
                continue
            sp_copy = dict(sp)
            if not is_admin_viewer:
                sp_copy.pop('pg_charges', None)
                sp_copy.pop('profit', None)
                sp_copy.pop('our_charges', None)
            cleaned.append(sp_copy)
        return cleaned

    previous_transactions = []

    for sw in swipes_qs[:100]:
        import re as _re
        sw_phone = ''
        m_ph = _re.search(r'\b\d{10}\b', f"{sw.title} {sw.payout_dest} {sw.source_id}")
        if m_ph:
            sw_phone = m_ph.group(0)
        entry = {
            'record_type': 'CREDIT_SWIPE',
            'record_label': 'Credit Swipe',
            'id': sw.id,
            'date': sw.date.isoformat() if sw.date else '',
            'created_at': sw.created_at.isoformat() if sw.created_at else '',
            'branch': sw.branch or '',
            'staff_name': sw.client_name or '',
            'customer_name': sw.customer_name or '',
            'customer_phone': sw_phone or customer_phone,
            'amount': str(sw.amount or '0.00'),
            'customer_amount': str(sw.source_id or ''),
            'customer_charge_rate': str(sw.rate) if sw.rate is not None else '',
            'gateway': sw.payment_mode or '',
            'sub_gateway': sw.sub_gateway or '',
            'payment_method': sw.payout_dest or '',
            'card_details': {
                'bank': sw.bank_issuer or '',
                'network': sw.network or '',
                'variant': sw.card_variant or '',
                'last_4': sw.last_4_digits or '',
                'card_region': sw.card_region or 'DOMESTIC',
            },
            'swipe_splits': _sanitize_splits(sw.swipe_splits),
            'payout_splits': _sanitize_splits(sw.payout_splits),
            'is_verified': bool(sw.is_verified),
            'settlement_status': sw.settlement_status or 'SETTLED',
        }
        if is_admin_viewer:
            entry['profit_made'] = str(sw.profit_made or '0.00')
            entry['platform_charge'] = str(sw.platform_charge or '0.00')
            entry['our_charge_rate'] = str(sw.original_charges) if sw.original_charges is not None else ''
        previous_transactions.append(entry)

    for b in bills_qs[:100]:
        entry = {
            'record_type': 'BILL_PAYMENT',
            'record_label': 'Bill Payment',
            'id': b.id,
            'date': b.date.isoformat() if b.date else '',
            'created_at': b.created_at.isoformat() if b.created_at else '',
            'branch': b.branch or '',
            'staff_name': b.employee_name or '',
            'customer_name': b.customer_name or '',
            'customer_phone': b.customer_phone or customer_phone,
            'bill_category': b.bill_category or 'CREDIT_CARD',
            'biller_name': b.biller_name or '',
            'amount': str(b.total_bill_amount or '0.00'),
            'paid_amount': str(b.total_paid_amount or '0.00'),
            'pending_amount': str(b.pending_amount or '0.00'),
            'total_swipe_amount': str(b.total_swipe_amount or '0.00'),
            'customer_amount': str(b.total_customer_paid or b.customer_payout_amount or b.total_paid_amount or '0.00'),
            'customer_charge_rate': str(b.customer_rate) if b.customer_rate is not None else '',
            'gateway': b.mode_of_pay or '',
            'sub_gateway': '',
            'payment_method': b.charges_payment_mode or '',
            'card_details': {
                'bank': b.cc_bank or '',
                'network': b.card_type or '',
                'variant': b.cc_variant or '',
                'last_4': b.cc_last_4 or '',
            },
            'swipe_splits': _sanitize_splits(b.swipe_splits),
            'bill_splits': _sanitize_splits(b.bill_splits),
            'bill_status': b.bill_status or '',
            'settlement_status': b.settlement_status or 'SUCCESS',
        }
        if is_admin_viewer:
            entry['profit_made'] = str(b.total_profit or '0.00')
            entry['platform_charge'] = str(b.total_pg_charges or '0.00')
        previous_transactions.append(entry)

    for c2c in c2c_qs[:100]:
        entry = {
            'record_type': 'CARD_TO_CARD',
            'record_label': 'Card to Card',
            'id': c2c.id,
            'date': c2c.date.isoformat() if c2c.date else '',
            'created_at': c2c.created_at.isoformat() if c2c.created_at else '',
            'branch': c2c.branch or '',
            'staff_name': c2c.staff_name or '',
            'customer_name': c2c.customer_name or '',
            'customer_phone': c2c.customer_phone or customer_phone,
            'amount': str(c2c.principal_amount or '0.00'),
            'customer_amount': str(c2c.customer_payout_amount or '0.00'),
            'customer_charge_rate': str(c2c.customer_charge_rate) if c2c.customer_charge_rate is not None else '',
            'gateway': c2c.gateway or '',
            'sub_gateway': c2c.sub_gateway or '',
            'payment_method': c2c.payment_method or '',
            'card_details': {
                'bank': c2c.source_card_bank or '',
                'network': c2c.source_card_network or '',
                'variant': '',
                'last_4': c2c.source_card_last4 or '',
                'target_bank': c2c.target_card_bank or '',
                'target_network': c2c.target_card_network or '',
                'target_last_4': c2c.target_card_last4 or '',
            },
            'payout_splits': _sanitize_splits(c2c.payout_splits),
            'settlement_status': c2c.settlement_status or 'SETTLED',
        }
        if is_admin_viewer:
            entry['profit_made'] = str(c2c.profit_made or '0.00')
            entry['platform_charge'] = str(c2c.platform_charge or '0.00')
            entry['our_charge_rate'] = str(c2c.our_charge_rate) if c2c.our_charge_rate is not None else ''
        previous_transactions.append(entry)

    previous_transactions.sort(key=lambda item: (item.get('date') or '', item.get('id') or 0), reverse=True)

    return Response({
        'found': found,
        'previous_bills_count': previous_bills_count,
        'previous_swipes_count': previous_swipes_count,
        'previous_c2c_count': previous_c2c_count,
        'customer_name': customer_name,
        'customer_phone': customer_phone,
        'cc_bank': cc_bank,
        'card_type': card_type,
        'cc_variant': cc_variant,
        'cc_last_4': cc_last_4,
        'cards': existing_cards,
        'previous_transactions': previous_transactions,
        'approval_request': BillingApprovalRequestSerializer(latest_approval).data if latest_approval else None,
    })


class BillingApprovalRequestViewSet(viewsets.ModelViewSet):
    serializer_class = BillingApprovalRequestSerializer

    def get_queryset(self):
        queryset = BillingApprovalRequest.objects.all().order_by('-created_at', '-id')
        role, user_branch, _ = get_requester_info(self.request)

        if role == 'staff':
            queryset = queryset.filter(date=datetime.date.today())
            assigned_branch = user_branch or self.request.query_params.get('branch')
            if assigned_branch:
                queryset = queryset.filter(branch__iexact=assigned_branch)
        else:
            branch = self.request.query_params.get('branch')
            if branch:
                queryset = queryset.filter(branch__iexact=branch)
            date_param = self.request.query_params.get('date')
            if date_param:
                queryset = queryset.filter(date=date_param)
            else:
                queryset = queryset.filter(date=datetime.date.today())

        status_param = self.request.query_params.get('status')
        if status_param:
            queryset = queryset.filter(status__iexact=status_param)

        phone = ''.join(c for c in (self.request.query_params.get('phone') or '') if c.isdigit())
        last_4 = ''.join(c for c in (self.request.query_params.get('last_4') or '') if c.isdigit())
        if phone or last_4:
            q = models.Q()
            if len(phone) >= 10:
                q |= models.Q(customer_phone__icontains=phone[-10:])
            elif phone:
                q |= models.Q(customer_phone__icontains=phone)
            if len(last_4) >= 4:
                q |= models.Q(cc_last_4__iexact=last_4[-4:])
            queryset = queryset.filter(q)

        return queryset

    def create(self, request, *args, **kwargs):
        _, user_branch, username = get_requester_info(request)
        data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
        branch_val = (data.get('branch') or user_branch or 'Vijayawada').strip()
        phone_raw = str(data.get('customer_phone') or '').strip()
        last_4_raw = str(data.get('cc_last_4') or '').strip()
        phone_digits = ''.join(c for c in phone_raw if c.isdigit())
        last_4_digits = ''.join(c for c in last_4_raw if c.isdigit())

        if not phone_digits and len(last_4_digits) < 4:
            return Response(
                {'detail': 'Customer phone number or card last 4 digits is required to request approval.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Reuse existing today's APPROVED or PENDING request for the same customer
        match_q = models.Q()
        if len(phone_digits) >= 10:
            match_q |= models.Q(customer_phone__icontains=phone_digits[-10:])
        elif phone_digits:
            match_q |= models.Q(customer_phone__icontains=phone_digits)
        if len(last_4_digits) >= 4:
            match_q |= models.Q(cc_last_4__iexact=last_4_digits[-4:])

        existing = (
            BillingApprovalRequest.objects.filter(
                date=datetime.date.today(),
                branch__iexact=branch_val,
                status__in=['APPROVED', 'PENDING'],
            )
            .filter(match_q)
            .order_by('-id')
            .first()
        )
        if existing:
            if existing.status == 'PENDING':
                if data.get('customer_name'):
                    existing.customer_name = str(data.get('customer_name')).strip()
                if data.get('cc_bank'):
                    existing.cc_bank = str(data.get('cc_bank')).strip()
                if data.get('card_type'):
                    existing.card_type = str(data.get('card_type')).strip()
                if data.get('cc_variant'):
                    existing.cc_variant = str(data.get('cc_variant')).strip()
                if data.get('remarks'):
                    existing.remarks = str(data.get('remarks')).strip()
                if data.get('total_bill_amount'):
                    existing.total_bill_amount = parse_decimal_safe(data.get('total_bill_amount'))
                if data.get('reason'):
                    existing.reason = str(data.get('reason')).strip()
                existing.save()
            return Response(BillingApprovalRequestSerializer(existing).data, status=status.HTTP_200_OK)

        data['branch'] = branch_val
        data['requested_by'] = str(data.get('requested_by') or username or 'Staff').strip()
        data['status'] = 'PENDING'
        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='approve')
    def approve(self, request, pk=None):
        role, _, username = get_requester_info(request)
        if role not in ('admin', 'team_lead'):
            raise PermissionDenied('Only Team Lead or Administrator can approve billing requests.')

        obj = self.get_object()
        obj.status = 'APPROVED'
        obj.reviewed_by = (
            str(request.data.get('reviewed_by') or '').strip()
            or username
            or ('Administrator' if role == 'admin' else 'Team Lead')
        )
        obj.reviewed_role = role
        obj.reviewed_at = timezone.now()
        obj.save()
        return Response(BillingApprovalRequestSerializer(obj).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='reject')
    def reject(self, request, pk=None):
        role, _, username = get_requester_info(request)
        if role not in ('admin', 'team_lead'):
            raise PermissionDenied('Only Team Lead or Administrator can reject billing requests.')

        obj = self.get_object()
        obj.status = 'REJECTED'
        obj.reviewed_by = (
            str(request.data.get('reviewed_by') or '').strip()
            or username
            or ('Administrator' if role == 'admin' else 'Team Lead')
        )
        obj.reviewed_role = role
        obj.reviewed_at = timezone.now()
        obj.save()
        return Response(BillingApprovalRequestSerializer(obj).data, status=status.HTTP_200_OK)

@api_view(['POST'])
def login_view(request):
    username = str(request.data.get('username', '')).strip()
    password = str(request.data.get('password', '')).strip()

    if not username or not password:
        return Response({'detail': 'Username and password are required.'}, status=status.HTTP_400_BAD_REQUEST)

    # 1. Admin authentication (checks DB customized password first, fallback to admin123)
    if username.lower() == 'admin':
        admin_rec = Directory.objects.filter(
            models.Q(username__iexact='admin') | models.Q(category__iexact='Admin')
        ).first()
        valid_password = admin_rec.password if (admin_rec and admin_rec.password) else 'admin123'
        if password == valid_password:
            branch_val = admin_rec.branch if admin_rec else 'Vijayawada'
            return Response({
                'authenticated': True,
                'role': 'admin',
                'username': 'admin',
                'name': admin_rec.name if admin_rec else 'Administrator',
                'branch': branch_val,
                'category': 'Admin',
                'can_access_billing': True,
                'preferred_theme': resolve_user_preferred_theme('admin', 'admin'),
                'token': issue_auth_token('admin', branch_val, 'admin'),
            })
        else:
            return Response({'detail': 'Invalid admin password.'}, status=status.HTTP_401_UNAUTHORIZED)

    # Default Team Lead quick-login (teamlead / lead123)
    if username.lower() == 'teamlead' and password == 'lead123':
        lead_user = Directory.objects.filter(
            models.Q(username__iexact='teamlead') | models.Q(name__iexact='Team Lead')
        ).first()
        if lead_user:
            if not lead_user.is_active:
                return Response({
                    'detail': 'Your account has been deactivated. Please contact your Administrator.'
                }, status=status.HTTP_403_FORBIDDEN)
            return Response({
                'authenticated': True,
                'role': 'team_lead',
                'username': lead_user.username or 'teamlead',
                'name': lead_user.name or 'Team Lead',
                'branch': lead_user.branch or 'Vijayawada',
                'email': lead_user.email,
                'phone': lead_user.phone,
                'is_active': lead_user.is_active,
                'category': 'Team Lead',
                'can_access_billing': True,
                'preferred_theme': resolve_user_preferred_theme('team_lead', lead_user.username or 'teamlead'),
                'token': issue_auth_token('team_lead', lead_user.branch or 'Vijayawada', lead_user.username or 'teamlead'),
            })
        return Response({
            'authenticated': True,
            'role': 'team_lead',
            'username': 'teamlead',
            'name': 'Team Lead',
            'branch': 'Vijayawada',
            'category': 'Team Lead',
            'can_access_billing': True,
            'preferred_theme': resolve_user_preferred_theme('team_lead', 'teamlead'),
            'token': issue_auth_token('team_lead', 'Vijayawada', 'teamlead'),
        })

    # 2. Staff & Team Lead directory authentication (created by Admin in Employee Management)
    staff = Directory.objects.filter(
        models.Q(username__iexact=username) | models.Q(name__iexact=username)
    ).first()

    if staff and staff.password == password:
        if not staff.is_active:
            return Response({
                'detail': 'Your account has been deactivated. Please contact your Administrator.'
            }, status=status.HTTP_403_FORBIDDEN)

        is_lead = (staff.category or '').strip().lower() in ['team lead', 'team_lead', 'teamlead', 'lead']
        assigned_role = 'team_lead' if is_lead else 'staff'

        return Response({
            'authenticated': True,
            'id': staff.id,
            'role': assigned_role,
            'username': staff.username or staff.name,
            'name': staff.name,
            'branch': staff.branch or 'Vijayawada',
            'email': staff.email,
            'phone': staff.phone,
            'monthly_salary': float(staff.monthly_salary or 0),
            'trusted_device_id': staff.trusted_device_id or '',
            'is_active': staff.is_active,
            'category': staff.category or ('Team Lead' if is_lead else 'Staff'),
            'can_access_billing': True if is_lead else bool(staff.can_access_billing),
            'preferred_theme': (staff.preferred_theme or 'classic') if (staff.preferred_theme in VALID_THEMES) else 'classic',
            'token': issue_auth_token(assigned_role, staff.branch or 'Vijayawada', staff.username or staff.name),
        })

    return Response({
        'detail': 'Invalid credentials. Only registered staff and team leads created by Admin can log in.'
    }, status=status.HTTP_401_UNAUTHORIZED)


@api_view(['GET'])
def my_permissions_view(request):
    role, _, username = get_requester_info(request)
    return Response({
        'role': role or 'staff',
        'can_access_billing': resolve_user_billing_access(role, username),
        'preferred_theme': resolve_user_preferred_theme(role, username),
    }, status=status.HTTP_200_OK)


@api_view(['GET', 'POST', 'PATCH'])
def my_theme_preference_view(request):
    role, branch, username = get_requester_info(request)
    if request.method == 'GET':
        return Response({
            'preferred_theme': resolve_user_preferred_theme(role, username),
        }, status=status.HTTP_200_OK)

    chosen = str(
        request.data.get('preferred_theme')
        or request.data.get('theme')
        or ''
    ).strip().lower()
    if chosen not in VALID_THEMES:
        return Response(
            {'detail': f"Invalid theme '{chosen}'. Valid choices: {', '.join(VALID_THEMES)}."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    rec = _find_directory_user(role, username)
    if not rec:
        if role == 'admin':
            rec = Directory.objects.create(
                name='Administrator',
                username='admin',
                password='admin123',
                category='Admin',
                branch=branch or 'Vijayawada',
                is_active=True,
                preferred_theme=chosen,
            )
        elif role == 'team_lead':
            rec = Directory.objects.create(
                name='Team Lead',
                username='teamlead',
                password='lead123',
                category='Team Lead',
                branch=branch or 'Vijayawada',
                is_active=True,
                preferred_theme=chosen,
            )
        else:
            return Response(
                {'detail': 'Authenticated user profile was not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
    else:
        rec.preferred_theme = chosen
        rec.save(update_fields=['preferred_theme'])

    return Response(
        {
            'preferred_theme': chosen,
            'username': rec.username or rec.name,
            'role': role or 'staff',
        },
        status=status.HTTP_200_OK,
    )

@api_view(['GET', 'POST', 'PATCH'])
def admin_password_view(request):
    """
    Allows Admin to inspect and update their master login password and recovery code.
    """
    role, _, _ = get_requester_info(request)
    if role in ('staff', 'team_lead'):
        raise PermissionDenied('Only Administrators can inspect or update the Admin master password.')

    admin_rec = Directory.objects.filter(
        models.Q(username__iexact='admin') | models.Q(category__iexact='Admin')
    ).first()

    if request.method == 'GET':
        current_pwd = admin_rec.password if admin_rec else 'admin123'
        return Response({
            'username': 'admin',
            'password': current_pwd,
            'is_customized': bool(admin_rec),
            'has_recovery_code': bool(admin_rec and admin_rec.recovery_code),
            'recovery_code': admin_rec.recovery_code if admin_rec else '',
            'name': admin_rec.name if admin_rec else 'Administrator',
        })

    new_password = str(request.data.get('new_password') or request.data.get('password') or '').strip()
    recovery_code = request.data.get('recovery_code')
    if not new_password and recovery_code is None:
        return Response({'detail': 'New password cannot be empty.'}, status=status.HTTP_400_BAD_REQUEST)

    if not admin_rec:
        admin_rec = Directory.objects.create(
            name='Administrator',
            username='admin',
            password=new_password or 'admin123',
            recovery_code=str(recovery_code or '').strip(),
            category='Admin',
            branch='Vijayawada',
            is_active=True,
        )
    else:
        if new_password:
            admin_rec.password = new_password
        if recovery_code is not None:
            admin_rec.recovery_code = str(recovery_code).strip()
        admin_rec.category = 'Admin'
        admin_rec.save()

    return Response({
        'success': True,
        'detail': 'Admin master password updated successfully.',
        'username': 'admin',
        'password': admin_rec.password,
        'has_recovery_code': bool(admin_rec.recovery_code),
        'recovery_code': admin_rec.recovery_code,
    })


@api_view(['POST'])
def admin_password_reset_view(request):
    """
    Resets Admin master password from the Login screen using the configured Recovery Code
    (either saved on the Admin record or ADMIN_RECOVERY_KEY env var).
    """
    provided_code = str(request.data.get('recovery_code') or '').strip()
    new_password = str(request.data.get('new_password') or request.data.get('password') or '').strip()
    if not provided_code:
        return Response({'detail': 'Recovery Code is required.'}, status=status.HTTP_400_BAD_REQUEST)
    if not new_password:
        return Response({'detail': 'New password cannot be empty.'}, status=status.HTTP_400_BAD_REQUEST)

    admin_rec = Directory.objects.filter(
        models.Q(username__iexact='admin') | models.Q(category__iexact='Admin')
    ).first()
    env_code = os.environ.get('ADMIN_RECOVERY_KEY', '').strip()
    saved_code = (admin_rec.recovery_code or '').strip() if admin_rec else ''

    valid_codes = [c for c in (saved_code, env_code) if c]
    if not valid_codes:
        return Response(
            {
                'detail': 'No Recovery Code is set yet. Run "python manage.py reset_admin_password <new_password>" on the server terminal, then set a Recovery Code under Employee Management.'
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    if provided_code not in valid_codes:
        return Response({'detail': 'Invalid Recovery Code.'}, status=status.HTTP_401_UNAUTHORIZED)

    if not admin_rec:
        admin_rec = Directory.objects.create(
            name='Administrator',
            username='admin',
            password=new_password,
            recovery_code=saved_code,
            category='Admin',
            branch='Vijayawada',
            is_active=True,
        )
    else:
        admin_rec.password = new_password
        admin_rec.category = 'Admin'
        admin_rec.save()

    return Response({
        'success': True,
        'detail': 'Admin password reset successfully! You can now sign in with your new password.',
    })


def get_client_ip(request):
    x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if x_forwarded:
        ip = x_forwarded.split(',')[0].strip()
        if ip:
            return ip
    return (request.META.get('REMOTE_ADDR') or '').strip()


def haversine_meters(lat1, lon1, lat2, lon2):
    r = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def resolve_logged_in_employee(username):
    clean = (username or '').strip()
    if not clean:
        return None
    return Directory.objects.filter(
        models.Q(username__iexact=clean) | models.Q(name__iexact=clean)
    ).first()


def _parse_year_month(month_param):
    today = datetime.date.today()
    if month_param and re.match(r'^\d{4}-\d{1,2}$', str(month_param).strip()):
        y_str, m_str = str(month_param).strip().split('-', 1)
        y = int(y_str)
        m = int(m_str)
        if 1 <= m <= 12:
            return y, m
    return today.year, today.month


def compute_monthly_salary_summary(employee, year, month):
    days_in_month = calendar.monthrange(year, month)[1]
    records = AttendanceRecord.objects.filter(
        employee=employee,
        date__year=year,
        date__month=month,
    ).order_by('date', 'id')

    present_days = 0
    half_days = 0
    absent_days = 0
    holiday_days = 0
    week_off_days = 0
    total_debits = Decimal('0.00')
    total_bonus = Decimal('0.00')
    total_ot_hours = Decimal('0.00')
    total_ot_wages = Decimal('0.00')

    for rec in records:
        if rec.status == 'PRESENT':
            present_days += 1
        elif rec.status == 'HALF_DAY':
            half_days += 1
        elif rec.status == 'ABSENT':
            absent_days += 1
        elif rec.status == 'HOLIDAY':
            holiday_days += 1
        elif rec.status == 'WEEK_OFF':
            week_off_days += 1
        total_debits += Decimal(str(rec.debits or 0))
        total_bonus += Decimal(str(rec.bonus or 0))
        total_ot_hours += Decimal(str(rec.ot_hours or 0))
        total_ot_wages += Decimal(str(rec.ot_wages or 0))

    marked_days = present_days + half_days + absent_days + holiday_days + week_off_days
    not_set_days = max(0, days_in_month - marked_days)

    monthly_salary = Decimal(str(employee.monthly_salary or 0)).quantize(Decimal('0.01'))
    per_day_salary = (monthly_salary / Decimal(days_in_month)).quantize(Decimal('0.01'))
    half_day_salary = (per_day_salary / Decimal('2')).quantize(Decimal('0.01'))
    paid_full_days = present_days + holiday_days + week_off_days
    earned_base = (Decimal(paid_full_days) * per_day_salary) + (Decimal(half_days) * half_day_salary)
    earned_salary_till_date = (earned_base - total_debits + total_bonus + total_ot_wages).quantize(Decimal('0.01'))

    return {
        'employee_id': employee.id,
        'employee_name': employee.name,
        'employee_username': employee.username or '',
        'employee_category': employee.category,
        'branch': employee.branch,
        'month': f"{year:04d}-{month:02d}",
        'days_in_month': days_in_month,
        'monthly_salary': float(monthly_salary),
        'per_day_salary': float(per_day_salary),
        'half_day_salary': float(half_day_salary),
        'present_days': present_days,
        'half_days': half_days,
        'absent_days': absent_days,
        'holiday_days': holiday_days,
        'week_off_days': week_off_days,
        'not_set_days': not_set_days,
        'debits': float(total_debits.quantize(Decimal('0.01'))),
        'bonus': float(total_bonus.quantize(Decimal('0.01'))),
        'ot_hours': float(total_ot_hours.quantize(Decimal('0.01'))),
        'ot_wages': float(total_ot_wages.quantize(Decimal('0.01'))),
        'earned_salary_till_date': float(earned_salary_till_date),
    }


def _decode_selfie_data(raw_data, filename_prefix='selfie'):
    s = (raw_data or '').strip()
    if not s:
        return None
    ext = 'jpg'
    b64 = s
    if s.startswith('data:') and ',' in s:
        header, b64 = s.split(',', 1)
        if 'png' in header.lower():
            ext = 'png'
        elif 'webp' in header.lower():
            ext = 'webp'
    try:
        binary = base64.b64decode(b64)
        return ContentFile(binary, name=f"{filename_prefix}_{uuid.uuid4().hex[:10]}.{ext}")
    except Exception:
        return None


class BranchOfficeConfigViewSet(viewsets.ModelViewSet):
    serializer_class = BranchOfficeConfigSerializer

    def _ensure_defaults(self):
        for b in ('Vijayawada', 'Bhavanipuram'):
            if not BranchOfficeConfig.objects.filter(branch__iexact=b).exists():
                BranchOfficeConfig.objects.create(branch=b, radius_meters=100)

    def get_queryset(self):
        self._ensure_defaults()
        qs = BranchOfficeConfig.objects.all().order_by('branch')
        branch = self.request.query_params.get('branch')
        if branch:
            qs = qs.filter(branch__iexact=branch)
        return qs

    def perform_create(self, serializer):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can modify branch geofence or IP settings.')
        serializer.save()

    def perform_update(self, serializer):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can modify branch geofence or IP settings.')
        serializer.save()

    def perform_destroy(self, instance):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can delete branch location settings.')
        instance.delete()

    @action(detail=False, methods=['get'], url_path='my-network')
    def my_network(self, request):
        return Response({'ip': get_client_ip(request)})


def finalize_completed_day_attendance(branch_filter='', year=None, month=None, target_date=None, include_today=False):
    """
    When a day is completed:
    1) Any active non-admin employee who checked in (PRESENT/HALF_DAY) without checking out gets auto out-logged.
    2) Any active non-admin employee without an attendance record on a completed day gets marked ABSENT.
    """
    ist = ZoneInfo('Asia/Kolkata')
    local_now = timezone.now().astimezone(ist)
    today_ist = local_now.date()

    try:
        cfg = InactivityConfig.objects.filter(branch='ALL').first()
        work_end_hour = min(23, max(18, int(getattr(cfg, 'work_end_hour', 21) or 21)))
    except Exception:
        work_end_hour = 21

    auto_checked_out = 0
    absent_marked = 0

    # 1. Always auto out-log any unclosed check-in from completed days (< today_ist, or today if include_today)
    open_qs = AttendanceRecord.objects.select_related('employee').filter(
        status__in=['PRESENT', 'HALF_DAY'],
        check_out_time__isnull=True,
    )
    if target_date is not None:
        open_qs = open_qs.filter(date=target_date)
    elif include_today:
        open_qs = open_qs.filter(date__lte=today_ist)
    else:
        open_qs = open_qs.filter(date__lt=today_ist)

    if branch_filter and str(branch_filter).upper() != 'ALL':
        open_qs = open_qs.filter(branch__iexact=branch_filter)

    for rec in open_qs:
        d = rec.date
        co_dt = datetime.datetime(d.year, d.month, d.day, work_end_hour, 0, 0, tzinfo=ist)
        if rec.check_in_time and rec.check_in_time >= co_dt:
            end_of_day = datetime.datetime(d.year, d.month, d.day, 23, 59, 0, tzinfo=ist)
            co_dt = end_of_day if end_of_day > rec.check_in_time else (rec.check_in_time + datetime.timedelta(minutes=1))
        rec.check_out_time = co_dt
        if not rec.check_out_location_note:
            rec.check_out_location_note = 'Auto Out-Log (Day Completed)'
        if not rec.check_out_remarks:
            rec.check_out_remarks = 'Auto out-logged when day completed'
        rec.save(update_fields=['check_out_time', 'check_out_location_note', 'check_out_remarks', 'updated_at'])
        auto_checked_out += 1

    # 2. Mark ABSENT for missing attendance on completed days
    emps = Directory.objects.filter(is_active=True).exclude(category__iexact='Admin')
    if branch_filter and str(branch_filter).upper() != 'ALL':
        emps = emps.filter(branch__iexact=branch_filter)
    emps = list(emps)
    if not emps:
        return {'absent_marked': absent_marked, 'auto_checked_out': auto_checked_out}

    dates_to_check = []
    if target_date is not None:
        if target_date < today_ist or include_today:
            dates_to_check = [target_date]
    else:
        eff_year = year or today_ist.year
        eff_month = month or today_ist.month
        # Automatic backfill runs only for the active current month so historical test fixtures stay deterministic
        if (eff_year, eff_month) == (today_ist.year, today_ist.month):
            month_start = datetime.date(eff_year, eff_month, 1)
            end_day = today_ist if include_today else (today_ist - datetime.timedelta(days=1))
            if end_day >= month_start:
                # Start from earliest recorded attendance in this month (or yesterday if none yet)
                first_att = AttendanceRecord.objects.filter(
                    date__gte=month_start,
                    date__lte=end_day,
                ).order_by('date').values_list('date', flat=True).first()
                start_day = first_att if first_att else end_day
                cur = start_day
                while cur <= end_day:
                    dates_to_check.append(cur)
                    cur += datetime.timedelta(days=1)

    for d in dates_to_check:
        existing_emp_ids = set(
            AttendanceRecord.objects.filter(date=d, employee__in=emps).values_list('employee_id', flat=True)
        )
        for emp in emps:
            if emp.id in existing_emp_ids:
                continue
            _, created = AttendanceRecord.objects.get_or_create(
                employee=emp,
                date=d,
                defaults={
                    'branch': emp.branch or 'Vijayawada',
                    'status': 'ABSENT',
                    'marked_by': 'System (Auto-Absent)',
                    'remarks': 'Auto-marked Absent: day completed without attendance',
                },
            )
            if created:
                absent_marked += 1

    if include_today or (target_date is not None and target_date == today_ist):
        alert_qs = InactivityAlert.objects.filter(status__in=['ACTIVE', 'ACKNOWLEDGED'])
        if branch_filter and str(branch_filter).upper() != 'ALL':
            alert_qs = alert_qs.filter(branch__iexact=branch_filter)
        alert_qs.update(status='RESOLVED', updated_at=timezone.now())

    return {'absent_marked': absent_marked, 'auto_checked_out': auto_checked_out}


class AttendanceRecordViewSet(viewsets.ModelViewSet):
    serializer_class = AttendanceRecordSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        role, user_branch, username = get_requester_info(self.request)
        month_param = self.request.query_params.get('month')
        branch_param = self.request.query_params.get('branch') or (user_branch if role != 'admin' else '')
        if month_param and '-' in month_param:
            y, m = _parse_year_month(month_param)
            finalize_completed_day_attendance(branch_filter=branch_param or '', year=y, month=m)
        elif self.action == 'list':
            finalize_completed_day_attendance(branch_filter=branch_param or '')

        qs = AttendanceRecord.objects.select_related('employee').all().order_by('-date', '-id')

        if role != 'admin':
            emp = resolve_logged_in_employee(username)
            if not emp:
                return AttendanceRecord.objects.none()
            req_emp_id = self.request.query_params.get('employee_id')
            if req_emp_id and str(req_emp_id) != str(emp.id):
                raise PermissionDenied('Access Denied: You can only view your own attendance records.')
            qs = qs.filter(employee=emp)
        else:
            branch = self.request.query_params.get('branch')
            if branch:
                qs = qs.filter(branch__iexact=branch)
            emp_id = self.request.query_params.get('employee_id')
            if emp_id:
                qs = qs.filter(employee_id=emp_id)

        date_param = self.request.query_params.get('date')
        if date_param:
            qs = qs.filter(date=date_param)
        month_param = self.request.query_params.get('month')
        if month_param and '-' in month_param:
            y, m = _parse_year_month(month_param)
            qs = qs.filter(date__year=y, date__month=m)
        return qs

    def perform_create(self, serializer):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Staff and Team Leads must use self check-in (/api/attendance/check-in/).')
        serializer.save()

    def perform_update(self, serializer):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can edit attendance records.')
        serializer.save()

    def perform_destroy(self, instance):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can delete attendance records.')
        instance.delete()

    def _verify_anti_proxy(self, request, emp, role, user_branch, action_label='check-in'):
        device_id = str(request.data.get('device_id') or request.headers.get('X-Device-Id') or '').strip()
        if role != 'admin' and not device_id:
            raise ValidationError(
                {'detail': 'Trusted Device ID missing. Enable browser storage and retry.'}
            )

        # Anti-Proxy 1: Trusted Device Binding
        if role != 'admin':
            if emp.trusted_device_id and emp.trusted_device_id != device_id:
                raise PermissionDenied(
                    f'Unrecognized device! Proxy {action_label} from another phone/browser is blocked. Contact Administrator to reset your bound device.'
                )
            if not emp.trusted_device_id:
                emp.trusted_device_id = device_id
                emp.device_bound_at = timezone.now()
                emp.save(update_fields=['trusted_device_id', 'device_bound_at'])

        # Anti-Proxy 2: Branch Location (100m GPS Geofence) / Allowed IP Verification
        branch_name = emp.branch or user_branch or 'Vijayawada'
        cfg = BranchOfficeConfig.objects.filter(branch__iexact=branch_name).first()
        client_ip = get_client_ip(request)

        def _to_float(val):
            if val is None or str(val).strip() == '':
                return None
            try:
                return float(val)
            except (TypeError, ValueError):
                return None

        lat = _to_float(request.data.get('latitude'))
        lng = _to_float(request.data.get('longitude'))
        allowed_ips = [ip.strip() for ip in (cfg.allowed_ips or '').split(',') if ip.strip()] if cfg else []
        ip_ok = bool(client_ip and client_ip in allowed_ips)

        location_verified = False
        location_note = ''

        if role != 'admin':
            if cfg and cfg.latitude is not None and cfg.longitude is not None:
                radius = cfg.radius_meters or 100
                if ip_ok:
                    location_verified = True
                    location_note = f"Branch IP verified ({client_ip})"
                elif lat is not None and lng is not None:
                    dist = haversine_meters(lat, lng, cfg.latitude, cfg.longitude)
                    if dist <= radius:
                        location_verified = True
                        location_note = f"GPS verified ({dist:.1f}m within {radius}m)"
                    else:
                        raise PermissionDenied(
                            f"Outside {branch_name} geofence ({dist:.0f}m away; max {radius}m allowed) and IP ({client_ip or 'unknown'}) is not whitelisted."
                        )
                else:
                    raise PermissionDenied(
                        f"Branch location check failed: allow GPS access (within {radius}m of {branch_name}) or connect via branch network IP."
                    )
            elif cfg and allowed_ips:
                if ip_ok:
                    location_verified = True
                    location_note = f"Branch IP verified ({client_ip})"
                else:
                    raise PermissionDenied(
                        f"Network IP ({client_ip or 'unknown'}) is not in {branch_name} allowed branch IPs."
                    )
            else:
                if lat is not None and lng is not None:
                    location_verified = True
                    location_note = f"GPS logged ({lat:.5f}, {lng:.5f}) • IP {client_ip or 'unknown'}"
                else:
                    location_verified = False
                    location_note = f"IP logged ({client_ip or 'unknown'}) • Configure branch GPS/IP for strict lock"
        else:
            location_verified = True
            location_note = f'Admin {action_label}'

        # Anti-Proxy 3: Live Camera Selfie
        selfie_file = request.FILES.get('selfie_photo')
        if not selfie_file:
            prefix = f"emp_{emp.id}_{action_label.replace('-', '_')}"
            selfie_file = _decode_selfie_data(request.data.get('selfie_data'), prefix)

        if role != 'admin' and cfg and cfg.require_selfie and not selfie_file:
            raise ValidationError(
                {'detail': f'Live camera selfie snapshot is required for branch attendance {action_label}.'}
            )

        return {
            'branch_name': branch_name,
            'device_id': device_id,
            'client_ip': client_ip,
            'lat': lat,
            'lng': lng,
            'location_verified': location_verified,
            'location_note': location_note,
            'selfie_file': selfie_file,
        }

    @action(detail=False, methods=['post'], url_path='check-in')
    def check_in(self, request):
        role, user_branch, username = get_requester_info(request)
        emp = resolve_logged_in_employee(username)

        requested_emp_id = request.data.get('employee_id')
        if role == 'admin' and requested_emp_id:
            emp = Directory.objects.filter(id=requested_emp_id).first()

        if not emp:
            raise PermissionDenied('Employee profile not found for self check-in.')

        if role != 'admin' and requested_emp_id and str(requested_emp_id) != str(emp.id):
            raise PermissionDenied('Proxy check-in blocked: you can only mark your own attendance.')

        raw_status = str(request.data.get('status') or 'PRESENT').strip().upper().replace(' ', '_')
        if raw_status not in ('PRESENT', 'HALF_DAY'):
            return Response(
                {'detail': 'Self check-in only permits Present or Half Day status.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        today = datetime.date.today()
        existing_today = AttendanceRecord.objects.filter(employee=emp, date=today).first()
        if existing_today and role != 'admin':
            return Response(
                {'detail': f"Today's attendance is already marked as {existing_today.get_status_display()}. Contact Admin for corrections."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        meta = self._verify_anti_proxy(request, emp, role, user_branch, action_label='check-in')

        defaults = {
            'branch': meta['branch_name'],
            'status': raw_status,
            'device_id': meta['device_id'],
            'ip_address': meta['client_ip'],
            'latitude': meta['lat'],
            'longitude': meta['lng'],
            'location_verified': meta['location_verified'],
            'location_note': meta['location_note'],
            'marked_by': emp.name if role != 'admin' else 'Administrator',
            'remarks': str(request.data.get('remarks') or '').strip(),
        }
        record, _ = AttendanceRecord.objects.update_or_create(
            employee=emp,
            date=today,
            defaults=defaults,
        )
        if meta['selfie_file']:
            record.selfie_photo = meta['selfie_file']
            record.save(update_fields=['selfie_photo'])
        if emp:
            emp.last_activity_at = record.check_in_time or timezone.now()
            emp.save(update_fields=['last_activity_at'])
            InactivityAlert.objects.filter(
                employee=emp,
                status__in=['ACTIVE', 'ACKNOWLEDGED'],
            ).update(status='RESOLVED', updated_at=timezone.now())

        return Response(
            AttendanceRecordSerializer(record, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['post'], url_path='check-out')
    def check_out(self, request):
        role, user_branch, username = get_requester_info(request)
        emp = resolve_logged_in_employee(username)

        requested_emp_id = request.data.get('employee_id')
        if role == 'admin' and requested_emp_id:
            emp = Directory.objects.filter(id=requested_emp_id).first()

        if not emp:
            raise PermissionDenied('Employee profile not found for check-out attendance.')

        if role != 'admin' and requested_emp_id and str(requested_emp_id) != str(emp.id):
            raise PermissionDenied('Proxy check-out blocked: you can only mark your own out-time attendance.')

        today = datetime.date.today()
        record = AttendanceRecord.objects.filter(employee=emp, date=today).first()
        if not record:
            return Response(
                {'detail': 'Please mark your Check-In attendance first before marking Out / Logout attendance.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if record.check_out_time and role != 'admin':
            return Response(
                {'detail': "Today's Out / Logout attendance is already recorded. Contact Admin for corrections."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        meta = self._verify_anti_proxy(request, emp, role, user_branch, action_label='check-out')

        record.check_out_time = timezone.now()
        record.check_out_latitude = meta['lat']
        record.check_out_longitude = meta['lng']
        record.check_out_ip = meta['client_ip']
        record.check_out_location_verified = meta['location_verified']
        record.check_out_location_note = meta['location_note']
        record.check_out_remarks = str(request.data.get('remarks') or '').strip()
        if meta['selfie_file']:
            record.check_out_selfie_photo = meta['selfie_file']
        record.save()
        if emp:
            emp.last_activity_at = record.check_out_time or timezone.now()
            emp.save(update_fields=['last_activity_at'])
            InactivityAlert.objects.filter(
                employee=emp,
                status__in=['ACTIVE', 'ACKNOWLEDGED'],
            ).update(status='RESOLVED', updated_at=timezone.now())

        return Response(
            AttendanceRecordSerializer(record, context={'request': request}).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=['post'], url_path='admin-mark')
    def admin_mark(self, request):
        role, _, _ = get_requester_info(request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can manually mark or adjust employee attendance.')

        emp_id = request.data.get('employee_id')
        emp = Directory.objects.filter(id=emp_id).first() if emp_id else None
        if not emp:
            return Response({'detail': 'Valid employee_id is required.'}, status=status.HTTP_400_BAD_REQUEST)

        target_date = parse_date_str(request.data.get('date'))
        raw_status = str(request.data.get('status') or 'PRESENT').strip().upper().replace(' ', '_')
        valid_statuses = {'PRESENT', 'HALF_DAY', 'ABSENT', 'HOLIDAY', 'WEEK_OFF'}
        if raw_status not in valid_statuses:
            return Response({'detail': 'Invalid attendance status.'}, status=status.HTTP_400_BAD_REQUEST)

        defaults = {
            'branch': emp.branch or request.data.get('branch') or 'Vijayawada',
            'status': raw_status,
            'debits': parse_decimal_safe(request.data.get('debits')),
            'bonus': parse_decimal_safe(request.data.get('bonus')),
            'ot_hours': parse_decimal_safe(request.data.get('ot_hours')),
            'ot_wages': parse_decimal_safe(request.data.get('ot_wages')),
            'remarks': str(request.data.get('remarks') or '').strip(),
            'marked_by': 'Administrator',
            'ip_address': get_client_ip(request),
            'location_verified': True,
            'location_note': 'Admin Entry',
        }
        record, _ = AttendanceRecord.objects.update_or_create(
            employee=emp,
            date=target_date,
            defaults=defaults,
        )
        ist = ZoneInfo('Asia/Kolkata')
        today_ist = timezone.now().astimezone(ist).date()
        if target_date == today_ist:
            if raw_status in ('PRESENT', 'HALF_DAY', 'HOLIDAY', 'WEEK_OFF'):
                InactivityAlert.objects.filter(
                    employee=emp,
                    status__in=['ACTIVE', 'ACKNOWLEDGED'],
                ).update(status='RESOLVED', updated_at=timezone.now())
            if raw_status in ('PRESENT', 'HALF_DAY'):
                emp.last_activity_at = record.check_in_time or timezone.now()
                emp.save(update_fields=['last_activity_at'])
        return Response(
            AttendanceRecordSerializer(record, context={'request': request}).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=['post'], url_path='finalize-day')
    def finalize_day(self, request):
        role, _, _ = get_requester_info(request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can manually finalize day attendance.')
        branch = str(request.data.get('branch') or '').strip()
        raw_date = str(request.data.get('date') or '').strip()
        include_today = str(request.data.get('include_today') or '').strip().lower() in ('1', 'true', 'yes')
        target_date = parse_date_str(raw_date) if raw_date else None
        result = finalize_completed_day_attendance(
            branch_filter=branch,
            target_date=target_date,
            include_today=include_today,
        )
        log_audit_event(
            request,
            'FINALIZE_DAY',
            'AttendanceRecord',
            branch=branch or 'ALL',
            summary=f"Finalized day attendance: {result['absent_marked']} absent, {result['auto_checked_out']} auto out-log",
        )
        return Response(result, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        role, user_branch, username = get_requester_info(request)
        year, month = _parse_year_month(request.query_params.get('month'))
        emp_id = request.query_params.get('employee_id')
        branch_param = request.query_params.get('branch') or (user_branch if role != 'admin' else '')
        finalize_completed_day_attendance(branch_filter=branch_param or '', year=year, month=month)

        if role != 'admin':
            emp = resolve_logged_in_employee(username)
            if not emp:
                raise PermissionDenied('Access Denied: Employee profile not found.')
            if emp_id and str(emp.id) != str(emp_id):
                raise PermissionDenied('Access Denied: You can only view your own attendance and earned salary.')
            return Response(compute_monthly_salary_summary(emp, year, month), status=status.HTTP_200_OK)

        if emp_id:
            emp = Directory.objects.filter(id=emp_id).first()
            if not emp:
                return Response({'detail': 'Employee not found.'}, status=status.HTTP_404_NOT_FOUND)
            return Response(compute_monthly_salary_summary(emp, year, month), status=status.HTTP_200_OK)

        # Admin requesting all branch employees' summaries
        branch = request.query_params.get('branch')
        qs = Directory.objects.exclude(category__iexact='Admin').order_by('name')
        if branch:
            qs = qs.filter(branch__iexact=branch)
        summaries = [compute_monthly_salary_summary(e, year, month) for e in qs]
        return Response(summaries, status=status.HTTP_200_OK)


class ExpenseViewSet(viewsets.ModelViewSet):
    serializer_class = ExpenseSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        qs = Expense.objects.all().order_by('-expense_date', '-expense_time', '-id')
        role, user_branch, _ = get_requester_info(self.request)

        if role in ('staff', 'team_lead'):
            branch = user_branch if role == 'staff' else (self.request.query_params.get('branch') or user_branch)
            if branch:
                qs = qs.filter(branch__iexact=branch)
            year = self.request.query_params.get('year')
            if year:
                qs = qs.filter(expense_date__year=year)
            month = self.request.query_params.get('month')
            if month:
                qs = qs.filter(expense_date__month=month)
            date_param = self.request.query_params.get('date')
            if date_param:
                qs = qs.filter(expense_date=date_param)
            status_param = self.request.query_params.get('status')
            if status_param:
                qs = qs.filter(status__iexact=status_param)
            return qs

        branch = self.request.query_params.get('branch')
        if branch:
            qs = qs.filter(branch__iexact=branch)
        year = self.request.query_params.get('year')
        if year:
            qs = qs.filter(expense_date__year=year)
        month = self.request.query_params.get('month')
        if month:
            qs = qs.filter(expense_date__month=month)
        date_param = self.request.query_params.get('date')
        if date_param:
            qs = qs.filter(expense_date=date_param)
        status_param = self.request.query_params.get('status')
        if status_param:
            qs = qs.filter(status__iexact=status_param)
        return qs

    def perform_create(self, serializer):
        role, user_branch, username = get_requester_info(self.request)
        emp = resolve_logged_in_employee(username)

        if emp:
            resolved_name = emp.name
            resolved_user = emp.username or emp.name
        elif username:
            resolved_name = username
            resolved_user = username
        else:
            resolved_name = 'Administrator' if role == 'admin' else 'Staff'
            resolved_user = resolved_name

        if role == 'staff' and user_branch:
            branch_val = user_branch
        else:
            branch_val = serializer.validated_data.get('branch') or user_branch or 'Vijayawada'

        exp_date = serializer.validated_data.get('expense_date') or parse_date_str(self.request.data.get('date')) or datetime.date.today()
        backdate_approval = enforce_backdated_entry_permission(
            self.request,
            'EXPENSE',
            exp_date,
            branch=branch_val,
            summary=f"Expense ₹{serializer.validated_data.get('amount') or 0}",
        )

        expense_time = serializer.validated_data.get('expense_time') or timezone.localtime().time().replace(microsecond=0)
        expense_status = serializer.validated_data.get('status') if role == 'admin' else 'PENDING'
        category_val = str(serializer.validated_data.get('category') or 'LOCAL_OPS').strip().upper()
        pay_source_val = str(serializer.validated_data.get('payment_source') or 'CASH_DRAWER').strip().upper()

        exp = serializer.save(
            branch=branch_val,
            logged_by=resolved_name,
            logged_by_username=resolved_user,
            logged_by_role=role or 'staff',
            category=category_val,
            payment_source=pay_source_val,
            expense_time=expense_time,
            status=expense_status or ('APPROVED' if role == 'admin' else 'PENDING'),
        )
        mark_backdate_approval_used(self.request, backdate_approval, 'Expense', exp.id)
        touch_employee_activity(role, username or resolved_user, exp.created_at)
        log_audit_event(
            self.request,
            'CREATE',
            'Expense',
            entity_id=exp.id,
            branch=exp.branch,
            summary=f"Logged expense ₹{exp.amount} ({exp.category}) [{exp.status}]",
        )

    def perform_update(self, serializer):
        role, user_branch, _ = get_requester_info(self.request)
        instance = self.get_object()
        if role == 'staff' and user_branch and instance.branch.strip().lower() != user_branch.strip().lower():
            raise PermissionDenied('Staff can only edit expenses in their assigned branch.')
        extra = {}
        if role != 'admin':
            extra['status'] = instance.status
            if role == 'staff' and user_branch:
                extra['branch'] = instance.branch
        else:
            if 'status' in serializer.validated_data:
                extra['status'] = serializer.validated_data.get('status')
        if 'category' in serializer.validated_data:
            extra['category'] = str(serializer.validated_data.get('category') or instance.category or 'LOCAL_OPS').strip().upper()
        if 'payment_source' in serializer.validated_data:
            extra['payment_source'] = str(serializer.validated_data.get('payment_source') or instance.payment_source or 'CASH_DRAWER').strip().upper()
        exp = serializer.save(**extra)
        log_audit_event(
            self.request,
            'UPDATE',
            'Expense',
            entity_id=exp.id,
            branch=exp.branch,
            summary=f"Updated expense #{exp.id} (₹{exp.amount})",
        )

    def perform_destroy(self, instance):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can delete expense records.')
        log_audit_event(self.request, 'DELETE', 'Expense', entity_id=instance.id, branch=instance.branch, summary=f"Deleted expense ₹{instance.amount}")
        instance.delete()

    @action(detail=True, methods=['post'], url_path='set-status')
    def set_status(self, request, pk=None):
        role, _, username = get_requester_info(request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can approve or reject expenses.')
        exp = self.get_object()
        new_status = str(request.data.get('status') or '').strip().upper()
        if new_status not in ('APPROVED', 'PENDING', 'REJECTED'):
            return Response({'detail': 'Invalid status.'}, status=status.HTTP_400_BAD_REQUEST)
        exp.status = new_status
        exp.reviewed_by = username or 'Administrator'
        exp.reviewed_at = timezone.now()
        exp.save(update_fields=['status', 'reviewed_by', 'reviewed_at'])
        log_audit_event(request, new_status, 'Expense', entity_id=exp.id, branch=exp.branch, summary=f"Expense #{exp.id} marked {new_status}")
        return Response(ExpenseSerializer(exp, context={'request': request}).data, status=status.HTTP_200_OK)


@api_view(['GET'])
def gateway_wallets_view(request):
    """
    Return aggregated website gateway wallet balances.
    Supports wallet_scope:
      - 'SWIPE' (default): Swipe & Card-to-Card shared wallets
      - 'BILLING': Credit Bill Payment separate wallets
    Accessible to all logged-in roles (Admin, Team Lead, Staff).
    """
    role, user_branch, _ = get_requester_info(request)
    branch_param = (request.query_params.get('branch') or '').strip()
    if role == 'staff' and user_branch:
        branch_val = user_branch
    else:
        branch_val = branch_param or user_branch

    wallet_scope = (request.query_params.get('wallet_scope') or 'SWIPE').strip().upper()
    if wallet_scope not in ('SWIPE', 'BILLING', 'CASH', 'QR'):
        wallet_scope = 'SWIPE'

    date_param = (request.query_params.get('date') or '').strip()
    year_param = (request.query_params.get('year') or '').strip()

    tx_qs = Transaction.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    c2c_qs = CardToCardPayment.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    bill_qs = BillingTransaction.objects.exclude(settlement_status__in=['FAILED', 'REFUNDED'])
    wallet_qs = WalletLedgerEntry.objects.filter(wallet_scope=wallet_scope)
    branch_tx_for_splits = Transaction.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    branch_c2c_for_splits = CardToCardPayment.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    debt_pay_qs = CustomerDebtPayment.objects.all().order_by('-payment_date', '-payment_time', '-id')
    exp_qs = Expense.objects.filter(status='APPROVED')
    sal_qs = SalaryPayout.objects.filter(amount_paid__gt=Decimal('0.00'))
    if branch_val:
        tx_qs = tx_qs.filter(branch__iexact=branch_val)
        c2c_qs = c2c_qs.filter(branch__iexact=branch_val)
        bill_qs = bill_qs.filter(branch__iexact=branch_val)
        wallet_qs = wallet_qs.filter(branch__iexact=branch_val)
        branch_tx_for_splits = branch_tx_for_splits.filter(branch__iexact=branch_val)
        branch_c2c_for_splits = branch_c2c_for_splits.filter(branch__iexact=branch_val)
        debt_pay_qs = debt_pay_qs.filter(branch__iexact=branch_val)
        exp_qs = exp_qs.filter(branch__iexact=branch_val)
        sal_qs = sal_qs.filter(branch__iexact=branch_val)

    if date_param:
        tx_qs = tx_qs.filter(date=date_param)
        c2c_qs = c2c_qs.filter(date=date_param)
        bill_qs = bill_qs.filter(date=date_param)
        wallet_qs = wallet_qs.filter(date=date_param)
        debt_pay_qs = debt_pay_qs.filter(payment_date=date_param)
        exp_qs = exp_qs.filter(expense_date=date_param)
        sal_qs = sal_qs.filter(paid_date=date_param)
    elif year_param and year_param.upper() != 'ALL' and year_param.isdigit():
        y_int = int(year_param)
        tx_qs = tx_qs.filter(date__year=y_int)
        c2c_qs = c2c_qs.filter(date__year=y_int)
        bill_qs = bill_qs.filter(date__year=y_int)
        wallet_qs = wallet_qs.filter(date__year=y_int)
        debt_pay_qs = debt_pay_qs.filter(payment_date__year=y_int)
        exp_qs = exp_qs.filter(expense_date__year=y_int)
        sal_qs = sal_qs.filter(paid_date__year=y_int)

    if wallet_scope == 'CASH':
        added_inflow = 0.0
        for w_entry in wallet_qs:
            amt = float(w_entry.amount or 0)
            if w_entry.entry_type == 'DEDUCT':
                added_inflow -= amt
            else:
                added_inflow += amt

        swipe_cash_debit = 0.0
        for tx in branch_tx_for_splits:
            p_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []
            fallback_dt = str(tx.date or '')
            if p_splits:
                for sp in p_splits:
                    if not isinstance(sp, dict):
                        continue
                    sp_date = str(sp.get('date') or fallback_dt).strip()
                    if date_param and sp_date != date_param:
                        continue
                    if not date_param and year_param and year_param.upper() != 'ALL' and year_param.isdigit():
                        if not sp_date.startswith(year_param):
                            continue
                    sp_gw = str(sp.get('gateway') or '').strip().upper()
                    sp_pm = str(sp.get('payment_method') or '').strip().upper()
                    if sp_gw == 'CASH' or sp_pm == 'CASH':
                        swipe_cash_debit += float(sp.get('amount') or 0)
            elif str(tx.payout_dest or '').strip().upper() == 'CASH':
                if date_param and fallback_dt != date_param:
                    continue
                if not date_param and year_param and year_param.upper() != 'ALL' and year_param.isdigit():
                    if not fallback_dt.startswith(year_param):
                        continue
                cust_f = float(parse_decimal_safe(tx.source_id)) or max(
                    0.0, round(float(tx.amount or 0) * (1.0 - float(tx.rate or 0) / 100.0), 2)
                )
                if float(tx.pending_customer_payout or 0) == 0.0:
                    swipe_cash_debit += cust_f

        bill_cash_inflow = 0.0
        bill_cash_debit = 0.0
        for bill in bill_qs:
            c_splits = bill.charges_splits if isinstance(bill.charges_splits, list) else []
            if c_splits:
                for csp in c_splits:
                    if isinstance(csp, dict) and str(csp.get('mode') or '').strip().upper() == 'CASH':
                        bill_cash_inflow += float(csp.get('amount') or 0)
            elif str(bill.charges_payment_mode or '').strip().upper() == 'CASH':
                bill_cash_inflow += float(bill.total_customer_charges or 0)
            b_splits = bill.bill_splits if isinstance(bill.bill_splits, list) else []
            for sp in b_splits:
                if isinstance(sp, dict) and str(sp.get('gateway') or '').strip().upper() == 'CASH':
                    bill_cash_debit += float(sp.get('amount') or 0)
            p_splits = bill.payout_splits if isinstance(bill.payout_splits, list) else []
            for sp in p_splits:
                if isinstance(sp, dict) and (str(sp.get('gateway') or '').strip().upper() == 'CASH' or str(sp.get('payment_method') or '').strip().upper() == 'CASH'):
                    bill_cash_debit += float(sp.get('amount') or 0)

        c2c_cash_debit = 0.0
        for c2c in branch_c2c_for_splits:
            c2c_splits = c2c.payout_splits if isinstance(c2c.payout_splits, list) else []
            fallback_dt = str(c2c.date or '')
            for sp in c2c_splits:
                if not isinstance(sp, dict):
                    continue
                sp_date = str(sp.get('date') or fallback_dt).strip()
                if date_param and sp_date != date_param:
                    continue
                if not date_param and year_param and year_param.upper() != 'ALL' and year_param.isdigit() and not sp_date.startswith(year_param):
                    continue
                if str(sp.get('gateway') or '').strip().upper() == 'CASH' or str(sp.get('payment_method') or '').strip().upper() == 'CASH':
                    c2c_cash_debit += float(sp.get('amount') or 0)

        debt_cash_inflow = 0.0
        debt_cash_payments = []
        for dp in debt_pay_qs:
            if str(dp.payment_mode or '').strip().upper() == 'CASH':
                debt_cash_inflow += float(dp.amount_paid or 0)
                debt_cash_payments.append(CustomerDebtPaymentSerializer(dp).data)

        expense_cash_debit = 0.0
        for exp in exp_qs:
            if str(exp.payment_source or 'CASH_DRAWER').strip().upper() == 'CASH_DRAWER':
                expense_cash_debit += float(exp.amount or 0)

        salary_cash_debit = 0.0
        for sal in sal_qs:
            if str(sal.payment_mode or 'CASH').strip().upper() == 'CASH':
                salary_cash_debit += float(sal.amount_paid or 0)

        total_cash_debit = swipe_cash_debit + bill_cash_debit + c2c_cash_debit + expense_cash_debit + salary_cash_debit
        total_cash_balance = round(added_inflow + bill_cash_inflow + debt_cash_inflow - total_cash_debit, 2)
        recent_topups = WalletLedgerEntrySerializer(wallet_qs[:200], many=True).data
        shift_qs = CashShiftClose.objects.all()
        if branch_val:
            shift_qs = shift_qs.filter(branch__iexact=branch_val)
        latest_shift = shift_qs.order_by('-shift_date', '-id').first()
        return Response({
            'branch': branch_val or 'All Branches',
            'wallet_scope': 'CASH',
            'total_balance': total_cash_balance,
            'added_inflow': round(added_inflow, 2),
            'bill_cash_inflow': round(bill_cash_inflow, 2),
            'debt_cash_inflow': round(debt_cash_inflow, 2),
            'debt_cash_payments': debt_cash_payments,
            'swipe_cash_debit': round(swipe_cash_debit, 2),
            'bill_cash_debit': round(bill_cash_debit, 2),
            'c2c_cash_debit': round(c2c_cash_debit, 2),
            'expense_cash_debit': round(expense_cash_debit, 2),
            'salary_cash_debit': round(salary_cash_debit, 2),
            'latest_shift_close': CashShiftCloseSerializer(latest_shift).data if latest_shift else None,
            'wallets': [{
                'gateway': 'CASH',
                'wallet_title': 'Cash Wallet',
                'wallet_scope': 'CASH',
                'added_balance': round(added_inflow, 2),
                'earned_balance': round(bill_cash_inflow + debt_cash_inflow, 2),
                'paid_out': round(total_cash_debit, 2),
                'total_balance': total_cash_balance,
            }],
            'recent_topups': recent_topups,
        }, status=status.HTTP_200_OK)

    if wallet_scope == 'QR':
        def _is_central_qr(val):
            return re.sub(r'[^A-Z0-9]', '', str(val or '').strip().upper()) == 'CENTRALQR'

        added_inflow = 0.0
        for w_entry in wallet_qs:
            amt = float(w_entry.amount or 0)
            if w_entry.entry_type == 'DEDUCT':
                added_inflow -= amt
            else:
                added_inflow += amt

        swipe_qr_debit = 0.0
        for tx in branch_tx_for_splits:
            p_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []
            fallback_dt = str(tx.date or '')
            if p_splits:
                for sp in p_splits:
                    if not isinstance(sp, dict):
                        continue
                    sp_date = str(sp.get('date') or fallback_dt).strip()
                    if date_param and sp_date != date_param:
                        continue
                    if not date_param and year_param and year_param.upper() != 'ALL' and year_param.isdigit():
                        if not sp_date.startswith(year_param):
                            continue
                    if _is_central_qr(sp.get('gateway')) or _is_central_qr(sp.get('payment_method')):
                        swipe_qr_debit += float(sp.get('amount') or 0)
            elif _is_central_qr(tx.payout_dest):
                if date_param and fallback_dt != date_param:
                    continue
                if not date_param and year_param and year_param.upper() != 'ALL' and year_param.isdigit():
                    if not fallback_dt.startswith(year_param):
                        continue
                cust_f = float(parse_decimal_safe(tx.source_id)) or max(
                    0.0, round(float(tx.amount or 0) * (1.0 - float(tx.rate or 0) / 100.0), 2)
                )
                if float(tx.pending_customer_payout or 0) == 0.0:
                    swipe_qr_debit += cust_f

        bill_qr_inflow = 0.0
        bill_qr_debit = 0.0
        for bill in bill_qs:
            c_splits = bill.charges_splits if isinstance(bill.charges_splits, list) else []
            if c_splits:
                for csp in c_splits:
                    if isinstance(csp, dict) and _is_central_qr(csp.get('mode')):
                        bill_qr_inflow += float(csp.get('amount') or 0)
            elif _is_central_qr(bill.charges_payment_mode):
                bill_qr_inflow += float(bill.total_customer_charges or 0)
            b_splits = bill.bill_splits if isinstance(bill.bill_splits, list) else []
            for sp in b_splits:
                if isinstance(sp, dict) and _is_central_qr(sp.get('gateway')):
                    bill_qr_debit += float(sp.get('amount') or 0)
            p_splits = bill.payout_splits if isinstance(bill.payout_splits, list) else []
            for sp in p_splits:
                if isinstance(sp, dict) and _is_central_qr(sp.get('gateway')):
                    bill_qr_debit += float(sp.get('amount') or 0)

        debt_qr_inflow = 0.0
        debt_qr_payments = []
        for dp in debt_pay_qs:
            if _is_central_qr(dp.payment_mode):
                debt_qr_inflow += float(dp.amount_paid or 0)
                debt_qr_payments.append(CustomerDebtPaymentSerializer(dp).data)

        c2c_qr_debit = 0.0
        for c2c in branch_c2c_for_splits:
            c2c_splits = c2c.payout_splits if isinstance(c2c.payout_splits, list) else []
            fallback_dt = str(c2c.date or '')
            for sp in c2c_splits:
                if not isinstance(sp, dict):
                    continue
                sp_date = str(sp.get('date') or fallback_dt).strip()
                if date_param and sp_date != date_param:
                    continue
                if not date_param and year_param and year_param.upper() != 'ALL' and year_param.isdigit() and not sp_date.startswith(year_param):
                    continue
                if _is_central_qr(sp.get('gateway')) or _is_central_qr(sp.get('payment_method')):
                    c2c_qr_debit += float(sp.get('amount') or 0)

        expense_qr_debit = 0.0
        for exp in exp_qs:
            if _is_central_qr(exp.payment_source):
                expense_qr_debit += float(exp.amount or 0)

        salary_qr_debit = 0.0
        for sal in sal_qs:
            if _is_central_qr(sal.payment_mode):
                salary_qr_debit += float(sal.amount_paid or 0)

        total_qr_debit = swipe_qr_debit + bill_qr_debit + c2c_qr_debit + expense_qr_debit + salary_qr_debit
        total_qr_balance = round(
            added_inflow + bill_qr_inflow + debt_qr_inflow - total_qr_debit, 2
        )
        qr_list = list(wallet_qs[:200])
        reconciled_count = sum(1 for w in qr_list if w.reconciled or w.reconciliation_status == 'MATCHED')
        pending_rec_count = sum(1 for w in qr_list if w.reconciliation_status == 'PENDING')
        disputed_rec_count = sum(1 for w in qr_list if w.reconciliation_status == 'DISPUTED')
        recent_topups = WalletLedgerEntrySerializer(qr_list, many=True).data
        return Response({
            'branch': branch_val or 'All Branches',
            'wallet_scope': 'QR',
            'total_balance': total_qr_balance,
            'added_inflow': round(added_inflow, 2),
            'bill_qr_inflow': round(bill_qr_inflow, 2),
            'debt_qr_inflow': round(debt_qr_inflow, 2),
            'swipe_qr_debit': round(swipe_qr_debit, 2),
            'bill_qr_debit': round(bill_qr_debit, 2),
            'c2c_qr_debit': round(c2c_qr_debit, 2),
            'expense_qr_debit': round(expense_qr_debit, 2),
            'salary_qr_debit': round(salary_qr_debit, 2),
            'debt_qr_payments': debt_qr_payments,
            'reconciliation': {
                'matched': reconciled_count,
                'pending': pending_rec_count,
                'disputed': disputed_rec_count,
            },
            'wallets': [{
                'gateway': 'CENTRAL_QR',
                'wallet_title': 'Central QR Wallet',
                'wallet_scope': 'QR',
                'added_balance': round(added_inflow, 2),
                'earned_balance': round(bill_qr_inflow + debt_qr_inflow, 2),
                'paid_out': round(total_qr_debit, 2),
                'total_balance': total_qr_balance,
            }],
            'recent_topups': recent_topups,
        }, status=status.HTTP_200_OK)

    canonical_by_compact = {}
    ordered_names = []

    def _register(raw_name):
        clean = str(raw_name or '').strip().upper()
        if not clean:
            return None
        ck = re.sub(r'[^A-Z0-9]', '', clean)
        if not ck:
            return None
        if ck not in canonical_by_compact:
            canonical_by_compact[ck] = clean
            ordered_names.append(clean)
        return canonical_by_compact[ck]

    for pc in PlatformCharge.objects.all().order_by('name'):
        _register(pc.name)
    for default_gw in ('N1 PAY', 'BANKPAY', 'DIGISEVA', 'FINKEDA', 'PAYBIJILI 9'):
        _register(default_gw)

    buckets = {}

    def _ensure(raw_name):
        label = _register(raw_name) or 'OTHER'
        if label not in buckets:
            buckets[label] = {
                'gateway': label,
                'wallet_title': f"{label} Wallet",
                'wallet_scope': wallet_scope,
                'added_balance': 0.0,
                'swipe_balance': 0.0,
                'c2c_balance': 0.0,
                'bill_balance': 0.0,
                'earned_balance': 0.0,
                'paid_out': 0.0,
                'total_balance': 0.0,
                'tx_count': 0,
            }
        return buckets[label]

    for name in ordered_names:
        _ensure(name)

    for w_entry in wallet_qs:
        bkt = _ensure(w_entry.gateway or 'OTHER')
        amt = float(w_entry.amount or 0)
        if w_entry.entry_type == 'DEDUCT':
            bkt['added_balance'] = round(bkt['added_balance'] - amt, 2)
            bkt['total_balance'] = round(bkt['total_balance'] - amt, 2)
        else:
            bkt['added_balance'] = round(bkt['added_balance'] + amt, 2)
            bkt['total_balance'] = round(bkt['total_balance'] + amt, 2)

    if wallet_scope == 'SWIPE':
        for tx in tx_qs:
            tx_swipes = tx.swipe_splits if isinstance(tx.swipe_splits, list) else []
            if tx_swipes:
                continue  # Handled per-split across branch_tx_for_splits below
            bkt = _ensure(tx.payment_mode or tx.transaction_type or 'OTHER')
            amt_f = float(tx.amount or 0)
            rate_f = float(tx.rate or 0)
            orig_f = float(tx.original_charges or 0)
            fee_f = float(tx.platform_charge or 0)
            src_f = float(parse_decimal_safe(tx.source_id))
            p_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []

            if tx.wallet_settled:
                amt = float(tx.settled_wallet_amount or 0)
            elif (
                amt_f > 0
                and (rate_f > 0 or orig_f > 0 or src_f > 0)
                and not p_splits
                and float(tx.total_customer_paid or 0) == 0.0
                and float(tx.pending_customer_payout or 0) == 0.0
            ):
                amt = max(0.0, round(amt_f - (amt_f * (orig_f / 100.0)) - fee_f, 2))
                legacy_cust = src_f if src_f > 0.0 else max(0.0, round(amt_f - (amt_f * (rate_f / 100.0)), 2))
                if legacy_cust > 0.0:
                    bkt['paid_out'] = round(bkt['paid_out'] + legacy_cust, 2)
                    bkt['total_balance'] = round(bkt['total_balance'] - legacy_cust, 2)
            else:
                amt = float(tx.profit_made or 0)

            bkt['swipe_balance'] = round(bkt['swipe_balance'] + amt, 2)
            bkt['earned_balance'] = round(bkt['earned_balance'] + amt, 2)
            bkt['total_balance'] = round(bkt['total_balance'] + amt, 2)
            bkt['tx_count'] += 1

        for tx in branch_tx_for_splits:
            tx_swipes = tx.swipe_splits if isinstance(tx.swipe_splits, list) else []
            if not tx_swipes:
                continue
            fallback_dt = str(tx.date or '')
            for sw in tx_swipes:
                if not isinstance(sw, dict):
                    continue
                sw_date = str(sw.get('date') or fallback_dt).strip()
                if date_param and sw_date != date_param:
                    continue
                if not date_param and year_param and year_param.upper() != 'ALL' and year_param.isdigit():
                    if not sw_date.startswith(year_param):
                        continue
                bkt = _ensure(sw.get('gateway') or tx.payment_mode or 'OTHER')
                amt = float(sw.get('settled_amount') or 0) if tx.wallet_settled else float(sw.get('profit') or 0)
                bkt['swipe_balance'] = round(bkt['swipe_balance'] + amt, 2)
                bkt['earned_balance'] = round(bkt['earned_balance'] + amt, 2)
                bkt['total_balance'] = round(bkt['total_balance'] + amt, 2)
                bkt['tx_count'] += 1

        for tx in branch_tx_for_splits:
            p_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []
            if not p_splits:
                continue
            fallback_dt = str(tx.date or '')
            for sp in p_splits:
                if not isinstance(sp, dict):
                    continue
                sp_date = str(sp.get('date') or fallback_dt).strip()
                if date_param and sp_date != date_param:
                    continue
                if not date_param and year_param and year_param.upper() != 'ALL' and year_param.isdigit():
                    if not sp_date.startswith(year_param):
                        continue
                amt = float(sp.get('amount') or 0)
                if amt <= 0:
                    continue
                sp_gw = str(sp.get('gateway') or '').strip().upper()
                sp_pm = str(sp.get('payment_method') or '').strip().upper()
                if sp_gw == 'CASH' or sp_pm == 'CASH':
                    continue
                bkt = _ensure(sp_gw or tx.payment_mode or 'OTHER')
                bkt['paid_out'] = round(bkt['paid_out'] + amt, 2)
                bkt['total_balance'] = round(bkt['total_balance'] - amt, 2)

        # Card to Card transactions share the same Swipe wallet pool
        for c2c in c2c_qs:
            bkt = _ensure(c2c.gateway or 'OTHER')
            principal_f = float(c2c.principal_amount or 0)
            our_r = float(c2c.our_charge_rate or 0)
            fee_f = float(c2c.platform_charge or 0)
            pay_amt = float(c2c.customer_payout_amount or 0)
            profit_f = float(c2c.profit_made or 0)

            settled_f = float(c2c.settled_wallet_amount or 0) if c2c.wallet_settled else 0.0
            if settled_f == 0.0 and principal_f > 0.0:
                if our_r > 0.0 or fee_f > 0.0:
                    settled_f = max(0.0, round(principal_f - (principal_f * (our_r / 100.0)) - fee_f, 2))
                elif profit_f > 0.0 and pay_amt > 0.0:
                    settled_f = round(pay_amt + profit_f, 2)
                else:
                    settled_f = principal_f

            bkt['c2c_balance'] = round(bkt['c2c_balance'] + settled_f, 2)
            bkt['earned_balance'] = round(bkt['earned_balance'] + settled_f, 2)
            bkt['total_balance'] = round(bkt['total_balance'] + settled_f, 2)
            bkt['tx_count'] += 1

            c2c_splits = c2c.payout_splits if isinstance(c2c.payout_splits, list) else []
            if c2c_splits:
                for sp in c2c_splits:
                    if not isinstance(sp, dict):
                        continue
                    amt = float(sp.get('amount') or 0)
                    if amt <= 0:
                        continue
                    pay_bkt = _ensure(sp.get('gateway') or c2c.payout_gateway or c2c.gateway or 'OTHER')
                    pay_bkt['paid_out'] = round(pay_bkt['paid_out'] + amt, 2)
                    pay_bkt['total_balance'] = round(pay_bkt['total_balance'] - amt, 2)
            elif (
                float(c2c.pending_customer_payout or 0) == 0.0
                and float(c2c.total_customer_paid or 0) == 0.0
                and pay_amt > 0.0
            ):
                pay_bkt = _ensure(c2c.payout_gateway or c2c.gateway or 'OTHER')
                pay_bkt['paid_out'] = round(pay_bkt['paid_out'] + pay_amt, 2)
                pay_bkt['total_balance'] = round(pay_bkt['total_balance'] - pay_amt, 2)
    else:
        # Separate Credit Bill Payment Wallets
        for bill in bill_qs:
            b_splits = bill.bill_splits if isinstance(bill.bill_splits, list) else []
            for sp in b_splits:
                if not isinstance(sp, dict):
                    continue
                amt = float(sp.get('amount') or 0)
                if amt <= 0:
                    continue
                bkt = _ensure(sp.get('gateway') or bill.mode_of_pay or 'OTHER')
                bkt['paid_out'] = round(bkt['paid_out'] + amt, 2)
                bkt['total_balance'] = round(bkt['total_balance'] - amt, 2)

            p_splits = bill.payout_splits if isinstance(bill.payout_splits, list) else []
            for sp in p_splits:
                if not isinstance(sp, dict):
                    continue
                amt = float(sp.get('amount') or 0)
                if amt <= 0:
                    continue
                bkt = _ensure(sp.get('gateway') or bill.payout_gateway or bill.mode_of_pay or 'OTHER')
                bkt['paid_out'] = round(bkt['paid_out'] + amt, 2)
                bkt['total_balance'] = round(bkt['total_balance'] - amt, 2)

            splits = bill.swipe_splits if isinstance(bill.swipe_splits, list) else []
            if splits:
                for sw in splits:
                    if not isinstance(sw, dict):
                        continue
                    bkt = _ensure(sw.get('gateway') or bill.mode_of_pay or 'OTHER')
                    sw_amt = float(sw.get('amount') or 0)
                    if sw_amt > 0 and sw.get('settled_amount') is not None:
                        amt = float(sw.get('settled_amount') or 0)
                    elif sw_amt > 0 and (sw.get('pg_charges') is not None or sw.get('orig_rate') is not None or sw.get('our_rate') is not None):
                        raw_orig = sw.get('orig_rate') if sw.get('orig_rate') is not None else sw.get('our_rate')
                        pg_c = (
                            float(sw.get('pg_charges'))
                            if sw.get('pg_charges') is not None
                            else (sw_amt * (float(raw_orig or 0) / 100.0))
                        )
                        amt = max(0.0, round(sw_amt - pg_c, 2))
                    elif sw_amt > 0 and sw.get('cust_rate') is not None:
                        cust_c = (
                            float(sw.get('cust_charge'))
                            if sw.get('cust_charge') is not None
                            else (sw_amt * (float(sw.get('cust_rate') or 0) / 100.0))
                        )
                        pg_c = max(0.0, cust_c - float(sw.get('profit') or 0))
                        amt = max(0.0, round(sw_amt - pg_c, 2))
                    else:
                        amt = float(sw.get('profit') or 0)
                    bkt['bill_balance'] = round(bkt['bill_balance'] + amt, 2)
                    bkt['earned_balance'] = round(bkt['earned_balance'] + amt, 2)
                    bkt['total_balance'] = round(bkt['total_balance'] + amt, 2)
                    bkt['tx_count'] += 1
            elif float(bill.total_profit or 0) != 0.0:
                bkt = _ensure(bill.mode_of_pay or 'OTHER')
                amt = float(bill.total_profit or 0)
                bkt['bill_balance'] = round(bkt['bill_balance'] + amt, 2)
                bkt['earned_balance'] = round(bkt['earned_balance'] + amt, 2)
                bkt['total_balance'] = round(bkt['total_balance'] + amt, 2)
                bkt['tx_count'] += 1

    all_keys = ordered_names + [k for k in buckets.keys() if k not in ordered_names]
    wallets = [buckets[k] for k in all_keys if k in buckets]
    total_balance = round(sum(w['total_balance'] for w in wallets), 2)
    recent_topups = WalletLedgerEntrySerializer(wallet_qs[:15], many=True).data

    return Response({
        'branch': branch_val or 'All Branches',
        'wallet_scope': wallet_scope,
        'total_balance': total_balance,
        'wallets': wallets,
        'recent_topups': recent_topups,
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
def wallet_history_view(request):
    """
    Daily wallet history & reconciliation breakdown per wallet.
    Always computes exact carried-forward opening balances (< selected_date),
    selected-date inflows/earned/top-ups/payouts/account transfers, closing balances,
    and all-time live balances using Decimal arithmetic.
    """
    role, user_branch, _ = get_requester_info(request)
    branch_param = (request.query_params.get('branch') or '').strip()
    if role == 'staff' and user_branch:
        branch_val = user_branch
    else:
        branch_val = branch_param or user_branch

    wallet_scope = (request.query_params.get('wallet_scope') or 'SWIPE').strip().upper()
    if wallet_scope not in ('SWIPE', 'BILLING', 'CASH', 'QR'):
        wallet_scope = 'SWIPE'

    ist = ZoneInfo('Asia/Kolkata')
    ist_today = timezone.now().astimezone(ist).date()
    raw_date = (request.query_params.get('date') or '').strip()
    show_all_dates = raw_date.upper() == 'ALL'
    selected_date = None
    if not show_all_dates:
        if raw_date:
            try:
                selected_date = datetime.date.fromisoformat(raw_date[:10])
            except ValueError:
                selected_date = ist_today
        else:
            selected_date = ist_today

    gateway_filter_raw = (request.query_params.get('gateway') or '').strip().upper()
    gateway_filter_ck = re.sub(r'[^A-Z0-9]', '', gateway_filter_raw)

    def _compact(raw):
        return re.sub(r'[^A-Z0-9]', '', str(raw or '').strip().upper())

    def _dec(val):
        try:
            return Decimal(str(val or 0)).quantize(Decimal('0.01'))
        except Exception:
            return parse_decimal_safe(val).quantize(Decimal('0.01'))

    def _to_date_str(val, fallback=''):
        if isinstance(val, datetime.datetime):
            return val.date().isoformat()
        if isinstance(val, datetime.date):
            return val.isoformat()
        s = str(val or '').strip()
        if len(s) >= 10 and re.match(r'^\d{4}-\d{2}-\d{2}', s):
            return s[:10]
        return fallback

    selected_date_str = selected_date.isoformat() if selected_date else ''

    canonical_by_compact = {}
    ordered_names = []

    def _register(raw_name):
        clean = str(raw_name or '').strip().upper()
        if not clean:
            return None
        ck = _compact(clean)
        if not ck:
            return None
        if ck not in canonical_by_compact:
            canonical_by_compact[ck] = clean
            ordered_names.append(clean)
        return canonical_by_compact[ck]

    if wallet_scope == 'CASH':
        _register('CASH')
    elif wallet_scope == 'QR':
        _register('CENTRAL QR')
    else:
        for pc in PlatformCharge.objects.all().order_by('name'):
            _register(pc.name)
        for default_gw in ('N1 PAY', 'BANKPAY', 'DIGISEVA', 'FINKEDA', 'PAYBIJILI 9'):
            _register(default_gw)

    buckets = {}

    def _ensure(raw_name):
        if wallet_scope == 'CASH':
            label = 'CASH'
        elif wallet_scope == 'QR':
            label = 'CENTRAL QR'
        else:
            label = _register(raw_name) or 'OTHER'
        if label not in buckets:
            buckets[label] = {
                'gateway': label,
                'wallet_title': 'Cash Wallet' if label == 'CASH' else ('Central QR Wallet' if label == 'CENTRAL QR' else f'{label} Wallet'),
                'wallet_scope': wallet_scope,
                'opening_balance': Decimal('0.00'),
                'today_earned': Decimal('0.00'),
                'today_added': Decimal('0.00'),
                'today_payouts': Decimal('0.00'),
                'today_transferred_out': Decimal('0.00'),
                'live_balance': Decimal('0.00'),
                'today_tx_count': 0,
                'total_tx_count': 0,
            }
        return buckets[label]

    for nm in ordered_names:
        _ensure(nm)

    events = []

    def _apply_movement(raw_gw, dt_str, category, amount, signed_dir, event_meta=None):
        """
        signed_dir: +1 for inflow/credit, -1 for outflow/debit.
        category: 'EARNED' | 'ADDED' | 'PAYOUT' | 'TRANSFER_OUT'
        """
        amt = _dec(amount)
        if amt <= Decimal('0.00'):
            return
        bkt = _ensure(raw_gw)
        signed_amt = amt if signed_dir > 0 else -amt
        bkt['live_balance'] += signed_amt
        bkt['total_tx_count'] += 1

        is_before = bool(selected_date_str and dt_str and dt_str < selected_date_str)
        is_selected = show_all_dates or (bool(selected_date_str) and dt_str == selected_date_str)

        if is_before:
            bkt['opening_balance'] += signed_amt
        elif is_selected:
            if category == 'EARNED':
                bkt['today_earned'] += amt
            elif category == 'ADDED':
                bkt['today_added'] += amt
            elif category == 'PAYOUT':
                bkt['today_payouts'] += amt
            elif category == 'TRANSFER_OUT':
                bkt['today_transferred_out'] += amt
            bkt['today_tx_count'] += 1

            if event_meta is not None:
                if not gateway_filter_ck or _compact(bkt['gateway']) == gateway_filter_ck:
                    events.append({
                        'date': dt_str or selected_date_str,
                        'gateway': bkt['gateway'],
                        'wallet_scope': wallet_scope,
                        'direction': 'IN' if signed_dir > 0 else 'OUT',
                        'amount': float(amt),
                        **event_meta,
                    })

    tx_qs = Transaction.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    c2c_qs = CardToCardPayment.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    bill_qs = BillingTransaction.objects.exclude(settlement_status__in=['FAILED', 'REFUNDED'])
    wle_qs = WalletLedgerEntry.objects.filter(wallet_scope=wallet_scope)
    debt_pay_qs = CustomerDebtPayment.objects.all()
    exp_qs = Expense.objects.filter(status='APPROVED')
    sal_qs = SalaryPayout.objects.filter(amount_paid__gt=Decimal('0.00'))

    if branch_val and branch_val.upper() != 'ALL':
        tx_qs = tx_qs.filter(branch__iexact=branch_val)
        c2c_qs = c2c_qs.filter(branch__iexact=branch_val)
        bill_qs = bill_qs.filter(branch__iexact=branch_val)
        wle_qs = wle_qs.filter(branch__iexact=branch_val)
        debt_pay_qs = debt_pay_qs.filter(branch__iexact=branch_val)
        exp_qs = exp_qs.filter(branch__iexact=branch_val)
        sal_qs = sal_qs.filter(branch__iexact=branch_val)

    # 1. Manual Wallet Ledger Entries (Top-ups ADD & Account Transfers DEDUCT)
    for w_entry in wle_qs.order_by('-date', '-id'):
        dt_str = _to_date_str(w_entry.date, _to_date_str(w_entry.created_at))
        acc_tail = str(w_entry.account_no or '')[-4:]
        acc_label = f"{w_entry.bank_name or ''} ({'****' + acc_tail if acc_tail else ''})".strip(' ()')
        if w_entry.entry_type == 'DEDUCT':
            _apply_movement(
                w_entry.gateway,
                dt_str,
                'TRANSFER_OUT',
                w_entry.amount,
                -1,
                {
                    'id': f'wle-{w_entry.id}',
                    'type': 'ACCOUNT_TRANSFER',
                    'label': 'Account Transfer',
                    'party': acc_label or w_entry.account_holder_name or 'Company Bank Account',
                    'account_no': f'****{acc_tail}' if acc_tail else '',
                    'ifsc_code': w_entry.ifsc_code or '',
                    'utr_reference': w_entry.utr_reference or '',
                    'staff': w_entry.created_by or '',
                    'note': w_entry.note or '',
                    'reconciliation_status': w_entry.reconciliation_status or 'MATCHED',
                },
            )
        else:
            _apply_movement(
                w_entry.gateway,
                dt_str,
                'ADDED',
                w_entry.amount,
                +1,
                {
                    'id': f'wle-{w_entry.id}',
                    'type': 'WALLET_ADD',
                    'label': 'Wallet Top-Up',
                    'party': acc_label or 'Manual Add Money',
                    'account_no': f'****{acc_tail}' if acc_tail else '',
                    'ifsc_code': w_entry.ifsc_code or '',
                    'utr_reference': w_entry.utr_reference or '',
                    'staff': w_entry.created_by or '',
                    'note': w_entry.note or 'Money Added to Wallet',
                    'reconciliation_status': w_entry.reconciliation_status or 'MATCHED',
                },
            )

    if wallet_scope == 'SWIPE':
        for tx in tx_qs.order_by('-date', '-id'):
            tx_dt = _to_date_str(tx.date, _to_date_str(tx.created_at))
            tx_swipes = tx.swipe_splits if isinstance(tx.swipe_splits, list) else []
            if tx_swipes:
                for idx, sw in enumerate(tx_swipes):
                    if not isinstance(sw, dict):
                        continue
                    sw_dt = _to_date_str(sw.get('date'), tx_dt)
                    sw_amt = _dec(sw.get('settled_amount') or 0) if tx.wallet_settled else _dec(sw.get('profit') or 0)
                    _apply_movement(
                        sw.get('gateway') or tx.payment_mode or 'OTHER',
                        sw_dt,
                        'EARNED',
                        sw_amt,
                        +1,
                        {
                            'id': f'tx-{tx.id}-sw-{idx}',
                            'type': 'SWIPE',
                            'label': 'Credit Swipe',
                            'party': tx.customer_name or tx.title or 'Customer',
                            'utr_reference': tx.utr_reference or '',
                            'staff': tx.client_name or '',
                            'note': f"Swipe #{tx.id} (Principal ₹{_dec(sw.get('amount') or 0)})",
                        },
                    )
            else:
                amt_d = _dec(tx.amount)
                rate_d = _dec(tx.rate)
                orig_d = _dec(tx.original_charges)
                fee_d = _dec(tx.platform_charge)
                src_d = _dec(parse_decimal_safe(tx.source_id))
                p_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []
                if tx.wallet_settled:
                    earned = _dec(tx.settled_wallet_amount)
                elif (
                    amt_d > Decimal('0.00')
                    and (rate_d > Decimal('0.00') or orig_d > Decimal('0.00') or src_d > Decimal('0.00'))
                    and not p_splits
                    and _dec(tx.total_customer_paid) == Decimal('0.00')
                    and _dec(tx.pending_customer_payout) == Decimal('0.00')
                ):
                    earned = max(Decimal('0.00'), (amt_d - (amt_d * (orig_d / Decimal('100'))) - fee_d).quantize(Decimal('0.01')))
                    legacy_cust = src_d if src_d > Decimal('0.00') else max(Decimal('0.00'), (amt_d - (amt_d * (rate_d / Decimal('100')))).quantize(Decimal('0.01')))
                    _apply_movement(
                        tx.payment_mode or tx.transaction_type or 'OTHER',
                        tx_dt,
                        'PAYOUT',
                        legacy_cust,
                        -1,
                        {
                            'id': f'tx-{tx.id}-legpay',
                            'type': 'SWIPE_PAYOUT',
                            'label': 'Customer Payout',
                            'party': tx.customer_name or tx.title or 'Customer',
                            'utr_reference': tx.utr_reference or '',
                            'staff': tx.client_name or '',
                            'note': f"Swipe #{tx.id} Payout ({tx.payout_dest or 'IMPS'})",
                        },
                    )
                else:
                    earned = _dec(tx.profit_made)
                _apply_movement(
                    tx.payment_mode or tx.transaction_type or 'OTHER',
                    tx_dt,
                    'EARNED',
                    earned,
                    +1,
                    {
                        'id': f'tx-{tx.id}',
                        'type': 'SWIPE',
                        'label': 'Credit Swipe',
                        'party': tx.customer_name or tx.title or 'Customer',
                        'utr_reference': tx.utr_reference or '',
                        'staff': tx.client_name or '',
                        'note': f"Swipe #{tx.id} (Principal ₹{amt_d})",
                    },
                )

            p_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []
            for idx, sp in enumerate(p_splits):
                if not isinstance(sp, dict):
                    continue
                sp_gw = str(sp.get('gateway') or '').strip().upper()
                sp_pm = str(sp.get('payment_method') or '').strip().upper()
                if sp_gw == 'CASH' or sp_pm == 'CASH':
                    continue
                sp_dt = _to_date_str(sp.get('date'), tx_dt)
                _apply_movement(
                    sp_gw or tx.payment_mode or 'OTHER',
                    sp_dt,
                    'PAYOUT',
                    sp.get('amount'),
                    -1,
                    {
                        'id': f'tx-{tx.id}-pay-{idx}',
                        'type': 'SWIPE_PAYOUT',
                        'label': 'Customer Payout',
                        'party': tx.customer_name or tx.title or 'Customer',
                        'utr_reference': sp.get('utr_reference') or tx.utr_reference or '',
                        'staff': sp.get('added_by') or tx.client_name or '',
                        'note': f"Swipe #{tx.id} via {sp_pm or 'IMPS'}",
                    },
                )

        for c2c in c2c_qs.order_by('-date', '-id'):
            c2c_dt = _to_date_str(c2c.date, _to_date_str(c2c.created_at))
            principal_d = _dec(c2c.principal_amount)
            our_r = _dec(c2c.our_charge_rate)
            fee_d = _dec(c2c.platform_charge)
            pay_d = _dec(c2c.customer_payout_amount)
            profit_d = _dec(c2c.profit_made)
            settled_d = _dec(c2c.settled_wallet_amount) if c2c.wallet_settled else Decimal('0.00')
            if settled_d == Decimal('0.00') and principal_d > Decimal('0.00'):
                if our_r > Decimal('0.00') or fee_d > Decimal('0.00'):
                    settled_d = max(Decimal('0.00'), (principal_d - (principal_d * (our_r / Decimal('100'))) - fee_d).quantize(Decimal('0.01')))
                elif profit_d > Decimal('0.00') and pay_d > Decimal('0.00'):
                    settled_d = (pay_d + profit_d).quantize(Decimal('0.01'))
                else:
                    settled_d = principal_d
            _apply_movement(
                c2c.gateway or 'OTHER',
                c2c_dt,
                'EARNED',
                settled_d,
                +1,
                {
                    'id': f'c2c-{c2c.id}',
                    'type': 'C2C',
                    'label': 'Card to Card',
                    'party': c2c.customer_name or c2c.customer_phone or 'Customer',
                    'utr_reference': c2c.utr_reference or '',
                    'staff': c2c.staff_name or '',
                    'note': f"C2C #{c2c.id} ({c2c.source_card_last4} -> {c2c.target_card_last4}, ₹{principal_d})",
                },
            )
            c2c_splits = c2c.payout_splits if isinstance(c2c.payout_splits, list) else []
            if c2c_splits:
                for idx, sp in enumerate(c2c_splits):
                    if not isinstance(sp, dict):
                        continue
                    sp_dt = _to_date_str(sp.get('date'), c2c_dt)
                    _apply_movement(
                        sp.get('gateway') or c2c.payout_gateway or c2c.gateway or 'OTHER',
                        sp_dt,
                        'PAYOUT',
                        sp.get('amount'),
                        -1,
                        {
                            'id': f'c2c-{c2c.id}-pay-{idx}',
                            'type': 'C2C_PAYOUT',
                            'label': 'C2C Payout',
                            'party': c2c.customer_name or c2c.customer_phone or 'Customer',
                            'utr_reference': sp.get('utr_reference') or c2c.utr_reference or '',
                            'staff': sp.get('added_by') or c2c.staff_name or '',
                            'note': f"C2C #{c2c.id} via {sp.get('payment_method') or c2c.payment_method or 'IMPS'}",
                        },
                    )
            elif (
                _dec(c2c.pending_customer_payout) == Decimal('0.00')
                and _dec(c2c.total_customer_paid) == Decimal('0.00')
                and pay_d > Decimal('0.00')
            ):
                _apply_movement(
                    c2c.payout_gateway or c2c.gateway or 'OTHER',
                    c2c_dt,
                    'PAYOUT',
                    pay_d,
                    -1,
                    {
                        'id': f'c2c-{c2c.id}-pay',
                        'type': 'C2C_PAYOUT',
                        'label': 'C2C Payout',
                        'party': c2c.customer_name or c2c.customer_phone or 'Customer',
                        'utr_reference': c2c.utr_reference or '',
                        'staff': c2c.staff_name or '',
                        'note': f"C2C #{c2c.id} Payout",
                    },
                )

    elif wallet_scope == 'BILLING':
        for bill in bill_qs.order_by('-date', '-id'):
            b_dt = _to_date_str(bill.date, _to_date_str(bill.created_at))
            for idx, sp in enumerate(bill.bill_splits if isinstance(bill.bill_splits, list) else []):
                if not isinstance(sp, dict):
                    continue
                _apply_movement(
                    sp.get('gateway') or bill.mode_of_pay or 'OTHER',
                    _to_date_str(sp.get('date'), b_dt),
                    'PAYOUT',
                    sp.get('amount'),
                    -1,
                    {
                        'id': f'bill-{bill.id}-bsp-{idx}',
                        'type': 'BILLING_PAY',
                        'label': 'Bill Payment',
                        'party': bill.customer_name or bill.customer_phone or 'Customer',
                        'utr_reference': bill.receipt_ref or '',
                        'staff': bill.employee_name or '',
                        'note': f"Bill #{bill.id} ({bill.cc_bank} {bill.cc_last_4})".strip(),
                    },
                )
            for idx, sp in enumerate(bill.payout_splits if isinstance(bill.payout_splits, list) else []):
                if not isinstance(sp, dict):
                    continue
                _apply_movement(
                    sp.get('gateway') or bill.payout_gateway or bill.mode_of_pay or 'OTHER',
                    _to_date_str(sp.get('date'), b_dt),
                    'PAYOUT',
                    sp.get('amount'),
                    -1,
                    {
                        'id': f'bill-{bill.id}-psp-{idx}',
                        'type': 'BILLING_PAYOUT',
                        'label': 'Bill Payout',
                        'party': bill.customer_name or bill.customer_phone or 'Customer',
                        'utr_reference': bill.receipt_ref or '',
                        'staff': sp.get('added_by') or bill.employee_name or '',
                        'note': f"Bill #{bill.id} Customer Payout",
                    },
                )
            swipes = bill.swipe_splits if isinstance(bill.swipe_splits, list) else []
            if swipes:
                for idx, sw in enumerate(swipes):
                    if not isinstance(sw, dict):
                        continue
                    sw_amt = _dec(sw.get('amount'))
                    if sw_amt > Decimal('0.00') and sw.get('settled_amount') is not None:
                        earned = _dec(sw.get('settled_amount'))
                    elif sw_amt > Decimal('0.00') and (sw.get('pg_charges') is not None or sw.get('orig_rate') is not None or sw.get('our_rate') is not None):
                        raw_orig = sw.get('orig_rate') if sw.get('orig_rate') is not None else sw.get('our_rate')
                        pg_c = _dec(sw.get('pg_charges')) if sw.get('pg_charges') is not None else (sw_amt * (_dec(raw_orig) / Decimal('100'))).quantize(Decimal('0.01'))
                        earned = max(Decimal('0.00'), (sw_amt - pg_c).quantize(Decimal('0.01')))
                    elif sw_amt > Decimal('0.00') and sw.get('cust_rate') is not None:
                        cust_c = _dec(sw.get('cust_charge')) if sw.get('cust_charge') is not None else (sw_amt * (_dec(sw.get('cust_rate')) / Decimal('100'))).quantize(Decimal('0.01'))
                        pg_c = max(Decimal('0.00'), (cust_c - _dec(sw.get('profit'))).quantize(Decimal('0.01')))
                        earned = max(Decimal('0.00'), (sw_amt - pg_c).quantize(Decimal('0.01')))
                    else:
                        earned = _dec(sw.get('profit'))
                    _apply_movement(
                        sw.get('gateway') or bill.mode_of_pay or 'OTHER',
                        _to_date_str(sw.get('date'), b_dt),
                        'EARNED',
                        earned,
                        +1,
                        {
                            'id': f'bill-{bill.id}-sw-{idx}',
                            'type': 'BILLING_SWIPE',
                            'label': 'Bill Swipe',
                            'party': bill.customer_name or bill.customer_phone or 'Customer',
                            'utr_reference': bill.receipt_ref or '',
                            'staff': bill.employee_name or '',
                            'note': f"Bill #{bill.id} Swipe (₹{sw_amt})",
                        },
                    )
            elif _dec(bill.total_profit) != Decimal('0.00'):
                _apply_movement(
                    bill.mode_of_pay or 'OTHER',
                    b_dt,
                    'EARNED',
                    bill.total_profit,
                    +1,
                    {
                        'id': f'bill-{bill.id}-prof',
                        'type': 'BILLING_SWIPE',
                        'label': 'Bill Profit',
                        'party': bill.customer_name or bill.customer_phone or 'Customer',
                        'utr_reference': bill.receipt_ref or '',
                        'staff': bill.employee_name or '',
                        'note': f"Bill #{bill.id}",
                    },
                )

    else:
        # CASH or QR scope
        def _matches_scope(val):
            comp = _compact(val)
            return comp == 'CASH' if wallet_scope == 'CASH' else comp == 'CENTRALQR'

        target_label = 'CASH' if wallet_scope == 'CASH' else 'CENTRAL QR'
        for tx in tx_qs:
            tx_dt = _to_date_str(tx.date, _to_date_str(tx.created_at))
            p_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []
            if p_splits:
                for idx, sp in enumerate(p_splits):
                    if not isinstance(sp, dict):
                        continue
                    if _matches_scope(sp.get('gateway')) or _matches_scope(sp.get('payment_method')):
                        _apply_movement(
                            target_label,
                            _to_date_str(sp.get('date'), tx_dt),
                            'PAYOUT',
                            sp.get('amount'),
                            -1,
                            {
                                'id': f'tx-{tx.id}-{wallet_scope}-{idx}',
                                'type': 'SWIPE_PAYOUT',
                                'label': 'Swipe Payout',
                                'party': tx.customer_name or tx.title or 'Customer',
                                'staff': sp.get('added_by') or tx.client_name or '',
                                'note': f"Swipe #{tx.id} Payout",
                            },
                        )
            elif _matches_scope(tx.payout_dest) and _dec(tx.pending_customer_payout) == Decimal('0.00'):
                cust_amt = _dec(parse_decimal_safe(tx.source_id)) or max(
                    Decimal('0.00'),
                    (_dec(tx.amount) * (Decimal('1') - _dec(tx.rate) / Decimal('100'))).quantize(Decimal('0.01')),
                )
                _apply_movement(
                    target_label,
                    tx_dt,
                    'PAYOUT',
                    cust_amt,
                    -1,
                    {
                        'id': f'tx-{tx.id}-{wallet_scope}',
                        'type': 'SWIPE_PAYOUT',
                        'label': 'Swipe Payout',
                        'party': tx.customer_name or tx.title or 'Customer',
                        'staff': tx.client_name or '',
                        'note': f"Swipe #{tx.id} Payout",
                    },
                )

        for bill in bill_qs:
            b_dt = _to_date_str(bill.date, _to_date_str(bill.created_at))
            c_splits = bill.charges_splits if isinstance(bill.charges_splits, list) else []
            if c_splits:
                for idx, csp in enumerate(c_splits):
                    if isinstance(csp, dict) and _matches_scope(csp.get('mode')):
                        _apply_movement(
                            target_label,
                            b_dt,
                            'EARNED',
                            csp.get('amount'),
                            +1,
                            {
                                'id': f'bill-{bill.id}-chg-{idx}',
                                'type': 'BILLING_CHARGE',
                                'label': 'Bill Charges In',
                                'party': bill.customer_name or bill.customer_phone or 'Customer',
                                'staff': bill.employee_name or '',
                                'note': f"Bill #{bill.id} Charges",
                            },
                        )
            elif _matches_scope(bill.charges_payment_mode):
                _apply_movement(
                    target_label,
                    b_dt,
                    'EARNED',
                    bill.total_customer_charges,
                    +1,
                    {
                        'id': f'bill-{bill.id}-chg',
                        'type': 'BILLING_CHARGE',
                        'label': 'Bill Charges In',
                        'party': bill.customer_name or bill.customer_phone or 'Customer',
                        'staff': bill.employee_name or '',
                        'note': f"Bill #{bill.id} Charges",
                    },
                )
            for idx, sp in enumerate(bill.bill_splits if isinstance(bill.bill_splits, list) else []):
                if isinstance(sp, dict) and _matches_scope(sp.get('gateway')):
                    _apply_movement(
                        target_label,
                        _to_date_str(sp.get('date'), b_dt),
                        'PAYOUT',
                        sp.get('amount'),
                        -1,
                        {
                            'id': f'bill-{bill.id}-bsp-{idx}',
                            'type': 'BILLING_PAY',
                            'label': 'Bill Payment',
                            'party': bill.customer_name or bill.customer_phone or 'Customer',
                            'staff': bill.employee_name or '',
                            'note': f"Bill #{bill.id}",
                        },
                    )
            for idx, sp in enumerate(bill.payout_splits if isinstance(bill.payout_splits, list) else []):
                if isinstance(sp, dict) and (_matches_scope(sp.get('gateway')) or (wallet_scope == 'CASH' and _matches_scope(sp.get('payment_method')))):
                    _apply_movement(
                        target_label,
                        _to_date_str(sp.get('date'), b_dt),
                        'PAYOUT',
                        sp.get('amount'),
                        -1,
                        {
                            'id': f'bill-{bill.id}-psp-{idx}',
                            'type': 'BILLING_PAYOUT',
                            'label': 'Bill Payout',
                            'party': bill.customer_name or bill.customer_phone or 'Customer',
                            'staff': sp.get('added_by') or bill.employee_name or '',
                            'note': f"Bill #{bill.id} Payout",
                        },
                    )

        for c2c in c2c_qs:
            c2c_dt = _to_date_str(c2c.date, _to_date_str(c2c.created_at))
            for idx, sp in enumerate(c2c.payout_splits if isinstance(c2c.payout_splits, list) else []):
                if isinstance(sp, dict) and (_matches_scope(sp.get('gateway')) or _matches_scope(sp.get('payment_method'))):
                    _apply_movement(
                        target_label,
                        _to_date_str(sp.get('date'), c2c_dt),
                        'PAYOUT',
                        sp.get('amount'),
                        -1,
                        {
                            'id': f'c2c-{c2c.id}-{wallet_scope}-{idx}',
                            'type': 'C2C_PAYOUT',
                            'label': 'C2C Payout',
                            'party': c2c.customer_name or 'Customer',
                            'staff': sp.get('added_by') or c2c.staff_name or '',
                            'note': f"C2C #{c2c.id} Payout",
                        },
                    )

        for dp in debt_pay_qs:
            if _matches_scope(dp.payment_mode):
                _apply_movement(
                    target_label,
                    _to_date_str(dp.payment_date, _to_date_str(dp.created_at)),
                    'EARNED',
                    dp.amount_paid,
                    +1,
                    {
                        'id': f'debt-{dp.id}',
                        'type': 'DEBT_COLLECTION',
                        'label': 'Debt Collected',
                        'party': dp.customer_name or dp.customer_phone or 'Customer',
                        'staff': dp.staff_name or '',
                        'note': dp.remark or '',
                    },
                )

        for exp in exp_qs:
            match_exp = (str(exp.payment_source or 'CASH_DRAWER').strip().upper() == 'CASH_DRAWER') if wallet_scope == 'CASH' else _matches_scope(exp.payment_source)
            if match_exp:
                _apply_movement(
                    target_label,
                    _to_date_str(exp.expense_date, _to_date_str(exp.created_at)),
                    'PAYOUT',
                    exp.amount,
                    -1,
                    {
                        'id': f'exp-{exp.id}',
                        'type': 'EXPENSE',
                        'label': 'Approved Expense',
                        'party': exp.category or 'Expense',
                        'staff': exp.logged_by or '',
                        'note': exp.remark or '',
                    },
                )

        for sal in sal_qs:
            if _matches_scope(sal.payment_mode or 'CASH'):
                _apply_movement(
                    target_label,
                    _to_date_str(sal.paid_date, _to_date_str(sal.updated_at)),
                    'PAYOUT',
                    sal.amount_paid,
                    -1,
                    {
                        'id': f'sal-{sal.id}',
                        'type': 'SALARY',
                        'label': 'Salary Paid',
                        'party': sal.employee.name if sal.employee else 'Employee',
                        'utr_reference': sal.utr_reference or '',
                        'staff': sal.paid_by or '',
                        'note': f"Salary {sal.month}",
                    },
                )

    all_keys = ordered_names + [k for k in buckets.keys() if k not in ordered_names]
    wallet_rows = []
    totals = {
        'opening_balance': Decimal('0.00'),
        'today_earned': Decimal('0.00'),
        'today_added': Decimal('0.00'),
        'today_payouts': Decimal('0.00'),
        'today_transferred_out': Decimal('0.00'),
        'closing_balance': Decimal('0.00'),
        'live_balance': Decimal('0.00'),
        'today_tx_count': 0,
    }
    for k in all_keys:
        if k not in buckets:
            continue
        b = buckets[k]
        closing = (
            b['opening_balance']
            + b['today_earned']
            + b['today_added']
            - b['today_payouts']
            - b['today_transferred_out']
        ).quantize(Decimal('0.01'))
        if not gateway_filter_ck or _compact(b['gateway']) == gateway_filter_ck:
            totals['opening_balance'] += b['opening_balance']
            totals['today_earned'] += b['today_earned']
            totals['today_added'] += b['today_added']
            totals['today_payouts'] += b['today_payouts']
            totals['today_transferred_out'] += b['today_transferred_out']
            totals['closing_balance'] += closing
            totals['live_balance'] += b['live_balance']
            totals['today_tx_count'] += b['today_tx_count']
        wallet_rows.append({
            'gateway': b['gateway'],
            'wallet_title': b['wallet_title'],
            'wallet_scope': b['wallet_scope'],
            'opening_balance': float(b['opening_balance'].quantize(Decimal('0.01'))),
            'today_earned': float(b['today_earned'].quantize(Decimal('0.01'))),
            'today_added': float(b['today_added'].quantize(Decimal('0.01'))),
            'today_payouts': float(b['today_payouts'].quantize(Decimal('0.01'))),
            'today_transferred_out': float(b['today_transferred_out'].quantize(Decimal('0.01'))),
            'closing_balance': float(closing),
            'live_balance': float(b['live_balance'].quantize(Decimal('0.01'))),
            'today_tx_count': b['today_tx_count'],
            'total_tx_count': b['total_tx_count'],
        })

    events.sort(key=lambda e: (str(e.get('date') or ''), str(e.get('id') or '')), reverse=True)

    return Response({
        'branch': branch_val or 'All Branches',
        'wallet_scope': wallet_scope,
        'date': 'ALL' if show_all_dates else selected_date_str,
        'ist_today': ist_today.isoformat(),
        'totals': {
            k: (v if k == 'today_tx_count' else float(v.quantize(Decimal('0.01'))))
            for k, v in totals.items()
        },
        'wallets': wallet_rows,
        'events': events[:500],
    }, status=status.HTTP_200_OK)


class CompanyBankAccountViewSet(viewsets.ModelViewSet):
    serializer_class = CompanyBankAccountSerializer

    def get_queryset(self):
        role, user_branch, _ = get_requester_info(self.request)
        qs = CompanyBankAccount.objects.all().order_by('bank_name', 'account_holder_name', '-id')
        branch_param = (self.request.query_params.get('branch') or '').strip()
        if role == 'staff' and user_branch:
            qs = qs.filter(branch__iexact=user_branch)
        elif branch_param:
            qs = qs.filter(branch__iexact=branch_param)
        return qs

    def perform_create(self, serializer):
        role, user_branch, username = get_requester_info(self.request)
        branch_val = (
            user_branch
            if role == 'staff' and user_branch
            else (self.request.data.get('branch') or user_branch or 'Vijayawada')
        ).strip()
        serializer.save(
            branch=branch_val,
            created_by=str(self.request.data.get('created_by') or username or role or '').strip(),
        )


@api_view(['POST'])
def gateway_wallet_topup_view(request):
    """Add money or transfer balance from a Website Wallet to a saved Bank Account."""
    role, user_branch, username = get_requester_info(request)
    branch_val = (user_branch if role == 'staff' and user_branch else (request.data.get('branch') or user_branch or 'Vijayawada')).strip()
    wallet_scope = str(request.data.get('wallet_scope') or 'SWIPE').strip().upper()
    if wallet_scope not in ('SWIPE', 'BILLING', 'CASH', 'QR'):
        wallet_scope = 'SWIPE'
    gateway = str(request.data.get('gateway') or '').strip().upper()
    entry_type = str(request.data.get('entry_type') or 'ADD').strip().upper()
    if entry_type not in ('ADD', 'DEDUCT'):
        entry_type = 'ADD'
    amt = parse_decimal_safe(request.data.get('amount')).quantize(Decimal('0.01'))
    note = str(request.data.get('note') or '').strip()
    date_val = parse_date_str(request.data.get('date')) or datetime.date.today()
    backdate_approval = enforce_backdated_entry_permission(
        request,
        'WALLET',
        date_val,
        branch=branch_val,
        summary=f"Wallet {wallet_scope} {entry_type} ₹{amt}",
    )

    if not gateway:
        return Response({'detail': 'Please select a Website Wallet.'}, status=status.HTTP_400_BAD_REQUEST)
    if amt <= Decimal('0.00'):
        return Response({'detail': 'Amount must be greater than ₹0.'}, status=status.HTTP_400_BAD_REQUEST)

    bank_acc = None
    acc_no = str(request.data.get('account_no') or '').strip()
    ifsc = str(request.data.get('ifsc_code') or '').strip().upper()
    holder = str(request.data.get('account_holder_name') or '').strip().upper()
    bank_nm = str(request.data.get('bank_name') or '').strip().upper()
    qr_account_details = str(request.data.get('qr_account_details') or '').strip()
    utr_reference = str(request.data.get('utr_reference') or '').strip()
    rec_status = str(request.data.get('reconciliation_status') or ('PENDING' if wallet_scope == 'QR' and utr_reference == '' and entry_type == 'ADD' else 'MATCHED')).strip().upper()
    if rec_status not in ('MATCHED', 'PENDING', 'DISPUTED'):
        rec_status = 'MATCHED'

    bank_account_id = request.data.get('bank_account_id') or request.data.get('bank_account')
    if bank_account_id:
        bank_acc = CompanyBankAccount.objects.filter(id=bank_account_id).first()
        if not bank_acc:
            return Response({'detail': 'Selected bank account was not found.'}, status=status.HTTP_400_BAD_REQUEST)
        acc_no = bank_acc.account_no
        ifsc = bank_acc.ifsc_code
        holder = bank_acc.account_holder_name
        bank_nm = bank_acc.bank_name

    if wallet_scope == 'QR' and qr_account_details and not bank_nm:
        bank_nm = qr_account_details

    default_note = 'Money Added to Wallet'
    if entry_type == 'DEDUCT':
        if bank_nm and acc_no:
            default_note = f"Transferred to {bank_nm} (****{acc_no[-4:]})"
        else:
            default_note = 'Transferred to Bank Account'

    store_account_meta = (entry_type == 'DEDUCT') or (wallet_scope == 'QR')
    entry = WalletLedgerEntry.objects.create(
        branch=branch_val,
        wallet_scope=wallet_scope,
        gateway=gateway,
        entry_type=entry_type,
        amount=amt,
        bank_account=bank_acc,
        account_no=acc_no if store_account_meta else '',
        ifsc_code=ifsc if store_account_meta else '',
        account_holder_name=holder if store_account_meta else '',
        bank_name=bank_nm if store_account_meta else '',
        utr_reference=utr_reference,
        reconciled=(rec_status == 'MATCHED'),
        reconciliation_status=rec_status,
        note=note or default_note,
        created_by=str(request.data.get('created_by') or username or role or '').strip(),
        date=date_val,
    )
    mark_backdate_approval_used(request, backdate_approval, 'WalletLedgerEntry', entry.id)
    touch_employee_activity(role, username, entry.created_at)
    log_audit_event(request, entry_type, f'WalletLedger:{wallet_scope}', entity_id=entry.id, branch=branch_val, summary=f"{gateway} {entry_type} ₹{amt}")
    return Response(WalletLedgerEntrySerializer(entry).data, status=status.HTTP_201_CREATED)


class WalletLedgerEntryViewSet(viewsets.ModelViewSet):
    serializer_class = WalletLedgerEntrySerializer

    @action(detail=True, methods=['post'], url_path='reconcile')
    def reconcile(self, request, pk=None):
        entry = self.get_object()
        rec_status = str(request.data.get('reconciliation_status') or 'MATCHED').strip().upper()
        if rec_status not in ('MATCHED', 'PENDING', 'DISPUTED'):
            return Response({'detail': 'Invalid reconciliation_status.'}, status=status.HTTP_400_BAD_REQUEST)
        entry.reconciliation_status = rec_status
        entry.reconciled = (rec_status == 'MATCHED')
        if request.data.get('utr_reference') is not None:
            entry.utr_reference = str(request.data.get('utr_reference') or '').strip()
        entry.save()
        log_audit_event(request, 'RECONCILE', 'WalletLedgerEntry', entity_id=entry.id, branch=entry.branch, summary=f"Wallet #{entry.id} -> {rec_status}")
        return Response(WalletLedgerEntrySerializer(entry).data, status=status.HTTP_200_OK)

    def get_queryset(self):
        role, user_branch, _ = get_requester_info(self.request)
        qs = WalletLedgerEntry.objects.all().order_by('-date', '-id')
        branch_param = (self.request.query_params.get('branch') or '').strip()
        scope_param = (self.request.query_params.get('wallet_scope') or '').strip().upper()
        entry_type_param = (self.request.query_params.get('entry_type') or '').strip().upper()
        date_param = (self.request.query_params.get('date') or '').strip()
        if role == 'staff' and user_branch:
            qs = qs.filter(branch__iexact=user_branch)
        elif branch_param:
            qs = qs.filter(branch__iexact=branch_param)
        if scope_param in ('SWIPE', 'BILLING', 'CASH', 'QR'):
            qs = qs.filter(wallet_scope=scope_param)
        if entry_type_param in ('ADD', 'DEDUCT'):
            qs = qs.filter(entry_type=entry_type_param)
        if date_param:
            qs = qs.filter(date=date_param)
        return qs

    @action(detail=False, methods=['get'], url_path='export-csv')
    def export_csv(self, request):
        qs = self.get_queryset()
        search_param = str(request.query_params.get('search') or '').strip().lower()
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="wallet_to_account_transfers.csv"'
        response.write('\ufeff')
        writer = csv.writer(response)
        writer.writerow([
            'ID',
            'Date',
            'Branch',
            'Wallet Scope',
            'Source Wallet',
            'Entry Type',
            'Bank Name',
            'Account No',
            'IFSC Code',
            'Account Holder',
            'UTR Reference',
            'Reconciliation Status',
            'Transferred By',
            'Note',
            'Amount (INR)',
        ])
        for tr in qs:
            if search_param:
                hay = f"{tr.gateway} {tr.bank_name} {tr.account_no} {tr.ifsc_code} {tr.account_holder_name} {tr.created_by} {tr.note} {tr.utr_reference}".lower()
                if search_param not in hay:
                    continue
            writer.writerow([
                tr.id,
                str(tr.date or ''),
                tr.branch,
                tr.wallet_scope,
                tr.gateway,
                tr.entry_type,
                tr.bank_name,
                tr.account_no,
                tr.ifsc_code,
                tr.account_holder_name,
                tr.utr_reference,
                tr.reconciliation_status,
                tr.created_by,
                tr.note,
                f"{Decimal(str(tr.amount or 0)):.2f}",
            ])
        return response


class CardToCardPaymentViewSet(viewsets.ModelViewSet):
    serializer_class = CardToCardPaymentSerializer

    def _enrich_data(self, validated_data, role):
        principal = Decimal(str(validated_data.get('principal_amount') or 0))
        rate = Decimal(str(validated_data.get('customer_charge_rate') or 0))
        gateway_name = validated_data.get('gateway') or ''
        sub_gateway_name = validated_data.get('sub_gateway') or ''
        payment_method = validated_data.get('payment_method') or ''
        card_network = validated_data.get('source_card_network') or ''
        settlement_st = str(validated_data.get('settlement_status') or 'SETTLED').strip().upper()
        is_failed_or_rev = settlement_st in ('FAILED', 'REVERSED', 'CHARGEBACK')

        payout = floor_rupees(principal - (principal * (rate / Decimal('100'))))
        validated_data['customer_payout_amount'] = payout

        is_restricted = role in ('staff', 'team_lead')
        explicit_orig = validated_data.get('our_charge_rate')
        if is_restricted or explicit_orig is None:
            our_rate, gateway_fee = resolve_gateway_charges(
                gateway_name, sub_gateway_name, payment_method, principal, network=card_network
            )
            validated_data['our_charge_rate'] = our_rate
            validated_data['platform_charge'] = gateway_fee
            effective_our_rate = our_rate
            effective_gateway_fee = gateway_fee
        else:
            effective_our_rate = Decimal(str(explicit_orig or 0))
            if validated_data.get('platform_charge') is None:
                _, gateway_fee = resolve_gateway_charges(
                    gateway_name, sub_gateway_name, payment_method, principal, network=card_network
                )
                validated_data['platform_charge'] = gateway_fee
                effective_gateway_fee = gateway_fee
            else:
                effective_gateway_fee = Decimal(str(validated_data.get('platform_charge') or 0))

        settled = Decimal('0.00') if is_failed_or_rev else max(
            Decimal('0.00'),
            (principal - (principal * (effective_our_rate / Decimal('100'))) - effective_gateway_fee).quantize(Decimal('0.01')),
        )
        validated_data['settled_wallet_amount'] = settled
        validated_data['profit_made'] = Decimal('0.00') if is_failed_or_rev else (settled - payout).quantize(Decimal('0.01'))
        validated_data['wallet_settled'] = not is_failed_or_rev
        if not str(validated_data.get('payout_gateway') or '').strip():
            validated_data['payout_gateway'] = str(gateway_name or '').strip().upper()
        else:
            validated_data['payout_gateway'] = str(validated_data.get('payout_gateway') or '').strip().upper()
        return validated_data

    def _compute_payout_summary(self, cust_amt, raw_splits, explicit_splits_provided, fallback_date='', default_user='', fallback_gateway='', fallback_method='IMPS'):
        cust_amt_dec = max(Decimal('0.00'), Decimal(str(cust_amt or 0)).quantize(Decimal('0.01')))
        if not explicit_splits_provided:
            gw = str(fallback_gateway or 'OTHER').strip().upper()
            pm = str(fallback_method or 'IMPS').strip().upper()
            dt = str(fallback_date or datetime.date.today().isoformat()).strip()
            splits = (
                [{
                    'gateway': gw,
                    'payment_method': pm,
                    'amount': float(cust_amt_dec),
                    'date': dt,
                    'added_by': str(default_user or '').strip(),
                }]
                if cust_amt_dec > Decimal('0.00')
                else []
            )
            return splits, cust_amt_dec, Decimal('0.00')

        clean_splits = []
        total_paid = Decimal('0.00')
        if isinstance(raw_splits, list):
            for s in raw_splits:
                if not isinstance(s, dict):
                    continue
                amt = parse_decimal_safe(s.get('amount'))
                if amt <= Decimal('0.00'):
                    continue
                amt_q = amt.quantize(Decimal('0.01'))
                clean_splits.append({
                    'gateway': str(s.get('gateway') or fallback_gateway or 'OTHER').strip().upper(),
                    'payment_method': str(s.get('payment_method') or fallback_method or 'IMPS').strip().upper(),
                    'amount': float(amt_q),
                    'date': str(s.get('date') or fallback_date or datetime.date.today().isoformat()).strip(),
                    'added_by': str(s.get('added_by') or default_user or '').strip(),
                })
                total_paid += amt_q

        total_paid = total_paid.quantize(Decimal('0.01'))
        pending = max(Decimal('0.00'), (cust_amt_dec - total_paid).quantize(Decimal('0.01')))
        return clean_splits, total_paid, pending

    def _sync_c2c_principal_account_ledger(self, c2c):
        if not c2c:
            return
        note_prefix = f"C2C#{c2c.id} Principal Route"
        acc = c2c.principal_account
        is_routed = Boolean(c2c.route_through_principal_account) if False else (bool(c2c.route_through_principal_account) or bool(acc))
        is_failed = str(c2c.settlement_status or 'SETTLED').strip().upper() in ('FAILED', 'REVERSED', 'CHARGEBACK')
        existing = WalletLedgerEntry.objects.filter(note__startswith=note_prefix).first()
        if not is_routed or is_failed or not acc:
            if existing:
                existing.delete()
            return
        route_amt = Decimal(str(c2c.settled_wallet_amount or c2c.principal_amount or 0)).quantize(Decimal('0.01'))
        if route_amt <= Decimal('0.00'):
            if existing:
                existing.delete()
            return
        note_text = f"{note_prefix} ({c2c.source_card_last4 or 'SRC'}->{c2c.target_card_last4 or 'TGT'})"
        defaults = {
            'branch': c2c.branch or 'Vijayawada',
            'wallet_scope': 'SWIPE',
            'gateway': str(c2c.gateway or 'OTHER').strip().upper(),
            'entry_type': 'DEDUCT',
            'amount': route_amt,
            'bank_account': acc,
            'account_no': acc.account_no,
            'ifsc_code': acc.ifsc_code,
            'account_holder_name': acc.account_holder_name,
            'bank_name': acc.bank_name,
            'utr_reference': c2c.utr_reference or '',
            'reconciled': True,
            'reconciliation_status': 'MATCHED',
            'note': note_text[:255],
            'created_by': c2c.staff_name or '',
            'date': c2c.date or datetime.date.today(),
        }
        if existing:
            for k, v in defaults.items():
                setattr(existing, k, v)
            existing.save()
        else:
            WalletLedgerEntry.objects.create(**defaults)

    def perform_create(self, serializer):
        role, _, username = get_requester_info(self.request)
        vd = dict(serializer.validated_data)
        c2c_date = vd.get('date') or datetime.date.today()
        backdate_approval = enforce_backdated_entry_permission(
            self.request,
            'C2C',
            c2c_date,
            branch=vd.get('branch') or '',
            summary=f"Card-to-Card ₹{vd.get('principal_amount') or 0}",
        )
        if role in ('staff', 'team_lead') and username and not vd.get('staff_name'):
            emp = resolve_logged_in_employee(username)
            vd['staff_name'] = emp.name if (emp and emp.name) else username
        if vd.get('principal_account') and not vd.get('route_through_principal_account'):
            vd['route_through_principal_account'] = True
        enriched = self._enrich_data(vd, role)
        enriched['created_by_role'] = role or 'staff'

        explicit_splits_provided = 'payout_splits' in self.request.data
        raw_splits = serializer.validated_data.get('payout_splits') if explicit_splits_provided else []
        tx_date = enriched.get('date') or datetime.date.today()
        date_str = tx_date.isoformat() if hasattr(tx_date, 'isoformat') else str(tx_date)
        payout_amt = enriched.get('customer_payout_amount') or Decimal('0.00')
        clean_splits, total_paid, pending = self._compute_payout_summary(
            payout_amt,
            raw_splits,
            explicit_splits_provided,
            fallback_date=date_str,
            default_user=username or enriched.get('staff_name') or '',
            fallback_gateway=enriched.get('payout_gateway') or enriched.get('gateway') or 'OTHER',
            fallback_method=enriched.get('payment_method') or 'IMPS',
        )
        enriched['payout_splits'] = clean_splits
        enriched['total_customer_paid'] = total_paid
        enriched['pending_customer_payout'] = pending
        c2c = serializer.save(**enriched)
        self._sync_c2c_principal_account_ledger(c2c)
        mark_backdate_approval_used(self.request, backdate_approval, 'CardToCardPayment', c2c.id)
        touch_employee_activity(role, username or c2c.staff_name, c2c.created_at)
        log_audit_event(self.request, 'CREATE', 'CardToCardPayment', entity_id=c2c.id, branch=c2c.branch, summary=f"Created C2C ₹{c2c.principal_amount}")

    def perform_destroy(self, instance):
        log_audit_event(self.request, 'DELETE', 'CardToCardPayment', entity_id=instance.id, branch=instance.branch, summary=f"Deleted C2C #{instance.id}")
        instance.delete()

    @action(detail=True, methods=['post'], url_path='set-settlement')
    def set_settlement(self, request, pk=None):
        c2c = self.get_object()
        new_status = str(request.data.get('settlement_status') or '').strip().upper()
        if new_status not in ('PENDING', 'SETTLED', 'FAILED', 'REVERSED', 'CHARGEBACK'):
            return Response({'detail': 'Invalid settlement_status.'}, status=status.HTTP_400_BAD_REQUEST)
        old_status = c2c.settlement_status
        c2c.settlement_status = new_status
        if request.data.get('utr_reference'):
            c2c.utr_reference = str(request.data.get('utr_reference')).strip()
        if new_status in ('FAILED', 'REVERSED', 'CHARGEBACK'):
            c2c.wallet_settled = False
            c2c.settled_wallet_amount = Decimal('0.00')
            c2c.profit_made = Decimal('0.00')
        elif new_status == 'SETTLED':
            role, _, _ = get_requester_info(request)
            recalc = self._enrich_data({
                'principal_amount': c2c.principal_amount,
                'customer_charge_rate': c2c.customer_charge_rate,
                'gateway': c2c.gateway,
                'sub_gateway': c2c.sub_gateway,
                'payment_method': c2c.payment_method,
                'source_card_network': c2c.source_card_network,
                'settlement_status': 'SETTLED',
            }, role)
            c2c.wallet_settled = True
            c2c.settled_wallet_amount = recalc['settled_wallet_amount']
            c2c.profit_made = recalc['profit_made']
        c2c.save()
        log_audit_event(request, 'REVERSE' if new_status in ('REVERSED', 'CHARGEBACK', 'FAILED') else 'SETTLE', 'CardToCardPayment', entity_id=c2c.id, branch=c2c.branch, summary=f"C2C #{c2c.id} {old_status} -> {new_status}")
        return Response(CardToCardPaymentSerializer(c2c, context={'request': request}).data, status=status.HTTP_200_OK)

    def perform_update(self, serializer):
        role, _, username = get_requester_info(self.request)
        instance = serializer.instance
        req_data = self.request.data
        upd_approval = None
        if 'date' in req_data:
            upd_approval = enforce_backdated_entry_permission(
                self.request,
                'C2C',
                serializer.validated_data.get('date'),
                branch=instance.branch,
                summary=f"Backdate Card-to-Card #{instance.id}",
            )
        swipe_edit_keys = {
            'principal_amount', 'gateway', 'sub_gateway', 'our_charge_rate', 'platform_charge',
        }
        updating_swipe_core = any(k in req_data for k in swipe_edit_keys)
        merged = {
            'principal_amount': serializer.validated_data.get('principal_amount', instance.principal_amount),
            'customer_charge_rate': serializer.validated_data.get('customer_charge_rate', instance.customer_charge_rate),
            'gateway': serializer.validated_data.get('gateway', instance.gateway),
            'sub_gateway': serializer.validated_data.get('sub_gateway', instance.sub_gateway),
            'payment_method': serializer.validated_data.get('payment_method', instance.payment_method),
            'payout_gateway': serializer.validated_data.get(
                'payout_gateway',
                instance.payout_gateway if 'payout_gateway' in req_data else (
                    serializer.validated_data.get('gateway') if 'gateway' in req_data and instance.payout_gateway == instance.gateway else instance.payout_gateway
                ),
            ),
            'our_charge_rate': (
                serializer.validated_data.get('our_charge_rate')
                if 'our_charge_rate' in req_data
                else (None if (role in ('staff', 'team_lead') or 'gateway' in req_data or 'sub_gateway' in req_data) and updating_swipe_core else instance.our_charge_rate)
            ),
            'platform_charge': (
                serializer.validated_data.get('platform_charge')
                if 'platform_charge' in req_data
                else (None if (role in ('staff', 'team_lead') or 'gateway' in req_data or 'principal_amount' in req_data) and updating_swipe_core else instance.platform_charge)
            ),
        }
        enriched = self._enrich_data(merged, role)
        if instance.wallet_settled and not updating_swipe_core:
            enriched['wallet_settled'] = True
            enriched['settled_wallet_amount'] = instance.settled_wallet_amount
            enriched['profit_made'] = (
                Decimal(str(instance.settled_wallet_amount or 0))
                - Decimal(str(enriched.get('customer_payout_amount') or 0))
            ).quantize(Decimal('0.01'))

        payout_amt = Decimal(str(enriched.get('customer_payout_amount') or 0)).quantize(Decimal('0.01'))
        if 'payout_splits' in req_data:
            raw_splits = serializer.validated_data.get('payout_splits')
            tx_date = serializer.validated_data.get('date', instance.date) or datetime.date.today()
            date_str = tx_date.isoformat() if hasattr(tx_date, 'isoformat') else str(tx_date)
            clean_splits, total_paid, pending = self._compute_payout_summary(
                payout_amt,
                raw_splits,
                True,
                fallback_date=date_str,
                default_user=username or instance.staff_name or '',
                fallback_gateway=enriched.get('payout_gateway') or enriched.get('gateway') or 'OTHER',
                fallback_method=enriched.get('payment_method') or 'IMPS',
            )
            enriched['payout_splits'] = clean_splits
            enriched['total_customer_paid'] = total_paid
            enriched['pending_customer_payout'] = pending
        elif updating_swipe_core or 'customer_charge_rate' in req_data or 'payout_gateway' in req_data:
            existing_splits = list(instance.payout_splits) if isinstance(instance.payout_splits, list) else []
            if len(existing_splits) <= 1 and float(instance.pending_customer_payout or 0) == 0.0:
                tx_date = serializer.validated_data.get('date', instance.date) or datetime.date.today()
                date_str = tx_date.isoformat() if hasattr(tx_date, 'isoformat') else str(tx_date)
                clean_splits, total_paid, pending = self._compute_payout_summary(
                    payout_amt,
                    [],
                    False,
                    fallback_date=date_str,
                    default_user=username or instance.staff_name or '',
                    fallback_gateway=enriched.get('payout_gateway') or enriched.get('gateway') or 'OTHER',
                    fallback_method=enriched.get('payment_method') or 'IMPS',
                )
                enriched['payout_splits'] = clean_splits
                enriched['total_customer_paid'] = total_paid
                enriched['pending_customer_payout'] = pending
            else:
                existing_paid = Decimal(str(instance.total_customer_paid or 0)).quantize(Decimal('0.01'))
                enriched['pending_customer_payout'] = max(Decimal('0.00'), (payout_amt - existing_paid).quantize(Decimal('0.01')))

        c2c = serializer.save(**enriched)
        self._sync_c2c_principal_account_ledger(c2c)
        mark_backdate_approval_used(self.request, upd_approval, 'CardToCardPayment', c2c.id)
        touch_employee_activity(role, username or c2c.staff_name, c2c.updated_at)
        log_audit_event(self.request, 'UPDATE', 'CardToCardPayment', entity_id=c2c.id, branch=c2c.branch, summary=f"Updated C2C #{c2c.id}")

    @action(detail=True, methods=['post'], url_path='add-payout')
    def add_payout(self, request, pk=None):
        c2c = self.get_object()
        _, _, username = get_requester_info(request)

        gateway = str(request.data.get('gateway') or '').strip().upper()
        payment_method = str(request.data.get('payment_method') or c2c.payment_method or 'IMPS').strip().upper()
        amt = parse_decimal_safe(request.data.get('amount')).quantize(Decimal('0.01'))
        date_str = str(request.data.get('date') or datetime.date.today().isoformat()).strip()
        added_by = str(request.data.get('added_by') or username or c2c.staff_name or '').strip()

        if not gateway:
            return Response({'detail': 'Please select which Website Wallet you are paying from.'}, status=status.HTTP_400_BAD_REQUEST)
        if amt <= Decimal('0.00'):
            return Response({'detail': 'Payout amount must be greater than ₹0.'}, status=status.HTTP_400_BAD_REQUEST)

        cust_amt = Decimal(str(c2c.customer_payout_amount or 0)).quantize(Decimal('0.01'))
        existing_splits = list(c2c.payout_splits) if isinstance(c2c.payout_splits, list) else []
        current_paid = sum((parse_decimal_safe(s.get('amount')) for s in existing_splits if isinstance(s, dict)), Decimal('0.00')).quantize(Decimal('0.01'))
        current_pending = max(Decimal('0.00'), (cust_amt - current_paid).quantize(Decimal('0.01')))
        if amt > current_pending + Decimal('0.01'):
            return Response({
                'detail': f'Cannot pay ₹{amt} — pending amount is only ₹{current_pending}.'
            }, status=status.HTTP_400_BAD_REQUEST)

        new_split_item = {
            'gateway': gateway,
            'payment_method': payment_method,
            'amount': float(amt),
            'date': date_str,
            'added_by': added_by,
        }
        for opt_k in ('account_no', 'ifsc', 'bank_name', 'account_holder_name'):
            if request.data.get(opt_k):
                new_split_item[opt_k] = str(request.data.get(opt_k)).strip()
        existing_splits.append(new_split_item)
        new_total_paid = (current_paid + amt).quantize(Decimal('0.01'))
        new_pending = max(Decimal('0.00'), (cust_amt - new_total_paid).quantize(Decimal('0.01')))

        c2c.payout_splits = existing_splits
        c2c.total_customer_paid = new_total_paid
        c2c.pending_customer_payout = new_pending
        c2c.payout_gateway = gateway
        c2c.save()
        return Response(CardToCardPaymentSerializer(c2c, context={'request': request}).data, status=status.HTTP_200_OK)

    def get_queryset(self):
        qs = CardToCardPayment.objects.select_related('principal_account').all().order_by('-date', '-id')
        role, user_branch, username = get_requester_info(self.request)
        if role in ('staff', 'team_lead'):
            branch = user_branch if role == 'staff' else self.request.query_params.get('branch')
            if branch:
                qs = qs.filter(branch__iexact=branch)
            qs = filter_queryset_by_user_field(qs, 'staff_name', username)
            year = self.request.query_params.get('year')
            if year:
                qs = qs.filter(date__year=year)
            date_param = self.request.query_params.get('date')
            if date_param:
                qs = qs.filter(date=date_param)
            return qs

        branch = self.request.query_params.get('branch')
        if branch:
            qs = qs.filter(branch__iexact=branch)
        year = self.request.query_params.get('year')
        if year:
            qs = qs.filter(date__year=year)
        date_param = self.request.query_params.get('date')
        if date_param:
            qs = qs.filter(date=date_param)
        return qs


def _debt_customer_key(name, phone):
    digits = re.sub(r'\D', '', str(phone or ''))[-10:]
    if digits:
        return f"PHONE:{digits}"
    clean_name = str(name or '').strip().upper()
    return f"NAME:{clean_name or 'UNKNOWN'}"


def _resolve_session_staff_name(request, fallback=''):
    role, _, username = get_requester_info(request)
    if username:
        emp = Directory.objects.filter(username__iexact=username).first()
        if emp and emp.name:
            return emp.name
        return username
    if role == 'admin':
        return 'Administrator'
    return str(fallback or '').strip() or 'Staff'


@api_view(['GET'])
def debts_summary_view(request):
    """
    Aggregate customer debts across dates (same customer's multi-date debts merge
    into one customer summary) minus customer debt payments received.
    """
    role, user_branch, _ = get_requester_info(request)
    branch_param = (request.query_params.get('branch') or '').strip()
    if role == 'staff' and user_branch:
        branch_val = user_branch
    else:
        branch_val = branch_param or user_branch

    charges_qs = CustomerDebtCharge.objects.all().order_by('-date', '-id')
    payments_qs = CustomerDebtPayment.objects.all().order_by('-payment_date', '-payment_time', '-id')
    if branch_val:
        charges_qs = charges_qs.filter(branch__iexact=branch_val)
        payments_qs = payments_qs.filter(branch__iexact=branch_val)

    grouped = {}

    def _ensure_group(name, phone):
        key = _debt_customer_key(name, phone)
        if key not in grouped:
            grouped[key] = {
                'customer_key': key,
                'customer_name': str(name or '').strip() or 'Customer',
                'customer_phone': str(phone or '').strip(),
                'staff_names': [],
                'cards': [],
                'latest_date': '',
                'total_charged': 0.0,
                'total_paid': 0.0,
                'pending_amount': 0.0,
                'charges': [],
                'payments': [],
            }
        else:
            if name and (grouped[key]['customer_name'] == 'Customer' or not grouped[key]['customer_name']):
                grouped[key]['customer_name'] = str(name).strip()
            if phone and not grouped[key]['customer_phone']:
                grouped[key]['customer_phone'] = str(phone).strip()
        return grouped[key]

    for ch in charges_qs:
        g = _ensure_group(ch.customer_name, ch.customer_phone)
        ch_data = CustomerDebtChargeSerializer(ch).data
        g['charges'].append(ch_data)
        amt = float(ch.amount or 0)
        g['total_charged'] = round(g['total_charged'] + amt, 2)
        if ch.staff_name and ch.staff_name not in g['staff_names']:
            g['staff_names'].append(ch.staff_name)
        if ch.card_info and ch.card_info not in g['cards']:
            g['cards'].append(ch.card_info)
        dt_str = str(ch.date or '')
        if dt_str and dt_str > g['latest_date']:
            g['latest_date'] = dt_str

    for pay in payments_qs:
        g = _ensure_group(pay.customer_name, pay.customer_phone)
        pay_data = CustomerDebtPaymentSerializer(pay).data
        g['payments'].append(pay_data)
        amt = float(pay.amount_paid or 0)
        g['total_paid'] = round(g['total_paid'] + amt, 2)

    customers = []
    for g in grouped.values():
        g['pending_amount'] = round(max(0.0, g['total_charged'] - g['total_paid']), 2)
        customers.append(g)

    customers.sort(key=lambda c: (0 if c['pending_amount'] > 0.01 else 1, -c['pending_amount'], c['customer_name']))

    total_charged = round(sum(c['total_charged'] for c in customers), 2)
    total_paid = round(sum(c['total_paid'] for c in customers), 2)
    total_pending = round(sum(c['pending_amount'] for c in customers), 2)

    return Response({
        'branch': branch_val or 'All Branches',
        'total_charged': total_charged,
        'total_paid': total_paid,
        'total_pending': total_pending,
        'customers': customers,
        'recent_payments': CustomerDebtPaymentSerializer(payments_qs, many=True).data,
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
def record_debt_payment_view(request):
    """Record a customized partial or full debt payment received from a customer."""
    role, user_branch, _ = get_requester_info(request)
    branch_val = (user_branch if role == 'staff' and user_branch else (request.data.get('branch') or user_branch or 'Vijayawada')).strip()
    customer_name = str(request.data.get('customer_name') or '').strip()
    customer_phone = str(request.data.get('customer_phone') or '').strip()
    amount_paid = parse_decimal_safe(request.data.get('amount_paid')).quantize(Decimal('0.01'))
    payment_date = parse_date_str(request.data.get('payment_date')) or datetime.date.today()

    raw_time = str(request.data.get('payment_time') or '').strip()
    payment_time = None
    if raw_time:
        for fmt in ('%H:%M:%S', '%H:%M'):
            try:
                payment_time = datetime.datetime.strptime(raw_time, fmt).time()
                break
            except ValueError:
                pass
    if payment_time is None:
        payment_time = datetime.datetime.now().time().replace(microsecond=0)

    payment_mode = str(request.data.get('payment_mode') or 'CASH').strip().upper()
    qr_account_details = str(request.data.get('qr_account_details') or '').strip()
    remark = str(request.data.get('remark') or '').strip()
    staff_name = _resolve_session_staff_name(request, fallback=request.data.get('staff_name'))

    if not customer_name and not customer_phone:
        return Response({'detail': 'Please select or enter a customer.'}, status=status.HTTP_400_BAD_REQUEST)
    if amount_paid <= Decimal('0.00'):
        return Response({'detail': 'Amount received must be greater than ₹0.'}, status=status.HTTP_400_BAD_REQUEST)

    backdate_approval = enforce_backdated_entry_permission(
        request,
        'ANY',
        payment_date,
        branch=branch_val,
        summary=f"Debt payment ₹{amount_paid} ({customer_name or customer_phone})",
    )
    payment = CustomerDebtPayment.objects.create(
        branch=branch_val,
        customer_name=customer_name or 'Customer',
        customer_phone=customer_phone,
        staff_name=staff_name,
        amount_paid=amount_paid,
        payment_date=payment_date,
        payment_time=payment_time,
        payment_mode=payment_mode,
        qr_account_details=qr_account_details,
        remark=remark,
    )
    mark_backdate_approval_used(request, backdate_approval, 'CustomerDebtPayment', payment.id)
    touch_employee_activity(role, staff_name, payment.created_at)
    return Response(CustomerDebtPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
def add_debt_charge_view(request):
    """Manually add a pending debt charge for a customer."""
    role, user_branch, _ = get_requester_info(request)
    branch_val = (user_branch if role == 'staff' and user_branch else (request.data.get('branch') or user_branch or 'Vijayawada')).strip()
    customer_name = str(request.data.get('customer_name') or '').strip()
    customer_phone = str(request.data.get('customer_phone') or '').strip()
    card_info = str(request.data.get('card_info') or '').strip()
    amount = parse_decimal_safe(request.data.get('amount')).quantize(Decimal('0.01'))
    date_val = parse_date_str(request.data.get('date')) or datetime.date.today()
    note = str(request.data.get('note') or '').strip()
    staff_name = _resolve_session_staff_name(request, fallback=request.data.get('staff_name'))

    if not customer_name and not customer_phone:
        return Response({'detail': 'Customer name or phone is required.'}, status=status.HTTP_400_BAD_REQUEST)
    if amount <= Decimal('0.00'):
        return Response({'detail': 'Debt amount must be greater than ₹0.'}, status=status.HTTP_400_BAD_REQUEST)

    backdate_approval = enforce_backdated_entry_permission(
        request,
        'ANY',
        date_val,
        branch=branch_val,
        summary=f"Debt charge ₹{amount} ({customer_name or customer_phone})",
    )
    charge = CustomerDebtCharge.objects.create(
        branch=branch_val,
        staff_name=staff_name,
        customer_name=customer_name or 'Customer',
        customer_phone=customer_phone,
        card_info=card_info or 'Credit Card',
        amount=amount,
        date=date_val,
        note=note,
    )
    mark_backdate_approval_used(request, backdate_approval, 'CustomerDebtCharge', charge.id)
    touch_employee_activity(role, staff_name, charge.created_at)
    return Response(CustomerDebtChargeSerializer(charge).data, status=status.HTTP_201_CREATED)


class CustomerDebtChargeViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerDebtChargeSerializer

    def get_queryset(self):
        role, user_branch, _ = get_requester_info(self.request)
        qs = CustomerDebtCharge.objects.all().order_by('-date', '-id')
        branch_param = (self.request.query_params.get('branch') or '').strip()
        if role == 'staff' and user_branch:
            qs = qs.filter(branch__iexact=user_branch)
        elif branch_param:
            qs = qs.filter(branch__iexact=branch_param)
        return qs


class CustomerDebtPaymentViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerDebtPaymentSerializer

    def get_queryset(self):
        role, user_branch, _ = get_requester_info(self.request)
        qs = CustomerDebtPayment.objects.all().order_by('-payment_date', '-payment_time', '-id')
        branch_param = (self.request.query_params.get('branch') or '').strip()
        if role == 'staff' and user_branch:
            qs = qs.filter(branch__iexact=user_branch)
        elif branch_param:
            qs = qs.filter(branch__iexact=branch_param)
        return qs


class RegisteredCustomerViewSet(viewsets.ModelViewSet):
    serializer_class = RegisteredCustomerSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        role, user_branch, _ = get_requester_info(self.request)
        qs = RegisteredCustomer.objects.prefetch_related('cards').all().order_by('-created_at', '-id')
        phone_param = ''.join(c for c in str(self.request.query_params.get('phone') or '') if c.isdigit())
        if phone_param:
            if len(phone_param) >= 10:
                return qs.filter(phone=phone_param[-10:])
            return qs.filter(phone__icontains=phone_param)
        branch_param = (self.request.query_params.get('branch') or '').strip()
        if role == 'staff' and user_branch:
            qs = qs.filter(branch__iexact=user_branch)
        elif branch_param:
            qs = qs.filter(branch__iexact=branch_param)
        return qs

    def create(self, request, *args, **kwargs):
        from django.db import transaction as db_transaction

        role, user_branch, _ = get_requester_info(request)
        branch_val = (user_branch if role == 'staff' and user_branch else (request.data.get('branch') or user_branch or 'Vijayawada')).strip()
        full_name = str(request.data.get('full_name') or '').strip()
        phone_digits = ''.join(c for c in str(request.data.get('phone') or '') if c.isdigit())
        email = str(request.data.get('email') or '').strip()
        address = str(request.data.get('address') or '').strip()
        aadhaar_number = str(request.data.get('aadhaar_number') or '').strip()
        pan_number = str(request.data.get('pan_number') or '').strip().upper()
        aadhaar_doc = request.FILES.get('aadhaar_document')
        pan_doc = request.FILES.get('pan_document')

        bank_name = str(request.data.get('bank_name') or '').strip().upper()
        card_network = str(request.data.get('card_network') or 'RUPAY').strip().upper()
        card_variant = str(request.data.get('card_variant') or '').strip()
        last_4_digits = ''.join(c for c in str(request.data.get('last_4_digits') or '') if c.isdigit())

        if not full_name:
            return Response({'detail': 'Customer full name is required.'}, status=status.HTTP_400_BAD_REQUEST)
        if len(phone_digits) != 10:
            return Response({'detail': 'Customer mobile number must be strictly 10 digits.'}, status=status.HTTP_400_BAD_REQUEST)
        if RegisteredCustomer.objects.filter(phone=phone_digits).exists():
            return Response({
                'detail': f'Mobile number {phone_digits} is already registered! Use "New Card Entry" to add another card for this customer.'
            }, status=status.HTTP_400_BAD_REQUEST)
        if not aadhaar_doc:
            return Response({'detail': 'Please upload the Aadhaar Card photo or document.'}, status=status.HTTP_400_BAD_REQUEST)
        if not pan_doc:
            return Response({'detail': 'Please upload the PAN Card photo or document.'}, status=status.HTTP_400_BAD_REQUEST)
        if not bank_name:
            return Response({'detail': 'Please select the Card Bank name.'}, status=status.HTTP_400_BAD_REQUEST)
        if len(last_4_digits) != 4:
            return Response({'detail': 'Card last 4 digits must be strictly 4 digits.'}, status=status.HTTP_400_BAD_REQUEST)

        staff_name = _resolve_session_staff_name(request)
        with db_transaction.atomic():
            customer = RegisteredCustomer.objects.create(
                branch=branch_val,
                full_name=full_name,
                phone=phone_digits,
                email=email,
                address=address,
                aadhaar_number=aadhaar_number,
                aadhaar_document=aadhaar_doc,
                pan_number=pan_number,
                pan_document=pan_doc,
                registered_by=staff_name,
            )
            RegisteredCustomerCard.objects.create(
                customer=customer,
                bank_name=bank_name,
                card_network=card_network or 'RUPAY',
                card_variant=card_variant,
                last_4_digits=last_4_digits,
                added_by=staff_name,
            )

        serializer = self.get_serializer(customer)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='add-card')
    def add_card(self, request, pk=None):
        """
        Add another card to an existing registered customer.
        Strictly rejects duplicate last 4 digits while allowing multiple cards from the same bank.
        """
        customer = self.get_object()
        bank_name = str(request.data.get('bank_name') or '').strip().upper()
        card_network = str(request.data.get('card_network') or 'RUPAY').strip().upper()
        card_variant = str(request.data.get('card_variant') or '').strip()
        last_4_digits = ''.join(c for c in str(request.data.get('last_4_digits') or '') if c.isdigit())

        if not bank_name:
            return Response({'detail': 'Please select a Card Bank.'}, status=status.HTTP_400_BAD_REQUEST)
        if len(last_4_digits) != 4:
            return Response({'detail': 'Card last 4 digits must be strictly 4 digits.'}, status=status.HTTP_400_BAD_REQUEST)

        if customer.cards.filter(last_4_digits__iexact=last_4_digits).exists():
            return Response({
                'detail': f'Card ending in [{last_4_digits}] already exists for {customer.full_name}! Please enter a different card last 4 digits.',
                'field': 'last_4_digits',
            }, status=status.HTTP_400_BAD_REQUEST)

        RegisteredCustomerCard.objects.create(
            customer=customer,
            bank_name=bank_name,
            card_network=card_network or 'RUPAY',
            card_variant=card_variant,
            last_4_digits=last_4_digits,
            added_by=_resolve_session_staff_name(request),
        )
        customer.refresh_from_db()
        return Response(self.get_serializer(customer).data, status=status.HTTP_201_CREATED)


class PendingTransactionDraftViewSet(viewsets.ModelViewSet):
    serializer_class = PendingTransactionDraftSerializer

    def get_queryset(self):
        role, user_branch, username = get_requester_info(self.request)
        qs = PendingTransactionDraft.objects.filter(status='PENDING').order_by('-updated_at', '-id')
        branch_param = (self.request.query_params.get('branch') or '').strip()

        if role in ('staff', 'team_lead'):
            assigned_branch = user_branch if role == 'staff' else (branch_param or user_branch)
            if assigned_branch:
                qs = qs.filter(branch__iexact=assigned_branch)
            tokens = get_user_identity_tokens(username)
            if tokens:
                user_q = models.Q()
                for tok in tokens:
                    user_q |= models.Q(username__iexact=tok) | models.Q(staff_name__iexact=tok)
                qs = qs.filter(user_q)
            date_param = self.request.query_params.get('date')
            if date_param:
                qs = qs.filter(date=date_param)
            return qs

        if branch_param:
            qs = qs.filter(branch__iexact=branch_param)
        return qs

    @action(detail=False, methods=['post'], url_path='autosave')
    def autosave(self, request):
        role, user_branch, username = get_requester_info(request)
        draft_key = str(request.data.get('draft_key') or '').strip()
        if not draft_key:
            return Response({'detail': 'draft_key is required.'}, status=status.HTTP_400_BAD_REQUEST)

        branch_val = (
            user_branch
            if role == 'staff' and user_branch
            else (request.data.get('branch') or user_branch or 'Vijayawada')
        ).strip()
        entry_type = str(request.data.get('entry_type') or 'SWIPE').strip().upper()
        if entry_type not in ('SWIPE', 'CARD_TO_CARD', 'BILLING'):
            entry_type = 'SWIPE'

        emp = resolve_logged_in_employee(username) if username else None
        resolved_staff = str(
            request.data.get('staff_name')
            or (emp.name if emp and emp.name else '')
            or username
            or ''
        ).strip()
        resolved_user = str(
            request.data.get('username')
            or username
            or (emp.username if emp and emp.username else '')
            or resolved_staff
        ).strip()

        form_data = request.data.get('form_data')
        if not isinstance(form_data, dict):
            form_data = {}

        obj, _ = PendingTransactionDraft.objects.update_or_create(
            draft_key=draft_key,
            defaults={
                'branch': branch_val,
                'entry_type': entry_type,
                'staff_name': resolved_staff,
                'username': resolved_user,
                'customer_name': str(request.data.get('customer_name') or '').strip(),
                'customer_phone': str(request.data.get('customer_phone') or '').strip()[:20],
                'amount': parse_decimal_safe(request.data.get('amount')),
                'gateway': str(request.data.get('gateway') or '').strip(),
                'form_data': form_data,
                'status': 'PENDING',
                'date': parse_date_str(request.data.get('date')) or datetime.date.today(),
            },
        )
        return Response(PendingTransactionDraftSerializer(obj).data, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='discard')
    def discard(self, request):
        draft_key = str(request.data.get('draft_key') or '').strip()
        if not draft_key:
            return Response({'detail': 'draft_key is required.'}, status=status.HTTP_400_BAD_REQUEST)
        deleted_count, _ = PendingTransactionDraft.objects.filter(draft_key=draft_key).delete()
        return Response({'deleted': deleted_count}, status=status.HTTP_200_OK)


class CashShiftCloseViewSet(viewsets.ModelViewSet):
    serializer_class = CashShiftCloseSerializer

    def get_queryset(self):
        role, user_branch, _ = get_requester_info(self.request)
        qs = CashShiftClose.objects.all().order_by('-shift_date', '-id')
        branch_param = (self.request.query_params.get('branch') or '').strip()
        if role == 'staff' and user_branch:
            qs = qs.filter(branch__iexact=user_branch)
        elif branch_param:
            qs = qs.filter(branch__iexact=branch_param)
        date_param = (self.request.query_params.get('date') or '').strip()
        if date_param:
            qs = qs.filter(shift_date=date_param)
        return qs

    def perform_create(self, serializer):
        role, user_branch, username = get_requester_info(self.request)
        branch_val = (
            user_branch
            if role == 'staff' and user_branch
            else (serializer.validated_data.get('branch') or user_branch or 'Vijayawada')
        ).strip()
        opening = Decimal(str(serializer.validated_data.get('opening_balance') or 0)).quantize(Decimal('0.01'))
        expected = Decimal(str(serializer.validated_data.get('expected_closing') or 0)).quantize(Decimal('0.01'))
        physical = Decimal(str(serializer.validated_data.get('physical_counted') or 0)).quantize(Decimal('0.01'))
        variance = (physical - expected).quantize(Decimal('0.01'))
        shift_status = 'CLOSED' if abs(variance) <= Decimal('1.00') else 'VARIANCE_ALERT'
        obj = serializer.save(
            branch=branch_val,
            opening_balance=opening,
            expected_closing=expected,
            physical_counted=physical,
            variance=variance,
            status=shift_status,
            closed_by=str(serializer.validated_data.get('closed_by') or username or role or '').strip(),
        )
        log_audit_event(
            self.request,
            'CREATE',
            'CashShiftClose',
            entity_id=obj.id,
            branch=obj.branch,
            summary=f"Shift close {obj.shift_date} Expected ₹{expected} vs Counted ₹{physical} (Var ₹{variance})",
            details={'variance': float(variance), 'status': shift_status},
        )


class SalaryPayoutViewSet(viewsets.ModelViewSet):
    serializer_class = SalaryPayoutSerializer

    def get_queryset(self):
        role, user_branch, username = get_requester_info(self.request)
        qs = SalaryPayout.objects.select_related('employee').all().order_by('-month', '-id')
        if role != 'admin':
            emp = resolve_logged_in_employee(username)
            if not emp:
                return SalaryPayout.objects.none()
            qs = qs.filter(employee=emp)
        else:
            branch_param = (self.request.query_params.get('branch') or '').strip()
            if branch_param:
                qs = qs.filter(branch__iexact=branch_param)
        month_param = (self.request.query_params.get('month') or '').strip()
        if month_param:
            qs = qs.filter(month=month_param)
        return qs

    def perform_create(self, serializer):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can create salary payout records.')
        obj = serializer.save()
        log_audit_event(self.request, 'CREATE', 'SalaryPayout', entity_id=obj.id, branch=obj.branch, summary=f"Salary record {obj.employee.name} ({obj.month})")

    def perform_update(self, serializer):
        role, _, _ = get_requester_info(self.request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can modify salary payout records.')
        obj = serializer.save()
        log_audit_event(self.request, 'UPDATE', 'SalaryPayout', entity_id=obj.id, branch=obj.branch, summary=f"Updated salary {obj.employee.name} ({obj.month})")

    @action(detail=False, methods=['post'], url_path='generate-month')
    def generate_month(self, request):
        role, _, _ = get_requester_info(request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can generate monthly salary payouts.')
        month_str = str(request.data.get('month') or datetime.date.today().strftime('%Y-%m')).strip()
        branch = str(request.data.get('branch') or '').strip()
        commission_pct = parse_decimal_safe(request.data.get('commission_percent'))
        year, month = _parse_year_month(month_str)
        norm_month = f"{year:04d}-{month:02d}"
        finalize_completed_day_attendance(branch_filter=branch, year=year, month=month)

        emps = Directory.objects.exclude(category__iexact='Admin').filter(is_active=True)
        if branch:
            emps = emps.filter(branch__iexact=branch)

        results = []
        for emp in emps:
            sal_sum = compute_monthly_salary_summary(emp, year, month)
            base_earned = Decimal(str(sal_sum['earned_salary_till_date'] or 0)).quantize(Decimal('0.01'))
            commission_amt = Decimal('0.00')
            if commission_pct > Decimal('0.00'):
                emp_txs = filter_queryset_by_user_field(
                    Transaction.objects.filter(date__year=year, date__month=month).exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK']),
                    'client_name',
                    emp.username or emp.name,
                )
                emp_bills = filter_queryset_by_user_field(
                    BillingTransaction.objects.filter(date__year=year, date__month=month).exclude(settlement_status__in=['FAILED', 'REFUNDED']),
                    'employee_name',
                    emp.username or emp.name,
                )
                emp_c2c = filter_queryset_by_user_field(
                    CardToCardPayment.objects.filter(date__year=year, date__month=month).exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK']),
                    'staff_name',
                    emp.username or emp.name,
                )
                total_prof = (
                    sum((Decimal(str(t.profit_made or 0)) for t in emp_txs), Decimal('0.00'))
                    + sum((Decimal(str(b.total_profit or 0)) for b in emp_bills), Decimal('0.00'))
                    + sum((Decimal(str(c.profit_made or 0)) for c in emp_c2c), Decimal('0.00'))
                )
                commission_amt = max(Decimal('0.00'), (total_prof * (commission_pct / Decimal('100'))).quantize(Decimal('0.01')))

            payout_obj, _ = SalaryPayout.objects.get_or_create(
                employee=emp,
                month=norm_month,
                defaults={
                    'branch': emp.branch or branch or 'Vijayawada',
                    'base_earned': base_earned,
                    'commission_amount': commission_amt,
                },
            )
            payout_obj.branch = emp.branch or payout_obj.branch
            payout_obj.base_earned = base_earned
            if commission_pct > Decimal('0.00'):
                payout_obj.commission_amount = commission_amt
            payout_obj.save()
            results.append(SalaryPayoutSerializer(payout_obj).data)

        log_audit_event(request, 'GENERATE', 'SalaryPayout', branch=branch or 'All', summary=f"Generated {len(results)} salary payouts for {norm_month}")
        return Response(results, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='record-payment')
    def record_payment(self, request, pk=None):
        role, _, username = get_requester_info(request)
        if role != 'admin':
            raise PermissionDenied('Only Administrators can record salary payments.')
        obj = self.get_object()
        add_amt = parse_decimal_safe(request.data.get('amount')).quantize(Decimal('0.01'))
        if add_amt <= Decimal('0.00'):
            return Response({'detail': 'Payment amount must be greater than ₹0.'}, status=status.HTTP_400_BAD_REQUEST)
        if request.data.get('commission_amount') is not None:
            obj.commission_amount = parse_decimal_safe(request.data.get('commission_amount')).quantize(Decimal('0.01'))
        if request.data.get('advance_deducted') is not None:
            obj.advance_deducted = parse_decimal_safe(request.data.get('advance_deducted')).quantize(Decimal('0.01'))
        if request.data.get('other_deductions') is not None:
            obj.other_deductions = parse_decimal_safe(request.data.get('other_deductions')).quantize(Decimal('0.01'))
        if request.data.get('bonus_amount') is not None:
            obj.bonus_amount = parse_decimal_safe(request.data.get('bonus_amount')).quantize(Decimal('0.01'))
        obj.amount_paid = (Decimal(str(obj.amount_paid or 0)) + add_amt).quantize(Decimal('0.01'))
        obj.payment_mode = str(request.data.get('payment_mode') or obj.payment_mode or 'CASH').strip().upper()
        if request.data.get('utr_reference'):
            obj.utr_reference = str(request.data.get('utr_reference')).strip()
        obj.paid_date = parse_date_str(request.data.get('paid_date')) or datetime.date.today()
        obj.paid_by = str(username or 'Administrator').strip()
        if request.data.get('remarks'):
            obj.remarks = str(request.data.get('remarks')).strip()
        obj.save()
        log_audit_event(request, 'PAYOUT', 'SalaryPayout', entity_id=obj.id, branch=obj.branch, summary=f"Paid ₹{add_amt} salary to {obj.employee.name} ({obj.month}) via {obj.payment_mode}")
        return Response(SalaryPayoutSerializer(obj).data, status=status.HTTP_200_OK)


class InternalMessageViewSet(viewsets.ModelViewSet):
    serializer_class = InternalMessageSerializer

    def get_queryset(self):
        role, user_branch, username = get_requester_info(self.request)
        qs = InternalMessage.objects.all().order_by('-created_at', '-id')
        branch_param = (self.request.query_params.get('branch') or '').strip()
        if role == 'staff' and user_branch:
            qs = qs.filter(branch__iexact=user_branch)
        elif branch_param and branch_param.upper() != 'ALL':
            qs = qs.filter(branch__iexact=branch_param)

        if role == 'staff':
            role_q = models.Q(recipient_role__in=['ALL', 'STAFF']) | models.Q(sender_name__iexact=username)
            if username:
                role_q |= models.Q(recipient_username__iexact=username)
            qs = qs.filter(role_q)
        return qs

    def perform_create(self, serializer):
        role, user_branch, username = get_requester_info(self.request)
        emp = resolve_logged_in_employee(username) if username else None
        sender_name = str(
            (emp.name if emp and emp.name else '')
            or username
            or ('Administrator' if role == 'admin' else 'Staff')
        ).strip()
        branch_val = (
            user_branch
            if role == 'staff' and user_branch
            else (serializer.validated_data.get('branch') or user_branch or 'Vijayawada')
        ).strip()
        msg_type = str(serializer.validated_data.get('message_type') or 'CLARIFICATION').strip().upper()
        if msg_type == 'ANNOUNCEMENT' and role == 'staff':
            raise PermissionDenied('Only Team Leads and Administrators can post branch announcements.')
        obj = serializer.save(
            branch=branch_val,
            sender_name=sender_name,
            sender_role=role or 'staff',
            recipient_role=str(serializer.validated_data.get('recipient_role') or 'ALL').strip().upper(),
        )
        log_audit_event(self.request, 'CREATE', 'InternalMessage', entity_id=obj.id, branch=obj.branch, summary=f"{obj.message_type}: {obj.subject}")

    @action(detail=True, methods=['post'], url_path='acknowledge')
    def acknowledge(self, request, pk=None):
        role, _, username = get_requester_info(request)
        obj = self.get_object()
        actor = (username or ('Administrator' if role == 'admin' else 'Staff')).strip()
        acks = list(obj.acknowledged_by) if isinstance(obj.acknowledged_by, list) else []
        if actor and actor not in acks:
            acks.append(actor)
            obj.acknowledged_by = acks
            obj.save(update_fields=['acknowledged_by', 'updated_at'])
        return Response(InternalMessageSerializer(obj).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='reply')
    def reply(self, request, pk=None):
        role, _, username = get_requester_info(request)
        obj = self.get_object()
        text = str(request.data.get('text') or '').strip()
        if not text:
            return Response({'detail': 'Reply text is required.'}, status=status.HTTP_400_BAD_REQUEST)
        emp = resolve_logged_in_employee(username) if username else None
        sender = str((emp.name if emp and emp.name else '') or username or ('Administrator' if role == 'admin' else 'Staff')).strip()
        replies = list(obj.replies) if isinstance(obj.replies, list) else []
        replies.append({
            'sender': sender,
            'role': role or 'staff',
            'text': text,
            'timestamp': timezone.now().isoformat(),
        })
        obj.replies = replies
        obj.save(update_fields=['replies', 'updated_at'])
        return Response(InternalMessageSerializer(obj).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='resolve')
    def resolve(self, request, pk=None):
        role, _, _ = get_requester_info(request)
        if role not in ('admin', 'team_lead', ''):
            raise PermissionDenied('Only Team Lead or Admin can mark an escalation/thread resolved.')
        obj = self.get_object()
        obj.is_resolved = not bool(obj.is_resolved)
        obj.save(update_fields=['is_resolved', 'updated_at'])
        return Response(InternalMessageSerializer(obj).data, status=status.HTTP_200_OK)


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        role, _, _ = get_requester_info(self.request)
        if role in ('staff', 'team_lead'):
            raise PermissionDenied('Audit logs are strictly restricted to Administrators.')
        qs = AuditLog.objects.exclude(action__iexact='CREATE').order_by('-created_at', '-id')
        branch_param = (self.request.query_params.get('branch') or '').strip()
        if branch_param and branch_param.upper() != 'ALL':
            qs = qs.filter(branch__iexact=branch_param)
        entity_type = (self.request.query_params.get('entity_type') or '').strip()
        if entity_type:
            qs = qs.filter(entity_type__iexact=entity_type)
        return qs[:250]


@api_view(['GET'])
def profit_report_view(request):
    """
    Consolidated P&L analytics across Swipes, Billing, Card-to-Card, Expenses, and Salary Payouts.
    Supports filtering by branch ('ALL' or specific), from_date, to_date, staff, and gateway/mode.
    """
    role, _, _ = get_requester_info(request)
    if role in ('staff', 'team_lead'):
        raise PermissionDenied('Financial P&L reports are restricted to Administrators.')

    branch = (request.query_params.get('branch') or '').strip()
    from_date = (request.query_params.get('from_date') or '').strip()
    to_date = (request.query_params.get('to_date') or '').strip()
    staff_filter = (request.query_params.get('staff') or '').strip().lower()
    mode_filter = (request.query_params.get('mode') or '').strip().upper()

    tx_qs = Transaction.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    bill_qs = BillingTransaction.objects.exclude(settlement_status__in=['FAILED', 'REFUNDED'])
    c2c_qs = CardToCardPayment.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    exp_qs = Expense.objects.exclude(status='REJECTED')
    sal_qs = SalaryPayout.objects.all()

    if branch and branch.upper() != 'ALL':
        tx_qs = tx_qs.filter(branch__iexact=branch)
        bill_qs = bill_qs.filter(branch__iexact=branch)
        c2c_qs = c2c_qs.filter(branch__iexact=branch)
        exp_qs = exp_qs.filter(branch__iexact=branch)
        sal_qs = sal_qs.filter(branch__iexact=branch)

    if from_date:
        tx_qs = tx_qs.filter(date__gte=from_date)
        bill_qs = bill_qs.filter(date__gte=from_date)
        c2c_qs = c2c_qs.filter(date__gte=from_date)
        exp_qs = exp_qs.filter(expense_date__gte=from_date)
        sal_qs = sal_qs.filter(month__gte=from_date[:7])
    if to_date:
        tx_qs = tx_qs.filter(date__lte=to_date)
        bill_qs = bill_qs.filter(date__lte=to_date)
        c2c_qs = c2c_qs.filter(date__lte=to_date)
        exp_qs = exp_qs.filter(expense_date__lte=to_date)
        sal_qs = sal_qs.filter(month__lte=to_date[:7])

    if staff_filter:
        tx_qs = tx_qs.filter(client_name__icontains=staff_filter)
        bill_qs = bill_qs.filter(employee_name__icontains=staff_filter)
        c2c_qs = c2c_qs.filter(staff_name__icontains=staff_filter)
        exp_qs = exp_qs.filter(logged_by__icontains=staff_filter)
    if mode_filter:
        tx_qs = tx_qs.filter(models.Q(payment_mode__iexact=mode_filter) | models.Q(payout_dest__icontains=mode_filter))
        bill_qs = bill_qs.filter(models.Q(mode_of_pay__iexact=mode_filter) | models.Q(charges_payment_mode__iexact=mode_filter))
        c2c_qs = c2c_qs.filter(models.Q(gateway__iexact=mode_filter) | models.Q(payment_method__iexact=mode_filter))

    swipe_vol = sum((float(t.amount or 0) for t in tx_qs), 0.0)
    swipe_prof = sum((float(t.profit_made or 0) for t in tx_qs), 0.0)
    swipe_pg = sum((float(t.platform_charge or 0) for t in tx_qs), 0.0)

    bill_vol = sum((float(b.total_swipe_amount or 0) if float(b.total_swipe_amount or 0) > 0 else float(b.total_bill_amount or 0) for b in bill_qs), 0.0)
    bill_prof = sum((float(b.total_profit or 0) for b in bill_qs), 0.0)
    bill_pg = sum((float(b.total_pg_charges or 0) for b in bill_qs), 0.0)

    c2c_vol = sum((float(c.principal_amount or 0) for c in c2c_qs), 0.0)
    c2c_prof = sum((float(c.profit_made or 0) for c in c2c_qs), 0.0)
    c2c_pg = sum((float(c.platform_charge or 0) for c in c2c_qs), 0.0)

    total_expenses = sum((float(e.amount or 0) for e in exp_qs), 0.0)
    total_salaries_paid = sum((float(s.amount_paid or 0) for s in sal_qs), 0.0)
    total_salaries_payable = sum((float(s.net_payable or 0) for s in sal_qs), 0.0)

    gross_profit = round(swipe_prof + bill_prof + c2c_prof, 2)
    net_profit = round(gross_profit - total_expenses - total_salaries_paid, 2)

    return Response({
        'branch': branch or 'ALL',
        'swipe_volume': round(swipe_vol, 2),
        'swipe_profit': round(swipe_prof, 2),
        'bill_volume': round(bill_vol, 2),
        'bill_profit': round(bill_prof, 2),
        'c2c_volume': round(c2c_vol, 2),
        'c2c_profit': round(c2c_prof, 2),
        'total_pg_costs': round(swipe_pg + bill_pg + c2c_pg, 2),
        'gross_profit': gross_profit,
        'total_expenses': round(total_expenses, 2),
        'total_salaries_paid': round(total_salaries_paid, 2),
        'total_salaries_payable': round(total_salaries_payable, 2),
        'net_profit': net_profit,
    }, status=status.HTTP_200_OK)


def _sync_bonus_into_salary_payout(bonus_obj):
    if not bonus_obj or bonus_obj.status == 'PAID' or not bonus_obj.employee:
        return None
    month_val = str(bonus_obj.month or datetime.date.today().strftime('%Y-%m')).strip()
    payout_obj, _ = SalaryPayout.objects.get_or_create(
        employee=bonus_obj.employee,
        month=month_val,
        defaults={
            'branch': bonus_obj.branch or bonus_obj.employee.branch or 'Vijayawada',
            'base_earned': Decimal('0.00'),
        },
    )
    payout_obj.bonus_amount = (Decimal(str(payout_obj.bonus_amount or 0)) + Decimal(str(bonus_obj.bonus_amount or 0))).quantize(Decimal('0.01'))
    payout_obj.save()
    bonus_obj.status = 'PAID'
    bonus_obj.save(update_fields=['status'])
    return payout_obj


def _get_inactivity_config(branch='ALL'):
    cfg, _ = InactivityConfig.objects.get_or_create(
        branch=branch or 'ALL',
        defaults={
            'threshold_minutes': 210,
            'work_start_hour': 9,
            'work_end_hour': 21,
        },
    )
    return cfg


def _resolve_stale_inactivity_alerts(today_date, ist, clear_all_open=False, branch_filter=''):
    now_dt = timezone.now()
    open_qs = InactivityAlert.objects.filter(status__in=['ACTIVE', 'ACKNOWLEDGED'])
    if branch_filter and str(branch_filter).upper() != 'ALL':
        open_qs = open_qs.filter(branch__iexact=branch_filter)
    if clear_all_open:
        open_qs.update(status='RESOLVED', updated_at=now_dt)
        return
    day_start = datetime.datetime(today_date.year, today_date.month, today_date.day, 0, 0, 0, tzinfo=ist)
    open_qs.filter(created_at__lt=day_start).update(status='RESOLVED', updated_at=now_dt)


def _evaluate_inactivity_alerts(branch_filter='', force_evaluate=False):
    cfg = _get_inactivity_config('ALL')
    ist = ZoneInfo('Asia/Kolkata')
    now_dt = timezone.now()
    local_now = now_dt.astimezone(ist)
    today_date = local_now.date()
    in_work_window = (cfg.work_start_hour <= local_now.hour < cfg.work_end_hour)

    # Clear alerts from previous days; when shift/day has ended, clear today's open alerts too
    if not force_evaluate and not in_work_window:
        _resolve_stale_inactivity_alerts(today_date, ist, clear_all_open=True, branch_filter=branch_filter)
        return cfg

    _resolve_stale_inactivity_alerts(today_date, ist, clear_all_open=False, branch_filter=branch_filter)

    threshold_mins = max(15, int(cfg.threshold_minutes or 210))
    emps = Directory.objects.filter(is_active=True).exclude(category__iexact='Admin')
    if branch_filter and branch_filter.upper() != 'ALL':
        emps = emps.filter(branch__iexact=branch_filter)

    for emp in emps:
        today_att = AttendanceRecord.objects.filter(employee=emp, date=today_date).first()

        # If employee is on Holiday / Week Off, or has already checked out for the day, clear alerts
        if today_att and (
            today_att.status in ('HOLIDAY', 'WEEK_OFF')
            or today_att.check_out_time is not None
        ):
            InactivityAlert.objects.filter(
                employee=emp,
                status__in=['ACTIVE', 'ACKNOWLEDGED'],
            ).update(status='RESOLVED', updated_at=now_dt)
            continue

        # Case 1: Attendance NOT marked today (or explicitly marked ABSENT) -> "<Name> Absent" alert
        if not today_att or today_att.status == 'ABSENT':
            recent_act = None
            idle_minutes = 0
            if emp.last_activity_at:
                local_act = emp.last_activity_at.astimezone(ist)
                age_hours = (now_dt - emp.last_activity_at).total_seconds() / 3600.0
                if local_act.date() == today_date or (force_evaluate and age_hours <= 18):
                    recent_act = emp.last_activity_at
                    idle_minutes = int(max(0, (now_dt - recent_act).total_seconds() // 60))

            episode_key = f"{emp.id}:{today_date.isoformat()}:ABSENT"
            alert, created = InactivityAlert.objects.get_or_create(
                episode_key=episode_key,
                defaults={
                    'employee': emp,
                    'branch': emp.branch or 'Vijayawada',
                    'last_activity_at': recent_act,
                    'idle_minutes': idle_minutes,
                    'threshold_minutes': threshold_mins,
                    'status': 'ACTIVE',
                },
            )
            if not created and alert.status == 'ACTIVE':
                fields_to_update = []
                if alert.last_activity_at != recent_act:
                    alert.last_activity_at = recent_act
                    fields_to_update.append('last_activity_at')
                if alert.idle_minutes != idle_minutes:
                    alert.idle_minutes = idle_minutes
                    fields_to_update.append('idle_minutes')
                if alert.threshold_minutes != threshold_mins:
                    alert.threshold_minutes = threshold_mins
                    fields_to_update.append('threshold_minutes')
                if fields_to_update:
                    fields_to_update.append('updated_at')
                    alert.save(update_fields=fields_to_update)
            continue

        # Case 2: Employee IS Present / Half Day today -> clear any old ABSENT alert for today
        InactivityAlert.objects.filter(
            employee=emp,
            episode_key=f"{emp.id}:{today_date.isoformat()}:ABSENT",
            status__in=['ACTIVE', 'ACKNOWLEDGED'],
        ).update(status='RESOLVED', updated_at=now_dt)

        # Count inactivity strictly from check-in (present) time or later activity today
        ref_ts = today_att.check_in_time
        if emp.last_activity_at:
            local_act = emp.last_activity_at.astimezone(ist)
            if local_act.date() == today_date and (ref_ts is None or emp.last_activity_at >= ref_ts):
                ref_ts = emp.last_activity_at

        if not ref_ts:
            continue

        idle_minutes = int(max(0, (now_dt - ref_ts).total_seconds() // 60))
        if idle_minutes < threshold_mins:
            continue

        episode_key = f"{emp.id}:{ref_ts.isoformat()}"
        alert, created = InactivityAlert.objects.get_or_create(
            episode_key=episode_key,
            defaults={
                'employee': emp,
                'branch': emp.branch or 'Vijayawada',
                'last_activity_at': ref_ts,
                'idle_minutes': idle_minutes,
                'threshold_minutes': threshold_mins,
                'status': 'ACTIVE',
            },
        )
        if not created and alert.status == 'ACTIVE' and alert.idle_minutes != idle_minutes:
            alert.idle_minutes = idle_minutes
            alert.save(update_fields=['idle_minutes', 'updated_at'])

    return cfg


@api_view(['GET', 'POST', 'PATCH'])
def inactivity_config_view(request):
    role, _, username = get_requester_info(request)
    if role == 'staff':
        raise PermissionDenied('Only Administrators can view or modify inactivity alert settings.')
    cfg = _get_inactivity_config('ALL')
    if request.method in ('POST', 'PATCH'):
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can update inactivity threshold settings.')
        serializer = InactivityConfigSerializer(cfg, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        thresh = serializer.validated_data.get('threshold_minutes', cfg.threshold_minutes)
        if thresh is not None and (int(thresh) < 15 or int(thresh) > 720):
            return Response({'detail': 'Threshold must be between 15 and 720 minutes.'}, status=status.HTTP_400_BAD_REQUEST)
        start_hr = serializer.validated_data.get('work_start_hour', cfg.work_start_hour)
        end_hr = serializer.validated_data.get('work_end_hour', cfg.work_end_hour)
        if int(start_hr) < 0 or int(start_hr) > 23 or int(end_hr) < 1 or int(end_hr) > 24 or int(start_hr) >= int(end_hr):
            return Response({'detail': 'Invalid active work hours window.'}, status=status.HTTP_400_BAD_REQUEST)
        cfg = serializer.save()
        log_audit_event(
            request,
            'UPDATE',
            'InactivityConfig',
            entity_id=cfg.id,
            summary=f"Updated inactivity threshold to {cfg.threshold_minutes} mins ({cfg.work_start_hour}:00-{cfg.work_end_hour}:00)",
        )
    return Response(InactivityConfigSerializer(cfg).data, status=status.HTTP_200_OK)


@api_view(['GET'])
def inactivity_alerts_view(request):
    role, user_branch, _ = get_requester_info(request)
    if role not in ('admin', ''):
        raise PermissionDenied('Inactivity notifications are restricted to Administrators.')

    branch_param = str(request.query_params.get('branch') or '').strip()
    status_param = str(request.query_params.get('status') or '').strip().upper()
    force_eval = str(request.query_params.get('force_evaluate') or '').strip().lower() in ('1', 'true', 'yes')
    skip_eval = str(request.query_params.get('evaluate') or '1').strip().lower() in ('0', 'false', 'no')

    cfg = _get_inactivity_config('ALL') if skip_eval else _evaluate_inactivity_alerts(branch_filter=branch_param, force_evaluate=force_eval)

    ist = ZoneInfo('Asia/Kolkata')
    local_now = timezone.now().astimezone(ist)
    today_date = local_now.date()
    in_work_window = (cfg.work_start_hour <= local_now.hour < cfg.work_end_hour)
    day_start = datetime.datetime(today_date.year, today_date.month, today_date.day, 0, 0, 0, tzinfo=ist)

    qs = InactivityAlert.objects.select_related('employee').all().order_by('-created_at', '-id')
    if branch_param and branch_param.upper() != 'ALL':
        qs = qs.filter(branch__iexact=branch_param)
    elif user_branch and role == 'staff':
        qs = qs.filter(branch__iexact=user_branch)

    if status_param and status_param != 'ALL':
        qs = qs.filter(status__iexact=status_param)
    elif status_param != 'ALL':
        qs = qs.filter(status__in=['ACTIVE', 'ACKNOWLEDGED'], created_at__gte=day_start)

    active_qs = InactivityAlert.objects.filter(status='ACTIVE', created_at__gte=day_start)
    if branch_param and branch_param.upper() != 'ALL':
        active_qs = active_qs.filter(branch__iexact=branch_param)

    return Response({
        'config': InactivityConfigSerializer(cfg).data,
        'shift_ended': not in_work_window,
        'active_count': active_qs.count(),
        'alerts': InactivityAlertSerializer(qs[:100], many=True, context={'request': request}).data,
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
def acknowledge_inactivity_alert_view(request, pk):
    role, _, username = get_requester_info(request)
    if role not in ('admin', ''):
        raise PermissionDenied('Only Administrators can acknowledge inactivity notifications.')
    alert = InactivityAlert.objects.select_related('employee').filter(id=pk).first()
    if not alert:
        return Response({'detail': 'Alert not found.'}, status=status.HTTP_404_NOT_FOUND)
    alert.status = 'ACKNOWLEDGED'
    alert.acknowledged_by = username or 'Administrator'
    alert.acknowledged_at = timezone.now()
    alert.save(update_fields=['status', 'acknowledged_by', 'acknowledged_at', 'updated_at'])
    emp_name = alert.employee.name if alert.employee else f"Employee #{alert.employee_id}"
    log_audit_event(
        request,
        'ACKNOWLEDGE',
        'InactivityAlert',
        entity_id=alert.id,
        branch=alert.branch,
        summary=f"Acknowledged inactivity alert for {emp_name} ({alert.idle_minutes} mins idle)",
    )
    return Response(InactivityAlertSerializer(alert, context={'request': request}).data, status=status.HTTP_200_OK)


class BackdatedEntryApprovalViewSet(viewsets.ModelViewSet):
    serializer_class = BackdatedEntryApprovalSerializer

    def get_queryset(self):
        role, user_branch, username = get_requester_info(self.request)
        qs = BackdatedEntryApproval.objects.all().order_by('-created_at', '-id')
        branch_param = str(self.request.query_params.get('branch') or '').strip()
        status_param = str(self.request.query_params.get('status') or '').strip().upper()
        entry_type_param = str(self.request.query_params.get('entry_type') or '').strip().upper()

        if role == 'staff':
            tokens = get_user_identity_tokens(username)
            if tokens:
                q_obj = models.Q()
                for tok in tokens:
                    q_obj |= models.Q(requested_username__iexact=tok) | models.Q(requested_by__iexact=tok)
                qs = qs.filter(q_obj)
            else:
                return BackdatedEntryApproval.objects.none()
        elif role == 'team_lead':
            effective_branch = branch_param or user_branch
            if effective_branch and effective_branch.upper() != 'ALL':
                qs = qs.filter(branch__iexact=effective_branch)
        elif branch_param and branch_param.upper() != 'ALL':
            qs = qs.filter(branch__iexact=branch_param)

        if status_param and status_param != 'ALL':
            qs = qs.filter(status__iexact=status_param)
        if entry_type_param and entry_type_param != 'ALL':
            qs = qs.filter(entry_type__iexact=entry_type_param)
        return qs

    def perform_create(self, serializer):
        role, user_branch, username = get_requester_info(self.request)
        emp = resolve_logged_in_employee(username)
        actor_name = emp.name if (emp and emp.name) else (username or 'Staff')
        branch_val = (user_branch if role == 'staff' and user_branch else (serializer.validated_data.get('branch') or user_branch or 'Vijayawada')).strip()
        target_date = serializer.validated_data.get('target_date')
        if target_date and target_date >= datetime.date.today():
            raise ValidationError({'target_date': 'Backdate permission is only needed for dates earlier than today.'})

        obj = serializer.save(
            branch=branch_val,
            requested_by=actor_name,
            requested_username=username or actor_name,
            requested_role=role or 'staff',
            status='PENDING',
        )
        log_audit_event(
            self.request,
            'BACKDATE_REQUEST',
            'BackdatedEntryApproval',
            entity_id=obj.id,
            branch=obj.branch,
            summary=f"{obj.requested_by} requested Team Lead permission for backdated {obj.entry_type} on {obj.target_date}",
            details={'reason': obj.reason, 'entry_type': obj.entry_type, 'target_date': str(obj.target_date)},
        )

    @action(detail=True, methods=['post'], url_path='approve')
    def approve(self, request, pk=None):
        role, _, username = get_requester_info(request)
        if role not in ('team_lead', 'admin', ''):
            raise PermissionDenied('Only a Team Lead or Administrator can approve backdated entries.')
        approval = self.get_object()
        if approval.status != 'PENDING':
            return Response(
                {'detail': f'This backdated request is already {approval.status}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        emp = resolve_logged_in_employee(username)
        reviewer = emp.name if (emp and emp.name) else (username or ('Team Lead' if role == 'team_lead' else 'Administrator'))
        approval.status = 'APPROVED'
        approval.reviewed_by = reviewer
        approval.reviewed_role = role or 'admin'
        approval.reviewed_at = timezone.now()
        approval.save(update_fields=['status', 'reviewed_by', 'reviewed_role', 'reviewed_at', 'updated_at'])
        log_audit_event(
            request,
            'BACKDATE_APPROVE',
            'BackdatedEntryApproval',
            entity_id=approval.id,
            branch=approval.branch,
            summary=f"{reviewer} ({approval.reviewed_role}) approved backdated {approval.entry_type} for {approval.target_date}",
        )
        return Response(BackdatedEntryApprovalSerializer(approval, context={'request': request}).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='reject')
    def reject(self, request, pk=None):
        role, _, username = get_requester_info(request)
        if role not in ('team_lead', 'admin', ''):
            raise PermissionDenied('Only a Team Lead or Administrator can reject backdated requests.')
        approval = self.get_object()
        if approval.status != 'PENDING':
            return Response(
                {'detail': f'This backdated request is already {approval.status}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        emp = resolve_logged_in_employee(username)
        reviewer = emp.name if (emp and emp.name) else (username or ('Team Lead' if role == 'team_lead' else 'Administrator'))
        approval.status = 'REJECTED'
        approval.reviewed_by = reviewer
        approval.reviewed_role = role or 'admin'
        approval.review_note = str(request.data.get('rejection_note') or request.data.get('review_note') or request.data.get('note') or '').strip()
        approval.reviewed_at = timezone.now()
        approval.save(update_fields=['status', 'reviewed_by', 'reviewed_role', 'review_note', 'reviewed_at', 'updated_at'])
        log_audit_event(
            request,
            'BACKDATE_REJECT',
            'BackdatedEntryApproval',
            entity_id=approval.id,
            branch=approval.branch,
            summary=f"{reviewer} rejected backdated {approval.entry_type} for {approval.target_date}",
        )
        return Response(BackdatedEntryApprovalSerializer(approval, context={'request': request}).data, status=status.HTTP_200_OK)


def _clear_expired_targets(branch_filter='', employee=None):
    today = datetime.date.today()
    expired_qs = EmployeeTarget.objects.filter(is_active=True, end_date__lt=today)
    if branch_filter and branch_filter.upper() != 'ALL':
        expired_qs = expired_qs.filter(models.Q(branch__iexact=branch_filter) | models.Q(branch__iexact='ALL'))
    if employee is not None:
        expired_qs = expired_qs.filter(models.Q(employee=employee) | models.Q(employee__isnull=True))
    for tgt in expired_qs:
        try:
            sync_target_achievements(tgt, granted_by='System')
        except Exception:
            pass
        tgt.is_active = False
        tgt.save(update_fields=['is_active', 'updated_at'])


class EmployeeTargetViewSet(viewsets.ModelViewSet):
    serializer_class = EmployeeTargetSerializer

    def get_queryset(self):
        role, user_branch, username = get_requester_info(self.request)
        branch_param = str(self.request.query_params.get('branch') or '').strip()
        _clear_expired_targets(branch_filter=branch_param or user_branch)
        include_expired = str(self.request.query_params.get('include_expired') or '').strip().lower() in ('1', 'true', 'yes')
        qs = EmployeeTarget.objects.select_related('employee').all().order_by('-start_date', '-id')
        if not include_expired:
            qs = qs.filter(is_active=True)
        emp_param = str(self.request.query_params.get('employee') or '').strip()
        if role in ('staff', 'team_lead'):
            emp = resolve_logged_in_employee(username)
            eff_branch = (emp.branch if emp and emp.branch else user_branch) or ''
            if emp:
                qs = qs.filter(
                    models.Q(employee=emp)
                    | (models.Q(employee__isnull=True) & (models.Q(branch__iexact=eff_branch) | models.Q(branch__iexact='ALL')))
                )
            elif eff_branch:
                qs = qs.filter(models.Q(employee__isnull=True) & (models.Q(branch__iexact=eff_branch) | models.Q(branch__iexact='ALL')))
            else:
                return EmployeeTarget.objects.none()
        else:
            if branch_param and branch_param.upper() != 'ALL':
                qs = qs.filter(models.Q(branch__iexact=branch_param) | models.Q(branch__iexact='ALL'))
            if emp_param:
                qs = qs.filter(employee_id=emp_param)
        return qs

    def perform_create(self, serializer):
        role, _, username = get_requester_info(self.request)
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can create employee or branch targets.')
        obj = serializer.save(created_by=username or 'Administrator')
        sync_target_achievements(obj, granted_by=username or 'System')
        log_audit_event(self.request, 'CREATE', 'EmployeeTarget', entity_id=obj.id, branch=obj.branch, summary=f"Created target {obj.title} ({obj.metric_type})")

    def perform_update(self, serializer):
        role, _, username = get_requester_info(self.request)
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can update targets.')
        obj = serializer.save()
        sync_target_achievements(obj, granted_by=username or 'System')
        log_audit_event(self.request, 'UPDATE', 'EmployeeTarget', entity_id=obj.id, branch=obj.branch, summary=f"Updated target {obj.title}")

    def perform_destroy(self, instance):
        role, _, _ = get_requester_info(self.request)
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can delete targets.')
        log_audit_event(self.request, 'DELETE', 'EmployeeTarget', entity_id=instance.id, branch=instance.branch, summary=f"Deleted target {instance.title}")
        instance.delete()

    @action(detail=False, methods=['post'], url_path='evaluate-all')
    def evaluate_all(self, request):
        role, _, username = get_requester_info(request)
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can run target milestone evaluations.')
        branch_param = str(request.data.get('branch') or '').strip()
        _clear_expired_targets(branch_filter=branch_param)
        qs = EmployeeTarget.objects.filter(is_active=True)
        if branch_param and branch_param.upper() != 'ALL':
            qs = qs.filter(models.Q(branch__iexact=branch_param) | models.Q(branch__iexact='ALL'))
        newly_created = []
        for tgt in qs:
            newly_created.extend(sync_target_achievements(tgt, granted_by=username or 'Administrator'))
        return Response({
            'evaluated_targets': qs.count(),
            'new_bonuses_awarded': len(newly_created),
            'bonuses': AchievementBonusSerializer(newly_created, many=True, context={'request': request}).data,
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='my-progress')
    def my_progress(self, request):
        role, user_branch, username = get_requester_info(request)
        emp = resolve_logged_in_employee(username)
        req_emp_id = request.query_params.get('employee_id')
        if role in ('admin', '') and req_emp_id:
            emp = Directory.objects.filter(id=req_emp_id).first()

        if not emp:
            return Response({
                'employee': None,
                'targets': [],
                'bonuses': [],
                'total_earned_bonus': 0.0,
                'recent_activity': [],
            }, status=status.HTTP_200_OK)

        eff_branch = emp.branch or user_branch or 'Vijayawada'
        _clear_expired_targets(branch_filter=eff_branch, employee=emp)
        targets = EmployeeTarget.objects.filter(is_active=True).filter(
            models.Q(employee=emp)
            | (models.Q(employee__isnull=True) & (models.Q(branch__iexact=eff_branch) | models.Q(branch__iexact='ALL')))
        ).order_by('-start_date', '-id')

        for tgt in targets:
            sync_target_achievements(tgt, granted_by='System', employees=[emp])

        target_cards = []
        for tgt in targets:
            prog = evaluate_target_progress(emp, tgt)
            target_cards.append({
                'target': EmployeeTargetSerializer(tgt, context={'request': request}).data,
                'progress': prog,
            })

        bonuses_qs = AchievementBonus.objects.filter(employee=emp).order_by('-awarded_at', '-id')
        total_bonus = round(sum((float(b.bonus_amount or 0) for b in bonuses_qs), 0.0), 2)

        ident = emp.username or emp.name
        recent_items = []
        for t in filter_queryset_by_user_field(Transaction.objects.all(), 'client_name', ident).order_by('-created_at', '-id')[:8]:
            recent_items.append({
                'type': 'SWIPE',
                'id': t.id,
                'branch': t.branch,
                'date': str(t.date),
                'created_at': t.created_at.isoformat() if t.created_at else None,
                'title': t.customer_name or t.title or 'Credit Swipe',
                'amount': float(t.amount or 0),
                'profit': float(t.profit_made or 0),
                'status': t.settlement_status,
            })
        for b in filter_queryset_by_user_field(BillingTransaction.objects.all(), 'employee_name', ident).order_by('-created_at', '-id')[:8]:
            recent_items.append({
                'type': 'BILLING',
                'id': b.id,
                'branch': b.branch,
                'date': str(b.date),
                'created_at': b.created_at.isoformat() if b.created_at else None,
                'title': f"{b.bill_category} - {b.customer_name or 'Bill'}",
                'amount': float(b.total_swipe_amount or b.total_bill_amount or 0),
                'profit': float(b.total_profit or 0),
                'status': b.settlement_status,
            })
        for c in filter_queryset_by_user_field(CardToCardPayment.objects.all(), 'staff_name', ident).order_by('-created_at', '-id')[:8]:
            recent_items.append({
                'type': 'C2C',
                'id': c.id,
                'branch': c.branch,
                'date': str(c.date),
                'created_at': c.created_at.isoformat() if c.created_at else None,
                'title': c.customer_name or 'Card-to-Card',
                'amount': float(c.principal_amount or 0),
                'profit': float(c.profit_made or 0),
                'status': c.settlement_status,
            })
        recent_items.sort(key=lambda x: x.get('created_at') or '', reverse=True)

        return Response({
            'employee': DirectorySerializer(emp, context={'request': request}).data,
            'targets': target_cards,
            'bonuses': AchievementBonusSerializer(bonuses_qs, many=True, context={'request': request}).data,
            'total_earned_bonus': total_bonus,
            'recent_activity': recent_items[:15],
        }, status=status.HTTP_200_OK)


class AchievementBonusViewSet(viewsets.ModelViewSet):
    serializer_class = AchievementBonusSerializer

    def get_queryset(self):
        role, user_branch, username = get_requester_info(self.request)
        qs = AchievementBonus.objects.select_related('employee', 'target').all().order_by('-awarded_at', '-id')
        branch_param = str(self.request.query_params.get('branch') or '').strip()
        emp_param = str(self.request.query_params.get('employee') or '').strip()
        month_param = str(self.request.query_params.get('month') or '').strip()
        if role == 'staff':
            emp = resolve_logged_in_employee(username)
            if not emp:
                return AchievementBonus.objects.none()
            qs = qs.filter(employee=emp)
        elif role == 'team_lead':
            emp = resolve_logged_in_employee(username)
            if emp:
                qs = qs.filter(models.Q(employee=emp) | models.Q(branch__iexact=(emp.branch or user_branch or '')))
            elif user_branch:
                qs = qs.filter(branch__iexact=user_branch)
        else:
            if branch_param and branch_param.upper() != 'ALL':
                qs = qs.filter(branch__iexact=branch_param)
            if emp_param:
                qs = qs.filter(employee_id=emp_param)
        if month_param:
            qs = qs.filter(month=month_param)
        return qs

    def perform_create(self, serializer):
        role, _, username = get_requester_info(self.request)
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can grant achievement bonuses.')
        emp = serializer.validated_data.get('employee')
        branch_val = serializer.validated_data.get('branch') or (emp.branch if emp else 'Vijayawada')
        month_val = serializer.validated_data.get('month') or datetime.date.today().strftime('%Y-%m')
        sync_salary = str(self.request.data.get('sync_to_salary') or '').strip().lower() in ('1', 'true', 'yes')
        obj = serializer.save(
            branch=branch_val,
            month=month_val,
            granted_by=username or 'Administrator',
            status='GRANTED',
        )
        if sync_salary:
            _sync_bonus_into_salary_payout(obj)
        log_audit_event(
            self.request,
            'GRANT_BONUS',
            'AchievementBonus',
            entity_id=obj.id,
            branch=obj.branch,
            summary=f"Granted achievement bonus ₹{obj.bonus_amount} to {emp.name if emp else ''} ({obj.title})",
        )

    def perform_update(self, serializer):
        role, _, _ = get_requester_info(self.request)
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can edit achievement bonuses.')
        serializer.save()

    def perform_destroy(self, instance):
        role, _, _ = get_requester_info(self.request)
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can delete achievement bonuses.')
        instance.delete()

    @action(detail=True, methods=['post'], url_path='sync-to-salary')
    def sync_to_salary(self, request, pk=None):
        role, _, username = get_requester_info(request)
        if role not in ('admin', ''):
            raise PermissionDenied('Only Administrators can link achievement bonuses to salary payouts.')
        bonus_obj = self.get_object()
        if bonus_obj.status == 'PAID':
            return Response(AchievementBonusSerializer(bonus_obj, context={'request': request}).data, status=status.HTTP_200_OK)


        _sync_bonus_into_salary_payout(bonus_obj)
        log_audit_event(
            request,
            'SYNC_BONUS_SALARY',
            'AchievementBonus',
            entity_id=bonus_obj.id,
            branch=bonus_obj.branch,
            summary=f"Linked bonus ₹{bonus_obj.bonus_amount} ({bonus_obj.title}) to {bonus_obj.month} salary payout",
        )
        return Response(AchievementBonusSerializer(bonus_obj, context={'request': request}).data, status=status.HTTP_200_OK)


DEFAULT_BANKS = [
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
]


def ensure_default_banks():
    if BankOption.objects.exists():
        return
    for name in DEFAULT_BANKS:
        BankOption.objects.get_or_create(name=name, defaults={'created_by': 'System'})


class BankOptionViewSet(viewsets.ModelViewSet):
    serializer_class = BankOptionSerializer

    def get_queryset(self):
        ensure_default_banks()
        return BankOption.objects.filter(is_active=True).order_by('name')

    def perform_create(self, serializer):
        role, _, username = get_requester_info(self.request)
        obj = serializer.save(created_by=username or role or 'Staff')
        log_audit_event(self.request, 'CREATE', 'BankOption', entity_id=obj.id, summary=f"Added bank option {obj.name}")


def _workbook_response(filename, sheets):
    wb = openpyxl.Workbook()
    default_ws = wb.active
    for idx, sheet_spec in enumerate(sheets):
        ws = default_ws if idx == 0 else wb.create_sheet()
        ws.title = str(sheet_spec.get('title') or f'Sheet{idx + 1}')[:31]
        headers = sheet_spec.get('headers') or []
        rows = sheet_spec.get('rows') or []
        ws.append(headers)
        for cell in ws[1]:
            cell.font = openpyxl.styles.Font(bold=True)
        for row in rows:
            ws.append(row)
        totals = sheet_spec.get('totals')
        if totals:
            ws.append(totals)
            for cell in ws[ws.max_row]:
                cell.font = openpyxl.styles.Font(bold=True)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    resp = HttpResponse(
        buf.getvalue(),
        content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    resp['Content-Disposition'] = f'attachment; filename="{filename}"'
    return resp


@api_view(['GET'])
def cash_export_excel_view(request):
    req_copy = request._request
    old_get = req_copy.GET
    q_mut = old_get.copy()
    q_mut['wallet_scope'] = 'CASH'
    req_copy.GET = q_mut
    try:
        res = gateway_wallets_view(req_copy)
        data = res.data if hasattr(res, 'data') else {}
    finally:
        req_copy.GET = old_get

    branch_val = str(data.get('branch') or request.query_params.get('branch') or 'All')
    date_param = str(request.query_params.get('date') or '').strip()

    rows = []
    for t in data.get('recent_topups') or []:
        flow_type = 'OUTFLOW' if str(t.get('entry_type') or '').upper() == 'DEDUCT' else 'INFLOW'
        rows.append([
            str(t.get('date') or ''),
            'CASH WALLET ENTRY',
            flow_type,
            str(t.get('created_by') or ''),
            str(t.get('gateway') or 'CASH'),
            str(t.get('note') or ''),
            float(t.get('amount') or 0),
        ])
    for dp in data.get('debt_cash_payments') or []:
        rows.append([
            str(dp.get('payment_date') or ''),
            'DEBT RECOVERY (CASH)',
            'INFLOW',
            str(dp.get('staff_name') or ''),
            str(dp.get('customer_name') or ''),
            str(dp.get('remark') or 'Debt Collected (Cash)'),
            float(dp.get('amount_paid') or 0),
        ])

    tx_qs = Transaction.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    bill_qs = BillingTransaction.objects.exclude(settlement_status__in=['FAILED', 'REFUNDED'])
    c2c_qs = CardToCardPayment.objects.exclude(settlement_status__in=['FAILED', 'REVERSED', 'CHARGEBACK'])
    exp_qs = Expense.objects.filter(status='APPROVED')
    if branch_val and branch_val.lower() != 'all branches':
        tx_qs = tx_qs.filter(branch__iexact=branch_val)
        bill_qs = bill_qs.filter(branch__iexact=branch_val)
        c2c_qs = c2c_qs.filter(branch__iexact=branch_val)
        exp_qs = exp_qs.filter(branch__iexact=branch_val)
    if date_param:
        bill_qs = bill_qs.filter(date=date_param)
        exp_qs = exp_qs.filter(expense_date=date_param)

    for tx in tx_qs:
        p_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []
        for sp in p_splits:
            if not isinstance(sp, dict):
                continue
            sp_dt = str(sp.get('date') or tx.date or '').strip()
            if date_param and sp_dt != date_param:
                continue
            if str(sp.get('gateway') or '').strip().upper() == 'CASH' or str(sp.get('payment_method') or '').strip().upper() == 'CASH':
                rows.append([sp_dt, 'CREDIT SWIPE', 'OUTFLOW', tx.client_name, tx.customer_name, 'Cash Paid to Customer', float(sp.get('amount') or 0)])

    for b in bill_qs:
        c_splits = b.charges_splits if isinstance(b.charges_splits, list) else []
        if c_splits:
            for csp in c_splits:
                if isinstance(csp, dict) and str(csp.get('mode') or '').strip().upper() == 'CASH' and float(csp.get('amount') or 0) > 0:
                    rows.append([str(b.date or ''), 'BILL PAYMENT', 'INFLOW', b.employee_name, b.customer_name, 'Charges Collected (Cash)', float(csp.get('amount') or 0)])
        elif str(b.charges_payment_mode or '').strip().upper() == 'CASH' and float(b.total_customer_charges or 0) > 0:
            rows.append([str(b.date or ''), 'BILL PAYMENT', 'INFLOW', b.employee_name, b.customer_name, 'Charges Collected (Cash)', float(b.total_customer_charges or 0)])
        for sp in (b.bill_splits if isinstance(b.bill_splits, list) else []):
            if isinstance(sp, dict) and str(sp.get('gateway') or '').strip().upper() == 'CASH':
                rows.append([str(sp.get('date') or b.date or ''), 'BILL PAYMENT', 'OUTFLOW', b.employee_name, b.customer_name, 'Bill Paid in Cash', float(sp.get('amount') or 0)])

    for c2c in c2c_qs:
        for sp in (c2c.payout_splits if isinstance(c2c.payout_splits, list) else []):
            if not isinstance(sp, dict):
                continue
            sp_dt = str(sp.get('date') or c2c.date or '').strip()
            if date_param and sp_dt != date_param:
                continue
            if str(sp.get('gateway') or '').strip().upper() == 'CASH' or str(sp.get('payment_method') or '').strip().upper() == 'CASH':
                rows.append([sp_dt, 'CARD TO CARD', 'OUTFLOW', c2c.staff_name, c2c.customer_name, 'C2C Payout in Cash', float(sp.get('amount') or 0)])

    for exp in exp_qs:
        if str(exp.payment_source or 'CASH_DRAWER').strip().upper() == 'CASH_DRAWER':
            rows.append([str(exp.expense_date or ''), 'EXPENSE', 'OUTFLOW', exp.logged_by, exp.category, exp.remark or 'Approved Expense', float(exp.amount or 0)])

    rows.sort(key=lambda r: r[0], reverse=True)
    summary_rows = [
        ['Branch', branch_val],
        ['Added Inflow (INR)', float(data.get('added_inflow') or 0)],
        ['Bill Cash Inflow (INR)', float(data.get('bill_cash_inflow') or 0)],
        ['Debt Cash Inflow (INR)', float(data.get('debt_cash_inflow') or 0)],
        ['Swipe Cash Outflow (INR)', float(data.get('swipe_cash_debit') or 0)],
        ['Bill Cash Outflow (INR)', float(data.get('bill_cash_debit') or 0)],
        ['C2C Cash Outflow (INR)', float(data.get('c2c_cash_debit') or 0)],
        ['Expense Cash Outflow (INR)', float(data.get('expense_cash_debit') or 0)],
        ['Salary Cash Outflow (INR)', float(data.get('salary_cash_debit') or 0)],
        ['Available Cash Balance (INR)', float(data.get('total_balance') or 0)],
    ]
    return _workbook_response(
        f'cash_inflow_ledger_{branch_val.replace(" ", "_")}.xlsx',
        [
            {
                'title': 'Cash Ledger',
                'headers': ['Date', 'Source', 'Flow', 'Staff', 'Customer / Party', 'Detail', 'Amount (INR)'],
                'rows': rows,
                'totals': ['NET CASH BALANCE', '', '', '', '', '', float(data.get('total_balance') or 0)],
            },
            {
                'title': 'Summary',
                'headers': ['Metric', 'Value'],
                'rows': summary_rows,
            },
        ],
    )


@api_view(['GET'])
def qr_export_excel_view(request):
    req_copy = request._request
    old_get = req_copy.GET
    q_mut = old_get.copy()
    q_mut['wallet_scope'] = 'QR'
    req_copy.GET = q_mut
    try:
        res = gateway_wallets_view(req_copy)
        data = res.data if hasattr(res, 'data') else {}
    finally:
        req_copy.GET = old_get

    branch_val = str(data.get('branch') or request.query_params.get('branch') or 'All')
    date_param = str(request.query_params.get('date') or '').strip()

    rows = []
    for t in data.get('recent_topups') or []:
        flow_type = 'OUTFLOW' if str(t.get('entry_type') or '').upper() == 'DEDUCT' else 'INFLOW'
        rows.append([
            str(t.get('date') or ''),
            'MANUAL QR ENTRY',
            flow_type,
            str(t.get('created_by') or ''),
            str(t.get('bank_name') or ''),
            str(t.get('utr_reference') or ''),
            str(t.get('reconciliation_status') or ''),
            str(t.get('note') or ''),
            float(t.get('amount') or 0),
        ])
    for dp in data.get('debt_qr_payments') or []:
        rows.append([
            str(dp.get('payment_date') or ''),
            'DEBT RECOVERY (QR)',
            'INFLOW',
            str(dp.get('staff_name') or ''),
            str(dp.get('qr_account_details') or ''),
            '',
            'MATCHED',
            str(dp.get('customer_name') or ''),
            float(dp.get('amount_paid') or 0),
        ])

    bill_qs = BillingTransaction.objects.exclude(settlement_status__in=['FAILED', 'REFUNDED'])
    if branch_val and branch_val.lower() != 'all branches':
        bill_qs = bill_qs.filter(branch__iexact=branch_val)
    if date_param:
        bill_qs = bill_qs.filter(date=date_param)

    for b in bill_qs:
        c_splits = b.charges_splits if isinstance(b.charges_splits, list) else []
        if c_splits:
            for csp in c_splits:
                if isinstance(csp, dict) and re.sub(r'[^A-Z0-9]', '', str(csp.get('mode') or '').strip().upper()) == 'CENTRALQR' and float(csp.get('amount') or 0) > 0:
                    rows.append([str(b.date or ''), 'BILL PAYMENT', 'INFLOW', b.employee_name, csp.get('qr_account') or b.charges_qr_account, b.receipt_ref, 'MATCHED', f"Charges ({b.customer_name})", float(csp.get('amount') or 0)])
        else:
            mode_clean = re.sub(r'[^A-Z0-9]', '', str(b.charges_payment_mode or '').strip().upper())
            if mode_clean == 'CENTRALQR' and float(b.total_customer_charges or 0) > 0:
                rows.append([str(b.date or ''), 'BILL PAYMENT', 'INFLOW', b.employee_name, b.charges_qr_account, b.receipt_ref, 'MATCHED', f"Charges ({b.customer_name})", float(b.total_customer_charges or 0)])
        for sp in (b.bill_splits if isinstance(b.bill_splits, list) else []):
            if isinstance(sp, dict) and re.sub(r'[^A-Z0-9]', '', str(sp.get('gateway') or '').strip().upper()) == 'CENTRALQR':
                rows.append([str(sp.get('date') or b.date or ''), 'BILL PAYMENT', 'OUTFLOW', b.employee_name, '', '', 'MATCHED', f"Bill Paid ({b.customer_name})", float(sp.get('amount') or 0)])

    rows.sort(key=lambda r: r[0], reverse=True)
    summary_rows = [
        ['Branch', branch_val],
        ['Added QR Inflow (INR)', float(data.get('added_inflow') or 0)],
        ['Bill QR Inflow (INR)', float(data.get('bill_qr_inflow') or 0)],
        ['Debt QR Inflow (INR)', float(data.get('debt_qr_inflow') or 0)],
        ['Swipe QR Outflow (INR)', float(data.get('swipe_qr_debit') or 0)],
        ['Bill QR Outflow (INR)', float(data.get('bill_qr_debit') or 0)],
        ['C2C QR Outflow (INR)', float(data.get('c2c_qr_debit') or 0)],
        ['Expense QR Outflow (INR)', float(data.get('expense_qr_debit') or 0)],
        ['Salary QR Outflow (INR)', float(data.get('salary_qr_debit') or 0)],
        ['Available Central QR Balance (INR)', float(data.get('total_balance') or 0)],
    ]
    return _workbook_response(
        f'central_qr_ledger_{branch_val.replace(" ", "_")}.xlsx',
        [
            {
                'title': 'Central QR Ledger',
                'headers': ['Date', 'Source', 'Flow', 'Staff', 'QR Account', 'UTR / Ref', 'Reconciliation', 'Detail', 'Amount (INR)'],
                'rows': rows,
                'totals': ['NET CENTRAL QR BALANCE', '', '', '', '', '', '', '', float(data.get('total_balance') or 0)],
            },
            {
                'title': 'Summary',
                'headers': ['Metric', 'Value'],
                'rows': summary_rows,
            },
        ],
    )


@api_view(['GET'])
def debts_export_excel_view(request):
    res = debts_summary_view(request._request)
    data = res.data if hasattr(res, 'data') else {}
    branch_val = str(data.get('branch') or request.query_params.get('branch') or 'All')
    cust_rows = []
    for c in data.get('customers') or []:
        cust_rows.append([
            str(c.get('customer_name') or ''),
            str(c.get('customer_phone') or ''),
            ', '.join(c.get('cards') or []),
            ', '.join(c.get('staff_names') or []),
            str(c.get('latest_date') or ''),
            float(c.get('total_charged') or 0),
            float(c.get('total_paid') or 0),
            float(c.get('pending_amount') or 0),
        ])
    pay_rows = []
    for p in data.get('recent_payments') or []:
        pay_rows.append([
            str(p.get('payment_date') or ''),
            str(p.get('customer_name') or ''),
            str(p.get('customer_phone') or ''),
            str(p.get('staff_name') or ''),
            str(p.get('payment_mode') or ''),
            str(p.get('qr_account_details') or ''),
            str(p.get('remark') or ''),
            float(p.get('amount_paid') or 0),
        ])
    return _workbook_response(
        f'debts_ledger_{branch_val.replace(" ", "_")}.xlsx',
        [
            {
                'title': 'Customer Debts',
                'headers': ['Customer Name', 'Phone', 'Cards', 'Staff', 'Latest Date', 'Total Charged (INR)', 'Total Collected (INR)', 'Pending Balance (INR)'],
                'rows': cust_rows,
                'totals': [
                    'TOTALS',
                    '',
                    '',
                    '',
                    '',
                    float(data.get('total_charged') or 0),
                    float(data.get('total_paid') or 0),
                    float(data.get('total_pending') or 0),
                ],
            },
            {
                'title': 'Debt Collections',
                'headers': ['Payment Date', 'Customer Name', 'Phone', 'Staff', 'Mode', 'QR Account', 'Remark', 'Amount Paid (INR)'],
                'rows': pay_rows,
            },
        ],
    )






