import datetime
import io
import csv
import re
from decimal import Decimal
import openpyxl
from rest_framework import viewsets, status
from rest_framework.decorators import api_view, action
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied
from django.db import models
from django.utils import timezone
from .models import Transaction, Directory, PlatformCharge, BillingTransaction, BillingApprovalRequest
from .serializers import (
    TransactionSerializer,
    DirectorySerializer,
    PlatformChargeSerializer,
    BillingTransactionSerializer,
    BillingApprovalRequestSerializer,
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

def get_requester_info(request):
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

def resolve_gateway_charges(gateway_name, sub_gateway_name='', payment_method='', principal=Decimal('0.00')):
    """
    Look up Our Charge (%) from the selected Gateway + Sub-Gateway and
    IMPS/Platform fee from the Gateway configuration.
    """
    gw_clean = (gateway_name or '').strip()
    sub_clean = (sub_gateway_name or '').strip().lower()
    pm_clean = (payment_method or '').strip().upper()
    principal_dec = Decimal(str(principal or 0))

    our_rate = Decimal('0.00')
    gateway_fee = Decimal('0.00')

    if not gw_clean:
        return our_rate, gateway_fee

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

        cust_amt = (amount - (amount * (rate / Decimal('100')))).quantize(Decimal('0.01'))
        if not validated_data.get('source_id'):
            validated_data['source_id'] = str(cust_amt)

        is_restricted = role in ('staff', 'team_lead')
        explicit_orig = validated_data.get('original_charges')
        if is_restricted or explicit_orig is None:
            our_rate, gateway_fee = resolve_gateway_charges(
                gateway_name, sub_gateway_name, payment_method, amount
            )
            gross_profit = amount * ((rate - our_rate) / Decimal('100'))
            net_profit = (gross_profit - gateway_fee).quantize(Decimal('0.01'))
            validated_data['original_charges'] = our_rate
            validated_data['platform_charge'] = gateway_fee
            validated_data['profit_made'] = net_profit
        return validated_data

    def perform_create(self, serializer):
        role, _, _ = get_requester_info(self.request)
        enriched = self._enrich_transaction_data(dict(serializer.validated_data), role)
        serializer.save(**enriched)

    def perform_update(self, serializer):
        role, _, _ = get_requester_info(self.request)
        instance = serializer.instance
        merged = {
            'amount': serializer.validated_data.get('amount', instance.amount),
            'rate': serializer.validated_data.get('rate', instance.rate),
            'payment_mode': serializer.validated_data.get('payment_mode', instance.payment_mode),
            'sub_gateway': serializer.validated_data.get('sub_gateway', instance.sub_gateway),
            'payout_dest': serializer.validated_data.get('payout_dest', instance.payout_dest),
            'source_id': serializer.validated_data.get('source_id', instance.source_id),
            'original_charges': serializer.validated_data.get('original_charges', instance.original_charges),
        }
        if role in ('staff', 'team_lead'):
            enriched = self._enrich_transaction_data(merged, role)
            serializer.save(**enriched)
        else:
            serializer.save()

    def get_queryset(self):
        queryset = Transaction.objects.all().order_by('-date', '-id')
        role, user_branch, _ = get_requester_info(self.request)

        # Scoping for Staff & Team Lead: Today only
        if role in ['staff', 'team_lead']:
            queryset = queryset.filter(date=datetime.date.today())
            if role == 'staff':
                assigned_branch = user_branch or self.request.query_params.get('branch')
                if assigned_branch:
                    queryset = queryset.filter(branch__iexact=assigned_branch)
            else:
                branch = self.request.query_params.get('branch')
                if branch:
                    queryset = queryset.filter(branch__iexact=branch)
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

    def get_queryset(self):
        try:
            ensure_default_platform_charges()
        except Exception:
            pass
        return PlatformCharge.objects.all().order_by('name')

    @action(detail=False, methods=['post'], url_path='restore-defaults')
    def restore_defaults(self, request):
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

            if is_restricted or item.get('orig_rate') is None or item.get('profit') is None:
                our_rate, gateway_fee = resolve_gateway_charges(
                    gateway_name, sub_gateway_name, payment_method, amt
                )
                orig_r = our_rate if (is_restricted or item.get('orig_rate') is None) else Decimal(str(item.get('orig_rate') or 0))
                pg_chrg = (amt * (orig_r / Decimal('100')) + gateway_fee).quantize(Decimal('0.01'))
                profit = (amt * ((cust_r - orig_r) / Decimal('100')) - gateway_fee).quantize(Decimal('0.01'))
                item['orig_rate'] = float(orig_r)
                item['pg_charges'] = float(pg_chrg)
                item['profit'] = float(profit)
            enriched.append(item)
        return enriched

    def perform_create(self, serializer):
        role, user_branch, _ = get_requester_info(self.request)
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

        swipes = serializer.validated_data.get('swipe_splits')
        if swipes is not None:
            serializer.save(swipe_splits=self._enrich_swipe_splits(swipes, role))
        else:
            serializer.save()

    def perform_update(self, serializer):
        role, _, _ = get_requester_info(self.request)
        swipes = serializer.validated_data.get('swipe_splits')
        if swipes is not None:
            serializer.save(swipe_splits=self._enrich_swipe_splits(swipes, role))
        else:
            serializer.save()

    def get_queryset(self):
        queryset = BillingTransaction.objects.all().order_by('-date', '-id')
        role, user_branch, _ = get_requester_info(self.request)

        # Scoping for Staff & Team Lead: Today only
        if role in ['staff', 'team_lead']:
            queryset = queryset.filter(date=datetime.date.today())
            if role == 'staff':
                assigned_branch = user_branch or self.request.query_params.get('branch')
                if assigned_branch:
                    queryset = queryset.filter(branch__iexact=assigned_branch)
            else:
                branch = self.request.query_params.get('branch')
                if branch:
                    queryset = queryset.filter(branch__iexact=branch)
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
                total_profit = parse_decimal_safe(norm.get('total_profit'))
                if not swipe_splits and total_swipe > 0:
                    swipe_splits = [{
                        'swipe_number': 1,
                        'amount': float(total_swipe),
                        'gateway': 'BANK PAY',
                        'profit': float(total_profit),
                        'customer_rate': 0.0,
                        'our_rate': 0.0,
                        'pg_charges': 0.0,
                    }]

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
            'customer_name': '',
            'customer_phone': '',
            'cc_bank': '',
            'card_type': '',
            'cc_variant': '',
            'cc_last_4': '',
        })

    # Search BillingTransaction
    billing_q = models.Q()
    if len(phone_digits) >= 10:
        phone_key = phone_digits[-10:]
        billing_q |= models.Q(customer_phone__icontains=phone_key)
    elif phone_digits:
        billing_q |= models.Q(customer_phone__icontains=phone_digits)

    if len(last_4_digits) >= 4:
        billing_q |= models.Q(cc_last_4__iexact=last_4_digits[-4:])

    bills_qs = BillingTransaction.objects.filter(billing_q).order_by('-date', '-id')
    previous_bills_count = bills_qs.count()
    latest_bill = bills_qs.first()

    # Search Transaction (Card Swipes)
    swipe_q = models.Q()
    if len(phone_digits) >= 10:
        phone_key = phone_digits[-10:]
        swipe_q |= (
            models.Q(source_id__icontains=phone_key) |
            models.Q(payout_dest__icontains=phone_key) |
            models.Q(title__icontains=phone_key)
        )
    if len(last_4_digits) >= 4:
        swipe_q |= models.Q(last_4_digits__iexact=last_4_digits[-4:])

    swipes_qs = Transaction.objects.filter(swipe_q).order_by('-date', '-id')
    previous_swipes_count = swipes_qs.count()
    latest_swipe = swipes_qs.first()

    # Determine best details from bill or swipe
    customer_name = ''
    customer_phone = phone
    cc_bank = ''
    card_type = ''
    cc_variant = ''
    cc_last_4 = last_4

    if latest_bill:
        customer_name = latest_bill.customer_name or customer_name
        customer_phone = latest_bill.customer_phone or customer_phone
        cc_bank = latest_bill.cc_bank or cc_bank
        card_type = latest_bill.card_type or card_type
        cc_variant = latest_bill.cc_variant or cc_variant
        cc_last_4 = latest_bill.cc_last_4 or cc_last_4

    if latest_swipe:
        if not customer_name:
            customer_name = latest_swipe.customer_name or latest_swipe.client_name or ''
        if not customer_phone:
            import re
            m = re.search(r'\b\d{10}\b', f"{latest_swipe.title} {latest_swipe.payout_dest} {latest_swipe.source_id}")
            if m:
                customer_phone = m.group(0)
        if not cc_bank:
            cc_bank = latest_swipe.bank_issuer or ''
        if not card_type:
            card_type = latest_swipe.network or ''
        if not cc_variant:
            cc_variant = latest_swipe.card_variant or ''
        if not cc_last_4:
            cc_last_4 = latest_swipe.last_4_digits or ''

    found = bool(previous_bills_count > 0 or previous_swipes_count > 0 or customer_name)

    # Check today's approval request status for this customer
    approval_q = models.Q()
    if len(phone_digits) >= 10:
        approval_q |= models.Q(customer_phone__icontains=phone_digits[-10:])
    elif phone_digits:
        approval_q |= models.Q(customer_phone__icontains=phone_digits)
    if len(last_4_digits) >= 4:
        approval_q |= models.Q(cc_last_4__iexact=last_4_digits[-4:])

    latest_approval = None
    if approval_q:
        app_qs = BillingApprovalRequest.objects.filter(date=datetime.date.today()).filter(approval_q)
        branch_param = (request.query_params.get('branch') or '').strip()
        if branch_param:
            app_qs = app_qs.filter(branch__iexact=branch_param)
        latest_approval = app_qs.order_by('-id').first()

    return Response({
        'found': found,
        'previous_bills_count': previous_bills_count,
        'previous_swipes_count': previous_swipes_count,
        'customer_name': customer_name,
        'customer_phone': customer_phone,
        'cc_bank': cc_bank,
        'card_type': card_type,
        'cc_variant': cc_variant,
        'cc_last_4': cc_last_4,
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
            return Response({
                'authenticated': True,
                'role': 'admin',
                'username': 'admin',
                'name': admin_rec.name if admin_rec else 'Administrator',
                'branch': admin_rec.branch if admin_rec else 'Vijayawada',
                'category': 'Admin',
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
            })
        return Response({
            'authenticated': True,
            'role': 'team_lead',
            'username': 'teamlead',
            'name': 'Team Lead',
            'branch': 'Vijayawada',
            'category': 'Team Lead',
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
            'role': assigned_role,
            'username': staff.username or staff.name,
            'name': staff.name,
            'branch': staff.branch or 'Vijayawada',
            'email': staff.email,
            'phone': staff.phone,
            'is_active': staff.is_active,
            'category': staff.category or ('Team Lead' if is_lead else 'Staff'),
        })

    return Response({
        'detail': 'Invalid credentials. Only registered staff and team leads created by Admin can log in.'
    }, status=status.HTTP_401_UNAUTHORIZED)

@api_view(['GET', 'POST', 'PATCH'])
def admin_password_view(request):
    """
    Allows Admin to inspect and update their master login password.
    """
    admin_rec = Directory.objects.filter(
        models.Q(username__iexact='admin') | models.Q(category__iexact='Admin')
    ).first()

    if request.method == 'GET':
        current_pwd = admin_rec.password if admin_rec else 'admin123'
        return Response({
            'username': 'admin',
            'password': current_pwd,
            'is_customized': bool(admin_rec),
            'name': admin_rec.name if admin_rec else 'Administrator',
        })

    new_password = str(request.data.get('new_password') or request.data.get('password') or '').strip()
    if not new_password:
        return Response({'detail': 'New password cannot be empty.'}, status=status.HTTP_400_BAD_REQUEST)

    if not admin_rec:
        admin_rec = Directory.objects.create(
            name='Administrator',
            username='admin',
            password=new_password,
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
        'detail': 'Admin master password updated successfully.',
        'username': 'admin',
        'password': admin_rec.password,
    })
