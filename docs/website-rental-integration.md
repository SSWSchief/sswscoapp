# Website rental integration — phase 1
Overwatch owns dispatch, inventory, scheduling, job creation, swaps and invoicing. Roll Call owns contractor relationships, agreed rates and jobs landed. Sterling observes financial transactions and profitability; Stripe executes invoice delivery/payment processing. No parallel dispatch or invoice workflow.
 
This change is read-only: a dispatch-only inventory planning view, no new schema, no mutations, no customer-facing endpoint. The estimate deducts all unfinished active commitments irrespective of date; it does not project return dates or promise delivery. Reserve input is a local simulation only. Existing operational and invoice records remain untouched.

Release gates for subsequent phases:
- Back up and restore-test production data and verify current job/invoice/payment counts.
- Introduce additive, RLS-protected persisted dispatch settings and request queue (disabled by default); set reserve and booking dates/lead time/capacity with dispatch.
- Confirm both truck/driver capacity and container inventory in one transactional approval, with an idempotency key and conflict-safe reservation. Avoid relying on the estimate above as booking authorization.
- Website requests remain pending until dispatch approves; use existing normal job and linked swap creation paths. Validate authenticated ownership of the original job/placement for swaps and pickups.
- Establish a shared customer identity mapping (review ambiguous matches rather than duplicate customers), preserve existing negotiated price and invoice snapshots; no customer-specific pricing disclosed anonymously.
- Roll Call records confirmed jobs landed using a deduplicated job ID; no paid-only change. Sterling consumes existing Overwatch and Stripe records read-only with invoice/payment deduplication.
- Test cancellation, repeated requests, last-container races, rejected payments, unavailability, stale data and cross-system reconciliation before enabling online requests.
- No production merge until review and CI pass.
