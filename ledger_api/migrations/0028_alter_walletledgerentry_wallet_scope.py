from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0027_billingtransaction_customer_payout_fields'),
    ]

    operations = [
        migrations.AlterField(
            model_name='walletledgerentry',
            name='wallet_scope',
            field=models.CharField(
                choices=[
                    ('SWIPE', 'Swipe & Card-to-Card'),
                    ('BILLING', 'Credit Bill Payment'),
                    ('CASH', 'Cash Wallet'),
                ],
                default='SWIPE',
                max_length=20,
            ),
        ),
    ]
