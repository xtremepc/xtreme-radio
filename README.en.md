<p align="center">
  <img src="docs/schermate/icona.png" alt="Xtreme Radio icon" width="112" height="112">
</p>

<h1 align="center">Xtreme Radio</h1>

<p align="center">Italian and worldwide radio stations in a single app for Windows and Mac, with the sound wave running across the frequency dial.</p>

[Italiano](README.md) | **English**

## Download

Free, from the Xtreme Pc website (pages in Italian):

- **[Download for Windows](https://xtremepc.it/download/xtreme-radio/windows)** (no installation needed)
- **[Download for Mac](https://xtremepc.it/download/xtreme-radio/mac)** (.dmg)
- [Xtreme Radio card on the downloads page](https://xtremepc.it/download#xtreme-radio) (page in Italian), with release notes and previous versions

<p align="center">
  <img src="docs/schermate/principale.png" alt="Xtreme Radio playing Radio Deejay, with the sound wave on the dial" width="900">
</p>

## Features

**Italian stations**
- The 21 main Italian stations, ready to go in the **Italy** tab: Rai Radio 1, 2, 3, Isoradio and Classica, RTL 102.5, Radio Deejay, Radio 105, RDS, Radio Italia, Virgin Radio, Radio Kiss Kiss, m2o, Radio Capital, R101, Radio 24, Radio Monte Carlo, Radiofreccia, Radio Zeta, Radio Radicale and Radio Maria.
- Several stream addresses for each station, tried in order, with Radio Browser as the last fallback.
- The list can be updated from the website without downloading a new version of the app; offline, it uses the last downloaded copy or the one bundled with the app.
- Daily automatic check of the Italian streams, with a notice to the developer when a station isn't playing.

**World stations**
- **World** tab: search by name in the [Radio Browser](https://www.radio-browser.info/) catalogue.
- Filters by **country**, **genre** and **language**.
- Results load page by page as you scroll.
- **Genres** tab: the most popular genres with their number of stations; one click opens the list of stations in that genre.
- Clear messages if the catalogue doesn't respond, with a button to try again.

**Listening**
- Playback of http/https streams, HLS (`.m3u8`) and `.pls`/`.m3u` playlists.
- Play/pause knob and volume; volume and last station played are restored at startup.
- Large name of the station on air with city, genre and an "On air" indicator; tuning and error status.
- Media keys and system controls (title and play/pause in Control Center).
- **Report** button when a station doesn't respond: it sends the station, the address tried, the error and the app version, with no personal data.

**Dial and sound wave**
- Frequency dial with tick marks, station names and an orange pointer.
- Real sound wave (oscilloscope) behind the pointer while the station plays; if the sound can't be read, the wave stays flat, never faked.
- Tune with the mouse wheel, by dragging the pointer, or with the left and right arrow keys.
- Respects the system "reduce motion" setting.

**Favorites and history**
- Star on every station to add it to **Favorites**.
- List of the last 30 **recently played** stations, in the same tab.
- Logos loaded from Radio Browser; if missing, a coloured tile with the station name.

**Interface and settings**
- "Sintonia" look, identical on Windows and Mac: light aluminium, black dial, orange signal, bundled Archivo typeface.
- Interface in **Italian and English**, automatic from the system language or chosen by hand.
- Keyboard navigation and screen reader support (roles and labels on tabs, dial and controls).
- Notice when a new version is out, with a link to the website (checked at most once a day).
- About window with the version, links to the website and to Radio Browser, and the licences of the program and of the typeface.

**Data and security**
- On Windows, data is kept in the `XtremeRadio-dati` folder next to the program: carry it on a USB stick together with your favorites and settings.
- Only one copy of the app at a time: opening it again brings the one already running to the front.
- The app doesn't open windows or navigate to other pages; it asks for no permissions (microphone, location, notifications).

## Screenshots

<p align="center">
  <img src="docs/schermate/mondo.png" alt="Searching world stations" width="760"><br>
  <em>World: search the worldwide catalogue, with filters by country, genre and language.</em>
</p>

<p align="center">
  <img src="docs/schermate/generi.png" alt="Genres tab" width="760"><br>
  <em>Genres: the most listened-to genres, with the number of stations.</em>
</p>

<p align="center">
  <img src="docs/schermate/preferiti.png" alt="Favorites and recently played" width="760"><br>
  <em>Favorites and recently played stations.</em>
</p>

<p align="center">
  <img src="docs/schermate/informazioni.png" alt="About and settings" width="760"><br>
  <em>About and settings: language, version and licence.</em>
</p>

## Requirements

- Windows (64-bit) or Mac (Apple Silicon and Intel).
- An internet connection to listen to the stations.

## First launch

The program isn't signed by an Apple or Microsoft developer, so the system shows a warning the first time you open it.

- **Mac**: right-click the app, choose **Open**, then **Open** again. On recent versions of macOS, if that isn't enough: System Settings → Privacy & Security → **Open Anyway**.
- **Windows**: SmartScreen may show a warning. Click **More info** → **Run anyway**.
- **Windows portable**: favorites and settings are kept in the `XtremeRadio-dati` folder, next to the `.exe`. Copy both to take everything with you. If the folder isn't writable, the app uses the standard Windows data folder.

## Privacy

No accounts, ads or data collection. Favorites, recents and settings stay on your computer. The app contacts Radio Browser for the catalogue, the stations' streams, and the xtremepc.it website for the Italian list and new-version notices. The "Report" feature sends only the station, the address tried, the error and the app version, and only when you press it.

## Licence

© 2026 Xtreme Pc s.a.s. di Ferrero Carlo & C. Free to use, modifications not allowed. The terms are in [LICENZA.txt](LICENZA.txt), which is in Italian. Third-party components (Electron, hls.js, the Archivo typeface) remain under their own licences.

## For developers

Requires Node.js 22: `npm ci`, `npm start` to run, `npm test` and `npm run test:e2e` for the tests, `npm run dist:mac` and `npm run dist:win` to build the packages. Details, updating the Italian stations and the GitHub workflow are in [docs/SVILUPPO.md](docs/SVILUPPO.md) (in Italian).
