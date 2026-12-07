from django.core.management.base import BaseCommand, CommandError
from django.db import models
from ledger_api.models import Directory


class Command(BaseCommand):
    help = 'Reset the Master Admin login password (and optionally set a recovery code).'

    def add_arguments(self, parser):
        parser.add_argument('new_password', type=str, help='New Admin password')
        parser.add_argument(
            '--recovery-code',
            dest='recovery_code',
            type=str,
            default=None,
            help='Optional Recovery Code to allow browser password reset on the Login screen',
        )

    def handle(self, *args, **options):
        new_password = str(options['new_password'] or '').strip()
        if not new_password:
            raise CommandError('New password cannot be empty.')

        recovery_code = options.get('recovery_code')
        admin_rec = Directory.objects.filter(
            models.Q(username__iexact='admin') | models.Q(category__iexact='Admin')
        ).first()

        if not admin_rec:
            admin_rec = Directory.objects.create(
                name='Administrator',
                username='admin',
                password=new_password,
                recovery_code=str(recovery_code or '').strip(),
                category='Admin',
                branch='Vijayawada',
                is_active=True,
            )
        else:
            admin_rec.password = new_password
            if recovery_code is not None:
                admin_rec.recovery_code = str(recovery_code).strip()
            admin_rec.category = 'Admin'
            admin_rec.save()

        self.stdout.write(
            self.style.SUCCESS(
                f"Admin password updated successfully for username '{admin_rec.username or 'admin'}'."
            )
        )
