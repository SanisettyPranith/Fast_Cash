from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0036_directory_preferred_theme'),
    ]

    operations = [
        migrations.AddField(
            model_name='billingtransaction',
            name='charges_splits',
            field=models.JSONField(blank=True, default=list),
        ),
    ]
