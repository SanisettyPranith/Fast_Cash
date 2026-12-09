import datetime
from django.core.management.base import BaseCommand
from ledger_api.views import finalize_completed_day_attendance


class Command(BaseCommand):
    help = 'Mark absent for employees who missed attendance on completed days and auto out-log unclosed check-ins.'

    def add_arguments(self, parser):
        parser.add_argument('--branch', type=str, default='', help='Optional branch filter')
        parser.add_argument('--date', type=str, default='', help='Optional target date YYYY-MM-DD')
        parser.add_argument(
            '--include-today',
            action='store_true',
            help='Also finalize today (useful when running at branch closing time)',
        )

    def handle(self, *args, **options):
        branch = str(options.get('branch') or '').strip()
        raw_date = str(options.get('date') or '').strip()
        target_date = None
        if raw_date:
            target_date = datetime.date.fromisoformat(raw_date)
        result = finalize_completed_day_attendance(
            branch_filter=branch,
            target_date=target_date,
            include_today=bool(options.get('include_today')),
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Attendance day-completion finalized: {result['absent_marked']} absent marked, "
                f"{result['auto_checked_out']} auto out-logged."
            )
        )
