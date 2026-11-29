from django.db import migrations


def rename_guntur_to_bhavanipuram(apps, schema_editor):
    for model_name in ('Transaction', 'Directory', 'BillingTransaction', 'BillingApprovalRequest'):
        Model = apps.get_model('ledger_api', model_name)
        Model.objects.filter(branch__iexact='Guntur').update(branch='Bhavanipuram')


def rename_bhavanipuram_to_guntur(apps, schema_editor):
    for model_name in ('Transaction', 'Directory', 'BillingTransaction', 'BillingApprovalRequest'):
        Model = apps.get_model('ledger_api', model_name)
        Model.objects.filter(branch__iexact='Bhavanipuram').update(branch='Guntur')


class Migration(migrations.Migration):

    dependencies = [
        ('ledger_api', '0011_billingapprovalrequest_card_type_and_more'),
    ]

    operations = [
        migrations.RunPython(rename_guntur_to_bhavanipuram, rename_bhavanipuram_to_guntur),
    ]
