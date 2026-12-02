from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0026_fix_negative_wallet_discrepancies'),
    ]

    operations = [
        migrations.AddField(
            model_name='billingtransaction',
            name='customer_payout_amount',
            field=models.DecimalField(decimal_places=2, default=0.0, max_digits=12),
        ),
        migrations.AddField(
            model_name='billingtransaction',
            name='payout_dest',
            field=models.CharField(blank=True, default='', max_length=150),
        ),
        migrations.AddField(
            model_name='billingtransaction',
            name='payout_gateway',
            field=models.CharField(blank=True, default='', max_length=100),
        ),
        migrations.AddField(
            model_name='billingtransaction',
            name='payout_splits',
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name='billingtransaction',
            name='pending_customer_payout',
            field=models.DecimalField(decimal_places=2, default=0.0, max_digits=12),
        ),
        migrations.AddField(
            model_name='billingtransaction',
            name='total_customer_paid',
            field=models.DecimalField(decimal_places=2, default=0.0, max_digits=12),
        ),
    ]
