# Tab Organizer MVP

A minimal Chrome Manifest V3 extension that captures all tabs in the current window, persists the captured collections in `chrome.storage.local`, and displays the latest lists inside the popup UI.

## Project Structure

- `extension/manifest.json` – MV3 configuration (popup, service worker, permissions, icons)
- `extension/background.js` – service worker maintaining the in-memory tab list and responding to popup requests
- `extension/popup.html` / `popup.css` / `popup.js` – popup UI that triggers tab capture (整理分頁) and renders the latest list
- `extension/icons/` – simple placeholder icons for Chrome UI

## Local Testing (Chrome)

1. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select the `/home/raypeng/wp-final/extension` directory.
4. Pin the extension (optional) so the action button is visible.
5. Open several tabs in the current window.
6. Click the extension icon → in the popup, press **整理目前視窗**.
7. The popup lists all tabs (title + URL). Re-open the popup to see the last captured collection even after closing Chrome; Chrome persists that data via `chrome.storage.local`.

## Roadmap Toward Full Feature Set

The following phases build on the MVP toward the complete functionality described earlier. Each phase assumes completion of prior items unless noted.

### Phase 1: Persistence & List Basics
- Swap in-memory storage for `chrome.storage.local` with load/save helpers.
- Add timestamped "collections" so each capture becomes a saved list.
- Provide basic list selection in the popup (view recent collections, rename, delete).

### Phase 2: Manual Entry & Integration
- UI to manually add URLs (validate duplicates, allow notes).
- Import from existing bookmarks / shareable link ingestion.
- Simple deduplication toggle per list.

### Phase 3: Group & Tab Management Enhancements
- Create sub-groups within a list (name + color, mirroring Chrome groups).
- Pin/unpin, reorder tabs/groups from the popup (using `chrome.tabs.update`/`move`).
- Add quick actions per tab: copy URL, add note, remove, reopen.

### Phase 4: Sharing & Collaboration
- Generate shareable URLs (persist lists to backend or cloud storage).
- Permissions to remove duplicates for self vs. others; audit actions.
- Optional login/profile to manage shared access.

### Phase 5: Open Behavior Controls
- Settings for where to open (new window vs. current) and scope (entire list / group / single tab).
- Remember last choice; allow multi-window launches.

Each phase can be expanded incrementally, ensuring UI remains understandable and code stays modular (e.g., separating storage, tab actions, and UI state modules).
