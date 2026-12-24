# Medication lists — design and implementation

Implemented in 0.9.0. The private master spreadsheet is named **Medication Lists (BHR)** and lives directly inside **Infirmary-BHR**.

## Storage and linkage

- Administrator creates one new, blank, private master Google spreadsheet.
- Each person's medication list occupies a separate sheet tab, created only on demand.
- Human-visible tab name: surname and first initial, e.g. Smith J. Resolve collisions with a suffix.
- Store stable spreadsheet and sheet IDs with the person; tab renames must not break linkage.
- The BHR creates the standard headers, formatting and status dropdowns. Keep a Read Me tab for conventions.
- Records remain in Google storage, never the source repository. Current Google connection needs Sheets API access/scopes; future backend separates staff identity from central storage.

## Medication window

- Open from the person record. When no sheet is linked, show only **+ Add medication list** in the center.
- Creating the list creates its formatted sheet; an existing empty list instead says **No active medications** and offers **Add medication…**.
- Fetch on open; provide Refresh and last-retrieved time. A failed read is an error with Retry, never evidence of an empty or missing list.
- Two views: **Active** (default) and **Discontinued** (newest discontinuation first).
- Render spreadsheet cells as a clean readable list, not an embedded spreadsheet.

## Columns

One medication per row. Use explicit status, not blank-row separators.

| Column | Meaning |
| --- | --- |
| Entry ID | Stable BHR-generated ID; may be hidden in Sheets |
| Medication | Name and strength |
| Dose | Amount taken |
| Route | Oral, topical, etc. |
| Frequency | Schedule |
| Instructions | Additional directions |
| Indication | Reason prescribed |
| Prescriber | Prescribing clinician |
| Start date | If known |
| Status | Active or Discontinued |
| Scheduled end | Optional end date/time for a short course |
| Discontinued date | When treatment ended, if known |
| Discontinuation reason | Separate from indication |

Use dropdown validation for status and muted formatting for discontinued rows. Filtering active rows must not destroy history.

## Writes and history

- Add/edit in BHR writes immediately through Google Sheets API and refreshes after confirmation.
- Preserve form on failure; never claim Saved before Google confirms. Prevent double submissions.
- Target stable entry IDs, not row numbers; check concurrent edits before overwriting.
- **Discontinue…** asks for date and optional reason and preserves the row in history.
- **Delete entry…** is for errors/duplicates, available in either view, with confirmation.
- Record actor/time/action in the protected Event Log. Backend enforcement will be required for robust multi-user audit and authorization.
- Restarting a medication generally creates a new entry, preserving the prior treatment period.

## Short courses

- Optional **Short course** exposes scheduled end date and optional time.
- Clearly show the endpoint in the active list. An endpoint is not evidence of an administered last dose.
- New templates use **America/New_York** (configurable before initialization). After initialization, the spreadsheet timezone is authoritative. A date without a time stays active through that date.
- Check overdue endpoints after connecting at startup and when opening a list; continuous background operation is unnecessary.
- On confirmation from Sheets, mark Discontinued with reason **Scheduled course completed**. Retain the scheduled endpoint and processing time; identify automation as the actor type.
- On write failure show **Scheduled end passed—update pending**, with Retry; do not misrepresent the item as current or successfully discontinued.
- Allow changing/removing a scheduled end as treatment plans change.

## Setup and operational limits

Enable **Google Sheets API** in the existing OAuth application project. The existing full Drive OAuth scope already permits these Sheets requests; no new client secret is needed. Open Medications and choose **+ Add medication list** to initialize the blank master and create that person’s tab. An unrelated nonblank workbook is never overwritten. Medical History has a separate spreadsheet implementation; Demographics serves as the face sheet.

Entry IDs and Google row developer metadata protect targeting when rows shift. Deleting an erroneous entry clears its cells and leaves the empty row/marker; it does not delete rows by position. Extra hidden columns retain creation/update identities, timestamps, processing time and revision. Do not change headers or technical markers manually.

The client checks existing contents before updates and preserves drafts on conflicts. Sheets does not provide an atomic compare-and-swap for this workflow: simultaneous edits to the same medication can still race. Server-side serialization, authorization and durable audit are required for stronger multi-user guarantees. Current users still share the connected Google account identity. Medication contents remain in session memory, are cleared on logout and are excluded from browser persistent storage and shell caching; only the spreadsheet/sheet link is included in protected directory sync.

Scheduled completion runs on connection and list opening, not continuously or on a backend timer. It changes list status; it does not establish that any dose was administered. Failed completion writes remain explicitly pending. Tests use synthetic Drive/Sheets responses only; live project/API setup must be verified in the browser.

## Refill tracking

