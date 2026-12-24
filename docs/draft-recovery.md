# BHR connection resilience and automatic draft recovery

Phase 1 covers Weekly Appointments, Community Rundown and the new quick-note box on each main chart in the same tab. Phases 2 and 3 remain proposals.

## Goal

A Google authorization timeout, ordinary sync or temporary network failure should never silently discard unfinished work. Preserve editing mode, field values, focus, selection and scroll position wherever the browser permits. Keep the existing explicit Save action for committing records. Drafts must never appear in the shared chart, archive, exports or printouts as saved data.

The workspace lock clears editing sessions after preserving the supported editors in memory. See the lock, disconnect, logout and sync paths in app.js, Drive session handling in drive.js and the session reset functions in rundown.js and calendar.js. Distinguish a transient lock from intentional logout, access revocation and an account or workspace change.

## Phase 1 — Preserve the active session

Start with Community Rundown and Weekly Appointments. Protect work while the same tab is alive, including unfinished rows, rich text, highlights, ordering, selected dates, edit targets, unsaved new documents and open or minimized window state.

- Ordinary refreshes should leave the editor mounted and preserve unsaved fields. Retain the original document ID and revision for conflict checking.
- Keep a private in-memory snapshot as the user edits. Capture the latest state before any lock or teardown, including changes made just before a timeout. Exclude credentials. Prevent pending requests from writing through an expired session.
- Attempt renewal when supported. Google and the browser may require a user gesture. Avoid repeated prompts or automatic retry loops. On loss of authorization, lock the workspace immediately and keep protected contents out of view and inaccessible to keyboard, assistive technology and printing.
- Offer a BHR-style **Reconnect** dialog. Only confirm preservation when it succeeded. Suggested copy is “Google connection expired. Your unfinished work is preserved in this tab. Please reconnect to continue.”
- Verify the original authenticated Google account using its stable identity and verify current access to the same Drive workspace folder ID before restoring. Do not rely on display names or email alone. Never expose draft details to another user. Handle canceled sign-in and revoked access safely.
- Restore the editor directly, including caret and scroll where possible. If the remote document changed or disappeared, keep the draft and offer review or saving a separate copy. Never silently overwrite, resurrect deleted documents or duplicate entries after an uncertain save.
- Warn before intentional logout when drafts exist. Offer to return to editing or proceed with clearing them. Keep existing logout and final-sync protections. A failed logout must not destroy work.

Implementation detail: the live form is the in-memory draft. At lock, BHR retains the actual editable row nodes privately, copies the other field values and selection state, then clears the visible workspace. Restoration requires a successful authenticated sync with the original account and folder. The existing Google Identity Services token client uses an interactive account chooser. Use the reconnect button rather than opening a background popup. No new OAuth scopes or silent refresh credentials are used.

Since 0.31.72, new quick-note drafts retain text and selected attachments in tab memory by stable person ID. Reconnection restores only drafts for charts still present. Editing previously saved notes is outside this coverage.

Phase 1 alone cannot guarantee recovery after the browser closes or the operating system ends the tab.

## Phase 2 — Recover after reload, crash or restart

Use a shared asynchronous IndexedDB draft store. Modern browsers provide it without an installation. It is local to the site origin, device and browser profile. An installed web app may have separate storage. No Google API call is needed per draft write.

### Preferred Phase 2 investigation — Google Drive private application data

The preferred option to evaluate is a separate random encryption key for each Google account and workspace, recovered via Google's private Drive application data folder (`appDataFolder`). Minimizing changes to the existing OAuth setup is a priority. **Do not request new scopes during Phase 1.** Phase 2 requires a separate decision before changing production consent or credentials.

- Use Web Crypto authenticated encryption (AES-256-GCM), unique nonces per encryption under a key and authenticated context binding each draft to its owner, workspace, type and version. Store ciphertext and minimal recovery metadata in IndexedDB on that browser. Never put a key in the shared Infirmary-BHR folder, localStorage, logs, URLs or the repository.
- After Google identity, workspace membership and current permissions are verified, retrieve the key from the user's private app data and hold it in memory only while authorized. Encrypt subsequent checkpoints locally without additional Drive calls per keystroke. Clear the in-memory key when locked or signed out. Never derive it from an OAuth token or public account ID.
- Evaluate the additional `https://www.googleapis.com/auth/drive.appdata` scope and any console configuration, consent, testing-user, administrator or verification requirements in an isolated test first. Do not assume the current Drive scope covers app data. Prefer optional, incremental consent on explicit opt-in. Keep existing sign-in and Phase 1 usable if declined or unavailable. Preserve the current client ID, scopes and redirect configuration unless changes are separately approved.
- Test first-use races, key loss, revocation, key rotation, offline start, permission removal and shared devices. Never silently replace a missing key for existing drafts. A lost key or cleared browser storage can make recovery impossible. Drive holds the key, not the draft, so recovery remains specific to the device and browser profile.
- This protects against casual inspection of stored ciphertext. A compromised Google account, malicious same-origin script or unlocked session is outside that protection. Review the security boundary before enabling sensitive drafts. No extra installation or separate passphrase is expected if this option proves suitable.
- Alternatives are a memory-only key (no restart recovery) or a user-supplied passphrase (additional friction and key-loss risk). If the OAuth change is impractical, retain Phase 1 and discuss alternatives before persisting data.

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

## Prompt for the next investigation

“Read docs/draft-recovery.md and assess the proposed Phase 2 appDataFolder approach, especially OAuth requirements. Report findings before changing consent, permissions or production code.”
