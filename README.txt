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
- Switch between dark and light themes. The layout supports keyboard
  navigation and reduced-motion preferences.
- Save collection data in this browser's localStorage or sign in with Google
  to sync your watchlist and nickname in your private Google Drive app-data
  folder.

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
Catalog search and remote posters require an internet connection. Without
Google sign-in, your collection is stored only in this browser and device.
With Google sign-in, the watchlist and nickname are saved to your Google Drive
app-data folder.

The existing watchlog-items-v1 localStorage key is retained so existing
WatchLog collections in this browser continue to be used by NextEp.
