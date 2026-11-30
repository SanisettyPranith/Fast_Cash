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
    login_view,
    customer_lookup_view,
    admin_password_view,
    gateway_wallets_view,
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

urlpatterns = [
    path('', include(router.urls)),
    path('login/', login_view, name='login'),
    path('customer-lookup/', customer_lookup_view, name='customer-lookup'),
    path('admin-password/', admin_password_view, name='admin-password'),
    path('gateway-wallets/', gateway_wallets_view, name='gateway-wallets'),
]


