# BHR Quick Note Archive

Design approved for future implementation in `pearibou/infirmary-bhr`. This plan covers clinical quick notes only. Formal clinical notes remain unchanged.

## Main patient record

- Display the 10 most recent quick notes by entry timestamp, newest first. Preserve the current note layout, editing, attachment thumbnails and controls.
- Always show a centered archive link at the end of the list. Use **Go to archive…** for 0–9 notes and **View more quick notes…** for 10 or more. Append the count of additional notes in parentheses only when positive.
- Limit rendering to those 10 notes. Keep the complete history intact, including existing print and export behavior.

## Quick Note Archive window

Open a separate, resizable window inside BHR. Identify the patient in the title and keep the archive tied to that patient. Include **all** quick notes, including the latest 10, so a single search covers the entire history.

Use compact directory-style rows. Place a disclosure arrow at the far left. Show the attachment count immediately after the date and time, followed by the note preview and **Author** at the far right.

|   | Date and time | Attachments | Note preview | Author |
|---|---|---|---|---|
| ▶ | 12/17/2026 14:32 | 📎 2 | Returned from appointment… | A. Example |
| ▶ | 12/16/2026 09:15 | 📎 3 | Dressing changed this morning… | B. Example |
| ▶ | 12/15/2026 18:20 | | Reports feeling better today… | Not recorded |

- Truncate the preview to one line. Show the original recorded author. For legacy notes with no author, use “Not recorded”. Never infer authorship from the current user or last editor.
- Show a paperclip and count from attachment metadata. Leave the cell blank for zero.
- Clicking or tapping the arrow expands the row vertically in place. Show the complete familiar quick note, clickable thumbnails, editing and existing controls. Toggle again to collapse. Allow multiple expanded rows for comparison and provide **Collapse all**.
- Keep the layout readable on phones. Support keyboard and touch controls, accessible expansion state and independent scrolling.

## Finding and printing notes

- Filter instantly against full note text, including text beyond the preview. Combine search with inclusive start and end date filters. Allow clearing filters.
- Default to newest first. Clicking the date heading toggles chronological direction.
- Provide checkboxes independent of expansion and a **Print selected notes** action. Keep selection tied to stable note IDs across sorting. Show the selected count and make the print scope clear when filtering.
- Reuse BHR's native print workflow and existing attachment inclusion choice. Print full selected entries even if collapsed. Omit attachment filenames from printouts.

## Performance and data safety

Use the existing synchronized note data and attachment references. No new backend, schema migration or external library is expected. Preserve patient and note IDs, timestamps, attribution and attachment links. Reuse existing save and conflict handling. Refresh both views after edits.

Collapsed rows must issue zero attachment downloads. Create thumbnail controls only on expansion and fetch images only when visible. Reuse the existing thumbnail cache and document icons. Release expanded content on collapse. Explicit opening or printing with attachments can fetch the required files. Search, sort and count from metadata and text alone. This design reduces rendering and image traffic. It does not reduce the underlying history synced from Drive.

## Verification before release

Use synthetic data on desktop and mobile. Check 0, 10, 11 and hundreds of notes, missing authors, long text and mixed attachments. Verify counts, ordering, full-text search, date boundaries, multiple expansions, collapse, editing and both print choices. Inspect network requests with a cold cache to confirm older hidden notes and collapsed rows fetch no attachments. Check patient switching and sign-out for stale content. Follow current BHR versioning and release instructions.
