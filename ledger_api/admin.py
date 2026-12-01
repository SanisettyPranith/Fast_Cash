from django.contrib import admin
from .models import (
    Transaction,
    Directory,
    PlatformCharge,
    BillingTransaction,
    BillingApprovalRequest,
    BranchOfficeConfig,
    AttendanceRecord,
    Expense,
    CardToCardPayment,
    WalletLedgerEntry,
    CustomerDebtCharge,
    CustomerDebtPayment,
    RegisteredCustomer,
    RegisteredCustomerCard,
)

admin.site.register(Transaction)
admin.site.register(Directory)
admin.site.register(PlatformCharge)
admin.site.register(BillingTransaction)
admin.site.register(BillingApprovalRequest)
admin.site.register(BranchOfficeConfig)
admin.site.register(AttendanceRecord)
admin.site.register(Expense)
admin.site.register(CardToCardPayment)
admin.site.register(WalletLedgerEntry)
admin.site.register(CustomerDebtCharge)
admin.site.register(CustomerDebtPayment)
admin.site.register(RegisteredCustomer)
admin.site.register(RegisteredCustomerCard)