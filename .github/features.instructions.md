# Hidden Shelf - Complete Feature Documentation

This document provides a comprehensive overview of all features, functionality, and technical details in the current Hidden Shelf implementation (Vue 3 edition). It serves as the definitive reference for every feature in the app.

## Table of Contents

1. [Core Architecture](#core-architecture)
2. [Authentication System](#authentication-system)
3. [User Interface Components](#user-interface-components)
4. [Link Management](#link-management)
5. [Category System](#category-system)
6. [Tag System](#tag-system)
7. [Sharing & Collaboration](#sharing--collaboration)
8. [Import/Export Features](#importexport-features)
9. [Theming & Customization](#theming--customization)
10. [Database Schema](#database-schema)
11. [API Endpoints](#api-endpoints)
12. [Public Link Viewing](#public-link-viewing)
13. [Security Features](#security-features)
14. [Configuration](#configuration)
15. [Testing](#testing)

## Core Architecture

### Tech Stack

- **Backend**: Node.js + Hono 4.x with better-sqlite3
- **Database**: SQLite with migration system
- **Frontend**: Vue 3 (Composition API + `<script setup>`), Vite 5, Pinia, Vue Router (hash-based)
- **Styling**: Tailwind CSS 3.4
- **Icons**: MDI (Material Design Icons) via `@mdi/font` CDN — `<i class="mdi mdi-*">` syntax
- **Authentication**: Magic link email authentication (passwordless) + Google OAuth
- **Session Management**: Cookie-based sessions with in-memory store
- **Testing**: Vitest 1.6 + @vue/test-utils + jsdom (frontend), Vitest (backend)

### File Structure

```
├── backend/                    # Hono.js backend
│   ├── src/routes/             # API route modules
│   ├── src/lib/                # Database, helpers, mailer
│   ├── src/middleware/          # Session, auth guards
│   └── tests/                  # Backend tests
├── backend/migrations/         # SQLite migration SQL files
├── public/                     # Static files; app/ is the built frontend
├── frontend/                   # Vue 3 application
│   ├── src/
│   │   ├── components/         # Vue components by feature
│   │   │   ├── categories/     # CategoryManager, CategoryFilterBar
│   │   │   ├── common/         # BaseModal, ContextMenu, ImportExportModal
│   │   │   ├── feedback/       # ToastList
│   │   │   ├── layout/         # AppShell, TopNav
│   │   │   ├── links/          # LinkCardView, LinkCardEdit, LinkFormModal
│   │   │   └── tags/           # TagManager
│   │   ├── composables/        # useTheme
│   │   ├── lib/                # httpClient
│   │   ├── router/             # Vue Router index.js (hash mode)
│   │   ├── services/api/       # API service modules (one per resource)
│   │   ├── stores/             # Pinia stores (app, auth, toast)
│   │   ├── test/               # Test setup
│   │   └── views/              # Route views (Login, Dashboard, View, Edit, Profile)
│   ├── vite.config.js
│   └── vitest.config.js
└── docker-compose.yml          # Docker dev/build/test profiles
```

### Key Design Patterns

- **Backend Abstraction Layer** — All API calls go through `frontend/src/services/api/` modules. No hardcoded endpoints in components.
- **Component-Based Architecture** — Components organized by feature domain with reusable common components.
- **Clean URLs** — Routes are plain paths (`/dashboard`, `/edit`). The backend serves the app for those paths only. Old `#/route` links are rewritten to the clean URL on load. A catch-all route (`/:pathMatch(.*)*`) redirects unknown in-app URLs to `/dashboard` and shows a toast notification.
- **Teleport Pattern for Modals** — All modals/overlays use `<Teleport to="body">` to escape parent layout styles.
- **Docker-First Development** — `make dev` for HMR, `make build-frontend` for production, `make test` for all tests.

## Authentication System

### Magic Link Authentication

- **Email-based login**: No passwords required
- **One-time tokens**: 15-minute expiry for security
- **Session persistence**: 30-day session lifetime
- **Google OAuth integration**: Alternative login method via `backend/src/routes/auth.js` (Google OAuth endpoints)
- **Return URL support**: Redirect users after login

### Login Flow Features

- Remember email addresses on device
- Welcome back flow for returning users
- **Share code handling during login**: If a `?share=CODE` param is present, it's saved to `sessionStorage` before login so it survives the auth redirect. After login, `checkPendingShare()` in the app store picks it up and triggers the join flow.
- **Who can join** (`SIGNUP_MODE`, see Ask to join below): when sign-up isn't open, a box above the sign-in buttons (`join-hint`) says what signing in does for someone new: in `approval` they can then ask to join and an admin decides; in `invite` an invited email gets its account and anyone else sees a note, with nothing created. The Check your email screen repeats it (`sent-join-hint`). Same words for every address, so nothing tells whether an account exists
- Automatic session validation on app load via `authApi.me()`

### Implementation

- **View**: `LoginView.vue` — extracts `share` query param, stores to sessionStorage, shows email/magic-link form + Google OAuth button
- **Store**: `auth.js` — manages `user`, `isAuthenticated`, calls `authApi.login()` / `authApi.me()`
- **API**: `authApi.js` → `/api/auth/*`
- **Backend**: `backend/src/routes/auth.js` — token generation, session management

## User Interface Components

### Main Navigation (`TopNav.vue`)

- Mode switching tabs: Dashboard, View, Edit, Profile
- User avatar with initials (`profile-button`) opens the account menu (`profile-menu-panel`, `role="menu"`): your email, then Settings (`/profile`), Sharing (`/sharing`), Admin (`/admin`, only when `authStore.canUpdate`) and Log out (`authStore.logout`). Closes on Escape, a click outside, Tab or a route change; arrow keys, Home and End move between items
- Every control in the bar is the same height: 32px on phones (`h-8`), 40px from `sm` (`sm:h-10`), so the View/Edit pill, Search (phones), Tools, theme and avatar line up
- Responsive design
- Search box (`nav-search`, md+): focused when the app opens, but only when `(min-width: 768px) and (pointer: fine)` matches, nothing else has focus and no dialog is open. `/` jumps to it
- Floating search bar (`FloatingSearch.vue`, `floating-search`, below md): only when the user setting `floating_search === true` (off by default, a switch in Settings, saved on flip). One rounded, blurred bar at the bottom of every `AppShell` page, placed with `inset-x-2 bottom-[max(0.5rem,safe-area)]` so no fixed layer touches the screen edge (iPhone Safari tints its toolbar from one, which showed as a black strip) (the input itself, transparent, no inner border). Shows at the top of the page (≤80px, so on load), while focused, and after `nav-search-button` focuses it; hides on scroll down and does not come back on its own mid-page, so it never slides in under a tap meant for a link. Taps are ignored for 400ms after it appears (`pointer-events-none`). Typing on iPhone: a tap focuses with `preventScroll` and any page scroll in the next 800ms is undone, and the bar is lifted above the keyboard via `visualViewport` (inline `bottom`), so the page behind never jumps. A small close-keyboard icon (`floating-search-done`, 44px, only while focused, keeps focus on press) and Enter close the keyboard. The first letter typed smoothly scrolls the count row (`link-count`) to just under the top of the screen, so the results come first and the filters above scroll out of view; `<main>` gets an inline `min-height` for as long as the search is on so short results can get there. Clearing scrolls back to the top and removes it. `SearchField`'s clear button is a round `mdi-close-circle` with a 44px target below md (the Esc chip from md up). `<main>` gets `max-md:pb-24`. Typing off View/Edit jumps to `/view`. While it's on, View and Edit leave out their own search box, and `nav-search-button` focuses the floating bar instead of going to View
- Search button (`nav-search-button`, below md, magnifier): one tap goes to `/view` and focuses its search box (`[data-testid="view-page"] [data-testid="page-search"] input`), scrolled to the top. Already on View, it just focuses. Otherwise a hidden stand-in input takes focus inside the tap (iOS only opens the keyboard for a focus made in the tap) and hands it over once View has drawn its box
- On phones, View and Edit share one search row layout: category picker and search box side by side on the page background (no card), both a fixed `h-9`. `SearchField` uses 16px text below md (`text-base md:text-sm`), since iOS Safari zooms into any focused field under 16px

### Layout (`AppShell.vue`)

- Wraps all authenticated views
- Handles route-to-tab mapping
- Provides consistent page frame

### Core Views

#### Dashboard (`DashboardView.vue`)

- Welcome message with user greeting
- **Clickable statistics grid**: Cards for total links, categories, and tags (links → `/view`, the others → `/edit`). Drawn like the Tools page cards (`ACCENTS` from `components/tools/styles.js`): icon tile, corner glow and a faded big icon (`stat-art`)
- **`totalCategories` includes shared categories**: The getter sums own categories + shared categories from `sharedCategories` state
- **Visit stats section**: Shows total visits and top 5 most-visited links for the last 30 days (loaded via `appStore.loadVisitStats()` on mount); section is hidden when no visits have occurred
- **4 quick action buttons**: View links → `/view`, Edit links → `/edit`, Profile → `/profile`, Import Data → `/profile`
- **Theme toggle section**: Shows current mode label ("Light mode" / "Dark mode") with sun/moon icon toggle button
- **Tags**: Tag cloud of real links (`/view?tag=ID`), so Ctrl/⌘-click opens a new tab
- **Tools card**: One link per tool (`TOOLS` in `lib/urlTools.js`) to `/tools?tool=KEY`
- **Features and FAQ link**: At the bottom, to `/help`

#### Admin (`AdminView.vue`, `/admin`)

- Admins only (`UPDATE_ADMIN_EMAILS`, `authStore.canUpdate`): Admin in the account menu behind the initials button (`menu-admin`); anyone else is sent to the dashboard
- Holds things about the whole server, not one account: Who can join (`JoinRequests.vue`, see Ask to join below) and Server updates (see Updates below)

#### Join (`JoinView.vue`, `/join`)

- Public. Someone new lands here after signing in (magic link or Google) when they may not make an account yet. States (`data-state`): `signin` (no proved email in the session), `ask` (note up to `LIMITS.joinNote`, Ask to join), `pending`, `approved`, `denied`, `invite` (invite-only, not on the list)
- Only ever shows and asks for the session's own proved email (`accessApi.me()`)

#### Tools (`ToolsView.vue`, `/tools`)

- Linked from the dashboard and the toolbox button in the top bar (`nav-tools-page`)
- No `?tool=` shows the overview: a card per tool (`TOOLS` and `TOOL_GROUPS` in `lib/urlTools.js`, with `label`, `hint`, `description`, `accent`), grouped as "Look after your shelf", "Bring links in, send them out" and "Work with a link". Duplicates and Tidy up cards show what they found. Every tool runs in the browser and makes no server-side outbound requests (the old server link checker was removed as a DDoS risk; don't bring it back)
- `?tool=KEY` opens one tool (`components/tools/*Tool.vue`, kept alive while switching): a header with what it does and an "All tools" pill back to the overview on its own line above the card (no row of tool icons). Old `?tool=encode` and `?tool=clean` open Inspect (`toolFor()`)
- Shelf tools work on your own links only (`ownLinks()`; shared categories' links are left out). Their logic is in `lib/shelfTools.js`
- **Duplicates** (`DuplicatesTool`, `findDuplicates()`): groups own links by `sameUrlKey()` (the server's `normalizeUrl` rules, plus tracking parameters ignored), oldest first. "Keep this one" trashes the others (confirm, Undo in the toast)
- **Tidy up** (`TidyTool`, `TIDY_CHECKS`/`tidyReport()`): No category, No tags, Tracking in the address (Clean, Clean all), Title is just the address (`plainTitle()`; "Use it" saves `titleFromUrl()`). Other fixes open the link editor. Lists show 50, then "Show all"
- **Add many links** (`AddManyTool`): `extractUrls()` picks addresses out of pasted text (with or without `https://`; needs a real TLD so "e.g." isn't one), marks those already on the shelf, optionally strips tracking, and creates up to 200 at once with a category and tags. Titles come from `titleFromUrl()`
- **Browser bookmarks** (`BookmarksTool`, `lib/bookmarks.js`): import reads a Netscape bookmarks HTML file with `DOMParser` (`parseBookmarks()`: http(s) links only, folder path without browser roots like "Bookmarks bar", Firefox `TAGS`). Skips links already on the shelf (`sameUrlKey`). Folders become categories (innermost folder, `folderCategory()`; matched to existing categories by name, case-insensitive) or everything goes to one category; optional extra tag; progress and Stop. Export (`exportBookmarks()`) writes own links into a "Hidden Shelf" folder with one folder per category, `ADD_DATE` and `TAGS`, saved with `lib/download.js`
- **Copy as a list** (`ShareListTool`, `lib/shareList.js`): favorites, a category (own or shared), Uncategorized or a tag, in your sort order, as Markdown, plain text, HTML or CSV (`formatList()`, escaped), with optional heading and descriptions. Copy (HTML also as rich text via `ClipboardItem`) or save as a file
- **QR code** (`QrTool`, `LinkQrCode` with `large`): for any address or text; the box suggests your links (datalist). A public link's QR uses its short `/h/` address. A "Wi-Fi network" mode makes a join-Wi-Fi code (`wifiPayload()` in `lib/wifiQr.js`: `WIFI:T:…;S:…;P:…;H:true;;` with `\ ; , : "` escaped); the alt text leaves out the password. Long addresses (over `LONG_QR_URL`) show a hint to save the link and make it public
- **Shelf stats** (`StatsTool`, `lib/shelfStats.js`, own links only via `ownLinks()`): tiles (links, added in 30 days, to read → `/view?toread=1`, public), a single-series bar chart of links added per month for 12 months (`addedPerMonth()`, UTC months, `title` per bar and an `aria-label` with every value), top 8 sites (`topSites()`, host without `www.`, each links to `/view?q=site`), links you open most (`mostOpened()`), and links you never open (`neverOpened()`: `open_count` 0 and saved 30+ days ago, oldest first, 20 then "Show all")
- **Inspect a link** (`InspectTool`): `cleanTracking()` result first (copy, Add to shelf), then `urlParts()` (protocol, host, port, path, fragment, decoded query parameters with tracking marked), and an "Encode or decode text" section (`encodeText`/`decodeText`)
- **Saving QR codes** (`lib/saveImage.js`, used by `LinkQrCode` everywhere): on touch devices that can share files it opens the share sheet (Safari on iPhone can't save a `data:` download); otherwise it downloads from a `blob:` URL

#### Help (`HelpView.vue`, `/help`)

- Every feature (grouped) and the FAQ, from `frontend/src/content/features.js`
- Public (`meta.public`), and inside the app shell when signed in (`meta.shellWhenSignedIn`, `lib/routeShell.js`)
- The login page shows the features marked `front: true` and links here

#### View Mode (`ViewLinksView.vue`)

- **Category-organized link display**: Links grouped under category headers with colored borders
- **Link counter** (`shownCount` in `lib/linkCount.js`): "{total} links" for the whole shelf; "Showing X of Y links" while searching or filtering
- **Collapsible category sections**: Click category header or chevron to collapse/expand; chevron rotates (`mdi-chevron-down` → `mdi-chevron-right`); collapsed state tracked per-category in `collapsedCategories` reactive Set
- **Category filter bar** (`CategoryFilterBar.vue`): Filter visible links by category. Favorites come first, with a small star badge on the icon's corner (absolutely placed, so the chip is no wider); hovering another chip shows an outlined star there to add it (asks first). Also used in Edit
- **Context menu**: Right-click (desktop) or long-press (mobile) on link cards for quick actions
- **No paging**: every link is on the page at once. Each category section has `shelf-section` (CSS `content-visibility: auto`, sized by `--shelf-rows`), so the browser skips drawing sections that are off screen
- **Shared category owner badge**: Shows owner email next to shared category headers
- **Empty state**: `mdi-link-off` icon with "No links found." once the shelf has loaded (`appStore.linksLoaded`), so it doesn't flash while loading
- **Link count per group**: Category headers show count of links in that group
- **Sorting** (`SortSelect.vue`): Your order, Newest first, Oldest first, Title A–Z, Title Z–A, Most visited. Stored in `appStore.sort` and localStorage (`hiddenshelf_sort`), applied in the browser (`sortLinks` in `lib/shelf.js`). Drag to reorder is off while a sort is on
- **Filters in the address** (`useFilterQuery`, `lib/filterLinks.js`): `?category=`, `?tag=`, `?q=` and `?sort=` sync with the store both ways, so filtered lists can be bookmarked and linked to

#### Edit Mode (`EditLinksView.vue`)

- **Search input**: `<input type="search" placeholder="Search links...">` bound to `appStore.search`; results update as you type, with no request
- **Category filter**: the same `CategoryFilterBar` chips as View from `sm` up (icons, counts, Uncategorized, shared, favorites, hidden), and `CategoryPicker` beside search on phones. Both set `appStore.filterCategory`; clicking the active chip shows all again
- **Link counter**: Same as View mode
- **Action buttons**: "+ Add link", "Categories", "Tags" — open respective modals
- **Link cards** (`LinkCardEdit.vue`): Edit-mode cards with public/private emoji, edit/delete actions
- **Cards or list**: a two-button switch beside the sort (`layout-toggle`) shows the links as cards or as a compact list (`LinkRowEdit.vue`, rows have `shelf-row`). Stored in localStorage (`hiddenshelf_edit_layout`); a missing or unknown value means cards
- **Empty state**: `mdi-link-off` icon: "No links yet. Add your first link!" on an empty shelf, "No links found." when the filters match nothing
- **No paging**: every matching card at once; cards have `shelf-card` (`content-visibility: auto`)
- **`?editId=`**: opens that link's editor, waiting for the shelf to load if needed
- **Modal management**: `CategoryManager`, `TagManager` opened via boolean refs; links open in the shared editor
- **Sorting and filters in the address**: Same as View mode
- **Manager filter box** (`ManagerFilter.vue`): The tag and category managers show a filter box from 6 entries; Esc clears it first. Manager rows link to `/edit?tag=ID` / `/edit?category=ID`

#### Read later, saved searches and archived copies

- **Read later** (`links.read_later`, migration 017): set from the link menu (`Read later` / `Mark as read`) and the details sheet (`details-read-later`), via `appStore.toggleReadLater()` (optimistic, `PUT /api/links?id=` with `read_later: true|false`; anything else is 400). `POST /api/links` takes `read_later: true` too. View cards show `to-read-mark`. The filter is `appStore.filterToRead`, `?toread=1` in the address (`filterQuery`, `useFilterQuery`), and `selectLinks({ toRead })` keeps only own marked links (`isToRead()`); `toReadCount()` counts them outside hidden categories. `appStore.filtering` is true for search, category, tag or To read
- **Opens** (`links.open_count`, `links.last_opened_at`): clicking (or middle-clicking) a link on View, or Open in the details sheet, calls `appStore.noteOpened(link)` → `POST /api/links/opened?id=` (`linksApi.opened`, `keepalive`). Only own links count; the server ignores others. For people a category is shared with, the list answer sets `read_later`, `open_count` and `last_opened_at` to 0/null on the owner's links
- **Shelf chips** (`components/shelf/ShelfChips.vue`, on View and Edit above `ActiveTagFilter`): the `to-read-chip` toggle (shown when there are links to read or the filter is on), one chip per saved search (`saved-search-N`, a real link to `filterHref(page, query)` so Ctrl/⌘-click opens a tab; a plain click applies it with `applySaved()`, and on the active one turns the filters off; the active one gets `remove-saved-search`, which asks first), and `save-search` while a filter is on that no saved search shows (prompt with `suggestName()`, e.g. "Recipes + #dinner + weeknight")
- **Saved searches** (`lib/savedSearches.js`): user setting `saved_searches`, a list of `{ name, query }` where query has only `category` (id or `uncategorized`), `tag` (id), `q` (≤ 200), `sort` (a known sort) and `toread` (`"1"`). `checkSavedSearches()` in `routes/settings.js` refuses anything else, more than 30 entries, a name over 60 characters or an entry with no filter. `isActive()` compares category, tag, q and toread, and sort only when saved
- **Archived copies** (`lib/wayback.js`): `archivedCopyUrl()` → `https://web.archive.org/web/<url>` (newest copy) and `saveCopyUrl()` → `https://web.archive.org/save/<url>`, without the `#fragment`, http(s) only. In the link menu (`Open archived copy`, `Save a copy to the Archive`, also for shared links) and the details sheet footer (`details-archived`). Opened in a new tab; the server never fetches anything

#### Shared link editor (`stores/linkEditor.js`, `LinkEditorHost.vue`)

- One `LinkFormModal`, mounted in `App.vue`, so "Add link" (top bar, N) and Edit open over the current page
- `create(prefill)` takes the category and tag from the current filters
- **Unsaved changes**: Closing (Esc, backdrop, Cancel) with changes asks "Discard your changes?" first

#### Sharing (`SharingView.vue`, `/sharing`)

- Opened from the account menu (`menu-sharing`) and the dashboard's Sharing card. Settings no longer has a sharing card
- Two cards in the Admin "Who can join" style: plain rows split by lines (`divide-y`), one main button (`bg-brand-500`) and one outlined button per row. The two ways to take access away say who loses it: **Remove all access** (`remove-all-access`, per category: the link stops working and everyone loses access) and **Remove access** (per person, outlined with icon, never a lone ×; everyone else keeps it). Status text is grey; the link state is a pill beside the name (`owned-share-badge`): amber "Link off" (ended by itself or turned off), or brand-tinted "N days left" / "Last day"
- **By category / By person** switch (`group-category`, `group-person`, the Tools QR tab style) above Shared by you, kept in `localStorage` `hiddenshelf_sharing_group` (default by category). By person (`share-person`): each email with "Can see N categories", its categories (`share-person-category`) with Remove access each, and Remove access everywhere (`remove-person-everywhere`, asks, then `removeMember` per category) when there are several; categories nobody joined are named below (`unjoined-shares`)
- **Shared by you** (`#shared-by-you`, rows `owned-share`, `sharesApi.listOwnedShares()`): icon, name, the link badge and a grey note under it (`owned-share-status`: who it works for, or what to do now it ended), then "N people can see it" / "Nobody has joined yet" and the members (`owned-share-member`, Remove access asks, then `removeMember`). A live link: **Copy link** (fetches the current code first, since a one-person code changes when someone joins). An ended link: **New link** (`renew-share`) calls `resetShareCode(id, mode)` in the same mode and copies the new URL; if the browser refuses the copy (Safari after a request), the toast says to tap Copy link. **Turn off link** (`turn-off-link`, only while the link works, `sharesApi.endShareLink`) ends the link now and keeps everyone, so the row looks like an ended link ("Link off" badge, New link). **Remove all access** asks first and says when nobody loses access. The switch sits on the heading row, with `mt-3` before the help text
- **Shared with you** (`#shared-with-you`, rows `shared-with-me`): paste a code or URL (`extractShareCode()` takes `?share=CODE` from a URL), Verify (`sharesApi.verifyShareCode`) opens a preview (Teleport) with name, owner and link count → Join / Cancel. Each joined category has Leave (asks first)

#### Profile (`ProfileView.vue`)

- Email display with user info
- **App version display**: "Hidden Shelf v1.2.0" (or "main · abc1234") from `appConfig.app_version` (fetched via `configApi.get()`); hidden when empty
- **Danger Zone** (collapsible with smooth `<transition>` animation):
  - Toggle button expands/collapses section
  - Two separate boxes, each saying what goes and what stays, with an export link above them:
  - **Empty my shelf** (`empty-shelf-section`, button `empty-shelf`, outlined): deletes links, categories and tags (`DELETE /api/account/data`); the account, settings and sign-ins stay. Its dialog (Teleport) lists the counts, says the account stays, and needs the phrase "delete N now" (N = links + categories + tags)
  - **Delete my account** (`delete-account`, dialog `delete-account-dialog`, Teleport): the button stays disabled until the account's own email is typed (case and spaces ignored). Calls `accountApi.deleteAccount(email)` → `POST /api/account/delete`, then a full reload to `/login?deleted=1`, where `LoginView` shows "Your account is deleted."
- **Sign out everywhere else** (`sign-out-others`, next to Logout): says how many other devices are signed in (`other-sessions`, `accountApi.otherSessions()`), asks first, then `accountApi.signOutOtherDevices()`. Disabled when there are none. This device stays signed in
- **Import/Export**: Opens `ImportExportModal` component
- **Brand color picker**: Custom brand color with live preview

### Common Components

#### BaseModal (`BaseModal.vue`)

- Reusable modal with Teleport to body
- Title, body slot, close button
- Backdrop click to dismiss

#### ContextMenu (`ContextMenu.vue`)

- Right-click / long-press context menu
- Teleported to body
- Position-aware (avoids screen edges)

#### ImportExportModal (`ImportExportModal.vue`)

- Tab interface: Import / Export
- JSON file upload with validation
- Progress overlay (Teleport) during import
- Default category color: `#687061`

### Feedback Components

#### ToastList (`ToastList.vue`)

- Renders toast notifications from `toastStore.items`
- **Look**: the same surface as cards and dialogs (`bg-white` / `dark:bg-brand-900`, gray/brand border). The type shows only as a small MDI icon (success `mdi-check-circle`, error `mdi-alert-circle`, info `mdi-information`) and the color of the timer line. Each toast carries `data-type`
- **Placement**: bottom center on phones (above the safe area), bottom right from `sm` up
- **Progress bar**: Each toast has a `<div class="toast-progress">` with CSS `@keyframes shrink` animation, duration set to `item.duration` ms (default 3500ms)
- **Dismiss**: click the toast or its close button (`title="Dismiss"`); both call `toastStore.remove(id)`
- **Accessibility**: errors use `role="alert"`, the rest `role="status"`, inside an `aria-live="polite"` region
- Multiple toasts stack vertically; the store keeps at most 3 and drops the oldest. The same message (type and text) already showing isn't added again

#### ConnectionStatus (`ConnectionStatus.vue`)

- Shown inside the toast area (below the toasts) while `connection.down` (`lib/connection.js`): "Can't reach the server. It may be restarting after an update. Trying again in Ns." with a **Try now** button (`retryNow()`)
- Goes away by itself when the server answers

### Reaching the server (`lib/connection.js`, `lib/httpClient.js`)

- `httpClient` marks an error `unreachable` (message `UNREACHABLE_MESSAGE`) when `fetch` itself fails (no network; an `AbortError` stays an abort), or when a 502/503/504/520-530 answer isn't the app's own JSON (a proxy's error page while the app restarts). It then calls `reportDown()`
- Any other answer that isn't JSON throws `UNREADABLE_MESSAGE` and starts no reconnect checks. The backend answers unknown `/api/*` paths with JSON 404 (`notFoundResponse` in `lib/helpers.js`), so a missing route never looks like a restart
- While down, `connection.js` polls `GET /api/health` (no-store) after 2s, 4s, 8s, then every 15s, and at once on `online`, on the tab becoming visible, and on **Try now**. Only `{ ok: true }` counts as up. Down again within 30s of coming back keeps the slower pace
- `onReconnect(fn)` / `useReconnect(fn)` (composable) run when it's back, and when the browser restores a page from its back/forward cache (`pageshow` with `persisted`). Used by: App.vue (reloads the shelf), JoinRequests, ServerUpdates, LoginView (sign-in methods), JoinView, ProfileView (owned shares). `whenUp()` resolves when it's back
- **Fails closed**: `authStore.bootstrap()` retries `/api/auth/me` after `whenUp()` when it was unreachable, instead of treating you as signed out, and `ready` stays false meanwhile, so the router opens no page. App.vue shows "Connecting to the server…" (`data-testid="waiting-for-server"`) in that time. Any other failure still means signed out
- Requests that change something are never retried by themselves; they fail with the message and you try again
- `LoadError.vue` (common): a card's load error with **Try again**; when `unreachable`, a calm gray "Waiting for the server…" line instead of red

## Link Management

### Core Link Properties

- **URL**: Target destination (required)
- **Title**: Display name (required)
- **Description**: Optional detailed description
- **Icon**: Material Design Icons support — auto-prefixed with `mdi-` if omitted (e.g., "wifi" → "mdi-wifi") in `LinkFormModal`
- **Category**: Single category assignment (via dropdown)
- **Tags**: Multiple tag assignment (pill-based input)
- **Public/Private**: Visibility toggle
- **Direct Redirect**: Skip preview page option
- **Display Order**: Custom positioning

### Link Card — View Mode (`LinkCardView.vue`)

- Displays title, description (or URL fallback), icon, category color border
- Click opens URL in new tab
- Public links show share button
- Context menu on right-click / long-press

### Link Card — Edit Mode (`LinkCardEdit.vue`)

- **Public/Private emoji**: 🔓 (public, title="Public") / 🔒 (private, title="Private") displayed next to title
- Title, description (URL fallback if empty), icon
- **Tag pills**: Up to 3 tags shown as styled pills with "+N more" overflow
- **Direct redirect badge**: Amber "⚡ redirect" badge shown when `direct_redirect` is set on the link
- **Visit count**: Shows total visit count (eye icon + number) for public links that have at least one visit; `total_visits` field is batch-fetched from the backend alongside tags in the links list API
- **Copy public URL**: Visible only for public links — emits `copyPublic` with link hash
- Edit button: Opens `LinkFormModal` with link data
- Delete button: Emits `delete` with link ID (confirmation handled by parent)

### Link Row — Edit Mode list (`LinkRowEdit.vue`)

- One tight `<li>` per link with the same information and actions as `LinkCardEdit`: icon in the category color, title, URL, up to 2 tag pills with "+N", then fixed-width columns that stay in place when empty (visits, direct-redirect mark, share chip or lock, date), then favorite star, Edit and Delete (icon buttons)
- Phones: title over URL, with the status and actions. From `sm`: one line. Tags from `md`, date from `lg`, the description from `xl` as one plain line (markdown marks stripped)
- Right-click opens the same link menu as the card

### Link Form (`LinkFormModal.vue`)

- Full CRUD form in modal (Teleport)
- URL, title, description, icon (with auto-prefix + live preview), category dropdown, tag pill input
- **Icon auto-prefix**: Typing "wifi" auto-becomes "mdi-wifi" with live icon preview
- **Visit count display (edit mode)**: When editing an existing link, fetches visit stats via `linkVisitsApi.getSummary({ linkId })` and displays total visits below the public/redirect toggles
- Create / Update mode

### Link Operations

- **Create**: via `linksApi.create()`
- **Read**: `linksApi.list()` loads the whole shelf once (own + shared, hidden categories included) into `appStore.allLinks`. Search, category/tag filters, hidden categories, favorites and sorting are worked out in the browser (`lib/shelf.js`); `appStore.links` is the result
- **Update**: via `linksApi.update()`
- **Delete**: via `linksApi.remove()` with styled confirmation modal
- **Reorder**: Move links up/down in display order

### Public Link Sharing

- **Unique Hash Generation**: Each link gets a unique identifier
- **Preview Page**: Default landing page with metadata (`/h/{hash}`, Vue `frontend/src/link/`)
- **Direct Redirect**: Optional server-side redirect; `?stay` shows the page instead
- **Visit Tracking**: Analytics via `/api/link_visits`
- **Share URL Format**: `/h/{hash}`; old `/public/view.html?hash={hash}` URLs redirect there
- **Public link dialog** (`PublicLinkDialog.vue`): The short link to copy, its QR code, and "Embed on a website" (color choice, live preview, iframe code from `lib/embed.js`)

## Category System

### Category Features

- **Name**: Category display name
- **Icon**: Material Design Icons
- **Color**: Custom hex color with live preview
- **Default Redirect**: Auto-apply direct redirect to new links in this category
- **Link Count**: Automatic counting of contained links
- **Display Order**: Custom category ordering

### Category Operations

- **Create**: Add via `CategoryManager` — emits create event
- **Edit**: Toggle edit mode per-category, modify name/icon/color
- **Delete**: Styled confirmation modal (never `window.confirm`)
- **Share**: Share categories with other users (see Sharing section)
- **Filter**: Filter links by category in both View and Edit modes

### CategoryManager (`CategoryManager.vue`)

- Lists all user-owned categories with link counts
- Create / edit / delete operations
- **Share button per category**: Opens share modal with URL, copy button, member list
- **Remove member**: Revoke a specific member's access via `sharesApi.removeMember()`
- **Turn off link** (`turn-off-link`, while the link works): `sharesApi.endShareLink()`; members stay, New link turns it on again
- **Remove all access**: Delete the entire share via `sharesApi.removeSharing()` with confirmation (same words as the Sharing page)
- **"Shared with me" section**: Displayed at the bottom when user has shared categories; lists each shared category with owner info and "Leave" button

### Special Categories

- **Uncategorized**: Automatic grouping for links without a category
- **Shared Categories**: Categories shared by other users, visually distinguished with owner badge

## Tag System

### Tag Properties

- **Name**: Tag identifier (unique per user)
- **Usage Count**: Number of links using the tag
- **User-scoped**: Tags are private to each user

### Tag Operations

- **Create**: Add new tags via link editing (pill input)
- **Assign**: Multi-select tag assignment to links
- **Remove**: Delete tags with confirmation modal
- **Filter**: View links by tag
- **Bulk Apply**: Add tags to multiple links

### Tag Display

- **Link Cards**: Show up to 3 tags as styled pills, with "+N more" indicator for overflow
- **Tag Input** (`LinkFormModal`): Pill-based input with Enter/comma to add; Backspace to remove last; styled labels with × remove button
- **Tag Management** (`TagManager.vue`): Dedicated interface for tag operations with delete confirmation modals

## Sharing & Collaboration

### Category Sharing System

- **Share Code Generation**: Unique codes for category access via `sharesApi.createCategoryShare()`
- **Share UI in Category Manager**: Share button per category → modal with share URL, copy button, and member list
- **Public Share Links**: URLs with embedded share codes (e.g., `?share=CODE`)
- **Member Management**: View members with access, remove individual members
- **Permission Model**: Read-only access to shared content

### Join Shared Category Flow

1. **Enter share code/URL** in Profile view input field
2. **Verify**: `sharesApi.verifyShareCode(code)` returns category preview (name, owner, link count)
3. **Preview modal**: Shows category details with "Join" / "Cancel" buttons
4. **Confirm join**: `sharesApi.acceptShare(code)` adds user as member
5. **Category appears** in user's "Shared with me" section

### Pending Share Code (Login Integration)

1. User visits app with `?share=CODE` in URL
2. `LoginView` extracts `share` query param → stores to `sessionStorage('pending_share_code')`
3. User logs in via magic link or Google OAuth
4. `app.js` store's `checkPendingShare()` reads from sessionStorage → triggers verify/join flow
5. Share code is cleared from sessionStorage after processing

### Share Management

- **View Members**: See all users with access in CategoryManager share modal
- **Remove Members**: Revoke individual access (`sharesApi.removeMember(categoryId, memberId)`)
- **Delete Share**: Remove sharing entirely (`sharesApi.removeSharing(categoryId)`) with confirmation
- **Leave Shared**: Users can leave categories shared with them

### Share Code Features

- **Links end** (migration 016, `category_shares.single_use`): every code has `expires_at` = made + `SHARE_LINK_DAYS` (7). Verify and accept only take a code whose `expires_at` is in the future; a code with no end date is refused. The owner picks **One person** (`once`, `single_use = 1`) or **Anyone for 7 days** (`week`, `single_use = 0`) in the share dialog (`share-mode-once` / `share-mode-week`, `role="radio"`); switching on an existing link makes a new link of that kind. `lib/shareLink.js` (`shareStatus`, `shareEnded`, `daysLeft`) words it: "Works for one person · ends in 5 days", or "This link has ended" (`share-status` in `CategoryManager`, `owned-share-status` in Settings, where Copy refuses an ended link)

- **URL Detection**: `extractShareCode()` regex auto-extracts codes from full URLs
- **Verification**: Preview category metadata before joining
- **Error Handling**: Invalid/expired code shows error message

## Import/Export Features

### Export Functionality

- **JSON Format**: Complete data export via `ImportExportModal`
- **Includes**: Links (with `direct_redirect`), categories, tags with relationships
- **Shared-category exclusion**: Links belonging to other users via shared categories are excluded from export; a toast notification reports the excluded count
- **Filename**: Timestamped export files

### Import Functionality

- **JSON Upload**: Import from exported data
- **Validation**: Comprehensive data validation
- **Duplicate Handling**: Smart duplicate detection
- **Progress Tracking**: Real-time import progress overlay (Teleport)
- **Default Color**: Imported categories without color get `#687061`
- **Statistics**: Show import results summary
- **Confirmation Modal**: Styled modal replaces `window.confirm()` before executing import
- **`direct_redirect`**: Exported and imported for each link

### Supported Data

```json
{
  "links": [...],
  "categories": [...],
  "tags": [...]
}
```

## Theming & Customization

### Theme System

- **Light Theme**: Default bright appearance
- **Dark Theme**: Dark mode with Tailwind `dark:` variant classes
- **Auto-detection**: Respects system preferences via `@vueuse/core` `useDark()`
- **Persistence**: Stored in localStorage under `hiddenshelf_theme` key
- **Toggle**: `useTheme()` composable provides `isDark` ref and `toggleTheme()` function
- **Dashboard toggle**: Theme section in Dashboard view with sun/moon icon button and mode label

### Brand Color System

- **Custom brand color**: Stored in user settings via `settingsApi`
- **Color Generation**: `applyBrandColor(hex)` in app store generates 11 CSS custom properties (`--brand-50` through `--brand-950`)
- **Algorithm**: Clamp-based shade generation with offsets: +80, +60, +40, +25, +10, 0, -15, -30, -50, -65, -85
- **Reset Option**: Return to default colors
- **Live Preview**: Color changes apply immediately via CSS custom properties

### Visual Design

- **Icons**: MDI (Material Design Icons) throughout — `<i class="mdi mdi-*">`
- **Typography**: Tailwind default font stack
- **Animations**: Smooth transitions (category collapse, danger zone expand/collapse via `<transition>`)
- **Modals**: All use Teleport to body with backdrop overlay

## Database Schema

### Core Tables

#### Users

- `id`, `email` (unique), `created_at`

#### Links

- `id`, `user_id`, `hash` (public identifier), `url`, `title`, `description`, `icon`, `display_order`, `is_public`, `direct_redirect`, `category_id`, `metadata` (JSON), `created_at`, `updated_at`

#### Categories

- `id`, `user_id`, `name`, `icon`, `color`, `direct_redirect_default`, `created_at`

#### Tags

- `id`, `user_id`, `name`, `created_at`

#### Link_Tags (Many-to-Many)

- `link_id`, `tag_id`

#### Category_Shares

- `id`, `category_id`, `share_code`, `created_by`, `expires_at`, `created_at`

#### Category_Share_Members

- `id`, `category_id`, `user_id`, `accepted_at`

#### Link_Visits

- `id`, `link_id`, `visited_at`, `ip_masked`, `user_agent`, `browser`, `os`, `referer`

#### Magic_Tokens

- `id`, `email`, `token`, `expires_at`, `used`, `created_at`

#### User_Settings

- `id`, `user_id`, `settings` (JSON)

#### update_requests (migrations 013, 014)

- `id` (32 hex), `action` (`update`/`rollback`), `target_commit` (what the panel showed), `user_id`, `email`, `ip`, `created_at` (Unix seconds), `result` (`succeeded`/`failed`/`rolled_back`, NULL while waiting), `message`, `finished_at`, `job_id` (the updater run that handled it)
- The audit log of in-app updates. The updater only checks, read only, that a waiting row exists

#### access_list (migration 015)

- `id`, `email` (unique, lower-case, `COLLATE NOCASE`), `status` (`pending`/`approved`/`denied`), `note` (the requester's words, shown as text only), `created_at`, `decided_at` (Unix seconds), `decided_by` (the admin's email)
- Who may join when sign-up isn't open. A row is removed once its account exists

### Migration System

- Sequential SQL files in `backend/migrations/`
- Automatic execution on first access
- Version tracking in `_meta` table

## API Endpoints

### Authentication (`/api/auth/*`)

- `POST /api/auth/login` — Send magic link
- `GET /api/auth/verify?token=X` — Verify and login
- `GET /api/auth/me` — Current user info
- `POST /api/auth/logout` — Logout
- `GET /api/auth/google` — Initiate Google OAuth
- `GET /api/auth/google/callback` — Google OAuth callback

### Links (`/api/links`)

- `GET` — List links: every match in one answer, no paging (`search`, `category_id`, `tag_id`, `sort`, `include_shared`, `include_hidden`); `{ links, hidden_matches, total }`. Each link includes `total_visits` (batch-fetched, no N+1). Old `page`/`limit`/`offset` parameters are ignored
- **ETag** (`middleware/revalidate.js`, also on `GET /api/categories`, `/api/tags`, `/api/category_shares`): answers carry an ETag and `Cache-Control: private, no-store`. The app sends it back as `If-None-Match` (`revalidated()` in `lib/httpClient.js`, memory only) and gets `304` with no body when nothing changed. All `/api/*` answers are gzipped (`hono/compress` in `index.js`)
- `POST` — Create link
- `GET ?id=X` — Get specific link
- `PUT ?id=X` — Update link (`is_favorite`, `read_later` as true/false)
- `POST /opened?id=X` — Count an open of an own link (`open_count`, `last_opened_at`); other links are left alone
- `DELETE ?id=X` — Delete link
- `GET ?hash=X` — Get public link by hash

### Categories (`/api/categories`)

- `GET` — List categories (with link_count, is_shared, member_count)
- `POST` — Create category
- `PUT ?id=X` — Update category
- `DELETE ?id=X` — Delete category

### Tags (`/api/tags`)

- `GET` — List tags (with usage_count)
- `POST` — Create tag
- `DELETE ?id=X` — Delete tag

### Category Shares (`/api/category_shares`)

- `GET ?category_id=X` — Get share info
- `POST {category_id, mode}` — Create a share link. `mode`: `once` (default, also for a missing or unknown value) or `week`
- `POST {category_id, reset: true, mode?}` — New code and a new 7 days; the old code stops working. No `mode` keeps the current one
- `POST {category_id, end_link: true}` — Turn the link off now: a new code that has already ended (`expires_at` a second ago), so the old code is refused at once. Members and mode stay; `reset` turns it on again. 404 if the category isn't yours or isn't shared (never creates a share)
- `POST {share_code}` — Accept. A `once` code is replaced (with a new 7 days) when someone joins; a `week` code stays until it ends
- Owner answers (`GET ?category_id=`, `POST`) give `share` as `{ id, category_id, share_code, created_at, expires_at (ISO), mode, expired }`; `GET ?owned=1` adds `expires_at`, `mode`, `expired` to each category
- `DELETE ?category_id=X` — Remove sharing
- `DELETE ?category_id=X&member_id=Y` — Remove member
- `GET ?code=X` — Verify share code (returns preview)
- `GET` — List shared categories

### Link Visits (`/api/link_visits`)

- `POST` — Log link visit (public, no auth)
- `GET ?link_id=X` — Get visit statistics
- `GET` — Get visit summary for all links

### User Settings (`/api/user_settings`)

- `GET` — Get user settings
- `PUT` — Update user settings (`brand_color`; `floating_search`, which must be a real boolean or the request is refused; `saved_searches`, checked by `checkSavedSearches()`). The retired `links_per_page` is dropped when read or sent

### Configuration (`/api/config`)

- `GET` — Get public app config (version, site name, features). `app_version` comes from `lib/version.js`: the release tag (`GIT_TAG`), else `<branch> · <short commit>` (`GIT_BRANCH`, `GIT_COMMIT`), else empty. make passes all three as build args; the supervisor sets them for a version installed from the app (tag from the updater's fetched `v*` tags, branch = `UPDATE_BRANCH`). `APP_VERSION` is gone

### Account (`/api/account`)

- `DELETE /data` — Delete all user data (links, tags, categories, shares) in a single SQLite transaction. The account itself stays
- `POST /delete {email}` — Delete the account for good. `email` must be the account's own email (case-insensitive) or the answer is 400. Deletes the `users` row (the cascade takes links, link_tags, link_visits, categories, tags, user_settings, category_shares, category_share_members), the email's `magic_tokens` and `access_list` row, and every session of the user (this one too; the cookie is cleared). `update_requests` keeps its rows as the admins' audit log
- `GET /sessions` — `{ other_sessions }`: the user's other unexpired sessions (`sessions.countForUser()` reads `user_id` from the session JSON)
- `DELETE /sessions` — Sign out every other session of the user (`sessions.deleteForUser(userId, keepId)`); `{ signed_out }`. `c.session.id()` gives the current session's id

### Health (`/api/health`)

- `GET` — `{ ok: true }` when the app answers and the database can be read (503 otherwise). Used by the host updater

### Ask to join (`/api/access`, `backend/src/routes/access.js`, `backend/src/lib/access.js`)

- `SIGNUP_MODE`: `open` (anyone who signs in gets an account), `approval` (someone new asks; an admin approves or denies; listed emails join at once), `invite` (only listed emails). Empty or unknown → `invite`. `approval` with no `UPDATE_ADMIN_EMAILS` works like `invite`. `GET /api/config` has `signup_mode`
- Admins (`UPDATE_ADMIN_EMAILS`) can always make their account. Signing in (`/api/auth/verify`, Google callback) with an email that has no account and may not join: no account, no `user_id`; the session gets `join_email` (lower-case) and `join_at`, and the browser goes to `/join`. An approved email gets its account and its `access_list` row is deleted. The login form answers exactly as before, so nothing tells whether an address has an account or a request
- `GET /me` — `{ mode, email, status: none|pending|approved|denied|null, can_ask }` for the session's proved email only, for an hour after signing in (`JOIN_WINDOW_MS`)
- `POST /request` `{ note? }` — needs that proved email (401 otherwise; an email in the body is ignored). Note: string, trimmed, at most `MAX_LENGTHS.joinNote` (500). 5 per IP an hour (429 with `Retry-After`). Asking again returns the current status and changes nothing. Refused (503) while `MAX_PENDING` (200) are waiting or the list has `MAX_ENTRIES` (2000). Sends nothing to the requester; admins get one short notice with no requester content, at most every 6 hours (`NOTIFY_GAP_MS`, in memory)
- Admin (`UPDATE_ADMIN_EMAILS`; 404 for anyone else; changes need SITE_URL's exact `Origin`): `GET /admin` (`mode`, `configured_mode`, `entries`), `POST /admin/invite` `{ email }` (valid, ≤ 254; 409 if it has an account; sends nothing, or approves a waiting request), `POST /admin/:id/approve` (emails the person once, when it changes to approved), `POST /admin/:id/deny` (sends nothing), `DELETE /admin/:id` (a removed denied email can ask again)

### Updates (`/api/updates`, `backend/src/routes/updates.js`, `backend/src/lib/updates.js`)

- Admins only: the signed-in user's stored email must be in `UPDATE_ADMIN_EMAILS`. Everyone else gets 404
- `GET /` — `channel` (`releases`/`main`, as the updater reports it; `main` when it reports none), `updater_outdated` (the updater predates channels: an in-app update swapped the web app but the image's updater needs `make up`; the panel says so), `current` (commit, date, subject, `tag` when it is a release), `available` (target, `target_tag` = newest release, `ahead` = running something newer than it, count, migrations, commits), `job` (last run: state, step, message), `rollback` (previous version, `restores_database`), `log`, `history` (last 20 requests), `fresh_login`, `reauth_minutes`, `updater_seen`/`updater_stale`
- `POST /update`, `POST /rollback` — no body is read. Both need a sign-in within `UPDATE_REAUTH_MINUTES` (session `login_at`, set at each login; else 403 `reauth_required`; the panel then shows "Confirm it's you": Google via `GET /api/auth/google?return_to=%23%2Fadmin`, or a magic link to the admin's own email with `return_to: "#/admin"`. No sign-out; a sign-in by the same user sets no `welcome` greeting), SITE_URL's exact `Origin`, no other request waiting or running, and a minute since the last one
- `POST /check` — no body is read; SITE_URL's exact `Origin`, but no fresh sign-in (it changes nothing). 429 if the last check was under a minute ago, 409 while an update runs. Creates the empty flag `var/inbox/check` (an existing one is fine), with no `update_requests` row; returns the previous `checked_at` so the panel can wait for a newer one
- A request inserts an `update_requests` row (`target_commit` = what the panel showed, for the log only), creates the empty flag `var/inbox/update` or `var/inbox/rollback`, and emails every admin. `syncResults()` copies the updater's result onto the newest waiting row of that action (`job_id` marks it handled; on GET and every minute) and emails again
- `/api/auth/me` returns `can_update`. Only then does TopNav's account menu show Admin (`menu-admin`) and the router allow `/admin` (`AdminView.vue`, route meta `admin`; others go to the dashboard). The page holds `ServerUpdates.vue` (`frontend/src/components/admin/`)

### Self-update (`backend/src/supervisor.js`, `backend/src/selfupdate/updater.js`)

- The image's CMD is the supervisor. It runs `backend/src/index.js` as a child (restarts it if it exits; three crashes in two minutes on an updated version fall back to the image's code) and, with `UPDATE_ADMIN_EMAILS` set, polls for flags every 3 s and runs `check` hourly
- `UPDATE_CHANNEL` (`config.updateChannel`): `releases` (default) targets the newest `vX.Y.Z` tag (semver order, no pre-releases) that is an ancestor of `main`; tags elsewhere are ignored. Running something newer than that release is fine (`ahead=yes`, nothing to install). `main` targets the tip of `main`
- Counting: `rev-list --first-parent` from the running commit, so a merged PR is one change. GitHub's "Merge pull request #N from …" subjects are shown as the PR title (first body line) plus `(#N)`, in `available`, `current` and `rollback`
- `var/` is the `app-var` volume: `repo.git` (bare, fetches `main` and, for releases, `refs/tags/v*` from `UPDATE_REPO_URL`, https only), `releases/<commit>/` (built copies), `state/` (`current`, `previous`), `status/` (`check`, `current`, `available`, `job`, `rollback`, `log`), `inbox/`
- Flags are never read: `lstat`, delete, ignore if older than 10 minutes, and act only with a waiting `update_requests` row of that action from the last 10 minutes. The `check` flag needs no row; it runs `check` unless the last one was under a minute ago
- Update: fast-forward of the running commit only; 1 GB free; `git archive` + `npm ci` + frontend build into `releases/.tmp-<commit>` (site stays up); backup `db/backups/pre-update-*.sqlite` (keeps 10); stop, start the new code, wait 60 s for `/api/health`, else restore the backup and start the old code
- Rollback: one step back to `state/previous`; restores the database when the update added migrations, after `pre-rollback-*.sqlite`
- At start the current release is used only if the image's `GIT_COMMIT` is its ancestor, so a newer image from `make upgrade` wins. Commands run with fixed argument lists, never a shell
- `make refresh-base` pulls a newer base image; updates never do

## Public Link Viewing

### Link Page (`/h/{hash}`, Vue: `frontend/link.html` + `frontend/src/link/`)

- **Link Preview**: Title, description, URL, tags and date; a separate small Vite entry, so visitors don't load the app
- **Social previews**: The server fills the link's title and description into `<title>` and Open Graph tags (`data-link-meta` in `link.html`)
- **Direct Redirect**: Server-side 302 for direct-redirect links; the visit is logged there
- **`?stay` URL Parameter**: `/h/{hash}?stay` always shows the page
- **Visit Logging**: The page posts to `/api/link_visits`
- **Error Handling**: Invalid/private link messages
- **Dark mode**: Follows the app's theme setting

### Embeddable card (`/h/{hash}/embed`)

- A small server-rendered card (`renderEmbedCard` in `publicLink.js`): icon, title, two-line description, host, and an Open button to `/h/{hash}` in a new tab
- No JavaScript; CSP `default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors *`, so any site may frame it
- `?theme=light|dark` fixes the colors; otherwise it follows `prefers-color-scheme`
- Showing it isn't a visit; 404 for private, deleted or invalid links

### URL Routing

- **Short URLs**: `/h/{hash}` via `backend/src/routes/publicLink.js`
- **Old URLs**: `/public/view.html?hash={hash}[&stay]` redirect (301) to `/h/{hash}[?stay]`

## Security Features

### Data Protection

- **SQL Injection Prevention**: Prepared statements throughout
- **XSS Protection**: Output escaping
- **CSRF Protection**: Token validation on state-changing operations
- **Session Security**: Secure session configuration
- **Input Length Validation**: All user inputs enforced against `MAX_LENGTHS` constants (`helpers.js`):
  - URL: 65,536 chars (very long tracking/query URLs fit), Title: 255, Description (Markdown): 20,000, Icon: 100, Category color: 32, Category name: 100, Tag name: 50, Tags per link: 50, Email: 254, login `return_to`: 2048, visit referer: 2048 (truncated)
  - Enforced in `links.js` (POST/PUT, tags via `checkTagNames()` before anything is written), `categories.js` (POST/PUT, name/icon/color), `tags.js` (POST/PUT), `auth.js` (email, return_to), `linkVisits.js` (referer)
  - Frontend mirrors the link/category/tag limits in `frontend/src/lib/limits.js` (a backend test keeps them equal): `LinkFormModal` lists fields that are too long and disables Save, shows a description counter past 80%; category and tag inputs use `maxlength`
- **Request Body Limit**: `middleware/bodyLimit.js` caps every `/api/*` body at 1 MB (`MAX_BODY_BYTES`), answering 413 with a JSON error
- **Long URLs in query strings**: the server raises Node's header limit to 256 KB (`serverOptions.maxHeaderSize` in `index.js`) so the bookmarklet and duplicate check work with long URLs
- **URL Protocol Whitelist**: `isValidUrl()` only accepts `http:` and `https:` protocols — rejects `javascript:`, `data:`, `vbscript:`, etc.

### Privacy Features

- **IP Masking**: Partial masking for visit logs
- **Email Security**: Cryptographically secure token generation
- **Data Isolation**: User-scoped data access
- **Private by Default**: Links private unless explicitly made public

### Authentication Security

- **One-time Tokens**: Magic links expire after single use (15 minutes)
- **Secure Generation**: `crypto.randomBytes()`-based token generation
- **Session Timeout**: 30-day session lifetime
- **Rate Limiting**: In-memory fixed-window limiter on POST `/api/auth/login` (`LOGIN_LIMITS` in `routes/auth.js`): per IP 10 per 15 minutes; per email address (lowercased) 1 per minute and 5 per hour. A request is only counted when every window allows it. Over a limit: HTTP 429 with `Retry-After`, `retry_after` (seconds) and a friendly `error` that says how long to wait; LoginView shows it as an info toast. The answer is the same whether or not the address has an account (accounts are created on `/verify`), so the form can't be used to find users. Limiter state is the `loginAttempts` Map (exported for test cleanup); it resets on restart.
- **Client IP** (`getClientIp()` in `lib/helpers.js`): forwarding headers are only read from a trusted proxy (`TRUST_PROXY`: `true`, `false`, or auto = from private/loopback addresses). `X-Forwarded-For` is read from the right, skipping private addresses, because the leftmost entries are whatever the visitor sent. Values that aren't IPs are ignored. `CF-Connecting-IP` is only read with `TRUST_PROXY=true`.
- **Google email must be verified**: the callback refuses a Google account whose `verified_email` is false, since emails decide account linking and update admins
- **In-app updates**: no Docker socket anywhere; a click sends nothing but itself (an empty flag the updater never reads). Admin allowlist from env, recent sign-in, exact-origin check, audit log and admin emails. Trade-off: updated code lives in a volume the app can write (see Self-update above)

### Open Redirect Prevention

- **`redirect_origin` validation**: All `redirect_origin` parameters in magic link login (POST), verify (GET), and Google OAuth (GET `/google`, GET `/google/callback`) are validated via `isAllowedRedirectOrigin()`:
  - Allows origins matching `config.siteUrl` hostname
  - Allows `localhost` and `127.0.0.1` (dev servers)
  - Rejects all other origins (set to `null`)
- **Location**: `backend/src/lib/helpers.js` (`isAllowedRedirectOrigin`), enforced in `backend/src/routes/auth.js`

### CORS Configuration

- **Dynamic Origin Handler**: Replaced `origin: "*"` with a function-based handler in `index.js`:
  - Allows requests from the same hostname as `config.siteUrl`
  - Allows `localhost` / `127.0.0.1` origins (for dev)
  - Returns `null` (disallow) for all other origins
  - Works properly with `credentials: true`

### Session Cookie Security

- **HttpOnly**: Session cookies set with `HttpOnly` flag (prevents JavaScript access)
- **SameSite=Lax**: Prevents cross-site request forgery
- **Secure flag (production)**: Automatically adds `Secure` flag when `config.siteUrl` does not contain `localhost` or `127.0.0.1` — ensures cookies are only sent over HTTPS in production
- **Location**: `backend/src/middleware/session.js`

### Code Quality Improvements (Senior Review)

- **Migration Failure Handling**: `database.js` now throws on migration failure instead of silently swallowing errors — prevents running against a broken schema
- **N+1 Query Fixes**:
  - `links.js` list endpoint: Replaced per-link `getTagsForLink()` loop with batch `SELECT ... WHERE lt.link_id IN (...)` query using a `Map` to group tags by link_id
  - `shares.js` shared categories: Replaced per-category `SELECT COUNT(*)` loop with single batch query grouped by `category_id`
- **Category Data Integrity**:
  - Update endpoint now sets `updated_at = CURRENT_TIMESTAMP` (new migration `007_category_updated_at.sql`)
  - Delete endpoint nullifies orphaned links (`UPDATE links SET category_id = NULL WHERE category_id = ?`) before deleting
- **Category Ownership Validation**: `links.js` POST and PUT endpoints validate that `categoryId` belongs to the authenticated user — prevents cross-user category assignment
- **Bulk Delete Endpoint**: New `DELETE /api/account/data` in `account.js` — wraps all deletions (link_tags, link_visits, links, tags, category shares, categories) in a single SQLite transaction. Replaced sequential HTTP requests in `ProfileView.vue` with single API call via `accountApi.js`
- **BaseModal Accessibility**: Added `role="dialog"`, `aria-modal="true"`, `aria-label`, Escape key handler, auto-focus on open, and cleanup on unmount
- **Timer Leak Fix**: `EditLinksView.vue` now clears search debounce timeout on unmount via `onUnmounted`
- **Short URL Hash Validation**: `/h/:hash` route validates hash with `/^[a-zA-Z0-9]{1,20}$/` before DB lookup — rejects XSS payloads and overlong input
- **Import Order Fix**: `helpers.js` moved config import to top of file (was a late import at bottom)

### Debug Mode

- **Default off**: `debugMode` defaults to `false` when `DEBUG_MODE` env var is unset (previously defaulted to `true`)
- Prevents accidental exposure of error details and magic link URLs in production
- Dev environments set `DEBUG_MODE=true` explicitly in `docker-compose.yml`

## Configuration

### Environment Variables

- All configuration via environment variables (see `backend/src/config.js`)
- Database SQLite file path (`DB_PATH`)
- Site URL, name, branding (`SITE_URL`, `SITE_NAME`)
- Email/SMTP settings for magic links (`SMTP_HOST`, `SMTP_PORT`, etc.)
- Session lifetime (`SESSION_LIFETIME`); sessions are stored in the SQLite `sessions` table
- Debug mode, who can join (`DEBUG_MODE`, `SIGNUP_MODE`)
- Daily backups (`BACKUP_KEEP_DAYS`, default 30, `0` off, anything else 30 with a warning; `backupKeepDaysFromEnv()` in `config.js`). `lib/dailyBackup.js`, started in `index.js`: 10 s after start and then hourly, writes `db/backups/daily-YYYY-MM-DD.sqlite` (UTC day) with `db.backup()` via a `.tmp` name if today's copy is missing, then removes `daily-*.sqlite` older than the kept days. Other backups (`make backup`, `pre-update-*`) are never touched
- Google OAuth credentials (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)
- In-app updates (`UPDATE_ADMIN_EMAILS`, `UPDATE_REAUTH_MINUTES`, `UPDATE_REPO_URL`, `UPDATE_CHANNEL`; `UPDATE_VAR_DIR` defaults to `./var`)

### User Settings (stored in DB)

- **Brand Color**: Custom theme color hex

### Docker Configuration

- **`make dev`**: Start backend + Vue HMR dev server
- **`make build-frontend`**: Production build
- **`make test-frontend`**: Run tests in container
- **HMR**: `CHOKIDAR_USEPOLLING=true` for Docker file watching
- **Profiles**: dev, build, test in `docker-compose.yml`

### Environment Variables

- `VITE_API_PROXY_TARGET` — API proxy target (default: `http://localhost:3000`)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — Google OAuth
- See `docker-compose.yml` for full list

## Testing

### Framework

- **Vitest 1.6** with `globals: true` (no imports needed for `describe`, `expect`, etc.)
- **@vue/test-utils** for mounting Vue components
- **jsdom** environment for DOM simulation
- **Setup file**: `src/test/setup.js` — `vi.restoreAllMocks()` in `afterEach`

### Test Files & Coverage

| File                                            | Tests | Covers                                                                                                                      |
| ----------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------- |
| `stores/toast.test.js`                          | 7     | Toast push/remove, auto-dismiss timing, unique IDs, duration/createdAt                                                      |
| `stores/auth.test.js`                           | 3     | Auth store login/logout/session                                                                                             |
| `lib/httpClient.test.js`                        | 2     | HTTP client request/error handling                                                                                          |
| `components/feedback/ToastList.test.js`         | 7     | Rendering, CSS classes per type, progress bar animation, click dismiss                                                      |
| `components/links/LinkCardEdit.test.js`         | 13    | Public/private emoji (🔓/🔒), copy URL, delete, tag pills, description fallback, direct_redirect badge, visit count display |
| `components/categories/CategoryManager.test.js` | 8     | Category list, link counts, create/delete, shared-with-me section, leave buttons                                            |
| `views/DashboardView.test.js`                   | 12    | Welcome message, clickable stat cards, totalCategories with shared, visit stats, quick actions, navigation, theme toggle    |
| `views/ViewLinksView.test.js`                   | 24    | Counter, category headers, collapse/expand, empty state, every link at once, shared owner badge                             |
| `views/EditLinksView.test.js`                   | 23    | Search as you type (no request), category filter, counter, empty states, `?editId=` after load, link cards                  |
| `lib/shelf.test.js`                             | 9     | Search, filters, hidden categories and hidden-match count, sorting, favorites                                               |
| `views/ProfileView.test.js`                     | 13    | No beta notice, email, app version, share code verify/preview, URL extraction, danger zone, delete modal, shared categories    |
| `views/LoginView.test.js`                       | 8     | Share code sessionStorage persistence, auth redirect, email input, remembered email display, welcome back UX with user icon |

**Frontend Total: 92 tests across 11 files**

### Backend Test Files & Coverage

| File                        | Tests | Covers                                                                                                                                                              |
| --------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth.test.js`        | 13    | Magic link login, verify, logout, session, Google OAuth flow                                                                                                        |
| `tests/links.test.js`       | 23    | Link CRUD, whole list in one answer, ETag/304, category filtering, tag filtering, total_visits batch fetch                                                          |
| `tests/categories.test.js`  | 10    | Category CRUD, ordering, user isolation                                                                                                                             |
| `tests/tags.test.js`        | 8     | Tag CRUD, user isolation                                                                                                                                            |
| `tests/shares.test.js`      | 12    | Share create/join/leave, member management, shared data access                                                                                                      |
| `tests/linkVisits.test.js`  | 8     | Visit tracking, IP masking, public link access                                                                                                                      |
| `tests/settings.test.js`    | 5     | User settings CRUD, brand color, retired links_per_page dropped                                                                                                     |
| `tests/config.test.js`      | 1     | Public app config endpoint                                                                                                                                          |
| `tests/security.test.js`    | 22    | Open redirect prevention, input validation (length + protocol), rate limiting, debug mode, session cookies, CORS, XSS                                               |
| `tests/codeQuality.test.js` | 11    | Category delete orphans, category ownership validation, batch tag fetching, bulk delete (transaction + isolation + auth), short URL validation, category updated_at |
| `tests/updates.test.js`     | 16    | Admin-only update endpoints, re-login window, Origin check, one at a time, result sync and emails, health check, status file parsing, release channel fields           |
| `tests/selfupdate.test.js`  | 15    | Self-updater with real git and fake npm: check, update, flag never read (links, pipes, folders), old flags, no matching request, failed build, auto-rollback, manual rollback, image vs release at start, a merged PR counts once, releases channel (newest tag on main, no pre-releases or side-branch tags, ahead of the newest release) |
| `tests/migrations.test.js`  | 14    | All 7 migrations run successfully, idempotency, per-migration schema checks, foreign key constraints, cascade behavior                                              |

**Backend Total: 129 tests across 11 files**

**Combined Total: 221 tests (92 frontend + 129 backend)**

### Testing Patterns

- **Store tests**: `createPinia()` + `setActivePinia()` per test
- **Component tests**: `mount()` with `global: { plugins: [pinia], stubs: { Teleport: true } }`
- **API mocking**: `vi.mock("@/services/api/xxxApi")` at module level
- **Child component stubs**: Stub heavy children with simple templates to isolate tests
- **Timer testing**: `vi.useFakeTimers()` + `vi.advanceTimersByTime()` for debounce/auto-dismiss
- **Router mocking**: `vi.mock("vue-router")` with controlled `useRoute()`/`useRouter()` returns

### Migration Testing

**All database migrations are tested before spinning up the app.** This catches schema errors early and ensures production deployments are safe.

- **Location**: `backend/tests/migrations.test.js` (14 tests)
- **Coverage**:
  - All 7 migrations run successfully on a fresh database
  - Idempotency (migrations can be re-run safely)
  - Per-migration schema verification (tables, columns, indexes)
  - Foreign key constraints enforced
  - Cascade delete behavior verified
- **Run tests**: `cd backend && npm test tests/migrations.test.js`
- **Why this matters**: Prevents migration failures like "Cannot add a column with non-constant default" or "duplicate column name" in production

## UI/UX Features

### Interaction Patterns

- **Long Press**: Mobile context menu for link cards
- **Keyboard Navigation**: Accessible interactions
- **Toast Notifications**: Success/error/info feedback with progress bar and auto-dismiss (3500ms)
- **Modal System**: Teleported overlays for forms and confirmations
- **Delete Confirmations**: All destructive actions use styled confirmation modals (never `window.confirm()`)
- **Icon Auto-Prefix**: `LinkFormModal` auto-prepends `mdi-` when user omits it with live preview
- **Danger Zone Animation**: Smooth `<transition>` expand/collapse

### Responsive Design

- Mobile-first with Tailwind breakpoints
- Touch-friendly interface (long-press context menus)
- Full desktop feature access

### State Management (Pinia)

- **`app.js` store**: `allLinks` (the whole shelf) and getters for what to show (`links`, `hiddenMatches`, `favoriteLinks`, `total`, `linksByCategory`), categories, tags, search/filter state, `loadLinks()`, `bootstrap()`, `checkPendingShare()`, `applyBrandColor()`, `loadAppConfig()`. `startFreshnessCheck()` reloads links, categories, shared categories and tags when you return to the tab after `STALE_AFTER_MS` (60s); usually 304s
- **`auth.js` store**: User session, `isAuthenticated`, login/logout
- **`toast.js` store**: Toast items array, `push()`, `remove()`, auto-dismiss with `setTimeout(3500ms)`, each item has `{ id, type, message, duration, createdAt }`

### API Service Layer

- One file per resource: `authApi.js`, `linksApi.js`, `categoriesApi.js`, `tagsApi.js`, `sharesApi.js`, `settingsApi.js`, `configApi.js`, `accountApi.js`
- All use shared `httpClient.js` (fetch wrapper with error handling)
- Export named object with methods (not default export)
- Return data directly; errors are thrown
