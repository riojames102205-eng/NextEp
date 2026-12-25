NextEp
======

NextEp is a personal movie and series tracker for people who like to keep their
next watch close. It does not stream video.

Features
--------
- Search the Cinemeta catalog for movies and series and save results to your
  watchlist.
- Organize titles as Planned, Watching, or Watched; filter and search your
  collection.
- Rate titles from 1 to 10, add a review, and edit or remove saved titles.
- Browse poster rows, use the featured title, and open title details. On touch
  screens, tap a poster to open the details sheet.
- The featured banner includes an interactive neon-tube background when online
  in a WebGL-capable browser. Move the pointer to interact and click the banner
  background to randomize its colors. The effect is optional; the rest of the
  app works without it.
- The featured action includes a pointer-tracking glow and an animated arrow.
- NextEp uses a fixed dark red-noir theme. The layout supports keyboard
  navigation and reduced-motion preferences.
- Sign in with Google to view and manage your collection. Your watchlist and
  nickname sync to your private Google Drive app-data folder; signing out hides
  the collection.

Run locally
-----------
1. Open the NextEp folder in VS Code.
2. Start a local web server (for example, with the Live Server extension).
3. Open index.html through the local server. Online catalog search and posters
   require an internet connection.

Install on a phone
------------------
A Progressive Web App must be served from HTTPS or localhost to install.
- iPhone: deploy the folder to an HTTPS host, open it in Safari, tap Share,
  then choose Add to Home Screen.
- Android: open the HTTPS URL in Chrome and choose Install app or Add to Home
  screen.

Offline and saved data
----------------------
The app shell is cached for offline launch after it has been visited online.
Catalog search, remote posters, and loading or syncing a collection require an
internet connection. A Google sign-in is required to view and manage a
collection. Your watchlist and nickname are saved to your Google Drive
app-data folder and cached in the browser. Signing out hides the collection;
signing back in loads the selected Google account's list.

An older browser-only watchlist is not shown while signed out. When a Google
account has no saved watchlist, NextEp can offer to import that older list.
