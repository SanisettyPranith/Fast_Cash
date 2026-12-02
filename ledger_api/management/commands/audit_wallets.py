from decimal import Decimal
import re
from django.core.management.base import BaseCommand
from ledger_api.models import Transaction, CardToCardPayment, WalletLedgerEntry


def _compact(name):
    return re.sub(r'[^A-Z0-9]', '', str(name or '').strip().upper()) or 'OTHER'


class Command(BaseCommand):
    help = 'Audit Swipe & Card-to-Card website wallet balances against transaction profits and print discrepancies.'

    def add_arguments(self, parser):
        parser.add_argument('--branch', type=str, default='', help='Optional branch filter (e.g. Vijayawada)')

    def handle(self, *args, **options):
        branch = (options.get('branch') or '').strip()
        tx_qs = Transaction.objects.all().order_by('id')
        c2c_qs = CardToCardPayment.objects.all().order_by('id')
        wle_qs = WalletLedgerEntry.objects.filter(wallet_scope='SWIPE').order_by('id')
        if branch:
            tx_qs = tx_qs.filter(branch__iexact=branch)
            c2c_qs = c2c_qs.filter(branch__iexact=branch)
            wle_qs = wle_qs.filter(branch__iexact=branch)

        summary = {}

        def _bkt(gw):
            k = _compact(gw)
            if k not in summary:
                summary[k] = {
                    'earned': Decimal('0.00'),
                    'paid': Decimal('0.00'),
                    'added': Decimal('0.00'),
                    'profit': Decimal('0.00'),
                }
            return summary[k]

        for w in wle_qs:
            amt = Decimal(str(w.amount or 0))
            if w.entry_type == 'DEDUCT':
                _bkt(w.gateway)['added'] -= amt
            else:
                _bkt(w.gateway)['added'] += amt

        anomalies = []

        for tx in tx_qs:
            gw = str(tx.payment_mode or tx.transaction_type or 'OTHER').strip().upper()
            swipes = tx.swipe_splits if isinstance(tx.swipe_splits, list) else []
            payouts = tx.payout_splits if isinstance(tx.payout_splits, list) else []
            profit_val = Decimal(str(tx.profit_made or 0))

            if swipes:
                tx_earned = Decimal('0.00')
                for sw in swipes:
                    if not isinstance(sw, dict):
                        continue
                    s_gw = sw.get('gateway') or gw
                    s_amt = Decimal(str(sw.get('settled_amount') or 0)) if tx.wallet_settled else Decimal(str(sw.get('profit') or 0))
                    _bkt(s_gw)['earned'] += s_amt
                    tx_earned += s_amt
            else:
                tx_earned = Decimal(str(tx.settled_wallet_amount or 0)) if tx.wallet_settled else Decimal(str(tx.profit_made or 0))
                _bkt(gw)['earned'] += tx_earned

            _bkt(gw)['profit'] += profit_val

            tx_paid = Decimal('0.00')
            payout_gws = set()
            for sp in payouts:
                if not isinstance(sp, dict):
                    continue
                p_amt = Decimal(str(sp.get('amount') or 0))
                if p_amt <= 0:
                    continue
                p_gw = str(sp.get('gateway') or gw).strip().upper()
                payout_gws.add(_compact(p_gw))
                _bkt(p_gw)['paid'] += p_amt
                tx_paid += p_amt

            net = tx_earned - tx_paid
            if net < Decimal('0.00') or profit_val < Decimal('0.00') or abs(net - profit_val) > Decimal('0.05') or (payout_gws and payout_gws != {_compact(gw)}):
                anomalies.append(
                    f"TX#{tx.id} [{tx.branch}] {tx.date} gw={gw} amt={tx.amount} rate={tx.rate} "
                    f"orig={tx.original_charges} pfee={tx.platform_charge} src={tx.source_id} "
                    f"profit={profit_val} earned={tx_earned} paid={tx_paid} net={net} "
                    f"payout_gws={sorted(payout_gws)} ws={tx.wallet_settled}"
                )

        for c in c2c_qs:
            gw = str(c.gateway or 'OTHER').strip().upper()
            pgw = str(c.payout_gateway or gw).strip().upper()
            earned = Decimal(str(c.settled_wallet_amount or 0)) if c.wallet_settled else Decimal('0.00')
            profit_val = Decimal(str(c.profit_made or 0))
            _bkt(gw)['earned'] += earned
            _bkt(gw)['profit'] += profit_val

            splits = c.payout_splits if isinstance(c.payout_splits, list) else []
            paid = Decimal('0.00')
            payout_gws = set()
            if splits:
                for sp in splits:
                    if not isinstance(sp, dict):
                        continue
                    p_amt = Decimal(str(sp.get('amount') or 0))
                    if p_amt <= 0:
                        continue
                    p_gw = str(sp.get('gateway') or pgw or gw).strip().upper()
                    payout_gws.add(_compact(p_gw))
                    _bkt(p_gw)['paid'] += p_amt
                    paid += p_amt
            elif float(c.pending_customer_payout or 0) == 0.0 and float(c.total_customer_paid or 0) == 0.0:
                p_amt = Decimal(str(c.customer_payout_amount or 0))
                if p_amt > 0:
                    payout_gws.add(_compact(pgw))
                    _bkt(pgw)['paid'] += p_amt
                    paid += p_amt

            net = earned - paid
            if net < Decimal('0.00') or profit_val < Decimal('0.00') or abs(net - profit_val) > Decimal('0.05') or (payout_gws and payout_gws != {_compact(gw)}):
                anomalies.append(
                    f"C2C#{c.id} [{c.branch}] {c.date} gw={gw} pgw={pgw} principal={c.principal_amount} "
                    f"cust_r={c.customer_charge_rate} our_r={c.our_charge_rate} pfee={c.platform_charge} "
                    f"cust_amt={c.customer_payout_amount} profit={profit_val} earned={earned} paid={paid} "
                    f"net={net} payout_gws={sorted(payout_gws)} ws={c.wallet_settled}"
                )

        self.stdout.write("=== Wallet Audit Summary ===")
        for k in sorted(summary.keys()):
            d = summary[k]
            bal = d['added'] + d['earned'] - d['paid']
            self.stdout.write(
                f"{k:12s} | Added: {d['added']:10.2f} | Earned: {d['earned']:12.2f} | "
                f"Paid: {d['paid']:12.2f} | WalletBal: {bal:11.2f} | Sum(profit_made): {d['profit']:10.2f}"
            )

        self.stdout.write(f"\n=== Anomalies ({len(anomalies)}) ===")
        for line in anomalies[:100]:
            self.stdout.write(line)
