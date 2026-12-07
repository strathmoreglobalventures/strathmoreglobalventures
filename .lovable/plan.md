# Bill Email Quota and Batching

## What will change
- Enforce one shared 100-email daily allowance with an atomic quota helper, accurate quota display, and accounting for bill and customer-payment emails.
- Securely resume queued bill emails each morning using the existing managed scheduler credentials; use 08:00 Lagos time as the default run time.
- Add estate/street targeting, per-batch continuation, and a five-entry-per-page send log showing date, customer, email, reference, and sent/not sent/failed status.
- Keep existing admin password confirmation for manual sending and preserve duplicate prevention.

## Technical details
- Add shared Edge Function helpers and an atomic database function for quota reservations.
- Update the bulk sender, single bill sender, and customer payment-email senders to share quota accounting; support admin status/log requests and managed cron authentication.
- Add the controls to the existing admin bill-notification area, then deploy the changed Edge Functions and test the quota and queue flows.
