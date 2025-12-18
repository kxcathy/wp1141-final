# Chrome Web Store Listing Content

## Product Description (產品詳細資料的「說明」)

Tab Organizer is a powerful browser extension that helps you capture, organize, and manage your browser tabs efficiently. With Tab Organizer, you can:

- **Capture Current Window Tabs**: Instantly save all tabs from your current browser window into organized lists with a single click, preserving tab groups with their names and colors
- **Tab Group Support**: Automatically preserve Chrome tab group structures (names, colors) when capturing tabs, and restore them when opening saved lists
- **Stash List**: Quick-access temporary list for saving tabs on-the-fly without creating a formal list, with badge notification showing item count
- **Context Menu Integration**: Right-click on any link to instantly add it to your stash list
- **Bookmark Integration**: Import tabs from your existing bookmarks by selecting from your bookmark tree
- **Create Multiple Lists**: Organize your tabs into separate lists for different projects, topics, or purposes
- **Manage Tab Collections**: Add, remove, reorder, and rename tabs within your lists
- **Drag and Drop Sorting**: Intuitively reorder tabs and groups within lists or move items between lists using drag and drop
- **Pin Feature**: Pin important tabs or groups to keep them at the top of your lists for quick access
- **Duplicate Detection**: Automatically detect duplicate tabs across your lists to help maintain clean collections
- **Manual Tab Entry**: Manually add URLs to your lists with custom titles
- **Full Page View**: Access a dedicated full-page interface for managing your lists with sidebar navigation
- **Persistent Storage**: All your lists are saved locally in your browser and persist across sessions
- **Share Lists**: Publish your tab lists to share with others via shareable links (optional feature, requires API configuration)
- **Quick Access**: Open individual tabs, groups, or entire lists directly from the extension popup

Perfect for researchers, developers, students, and anyone who frequently works with multiple browser tabs. Tab Organizer helps you declutter your browser while keeping important tabs organized and easily accessible.

---

## Justification for "tabs" Permission (要求 tabs 權限的理由)

The extension requires the `tabs` permission to provide its core functionality:

1. **Capture Current Window Tabs**: To read the titles and URLs of all tabs in the current browser window when creating a new list
2. **Display Tab Information**: To show tab titles and URLs in the extension's popup interface
3. **Open Tabs from Lists**: To open saved tabs when users click on items in their lists
4. **Query Tab State**: To check which tabs are currently open and their properties (pinned status, etc.)

The extension only accesses tab information when explicitly requested by the user (e.g., when clicking "Create New List" or opening a saved tab). It does not monitor or track browsing activity in the background.

---

## Justification for "storage" Permission (要求 storage 權限的理由)

The extension requires the `storage` permission to:

1. **Save Tab Lists**: Persist user-created tab lists locally using `chrome.storage.local`
2. **Maintain List State**: Store list names, tab collections, timestamps, and user preferences
3. **Data Persistence**: Ensure that saved lists remain available after closing and reopening the browser
4. **Local-Only Storage**: All data is stored locally on the user's device and is never transmitted to external servers (except when explicitly sharing a list via the optional sharing feature)

The extension uses Chrome's local storage API to maintain user data entirely on-device, providing a fast and private way to manage tab collections without requiring cloud accounts or external services.

---

## Justification for Website Access Permission (要求網站存取權限的理由)

The extension requires access to all websites (`<all_urls>`) to:

1. **Open Saved Tabs**: When users click on a saved tab in their list, the extension needs to open that URL in a new browser tab, regardless of which website it points to
2. **Capture Tab URLs**: To save the complete URLs of tabs from any website when creating a list
3. **Manual URL Entry**: To allow users to manually add any URL to their lists and verify its validity

The extension does not read, modify, or intercept content from websites. It only accesses URLs to:
- Display them in the extension interface
- Open them when requested by the user
- Save them as part of tab lists

All website access is user-initiated and transparent. The extension does not perform any background data collection or website content analysis.

---

## Justification for "tabGroups" Permission (要求 tabGroups 權限的理由)

The extension requires the `tabGroups` permission to preserve Chrome's native tab group functionality during tab capture and restoration:

1. **Capture Tab Group Structure**: When creating a new list, the extension reads existing tab group information (IDs, names, colors) to preserve the organizational structure users have established.
2. **Restore Tab Groups**: When opening a saved list, the extension recreates Chrome tab groups with the same names and colors, allowing users to restore their complete organizational setup, not just individual tabs.
3. **Maintain Group Hierarchy**: The extension preserves the visual order and grouping of tabs, enabling users to maintain workflow organization across browser sessions.

The extension only accesses tab group information when users explicitly click "Create New List" or open a saved list containing group information. It does not monitor, modify, or track tab groups in the background. All operations are user-initiated and transparent, used solely to enhance tab organization by maintaining the visual structure users create in Chrome.

---

## Justification for "contextMenus" Permission (要求 contextMenus 權限的理由)

The extension requires the `contextMenus` permission to provide quick-access functionality for saving links:

1. **Right-Click Menu Integration**: The extension adds a "存入暫存清單" (Add to Stash List) option to the browser's right-click context menu when users right-click on links, providing a quick way to save links without opening the extension popup.

2. **Quick Link Saving**: Users can instantly save any link by right-clicking and selecting the stash option, making it easy to collect links for later review.

3. **Stash List Feature**: The context menu option adds links to the stash list, a temporary collection that allows users to quickly accumulate links before organizing them into formal lists.

