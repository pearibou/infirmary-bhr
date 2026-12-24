# The Web trial

Open The Web on the desktop. Enter an HTTPS address or use a bookmark. Use + for another tab, drag tabs to reorder them, or right-click one for more actions. The Window menu opens another window or snaps the viewer beside the chart on desktop.

The toolbar tracks addresses launched through BHR. Links followed inside an external page may change the site without updating the address bar. Use the external link to open the launch address in your browser if a site blocks embedding or needs a login. Verify the address in your browser before signing in. Embedded sites cannot access BHR records through the viewer. Never enter private chart information into public sites.

Stars last for the unlocked session. Preferences → Web bookmarks… saves shared public links in the workspace. Keep names, addresses and paths free of patient information and secrets. BHR clears viewer windows on lock. Your browser may retain site data and external tabs.

## Disable

Set `const webEnabled=false;` in app.js and release with the usual app script version and service worker cache update. This removes the desktop icon and preferences entry without deleting shared links.
