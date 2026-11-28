from django.contrib import admin
from .models import Transaction, Directory, PlatformCharge, BillingTransaction, BillingApprovalRequest

admin.site.register(Transaction)
admin.site.register(Directory)
admin.site.register(PlatformCharge)
admin.site.register(BillingTransaction)
admin.site.register(BillingApprovalRequest)