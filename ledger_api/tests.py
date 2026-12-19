import datetime
import tempfile
from decimal import Decimal
from django.test import TestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from rest_framework import status
from .models import (
    Transaction,
    Directory,
    PlatformCharge,
    BillingTransaction,
    BranchOfficeConfig,
    AttendanceRecord,
    Expense,
    CardToCardPayment,
    CustomerDebtPayment,
    CompanyBankAccount,
    WalletLedgerEntry,
    BankOption,
)

class TransactionAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.sample_data = {
            'title': 'LAKSHMI - Rajesh',
            'branch': 'Vijayawada',
            'amount': '10000.00',
            'transaction_type': 'Credit',
            'client_name': 'LAKSHMI',
            'customer_name': 'Rajesh',
            'source_id': '9850.00',
            'payment_mode': 'UPI',
            'rate': '1.50',
            'original_charges': '0.80',
            'profit_made': '70.00',
            'bank_issuer': 'HDFC',
            'network': 'RUPAY',
            'card_variant': 'SIMPLESAVE',
            'last_4_digits': '1234',
            'payout_dest': 'Lavanya',
            'date': '2026-11-19',
            'is_verified': True,
        }

    def test_create_and_get_transaction(self):
        response = self.client.post('/api/transactions/', self.sample_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        tx_id = response.data['id']
        self.assertTrue(response.data['is_verified'])
        self.assertEqual(response.data['client_name'], 'LAKSHMI')
        self.assertEqual(response.data['customer_name'], 'Rajesh')
        self.assertEqual(response.data['bank_issuer'], 'HDFC')
        self.assertEqual(response.data['network'], 'RUPAY')
        self.assertEqual(response.data['card_variant'], 'SIMPLESAVE')
        self.assertEqual(response.data['last_4_digits'], '1234')
        self.assertEqual(response.data['payout_dest'], 'Lavanya')
        self.assertEqual(response.data['source_id'], '9850.00')

        # Test toggle verification via PATCH
        patch_res = self.client.patch(f'/api/transactions/{tx_id}/', {'is_verified': False}, format='json')
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertFalse(patch_res.data['is_verified'])

        # GET list (Admin)
        list_response = self.client.get('/api/transactions/')
        self.assertEqual(list_response.status_code, status.HTTP_200_OK)
        self.assertTrue(any(tx['id'] == tx_id for tx in list_response.data))

        # Test month filter
        month_response = self.client.get('/api/transactions/?month=11')
        self.assertEqual(month_response.status_code, status.HTTP_200_OK)
        self.assertTrue(any(tx['id'] == tx_id for tx in month_response.data))

        dec_response = self.client.get('/api/transactions/?month=12')
        self.assertEqual(dec_response.status_code, status.HTTP_200_OK)
        self.assertFalse(any(tx['id'] == tx_id for tx in dec_response.data))

        # GET detail
        detail_response = self.client.get(f'/api/transactions/{tx_id}/')
        self.assertEqual(detail_response.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_response.data['id'], tx_id)

    def test_delete_transaction(self):
        tx = Transaction.objects.create(
            title='Delete Me',
            amount=5000,
            client_name='KAVYA'
        )
        delete_response = self.client.delete(f'/api/transactions/{tx.id}/')
        self.assertEqual(delete_response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Transaction.objects.filter(id=tx.id).exists())

    def test_login_auth_and_active_toggle(self):
        # 1. Admin login
        admin_res = self.client.post('/api/login/', {'username': 'admin', 'password': 'admin123'})
        self.assertEqual(admin_res.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_res.data['role'], 'admin')

        # 2. Invalid login
        bad_res = self.client.post('/api/login/', {'username': 'unknown', 'password': 'wrong'})
        self.assertEqual(bad_res.status_code, status.HTTP_401_UNAUTHORIZED)

        # 3. Create staff and test staff login
        staff = Directory.objects.create(
            name='Nithin',
            username='nithin',
            password='password123',
            branch='Vijayawada',
            category='Staff',
            is_active=True,
        )
        staff_res = self.client.post('/api/login/', {'username': 'nithin', 'password': 'password123'})
        self.assertEqual(staff_res.status_code, status.HTTP_200_OK)
        self.assertEqual(staff_res.data['role'], 'staff')
        self.assertEqual(staff_res.data['branch'], 'Vijayawada')

        # 3b. Create Team Lead (by Admin) and test Team Lead login
        lead = Directory.objects.create(
            name='Kiran Lead',
            username='kiran',
            password='leadpassword123',
            branch='Vijayawada',
            category='Team Lead',
            is_active=True,
        )
        lead_res = self.client.post('/api/login/', {'username': 'kiran', 'password': 'leadpassword123'})
        self.assertEqual(lead_res.status_code, status.HTTP_200_OK)
        self.assertEqual(lead_res.data['role'], 'team_lead')
        self.assertEqual(lead_res.data['category'], 'Team Lead')

        # 3c. Edit Team Lead password via PATCH
        edit_pwd_res = self.client.patch(f'/api/directory/{lead.id}/', {'password': 'newleadpassword456'}, format='json')
        self.assertEqual(edit_pwd_res.status_code, status.HTTP_200_OK)
        self.assertEqual(edit_pwd_res.data['password'], 'newleadpassword456')

        # Verify old password rejected & new password accepted for Team Lead
        old_pwd_res = self.client.post('/api/login/', {'username': 'kiran', 'password': 'leadpassword123'})
        self.assertEqual(old_pwd_res.status_code, status.HTTP_401_UNAUTHORIZED)
        new_pwd_res = self.client.post('/api/login/', {'username': 'kiran', 'password': 'newleadpassword456'})
        self.assertEqual(new_pwd_res.status_code, status.HTTP_200_OK)
        self.assertEqual(new_pwd_res.data['role'], 'team_lead')

        # 3d. Update Admin password via /api/admin-password/
        admin_pwd_res = self.client.post('/api/admin-password/', {'password': 'newadminpass999'}, format='json')
        self.assertEqual(admin_pwd_res.status_code, status.HTTP_200_OK)

        # Verify old admin123 rejected and newadminpass999 accepted
        old_admin_res = self.client.post('/api/login/', {'username': 'admin', 'password': 'admin123'})
        self.assertEqual(old_admin_res.status_code, status.HTTP_401_UNAUTHORIZED)
        new_admin_res = self.client.post('/api/login/', {'username': 'admin', 'password': 'newadminpass999'})
        self.assertEqual(new_admin_res.status_code, status.HTTP_200_OK)
        self.assertEqual(new_admin_res.data['role'], 'admin')

        # 3e. Test default team lead quick login
        def_lead_res = self.client.post('/api/login/', {'username': 'teamlead', 'password': 'lead123'})
        self.assertEqual(def_lead_res.status_code, status.HTTP_200_OK)
        self.assertEqual(def_lead_res.data['role'], 'team_lead')

        # 4. Toggle staff active login OFF
        patch_res = self.client.patch(f'/api/directory/{staff.id}/', {'is_active': False}, format='json')
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertFalse(patch_res.data['is_active'])

        # 5. Attempt login with deactivated staff -> Should return 403 Forbidden with clear message
        deact_res = self.client.post('/api/login/', {'username': 'nithin', 'password': 'password123'})
        self.assertEqual(deact_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIn('deactivated', deact_res.data['detail'].lower())

    def test_platform_charges_crud_and_edit(self):
        # 1. Create Platform Charge
        create_res = self.client.post('/api/platform-charges/', {
            'name': 'IMPS',
            'charge_type': 'flat',
            'charge_value': '5.00',
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        charge_id = create_res.data['id']
        self.assertEqual(create_res.data['name'], 'IMPS')
        self.assertEqual(create_res.data['charge_value'], '5.00')

        # 2. Edit / Patch Platform Charge
        edit_res = self.client.patch(f'/api/platform-charges/{charge_id}/', {
            'charge_value': '7.50',
            'description': 'Updated IMPS fee',
        }, format='json')
        self.assertEqual(edit_res.status_code, status.HTTP_200_OK)
        self.assertEqual(edit_res.data['charge_value'], '7.50')
        self.assertEqual(edit_res.data['description'], 'Updated IMPS fee')

        # 3. List Platform Charges
        list_res = self.client.get('/api/platform-charges/')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertTrue(any(c['id'] == charge_id for c in list_res.data))

        # 4. Delete Platform Charge
        del_res = self.client.delete(f'/api/platform-charges/{charge_id}/')
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)

    def test_staff_scoping_today_and_branch_lock(self):
        # Create an old transaction in Vijayawada
        old_vja = Transaction.objects.create(
            title='Old Vijayawada',
            branch='Vijayawada',
            amount=1000,
            date=datetime.date(2026, 11, 1),
        )
        # Create a today transaction in Vijayawada
        today_vja = Transaction.objects.create(
            title='Today Vijayawada',
            branch='Vijayawada',
            amount=2000,
            date=datetime.date.today(),
        )
        # Create a today transaction in Bhavanipuram
        today_bvp = Transaction.objects.create(
            title='Today Bhavanipuram',
            branch='Bhavanipuram',
            amount=3000,
            date=datetime.date.today(),
        )

        # Staff user in Vijayawada calls transactions API: sees branch-locked Vijayawada records including past dates
        headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
        }
        res = self.client.get('/api/transactions/', **headers)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        returned_ids = [tx['id'] for tx in res.data]
        self.assertIn(today_vja.id, returned_ids)
        self.assertIn(old_vja.id, returned_ids)
        self.assertNotIn(today_bvp.id, returned_ids)
        self.assertEqual(len(returned_ids), 2)

        # Staff can also filter by a specific previous calendar date
        date_res = self.client.get('/api/transactions/?date=2026-11-01', **headers)
        self.assertEqual(date_res.status_code, status.HTTP_200_OK)
        self.assertEqual([tx['id'] for tx in date_res.data], [old_vja.id])

        # Staff user is blocked from DirectoryViewSet
        dir_res = self.client.get('/api/directory/', **headers)
        self.assertEqual(dir_res.status_code, status.HTTP_403_FORBIDDEN)

        # Team Lead user can also access Vijayawada historical and today transactions + Directory
        lead_headers = {
            'HTTP_X_USER_ROLE': 'team_lead',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
        }
        lead_txn_res = self.client.get('/api/transactions/?branch=Vijayawada', **lead_headers)
        self.assertEqual(lead_txn_res.status_code, status.HTTP_200_OK)
        lead_ids = [tx['id'] for tx in lead_txn_res.data]
        self.assertIn(today_vja.id, lead_ids)
        self.assertIn(old_vja.id, lead_ids)

        lead_dir_res = self.client.get('/api/directory/', **lead_headers)
        self.assertEqual(lead_dir_res.status_code, status.HTTP_200_OK)

    def test_billing_transaction_crud(self):
        # 1. Create Billing Record
        create_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'customer_name': 'Shaik Chinna',
            'employee_name': 'Lavanya',
            'total_bill_amount': '148000.00',
            'bill_splits': [
                {'id': 1, 'amount': 30000.00, 'gateway': 'CENTRAL QR'},
                {'id': 2, 'amount': 25000.00, 'gateway': 'N1PAY 9'},
            ],
            'cc_bank': 'SBI',
            'card_type': 'MASTER',
            'cc_variant': 'PULSE',
            'cc_last_4': '2409',
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        billing_id = create_res.data['id']
        self.assertEqual(create_res.data['total_paid_amount'], '55000.00')
        self.assertEqual(create_res.data['pending_amount'], '93000.00')
        self.assertEqual(create_res.data['bill_status'], 'PARTIAL')

        # 2. Update/Edit Billing Record: add remaining payment of 93000
        patch_res = self.client.patch(f'/api/billing/{billing_id}/', {
            'bill_splits': [
                {'id': 1, 'amount': 30000.00, 'gateway': 'CENTRAL QR'},
                {'id': 2, 'amount': 25000.00, 'gateway': 'N1PAY 9'},
                {'id': 3, 'amount': 93000.00, 'gateway': 'BANK PAY'},
            ],
            'swipe_splits': [
                {'id': 1, 'amount': 148000.00, 'gateway': 'N1PAY 9', 'profit': 2960.00},
            ],
        }, format='json')
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['total_paid_amount'], '148000.00')
        self.assertEqual(patch_res.data['pending_amount'], '0.00')
        self.assertEqual(patch_res.data['bill_status'], 'COMPLETED')
        self.assertEqual(patch_res.data['total_swipe_amount'], '148000.00')

        # 3. Get Billing List (Admin)
        list_res = self.client.get('/api/billing/?branch=Vijayawada')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertTrue(any(b['id'] == billing_id for b in list_res.data))

        # 4. Attempting to add payment splits exceeding total bill amount returns 400 error
        over_pay_res = self.client.patch(f'/api/billing/{billing_id}/', {
            'bill_splits': [
                {'id': 1, 'amount': 30000.00, 'gateway': 'CENTRAL QR'},
                {'id': 2, 'amount': 25000.00, 'gateway': 'N1PAY 9'},
                {'id': 3, 'amount': 400000.00, 'gateway': 'CENTRAL QR'},
            ]
        }, format='json')
        self.assertEqual(over_pay_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('cannot exceed total card bill due', str(over_pay_res.data['detail']))

    def test_customer_lookup_api(self):
        # Create a billing case and a swipe transaction
        BillingTransaction.objects.create(
            branch='Vijayawada',
            customer_name='Chanti',
            customer_phone='9704414567',
            total_bill_amount='50000.00',
            cc_bank='AXIS',
            card_type='RUPAY',
            cc_variant='PULSE',
            cc_last_4='4567',
        )

        Transaction.objects.create(
            branch='Vijayawada',
            customer_name='Chanti',
            amount='20000.00',
            bank_issuer='AXIS',
            network='RUPAY',
            card_variant='PULSE',
            last_4_digits='4567',
            source_id='9704414567',
        )

        # Lookup by phone
        res_phone = self.client.get('/api/customer-lookup/?phone=9704414567')
        self.assertEqual(res_phone.status_code, status.HTTP_200_OK)
        self.assertTrue(res_phone.data['found'])
        self.assertEqual(res_phone.data['previous_bills_count'], 1)
        self.assertEqual(res_phone.data['customer_name'], 'Chanti')
        self.assertEqual(res_phone.data['cc_bank'], 'AXIS')
        self.assertEqual(res_phone.data['cc_last_4'], '4567')

        # Lookup by last 4
        res_last4 = self.client.get('/api/customer-lookup/?last_4=4567')
        self.assertEqual(res_last4.status_code, status.HTTP_200_OK)
        self.assertTrue(res_last4.data['found'])
        self.assertEqual(res_last4.data['previous_bills_count'], 1)
        self.assertEqual(res_last4.data['customer_name'], 'Chanti')

        # Lookup unknown phone WITH existing last_4='4567' must NOT leak Chanti's name or card details
        res_diff_phone_same_last4 = self.client.get('/api/customer-lookup/?phone=1234657890&last_4=4567')
        self.assertEqual(res_diff_phone_same_last4.status_code, status.HTTP_200_OK)
        self.assertFalse(res_diff_phone_same_last4.data['found'])
        self.assertEqual(res_diff_phone_same_last4.data['previous_bills_count'], 0)
        self.assertEqual(res_diff_phone_same_last4.data['previous_swipes_count'], 0)
        self.assertEqual(res_diff_phone_same_last4.data['customer_name'], '')
        self.assertEqual(res_diff_phone_same_last4.data['cc_bank'], '')
        self.assertEqual(res_diff_phone_same_last4.data['cc_last_4'], '')

        # Lookup same phone WITH a different last_4='9988' keeps customer_name but must NOT auto-fill 4567's card details
        res_same_phone_diff_last4 = self.client.get('/api/customer-lookup/?phone=9704414567&last_4=9988')
        self.assertEqual(res_same_phone_diff_last4.status_code, status.HTTP_200_OK)
        self.assertTrue(res_same_phone_diff_last4.data['found'])
        self.assertEqual(res_same_phone_diff_last4.data['customer_name'], 'Chanti')
        self.assertEqual(res_same_phone_diff_last4.data['cc_bank'], '')
        self.assertEqual(res_same_phone_diff_last4.data['card_type'], '')
        self.assertEqual(res_same_phone_diff_last4.data['cc_variant'], '')
        self.assertEqual(res_same_phone_diff_last4.data['cc_last_4'], '')

        # Lookup same phone AND same last_4='4567' auto-fills card details
        res_both_match = self.client.get('/api/customer-lookup/?phone=9704414567&last_4=4567')
        self.assertEqual(res_both_match.status_code, status.HTTP_200_OK)
        self.assertTrue(res_both_match.data['found'])
        self.assertEqual(res_both_match.data['customer_name'], 'Chanti')
        self.assertEqual(res_both_match.data['cc_bank'], 'AXIS')
        self.assertEqual(res_both_match.data['card_type'], 'RUPAY')
        self.assertEqual(res_both_match.data['cc_variant'], 'PULSE')
        self.assertEqual(res_both_match.data['cc_last_4'], '4567')

        # Lookup unknown customer
        res_unknown = self.client.get('/api/customer-lookup/?phone=9999999999&last_4=9999')
        self.assertEqual(res_unknown.status_code, status.HTTP_200_OK)
        self.assertFalse(res_unknown.data['found'])
        self.assertEqual(res_unknown.data['previous_bills_count'], 0)

    def test_billing_upload_csv_admin_success(self):
        import io
        from django.core.files.uploadedfile import SimpleUploadedFile

        csv_content = (
            'Date,Branch,Staff / Employee,Customer Name,Customer Phone,Total Bill Due (₹),Total Paid (₹),Pending Amount (₹),Status,Bill Payment Splits,Total Swiped (₹),Swipe Splits,CC Bank,Card Type,Variant,CC Last 4,Total Profit (₹),Remarks\n'
            '"2026-11-22","Vijayawada","nithin","Chanti","89783940929","500000.00","500000.00","0.00","COMPLETED","N1PAY 9: ₹50000; EASEBUZZ: ₹450000","549000.00","BANK PAY: ₹49000 (P: ₹406.7); EASEBUZZ: ₹500000 (P: ₹1750)","ICICI","MASTER","PULSE","3007","2156.70","NOT ANSWER"\n'
            '"2026-11-22","Vijayawada","nithin","Manohar","9888888888","100000.00","30000.00","70000.00","PARTIAL","","49000.00","","ICICI","VISA","PULSE","7890","406.70","CALL BACK"'
        ).encode('utf-8')

        uploaded_file = SimpleUploadedFile("bills.csv", csv_content, content_type="text/csv")
        response = self.client.post(
            '/api/billing/upload-csv/',
            {'file': uploaded_file},
            format='multipart',
            HTTP_X_USER_ROLE='admin',
            HTTP_X_USER_BRANCH='Vijayawada'
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['created_count'], 2)

        # Verify Chanti record
        chanti = BillingTransaction.objects.filter(customer_name='Chanti').first()
        self.assertIsNotNone(chanti)
        self.assertEqual(float(chanti.total_bill_amount), 500000.00)
        self.assertEqual(float(chanti.total_paid_amount), 500000.00)
        self.assertEqual(float(chanti.pending_amount), 0.00)
        self.assertEqual(chanti.bill_status, 'COMPLETED')
        self.assertEqual(len(chanti.bill_splits), 2)
        self.assertEqual(chanti.bill_splits[0]['gateway'], 'N1PAY 9')
        self.assertEqual(chanti.bill_splits[0]['amount'], 50000.0)
        self.assertEqual(len(chanti.swipe_splits), 2)
        self.assertEqual(float(chanti.total_profit), 2156.70)

        # Verify Manohar record (synthesized single tranche & swipe from amounts)
        manohar = BillingTransaction.objects.filter(customer_name='Manohar').first()
        self.assertIsNotNone(manohar)
        self.assertEqual(float(manohar.total_bill_amount), 100000.00)
        self.assertEqual(float(manohar.total_paid_amount), 30000.00)
        self.assertEqual(float(manohar.pending_amount), 70000.00)
        self.assertEqual(manohar.bill_status, 'PARTIAL')
        self.assertEqual(len(manohar.bill_splits), 1)
        self.assertEqual(manohar.bill_splits[0]['amount'], 30000.0)
        self.assertEqual(manohar.remarks, 'CALL BACK')

    def test_billing_upload_csv_staff_forbidden(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        csv_content = b'Date,Customer Name\n2026-11-22,Test Customer'
        uploaded_file = SimpleUploadedFile("bills.csv", csv_content, content_type="text/csv")
        response = self.client.post(
            '/api/billing/upload-csv/',
            {'file': uploaded_file},
            format='multipart',
            HTTP_X_USER_ROLE='staff'
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_transaction_upload_csv_admin_success_and_staff_forbidden(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        csv_content = (
            'Date,Staff / Employee,Customer Name,Customer Amount (₹),Platform / Website,Principal Amount (₹),Customer Charges (%),Original Charges (%),Platform Charge (₹),Net Profit (₹),Bank Issuer,Network,Card Variant,Last 4 Digits,Payout Destination,Card Verified,Branch\n'
            '"2026-11-22","Nithin","Vamsi","9876543210","N1 PAY","50000.00","2.4%","1.57%","20.00","406.70","HDFC","VISA","MILLENNIA","1234","Bank Transfer","VERIFIED","Vijayawada"'
        ).encode('utf-8')

        # 1. Staff is forbidden
        staff_file = SimpleUploadedFile("swipes.csv", csv_content, content_type="text/csv")
        res_staff = self.client.post(
            '/api/transactions/upload-csv/',
            {'file': staff_file},
            format='multipart',
            HTTP_X_USER_ROLE='staff'
        )
        self.assertEqual(res_staff.status_code, status.HTTP_403_FORBIDDEN)

        # 2. Admin succeeds
        admin_file = SimpleUploadedFile("swipes.csv", csv_content, content_type="text/csv")
        res_admin = self.client.post(
            '/api/transactions/upload-csv/',
            {'file': admin_file},
            format='multipart',
            HTTP_X_USER_ROLE='admin'
        )
        self.assertEqual(res_admin.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_admin.data['created_count'], 1)

        tx = Transaction.objects.filter(customer_name='Vamsi').first()
        self.assertIsNotNone(tx)
        self.assertEqual(float(tx.amount), 50000.00)
        self.assertEqual(tx.bank_issuer, 'HDFC')
        self.assertEqual(tx.network, 'VISA')
        self.assertTrue(tx.is_verified)

    def test_sub_gateway_auto_calculation_and_staff_masking(self):
        # 1. Admin creates N1 PAY with sub-gateways and IMPS ₹20 fee
        gw_res = self.client.post('/api/platform-charges/', {
            'name': 'N1 PAY',
            'charge_type': 'flat',
            'charge_value': '20.00',
            'sub_gateways': [
                {'name': 'N TRAVEL', 'charge_percent': 1.56},
                {'name': 'E PAY BUSINESS', 'charge_percent': 2.40},
            ],
        }, format='json')
        self.assertEqual(gw_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(gw_res.data['sub_gateways']), 2)

        # 2. Staff creates a Card Swipe without our charges or profit
        staff_headers = {'HTTP_X_USER_ROLE': 'staff', 'HTTP_X_USER_BRANCH': 'Vijayawada'}
        swipe_res = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Nithin',
            'customer_name': 'Ravi',
            'payment_mode': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'payout_dest': 'IMPS',
            'amount': '10000.00',
            'rate': '2.56',
            'date': datetime.date.today().isoformat(),
        }, format='json', **staff_headers)
        self.assertEqual(swipe_res.status_code, status.HTTP_201_CREATED)
        # Staff response exposes our charge % (original_charges) while hiding platform fee and profit
        self.assertEqual(swipe_res.data['original_charges'], '1.56')
        self.assertNotIn('platform_charge', swipe_res.data)
        self.assertNotIn('profit_made', swipe_res.data)
        self.assertEqual(swipe_res.data['sub_gateway'], 'N TRAVEL')
        self.assertEqual(swipe_res.data['source_id'], '9744.00')

        # Staff GET also sees original_charges while omitting profit_made
        staff_list = self.client.get('/api/transactions/', **staff_headers)
        self.assertEqual(staff_list.status_code, status.HTTP_200_OK)
        self.assertEqual(staff_list.data[0]['original_charges'], '1.56')
        self.assertNotIn('profit_made', staff_list.data[0])

        # Admin GET sees auto-calculated Our Charge (1.56%), IMPS fee (20.00), and Profit (10000*(2.56-1.56)% - 20 = 80.00)
        admin_list = self.client.get('/api/transactions/')
        self.assertEqual(admin_list.status_code, status.HTTP_200_OK)
        tx_admin = next(t for t in admin_list.data if t['id'] == swipe_res.data['id'])
        self.assertEqual(tx_admin['original_charges'], '1.56')
        self.assertEqual(tx_admin['platform_charge'], '20.00')
        self.assertEqual(tx_admin['profit_made'], '80.00')

        # 3. Staff (granted billing access by Admin) adds a billing swipe split without orig_rate/profit -> Admin sees calculated profit
        Directory.objects.create(
            name='Nithin',
            username='nithin',
            password='pw',
            branch='Vijayawada',
            category='Staff',
            can_access_billing=True,
        )
        staff_bill_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'nithin',
        }
        bill = BillingTransaction.objects.create(
            branch='Vijayawada',
            employee_name='Nithin',
            customer_name='Suresh',
            total_bill_amount='50000.00',
            date=datetime.date.today(),
        )
        patch_res = self.client.patch(f'/api/billing/{bill.id}/', {
            'swipe_splits': [
                {
                    'id': 1,
                    'amount': 10000,
                    'gateway': 'N1 PAY',
                    'sub_gateway': 'N TRAVEL',
                    'payment_method': 'UPI',
                    'cust_rate': 2.56,
                }
            ]
        }, format='json', **staff_bill_headers)
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertNotIn('total_profit', patch_res.data)
        self.assertNotIn('total_pg_charges', patch_res.data)
        self.assertNotIn('profit', patch_res.data['swipe_splits'][0])

        # Admin GET sees full profit (UPI skips IMPS fee: 10000 * (2.56-1.56)% = 100.00)
        admin_bill = self.client.get(f'/api/billing/{bill.id}/')
        self.assertEqual(admin_bill.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_bill.data['total_profit'], '100.00')
        self.assertEqual(admin_bill.data['total_pg_charges'], '156.00')
        self.assertEqual(admin_bill.data['swipe_splits'][0]['orig_rate'], 1.56)

    def test_zero_bill_approval_workflow(self):
        Directory.objects.create(
            name='Nithin',
            username='nithin',
            password='pw',
            branch='Vijayawada',
            category='Staff',
            can_access_billing=True,
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'nithin',
        }
        lead_headers = {
            'HTTP_X_USER_ROLE': 'team_lead',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'teamlead',
        }

        # 1. Staff cannot create billing case for 0-bill customer without approval
        blocked_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'customer_name': 'New Client',
            'customer_phone': '9346097371',
            'total_bill_amount': '25000.00',
            'cc_bank': 'HDFC',
            'cc_last_4': '4567',
        }, format='json', **staff_headers)
        self.assertEqual(blocked_res.status_code, status.HTTP_403_FORBIDDEN)

        # 2. Staff sends approval request
        req_res = self.client.post('/api/billing-approvals/', {
            'branch': 'Vijayawada',
            'customer_name': 'New Client',
            'customer_phone': '9346097371',
            'cc_last_4': '4567',
            'cc_bank': 'HDFC',
            'total_bill_amount': '25000.00',
        }, format='json', **staff_headers)
        self.assertEqual(req_res.status_code, status.HTTP_201_CREATED)
        req_id = req_res.data['id']
        self.assertEqual(req_res.data['status'], 'PENDING')

        # 3. Staff cannot self-approve
        self_app = self.client.post(f'/api/billing-approvals/{req_id}/approve/', {}, format='json', **staff_headers)
        self.assertEqual(self_app.status_code, status.HTTP_403_FORBIDDEN)

        # 4. Team Lead (or Admin) approves the request
        approve_res = self.client.post(f'/api/billing-approvals/{req_id}/approve/', {}, format='json', **lead_headers)
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
        self.assertEqual(approve_res.data['status'], 'APPROVED')
        self.assertEqual(approve_res.data['reviewed_role'], 'team_lead')

        # 5. Customer lookup reflects the APPROVED request
        lookup_res = self.client.get('/api/customer-lookup/?phone=9346097371&branch=Vijayawada', **staff_headers)
        self.assertEqual(lookup_res.status_code, status.HTTP_200_OK)
        self.assertEqual(lookup_res.data['approval_request']['status'], 'APPROVED')

        # 6. Staff can now create the billing case
        allowed_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'customer_name': 'New Client',
            'customer_phone': '9346097371',
            'total_bill_amount': '25000.00',
            'cc_bank': 'HDFC',
            'cc_last_4': '4567',
        }, format='json', **staff_headers)
        self.assertEqual(allowed_res.status_code, status.HTTP_201_CREATED)


class EmployeeSalaryAttendanceAndExpensesTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin_headers = {
            'HTTP_X_USER_ROLE': 'admin',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'admin',
        }
        self.emp1 = Directory.objects.create(
            name='Manohar',
            username='manohar',
            password='pw1',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='15000.00',
            is_active=True,
        )
        self.emp2 = Directory.objects.create(
            name='Pranith',
            username='pranith',
            password='pw2',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='18000.00',
            is_active=True,
        )
        self.lead = Directory.objects.create(
            name='Kiran Lead',
            username='kiranlead',
            password='pw3',
            branch='Vijayawada',
            category='Team Lead',
            monthly_salary='24000.00',
            is_active=True,
        )

    def test_mandatory_monthly_salary_and_strict_visibility(self):
        # 1. Creating an employee without monthly_salary is rejected
        bad_res = self.client.post('/api/directory/', {
            'name': 'No Salary Staff',
            'username': 'nosalary',
            'password': '123',
            'branch': 'Vijayawada',
            'category': 'Staff',
        }, format='json', **self.admin_headers)
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('monthly_salary', bad_res.data)

        # 2. Creating with monthly_salary succeeds and returns monthly_salary
        ok_res = self.client.post('/api/directory/', {
            'name': 'Sanisetty Pranith',
            'username': 'spranith',
            'password': '123',
            'branch': 'Bhavanipuram',
            'category': 'Staff',
            'monthly_salary': '15000.00',
        }, format='json', **self.admin_headers)
        self.assertEqual(ok_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ok_res.data['monthly_salary'], '15000.00')

        # 3. Team Lead inspecting Directory cannot see OTHER employees' monthly_salary
        lead_headers = {
            'HTTP_X_USER_ROLE': 'team_lead',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'kiranlead',
        }
        dir_res = self.client.get('/api/directory/?branch=Vijayawada', **lead_headers)
        self.assertEqual(dir_res.status_code, status.HTTP_200_OK)
        for row in dir_res.data:
            if row['username'] == 'kiranlead':
                self.assertEqual(row['monthly_salary'], '24000.00')
            else:
                self.assertNotIn('monthly_salary', row)

    def test_pro_rated_salary_formula_and_summary_visibility(self):
        # Nov 2026 has 30 days -> 15000 / 30 = 500/day, 250/half-day
        AttendanceRecord.objects.create(employee=self.emp1, date=datetime.date(2026, 11, 1), branch='Vijayawada', status='PRESENT')
        AttendanceRecord.objects.create(employee=self.emp1, date=datetime.date(2026, 11, 2), branch='Vijayawada', status='PRESENT')
        AttendanceRecord.objects.create(
            employee=self.emp1,
            date=datetime.date(2026, 11, 3),
            branch='Vijayawada',
            status='HALF_DAY',
            debits='100.00',
            bonus='250.00',
            ot_hours='2.00',
            ot_wages='200.00',
        )
        # 2*500 + 1*250 - 100 + 250 + 200 = 1600.00
        manohar_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'manohar',
        }
        # Self summary works
        self_sum = self.client.get('/api/attendance/summary/?month=2026-11', **manohar_headers)
        self.assertEqual(self_sum.status_code, status.HTTP_200_OK)
        self.assertEqual(self_sum.data['days_in_month'], 30)
        self.assertEqual(self_sum.data['per_day_salary'], 500.0)
        self.assertEqual(self_sum.data['half_day_salary'], 250.0)
        self.assertEqual(self_sum.data['present_days'], 2)
        self.assertEqual(self_sum.data['half_days'], 1)
        self.assertEqual(self_sum.data['not_set_days'], 27)
        self.assertEqual(self_sum.data['earned_salary_till_date'], 1600.0)

        # Manohar cannot view Pranith's summary -> 403
        other_sum = self.client.get(f'/api/attendance/summary/?employee_id={self.emp2.id}&month=2026-11', **manohar_headers)
        self.assertEqual(other_sum.status_code, status.HTTP_403_FORBIDDEN)

        # Admin can view Pranith or Manohar summary
        admin_sum = self.client.get(f'/api/attendance/summary/?employee_id={self.emp1.id}&month=2026-11', **self.admin_headers)
        self.assertEqual(admin_sum.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_sum.data['earned_salary_till_date'], 1600.0)

    def test_anti_proxy_device_binding_geofence_and_self_only(self):
        # Configure Vijayawada geofence (100m radius)
        BranchOfficeConfig.objects.create(
            branch='Vijayawada',
            latitude=16.5062,
            longitude=80.6480,
            radius_meters=100,
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'manohar',
        }

        # 1. Proxy marking another employee's ID is blocked
        proxy_res = self.client.post('/api/attendance/check-in/', {
            'employee_id': self.emp2.id,
            'status': 'PRESENT',
            'device_id': 'dev-manohar-1',
            'latitude': 16.5062,
            'longitude': 80.6480,
        }, format='json', **staff_headers)
        self.assertEqual(proxy_res.status_code, status.HTTP_403_FORBIDDEN)

        # 2. Check-in from > 100m away (~50km away) is blocked even before binding? Actually device binds cleanly or blocked on geofence!
        far_res = self.client.post('/api/attendance/check-in/', {
            'status': 'PRESENT',
            'device_id': 'dev-manohar-1',
            'latitude': 16.9000,
            'longitude': 80.9000,
        }, format='json', **staff_headers)
        self.assertEqual(far_res.status_code, status.HTTP_403_FORBIDDEN)

        # 3. Valid check-in inside 100m binds device and succeeds
        ok_res = self.client.post('/api/attendance/check-in/', {
            'status': 'PRESENT',
            'device_id': 'dev-manohar-1',
            'latitude': 16.50625,
            'longitude': 80.64805,
        }, format='json', **staff_headers)
        self.assertEqual(ok_res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(ok_res.data['location_verified'])
        self.emp1.refresh_from_db()
        self.assertEqual(self.emp1.trusted_device_id, 'dev-manohar-1')

        # 4. Simulate next day login from a friend's unrecognized device -> blocked!
        AttendanceRecord.objects.filter(employee=self.emp1).delete()
        bad_dev_res = self.client.post('/api/attendance/check-in/', {
            'status': 'PRESENT',
            'device_id': 'friend-phone-999',
            'latitude': 16.5062,
            'longitude': 80.6480,
        }, format='json', **staff_headers)
        self.assertEqual(bad_dev_res.status_code, status.HTTP_403_FORBIDDEN)

        # 5. Admin resets bound device -> new device binds cleanly
        reset_res = self.client.post(f'/api/directory/{self.emp1.id}/reset-device/', {}, format='json', **self.admin_headers)
        self.assertEqual(reset_res.status_code, status.HTTP_200_OK)
        new_dev_res = self.client.post('/api/attendance/check-in/', {
            'status': 'HALF_DAY',
            'device_id': 'new-manohar-phone',
            'latitude': 16.5062,
            'longitude': 80.6480,
        }, format='json', **staff_headers)
        self.assertEqual(new_dev_res.status_code, status.HTTP_201_CREATED)

    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_expenses_locked_logged_by_and_receipt_upload(self):
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'manohar',
        }
        receipt = SimpleUploadedFile('tea_bill.jpg', b'fake-image-bytes', content_type='image/jpeg')
        res = self.client.post('/api/expenses/', {
            'amount': '1000.00',
            'expense_date': str(datetime.date.today()),
            'expense_time': '14:57',
            'remark': 'Tea & Snacks',
            'logged_by': 'Spoofed Name',  # Must be ignored/overridden server-side
            'receipt': receipt,
        }, format='multipart', **staff_headers)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['logged_by'], 'Manohar')
        self.assertEqual(res.data['logged_by_role'], 'staff')
        self.assertTrue(bool(res.data['receipt_url']))
        self.assertEqual(Expense.objects.count(), 1)

    def test_gateway_wallets_endpoint_accessible_to_staff_without_exposing_margins(self):
        Transaction.objects.create(
            branch='Vijayawada',
            payment_mode='BANKPAY',
            amount='10000.00',
            profit_made='30.00',
        )
        BillingTransaction.objects.create(
            branch='Vijayawada',
            total_bill_amount='50000.00',
            swipe_splits=[{'gateway': 'BANKPAY', 'amount': 20000, 'profit': 70}],
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'manohar',
        }
        res_swipe = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **staff_headers)
        self.assertEqual(res_swipe.status_code, status.HTTP_200_OK)
        self.assertEqual(res_swipe.data['total_balance'], 30.0)
        bankpay_swipe = next(w for w in res_swipe.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bankpay_swipe['wallet_title'], 'BANKPAY Wallet')
        self.assertEqual(bankpay_swipe['total_balance'], 30.0)
        self.assertNotIn('profit', str(res_swipe.data).lower())

        res_billing = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **staff_headers)
        self.assertEqual(res_billing.status_code, status.HTTP_200_OK)
        self.assertEqual(res_billing.data['total_balance'], 70.0)
        bankpay_bill = next(w for w in res_billing.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bankpay_bill['total_balance'], 70.0)
        self.assertNotIn('profit', str(res_billing.data).lower())

    def test_card_to_card_payment_validates_10_digit_phone_and_hides_profit_from_staff(self):
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'manohar',
        }
        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='20.00',
            sub_gateways=[{'name': 'N TRAVEL', 'charge_percent': 1.56}],
        )
        bad_res = self.client.post('/api/card-to-card/', {
            'branch': 'Vijayawada',
            'staff_name': 'Manohar',
            'customer_name': 'Ravi',
            'customer_phone': '98765432101',
            'source_card_bank': 'HDFC',
            'source_card_last4': '1111',
            'target_card_bank': 'ICICI',
            'target_card_last4': '2222',
            'gateway': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'principal_amount': '10000.00',
            'customer_charge_rate': '2.50',
        }, format='json', **staff_headers)
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid 10-digit mobile succeeds, calculates payout, and hides profit/our rate from Staff
        ok_res = self.client.post('/api/card-to-card/', {
            'branch': 'Vijayawada',
            'staff_name': 'Manohar',
            'customer_name': 'Ravi',
            'customer_phone': '9876543210',
            'source_card_bank': 'HDFC',
            'source_card_last4': '1111',
            'target_card_bank': 'ICICI',
            'target_card_last4': '2222',
            'gateway': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'principal_amount': '10000.00',
            'customer_charge_rate': '2.50',
        }, format='json', **staff_headers)
        self.assertEqual(ok_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ok_res.data['customer_payout_amount'], '9750.00')
        self.assertEqual(ok_res.data['our_charge_rate'], '1.56')
        self.assertNotIn('profit_made', ok_res.data)

    def test_wallet_topup_split_payout_and_pay_pending_reduces_wallet_balance(self):
        admin_headers = {
            'HTTP_X_USER_ROLE': 'admin',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'Administrator',
        }
        # 1. Load ₹30,000 into BANKPAY Wallet
        topup_res = self.client.post('/api/gateway-wallets/topup/', {
            'branch': 'Vijayawada',
            'gateway': 'BANKPAY',
            'entry_type': 'ADD',
            'amount': '30000.00',
            'note': 'Opening wallet balance',
        }, format='json', **admin_headers)
        self.assertEqual(topup_res.status_code, status.HTTP_201_CREATED)

        # 2. Swipe ₹50,000 via BANKPAY (₹100 profit) and pay customer ₹30,000 from BANKPAY -> ₹20,000 pending
        tx_res = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Manohar',
            'customer_name': 'Ravi',
            'amount': '50000.00',
            'source_id': '50000.00',
            'payment_mode': 'BANKPAY',
            'rate': '0.20',
            'original_charges': '0.00',
            'platform_charge': '0.00',
            'profit_made': '100.00',
            'payout_splits': [
                {'gateway': 'BANKPAY', 'payment_method': 'IMPS', 'amount': 30000}
            ],
        }, format='json', **admin_headers)
        self.assertEqual(tx_res.status_code, status.HTTP_201_CREATED)
        tx_id = tx_res.data['id']
        self.assertEqual(float(tx_res.data['total_customer_paid']), 30000.0)
        self.assertEqual(float(tx_res.data['pending_customer_payout']), 20000.0)

        # Check BANKPAY Wallet: ₹30,000 added + ₹100 swipe earned - ₹30,000 paid out = ₹100.00
        w_res1 = self.client.get('/api/gateway-wallets/?branch=Vijayawada', **admin_headers)
        self.assertEqual(w_res1.status_code, status.HTTP_200_OK)
        bp1 = next(w for w in w_res1.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bp1['added_balance'], 30000.0)
        self.assertEqual(bp1['paid_out'], 30000.0)
        self.assertEqual(bp1['total_balance'], 100.0)

        # 3. Pay remaining ₹20,000 from N1 PAY -> pending becomes 0 & N1 PAY wallet reduces by ₹20,000
        pay_res = self.client.post(f'/api/transactions/{tx_id}/add-payout/', {
            'gateway': 'N1 PAY',
            'payment_method': 'NEFT',
            'amount': '20000.00',
        }, format='json', **admin_headers)
        self.assertEqual(pay_res.status_code, status.HTTP_200_OK)
        self.assertEqual(float(pay_res.data['total_customer_paid']), 50000.0)
        self.assertEqual(float(pay_res.data['pending_customer_payout']), 0.0)
        self.assertEqual(len(pay_res.data['payout_splits']), 2)

        w_res2 = self.client.get('/api/gateway-wallets/?branch=Vijayawada', **admin_headers)
        n1_2 = next(w for w in w_res2.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_2['paid_out'], 20000.0)
        self.assertEqual(n1_2['total_balance'], -20000.0)

    def test_billing_customer_charges_employee_visibility_and_same_customer_debt_stacking(self):
        import datetime
        today = datetime.date.today()
        yesterday = today - datetime.timedelta(days=1)
        Directory.objects.create(
            name='G SANDEEP',
            username='gsandeep',
            password='pw',
            branch='Vijayawada',
            category='Staff',
            can_access_billing=True,
        )
        admin_headers = {
            'HTTP_X_USER_ROLE': 'admin',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'Administrator',
        }
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'gsandeep',
        }
        # Existing yesterday bill for PRANITH (9346097375) with ₹5,000 debt
        BillingTransaction.objects.create(
            branch='Vijayawada',
            date=yesterday,
            employee_name='M SUPRIYA',
            customer_name='PRANITH',
            customer_phone='9346097375',
            total_bill_amount='100000.00',
            cc_bank='HDFC',
            card_type='RUPAY',
            cc_last_4='9999',
        )
        # Sync yesterday's bill via Admin PATCH (₹5,000 DEBTS)
        y_bill = BillingTransaction.objects.first()
        y_res = self.client.patch(f'/api/billing/{y_bill.id}/', {
            'swipe_splits': [
                {'gateway': 'N1 PAY', 'sub_gateway': 'PG 1', 'amount': 100000, 'cust_rate': 5.0},
            ],
            'charges_payment_mode': 'DEBTS',
        }, format='json', **admin_headers)
        self.assertEqual(y_res.status_code, status.HTTP_200_OK)

        # Today's bill by Staff (G SANDEEP): 1 lakh bill, swipe 50k BANKPAY PG 33 @ 2.45% (1225) + 50k FINKEDA GOLD @ 3% (1500) = 2725 DEBTS
        b_today = BillingTransaction.objects.create(
            branch='Vijayawada',
            date=today,
            employee_name='G SANDEEP',
            customer_name='PRANITH',
            customer_phone='9346097375',
            total_bill_amount='100000.00',
            cc_bank='ICICI',
            card_type='VISA',
            cc_variant='Pulse',
            cc_last_4='4567',
        )
        patch_res = self.client.patch(f'/api/billing/{b_today.id}/', {
            'swipe_splits': [
                {'gateway': 'BANKPAY', 'sub_gateway': 'PG 33', 'amount': 50000, 'cust_rate': 2.45},
                {'gateway': 'FINKEDA', 'sub_gateway': 'GOLD', 'amount': 50000, 'cust_rate': 3.0},
            ],
            'charges_payment_mode': 'DEBTS',
        }, format='json', **staff_headers)
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(float(patch_res.data['total_customer_charges']), 2725.0)
        self.assertEqual(patch_res.data['charges_payment_mode'], 'DEBTS')
        # Profit stays hidden from staff, while total_customer_charges IS visible to staff
        self.assertNotIn('total_profit', patch_res.data)
        self.assertEqual(patch_res.data['swipe_splits'][0]['cust_charge'], 1225.0)
        self.assertEqual(patch_res.data['swipe_splits'][1]['cust_charge'], 1500.0)

        # Debts summary combines BOTH dates (5000 + 2725 = 7725) under ONE customer for PRANITH
        sum1 = self.client.get('/api/debts/summary/?branch=Vijayawada', **staff_headers)
        self.assertEqual(sum1.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sum1.data['customers']), 1)
        cust = sum1.data['customers'][0]
        self.assertEqual(cust['total_charged'], 7725.0)
        self.assertEqual(cust['pending_amount'], 7725.0)
        self.assertEqual(len(cust['charges']), 2)

        # Record customized partial payment of ₹5,000 -> pending becomes ₹2,725.00 & staff fetched from session
        pay_res = self.client.post('/api/debts/record-payment/', {
            'branch': 'Vijayawada',
            'customer_name': 'PRANITH',
            'customer_phone': '9346097375',
            'amount_paid': '5000.00',
            'payment_date': today.isoformat(),
            'payment_time': '11:30',
            'payment_mode': 'CASH',
        }, format='json', **staff_headers)
        self.assertEqual(pay_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(pay_res.data['staff_name'], 'G SANDEEP')

        sum2 = self.client.get('/api/debts/summary/?branch=Vijayawada', **staff_headers)
        self.assertEqual(sum2.data['customers'][0]['total_paid'], 5000.0)
        self.assertEqual(sum2.data['customers'][0]['pending_amount'], 2725.0)

    def test_customer_registration_kyc_upload_and_duplicate_card_or_bank_rejection(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'gsandeep',
        }
        aadhaar = SimpleUploadedFile('aadhaar.png', b'fake-aadhaar-img', content_type='image/png')
        pan = SimpleUploadedFile('pan.pdf', b'%PDF-1.4 fake-pan', content_type='application/pdf')

        # 1. Register new customer with Aadhaar, PAN, and first card HDFC [4567]
        reg_res = self.client.post('/api/registrations/', {
            'branch': 'Vijayawada',
            'full_name': 'Suresh Babu',
            'phone': '9123456780',
            'aadhaar_document': aadhaar,
            'pan_document': pan,
            'bank_name': 'HDFC',
            'card_network': 'RUPAY',
            'card_variant': 'Millennia',
            'last_4_digits': '4567',
        }, format='multipart', **staff_headers)
        self.assertEqual(reg_res.status_code, status.HTTP_201_CREATED)
        reg_id = reg_res.data['id']
        self.assertEqual(len(reg_res.data['cards']), 1)
        self.assertEqual(reg_res.data['cards'][0]['bank_name'], 'HDFC')
        self.assertIsNotNone(reg_res.data['aadhaar_document_url'])
        self.assertIsNotNone(reg_res.data['pan_document_url'])

        # Lookup finds registered customer without inflating previous_bills_count
        lk_res = self.client.get('/api/customer-lookup/?phone=9123456780', **staff_headers)
        self.assertEqual(lk_res.status_code, status.HTTP_200_OK)
        self.assertTrue(lk_res.data['found'])
        self.assertEqual(lk_res.data['customer_name'], 'Suresh Babu')
        self.assertEqual(lk_res.data['previous_bills_count'], 0)

        # 2. Duplicate last 4 digits [4567] rejected even with a different bank (SBI)
        dup_last4 = self.client.post(f'/api/registrations/{reg_id}/add-card/', {
            'bank_name': 'SBI',
            'card_network': 'VISA',
            'last_4_digits': '4567',
        }, format='json', **staff_headers)
        self.assertEqual(dup_last4.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('already exists', dup_last4.data['detail'])

        # 3. Same bank (HDFC) with different last 4 digits [9988] is ALLOWED & saved
        same_bank_new_card = self.client.post(f'/api/registrations/{reg_id}/add-card/', {
            'bank_name': 'HDFC',
            'card_network': 'VISA',
            'last_4_digits': '9988',
        }, format='json', **staff_headers)
        self.assertEqual(same_bank_new_card.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(same_bank_new_card.data['cards']), 2)

        # 4. Different bank (ICICI) + different last 4 [8899] also succeeds cleanly
        ok_card = self.client.post(f'/api/registrations/{reg_id}/add-card/', {
            'bank_name': 'ICICI',
            'card_network': 'VISA',
            'card_variant': 'Coral',
            'last_4_digits': '8899',
        }, format='json', **staff_headers)
        self.assertEqual(ok_card.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(ok_card.data['cards']), 3)

        # 5. Creating a Swipe transaction with another HDFC card [7766] auto-saves it to RegisteredCustomer cards
        swipe_res = self.client.post('/api/transactions/', {
            'date': str(datetime.date.today()),
            'branch': 'Vijayawada',
            'client_name': 'G SANDEEP',
            'customer_name': 'Suresh Babu',
            'title': 'Customer Phone: 9123456780',
            'payment_mode': 'BANKPAY',
            'amount': '10000.00',
            'rate': '2.00',
            'bank_issuer': 'HDFC',
            'network': 'VISA',
            'last_4_digits': '7766',
        }, format='json', **staff_headers)
        self.assertEqual(swipe_res.status_code, status.HTTP_201_CREATED)
        lk_after = self.client.get('/api/customer-lookup/?phone=9123456780', **staff_headers)
        self.assertTrue(any(c['last_4'] == '7766' and c['bank'] == 'HDFC' for c in lk_after.data['cards']))

    def test_swipe_wallet_settled_one_time_credit_and_payout_leaves_net_balance(self):
        PlatformCharge.objects.create(
            name='FINKEDA',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'GOLD', 'charge_percent': 2.0}],
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'gsandeep',
        }

        # Step 1: Save Swipe to FINKEDA Wallet (1,00,000 - 2% = 98,000 credited once)
        save_res = self.client.post('/api/transactions/', {
            'date': str(datetime.date.today()),
            'branch': 'Vijayawada',
            'client_name': 'G SANDEEP',
            'customer_name': 'Rajesh',
            'title': '9876543210',
            'bank_issuer': 'HDFC',
            'network': 'RUPAY',
            'last_4_digits': '1234',
            'amount': '100000.00',
            'rate': '3.00',
            'payment_mode': 'FINKEDA',
            'sub_gateway': 'GOLD',
            'wallet_settled': True,
            'payout_splits': [],
        }, format='json', **staff_headers)
        self.assertEqual(save_res.status_code, status.HTTP_201_CREATED)
        tx_id = save_res.data['id']
        self.assertTrue(save_res.data['wallet_settled'])
        self.assertEqual(float(save_res.data['settled_wallet_amount']), 98000.00)
        self.assertEqual(float(save_res.data['total_customer_paid']), 0.00)
        self.assertEqual(float(save_res.data['pending_customer_payout']), 97000.00)

        w1 = self.client.get('/api/gateway-wallets/?branch=Vijayawada', **staff_headers)
        self.assertEqual(w1.status_code, status.HTTP_200_OK)
        finkeda1 = next(w for w in w1.data['wallets'] if w['gateway'] == 'FINKEDA')
        self.assertEqual(finkeda1['total_balance'], 98000.0)

        # Step 2: Pay customer 97,000 from FINKEDA Wallet via PATCH -> wallet balance becomes 1,000 and settled amount stays locked
        patch_res = self.client.patch(f'/api/transactions/{tx_id}/', {
            'wallet_settled': True,
            'settled_wallet_amount': '196000.00',
            'payout_splits': [{'gateway': 'FINKEDA', 'payment_method': 'IMPS', 'amount': 97000}],
        }, format='json', **staff_headers)
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(float(patch_res.data['settled_wallet_amount']), 98000.00)
        self.assertEqual(float(patch_res.data['total_customer_paid']), 97000.00)
        self.assertEqual(float(patch_res.data['pending_customer_payout']), 0.00)

        w2 = self.client.get('/api/gateway-wallets/?branch=Vijayawada', **staff_headers)
        self.assertEqual(w2.status_code, status.HTTP_200_OK)
        finkeda2 = next(w for w in w2.data['wallets'] if w['gateway'] == 'FINKEDA')
        self.assertEqual(finkeda2['total_balance'], 1000.0)

    def test_partial_split_swipe_on_same_card_credits_multiple_wallets_and_rejects_overswipe(self):
        PlatformCharge.objects.create(
            name='FINKEDA',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'GOLD', 'charge_percent': 2.0}],
        )
        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='20.00',
            sub_gateways=[{'name': 'N TRAVEL', 'charge_percent': 1.56}],
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'gsandeep',
        }

        # 1. Customer asks to swipe 70k total on same card: Part 1 = 30k on FINKEDA (GOLD 2% -> 29,400 wallet credit)
        res1 = self.client.post('/api/transactions/', {
            'date': str(datetime.date.today()),
            'branch': 'Vijayawada',
            'client_name': 'G SANDEEP',
            'customer_name': 'Kiran',
            'title': '9876543210',
            'bank_issuer': 'HDFC',
            'network': 'RUPAY',
            'last_4_digits': '4567',
            'amount': '70000.00',
            'rate': '3.00',
            'payment_mode': 'FINKEDA',
            'sub_gateway': 'GOLD',
            'wallet_settled': True,
            'swipe_splits': [{'id': 1, 'gateway': 'FINKEDA', 'sub_gateway': 'GOLD', 'amount': 30000}],
            'payout_splits': [],
        }, format='json', **staff_headers)
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        tx_id = res1.data['id']
        self.assertEqual(float(res1.data['settled_wallet_amount']), 29400.00)
        self.assertEqual(len(res1.data['swipe_splits']), 1)
        # Staff sees our charge % (orig_rate) while profit stays hidden inside swipe_splits
        self.assertEqual(float(res1.data['swipe_splits'][0]['orig_rate']), 2.0)
        self.assertNotIn('profit', res1.data['swipe_splits'][0])

        # 2. Over-swiping beyond 70,000 target (30k + 50k = 80k) must be rejected
        bad_res = self.client.patch(f'/api/transactions/{tx_id}/', {
            'swipe_splits': [
                {'id': 1, 'gateway': 'FINKEDA', 'sub_gateway': 'GOLD', 'amount': 30000},
                {'id': 2, 'gateway': 'N1 PAY', 'sub_gateway': 'N TRAVEL', 'amount': 50000},
            ],
            'wallet_settled': True,
        }, format='json', **staff_headers)
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Part 2 = 40k on N1 PAY (N TRAVEL 1.56% + ₹20 IMPS = 39,356 wallet credit)
        res2 = self.client.patch(f'/api/transactions/{tx_id}/', {
            'swipe_splits': [
                {'id': 1, 'gateway': 'FINKEDA', 'sub_gateway': 'GOLD', 'amount': 30000},
                {'id': 2, 'gateway': 'N1 PAY', 'sub_gateway': 'N TRAVEL', 'amount': 40000},
            ],
            'wallet_settled': True,
        }, format='json', **staff_headers)
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res2.data['swipe_splits']), 2)
        self.assertEqual(float(res2.data['settled_wallet_amount']), 68756.00)

        w = self.client.get('/api/gateway-wallets/?branch=Vijayawada', **staff_headers)
        self.assertEqual(w.status_code, status.HTTP_200_OK)
        finkeda_w = next(x for x in w.data['wallets'] if x['gateway'] == 'FINKEDA')
        n1_w = next(x for x in w.data['wallets'] if x['gateway'] == 'N1 PAY')
        self.assertEqual(finkeda_w['total_balance'], 29400.0)
        self.assertEqual(n1_w['total_balance'], 39356.0)

    def test_backfill_option_b_migration_preserves_empty_splits_and_settles_wallet(self):
        import importlib
        from django.apps import apps

        mig = importlib.import_module('ledger_api.migrations.0020_backfill_wallet_settlement_option_b')
        tx = Transaction.objects.create(
            branch='Vijayawada',
            payment_mode='BANK PAY',
            amount='100000.00',
            rate='3.00',
            original_charges='2.00',
            platform_charge='0.00',
            profit_made='1000.00',
            wallet_settled=False,
            payout_splits=[],
        )
        mig.backfill_wallet_settlement_option_b(apps, None)
        tx.refresh_from_db()
        self.assertTrue(tx.wallet_settled)
        self.assertEqual(float(tx.settled_wallet_amount), 98000.00)
        self.assertEqual(tx.payout_splits, [])
        self.assertEqual(float(tx.total_customer_paid), 0.00)
        self.assertEqual(float(tx.pending_customer_payout), 97000.00)

    def test_per_person_scoping_shows_only_logged_in_staff_transactions(self):
        Directory.objects.create(
            name='Lakshmi',
            username='lakshmi',
            password='pw1',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='15000.00',
        )
        today = datetime.date.today()
        tx_lakshmi = Transaction.objects.create(
            branch='Vijayawada',
            date=today,
            client_name='Lakshmi',
            customer_name='Cust A',
            amount='10000.00',
        )
        tx_manohar = Transaction.objects.create(
            branch='Vijayawada',
            date=today,
            client_name='Manohar',
            customer_name='Cust B',
            amount='20000.00',
        )

        lakshmi_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'lakshmi',
        }
        res_lakshmi = self.client.get('/api/transactions/', **lakshmi_headers)
        self.assertEqual(res_lakshmi.status_code, status.HTTP_200_OK)
        ids = [t['id'] for t in res_lakshmi.data]
        self.assertIn(tx_lakshmi.id, ids)
        self.assertNotIn(tx_manohar.id, ids)

        # Admin still sees both
        res_admin = self.client.get('/api/transactions/?branch=Vijayawada', **self.admin_headers)
        admin_ids = [t['id'] for t in res_admin.data]
        self.assertIn(tx_lakshmi.id, admin_ids)
        self.assertIn(tx_manohar.id, admin_ids)

    def test_staff_billing_access_restricted_until_admin_enables(self):
        lakshmi = Directory.objects.create(
            name='Lakshmi',
            username='lakshmi',
            password='pw1',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='15000.00',
            can_access_billing=False,
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'lakshmi',
        }
        # Existing customer bill so 0-bill approval isn't the blocker
        BillingTransaction.objects.create(
            branch='Vijayawada',
            customer_name='Existing',
            customer_phone='9876543210',
            cc_last_4='1234',
            total_bill_amount='20000.00',
        )

        # Blocked by default
        perm1 = self.client.get('/api/my-permissions/', **staff_headers)
        self.assertFalse(perm1.data['can_access_billing'])
        blocked = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'employee_name': 'Lakshmi',
            'customer_name': 'Existing',
            'customer_phone': '9876543210',
            'cc_last_4': '1234',
            'total_bill_amount': '10000.00',
        }, format='json', **staff_headers)
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

        # Admin grants access via Directory toggle
        toggle = self.client.patch(f'/api/directory/{lakshmi.id}/', {'can_access_billing': True}, format='json', **self.admin_headers)
        self.assertEqual(toggle.status_code, status.HTTP_200_OK)
        self.assertTrue(toggle.data['can_access_billing'])

        perm2 = self.client.get('/api/my-permissions/', **staff_headers)
        self.assertTrue(perm2.data['can_access_billing'])

        allowed = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'employee_name': 'Lakshmi',
            'customer_name': 'Existing',
            'customer_phone': '9876543210',
            'cc_last_4': '1234',
            'total_bill_amount': '10000.00',
        }, format='json', **staff_headers)
        self.assertEqual(allowed.status_code, status.HTTP_201_CREATED)

    def test_separate_wallets_and_card_to_card_wallet_balance_formula(self):
        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'N TRAVEL', 'charge_percent': 2.0}],
        )
        # 1. Credit Swipe ₹100,000 @ our 2%, cust 3% -> settled 98,000 - payout 97,000 = +1,000 in SWIPE wallet
        self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Manohar',
            'customer_name': 'Cust 1',
            'amount': '100000.00',
            'rate': '3.00',
            'payment_mode': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'wallet_settled': True,
            'payout_splits': [{'gateway': 'N1 PAY', 'payment_method': 'IMPS', 'amount': 97000}],
        }, format='json', **self.admin_headers)

        # 2. Card to Card ₹50,000 @ our 2%, cust 3% -> settled 49,000 - payout 48,500 = +500 in SAME SWIPE wallet
        c2c_res = self.client.post('/api/card-to-card/', {
            'branch': 'Vijayawada',
            'staff_name': 'Manohar',
            'customer_name': 'Cust 2',
            'customer_phone': '9876543210',
            'source_card_bank': 'HDFC',
            'source_card_last4': '1111',
            'target_card_bank': 'ICICI',
            'target_card_last4': '2222',
            'gateway': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'principal_amount': '50000.00',
            'customer_charge_rate': '3.00',
        }, format='json', **self.admin_headers)
        self.assertEqual(c2c_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(float(c2c_res.data['settled_wallet_amount']), 49000.0)
        self.assertEqual(float(c2c_res.data['customer_payout_amount']), 48500.0)

        # 3. Billing topup ₹50,000 + bill paid ₹20,000 -> BILLING wallet is completely separate (30,000)
        self.client.post('/api/gateway-wallets/topup/', {
            'branch': 'Vijayawada',
            'wallet_scope': 'BILLING',
            'gateway': 'N1 PAY',
            'entry_type': 'ADD',
            'amount': '50000.00',
        }, format='json', **self.admin_headers)
        self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'employee_name': 'Kiran Lead',
            'customer_name': 'Bill Cust',
            'total_bill_amount': '20000.00',
            'bill_splits': [{'id': 1, 'gateway': 'N1 PAY', 'amount': 20000}],
        }, format='json', **self.admin_headers)

        w_swipe = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **self.admin_headers)
        n1_swipe = next(w for w in w_swipe.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_swipe['total_balance'], 1500.0)

        w_bill = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **self.admin_headers)
        n1_bill = next(w for w in w_bill.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_bill['total_balance'], 30000.0)

    def test_edit_credit_swipe_and_card_to_card_recomputes_totals(self):
        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'N TRAVEL', 'charge_percent': 2.0}],
        )
        tx_res = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Manohar',
            'customer_name': 'Ravi',
            'amount': '10000.00',
            'rate': '3.00',
            'original_charges': '2.00',
            'platform_charge': '0.00',
            'profit_made': '100.00',
            'payment_mode': 'N1 PAY',
            'wallet_settled': True,
        }, format='json', **self.admin_headers)
        tx_id = tx_res.data['id']

        # Edit swipe amount from 10,000 to 20,000
        edit_tx = self.client.patch(f'/api/transactions/{tx_id}/', {
            'amount': '20000.00',
            'rate': '3.00',
            'original_charges': '2.00',
            'platform_charge': '0.00',
            'profit_made': '200.00',
        }, format='json', **self.admin_headers)
        self.assertEqual(edit_tx.status_code, status.HTTP_200_OK)
        self.assertEqual(float(edit_tx.data['settled_wallet_amount']), 19600.0)
        self.assertEqual(edit_tx.data['source_id'], '19400.00')

        # Create and edit Card to Card
        c2c_res = self.client.post('/api/card-to-card/', {
            'branch': 'Vijayawada',
            'staff_name': 'Manohar',
            'customer_name': 'Ravi',
            'customer_phone': '9876543210',
            'source_card_bank': 'HDFC',
            'source_card_last4': '1111',
            'target_card_bank': 'ICICI',
            'target_card_last4': '2222',
            'gateway': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'principal_amount': '10000.00',
            'customer_charge_rate': '3.00',
        }, format='json', **self.admin_headers)
        c2c_id = c2c_res.data['id']
        edit_c2c = self.client.patch(f'/api/card-to-card/{c2c_id}/', {
            'principal_amount': '20000.00',
            'customer_charge_rate': '3.50',
        }, format='json', **self.admin_headers)
        self.assertEqual(edit_c2c.status_code, status.HTTP_200_OK)
        self.assertEqual(float(edit_c2c.data['customer_payout_amount']), 19300.0)
        self.assertEqual(float(edit_c2c.data['settled_wallet_amount']), 19600.0)

    def test_pending_transaction_drafts_autosave_power_cut_recovery(self):
        lakshmi_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'lakshmi',
        }
        other_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'manohar',
        }
        save_res = self.client.post('/api/pending-drafts/autosave/', {
            'draft_key': 'swipe_vja_lakshmi_1',
            'branch': 'Vijayawada',
            'entry_type': 'SWIPE',
            'staff_name': 'Lakshmi',
            'customer_name': 'Power Cut Cust',
            'customer_phone': '9876543210',
            'amount': '45000.00',
            'gateway': 'N1 PAY',
            'form_data': {'principalAmount': '45000', 'last4Digits': '4567'},
        }, format='json', **lakshmi_headers)
        self.assertEqual(save_res.status_code, status.HTTP_200_OK)

        # Lakshmi sees her draft; Manohar does NOT
        list_l = self.client.get('/api/pending-drafts/', **lakshmi_headers)
        self.assertEqual(len(list_l.data), 1)
        self.assertEqual(list_l.data[0]['customer_name'], 'Power Cut Cust')

        list_m = self.client.get('/api/pending-drafts/', **other_headers)
        self.assertEqual(len(list_m.data), 0)

        # Discard clears it
        disc = self.client.post('/api/pending-drafts/discard/', {'draft_key': 'swipe_vja_lakshmi_1'}, format='json', **lakshmi_headers)
        self.assertEqual(disc.status_code, status.HTTP_200_OK)
        self.assertEqual(len(self.client.get('/api/pending-drafts/', **lakshmi_headers).data), 0)

    def test_backfill_0023_applies_98k_minus_97k_for_existing_swipe_and_c2c_not_billing(self):
        import importlib
        from django.apps import apps

        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'N TRAVEL', 'charge_percent': 2.0}],
        )
        # 1. Existing un-settled Swipe: 1,00,000 @ our 2%, cust 3%
        tx_old = Transaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 11, 29),
            payment_mode='N1 PAY',
            amount='100000.00',
            rate='3.00',
            original_charges='2.00',
            platform_charge='0.00',
            profit_made='1000.00',
            wallet_settled=False,
            payout_splits=[],
        )
        # 2. Existing pre-cutoff Swipe from 0020 (settled=98k, payout_splits=[])
        tx_0020 = Transaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 12, 1),
            payment_mode='N1 PAY',
            amount='100000.00',
            rate='3.00',
            source_id='97000.00',
            original_charges='2.00',
            platform_charge='0.00',
            profit_made='1000.00',
            wallet_settled=True,
            settled_wallet_amount='98000.00',
            payout_splits=[],
            total_customer_paid='0.00',
            pending_customer_payout='97000.00',
        )
        # 3. Existing Card-to-Card: 1,00,000 @ our 2%, cust 3%, settled=0
        c2c_old = CardToCardPayment.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 12, 1),
            staff_name='Lakshmi',
            customer_name='C2C Old',
            customer_phone='9876543210',
            gateway='N1 PAY',
            principal_amount='100000.00',
            customer_charge_rate='3.00',
            customer_payout_amount='97000.00',
            our_charge_rate='2.00',
            platform_charge='0.00',
            profit_made='1000.00',
            settled_wallet_amount='0.00',
        )
        # 4. Existing Bill Payment (must NOT be touched by Swipe/C2C backfill)
        bill_old = BillingTransaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 12, 1),
            customer_name='Bill Cust',
            total_bill_amount='50000.00',
            bill_splits=[{'id': 1, 'gateway': 'N1 PAY', 'amount': 50000}],
            swipe_splits=[{'id': 1, 'gateway': 'N1 PAY', 'amount': 50000, 'orig_rate': 2.0, 'pg_charges': 1000}],
        )

        mig23 = importlib.import_module('ledger_api.migrations.0023_backfill_existing_swipe_and_c2c_wallets')
        mig23.backfill_existing_swipe_and_c2c_wallets(apps, None)

        tx_old.refresh_from_db()
        tx_0020.refresh_from_db()
        c2c_old.refresh_from_db()
        bill_old.refresh_from_db()

        self.assertEqual(float(tx_old.settled_wallet_amount), 98000.0)
        self.assertEqual(float(tx_old.total_customer_paid), 97000.0)
        self.assertEqual(float(tx_old.pending_customer_payout), 0.0)
        self.assertEqual(float(tx_0020.total_customer_paid), 97000.0)
        self.assertEqual(float(tx_0020.pending_customer_payout), 0.0)
        self.assertEqual(float(c2c_old.settled_wallet_amount), 98000.0)
        self.assertEqual(float(c2c_old.total_customer_paid), 97000.0)
        self.assertEqual(float(c2c_old.pending_customer_payout), 0.0)

        w_swipe = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **self.admin_headers)
        n1_swipe = next(w for w in w_swipe.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_swipe['earned_balance'], 294000.0)
        self.assertEqual(n1_swipe['paid_out'], 291000.0)
        self.assertEqual(n1_swipe['total_balance'], 3000.0)

        w_bill = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **self.admin_headers)
        n1_bill = next(w for w in w_bill.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_bill['total_balance'], -1000.0)

    def test_two_step_swipe_and_c2c_save_before_customer_charges_98k_then_97k_payout(self):
        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'N TRAVEL', 'charge_percent': 2.0}],
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'manohar',
        }

        # 1. Swipe Step 1 Save (before customer charges % entered) -> +98,000 in N1 PAY wallet
        s1 = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Manohar',
            'customer_name': 'Ravi',
            'amount': '100000.00',
            'rate': '0.00',
            'payment_mode': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'wallet_settled': True,
            'payout_splits': [],
        }, format='json', **staff_headers)
        self.assertEqual(s1.status_code, status.HTTP_201_CREATED)
        tx_id = s1.data['id']
        self.assertEqual(float(s1.data['settled_wallet_amount']), 98000.0)

        w1 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **staff_headers)
        n1_1 = next(w for w in w1.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_1['total_balance'], 98000.0)

        # 2. Swipe Step 2 Payout (Customer Charges 3% -> 97,000) -> 98k - 97k = 1,000 remaining
        s2 = self.client.patch(f'/api/transactions/{tx_id}/', {
            'rate': '3.00',
            'source_id': '97000.00',
            'payout_splits': [{'gateway': 'N1 PAY', 'payment_method': 'IMPS', 'amount': 97000}],
        }, format='json', **staff_headers)
        self.assertEqual(s2.status_code, status.HTTP_200_OK)
        self.assertEqual(float(s2.data['settled_wallet_amount']), 98000.0)
        self.assertEqual(float(s2.data['pending_customer_payout']), 0.0)

        w2 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **staff_headers)
        n1_2 = next(w for w in w2.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_2['total_balance'], 1000.0)

        # 3. C2C Step 1 Save (1L through N1 PAY @ 2%, payout_splits=[]) -> +98,000 added (1,000 + 98,000 = 99,000)
        c1 = self.client.post('/api/card-to-card/', {
            'branch': 'Vijayawada',
            'staff_name': 'Manohar',
            'customer_name': 'Kiran',
            'customer_phone': '9876543210',
            'source_card_bank': 'HDFC',
            'source_card_last4': '1111',
            'gateway': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'principal_amount': '100000.00',
            'customer_charge_rate': '0.00',
            'payout_splits': [],
        }, format='json', **staff_headers)
        self.assertEqual(c1.status_code, status.HTTP_201_CREATED)
        c2c_id = c1.data['id']
        self.assertEqual(float(c1.data['settled_wallet_amount']), 98000.0)

        w3 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **staff_headers)
        n1_3 = next(w for w in w3.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_3['total_balance'], 99000.0)

        # 4. C2C Step 2 Payout (Customer Charges 3% -> 97,000) -> 99,000 - 97,000 = 2,000 remaining
        c2 = self.client.patch(f'/api/card-to-card/{c2c_id}/', {
            'customer_charge_rate': '3.00',
            'customer_payout_amount': '97000.00',
            'target_card_bank': 'ICICI',
            'target_card_last4': '2222',
            'payout_gateway': 'N1 PAY',
            'payout_splits': [{'gateway': 'N1 PAY', 'payment_method': 'IMPS', 'amount': 97000}],
        }, format='json', **staff_headers)
        self.assertEqual(c2.status_code, status.HTTP_200_OK)
        self.assertEqual(float(c2.data['settled_wallet_amount']), 98000.0)
        self.assertEqual(float(c2.data['total_customer_paid']), 97000.0)

        w4 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **staff_headers)
        n1_4 = next(w for w in w4.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_4['total_balance'], 2000.0)

    def test_billing_wallet_flow_and_0024_backfill(self):
        import importlib
        from django.apps import apps

        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'N TRAVEL', 'charge_percent': 2.0}],
        )
        PlatformCharge.objects.create(
            name='BANKPAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'QR', 'charge_percent': 2.0}],
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'team_lead',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'kiranlead',
        }

        # 1. Top up 1,00,000 in BILLING wallet for N1 PAY
        self.client.post('/api/gateway-wallets/topup/', {
            'branch': 'Vijayawada',
            'wallet_scope': 'BILLING',
            'gateway': 'N1 PAY',
            'entry_type': 'ADD',
            'amount': '100000.00',
        }, format='json', **self.admin_headers)

        # 2. Pay 1,00,000 credit card bill from N1 PAY -> N1 PAY Billing Wallet becomes 0
        b_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'employee_name': 'Kiran Lead',
            'customer_name': 'Bill Wallet Cust',
            'customer_phone': '9876543210',
            'total_bill_amount': '100000.00',
            'bill_splits': [{'id': 1, 'gateway': 'N1 PAY', 'amount': 100000}],
        }, format='json', **staff_headers)
        self.assertEqual(b_res.status_code, status.HTTP_201_CREATED)
        bill_id = b_res.data['id']

        wb1 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **staff_headers)
        n1_b1 = next(w for w in wb1.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_b1['paid_out'], 100000.0)
        self.assertEqual(n1_b1['total_balance'], 0.0)

        # 3. Swipe 1,00,000 back through N1 PAY (2% fee -> 98,000 settled) -> N1 PAY Billing Wallet becomes 98,000
        s_res = self.client.patch(f'/api/billing/{bill_id}/', {
            'swipe_splits': [{'id': 1, 'gateway': 'N1 PAY', 'sub_gateway': 'N TRAVEL', 'amount': 100000, 'cust_rate': 3.0}],
        }, format='json', **staff_headers)
        self.assertEqual(s_res.status_code, status.HTTP_200_OK)
        self.assertEqual(s_res.data['swipe_splits'][0]['settled_amount'], 98000.0)
        self.assertEqual(float(s_res.data['swipe_splits'][0]['orig_rate']), 2.0)
        self.assertNotIn('profit', s_res.data['swipe_splits'][0])

        wb2 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **staff_headers)
        n1_b2 = next(w for w in wb2.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(n1_b2['earned_balance'], 98000.0)
        self.assertEqual(n1_b2['total_balance'], 98000.0)

        # 4. Existing historical BillingTransaction backfill (0024)
        hist1 = BillingTransaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 11, 28),
            customer_name='Hist Bill 1',
            mode_of_pay='BANKPAY',
            total_bill_amount='100000.00',
            total_paid_amount='100000.00',
            total_swipe_amount='100000.00',
            customer_rate='3.00',
            our_rate='2.00',
            total_pg_charges='2000.00',
            total_profit='1000.00',
            bill_splits=[],
            swipe_splits=[],
        )
        hist2 = BillingTransaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 11, 29),
            customer_name='Hist Bill 2',
            total_bill_amount='50000.00',
            bill_splits=[{'id': 1, 'gateway': 'BANKPAY', 'amount': 50000}],
            swipe_splits=[{'id': 1, 'gateway': 'BANKPAY', 'amount': 50000, 'cust_rate': 3.0, 'profit': 500}],
        )

        mig24 = importlib.import_module('ledger_api.migrations.0024_backfill_existing_billing_wallets')
        mig24.backfill_existing_billing_wallets(apps, None)
        hist1.refresh_from_db()
        hist2.refresh_from_db()

        self.assertEqual(hist1.bill_splits[0]['gateway'], 'BANKPAY')
        self.assertEqual(hist1.bill_splits[0]['amount'], 100000.0)
        self.assertEqual(hist1.swipe_splits[0]['settled_amount'], 98000.0)
        self.assertEqual(hist2.swipe_splits[0]['settled_amount'], 49000.0)

        wb3 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **self.admin_headers)
        bp_b = next(w for w in wb3.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bp_b['paid_out'], 150000.0)
        self.assertEqual(bp_b['earned_balance'], 147000.0)
        self.assertEqual(bp_b['total_balance'], -3000.0)

    def test_0025_sync_previous_swipe_and_c2c_wallet_profits_matches_each_tx_profit(self):
        import importlib
        from django.apps import apps

        PlatformCharge.objects.create(
            name='BANKPAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'QR', 'charge_percent': 2.0}],
        )
        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'N TRAVEL', 'charge_percent': 2.0}],
        )

        # 1. Old Credit Swipe where 0020 had set settled=100,000 (orig=0) & empty payout_splits -> profit=1,000
        tx1 = Transaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 11, 20),
            client_name='Manohar',
            customer_name='Hist Swipe 1',
            payment_mode='BANKPAY',
            amount='100000.00',
            rate='3.00',
            source_id='97000.00',
            original_charges='0.00',
            platform_charge='0.00',
            profit_made='1000.00',
            wallet_settled=True,
            settled_wallet_amount='100000.00',
            payout_splits=[],
        )

        # 2. Credit Swipe on 2026-12-02 skipped by 0023 (wallet_settled=True, payout_splits=[]) -> profit=1,200
        tx2 = Transaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 12, 2),
            client_name='Manohar',
            customer_name='Today Earlier Swipe',
            payment_mode='BANKPAY',
            amount='100000.00',
            rate='3.20',
            source_id='96800.00',
            original_charges='2.00',
            platform_charge='0.00',
            profit_made='1200.00',
            wallet_settled=True,
            settled_wallet_amount='98000.00',
            payout_splits=[],
        )

        # 3. Legacy C2C where settled_wallet_amount was wrongly principal=50,000 & no payout_splits -> profit=500
        c2c1 = CardToCardPayment.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 12, 2),
            staff_name='Manohar',
            customer_name='Hist C2C 1',
            gateway='N1 PAY',
            sub_gateway='N TRAVEL',
            principal_amount='50000.00',
            customer_charge_rate='3.00',
            customer_payout_amount='48500.00',
            our_charge_rate='0.00',
            platform_charge='0.00',
            profit_made='500.00',
            wallet_settled=True,
            settled_wallet_amount='50000.00',
            payout_splits=[],
        )

        mig25 = importlib.import_module('ledger_api.migrations.0025_sync_previous_swipe_and_c2c_wallet_profits')
        mig25.sync_previous_swipe_and_c2c_wallet_profits(apps, None)

        tx1.refresh_from_db()
        tx2.refresh_from_db()
        c2c1.refresh_from_db()

        self.assertEqual(float(tx1.settled_wallet_amount), 98000.0)
        self.assertEqual(float(tx1.total_customer_paid), 97000.0)
        self.assertEqual(float(tx2.settled_wallet_amount), 98000.0)
        self.assertEqual(float(tx2.total_customer_paid), 96800.0)
        self.assertEqual(float(c2c1.settled_wallet_amount), 49000.0)
        self.assertEqual(float(c2c1.total_customer_paid), 48500.0)

        w_res = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **self.admin_headers)
        self.assertEqual(w_res.status_code, status.HTTP_200_OK)
        bp = next(w for w in w_res.data['wallets'] if w['gateway'] == 'BANKPAY')
        n1 = next(w for w in w_res.data['wallets'] if w['gateway'] == 'N1 PAY')
        # BANKPAY = tx1 profit (1,000) + tx2 profit (1,200) = 2,200
        self.assertEqual(bp['total_balance'], 2200.0)
        # N1 PAY = c2c1 profit (500) = 500
        self.assertEqual(n1['total_balance'], 500.0)

    def test_0026_fix_negative_wallet_discrepancies_and_audit_command(self):
        import importlib
        import io
        from django.apps import apps
        from django.core.management import call_command

        # 1. Transaction where rate=0 while source_id=97,000 -> profit_made had become -1,600 and 0025 lowered settled to 95,400
        tx_neg = Transaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 11, 25),
            client_name='Manohar',
            customer_name='Digiseva Fix',
            payment_mode='DIGISEVA',
            amount='100000.00',
            rate='0.00',
            source_id='97000.00',
            original_charges='1.60',
            platform_charge='20.00',
            profit_made='-1620.00',
            wallet_settled=True,
            settled_wallet_amount='95380.00',
            payout_splits=[{'gateway': 'DIGISEVA', 'payment_method': 'IMPS', 'amount': 97000, 'added_by': 'Backfill'}],
            total_customer_paid='97000.00',
        )

        # 2. Partial swipe (50k out of 100k) where 0025 backfilled full 97k payout
        tx_partial = Transaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 12, 2),
            client_name='Manohar',
            customer_name='Partial Fix',
            payment_mode='N1 PAY',
            amount='100000.00',
            rate='3.00',
            source_id='97000.00',
            wallet_settled=True,
            settled_wallet_amount='49000.00',
            swipe_splits=[{'id': 1, 'gateway': 'N1 PAY', 'amount': 50000, 'settled_amount': 49000}],
            payout_splits=[{'gateway': 'N1 PAY', 'payment_method': 'IMPS', 'amount': 97000, 'added_by': 'Backfill'}],
            total_customer_paid='97000.00',
        )

        mig26 = importlib.import_module('ledger_api.migrations.0026_fix_negative_wallet_discrepancies')
        mig26.fix_negative_wallet_discrepancies(apps, None)

        tx_neg.refresh_from_db()
        tx_partial.refresh_from_db()

        self.assertEqual(float(tx_neg.rate), 3.0)
        self.assertEqual(float(tx_neg.settled_wallet_amount), 98380.0)
        self.assertEqual(float(tx_neg.profit_made), 1380.0)
        self.assertEqual(float(tx_partial.total_customer_paid), 48500.0)
        self.assertEqual(float(tx_partial.pending_customer_payout), 48500.0)

        w_res = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **self.admin_headers)
        dg = next(w for w in w_res.data['wallets'] if w['gateway'] == 'DIGISEVA')
        n1 = next(w for w in w_res.data['wallets'] if w['gateway'] == 'N1 PAY')
        self.assertEqual(dg['total_balance'], 1380.0)
        self.assertEqual(n1['total_balance'], 500.0)

        out = io.StringIO()
        call_command('audit_wallets', branch='Vijayawada', stdout=out)
        self.assertIn('Wallet Audit Summary', out.getvalue())
        self.assertIn('DIGISEVA', out.getvalue())

    def test_billing_customer_payout_deducts_from_billing_wallet_and_supports_add_payout(self):
        PlatformCharge.objects.create(
            name='BANKPAY',
            charge_type='flat',
            charge_value='0.00',
            sub_gateways=[{'name': 'QR', 'charge_percent': 2.0}],
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'team_lead',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'kiranlead',
        }
        # 1. Create Bill + Pay 50k from BANKPAY + Swipe 100k on BANKPAY (+98k) => +48k remaining
        b_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'employee_name': 'Kiran Lead',
            'customer_name': 'Roll Payout Cust',
            'customer_phone': '9876543210',
            'total_bill_amount': '100000.00',
            'bill_splits': [{'id': 1, 'gateway': 'BANKPAY', 'amount': 50000}],
            'swipe_splits': [{'id': 1, 'gateway': 'BANKPAY', 'sub_gateway': 'QR', 'amount': 100000, 'cust_rate': 3.0}],
        }, format='json', **staff_headers)
        self.assertEqual(b_res.status_code, status.HTTP_201_CREATED)
        bill_id = b_res.data['id']

        w1 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **staff_headers)
        bp1 = next(w for w in w1.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bp1['total_balance'], 48000.0)

        # 2. Section 4: Pay 30k now out of 47k customer payout (leaving 17k pending)
        p1 = self.client.patch(f'/api/billing/{bill_id}/', {
            'customer_payout_amount': '47000.00',
            'payout_gateway': 'BANKPAY',
            'payout_dest': 'IMPS',
            'payout_splits': [{'gateway': 'BANKPAY', 'payment_method': 'IMPS', 'amount': 30000}],
        }, format='json', **staff_headers)
        self.assertEqual(p1.status_code, status.HTTP_200_OK)
        self.assertEqual(float(p1.data['total_customer_paid']), 30000.0)
        self.assertEqual(float(p1.data['pending_customer_payout']), 17000.0)

        w2 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **staff_headers)
        bp2 = next(w for w in w2.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bp2['total_balance'], 18000.0)

        # 3. Pay remaining 17k via add-payout -> BANKPAY wallet ends at 1,000.00
        p2 = self.client.post(f'/api/billing/{bill_id}/add-payout/', {
            'gateway': 'BANKPAY',
            'payment_method': 'UPI',
            'amount': '17000.00',
        }, format='json', **staff_headers)
        self.assertEqual(p2.status_code, status.HTTP_200_OK)
        self.assertEqual(float(p2.data['total_customer_paid']), 47000.0)
        self.assertEqual(float(p2.data['pending_customer_payout']), 0.0)

        w3 = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=BILLING', **staff_headers)
        bp3 = next(w for w in w3.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bp3['total_balance'], 1000.0)

    def test_customer_lookup_returns_cards_list_for_phone(self):
        Transaction.objects.create(
            branch='Vijayawada',
            date=datetime.date(2026, 12, 2),
            client_name='Pranith',
            customer_name='SYED MUZEEB',
            payment_mode='BANKPAY',
            amount='25000.00',
            bank_issuer='HDFC',
            network='RUPAY',
            last_4_digits='0982',
            title='Vijayawada - SYED MUZEEB - 9052019786',
            payout_dest='9052019786',
        )
        res = self.client.get('/api/customer-lookup/?phone=9052019786', **self.admin_headers)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data['found'])
        self.assertEqual(res.data['cc_last_4'], '0982')
        self.assertEqual(res.data['cc_bank'], 'HDFC')
        self.assertIn({'last_4': '0982', 'bank': 'HDFC', 'network': 'RUPAY', 'variant': ''}, res.data['cards'])

    def test_cash_wallet_scope_and_bank_account_details_persistence(self):
        # 1. Add ₹1,00,000 Cash Inflow via topup endpoint
        topup_res = self.client.post('/api/gateway-wallets/topup/', {
            'branch': 'Vijayawada',
            'wallet_scope': 'CASH',
            'gateway': 'CASH',
            'entry_type': 'ADD',
            'amount': '100000.00',
            'note': 'Opening cash box',
        }, format='json', **self.admin_headers)
        self.assertEqual(topup_res.status_code, status.HTTP_201_CREATED)

        # 2. Swipe paid out in CASH should debit Cash wallet and NOT deduct BANKPAY Website Wallet
        tx_cash = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Pranith',
            'customer_name': 'Cash Cust',
            'payment_mode': 'BANKPAY',
            'amount': '50000.00',
            'rate': '3.00',
            'original_charges': '2.00',
            'wallet_settled': True,
            'payout_splits': [{'gateway': 'CASH', 'payment_method': 'CASH', 'amount': 48500}],
        }, format='json', **self.admin_headers)
        self.assertEqual(tx_cash.status_code, status.HTTP_201_CREATED)

        # 3. Swipe paid via Bank Transfer preserves account_no, ifsc, bank_name, account_holder_name
        tx_bank = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Pranith',
            'customer_name': 'Bank Cust',
            'payment_mode': 'N1 PAY',
            'amount': '20000.00',
            'rate': '3.00',
            'original_charges': '2.00',
            'wallet_settled': True,
            'payout_splits': [{
                'gateway': 'N1 PAY',
                'payment_method': 'IMPS',
                'amount': 19400,
                'account_no': '1234567890',
                'ifsc': 'HDFC0001234',
                'bank_name': 'HDFC',
                'account_holder_name': 'BANK CUST',
            }],
        }, format='json', **self.admin_headers)
        self.assertEqual(tx_bank.status_code, status.HTTP_201_CREATED)
        self.assertEqual(tx_bank.data['payout_splits'][0]['account_no'], '1234567890')
        self.assertEqual(tx_bank.data['payout_splits'][0]['ifsc'], 'HDFC0001234')

        # 4. Verify BANKPAY Website Wallet keeps full ₹49,000 (not deducted by CASH payout)
        swipe_wallets = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=SWIPE', **self.admin_headers)
        bp = next(w for w in swipe_wallets.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bp['total_balance'], 49000.0)

        # 5. Verify Cash Wallet Balance = 1,00,000 - 48,500 = 51,500
        cash_wallet = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=CASH', **self.admin_headers)
        self.assertEqual(cash_wallet.status_code, status.HTTP_200_OK)
        self.assertEqual(cash_wallet.data['added_inflow'], 100000.0)
        self.assertEqual(cash_wallet.data['swipe_cash_debit'], 48500.0)
        self.assertEqual(cash_wallet.data['total_balance'], 51500.0)

    def test_billing_swipe_with_charges_validation_and_enrichment(self):
        PlatformCharge.objects.update_or_create(
            name='BANKPAY',
            defaults={
                'charge_type': 'flat',
                'charge_value': '0.00',
                'sub_gateways': [{'name': 'QR', 'charge_percent': 2.0}],
            },
        )
        bill = BillingTransaction.objects.create(
            branch='Vijayawada',
            employee_name='NITHIN',
            customer_name='SURESH',
            customer_phone='9876543210',
            total_bill_amount='50000.00',
            bill_splits=[{'id': 1, 'amount': 50000, 'gateway': 'BANKPAY', 'date': str(datetime.date.today())}],
        )

        # Swipe With Charges: 50,000 + 4% (2,000) + 4% on 2,000 (80) = 52,080 allowed even though 52,080 > 50,000 bill due
        patch_res = self.client.patch(
            f'/api/billing/{bill.id}/',
            {
                'swipe_splits': [
                    {
                        'id': 10,
                        'amount': 52080,
                        'base_amount': 50000,
                        'with_charges': True,
                        'swipe_mode': 'WITH_CHARGES',
                        'gateway': 'BANKPAY',
                        'sub_gateway': 'QR',
                        'payment_method': 'IMPS',
                        'cust_rate': 4,
                    }
                ],
                'charges_payment_mode': 'WEB_GATEWAY',
            },
            format='json',
            **self.admin_headers,
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        sw = patch_res.data['swipe_splits'][0]
        self.assertEqual(sw['cust_charge'], 2080.0)
        self.assertEqual(sw['pg_charges'], 1041.6)  # 2% of 52080
        self.assertEqual(sw['profit'], 1038.4)  # 2080 - 1041.6
        self.assertEqual(sw['settled_amount'], 51038.4)
        self.assertEqual(float(patch_res.data['total_customer_charges']), 2080.0)
        self.assertEqual(patch_res.data['charges_payment_mode'], 'WEB_GATEWAY')

        # Principal exceeding total_bill_amount is still rejected
        bad_res = self.client.patch(
            f'/api/billing/{bill.id}/',
            {
                'swipe_splits': [
                    {
                        'id': 11,
                        'amount': 63000,
                        'base_amount': 60000,
                        'with_charges': True,
                        'swipe_mode': 'WITH_CHARGES',
                        'gateway': 'BANKPAY',
                        'sub_gateway': 'QR',
                        'cust_rate': 5,
                    }
                ],
            },
            format='json',
            **self.admin_headers,
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_qr_wallet_scope_tracks_manual_inflow_bill_qr_charges_debt_qr_and_debits(self):
        # 1. Manual QR Inflow (+10,000)
        topup_res = self.client.post('/api/gateway-wallets/topup/', {
            'branch': 'Vijayawada',
            'wallet_scope': 'QR',
            'gateway': 'CENTRAL_QR',
            'entry_type': 'ADD',
            'amount': '10000.00',
            'note': 'Opening Central QR balance',
        }, format='json', **self.admin_headers)
        self.assertEqual(topup_res.status_code, status.HTTP_201_CREATED)

        # 2. BillingTransaction with charges collected via CENTRAL_QR (+2,500) and a bill_split paid via CENTRAL QR (-3,000)
        BillingTransaction.objects.create(
            branch='Vijayawada',
            date=datetime.date.today(),
            employee_name='NITHIN',
            customer_name='QR Bill Cust',
            total_bill_amount='50000.00',
            bill_splits=[{'id': 1, 'amount': 3000, 'gateway': 'CENTRAL QR', 'date': str(datetime.date.today())}],
            total_customer_charges='2500.00',
            charges_payment_mode='CENTRAL_QR',
        )

        # 3. Debt payment collected via CENTRAL_QR (+1,500)
        CustomerDebtPayment.objects.create(
            branch='Vijayawada',
            customer_name='QR Debt Cust',
            customer_phone='9876543210',
            staff_name='NITHIN',
            amount_paid='1500.00',
            payment_date=datetime.date.today(),
            payment_mode='CENTRAL_QR',
        )

        # 4. Swipe payout sent via CENTRAL QR (-4,000)
        self.client.post('/api/transactions/', {
            'date': str(datetime.date.today()),
            'branch': 'Vijayawada',
            'client_name': 'NITHIN',
            'customer_name': 'QR Swipe Cust',
            'payment_mode': 'BANKPAY',
            'amount': '5000.00',
            'rate': '2.00',
            'original_charges': '1.00',
            'wallet_settled': True,
            'payout_splits': [{'gateway': 'CENTRAL QR', 'payment_method': 'UPI', 'amount': 4000}],
        }, format='json', **self.admin_headers)

        qr_wallet = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=QR', **self.admin_headers)
        self.assertEqual(qr_wallet.status_code, status.HTTP_200_OK)
        self.assertEqual(qr_wallet.data['wallet_scope'], 'QR')
        self.assertEqual(qr_wallet.data['added_inflow'], 10000.0)
        self.assertEqual(qr_wallet.data['bill_qr_inflow'], 2500.0)
        self.assertEqual(qr_wallet.data['debt_qr_inflow'], 1500.0)
        self.assertEqual(qr_wallet.data['swipe_qr_debit'], 4000.0)
        self.assertEqual(qr_wallet.data['bill_qr_debit'], 3000.0)
        # 10,000 + 2,500 + 1,500 - 4,000 - 3,000 = 7,000
        self.assertEqual(qr_wallet.data['total_balance'], 7000.0)
        self.assertEqual(len(qr_wallet.data['debt_qr_payments']), 1)

    def test_bank_accounts_wallet_to_account_transfer_and_attendance_checkout(self):
        # 1. Create two destination bank accounts and transfer money from BANKPAY Wallet
        acc1 = self.client.post('/api/bank-accounts/', {
            'branch': 'Vijayawada',
            'bank_name': 'HDFC BANK',
            'account_no': '50100123456789',
            'ifsc_code': 'HDFC0001234',
            'account_holder_name': 'FAST CASH ENTERPRISES',
        }, format='json', **self.admin_headers)
        self.assertEqual(acc1.status_code, status.HTTP_201_CREATED)

        acc2 = self.client.post('/api/bank-accounts/', {
            'branch': 'Vijayawada',
            'bank_name': 'ICICI BANK',
            'account_no': '000901234567',
            'ifsc_code': 'ICIC0000009',
            'account_holder_name': 'MAIN ACCOUNT',
        }, format='json', **self.admin_headers)
        self.assertEqual(acc2.status_code, status.HTTP_201_CREATED)

        list_acc = self.client.get('/api/bank-accounts/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(list_acc.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_acc.data), 2)

        # Top up 50,000 then transfer 18,000 to acc1
        self.client.post('/api/gateway-wallets/topup/', {
            'branch': 'Vijayawada',
            'wallet_scope': 'SWIPE',
            'gateway': 'BANKPAY',
            'entry_type': 'ADD',
            'amount': '50000.00',
        }, format='json', **self.admin_headers)
        tr_res = self.client.post('/api/gateway-wallets/topup/', {
            'branch': 'Vijayawada',
            'wallet_scope': 'SWIPE',
            'gateway': 'BANKPAY',
            'entry_type': 'DEDUCT',
            'amount': '18000.00',
            'bank_account_id': acc1.data['id'],
        }, format='json', **self.admin_headers)
        self.assertEqual(tr_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(tr_res.data['bank_name'], 'HDFC BANK')
        self.assertEqual(tr_res.data['account_no'], '50100123456789')
        self.assertEqual(tr_res.data['ifsc_code'], 'HDFC0001234')

        ledger_res = self.client.get('/api/wallet-ledger/?branch=Vijayawada&entry_type=DEDUCT', **self.admin_headers)
        self.assertEqual(ledger_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(ledger_res.data), 1)
        self.assertEqual(float(ledger_res.data[0]['amount']), 18000.0)

        # 2. Staff Attendance Check-Out (Out / Logout Time) requires Check-In first, enforces anti-proxy, and prevents duplicate check-out
        Directory.objects.create(
            name='Checkout Staff',
            username='checkout_staff',
            password='pw',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='20000.00',
        )
        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'checkout_staff',
            'HTTP_X_DEVICE_ID': 'dev-checkout-1',
        }
        # Reject check-out before check-in
        early_out = self.client.post('/api/attendance/check-out/', {'device_id': 'dev-checkout-1'}, format='json', **staff_headers)
        self.assertEqual(early_out.status_code, status.HTTP_400_BAD_REQUEST)

        # Check-in succeeds
        in_res = self.client.post('/api/attendance/check-in/', {'status': 'PRESENT', 'device_id': 'dev-checkout-1'}, format='json', **staff_headers)
        self.assertEqual(in_res.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(in_res.data['check_out_time'])

        # Proxy device check-out blocked
        bad_out = self.client.post('/api/attendance/check-out/', {'device_id': 'other-dev'}, format='json', HTTP_X_USER_ROLE='staff', HTTP_X_USER_BRANCH='Vijayawada', HTTP_X_USER_NAME='checkout_staff', HTTP_X_DEVICE_ID='other-dev')
        self.assertEqual(bad_out.status_code, status.HTTP_403_FORBIDDEN)

        # Valid check-out records check_out_time
        out_res = self.client.post('/api/attendance/check-out/', {'device_id': 'dev-checkout-1', 'remarks': 'Going home'}, format='json', **staff_headers)
        self.assertEqual(out_res.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(out_res.data['check_out_time'])
        self.assertEqual(out_res.data['check_out_remarks'], 'Going home')

        # Duplicate check-out blocked for staff
        dup_out = self.client.post('/api/attendance/check-out/', {'device_id': 'dev-checkout-1'}, format='json', **staff_headers)
        self.assertEqual(dup_out.status_code, status.HTTP_400_BAD_REQUEST)

    def test_billing_include_pending_swipe_persists(self):
        created = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'date': str(datetime.date.today()),
            'employee_name': 'Nithin',
            'customer_name': 'Pending Swipe Cust',
            'customer_phone': '9999988888',
            'total_bill_amount': '100295.00',
            'bill_splits': [{'id': 1, 'gateway': 'DIGISEVA', 'amount': 100295, 'date': str(datetime.date.today())}],
            'swipe_splits': [{'id': 10, 'gateway': 'N1 PAY', 'sub_gateway': 'QR', 'amount': 99995, 'cust_rate': 2.5, 'orig_rate': 0.79}],
            'total_customer_charges': '2499.87',
            'charges_payment_mode': 'CASH',
            'include_pending_swipe': False,
        }, format='json', **self.admin_headers)
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertFalse(created.data['include_pending_swipe'])

        patched = self.client.patch(f"/api/billing/{created.data['id']}/", {
            'total_customer_charges': '2799.87',
            'charges_payment_mode': 'CASH',
            'include_pending_swipe': True,
        }, format='json', **self.admin_headers)
        self.assertEqual(patched.status_code, status.HTTP_200_OK)
        self.assertTrue(patched.data['include_pending_swipe'])
        self.assertEqual(float(patched.data['total_customer_charges']), 2799.87)

        fetched = self.client.get(f"/api/billing/{created.data['id']}/", **self.admin_headers)
        self.assertEqual(fetched.status_code, status.HTTP_200_OK)
        self.assertTrue(fetched.data['include_pending_swipe'])

    def test_qr_account_details_multicard_splits_and_admin_password_reset(self):
        # 1. Billing & Debt QR account details persist
        bill_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'date': str(datetime.date.today()),
            'employee_name': 'Nithin',
            'customer_name': 'QR Acc Cust',
            'customer_phone': '9111222333',
            'total_bill_amount': '20000.00',
            'total_customer_charges': '500.00',
            'charges_payment_mode': 'CENTRAL_QR',
            'charges_qr_account': 'HDFC QR - FastCash',
        }, format='json', **self.admin_headers)
        self.assertEqual(bill_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(bill_res.data['charges_qr_account'], 'HDFC QR - FastCash')

        debt_res = self.client.post('/api/debts/record-payment/', {
            'branch': 'Vijayawada',
            'customer_name': 'QR Acc Cust',
            'customer_phone': '9111222333',
            'amount_paid': '500.00',
            'payment_mode': 'CENTRAL_QR',
            'qr_account_details': 'SBI QR - Branch 1',
        }, format='json', **self.admin_headers)
        self.assertEqual(debt_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(debt_res.data['qr_account_details'], 'SBI QR - Branch 1')

        # 2. Multi-card swipe splits preserve card_last4 & bank_issuer
        multi_res = self.client.post('/api/transactions/', {
            'date': str(datetime.date.today()),
            'branch': 'Vijayawada',
            'client_name': 'Nithin',
            'customer_name': 'Multi Card User',
            'title': '9111222333',
            'amount': '70000.00',
            'rate': '2.00',
            'payment_mode': 'N1 PAY',
            'bank_issuer': 'HDFC, SBI',
            'last_4_digits': '1111, 2222',
            'wallet_settled': True,
            'swipe_splits': [
                {'id': 1, 'gateway': 'N1 PAY', 'amount': 30000, 'card_last4': '1111', 'bank_issuer': 'HDFC', 'network': 'RUPAY'},
                {'id': 2, 'gateway': 'N1 PAY', 'amount': 40000, 'card_last4': '2222', 'bank_issuer': 'SBI', 'network': 'VISA'},
            ],
        }, format='json', **self.admin_headers)
        self.assertEqual(multi_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(multi_res.data['swipe_splits']), 2)
        self.assertEqual(multi_res.data['swipe_splits'][0]['card_last4'], '1111')
        self.assertEqual(multi_res.data['swipe_splits'][1]['bank_issuer'], 'SBI')

        # 3. Admin password recovery code + reset + management command
        set_rec = self.client.post('/api/admin-password/', {
            'password': 'InitialAdminPass',
            'recovery_code': 'FC-RECOVER-77',
        }, format='json')
        self.assertEqual(set_rec.status_code, status.HTTP_200_OK)
        self.assertTrue(set_rec.data['has_recovery_code'])

        bad_reset = self.client.post('/api/admin-password/reset/', {
            'recovery_code': 'WRONG-CODE',
            'new_password': 'Hacked',
        }, format='json')
        self.assertEqual(bad_reset.status_code, status.HTTP_401_UNAUTHORIZED)

        ok_reset = self.client.post('/api/admin-password/reset/', {
            'recovery_code': 'FC-RECOVER-77',
            'new_password': 'RecoveredAdmin2026',
        }, format='json')
        self.assertEqual(ok_reset.status_code, status.HTTP_200_OK)

        login_after = self.client.post('/api/login/', {
            'username': 'admin',
            'password': 'RecoveredAdmin2026',
        }, format='json')
        self.assertEqual(login_after.status_code, status.HTTP_200_OK)

        from django.core.management import call_command
        call_command('reset_admin_password', 'CmdResetPass99')
        login_cmd = self.client.post('/api/login/', {
            'username': 'admin',
            'password': 'CmdResetPass99',
        }, format='json')
        self.assertEqual(login_cmd.status_code, status.HTTP_200_OK)
        self.assertIn('token', login_cmd.data)

    def test_qa_enhancements_slabs_reversals_cash_qr_payroll_comms_audit(self):
        # 1. Non-admin blocked from /api/admin-password/ & staff blocked from /api/platform-charges/
        lead_headers = {'HTTP_X_USER_ROLE': 'team_lead', 'HTTP_X_USER_BRANCH': 'Vijayawada', 'HTTP_X_USER_NAME': 'kiran'}
        staff_headers = {'HTTP_X_USER_ROLE': 'staff', 'HTTP_X_USER_BRANCH': 'Vijayawada', 'HTTP_X_USER_NAME': 'nithin'}
        self.assertEqual(self.client.get('/api/admin-password/', **lead_headers).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post('/api/admin-password/', {'password': 'x'}, format='json', **staff_headers).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post('/api/platform-charges/', {'name': 'HACKGW', 'charge_value': 10}, format='json', **staff_headers).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 2. Slab MDR & International Surcharge + Reversal zeroing profit & creating AuditLog
        gw_res = self.client.post('/api/platform-charges/', {
            'name': 'GLOBALPAY',
            'charge_type': 'flat',
            'charge_value': '20.00',
            'sub_gateways': [{'name': 'STD', 'charge_percent': 1.50}],
            'network_rates': {'AMEX': 2.50, 'INTERNATIONAL_SURCHARGE': 1.00},
            'slab_rules': [{'min_amount': 50000, 'max_amount': 200000, 'extra_percent': 0.25, 'flat_fee': 10.00}],
        }, format='json', **self.admin_headers)
        self.assertEqual(gw_res.status_code, status.HTTP_201_CREATED)

        tx_res = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Nithin',
            'customer_name': 'Intl Swipe',
            'payment_mode': 'GLOBALPAY',
            'sub_gateway': 'STD',
            'network': 'VISA',
            'card_region': 'INTERNATIONAL',
            'terminal_mode': 'TAP_NFC',
            'amount': '100000.00',
            'rate': '4.00',
            'wallet_settled': True,
        }, format='json', **staff_headers)
        self.assertEqual(tx_res.status_code, status.HTTP_201_CREATED)
        # 1.50 (STD) + 1.00 (INTL) + 0.25 (SLAB) = 2.75%; fee = 20 + 10 = 30
        self.assertEqual(tx_res.data['original_charges'], '2.75')
        self.assertEqual(tx_res.data['card_region'], 'INTERNATIONAL')
        self.assertEqual(tx_res.data['terminal_mode'], 'TAP_NFC')

        rev_res = self.client.post(f"/api/transactions/{tx_res.data['id']}/set-settlement/", {
            'settlement_status': 'REVERSED',
            'utr_reference': 'UTR-REV-101',
        }, format='json', **self.admin_headers)
        self.assertEqual(rev_res.status_code, status.HTTP_200_OK)
        self.assertEqual(rev_res.data['settlement_status'], 'REVERSED')
        self.assertEqual(rev_res.data['profit_made'], '0.00')
        self.assertFalse(rev_res.data['wallet_settled'])

        # 3. Utility Billing category & refund status
        bill_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'employee_name': 'Kiran',
            'customer_name': 'Utility Cust',
            'customer_phone': '9988776655',
            'bill_category': 'ELECTRICITY',
            'biller_name': 'APSPDCL',
            'consumer_id': 'SC-998811',
            'billing_cycle': 'Dec 2026',
            'receipt_ref': 'BBPS-1122',
            'total_bill_amount': '5000.00',
            'cc_last_4': '4321',
        }, format='json', **self.admin_headers)
        self.assertEqual(bill_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(bill_res.data['bill_category'], 'ELECTRICITY')
        self.assertEqual(bill_res.data['consumer_id'], 'SC-998811')

        # 4. Expenses default PENDING for staff/team lead -> Admin approves -> deducts Cash Drawer
        emp = Directory.objects.create(name='Nithin', username='nithin', branch='Vijayawada', category='Staff', monthly_salary='31000.00')
        exp_res = self.client.post('/api/expenses/', {
            'branch': 'Vijayawada',
            'amount': '500.00',
            'category': 'TRAVEL',
            'payment_source': 'CASH_DRAWER',
            'remark': 'Fuel',
        }, format='json', **staff_headers)
        self.assertEqual(exp_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(exp_res.data['status'], 'PENDING')
        app_exp = self.client.post(f"/api/expenses/{exp_res.data['id']}/set-status/", {'status': 'APPROVED'}, format='json', **self.admin_headers)
        self.assertEqual(app_exp.status_code, status.HTTP_200_OK)
        self.assertEqual(app_exp.data['status'], 'APPROVED')

        # Debt cash inflow + Cash Shift Close variance + QR UTR reconcile
        self.client.post('/api/debts/record-payment/', {
            'branch': 'Vijayawada',
            'customer_name': 'Debt User',
            'customer_phone': '9123456780',
            'amount_paid': '2000.00',
            'payment_mode': 'CASH',
            'payment_date': str(datetime.date.today()),
        }, format='json', **staff_headers)
        cash_w = self.client.get(f'/api/gateway-wallets/?branch=Vijayawada&wallet_scope=CASH&date={datetime.date.today()}', **self.admin_headers)
        self.assertEqual(cash_w.data['debt_cash_inflow'], 2000.0)
        self.assertEqual(cash_w.data['expense_cash_debit'], 500.0)
        self.assertEqual(cash_w.data['total_balance'], 1500.0)

        shift_res = self.client.post('/api/cash-shifts/', {
            'branch': 'Vijayawada',
            'opening_balance': '0.00',
            'expected_closing': '1500.00',
            'physical_counted': '1400.00',
            'remarks': '₹100 short',
        }, format='json', **staff_headers)
        self.assertEqual(shift_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(shift_res.data['status'], 'VARIANCE_ALERT')
        self.assertEqual(shift_res.data['variance'], '-100.00')

        qr_top = self.client.post('/api/gateway-wallets/topup/', {
            'branch': 'Vijayawada',
            'wallet_scope': 'QR',
            'gateway': 'CENTRAL_QR',
            'entry_type': 'ADD',
            'amount': '3000.00',
            'qr_account_details': 'HDFC QR',
        }, format='json', **staff_headers)
        self.assertEqual(qr_top.data['reconciliation_status'], 'PENDING')
        rec_res = self.client.post(f"/api/wallet-ledger/{qr_top.data['id']}/reconcile/", {
            'reconciliation_status': 'MATCHED',
            'utr_reference': 'UTR654321',
        }, format='json', **self.admin_headers)
        self.assertEqual(rec_res.status_code, status.HTTP_200_OK)
        self.assertTrue(rec_res.data['reconciled'])

        # 5. Salary Payout generation (with paid HOLIDAY) & payout + Consolidated Profit Report
        AttendanceRecord.objects.create(employee=emp, branch='Vijayawada', date=datetime.date(2026, 12, 1), status='PRESENT')
        AttendanceRecord.objects.create(employee=emp, branch='Vijayawada', date=datetime.date(2026, 12, 2), status='HOLIDAY')
        gen_sal = self.client.post('/api/salary-payouts/generate-month/', {
            'branch': 'Vijayawada',
            'month': '2026-12',
            'commission_percent': 0,
        }, format='json', **self.admin_headers)
        self.assertEqual(gen_sal.status_code, status.HTTP_200_OK)
        nithin_row = next(r for r in gen_sal.data if r['employee_name'] == 'Nithin')
        self.assertEqual(nithin_row['base_earned'], '2000.00')
        pay_sal = self.client.post(f"/api/salary-payouts/{nithin_row['id']}/record-payment/", {
            'amount': '1000.00',
            'payment_mode': 'CASH',
            'paid_date': str(datetime.date.today()),
        }, format='json', **self.admin_headers)
        self.assertEqual(pay_sal.status_code, status.HTTP_200_OK)
        self.assertEqual(pay_sal.data['payout_status'], 'PARTIAL')

        pnl_res = self.client.get('/api/profit-report/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(pnl_res.status_code, status.HTTP_200_OK)
        self.assertEqual(pnl_res.data['total_expenses'], 500.0)
        self.assertEqual(pnl_res.data['total_salaries_paid'], 1000.0)

        # 6. Communications + AuditLog
        msg_res = self.client.post('/api/messages/', {
            'branch': 'Vijayawada',
            'message_type': 'CLARIFICATION',
            'recipient_role': 'TEAM_LEAD',
            'subject': 'Need approval #1',
            'body': 'Customer waiting',
            'requires_ack': True,
        }, format='json', **staff_headers)
        self.assertEqual(msg_res.status_code, status.HTTP_201_CREATED)
        ack_res = self.client.post(f"/api/messages/{msg_res.data['id']}/acknowledge/", {}, format='json', **lead_headers)
        self.assertEqual(ack_res.status_code, status.HTTP_200_OK)
        self.assertIn('kiran', ack_res.data['acknowledged_by'])
        rep_res = self.client.post(f"/api/messages/{msg_res.data['id']}/reply/", {'text': 'Approved now'}, format='json', **lead_headers)
        self.assertEqual(len(rep_res.data['replies']), 1)

        audit_res = self.client.get('/api/audit-logs/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(audit_res.status_code, status.HTTP_200_OK)
        self.assertGreater(len(audit_res.data), 0)


class OperationalControlsTestCase(TestCase):
    def setUp(self):
        from decimal import Decimal
        self.client = APIClient()
        self.admin_emp = Directory.objects.create(
            name='Admin Master',
            username='admin',
            category='Admin',
            branch='Vijayawada',
            is_active=True,
        )
        self.tl_emp = Directory.objects.create(
            name='Kiran TL',
            username='kirantl',
            category='Team Lead',
            branch='Vijayawada',
            is_active=True,
        )
        self.staff_emp = Directory.objects.create(
            name='Raju Staff',
            username='rajustaff',
            category='Staff',
            branch='Vijayawada',
            is_active=True,
        )
        self.other_staff = Directory.objects.create(
            name='Other BVP',
            username='otherbvp',
            category='Staff',
            branch='Bhavanipuram',
            is_active=True,
        )
        self.admin_headers = {
            'HTTP_X_USER_ROLE': 'admin',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'admin',
        }
        self.tl_headers = {
            'HTTP_X_USER_ROLE': 'team_lead',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'kirantl',
        }
        self.staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'rajustaff',
        }

    def test_transaction_timestamps_and_inactivity_notifications(self):
        from django.utils import timezone
        from .models import InactivityAlert, AuditLog

        tx_res = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'title': 'Swipe Customer One',
            'customer_name': 'Customer One',
            'amount': '10000.00',
            'rate': '2.00',
            'payment_mode': 'N1 PAY',
            'date': str(datetime.date.today()),
        }, format='json', **self.staff_headers)
        self.assertEqual(tx_res.status_code, status.HTTP_201_CREATED)
        self.assertIsNotNone(tx_res.data.get('created_at'))
        self.assertEqual(tx_res.data.get('created_by_role'), 'staff')

        self.staff_emp.refresh_from_db()
        self.assertIsNotNone(self.staff_emp.last_activity_at)

        cfg_res = self.client.patch('/api/inactivity/config/', {
            'threshold_minutes': 180,
            'work_start_hour': 0,
            'work_end_hour': 24,
            'enabled': True,
        }, format='json', **self.admin_headers)
        self.assertEqual(cfg_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cfg_res.data['threshold_minutes'], 180)

        four_hours_ago = timezone.now() - datetime.timedelta(hours=4)
        self.staff_emp.last_activity_at = four_hours_ago
        self.staff_emp.save(update_fields=['last_activity_at'])

        denied_staff = self.client.get('/api/inactivity/alerts/', **self.staff_headers)
        self.assertEqual(denied_staff.status_code, status.HTTP_403_FORBIDDEN)

        alert_res_1 = self.client.get('/api/inactivity/alerts/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(alert_res_1.status_code, status.HTTP_200_OK)
        # Both Vijayawada staff without attendance today receive Absent alerts (Kiran TL Absent & Raju Staff Absent)
        self.assertEqual(alert_res_1.data['active_count'], 2)
        self.assertEqual(len(alert_res_1.data['alerts']), 2)
        staff_alert = next(a for a in alert_res_1.data['alerts'] if a['employee'] == self.staff_emp.id)
        tl_alert = next(a for a in alert_res_1.data['alerts'] if a['employee'] == self.tl_emp.id)
        self.assertEqual(staff_alert['alert_type'], 'ABSENT')
        self.assertEqual(staff_alert['display_title'], 'Raju Staff Absent')
        self.assertEqual(tl_alert['alert_type'], 'ABSENT')
        self.assertEqual(tl_alert['display_title'], 'Kiran TL Absent')
        alert_id = staff_alert['id']
        self.assertGreaterEqual(staff_alert['idle_minutes'], 239)

        alert_res_2 = self.client.get('/api/inactivity/alerts/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(alert_res_2.status_code, status.HTTP_200_OK)
        self.assertEqual(InactivityAlert.objects.filter(employee=self.staff_emp).count(), 1)

        ack_res = self.client.post(f'/api/inactivity/alerts/{alert_id}/acknowledge/', {
            'note': 'Checked with branch',
        }, format='json', **self.admin_headers)
        self.assertEqual(ack_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ack_res.data['status'], 'ACKNOWLEDGED')

        c2c_res = self.client.post('/api/card-to-card/', {
            'branch': 'Vijayawada',
            'date': str(datetime.date.today()),
            'customer_name': 'C2C Test',
            'customer_phone': '9876543210',
            'source_card_bank': 'HDFC',
            'source_card_last4': '1234',
            'target_card_bank': 'SBI',
            'target_card_last4': '5678',
            'gateway': 'N1 PAY',
            'principal_amount': '15000.00',
            'customer_charge_rate': '2.00',
        }, format='json', **self.staff_headers)
        self.assertEqual(c2c_res.status_code, status.HTTP_201_CREATED)
        self.assertIsNotNone(c2c_res.data.get('created_at'))
        self.assertEqual(InactivityAlert.objects.get(id=alert_id).status, 'RESOLVED')
        self.assertTrue(AuditLog.objects.filter(action='ACKNOWLEDGE', entity_type='InactivityAlert').exists())

    def test_inactivity_absent_present_3h30m_and_day_end_clear(self):
        from django.utils import timezone
        from zoneinfo import ZoneInfo
        from .models import InactivityAlert

        ist = ZoneInfo('Asia/Kolkata')
        today_ist = timezone.now().astimezone(ist).date()

        # Configure 3.5h (210 mins) threshold, active all day
        self.client.patch('/api/inactivity/config/', {
            'threshold_minutes': 210,
            'work_start_hour': 0,
            'work_end_hour': 24,
        }, format='json', **self.admin_headers)

        # 1. No attendance marked -> Absent alert shown immediately
        res_absent = self.client.get('/api/inactivity/alerts/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(res_absent.status_code, status.HTTP_200_OK)
        tl_alert = next(a for a in res_absent.data['alerts'] if a['employee'] == self.tl_emp.id)
        self.assertEqual(tl_alert['alert_type'], 'ABSENT')
        self.assertEqual(tl_alert['display_title'], 'Kiran TL Absent')

        # 2. Mark employee Present 2 hours ago -> ABSENT alert clears, NO idle alert yet (< 3.5h)
        two_hrs_ago = timezone.now() - datetime.timedelta(hours=2)
        att = AttendanceRecord.objects.create(
            employee=self.tl_emp,
            branch='Vijayawada',
            date=today_ist,
            status='PRESENT',
        )
        AttendanceRecord.objects.filter(id=att.id).update(check_in_time=two_hrs_ago)
        res_under = self.client.get('/api/inactivity/alerts/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(
            [a for a in res_under.data['alerts'] if a['employee'] == self.tl_emp.id],
            [],
        )

        # 3. Present check-in 3h 40m ago -> IDLE alert triggers counting from check_in_time
        over_3h30 = timezone.now() - datetime.timedelta(minutes=220)
        AttendanceRecord.objects.filter(id=att.id).update(check_in_time=over_3h30)
        res_idle = self.client.get('/api/inactivity/alerts/?branch=Vijayawada', **self.admin_headers)
        tl_idle = next(a for a in res_idle.data['alerts'] if a['employee'] == self.tl_emp.id)
        self.assertEqual(tl_idle['alert_type'], 'IDLE')
        self.assertEqual(tl_idle['display_title'], 'Kiran TL')
        self.assertGreaterEqual(tl_idle['idle_minutes'], 219)

        # 4. Shift/day ends -> all active idle/absent alerts are cleared automatically
        now_hr = timezone.now().astimezone(ist).hour
        # Pick a shift window strictly outside current hour
        if now_hr >= 2:
            s_hr, e_hr = 0, 1
        else:
            s_hr, e_hr = 10, 12
        self.client.patch('/api/inactivity/config/', {
            'threshold_minutes': 210,
            'work_start_hour': s_hr,
            'work_end_hour': e_hr,
        }, format='json', **self.admin_headers)
        res_ended = self.client.get('/api/inactivity/alerts/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(res_ended.status_code, status.HTTP_200_OK)
        self.assertTrue(res_ended.data['shift_ended'])
        self.assertEqual(res_ended.data['active_count'], 0)
        self.assertEqual(len(res_ended.data['alerts']), 0)
        self.assertEqual(InactivityAlert.objects.filter(status='ACTIVE').count(), 0)

    def test_backdated_entry_permission_and_admin_override(self):
        from .models import BackdatedEntryApproval, AuditLog

        past_date = str(datetime.date.today() - datetime.timedelta(days=2))

        blocked_tx = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'title': 'Backdated Unauthorized',
            'customer_name': 'Old Cust',
            'amount': '5000.00',
            'rate': '2.00',
            'payment_mode': 'N1 PAY',
            'date': past_date,
        }, format='json', **self.staff_headers)
        self.assertEqual(blocked_tx.status_code, status.HTTP_403_FORBIDDEN)

        blocked_exp = self.client.post('/api/expenses/', {
            'branch': 'Vijayawada',
            'expense_date': past_date,
            'date': past_date,
            'amount': '250.00',
            'remark': 'Old tea bill',
        }, format='json', **self.staff_headers)
        self.assertEqual(blocked_exp.status_code, status.HTTP_403_FORBIDDEN)

        req_res = self.client.post('/api/backdate-approvals/', {
            'branch': 'Vijayawada',
            'entry_type': 'SWIPE',
            'target_date': past_date,
            'reason': 'System outage two days ago',
            'payload_summary': 'Credit Swipe 5000 for Old Cust',
        }, format='json', **self.staff_headers)
        self.assertEqual(req_res.status_code, status.HTTP_201_CREATED)
        req_id = req_res.data['id']
        self.assertEqual(req_res.data['status'], 'PENDING')

        staff_self_approve = self.client.post(f'/api/backdate-approvals/{req_id}/approve/', {}, format='json', **self.staff_headers)
        self.assertEqual(staff_self_approve.status_code, status.HTTP_403_FORBIDDEN)

        tl_approve = self.client.post(f'/api/backdate-approvals/{req_id}/approve/', {}, format='json', **self.tl_headers)
        self.assertEqual(tl_approve.status_code, status.HTTP_200_OK)
        self.assertEqual(tl_approve.data['status'], 'APPROVED')
        self.assertEqual(tl_approve.data['reviewed_role'], 'team_lead')

        ok_tx = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'title': 'Approved Backdated Swipe',
            'customer_name': 'Old Cust',
            'amount': '5000.00',
            'rate': '2.00',
            'payment_mode': 'N1 PAY',
            'date': past_date,
            'backdate_approval_id': req_id,
        }, format='json', **self.staff_headers)
        self.assertEqual(ok_tx.status_code, status.HTTP_201_CREATED)
        self.assertEqual(BackdatedEntryApproval.objects.get(id=req_id).status, 'USED')
        self.assertTrue(AuditLog.objects.filter(action='BACKDATE_COMMIT', entity_type='Transaction').exists())

        admin_past = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'title': 'Admin Override Swipe',
            'customer_name': 'Admin Override Cust',
            'amount': '8000.00',
            'rate': '2.00',
            'payment_mode': 'N1 PAY',
            'date': past_date,
        }, format='json', **self.admin_headers)
        self.assertEqual(admin_past.status_code, status.HTTP_201_CREATED)

    def test_targets_special_milestones_bonuses_and_salary_link(self):
        from .models import SalaryPayout, AchievementBonus

        today = datetime.date.today()
        month_str = today.strftime('%Y-%m')

        staff_denied = self.client.post('/api/targets/', {
            'title': 'Unauthorized Target',
            'branch': 'Vijayawada',
            'metric_type': 'TX_COUNT',
            'target_value': 10,
            'start_date': str(today),
            'end_date': str(today),
        }, format='json', **self.staff_headers)
        self.assertEqual(staff_denied.status_code, status.HTTP_403_FORBIDDEN)

        tgt_res = self.client.post('/api/targets/', {
            'title': 'Swipe Count Milestones',
            'branch': 'Vijayawada',
            'employee': self.staff_emp.id,
            'period_type': 'MONTHLY',
            'metric_type': 'TX_COUNT',
            'target_value': 30,
            'target_bonus_amount': '2500.00',
            'milestone_tiers': [
                {'label': 'Milestone 5', 'threshold': 5, 'bonus_amount': 500},
                {'label': 'Milestone 30', 'threshold': 30, 'bonus_amount': 3000},
            ],
            'start_date': f'{month_str}-01',
            'end_date': str(today),
            'is_active': True,
        }, format='json', **self.admin_headers)
        self.assertEqual(tgt_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(tgt_res.data['milestone_tiers']), 2)

        for i in range(5):
            r = self.client.post('/api/transactions/', {
                'branch': 'Vijayawada',
                'title': f'Milestone Swipe {i+1}',
                'customer_name': f'Cust {i+1}',
                'amount': '10000.00',
                'rate': '2.00',
                'payment_mode': 'N1 PAY',
                'date': str(today),
            }, format='json', **self.staff_headers)
            self.assertEqual(r.status_code, status.HTTP_201_CREATED)

        eval_res = self.client.post('/api/targets/evaluate-all/', {'branch': 'Vijayawada'}, format='json', **self.admin_headers)
        self.assertEqual(eval_res.status_code, status.HTTP_200_OK)
        self.assertEqual(eval_res.data['new_bonuses_awarded'], 1)

        eval_res_again = self.client.post('/api/targets/evaluate-all/', {'branch': 'Vijayawada'}, format='json', **self.admin_headers)
        self.assertEqual(eval_res_again.data['new_bonuses_awarded'], 0)

        prog_res = self.client.get('/api/targets/my-progress/', **self.staff_headers)
        self.assertEqual(prog_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(prog_res.data['targets']), 1)
        tiers = prog_res.data['targets'][0]['progress']['milestone_tiers']
        self.assertTrue(tiers[0]['unlocked'])
        self.assertFalse(tiers[1]['unlocked'])
        self.assertEqual(prog_res.data['total_earned_bonus'], 500.0)
        self.assertEqual(len(prog_res.data['recent_activity']), 5)

        grant_res = self.client.post('/api/achievement-bonuses/', {
            'employee': self.staff_emp.id,
            'title': 'Spot Star Award',
            'bonus_amount': '1000.00',
            'month': month_str,
            'sync_to_salary': True,
        }, format='json', **self.admin_headers)
        self.assertEqual(grant_res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(grant_res.data['synced_to_salary'])

        payout = SalaryPayout.objects.get(employee=self.staff_emp, month=month_str)
        self.assertEqual(float(payout.bonus_amount), 1000.0)

        earned_bonus = AchievementBonus.objects.filter(employee=self.staff_emp, status='EARNED').first()
        sync_res = self.client.post(f'/api/achievement-bonuses/{earned_bonus.id}/sync-to-salary/', {}, format='json', **self.admin_headers)
        self.assertEqual(sync_res.status_code, status.HTTP_200_OK)
        payout.refresh_from_db()
        self.assertEqual(float(payout.bonus_amount), 1500.0)


class TenPointChecklistBackendTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin_headers = {
            'HTTP_X_USER_ROLE': 'admin',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'admin',
        }
        self.staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'raju',
        }
        PlatformCharge.objects.create(
            name='N1 PAY',
            charge_type='flat',
            charge_value='20.00',
            sub_gateways=[
                {'name': 'N TRAVEL', 'charge_percent': 1.50},
                {'name': 'CORP PREMIUM', 'charge_percent': 2.00},
            ],
        )

    def test_bank_list_add_new_and_duplicate_validation(self):
        list_res = self.client.get('/api/banks/', **self.staff_headers)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        names = [b['name'] for b in list_res.data]
        self.assertIn('HDFC', names)
        self.assertIn('SBI', names)

        create_res = self.client.post('/api/banks/', {'name': 'au small finance'}, format='json', **self.staff_headers)
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_res.data['name'], 'AU SMALL FINANCE')

        dup_res = self.client.post('/api/banks/', {'name': 'AU Small Finance'}, format='json', **self.staff_headers)
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_wallet_ledger_export_csv_and_cash_qr_debts_excel_exports(self):
        acc = CompanyBankAccount.objects.create(
            branch='Vijayawada',
            account_no='1234567890',
            ifsc_code='HDFC0001234',
            account_holder_name='FAST CASH, CORP',
            bank_name='HDFC',
        )
        WalletLedgerEntry.objects.create(
            branch='Vijayawada',
            wallet_scope='GATEWAY',
            gateway='N1 PAY',
            entry_type='DEDUCT',
            amount='5000.00',
            bank_account=acc,
            account_no=acc.account_no,
            ifsc_code=acc.ifsc_code,
            account_holder_name=acc.account_holder_name,
            bank_name=acc.bank_name,
            note='Transfer "urgent", settled',
            created_by='admin',
            date=datetime.date.today(),
        )
        csv_res = self.client.get('/api/wallet-ledger/export-csv/?branch=Vijayawada&wallet_scope=GATEWAY&entry_type=DEDUCT', **self.staff_headers)
        self.assertEqual(csv_res.status_code, status.HTTP_200_OK)
        self.assertIn('text/csv', csv_res['Content-Type'])
        csv_body = csv_res.content.decode('utf-8-sig')
        self.assertIn('"FAST CASH, CORP"', csv_body)
        self.assertIn('"Transfer ""urgent"", settled"', csv_body)

        import io
        import openpyxl
        for endpoint in ['/api/cash/export-excel/?branch=Vijayawada', '/api/qr/export-excel/?branch=Vijayawada', '/api/debts/export-excel/?branch=Vijayawada']:
            xls_res = self.client.get(endpoint, **self.staff_headers)
            self.assertEqual(xls_res.status_code, status.HTTP_200_OK)
            self.assertIn('spreadsheetml.sheet', xls_res['Content-Type'])
            wb = openpyxl.load_workbook(io.BytesIO(xls_res.content))
            self.assertGreaterEqual(len(wb.sheetnames), 1)

    def test_multi_card_subgateway_per_card_customer_charges_no_double_charge(self):
        res = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'title': 'Multi Card Test',
            'client_name': 'Raju',
            'customer_name': 'Kiran',
            'amount': '70000.00',
            'rate': '2.29',
            'payment_mode': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'bank_issuer': 'HDFC, SBI',
            'last_4_digits': '1111, 2222',
            'swipe_splits': [
                {
                    'card_last4': '1111',
                    'bank_issuer': 'HDFC',
                    'gateway': 'N1 PAY',
                    'sub_gateway': 'N TRAVEL',
                    'cust_rate': 2.0,
                    'amount': 30000,
                },
                {
                    'card_last4': '2222',
                    'bank_issuer': 'SBI',
                    'gateway': 'N1 PAY',
                    'sub_gateway': 'CORP PREMIUM',
                    'cust_rate': 2.5,
                    'amount': 40000,
                },
            ],
            'payout_splits': [
                {'gateway': 'N1 PAY', 'payment_method': 'BANK TRANSFER', 'amount': 68400},
            ],
            'wallet_settled': True,
            'date': str(datetime.date.today()),
        }, format='json', **self.admin_headers)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['source_id'], '68400.00')
        self.assertEqual(float(res.data['pending_customer_payout']), 0.0)
        self.assertAlmostEqual(float(res.data['settled_wallet_amount']), 68710.0, places=2)

    def test_c2c_principal_account_routing_and_relaxed_validation(self):
        acc = CompanyBankAccount.objects.create(
            branch='Vijayawada',
            account_no='9988776655',
            ifsc_code='ICIC0000123',
            account_holder_name='FAST CASH PRINCIPAL',
            bank_name='ICICI',
        )
        res = self.client.post('/api/card-to-card/', {
            'branch': 'Vijayawada',
            'staff_name': 'Raju',
            'customer_name': 'Suresh',
            'customer_phone': '9876543210',
            'source_card_bank': 'HDFC',
            'source_card_last4': '12',
            'target_card_bank': 'SBI',
            'target_card_last4': '',
            'gateway': 'N1 PAY',
            'sub_gateway': 'N TRAVEL',
            'principal_account': acc.id,
            'route_through_principal_account': True,
            'principal_amount': '20000.00',
            'customer_charge_rate': '2.50',
            'payout_splits': [{'gateway': 'N1 PAY', 'payment_method': 'IMPS', 'amount': 19500}],
            'date': str(datetime.date.today()),
        }, format='json', **self.staff_headers)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['principal_account'], acc.id)
        self.assertTrue(res.data['route_through_principal_account'])
        self.assertIn('ICICI', res.data['principal_account_label'])
        ledger = WalletLedgerEntry.objects.filter(branch='Vijayawada', bank_account=acc).first()
        self.assertIsNotNone(ledger)
        self.assertEqual(float(ledger.amount), 19680.0)

    def test_expenses_editable_for_all_audit_excludes_create_and_targets_c2c_expiry_edit(self):
        from .models import AuditLog, EmployeeTarget, AchievementBonus

        exp_res = self.client.post('/api/expenses/', {
            'branch': 'Vijayawada',
            'amount': '500.00',
            'category': 'LOCAL_OPS',
            'payment_source': 'CASH_DRAWER',
            'remark': 'Initial tea bill',
            'expense_date': str(datetime.date.today()),
        }, format='json', **self.staff_headers)
        self.assertEqual(exp_res.status_code, status.HTTP_201_CREATED)
        exp_id = exp_res.data['id']

        patch_res = self.client.patch(f'/api/expenses/{exp_id}/', {
            'amount': '650.00',
            'remark': 'Updated tea bill',
            'status': 'APPROVED',
        }, format='json', **self.staff_headers)
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(float(patch_res.data['amount']), 650.0)
        self.assertEqual(patch_res.data['remark'], 'Updated tea bill')
        self.assertEqual(patch_res.data['status'], 'PENDING')

        AuditLog.objects.create(
            branch='Vijayawada',
            actor_name='admin',
            actor_role='admin',
            action='CREATE',
            entity_type='Transaction',
            summary='Legacy create row',
        )
        audit_res = self.client.get('/api/audit-logs/?branch=Vijayawada', **self.admin_headers)
        self.assertEqual(audit_res.status_code, status.HTTP_200_OK)
        actions = [row['action'] for row in audit_res.data]
        self.assertNotIn('CREATE', actions)
        self.assertIn('UPDATE', actions)

        pranith = Directory.objects.create(
            name='Pranith',
            username='pranith',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='20000.00',
        )
        today = datetime.date.today()
        yesterday = today - datetime.timedelta(days=1)
        expired_tgt = EmployeeTarget.objects.create(
            title='Expired Target',
            branch='Vijayawada',
            employee=pranith,
            metric_type='VOLUME',
            target_value='100000.00',
            start_date=yesterday - datetime.timedelta(days=5),
            end_date=yesterday,
            is_active=True,
        )
        active_tgt = EmployeeTarget.objects.create(
            title='5L Volume Drive',
            branch='Vijayawada',
            employee=pranith,
            metric_type='VOLUME',
            target_value='450000.00',
            target_bonus_amount='5000.00',
            start_date=today.replace(day=1),
            end_date=today,
            is_active=True,
        )

        tgt_patch = self.client.patch(f'/api/targets/{active_tgt.id}/', {
            'target_value': '500000.00',
            'title': '5L Combined Drive',
        }, format='json', **self.admin_headers)
        self.assertEqual(tgt_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(float(tgt_patch.data['target_value']), 500000.0)

        active_list = self.client.get('/api/targets/?branch=Vijayawada', **self.admin_headers)
        active_ids = [t['id'] for t in active_list.data]
        self.assertIn(active_tgt.id, active_ids)
        self.assertNotIn(expired_tgt.id, active_ids)
        expired_tgt.refresh_from_db()
        self.assertFalse(expired_tgt.is_active)

        Transaction.objects.create(
            branch='Vijayawada',
            title='Pranith Swipe',
            client_name='Pranith',
            customer_name='Cust 1',
            amount='200000.00',
            date=today,
        )
        CardToCardPayment.objects.create(
            branch='Vijayawada',
            staff_name='Pranith',
            customer_name='Cust 2',
            customer_phone='9876543210',
            source_card_bank='HDFC',
            source_card_last4='1111',
            target_card_bank='SBI',
            target_card_last4='2222',
            gateway='N1 PAY',
            principal_amount='350000.00',
            customer_charge_rate='2.00',
            date=today,
        )
        pranith_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'pranith',
        }
        prog_res = self.client.get('/api/targets/my-progress/', **pranith_headers)
        self.assertEqual(prog_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(prog_res.data['targets']), 1)
        prog = prog_res.data['targets'][0]['progress']
        self.assertEqual(prog['swipe_volume'], 200000.0)
        self.assertEqual(prog['c2c_volume'], 350000.0)
        self.assertEqual(prog['volume'], 550000.0)
        self.assertTrue(prog['target_achieved'])
        self.assertEqual(prog_res.data['total_earned_bonus'], 5000.0)
        self.assertEqual(AchievementBonus.objects.filter(employee=pranith, target=active_tgt).count(), 1)

    def test_staff_can_persist_and_load_preferred_theme(self):
        emp = Directory.objects.create(
            name='Kiran Staff',
            username='kiran_theme',
            password='pass123',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='18000.00',
            is_active=True,
        )
        login_res = self.client.post('/api/login/', {
            'username': 'kiran_theme',
            'password': 'pass123',
        }, format='json')
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        self.assertEqual(login_res.data.get('preferred_theme'), 'classic')

        staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'kiran_theme',
            'HTTP_AUTHORIZATION': f"Bearer {login_res.data['token']}",
        }

        patch_res = self.client.patch('/api/my-preferences/theme/', {
            'preferred_theme': 'galaxy',
        }, format='json', **staff_headers)
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['preferred_theme'], 'galaxy')

        emp.refresh_from_db()
        self.assertEqual(emp.preferred_theme, 'galaxy')

        perm_res = self.client.get('/api/my-permissions/', **staff_headers)
        self.assertEqual(perm_res.status_code, status.HTTP_200_OK)
        self.assertEqual(perm_res.data.get('preferred_theme'), 'galaxy')

        login_again = self.client.post('/api/login/', {
            'username': 'kiran_theme',
            'password': 'pass123',
        }, format='json')
        self.assertEqual(login_again.status_code, status.HTTP_200_OK)
        self.assertEqual(login_again.data.get('preferred_theme'), 'galaxy')

        bad_res = self.client.patch('/api/my-preferences/theme/', {
            'preferred_theme': 'invalid_theme_xyz',
        }, format='json', **staff_headers)
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)
        emp.refresh_from_db()
        self.assertEqual(emp.preferred_theme, 'galaxy')

    def test_completed_day_auto_absent_and_auto_out_log(self):
        import io
        from django.core.management import call_command
        from django.utils import timezone
        from zoneinfo import ZoneInfo
        ist = ZoneInfo('Asia/Kolkata')
        today_ist = timezone.now().astimezone(ist).date()
        yesterday = today_ist - datetime.timedelta(days=1)

        emp_checked_in = Directory.objects.create(
            name='Raju',
            username='raju_att',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='15000.00',
            is_active=True,
        )
        emp_missing = Directory.objects.create(
            name='Sita',
            username='sita_att',
            branch='Vijayawada',
            category='Staff',
            monthly_salary='15000.00',
            is_active=True,
        )
        rec = AttendanceRecord.objects.create(
            employee=emp_checked_in,
            date=yesterday,
            branch='Vijayawada',
            status='PRESENT',
        )
        self.assertIsNone(rec.check_out_time)

        out_buf = io.StringIO()
        call_command('close_day_attendance', branch='Vijayawada', date=yesterday.isoformat(), stdout=out_buf)
        self.assertIn('1 absent marked', out_buf.getvalue())
        self.assertIn('1 auto out-logged', out_buf.getvalue())

        rec.refresh_from_db()
        self.assertIsNotNone(rec.check_out_time)
        self.assertIn('Auto Out-Log', rec.check_out_location_note)

        absent_rec = AttendanceRecord.objects.filter(employee=emp_missing, date=yesterday).first()
        self.assertIsNotNone(absent_rec)
        self.assertEqual(absent_rec.status, 'ABSENT')
        self.assertEqual(absent_rec.marked_by, 'System (Auto-Absent)')

    def test_billing_split_customer_charges_cash_qr_and_debts(self):
        from .models import CustomerDebtCharge
        today_str = datetime.date.today().isoformat()
        create_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'date': today_str,
            'employee_name': 'Pranith',
            'customer_name': 'Split Customer',
            'customer_phone': '9988776655',
            'total_bill_amount': '100000.00',
            'total_customer_charges': '3000.00',
            'charges_payment_mode': 'SPLIT',
            'charges_qr_account': 'HDFC QR 1234',
            'charges_splits': [
                {'mode': 'CASH', 'amount': 2000},
                {'mode': 'CENTRAL_QR', 'amount': 1000, 'qr_account': 'HDFC QR 1234'},
            ],
        }, format='json', **self.admin_headers)
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        bill_id = create_res.data['id']
        self.assertEqual(len(create_res.data['charges_splits']), 2)

        cash_res = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=CASH', **self.admin_headers)
        self.assertEqual(cash_res.status_code, status.HTTP_200_OK)
        self.assertEqual(float(cash_res.data['bill_cash_inflow']), 2000.0)

        qr_res = self.client.get('/api/gateway-wallets/?branch=Vijayawada&wallet_scope=QR', **self.admin_headers)
        self.assertEqual(qr_res.status_code, status.HTTP_200_OK)
        self.assertEqual(float(qr_res.data['bill_qr_inflow']), 1000.0)

        # Now update split to include DEBTS for 500
        patch_res = self.client.patch(f'/api/billing/{bill_id}/', {
            'total_customer_charges': '3000.00',
            'charges_payment_mode': 'SPLIT',
            'charges_splits': [
                {'mode': 'CASH', 'amount': 1500},
                {'mode': 'CENTRAL_QR', 'amount': 1000, 'qr_account': 'HDFC QR 1234'},
                {'mode': 'DEBTS', 'amount': 500},
            ],
        }, format='json', **self.admin_headers)
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        debt_obj = CustomerDebtCharge.objects.filter(billing_transaction_id=bill_id).first()
        self.assertIsNotNone(debt_obj)
        self.assertEqual(float(debt_obj.amount), 500.0)

    def test_customer_lookup_returns_history_with_cards_and_masks_profit_for_staff_and_team_lead(self):
        from .models import Transaction, BillingTransaction, CardToCardPayment
        today_str = datetime.date.today().isoformat()
        Transaction.objects.create(
            branch='Vijayawada',
            date=today_str,
            client_name='Nithin',
            customer_name='Ravi Kumar',
            title='Vijayawada - Nithin - Ravi Kumar (9848012345)',
            amount='25000.00',
            source_id='24375.00',
            payment_mode='BANKPAY',
            sub_gateway='PG 33',
            rate='2.50',
            original_charges='1.80',
            platform_charge='450.00',
            profit_made='175.00',
            bank_issuer='HDFC',
            network='VISA',
            card_variant='Regalia',
            last_4_digits='8899',
            payout_dest='IMPS',
            swipe_splits=[{
                'gateway': 'BANKPAY',
                'amount': 25000,
                'bank_issuer': 'HDFC',
                'card_last4': '8899',
                'pg_charges': 450,
                'profit': 175,
            }],
        )
        BillingTransaction.objects.create(
            branch='Vijayawada',
            date=today_str,
            employee_name='Nithin',
            customer_name='Ravi Kumar',
            customer_phone='9848012345',
            total_bill_amount='40000.00',
            total_paid_amount='40000.00',
            cc_bank='ICICI',
            card_type='MASTERCARD',
            cc_variant='Sapphiro',
            cc_last_4='4455',
            mode_of_pay='N1 PAY',
            customer_rate='2.00',
            total_pg_charges='500.00',
            total_profit='300.00',
        )
        CardToCardPayment.objects.create(
            branch='Vijayawada',
            date=today_str,
            staff_name='Nithin',
            customer_name='Ravi Kumar',
            customer_phone='9848012345',
            source_card_bank='SBI',
            source_card_network='RUPAY',
            source_card_last4='1122',
            target_card_bank='AXIS',
            target_card_network='VISA',
            target_card_last4='3344',
            principal_amount='10000.00',
            customer_charge_rate='2.00',
            customer_payout_amount='9800.00',
            our_charge_rate='1.20',
            platform_charge='120.00',
            profit_made='80.00',
        )

        # Staff & Team Lead get full card details and history, WITHOUT profit / PG charges
        team_lead_headers = {
            'HTTP_X_USER_ROLE': 'team_lead',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'lead',
        }
        for headers in (self.staff_headers, team_lead_headers):
            res = self.client.get('/api/customer-lookup/?phone=9848012345&include_history=1', **headers)
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertTrue(res.data['found'])
            self.assertEqual(res.data['previous_swipes_count'], 1)
            self.assertEqual(res.data['previous_bills_count'], 1)
            self.assertEqual(res.data['previous_c2c_count'], 1)
            history = res.data['previous_transactions']
            self.assertEqual(len(history), 3)
            for item in history:
                self.assertNotIn('profit_made', item)
                self.assertNotIn('platform_charge', item)
                self.assertNotIn('our_charge_rate', item)
                self.assertIn('card_details', item)
                for sp in item.get('swipe_splits', []):
                    self.assertNotIn('profit', sp)
                    self.assertNotIn('pg_charges', sp)
            card_last4s = {c['last_4'] for c in res.data['cards']}
            self.assertTrue({'8899', '4455', '1122', '3344'}.issubset(card_last4s))

        # Admin continues to receive profit details
        admin_res = self.client.get('/api/customer-lookup/?phone=9848012345&include_history=1', **self.admin_headers)
        self.assertEqual(admin_res.status_code, status.HTTP_200_OK)
        self.assertTrue(all('profit_made' in item for item in admin_res.data['previous_transactions']))

    def test_floor_rupees_removes_paise_for_swipe_c2c_and_billing_charges(self):
        # 1. Credit Swipe: 50,000 @ 0.86% -> 49,570.00; 49,567 @ 1.53% -> 48,808.62 -> floored to 48,808.00
        sw_res = self.client.post('/api/transactions/', {
            'branch': 'Vijayawada',
            'client_name': 'Nithin',
            'customer_name': 'Floor Swipe Cust',
            'payment_mode': 'N1 PAY',
            'amount': '49567.00',
            'rate': '1.53',
            'original_charges': '1.00',
            'platform_charge': '0.00',
            'date': datetime.date.today().isoformat(),
        }, format='json', **self.admin_headers)
        self.assertEqual(sw_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(sw_res.data['source_id'], '48808.00')

        # 2. Card-to-Card: 49,567 @ 1.53% -> 48,808.62 -> floored to 48,808.00
        c2c_res = self.client.post('/api/card-to-card/', {
            'branch': 'Vijayawada',
            'staff_name': 'Nithin',
            'customer_name': 'Floor C2C Cust',
            'customer_phone': '9876543210',
            'source_card_bank': 'HDFC',
            'source_card_last4': '1111',
            'target_card_bank': 'ICICI',
            'target_card_last4': '2222',
            'gateway': 'N1 PAY',
            'principal_amount': '49567.00',
            'customer_charge_rate': '1.53',
            'our_charge_rate': '1.00',
            'platform_charge': '0.00',
        }, format='json', **self.admin_headers)
        self.assertEqual(c2c_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(c2c_res.data['customer_payout_amount'], '48808.00')
        self.assertEqual(c2c_res.data['pending_customer_payout'], '0.00')

        # 3. Billing Customer Charges (Cash / Central QR): 99,995 @ 2.5% = 2,499.88 -> floored to 2,499.00
        bill_res = self.client.post('/api/billing/', {
            'branch': 'Vijayawada',
            'date': str(datetime.date.today()),
            'employee_name': 'Nithin',
            'customer_name': 'Floor Bill Cust',
            'customer_phone': '9876543211',
            'total_bill_amount': '99995.00',
            'swipe_splits': [
                {'id': 1, 'gateway': 'N1 PAY', 'sub_gateway': 'QR', 'amount': 99995, 'cust_rate': 2.5},
            ],
            'charges_payment_mode': 'CENTRAL_QR',
        }, format='json', **self.admin_headers)
        self.assertEqual(bill_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(bill_res.data['total_customer_charges'], '2499.00')


class WalletHistoryAndBabyPinkThemeTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.staff = Directory.objects.create(
            name='Priya Staff',
            username='priya_wh',
            password='pw123',
            branch='Vijayawada',
            category='Staff',
            monthly_salary=Decimal('15000.00'),
            is_active=True,
        )
        self.staff_headers = {
            'HTTP_X_USER_ROLE': 'staff',
            'HTTP_X_USER_BRANCH': 'Vijayawada',
            'HTTP_X_USER_NAME': 'priya_wh',
        }

    def test_wallet_history_carries_forward_balance_and_tracks_account_transfer(self):
        today = datetime.date.today()
        yesterday = today - datetime.timedelta(days=1)

        # Yesterday: ₹1,00,000 settled into BANKPAY via swipe (zero payout pending so wallet keeps ₹1,00,000)
        WalletLedgerEntry.objects.create(
            branch='Vijayawada',
            wallet_scope='SWIPE',
            gateway='BANKPAY',
            entry_type='ADD',
            amount=Decimal('100000.00'),
            date=yesterday,
            created_by='priya_wh',
            note='Yesterday wallet inflow',
        )
        # Other branch should NOT leak into Vijayawada history
        WalletLedgerEntry.objects.create(
            branch='Bhavanipuram',
            wallet_scope='SWIPE',
            gateway='BANKPAY',
            entry_type='ADD',
            amount=Decimal('50000.00'),
            date=yesterday,
            created_by='other',
        )
        # Today: Employee earns ₹10,000 (top-up) and transfers ₹40,000 to bank account
        WalletLedgerEntry.objects.create(
            branch='Vijayawada',
            wallet_scope='SWIPE',
            gateway='BANKPAY',
            entry_type='ADD',
            amount=Decimal('10000.00'),
            date=today,
            created_by='priya_wh',
        )
        WalletLedgerEntry.objects.create(
            branch='Vijayawada',
            wallet_scope='SWIPE',
            gateway='BANKPAY',
            entry_type='DEDUCT',
            amount=Decimal('40000.00'),
            account_no='1234567890',
            ifsc_code='HDFC0001234',
            bank_name='HDFC BANK',
            utr_reference='UTR999888',
            date=today,
            created_by='priya_wh',
        )

        res = self.client.get(
            f'/api/wallet-history/?branch=Bhavanipuram&wallet_scope=SWIPE&date={today.isoformat()}',
            **self.staff_headers,
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['branch'], 'Vijayawada')  # Staff locked to own branch

        bankpay = next(w for w in res.data['wallets'] if w['gateway'] == 'BANKPAY')
        self.assertEqual(bankpay['opening_balance'], 100000.0)
        self.assertEqual(bankpay['today_added'], 10000.0)
        self.assertEqual(bankpay['today_transferred_out'], 40000.0)
        self.assertEqual(bankpay['closing_balance'], 70000.0)
        self.assertEqual(bankpay['live_balance'], 70000.0)

        transfer_events = [e for e in res.data['events'] if e['type'] == 'ACCOUNT_TRANSFER']
        self.assertEqual(len(transfer_events), 1)
        self.assertEqual(transfer_events[0]['amount'], 40000.0)
        self.assertEqual(transfer_events[0]['utr_reference'], 'UTR999888')

    def test_baby_pink_theme_can_be_saved_and_retrieved(self):
        patch_res = self.client.patch(
            '/api/my-preferences/theme/',
            {'preferred_theme': 'baby_pink'},
            format='json',
            **self.staff_headers,
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['preferred_theme'], 'baby_pink')

        get_res = self.client.get('/api/my-preferences/theme/', **self.staff_headers)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_res.data['preferred_theme'], 'baby_pink')












