from decimal import Decimal, InvalidOperation
from django.db import migrations


def _to_dec(val):
    if val is None or val == '':
        return Decimal('0.00')
    try:
        return Decimal(str(val).strip())
    except (InvalidOperation, ValueError, TypeError):
        return Decimal('0.00')


def _resolve_from_platform_charges(PlatformCharge, gw_name, sub_name, pm_name, principal):
    gw_clean = str(gw_name or '').strip()
    sub_clean = str(sub_name or '').strip().lower()
    pm_clean = str(pm_name or '').strip().upper()
    principal_dec = _to_dec(principal)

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
                our_rate = _to_dec(sub.get('charge_percent')).quantize(Decimal('0.01'))
                break

    non_imps_methods = {'NEFT', 'RTGS', 'UPI', 'CASH'}
    if pm_clean in non_imps_methods and pc.name.strip().upper() != pm_clean:
        gateway_fee = Decimal('0.00')
    else:
        val = _to_dec(pc.charge_value)
        if pc.charge_type == 'percent':
            gateway_fee = (principal_dec * (val / Decimal('100'))).quantize(Decimal('0.01'))
        else:
            gateway_fee = val.quantize(Decimal('0.01'))

    return our_rate, gateway_fee


def sync_previous_swipe_and_c2c_wallet_profits(apps, schema_editor):
    Transaction = apps.get_model('ledger_api', 'Transaction')
    CardToCardPayment = apps.get_model('ledger_api', 'CardToCardPayment')
    PlatformCharge = apps.get_model('ledger_api', 'PlatformCharge')

    # 1. All previous Credit Swipe transactions:
    #    Ensure wallet credit - customer payout == transaction profit in its respective gateway wallet.
    for tx in Transaction.objects.all():
        amount = _to_dec(tx.amount)
        rate = _to_dec(tx.rate)
        orig_rate = _to_dec(tx.original_charges)
        pfee = _to_dec(tx.platform_charge)
        stored_profit = _to_dec(tx.profit_made)
        src_dec = _to_dec(tx.source_id)

        if src_dec > Decimal('0.00'):
            cust_amt = src_dec.quantize(Decimal('0.01'))
        elif amount > Decimal('0.00'):
            cust_amt = max(
                Decimal('0.00'),
                (amount - (amount * (rate / Decimal('100')))).quantize(Decimal('0.01')),
            )
            if not (tx.source_id or '').strip():
                tx.source_id = str(cust_amt)
        else:
            cust_amt = Decimal('0.00')

        raw_swipes = tx.swipe_splits if isinstance(tx.swipe_splits, list) else []
        if raw_swipes:
            updated_swipes = []
            settled_sum = Decimal('0.00')
            for sw in raw_swipes:
                if not isinstance(sw, dict):
                    continue
                sw_copy = dict(sw)
                sp_amt = _to_dec(sw_copy.get('amount'))
                sp_profit = _to_dec(sw_copy.get('profit')) if sw_copy.get('profit') is not None else None
                sp_orig = _to_dec(sw_copy.get('orig_rate')) if sw_copy.get('orig_rate') is not None else None
                sp_pg = _to_dec(sw_copy.get('pg_charges'))

                if sp_profit is not None and sp_amt > Decimal('0.00') and rate > Decimal('0.00'):
                    sp_cust = (sp_amt - (sp_amt * (rate / Decimal('100')))).quantize(Decimal('0.01'))
                    sp_settled = max(Decimal('0.00'), (sp_cust + sp_profit).quantize(Decimal('0.01')))
                elif sp_orig is not None and sp_amt > Decimal('0.00'):
                    sp_settled = max(
                        Decimal('0.00'),
                        (sp_amt - (sp_amt * (sp_orig / Decimal('100'))) - sp_pg).quantize(Decimal('0.01')),
                    )
                elif _to_dec(sw_copy.get('settled_amount')) > Decimal('0.00'):
                    sp_settled = _to_dec(sw_copy.get('settled_amount')).quantize(Decimal('0.01'))
                elif sp_amt > Decimal('0.00'):
                    r_orig, r_fee = _resolve_from_platform_charges(
                        PlatformCharge,
                        sw_copy.get('gateway') or tx.payment_mode,
                        sw_copy.get('sub_gateway') or tx.sub_gateway,
                        tx.payout_dest,
                        sp_amt,
                    )
                    if r_orig > Decimal('0.00') or r_fee > Decimal('0.00'):
                        sp_settled = max(
                            Decimal('0.00'),
                            (sp_amt - (sp_amt * (r_orig / Decimal('100'))) - r_fee).quantize(Decimal('0.01')),
                        )
                    else:
                        sp_settled = max(
                            Decimal('0.00'),
                            (sp_amt - (sp_amt * (orig_rate / Decimal('100'))) - sp_pg).quantize(Decimal('0.01')),
                        )
                else:
                    sp_settled = Decimal('0.00')

                sw_copy['settled_amount'] = float(sp_settled)
                settled_sum += sp_settled
                updated_swipes.append(sw_copy)

            tx.swipe_splits = updated_swipes
            tx.settled_wallet_amount = settled_sum.quantize(Decimal('0.01'))
        else:
            if stored_profit != Decimal('0.00'):
                effective_profit = stored_profit.quantize(Decimal('0.01'))
            elif amount > Decimal('0.00') and (orig_rate > Decimal('0.00') or pfee > Decimal('0.00')):
                effective_profit = (
                    (amount * ((rate - orig_rate) / Decimal('100'))) - pfee
                ).quantize(Decimal('0.01'))
            elif amount > Decimal('0.00') and rate > Decimal('0.00'):
                r_orig, r_fee = _resolve_from_platform_charges(
                    PlatformCharge, tx.payment_mode, tx.sub_gateway, tx.payout_dest, amount
                )
                if r_orig > Decimal('0.00') or r_fee > Decimal('0.00'):
                    effective_profit = (
                        (amount * ((rate - r_orig) / Decimal('100'))) - r_fee
                    ).quantize(Decimal('0.01'))
                    tx.original_charges = r_orig
                    tx.platform_charge = r_fee
                    tx.profit_made = effective_profit
                else:
                    effective_profit = Decimal('0.00')
            else:
                effective_profit = Decimal('0.00')

            if cust_amt > Decimal('0.00'):
                tx.settled_wallet_amount = max(
                    Decimal('0.00'),
                    (cust_amt + effective_profit).quantize(Decimal('0.01')),
                )
            else:
                tx.settled_wallet_amount = max(
                    Decimal('0.00'),
                    effective_profit.quantize(Decimal('0.01')),
                )

        tx.wallet_settled = True

        raw_payouts = tx.payout_splits if isinstance(tx.payout_splits, list) else []
        if not raw_payouts and _to_dec(tx.total_customer_paid) == Decimal('0.00') and cust_amt > Decimal('0.00'):
            default_gw = (
                raw_swipes[0].get('gateway')
                if raw_swipes and isinstance(raw_swipes[0], dict) and raw_swipes[0].get('gateway')
                else (tx.payment_mode or tx.transaction_type or 'OTHER')
            )
            gw = str(default_gw or 'OTHER').strip().upper() or 'OTHER'
            pm = str(tx.payout_dest or 'IMPS').strip().upper() or 'IMPS'
            tx.payout_splits = [{
                'gateway': gw,
                'payment_method': pm,
                'amount': float(cust_amt),
                'date': tx.date.isoformat() if tx.date else '',
                'added_by': str(tx.client_name or '').strip() or 'Backfill',
            }]
            tx.total_customer_paid = cust_amt
            tx.pending_customer_payout = Decimal('0.00')

        tx.save(update_fields=[
            'source_id',
            'original_charges',
            'platform_charge',
            'profit_made',
            'swipe_splits',
            'wallet_settled',
            'settled_wallet_amount',
            'payout_splits',
            'total_customer_paid',
            'pending_customer_payout',
        ])

    # 2. All previous Card-to-Card transactions:
    #    Ensure wallet credit - customer payout == transaction profit in its respective gateway wallet.
    for c2c in CardToCardPayment.objects.all():
        principal = _to_dec(c2c.principal_amount)
        cust_r = _to_dec(c2c.customer_charge_rate)
        our_r = _to_dec(c2c.our_charge_rate)
        pfee = _to_dec(c2c.platform_charge)
        stored_profit = _to_dec(c2c.profit_made)

        cust_amt = _to_dec(c2c.customer_payout_amount)
        if cust_amt <= Decimal('0.00') and principal > Decimal('0.00'):
            cust_amt = max(
                Decimal('0.00'),
                (principal - (principal * (cust_r / Decimal('100')))).quantize(Decimal('0.01')),
            )
            c2c.customer_payout_amount = cust_amt

        if stored_profit != Decimal('0.00'):
            effective_profit = stored_profit.quantize(Decimal('0.01'))
        elif principal > Decimal('0.00') and (our_r > Decimal('0.00') or pfee > Decimal('0.00')):
            effective_profit = (
                (principal * ((cust_r - our_r) / Decimal('100'))) - pfee
            ).quantize(Decimal('0.01'))
        elif principal > Decimal('0.00') and cust_r > Decimal('0.00'):
            r_orig, r_fee = _resolve_from_platform_charges(
                PlatformCharge, c2c.gateway, c2c.sub_gateway, c2c.payment_method, principal
            )
            if r_orig > Decimal('0.00') or r_fee > Decimal('0.00'):
                effective_profit = (
                    (principal * ((cust_r - r_orig) / Decimal('100'))) - r_fee
                ).quantize(Decimal('0.01'))
                c2c.our_charge_rate = r_orig
                c2c.platform_charge = r_fee
                c2c.profit_made = effective_profit
            else:
                effective_profit = Decimal('0.00')
        else:
            effective_profit = Decimal('0.00')

        if cust_amt > Decimal('0.00'):
            c2c.settled_wallet_amount = max(
                Decimal('0.00'),
                (cust_amt + effective_profit).quantize(Decimal('0.01')),
            )
        else:
            c2c.settled_wallet_amount = max(
                Decimal('0.00'),
                effective_profit.quantize(Decimal('0.01')),
            )
        c2c.wallet_settled = True

        pay_gw = str(c2c.payout_gateway or c2c.gateway or '').strip().upper()
        c2c.payout_gateway = pay_gw

        raw_payouts = c2c.payout_splits if isinstance(c2c.payout_splits, list) else []
        if not raw_payouts and _to_dec(c2c.total_customer_paid) == Decimal('0.00') and cust_amt > Decimal('0.00'):
            pm = str(c2c.payment_method or 'IMPS').strip().upper() or 'IMPS'
            c2c.payout_splits = [{
                'gateway': pay_gw or 'OTHER',
                'payment_method': pm,
                'amount': float(cust_amt),
                'date': c2c.date.isoformat() if c2c.date else '',
                'added_by': str(c2c.staff_name or '').strip() or 'Backfill',
            }]
            c2c.total_customer_paid = cust_amt
            c2c.pending_customer_payout = Decimal('0.00')

        c2c.save(update_fields=[
            'customer_payout_amount',
            'our_charge_rate',
            'platform_charge',
            'profit_made',
            'settled_wallet_amount',
            'wallet_settled',
            'payout_gateway',
            'payout_splits',
            'total_customer_paid',
            'pending_customer_payout',
        ])


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0024_backfill_existing_billing_wallets'),
    ]

    operations = [
        migrations.RunPython(sync_previous_swipe_and_c2c_wallet_profits, migrations.RunPython.noop),
    ]
