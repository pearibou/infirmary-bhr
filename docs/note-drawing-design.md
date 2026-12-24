# Drawing tools in note editors

## Shared desktop sticky notes

Sticky drawing was introduced in 0.15.0.

- A small pencil/palette button opens a compact floating tools pane and stays visibly depressed while drawing mode is active.
- Basic ink colors: black, red, blue, green and purple. Fine, medium and broad brush sizes.
- Draw in the sticky editor's drawing area with a mouse, finger or stylus. Turning the pencil off disables drawing but retains the artwork.
- Text and drawing can coexist; a drawing-only sticky is allowed. An entirely empty sticky cannot be saved.
- Undo removes the last stroke; Clear drawing clears the drawing, leaving the text. Cancel leaves the saved sticky unchanged.
- Store bounded vector strokes with normalized coordinates, color and brush size, rather than base64 images. This keeps drawings resizable and validates data before rendering.
- Drawings are protected runtime information, synced inside the sticky record in private Drive directory JSON. No real drawing belongs in frontend assets, test fixtures, logs or the repository.
- All connected users can edit shared stickies and delete them through the existing permanent-delete confirmation. Creator identity remains intact; edits record their editor and time. This shared permission does not change clinical note ownership rules.
- Minimized stickies occupy a strip immediately below the menu bar. Restore them by clicking. Minimization is per browser session, not a change to the shared note; it does not hide the note for other staff.
- Clear editor strokes, canvas pixels, context menus and minimized labels on logout/disconnection. Log edit metadata without copying message text or stroke data to the Event Log.

## Clinical illustrations (0.31.73)

Quick notes and formal notes use their existing author-only editing and attachment flows. The editor and diagrams load on demand. No new record fields or migration are needed. Staged images are private in-memory File objects until the note is saved. Unattached formal notes follow the existing UNSORTED workflow.

The original PNG includes the rendered illustration, description and numbered legend. An uncompressed PNG iTXt chunk stores the template and drawing data for **Start from previous…**. The loader validates the chunk and drawing commands before drawing on canvas. Reuse generates an independent file and does not move or modify the source. External editing or conversion may strip this data.

Treat the entire PNG as private clinical data. Erasing is visual and the editable data can contain strokes underneath. Never use this tool for redaction. Template drawings are schematic location guides only. Confirm laterality, legend entries and scale independently.

The standard attachment print option includes the rendered image. Closing the editor without attaching or losing the session discards work still on its canvas.
