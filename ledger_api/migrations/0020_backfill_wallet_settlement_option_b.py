from decimal import Decimal, InvalidOperation
from django.db import migrations


def _to_dec(val):
    if val is None or val == '':
        return Decimal('0.00')
    try:
        return Decimal(str(val).strip())
    except (InvalidOperation, ValueError, TypeError):
        return Decimal('0.00')


def backfill_wallet_settlement_option_b(apps, schema_editor):
    Transaction = apps.get_model('ledger_api', 'Transaction')
    for tx in Transaction.objects.filter(wallet_settled=False):
        amount = _to_dec(tx.amount)
        rate = _to_dec(tx.rate)
        orig_rate = _to_dec(tx.original_charges)
        pfee = _to_dec(tx.platform_charge)

        src_dec = _to_dec(tx.source_id)
        if src_dec > Decimal('0.00'):
            cust_amt = src_dec.quantize(Decimal('0.01'))
        else:
            cust_amt = (amount - (amount * (rate / Decimal('100')))).quantize(Decimal('0.01'))
            if not (tx.source_id or '').strip():
                tx.source_id = str(cust_amt)

        settled_amt = (amount - (amount * (orig_rate / Decimal('100'))) - pfee).quantize(Decimal('0.01'))
        tx.settled_wallet_amount = max(Decimal('0.00'), settled_amt)
        tx.wallet_settled = True

        # Option B: preserve existing payout_splits as-is (do not auto-generate fake splits)
        raw_splits = tx.payout_splits if isinstance(tx.payout_splits, list) else []
        total_paid = Decimal('0.00')
        for sp in raw_splits:
            if isinstance(sp, dict):
                sp_amt = _to_dec(sp.get('amount'))
                if sp_amt > Decimal('0.00'):
                    total_paid += sp_amt.quantize(Decimal('0.01'))
        total_paid = total_paid.quantize(Decimal('0.01'))
        tx.total_customer_paid = total_paid
        tx.pending_customer_payout = max(Decimal('0.00'), (cust_amt - total_paid).quantize(Decimal('0.01')))
        tx.save(update_fields=[
            'source_id',
            'wallet_settled',
            'settled_wallet_amount',
            'total_customer_paid',
            'pending_customer_payout',
        ])


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0019_transaction_swipe_splits'),
    ]

    operations = [
        migrations.RunPython(backfill_wallet_settlement_option_b, migrations.RunPython.noop),
    ]
