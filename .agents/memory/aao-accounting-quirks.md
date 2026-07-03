---
name: AAO accounting app quirks
description: Non-obvious root causes found in the aao-accounting single-file HTML app (Excel export bug, dark-mode color bugs)
---

- The app is a single vanilla `index.html` (~43k lines, no build step) served by a custom `server.mjs` static server, with an inlined SheetJS/XLSX library and a PWA service worker (`public/sw.js`).
- The recurring "مكتبة Excel غير محملة" (Excel library not loaded) bug the user reported was NOT primarily an XLSX loading bug — `getXLSX()` already has a robust triple fallback. The real root cause was the service worker using a **cache-first** strategy for the app shell (`/` and `/index.html`), so browsers could keep serving an old cached build indefinitely; even a manual reload didn't help since the SW intercepted it.
  **Why:** cache-first for navigations means code fixes never reach already-visited users until they clear site data manually.
  **How to apply:** for PWAs like this, always use network-first (with cache fallback only when offline) for the HTML app shell/navigation requests; only use cache-first for static sub-assets (icons, etc). Also bump `CACHE_NAME` and postMessage clients to force a one-time reload on SW activation, so a shipped fix actually reaches users.
- Some UI elements looked wrong ("light" patches) in the otherwise dark theme because a few inline styles referenced CSS custom properties (`--card-bg`, `--bg-secondary`) that were never defined in either the dark `:root` or the `body.light-theme` block — one had a hardcoded light fallback (`var(--bg-secondary,#f8f9fa)`), so it always rendered light regardless of theme.
  **Why:** typo'd/orphaned CSS variable names silently fall back instead of erroring, so they're easy to miss by inspection alone.
  **How to apply:** when auditing a theme bug in a CSS-custom-property-based app, diff the set of `var(--x)` usages against the set of `--x:` definitions across all theme blocks — anything used-but-never-defined is a theme bug.
- Login/single-user enforcement in this app is a hardcoded `DEFAULT_CREDS = { email, pass }` check in client JS (`doLogin()`), with a `localStorage`-based "logged in" flag gating IndexedDB (Dexie) initialization. This is inherent client-only security (no real backend), acceptable for this app's threat model but worth calling out to the user as a limitation.
