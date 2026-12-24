# The Web trial

Open The Web on the desktop. Enter an HTTPS address or use a bookmark. Use + for another tab, drag tabs to reorder them, or right-click one for more actions. The Window menu opens another window or snaps the viewer beside the chart on desktop.

The toolbar tracks addresses launched through BHR. Links followed inside an external page may change the site without updating the address bar. Use the external link to open the launch address in your browser if a site blocks embedding or needs a login. Verify the address in your browser before signing in. Embedded sites cannot access BHR records through the viewer. Never enter private chart information into public sites.

Stars last for the unlocked session. Preferences → Web bookmarks… saves shared public links in the workspace. Keep names, addresses and paths free of patient information and secrets. BHR clears viewer windows on lock. Your browser may retain site data and external tabs.

## Disabled in 0.31.71

To restore the trial, set `const webEnabled=true;` in app.js, restore the viewer script, stylesheet and icon to the service worker assets and bump the release and cache versions.
