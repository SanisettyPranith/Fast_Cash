from decimal import Decimal, InvalidOperation
from django.db import migrations


def _to_dec(val):
    if val is None or val == '':
        return Decimal('0.00')
    try:
        return Decimal(str(val).strip())
    except (InvalidOperation, ValueError, TypeError):
        return Decimal('0.00')


def backfill_existing_billing_wallets(apps, schema_editor):
    BillingTransaction = apps.get_model('ledger_api', 'BillingTransaction')
    PlatformCharge = apps.get_model('ledger_api', 'PlatformCharge')

    charges_by_name = {}
    for pc in PlatformCharge.objects.all():
        charges_by_name[str(pc.name or '').strip().upper()] = pc

    def _resolve_pg_from_catalog(gw_name, sub_name, pm_name, amt):
        gw_u = str(gw_name or '').strip().upper()
        sub_u = str(sub_name or '').strip().upper()
        pm_u = str(pm_name or '').strip().upper()
        pc = charges_by_name.get(gw_u)
        if not pc:
            return None, Decimal('0.00')
        our_r = Decimal('0.00')
        subs = pc.sub_gateways if isinstance(pc.sub_gateways, list) else []
        if subs:
            chosen = next((s for s in subs if str(s.get('name') or '').strip().upper() == sub_u), None)
            if not chosen and sub_u == '':
                chosen = subs[0]
            if chosen:
                our_r = _to_dec(chosen.get('charge_percent'))
        fee = Decimal('0.00')
        if pm_u not in ('NEFT', 'RTGS', 'UPI', 'CASH') or gw_u == pm_u:
            val = _to_dec(pc.charge_value)
            fee = (amt * (val / Decimal('100'))).quantize(Decimal('0.01')) if pc.charge_type == 'percent' else val.quantize(Decimal('0.01'))
        return our_r, fee

    for bill in BillingTransaction.objects.all():
        changed = False
        b_splits = list(bill.bill_splits) if isinstance(bill.bill_splits, list) else []
        sw_splits = list(bill.swipe_splits) if isinstance(bill.swipe_splits, list) else []

        total_paid = _to_dec(bill.total_paid_amount)
        if not b_splits and total_paid > Decimal('0.00'):
            default_pay_gw = str(bill.mode_of_pay or '').strip().upper()
            if not default_pay_gw and sw_splits and isinstance(sw_splits[0], dict):
                default_pay_gw = str(sw_splits[0].get('gateway') or '').strip().upper()
            if not default_pay_gw:
                default_pay_gw = 'CENTRAL QR'
            b_splits = [{
                'id': 1,
                'tranche_number': 1,
                'amount': float(total_paid.quantize(Decimal('0.01'))),
                'gateway': default_pay_gw,
                'date': bill.date.isoformat() if bill.date else '',
            }]
            bill.bill_splits = b_splits
            changed = True

        total_swipe = _to_dec(bill.total_swipe_amount)
        bill_our_r = _to_dec(bill.our_rate)
        bill_pg_total = _to_dec(bill.total_pg_charges)
        bill_cust_total = _to_dec(bill.total_customer_charges)
        bill_profit_total = _to_dec(bill.total_profit)

        if sw_splits:
            updated_swipes = []
            for sw in sw_splits:
                if not isinstance(sw, dict):
                    continue
                sw_copy = dict(sw)
                sw_amt = _to_dec(sw_copy.get('amount'))
                if sw_amt > Decimal('0.00'):
                    if sw_copy.get('orig_rate') is None and sw_copy.get('our_rate') is not None:
                        sw_copy['orig_rate'] = float(_to_dec(sw_copy.get('our_rate')))
                        changed = True

                    has_orig = sw_copy.get('orig_rate') is not None
                    has_pg = sw_copy.get('pg_charges') is not None
                    has_cust = sw_copy.get('cust_rate') is not None or sw_copy.get('cust_charge') is not None or sw_copy.get('customer_rate') is not None

                    if has_pg:
                        pg_c = _to_dec(sw_copy.get('pg_charges'))
                    elif has_orig:
                        orig_r = _to_dec(sw_copy.get('orig_rate'))
                        _, flat_fee = _resolve_pg_from_catalog(
                            sw_copy.get('gateway') or bill.mode_of_pay,
                            sw_copy.get('sub_gateway'),
                            sw_copy.get('payment_method'),
                            sw_amt,
                        )
                        pg_c = ((sw_amt * (orig_r / Decimal('100'))) + flat_fee).quantize(Decimal('0.01'))
                        sw_copy['pg_charges'] = float(pg_c)
                        changed = True
                    elif has_cust and sw_copy.get('profit') is not None:
                        cust_r = _to_dec(sw_copy.get('cust_rate') if sw_copy.get('cust_rate') is not None else sw_copy.get('customer_rate'))
                        cust_c = _to_dec(sw_copy.get('cust_charge')) if sw_copy.get('cust_charge') is not None else (sw_amt * (cust_r / Decimal('100'))).quantize(Decimal('0.01'))
                        pg_c = max(Decimal('0.00'), (cust_c - _to_dec(sw_copy.get('profit'))).quantize(Decimal('0.01')))
                        sw_copy['pg_charges'] = float(pg_c)
                        sw_copy['orig_rate'] = float(((pg_c / sw_amt) * Decimal('100')).quantize(Decimal('0.01')))
                        changed = True
                    else:
                        cat_r, cat_fee = _resolve_pg_from_catalog(
                            sw_copy.get('gateway') or bill.mode_of_pay,
                            sw_copy.get('sub_gateway'),
                            sw_copy.get('payment_method'),
                            sw_amt,
                        )
                        if cat_r is not None:
                            pg_c = ((sw_amt * (cat_r / Decimal('100'))) + cat_fee).quantize(Decimal('0.01'))
                            sw_copy['orig_rate'] = float(cat_r)
                            sw_copy['pg_charges'] = float(pg_c)
                            changed = True
                        elif bill_pg_total > Decimal('0.00') or bill_our_r > Decimal('0.00'):
                            pg_c = bill_pg_total if bill_pg_total > Decimal('0.00') else (sw_amt * (bill_our_r / Decimal('100'))).quantize(Decimal('0.01'))
                            sw_copy['orig_rate'] = float(bill_our_r if bill_our_r > 0 else ((pg_c / sw_amt) * Decimal('100')).quantize(Decimal('0.01')))
                            sw_copy['pg_charges'] = float(pg_c)
                            changed = True
                        else:
                            pg_c = None

                    if pg_c is not None:
                        settled_amt = max(Decimal('0.00'), (sw_amt - pg_c).quantize(Decimal('0.01')))
                        if sw_copy.get('settled_amount') != float(settled_amt):
                            sw_copy['settled_amount'] = float(settled_amt)
                            changed = True
                updated_swipes.append(sw_copy)
            if changed:
                bill.swipe_splits = updated_swipes
        elif total_swipe > Decimal('0.00'):
            gw = str(bill.mode_of_pay or (b_splits[0].get('gateway') if b_splits else '') or 'BANKPAY').strip().upper()
            if bill_pg_total > Decimal('0.00'):
                pg_c = bill_pg_total
            elif bill_our_r > Decimal('0.00'):
                pg_c = (total_swipe * (bill_our_r / Decimal('100'))).quantize(Decimal('0.01'))
            elif bill_cust_total > Decimal('0.00') and bill_profit_total != Decimal('0.00'):
                pg_c = max(Decimal('0.00'), (bill_cust_total - bill_profit_total).quantize(Decimal('0.01')))
            else:
                cat_r, cat_fee = _resolve_pg_from_catalog(gw, '', 'IMPS', total_swipe)
                pg_c = ((total_swipe * ((cat_r or Decimal('0.00')) / Decimal('100'))) + cat_fee).quantize(Decimal('0.01')) if cat_r is not None else Decimal('0.00')
            settled_amt = max(Decimal('0.00'), (total_swipe - pg_c).quantize(Decimal('0.01')))
            orig_r_eff = bill_our_r if bill_our_r > Decimal('0.00') else (((pg_c / total_swipe) * Decimal('100')).quantize(Decimal('0.01')) if total_swipe > 0 else Decimal('0.00'))
            bill.swipe_splits = [{
                'id': 1,
                'gateway': gw,
                'amount': float(total_swipe.quantize(Decimal('0.01'))),
                'cust_rate': float(_to_dec(bill.customer_rate)),
                'orig_rate': float(orig_r_eff),
                'pg_charges': float(pg_c.quantize(Decimal('0.01'))),
                'settled_amount': float(settled_amt),
                'profit': float(bill_profit_total.quantize(Decimal('0.01'))),
            }]
            changed = True

        if changed:
            bill.save(update_fields=['bill_splits', 'swipe_splits'])


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0023_backfill_existing_swipe_and_c2c_wallets'),
    ]

    operations = [
        migrations.RunPython(backfill_existing_billing_wallets, migrations.RunPython.noop),
    ]
