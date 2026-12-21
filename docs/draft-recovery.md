# BHR connection resilience and automatic draft recovery

Design for future implementation. This document alone changes no application behavior.

## Goal

A Google authorization timeout, ordinary sync or temporary network failure should never silently discard unfinished work. Preserve editing mode, field values, focus, selection and scroll position wherever the browser permits. Keep the existing explicit Save action for committing records. Drafts must never appear in the shared chart, archive, exports or printouts as saved data.

The current workspace lock clears editing sessions. Start by reviewing the lock, disconnect, logout and sync paths in app.js, Drive session handling in drive.js and the session reset functions in rundown.js and calendar.js. Distinguish a transient lock from intentional logout, access revocation and an account or workspace change.

## Phase 1 — Preserve the active session

Start with Community Rundown and Weekly Appointments. Protect work while the same tab is alive, including unfinished rows, rich text, highlights, ordering, selected dates, edit targets, unsaved new documents and open or minimized window state.

- Ordinary refreshes should leave the editor mounted and preserve unsaved fields. Retain the original document ID and revision for conflict checking.
- Keep a private in-memory snapshot as the user edits. Capture the latest state before any lock or teardown, including changes made just before a timeout. Exclude credentials. Prevent pending requests from writing through an expired session.
- Attempt renewal when supported. Google and the browser may require a user gesture. Avoid repeated prompts or automatic retry loops. On loss of authorization, lock the workspace immediately and keep protected contents out of view and inaccessible to keyboard, assistive technology and printing.
- Offer a BHR-style **Reconnect** dialog. Only confirm preservation when it succeeded. Suggested copy is “Google connection expired. Your unfinished work is preserved in this tab. Please reconnect to continue.”
- Verify the original authenticated Google account using its stable identity and verify current access to the same Drive workspace folder ID before restoring. Do not rely on display names or email alone. Never expose draft details to another user. Handle canceled sign-in and revoked access safely.
- Restore the editor directly, including caret and scroll where possible. If the remote document changed or disappeared, keep the draft and offer review or saving a separate copy. Never silently overwrite, resurrect deleted documents or duplicate entries after an uncertain save.
- Warn before intentional logout when drafts exist. Offer to return to editing or proceed with clearing them. Keep existing logout and final-sync protections. A failed logout must not destroy work.

Phase 1 alone cannot guarantee recovery after the browser closes or the operating system ends the tab.

## Phase 2 — Recover after reload, crash or restart

Use a shared asynchronous IndexedDB draft store. Modern browsers provide it without an installation. It is local to the site origin, device and browser profile. An installed web app may have separate storage. No Google API call is needed per draft write.

### Privacy and storage

- Before persisting clinical drafts, design and review encryption and key recovery for shared devices. IndexedDB provides storage and origin isolation. It does not provide per-Google-user access control or application-level encryption. Other apps on the same origin can share storage access.
- Use established authenticated encryption through Web Crypto. Protect keys separately from stored ciphertext and gate recovery on verified identity and workspace access. Decide how an authorized user can recover the key after a restart. If safe recovery is unavailable, retain in-memory protection and clearly disclose the limitation. Never fall back to plaintext clinical drafts.
- Minimize unencrypted metadata. Exclude patient names and content from storage keys, logs, diagnostic messages and pre-login prompts. Scope drafts by account, workspace, app, stable target and unique draft ID. Track schema version, baseline revision and save generation. Protect concurrent tabs from overwriting each other's drafts.
- Set and document an expiration period for abandoned drafts. Remove drafts on confirmed save, explicit discard or confirmed logout. Prevent late asynchronous writes from recreating cleared drafts. Clear in-memory sensitive state on logout.
- Store existing attachment references by stable ID. Treat pending device files separately. Assess encryption, size, quotas and recovery before persisting blobs. Tell the user if files need reselecting. Avoid uploading attachments merely to autosave.

### Autosave and restoration

- Save changed drafts after about two seconds of inactivity. Add a periodic checkpoint during continuous typing and attempt a flush when the page becomes hidden or loses focus. Browser shutdown events are best effort. Never depend on an unload handler alone.
- Use atomic writes and serialize revisions so older writes cannot replace newer work. Show a subtle “Draft saved locally · 10:42:16 AM” only after the transaction succeeds. Distinguish local recovery from a successful Drive save.
- If storage is full, blocked, evicted or unavailable in private browsing, keep editing available, preserve memory state where possible and warn that durable recovery is unavailable. Local drafts are not backups or cross-device synchronization.
- After verified sign-in, offer **Resume editing** and **Discard draft** with the document type and last local save time. Allow a user to choose among multiple drafts. Confirm destructive discard. Check current Drive revisions before committing recovered edits.
- Keep startup light. Load draft contents only when needed and avoid recurrent network or storage work for unchanged forms.

## Phase 3 — Adopt across BHR

Use reusable editor adapters for snapshot, restore, dirty tracking, validation, save confirmation and cleanup. Preserve existing patient and row IDs, attribution, permissions and conflict safeguards.

1. Highest priority — Community Rundown, Weekly Appointments, formal clinical notes and Expense Reports.
2. High priority — person records, fax cover sheets, clinical quick notes, medications and refills.
3. Then cover vital signs, immunizations and medical history.

## Verification and rollout

Use synthetic records only. Test desktop, mobile and installed-app behavior. At each phase verify ordinary resync while typing, expiry during an unfinished entry and a pending save, offline recovery, canceled reconnect, same-account recovery, wrong account or workspace, revoked access, remote edits or deletion, and logout cleanup. Confirm no loss of text, formatting, focus or stable identifiers and no unexpected shared writes.

For persistent storage also test reload, tab termination, multiple tabs, interrupted transactions, quota failures, missing keys, expiration, failed save, attachment recovery and cleanup. Inspect storage and logs for sensitive plaintext. Document limitations and provide a short user test list at each phase.

## Prompt to begin

“Read docs/draft-recovery.md and implement Phase 1 for Community Rundown and Weekly Appointments. Preserve the workspace lock and existing saved data. Test with synthetic records and tell me what to verify before Phase 2.”
