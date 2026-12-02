import datetime
from decimal import Decimal, InvalidOperation
from django.db import migrations


def _to_dec(val):
    if val is None or val == '':
        return Decimal('0.00')
    try:
        return Decimal(str(val).strip())
    except (InvalidOperation, ValueError, TypeError):
        return Decimal('0.00')


def backfill_existing_swipe_and_c2c_wallets(apps, schema_editor):
    Transaction = apps.get_model('ledger_api', 'Transaction')
    CardToCardPayment = apps.get_model('ledger_api', 'CardToCardPayment')
    cutoff_date = datetime.date(2026, 12, 2)

    # 1. Existing Credit Swipe transactions (NOT BillingTransaction):
    #    Credit (principal - our% - fee) to swipe gateway wallet AND deduct customer payout
    #    from payout wallet so net remaining balance = (98k - 97k = 1k).
    for tx in Transaction.objects.all():
        raw_payouts = tx.payout_splits if isinstance(tx.payout_splits, list) else []
        has_payouts = len(raw_payouts) > 0
        total_paid = _to_dec(tx.total_customer_paid)
        is_historical_unpaid = (not has_payouts and total_paid == Decimal('0.00')) and (
            (not tx.wallet_settled) or (tx.date is not None and tx.date < cutoff_date)
        )
        if tx.wallet_settled and not is_historical_unpaid:
            continue

        amount = _to_dec(tx.amount)
        rate = _to_dec(tx.rate)
        orig_rate = _to_dec(tx.original_charges)
        pfee = _to_dec(tx.platform_charge)
        src_dec = _to_dec(tx.source_id)

        if src_dec > Decimal('0.00'):
            cust_amt = src_dec.quantize(Decimal('0.01'))
        else:
            cust_amt = max(Decimal('0.00'), (amount - (amount * (rate / Decimal('100')))).quantize(Decimal('0.01')))
            if amount > Decimal('0.00') and not (tx.source_id or '').strip():
                tx.source_id = str(cust_amt)

        raw_swipes = tx.swipe_splits if isinstance(tx.swipe_splits, list) else []
        if raw_swipes:
            updated_swipes = []
            settled_sum = Decimal('0.00')
            for sw in raw_swipes:
                if not isinstance(sw, dict):
                    continue
                sw_copy = dict(sw)
                sp_amt = _to_dec(sw_copy.get('amount'))
                sp_settled = _to_dec(sw_copy.get('settled_amount'))
                if sp_settled <= Decimal('0.00') and sp_amt > Decimal('0.00'):
                    sp_orig = _to_dec(sw_copy.get('orig_rate')) if sw_copy.get('orig_rate') is not None else orig_rate
                    sp_pg = _to_dec(sw_copy.get('pg_charges'))
                    sp_settled = max(
                        Decimal('0.00'),
                        (sp_amt - (sp_amt * (sp_orig / Decimal('100'))) - sp_pg).quantize(Decimal('0.01')),
                    )
                    sw_copy['settled_amount'] = float(sp_settled)
                settled_sum += sp_settled
                updated_swipes.append(sw_copy)
            tx.swipe_splits = updated_swipes
            tx.settled_wallet_amount = settled_sum.quantize(Decimal('0.01'))
        elif _to_dec(tx.settled_wallet_amount) <= Decimal('0.00') or not tx.wallet_settled:
            settled_amt = (amount - (amount * (orig_rate / Decimal('100'))) - pfee).quantize(Decimal('0.01'))
            tx.settled_wallet_amount = max(Decimal('0.00'), settled_amt)

        tx.wallet_settled = True

        if not has_payouts and total_paid == Decimal('0.00') and cust_amt > Decimal('0.00') and (
            is_historical_unpaid
        ):
            gw = str(tx.payment_mode or tx.transaction_type or 'OTHER').strip().upper() or 'OTHER'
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
            'swipe_splits',
            'wallet_settled',
            'settled_wallet_amount',
            'payout_splits',
            'total_customer_paid',
            'pending_customer_payout',
        ])

    # 2. Existing Card-to-Card transactions:
    #    Credit (principal - our% - fee) to gateway wallet AND deduct customer_payout_amount
    #    from payout wallet so remaining balance = (98k - 97k = 1k).
    for c2c in CardToCardPayment.objects.all():
        principal = _to_dec(c2c.principal_amount)
        cust_r = _to_dec(c2c.customer_charge_rate)
        our_r = _to_dec(c2c.our_charge_rate)
        pfee = _to_dec(c2c.platform_charge)
        profit_val = _to_dec(c2c.profit_made)

        cust_amt = _to_dec(c2c.customer_payout_amount)
        if cust_amt <= Decimal('0.00') and principal > Decimal('0.00'):
            cust_amt = max(Decimal('0.00'), (principal - (principal * (cust_r / Decimal('100')))).quantize(Decimal('0.01')))
            c2c.customer_payout_amount = cust_amt

        if our_r > Decimal('0.00') or pfee > Decimal('0.00'):
            settled = max(
                Decimal('0.00'),
                (principal - (principal * (our_r / Decimal('100'))) - pfee).quantize(Decimal('0.01')),
            )
        elif profit_val > Decimal('0.00') and cust_amt > Decimal('0.00'):
            settled = (cust_amt + profit_val).quantize(Decimal('0.01'))
        else:
            settled = principal.quantize(Decimal('0.01'))

        if _to_dec(c2c.settled_wallet_amount) <= Decimal('0.00'):
            c2c.settled_wallet_amount = settled
        c2c.wallet_settled = True

        pay_gw = str(c2c.payout_gateway or c2c.gateway or '').strip().upper()
        c2c.payout_gateway = pay_gw

        raw_payouts = c2c.payout_splits if isinstance(c2c.payout_splits, list) else []
        if not raw_payouts and _to_dec(c2c.total_customer_paid) == Decimal('0.00') and _to_dec(c2c.pending_customer_payout) == Decimal('0.00') and cust_amt > Decimal('0.00'):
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
            'settled_wallet_amount',
            'wallet_settled',
            'payout_gateway',
            'payout_splits',
            'total_customer_paid',
            'pending_customer_payout',
        ])


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0022_cardtocardpayment_payout_splits_and_more'),
    ]

    operations = [
        migrations.RunPython(backfill_existing_swipe_and_c2c_wallets, migrations.RunPython.noop),
    ]
