from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    TransactionViewSet,
    DirectoryViewSet,
    PlatformChargeViewSet,
    BillingTransactionViewSet,
    BillingApprovalRequestViewSet,
    BranchOfficeConfigViewSet,
    AttendanceRecordViewSet,
    ExpenseViewSet,
    CardToCardPaymentViewSet,
    CompanyBankAccountViewSet,
    WalletLedgerEntryViewSet,
    CustomerDebtChargeViewSet,
    CustomerDebtPaymentViewSet,
    RegisteredCustomerViewSet,
    PendingTransactionDraftViewSet,
    CashShiftCloseViewSet,
    SalaryPayoutViewSet,
    InternalMessageViewSet,
    AuditLogViewSet,
    BackdatedEntryApprovalViewSet,
    EmployeeTargetViewSet,
    AchievementBonusViewSet,
    BankOptionViewSet,
    login_view,
    my_permissions_view,
    my_theme_preference_view,
    customer_lookup_view,
    admin_password_view,
    admin_password_reset_view,
    gateway_wallets_view,
    wallet_history_view,
    gateway_wallet_topup_view,
    debts_summary_view,
    record_debt_payment_view,
    add_debt_charge_view,
    profit_report_view,
    inactivity_config_view,
    inactivity_alerts_view,
    acknowledge_inactivity_alert_view,
    cash_export_excel_view,
    qr_export_excel_view,
    debts_export_excel_view,
)

router = DefaultRouter()
router.register(r'transactions', TransactionViewSet, basename='transaction')
router.register(r'directory', DirectoryViewSet, basename='directory')
router.register(r'platform-charges', PlatformChargeViewSet, basename='platform-charge')
router.register(r'billing', BillingTransactionViewSet, basename='billing')
router.register(r'billing-approvals', BillingApprovalRequestViewSet, basename='billing-approval')
router.register(r'branch-config', BranchOfficeConfigViewSet, basename='branch-config')
router.register(r'attendance', AttendanceRecordViewSet, basename='attendance')
router.register(r'expenses', ExpenseViewSet, basename='expense')
router.register(r'card-to-card', CardToCardPaymentViewSet, basename='card-to-card')
router.register(r'bank-accounts', CompanyBankAccountViewSet, basename='bank-account')
router.register(r'wallet-ledger', WalletLedgerEntryViewSet, basename='wallet-ledger')
router.register(r'debt-charges', CustomerDebtChargeViewSet, basename='debt-charge')
router.register(r'debt-payments', CustomerDebtPaymentViewSet, basename='debt-payment')
router.register(r'registrations', RegisteredCustomerViewSet, basename='registration')
router.register(r'pending-drafts', PendingTransactionDraftViewSet, basename='pending-draft')
router.register(r'cash-shifts', CashShiftCloseViewSet, basename='cash-shift')
router.register(r'salary-payouts', SalaryPayoutViewSet, basename='salary-payout')
router.register(r'messages', InternalMessageViewSet, basename='internal-message')
router.register(r'audit-logs', AuditLogViewSet, basename='audit-log')
router.register(r'backdate-approvals', BackdatedEntryApprovalViewSet, basename='backdate-approval')
router.register(r'targets', EmployeeTargetViewSet, basename='employee-target')
router.register(r'achievement-bonuses', AchievementBonusViewSet, basename='achievement-bonus')
router.register(r'banks', BankOptionViewSet, basename='bank-option')

urlpatterns = [
    path('', include(router.urls)),
    path('login/', login_view, name='login'),
    path('my-permissions/', my_permissions_view, name='my-permissions'),
    path('my-preferences/theme/', my_theme_preference_view, name='my-theme-preference'),
    path('customer-lookup/', customer_lookup_view, name='customer-lookup'),
    path('admin-password/', admin_password_view, name='admin-password'),
    path('admin-password/reset/', admin_password_reset_view, name='admin-password-reset'),
    path('gateway-wallets/', gateway_wallets_view, name='gateway-wallets'),
    path('wallet-history/', wallet_history_view, name='wallet-history'),
    path('gateway-wallets/topup/', gateway_wallet_topup_view, name='gateway-wallet-topup'),
    path('cash/export-excel/', cash_export_excel_view, name='cash-export-excel'),
    path('qr/export-excel/', qr_export_excel_view, name='qr-export-excel'),
    path('debts/export-excel/', debts_export_excel_view, name='debts-export-excel'),
    path('debts/summary/', debts_summary_view, name='debts-summary'),
    path('debts/record-payment/', record_debt_payment_view, name='debts-record-payment'),
    path('debts/add-charge/', add_debt_charge_view, name='debts-add-charge'),
    path('profit-report/', profit_report_view, name='profit-report'),
    path('inactivity/config/', inactivity_config_view, name='inactivity-config'),
    path('inactivity/alerts/', inactivity_alerts_view, name='inactivity-alerts'),
    path('inactivity/alerts/<int:pk>/acknowledge/', acknowledge_inactivity_alert_view, name='inactivity-alert-acknowledge'),
]


