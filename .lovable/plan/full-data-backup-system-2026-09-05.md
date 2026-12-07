# Full Data Backup System

A complete backup of every record in the system: available on demand from the dashboard, and produced automatically every night.

## What you get

1. **Backup Centre** (new tab in the Admin dashboard, also on the Super Admin dashboard)
   - "Create backup now" button. Choose CSV, PDF, or both.
   - Progress indicator while the backup builds, then an instant download link.
   - A list of the last backups (date, size, type) with download buttons.

2. **Nightly automatic backup**
   - Runs every night at 11:45 pm Lagos time, before the existing daily report.
   - Saves the backup securely inside the app and keeps the last 30 days; older ones are cleared automatically.
   - Also emails the backup summary plus the download link to bills@sgvnigeria.online and adekoyejofafunmi25@yahoo.com, marked as an automated backup from the Strathmore Global Ventures payment system.

3. **What is included** — every table: customers, housing/street/estate records, bills, payment requests, advance and credit transactions, notifications, expenses, pricing, admin activity and login logs, deleted-account archives, and bill generation runs.

4. **Two formats**
   - CSV: one file per table, bundled into a single ZIP, opens directly in Excel.
   - PDF: a formatted, branded backup report — cover page with date, totals and record counts, then a section per table with the records in tables. Large tables are paginated.

5. **Access and safety**
   - Admin and super admin can run and download backups; nobody else.
   - Backup files live in a private area; download links are short-lived, signed links that expire after 10 minutes.
   - Every backup run is recorded in the activity log (who ran it, when, size).

## Technical approach

- **Storage**: new private bucket `data-backups`, with policies on `storage.objects` restricting all access to admin/super_admin; edge function writes with the service role.
- **New table** `backup_runs` (id, created_at, triggered_by, mode `manual|scheduled`, formats, file paths, row counts jsonb, total_bytes, status, error). Grants: SELECT for `authenticated` (policy gated on `is_admin_or_super_admin`), ALL for `service_role`; RLS enabled.
- **Edge function** `create-data-backup` (`verify_jwt: false`, validates the caller's JWT in code and checks admin role via `is_admin_or_super_admin`; scheduled calls authenticate with a shared secret instead):
  - Streams each table with keyset pagination in 1,000-row pages so nothing is truncated by the 1,000-row API cap.
  - Builds CSV per table, zips with a Deno zip library; builds the PDF with `pdf-lib` (table layout, SGV/LAWMA header, page numbers).
  - Uploads to `data-backups/YYYY/MM/backup-YYYY-MM-DD-HHmm.{zip,pdf}`, writes a `backup_runs` row, returns signed URLs.
  - Bounded work per run, idempotent per date, and it records failures in `backup_runs` rather than retrying blindly.
- **Retention**: the same function deletes backup objects and rows older than 30 days at the end of a scheduled run.
- **Cron**: pg_cron job `nightly-data-backup` at 22:45 UTC (11:45 pm Lagos) calling the function with the scheduled secret; sends the email via the existing Resend setup.
- **UI**: `src/components/admin/BackupCenter.tsx`, lazy-loaded into a new "Backup" tab in the Admin dashboard and the Super Admin dashboard, following the 5-item pagination standard. No emojis, tokens-only styling, no impact on homepage bundle size.

## Notes

- PDF backups of very large tables (bills, payments) produce a long document; the PDF is designed as a readable archive record, while the CSV ZIP is the one to use for restoring or analysis.
- Restoring data from a backup is a separate, manual operation — this plan covers producing and safely storing the backups.