The extension uses this permission exclusively to create a single context menu item that appears only when right-clicking on links, process the link URL and title when clicked, and add the link to the stash list. It does not monitor right-click events, access context menu data without user interaction, create multiple menu items, or interfere with other context menu functionality.

---

## Justification for "bookmarks" Permission (要求 bookmarks 權限的理由)

The extension requires the `bookmarks` permission to enable users to import tabs from their existing bookmark collections:

1. **Bookmark Import Feature**: The extension provides a "從書籤選擇" (Select from Bookmarks) mode that allows users to browse their bookmark tree and select bookmarks to add to tab lists.

2. **Bookmark Tree Access**: To display the bookmark tree structure in the extension's interface, the extension reads the bookmark hierarchy using `chrome.bookmarks.getTree()`, allowing users to navigate through folders and select specific bookmarks.

3. **Bookmark Selection**: Users can select multiple bookmarks from different folders and add them to a list in one operation, efficiently creating tab lists from existing bookmarks.

The extension only accesses bookmark data when users explicitly switch to "從書籤選擇" mode or open bookmark folders in the interface. It does not monitor bookmark changes, automatically sync bookmarks, modify or delete bookmarks, access bookmarks in the background, or track bookmark usage patterns.

---

## Justification for "windows" Permission (要求 windows 權限的理由)

The extension requires the `windows` permission to:

1. **Window Management**: Query and manage browser windows when capturing tabs from the current window
2. **Window Context**: Identify which window tabs belong to when creating lists, ensuring accurate tab capture
3. **Window Tracking**: Track window-to-list relationships for advanced features like parent list tracking

The extension only accesses window information when users explicitly request tab capture or when opening saved lists. It does not monitor window changes in the background or track window usage patterns.

---

## Remote Code Usage (是否使用「遠端程式碼」)

**No, this extension does not use remote code execution.**

All code is bundled within the extension package and executed locally. The extension:
- Does not use `eval()` or similar dynamic code execution functions
- Does not load or execute JavaScript from remote servers
- Does not inject remote scripts into web pages
- All functionality is implemented using static JavaScript files included in the extension package

The only external network requests made by the extension are:
- **Optional API calls**: When users explicitly choose to share a list, the extension makes HTTP requests to a user-configured API endpoint to publish the list. This is an optional feature that requires explicit user action and configuration.
- **Optional Telemetry**: The extension may send anonymous usage statistics (list count, tab count, top domains) to help improve the extension. This is done via optional telemetry API calls and does not include personal information or browsing history.

All core functionality operates entirely offline using local storage and browser APIs.

---

## Single Purpose Statement (單一用途說明)

**Tab Organizer's single purpose is to help users organize and manage browser tabs by capturing them into saved lists for later access.**

The extension enables users to:
- Capture all tabs from the current browser window into organized lists
- Create multiple named lists for different projects or purposes
- Manage tab collections (add, remove, reorder, rename, drag and drop, pin)
- Access saved tab collections without keeping all tabs open
- Share tab collections with others (optional feature)
- Import tabs from bookmarks
- Use a quick-access stash list for temporary tab collection

All functionality serves this single purpose: organizing browser tabs into manageable, persistent lists stored locally in the browser. The extension does not perform web browsing, content modification, data collection, analytics, advertising, or any functionality unrelated to tab organization. The optional sharing feature extends the core purpose by allowing users to share their organized tab collections.

---

## Website Links (網站連結)

### Required Links (必需連結)

**Privacy Policy (隱私政策連結)** - **RECOMMENDED (強烈建議)**

Since the extension has an optional sharing feature that connects to an external API (`https://wp1141-final.vercel.app/api/lists`) and optional telemetry functionality, it is **strongly recommended** to provide a privacy policy link. The privacy policy should explain:

- What data is collected (if any)
- How data is stored (locally vs. on servers)
- When data is transmitted to external servers:
  - Only when users explicitly choose to share a list (sharing feature)
  - Optional anonymous usage statistics (telemetry) for improving the extension
- What data is included in telemetry (list count, tab count, top domains - no personal information or browsing history)
- How users can control their data
- Contact information for privacy concerns

**Example Privacy Policy URL:**
- `https://wp1141-final.vercel.app/privacy` (if you have a privacy policy page)
- Or create a simple privacy policy page explaining that:
  - All data is stored locally by default
  - Data is only sent to external servers when users explicitly choose to share a list
  - Optional telemetry sends anonymous statistics (no personal data)
  - Users can configure or disable the sharing feature

### Optional Links (可選連結)

**Homepage URL (首頁連結)** - Optional
- If you have a dedicated website for the extension, you can provide it here
- Example: `https://wp1141-final.vercel.app` (your deployed Next.js app)

**Support URL (支援網站連結)** - Optional but Recommended
- Link to a support page, GitHub repository, or documentation
- Example: `https://github.com/your-username/tab-organizer` (if you have a public repo)
- Or: `https://wp1141-final.vercel.app/support` (if you have a support page)

**Note:** Even if these links are optional, providing them can:
- Build user trust
- Help users get support
- Provide transparency about the extension's functionality
- Improve the extension's credibility in the Chrome Web Store

---

## Summary (總結)

**Required:**
- ✅ Product Description
- ✅ Permission justifications (tabs, storage, website access, tabGroups, contextMenus, bookmarks, windows)
- ✅ Remote code usage declaration
- ⚠️ **Privacy Policy (strongly recommended due to optional API sharing feature and telemetry)**

**Optional but Recommended:**
- Homepage URL
- Support URL

**Not Required:**
- The extension does not require a website to function (core features work offline)
- However, since sharing feature connects to an external API, a privacy policy is highly recommended
