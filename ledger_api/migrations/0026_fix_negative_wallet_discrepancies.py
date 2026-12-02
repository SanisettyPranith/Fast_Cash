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


def fix_negative_wallet_discrepancies(apps, schema_editor):
    Transaction = apps.get_model('ledger_api', 'Transaction')
    CardToCardPayment = apps.get_model('ledger_api', 'CardToCardPayment')
    cutoff_date = datetime.date(2026, 12, 2)

    for tx in Transaction.objects.all():
        amount = _to_dec(tx.amount)
        rate = _to_dec(tx.rate)
        orig_rate = _to_dec(tx.original_charges)
        pfee = _to_dec(tx.platform_charge)
        stored_profit = _to_dec(tx.profit_made)
        src_dec = _to_dec(tx.source_id)
        changed = False

        if src_dec > Decimal('0.00'):
            cust_amt = src_dec.quantize(Decimal('0.01'))
        elif amount > Decimal('0.00'):
            cust_amt = max(
                Decimal('0.00'),
                (amount - (amount * (rate / Decimal('100')))).quantize(Decimal('0.01')),
            )
        else:
            cust_amt = Decimal('0.00')

        # 1. If rate==0 while valid cust_amt < amount exists, stored_profit was wrongly negative.
        if amount > Decimal('0.00') and rate == Decimal('0.00') and Decimal('0.00') < cust_amt < amount:
            inferred_rate = (((amount - cust_amt) / amount) * Decimal('100')).quantize(Decimal('0.01'))
            tx.rate = inferred_rate
            rate = inferred_rate
            changed = True

        raw_swipes = tx.swipe_splits if isinstance(tx.swipe_splits, list) else []
        raw_payouts = tx.payout_splits if isinstance(tx.payout_splits, list) else []

        if raw_swipes:
            total_swiped = sum(_to_dec(s.get('amount')) for s in raw_swipes if isinstance(s, dict))
            # If partial swipe had full cust_amt auto-backfilled by 0025, scale payout to swiped part
            if (
                amount > Decimal('0.00')
                and total_swiped < amount - Decimal('0.01')
                and len(raw_payouts) == 1
                and isinstance(raw_payouts[0], dict)
                and raw_payouts[0].get('added_by') == 'Backfill'
            ):
                swiped_cust = max(
                    Decimal('0.00'),
                    (total_swiped - (total_swiped * (rate / Decimal('100')))).quantize(Decimal('0.01')),
                )
                if _to_dec(raw_payouts[0].get('amount')) > swiped_cust + Decimal('0.01'):
                    sp_copy = dict(raw_payouts[0])
                    sp_copy['amount'] = float(swiped_cust)
                    tx.payout_splits = [sp_copy]
                    tx.total_customer_paid = swiped_cust
                    tx.pending_customer_payout = max(Decimal('0.00'), (cust_amt - swiped_cust).quantize(Decimal('0.01')))
                    changed = True
        else:
            # 2. If gateway formula yields settled >= cust_amt while settled_wallet_amount was lowered
            #    (e.g. from stale negative stored_profit when rate had been 0), restore true formula.
            if amount > Decimal('0.00') and (orig_rate > Decimal('0.00') or pfee > Decimal('0.00')):
                formula_settled = max(
                    Decimal('0.00'),
                    (amount - (amount * (orig_rate / Decimal('100'))) - pfee).quantize(Decimal('0.01')),
                )
                formula_profit = (formula_settled - cust_amt).quantize(Decimal('0.01'))
                if (
                    formula_settled > _to_dec(tx.settled_wallet_amount)
                    and formula_profit > stored_profit
                    and formula_settled >= cust_amt
                ):
                    tx.settled_wallet_amount = formula_settled
                    tx.profit_made = formula_profit
                    changed = True

            # 3. Re-align single historical/backfilled payout split if its amount exceeded cust_amt
            if (
                cust_amt > Decimal('0.00')
                and len(raw_payouts) == 1
                and isinstance(raw_payouts[0], dict)
                and (
                    raw_payouts[0].get('added_by') == 'Backfill'
                    or (tx.date is not None and tx.date < cutoff_date)
                )
            ):
                sp_amt = _to_dec(raw_payouts[0].get('amount'))
                if sp_amt > cust_amt + Decimal('0.01'):
                    sp_copy = dict(raw_payouts[0])
                    sp_copy['amount'] = float(cust_amt)
                    tx.payout_splits = [sp_copy]
                    tx.total_customer_paid = cust_amt
                    tx.pending_customer_payout = Decimal('0.00')
                    changed = True

        if changed:
            tx.save(update_fields=[
                'rate',
                'profit_made',
                'settled_wallet_amount',
                'payout_splits',
                'total_customer_paid',
                'pending_customer_payout',
            ])

    for c2c in CardToCardPayment.objects.all():
        principal = _to_dec(c2c.principal_amount)
        cust_r = _to_dec(c2c.customer_charge_rate)
        our_r = _to_dec(c2c.our_charge_rate)
        pfee = _to_dec(c2c.platform_charge)
        stored_profit = _to_dec(c2c.profit_made)
        cust_amt = _to_dec(c2c.customer_payout_amount)
        raw_payouts = c2c.payout_splits if isinstance(c2c.payout_splits, list) else []
        changed = False

        if principal > Decimal('0.00') and cust_r == Decimal('0.00') and Decimal('0.00') < cust_amt < principal:
            inferred_cr = (((principal - cust_amt) / principal) * Decimal('100')).quantize(Decimal('0.01'))
            c2c.customer_charge_rate = inferred_cr
            changed = True

        if principal > Decimal('0.00') and (our_r > Decimal('0.00') or pfee > Decimal('0.00')) and cust_amt > Decimal('0.00'):
            formula_settled = max(
                Decimal('0.00'),
                (principal - (principal * (our_r / Decimal('100'))) - pfee).quantize(Decimal('0.01')),
            )
            formula_profit = (formula_settled - cust_amt).quantize(Decimal('0.01'))
            if (
                formula_settled > _to_dec(c2c.settled_wallet_amount)
                and formula_profit > stored_profit
                and formula_settled >= cust_amt
            ):
                c2c.settled_wallet_amount = formula_settled
                c2c.profit_made = formula_profit
                changed = True

        if (
            cust_amt > Decimal('0.00')
            and len(raw_payouts) == 1
            and isinstance(raw_payouts[0], dict)
            and (
                raw_payouts[0].get('added_by') == 'Backfill'
                or (c2c.date is not None and c2c.date < cutoff_date)
            )
        ):
            sp_amt = _to_dec(raw_payouts[0].get('amount'))
            if sp_amt > cust_amt + Decimal('0.01'):
                sp_copy = dict(raw_payouts[0])
                sp_copy['amount'] = float(cust_amt)
                c2c.payout_splits = [sp_copy]
                c2c.total_customer_paid = cust_amt
                c2c.pending_customer_payout = Decimal('0.00')
                changed = True

        if changed:
            c2c.save(update_fields=[
                'customer_charge_rate',
                'profit_made',
                'settled_wallet_amount',
                'payout_splits',
                'total_customer_paid',
                'pending_customer_payout',
            ])


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0025_sync_previous_swipe_and_c2c_wallet_profits'),
    ]

    operations = [
        migrations.RunPython(fix_negative_wallet_discrepancies, migrations.RunPython.noop),
    ]