- Open **Refill tracking…** from the medication toolbar for the full overview, or **Refills…** on a medication for its history.
- Existing medication entries and their 21-column clinical schema stay unchanged. Refill records link to their stable medication IDs; no medication re-entry is needed.
- Use separate per-person **Refills Surname I** tabs inside the existing private **Medication Lists (BHR)** workbook. Create a tab only when saving the first refill. Sheet/person/row metadata carries identity; renaming a tab does not break linkage.
- Last filled means **dispensing date**; the estimate assumes supply begins that day. Dates and elapsed calendar days use the workbook timezone (normally America/New_York), including daylight saving changes.
- Preserve signed days-left values, with an overdue label when negative. Missing date or days supply yields “Not recorded”; future dates show when supply starts instead of a misleading estimate.
- Dispensing/prescription fields are optional; at least one must be entered. Blank refills means unknown, zero means none remain. Rx numbers are stored as raw text, preserving leading zeros.
- Each new refill is a separate history record. It defaults only the dispensing pharmacy from that medication's most recent record, not from the patient's preferred pharmacy. Confirm current Rx number, refills remaining and expiration yourself; these are not copied as though freshly verified.
- A signed **Adjustment (days)** changes that fill's estimate without changing days supply. Nonzero adjustments require an explanation. Early-refill carryover is not inferred; use an explicit adjustment when appropriate. PRN medicines use the same pharmacy-days-supply estimate.
- Latest overview record is chosen by dispensing date (entry date when dispensing date is blank), then entry timestamp. History appears newest first. Editing or deleting a record recalculates which record is shown.
- Warnings distinguish supply overdue/exhausted/7 days or less, zero refills, and prescription expired/expiring within 30 days. No warning changes the clinical medication or its status.
- Any connected staff member with current Drive/Sheets access can add, edit or delete refill records, consistent with medication-list editing. Preserve original attribution; edits record their editor/time. Delete requires BHR confirmation and clears only the stable refill row, leaving other records and the medication intact.
- Removing a medication retains its refill history, shown as a removed medication. Changing medication names keeps the link. Discontinued medications remain available for history and historical dispensing entry.
- Read on opening/refresh and after writes. No refill information is persisted in localStorage or the PWA cache. Logout/disconnect clears rendered refill information and drafts. Do not treat API read failures as an empty history.
- Use metadata-targeted writes with stale-baseline checks and retry-safe creation IDs. Spreadsheet writes still have the existing nontransactional check/write race; Google Sheets is not a transactional database. Keep all clients updated.
- Log refill mutation metadata without pharmacy, Rx number, supply values or adjustment text. Real records stay in private Google storage, never in repository files.
- **Exclude all refill tracking from medication printouts.** The clinical print renderer keeps its explicit existing columns; there is no refill Print button.

## Refill alerts

- Use the compact bottle/exclamation/count beside sync in the top bar. Indicator only at startup; no extra startup popups or external notifications.
- Include active medications for living patients. Count medications, with distinct reasons within each card. Missing values are not zero.
- Shared defaults are 7 supply days / 30 expiration days / no-refills enabled. All connected Drive editors can change these; no administrator role is claimed.
- Acknowledge each current reason; defer all current reasons to a shared team reminder date. Low→exhausted→overdue and expiring→expired are distinct stages. Daily countdowns and medication renames preserve acknowledgments. Relevant data/threshold changes use new stable issue tokens; new refill IDs create independent issues.
- Pending requests are per medication/current dispensing context, shared and separate from acknowledgement. Record the pharmacy request manually; no API contacts the pharmacy. Duplicate concurrent request events reduce to one visible pending state while preserving attribution. A fresh sync/read precedes writes; changed issues/settings/pending requests require review.
- Store immutable action/settings events in optional `refillAlertEvents` inside the private directory JSON, preserving older directory/clinical/refill schemas. No medication/refill sheet columns are changed. Merge unions events and refuses conflicting mutations of an existing ID. Existing directory write races remain reduced, not fully transactional; all clients should update together.
- Scan medication/refill sheets in read-only batches at connection/open, relevant local changes and tab visibility; recalculate date-based conditions from session memory every minute. Failed/partial reads remain explicitly incomplete. State and comments follow existing protected browser-storage cleanup; full scanned medication/refill/pharmacy values remain memory-only.
- Refill tracking warnings and alerts use the same settings. Printed clinical lists never include alert/request/refill fields.

## Counter clarification (0.28.0)

The menu badge counts medications with at least one current reason needing attention. Acknowledging all reasons or deferring them to a future reminder date reduces the count; those unresolved medications remain visible in the alert window. The badge re-arms on a due reminder or a new/escalated issue. Pending refill requests alone do not acknowledge an alert. Failed checks continue to show `?`, not zero.

The alert window groups medications into Needs attention, Deferred reminders, and Acknowledged (at the bottom). A medication with any unread reason remains in Needs attention; mixed acknowledged/deferred reasons stay with Deferred reminders until they need attention again.
