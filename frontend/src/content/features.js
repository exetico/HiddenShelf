// What Hidden Shelf does, in users' words. The front page shows the
// features marked `front`; the Help page (/help) shows them all, plus the
// FAQ. Keep this in step with the app: see CLAUDE.md.

export const FEATURE_GROUPS = [
  {
    title: "Save and organize",
    features: [
      {
        icon: "mdi-folder-multiple-outline",
        title: "Categories and tags",
        text: "Group links into categories with their own icon and color, and tag them across categories.",
        front: true,
      },
      {
        icon: "mdi-plus-circle-outline",
        title: "Add from anywhere",
        text: "Add a link from any page in the app (or press N), or with the bookmarklet from any website. Addresses without http:// work too.",
      },
      {
        icon: "mdi-eye-off-outline",
        title: "Hidden categories",
        text: "Hide a category so its links only show when you ask for them, for example a friend's copy of the same services.",
      },
      {
        icon: "mdi-drag",
        title: "Your own order",
        text: "Drag links into the order you want, put your categories in order, and mark favorites.",
      },
      {
        icon: "mdi-view-list-outline",
        title: "Cards or a compact list",
        text: "On the Edit page, switch between cards and a tight list with one row per link and the same actions. This browser remembers your choice.",
      },
      {
        icon: "mdi-delete-restore",
        title: "Trash with undo",
        text: "Deleted links go to the trash first, so you can restore them.",
      },
      {
        icon: "mdi-book-clock-outline",
        title: "Read later",
        text: "Mark a link Read later from its menu or details, and find it under the To read chip on View and Edit. Mark it as read when you're done.",
      },
      {
        icon: "mdi-history",
        title: "Archived copies",
        text: "Open the Internet Archive's copy of a page that's gone or changed, or ask it to save a copy now. It opens in a new tab; Hidden Shelf itself never fetches the page.",
      },
    ],
  },
  {
    title: "Find",
    features: [
      {
        icon: "mdi-magnify",
        title: "Find anything fast",
        text: "Search titles, URLs, descriptions and tags, with results as you type. On a computer the search box is ready as soon as the app opens and / jumps back to it; on a phone the magnifier in the top bar takes you there, or turn on a search bar at the bottom of the screen in Settings that tucks away while you scroll.",
        front: true,
      },
      {
        icon: "mdi-sort",
        title: "Sort your way",
        text: "Sort by your own order, newest or oldest, title, or most visited.",
      },
      {
        icon: "mdi-link-box-variant-outline",
        title: "Links to your filters",
        text: "Filters and sorting live in the address, so you can bookmark a tag or category view, or open it in a new tab.",
      },
      {
        icon: "mdi-bookmark-outline",
        title: "Saved searches",
        text: "Save a search with its filters, like a tag plus a word, and it stays as a chip above your links. Tap it to see those links again.",
      },
    ],
  },
  {
    title: "Share",
    features: [
      {
        icon: "mdi-account-group-outline",
        title: "Share collections",
        text: "Share a category with a code or link, for one person or for anyone during 7 days. Others see it read-only and you can revoke access any time.",
        front: true,
      },
      {
        icon: "mdi-link-variant",
        title: "Public short links",
        text: "Make a link public to get a short URL and a QR code, with optional direct redirect and visit counts.",
        front: true,
      },
      {
        icon: "mdi-code-tags",
        title: "Embed on a website",
        text: "Show a public link as a small card on another website, with one line of iframe code.",
      },
    ],
  },
  {
    title: "Tools",
    features: [
      {
        icon: "mdi-toolbox-outline",
        title: "Shelf tools",
        text: "Find duplicates and links without a category or tags, and fix them in one place. See how your shelf grows, the sites you save most from and the links you never open. All tools run in your browser.",
        front: true,
      },
      {
        icon: "mdi-playlist-plus",
        title: "Add many links at once",
        text: "Paste a list, an email or your open tabs, and every new link in it is added to the category you pick.",
      },
      {
        icon: "mdi-bookmark-multiple-outline",
        title: "Browser bookmarks",
        text: "Import the bookmarks file from Chrome, Firefox, Safari or Edge, with folders as categories. Or save your shelf as a bookmarks file for a browser.",
      },
      {
        icon: "mdi-format-list-bulleted-square",
        title: "Copy as a list",
        text: "Copy a category, a tag or your favorites as Markdown, plain text, HTML or CSV, to paste into a chat, a note or an email.",
      },
      {
        icon: "mdi-qrcode",
        title: "QR codes and link inspector",
        text: "Make a QR code for any address, or one that joins your Wi-Fi, and save it as a picture. See what's inside a link and copy it without tracking.",
      },
      {
        icon: "mdi-swap-horizontal",
        title: "Import and export",
        text: "Export everything as JSON, and import it again on this or another Hidden Shelf.",
      },
    ],
  },
  {
    title: "Your shelf, your way",
    features: [
      {
        icon: "mdi-cellphone",
        title: "Built for your phone",
        text: "A compact layout for mobile, plus light and dark themes in your own brand color. Add it to your home screen like an app.",
        front: true,
      },
      {
        icon: "mdi-lock-outline",
        title: "Private by default",
        text: "Links are only visible to you until you choose to share or publish them. No password to create or remember.",
        front: true,
      },
      {
        icon: "mdi-server-outline",
        title: "Self-hosted",
        text: "Runs on your own server with one Docker container and a SQLite file.",
      },
    ],
  },
];

export const FRONT_FEATURES = FEATURE_GROUPS.flatMap((g) => g.features).filter((f) => f.front);

export const FAQ = [
  {
    q: "How do I sign in?",
    a: "Enter your email and we send you a sign-in link; there's no password. If the server has it set up, you can also sign in with Google.",
  },
  {
    q: "I signed in, but it says I need to ask to join. Why?",
    a: "Some servers don't let just anyone make an account. Depending on how it's set up, you can ask to join right there, with a short note for the admin, or the admin adds you to a list. When an admin approves your request you get an email, and then you sign in as usual. Asking only works for the address you just signed in with, so nobody can ask in your name.",
  },
  {
    q: "I didn't get the sign-in email. Can I ask for another?",
    a: "Look in your spam folder first. You can ask for a new link after a minute, and up to 5 times an hour for the same address; the sign-in page tells you how long to wait.",
  },
  {
    q: "Who can see my links?",
    a: "Only you. A link becomes visible to others only when you make it public, or share the category it's in.",
  },
  {
    q: "What's the difference between a category and a tag?",
    a: "A link is in one category, like a folder. It can have many tags, which cut across categories. Tap a tag to see every link that has it.",
  },
  {
    q: "What does a hidden category do?",
    a: "Its links stay out of lists and search until you choose to show them. Handy for duplicates, like the same services on a friend's server.",
  },
  {
    q: "How do I share a whole category?",
    a: "Open Manage categories on the Edit page and share the category. You get a code and a link; people who open it can see the category read-only until you revoke it. Pick One person (the link stops working as soon as someone joins, and a new one shows up for the next person) or Anyone for 7 days. Every share link ends after 7 days, but people who already joined keep access. When a link has ended, open Sharing from the menu behind your initials and tap New link next to the category to make and copy a fresh one, or Remove all access to end the share for everyone. To stop new people joining but keep everyone who already joined, tap Turn off link; New link turns it on again. To take one person's access away and keep sharing with the rest, tap Remove access next to their email.",
  },
  {
    q: "Where do I see what I share, and what is shared with me?",
    a: "On the Sharing page: open the menu behind your initials and pick Sharing, or tap Sharing on the dashboard. It lists the categories you share with the people who joined (switch to By person to see each person and everything they can see), and the categories shared with you. You can join one with a code there too.",
  },
  {
    q: "What is a public link?",
    a: "A short address (/h/…) for one link that anyone can open. You can show it as a QR code, embed it as a card on a website, or make it redirect straight to the target. Visits are counted.",
  },
  {
    q: "Can I save a link while I'm on another site?",
    a: "Yes. Drag the bookmarklet from Settings (the menu behind your initials) to your browser's bookmarks bar. Clicking it on any page opens the add form with that page filled in.",
  },
  {
    q: "Are my links stored in the browser?",
    a: "No. The app loads your shelf when you open it and keeps it only while the tab is open, so a shared computer doesn't keep a copy. Search and filters then work on that, so they don't wait for the server.",
  },
  {
    q: "Do the tools send what I type anywhere?",
    a: "No. Every tool works in your browser, including reading a bookmarks file and making a Wi-Fi QR code: your Wi-Fi password never leaves the page. Only the links you choose to add or change are saved to your shelf.",
  },
  {
    q: "Are there keyboard shortcuts?",
    a: "On a computer, you can start typing a search as soon as the app opens. Press / to search and N to add a link. Esc closes dialogs; if a link form has unsaved changes, it asks first.",
  },
  {
    q: "I run my own Hidden Shelf. Who can make an account?",
    a: "You choose with SIGNUP_MODE in .env (see the README). Unless you set it, only admins and the emails you add can join (invite). approval lets new people ask to join and you approve or deny them, and open lets anyone in. Admins (UPDATE_ADMIN_EMAILS) manage requests and the list under Who can join on the Admin page. You get one short email when someone asks, at most every six hours.",
  },
  {
    q: "I run my own Hidden Shelf. Can I update it from the app?",
    a: "Yes. List the admins in UPDATE_ADMIN_EMAILS (see the README) and they get an Admin page (open the menu behind your initials, top right, and pick Admin) with Server updates, with the new changes listed and Update and Roll back buttons. By default it only offers versions published as a release on GitHub, so a merge never reaches your server by accident (UPDATE_CHANNEL=main offers every change instead). The server looks for new versions every hour, and Check for updates looks right away. The database is backed up before every update, and a version that doesn't start is undone by itself.",
  },
  {
    q: "It says it can't reach the server. What now?",
    a: "Nothing, usually. The server may be restarting after an update, or your phone may have lost its connection. The app keeps trying by itself and fills the page in as soon as the server answers, or you can press Try now. You stay signed in, and the app shows none of your links until the server has confirmed it's you.",
  },
  {
    q: "Can I get my data out?",
    a: "Yes. Settings → Import / export downloads all your links, categories and tags as JSON. Under Danger Zone in Settings you can Empty my shelf (your links, categories and tags go, your account stays) or Delete my account (everything goes, including your settings and shares, and you're signed out on every device).",
  },
  {
    q: "Does Hidden Shelf keep track of what I open?",
    a: "Only for you. When you open one of your own links from the app, it counts that, so Shelf stats can show the links you open most and the ones you never open. Nobody else sees it, not even people you share a category with, and links shared with you aren't counted.",
  },
  {
    q: "What happens when I save a copy to the Internet Archive?",
    a: "Your browser opens the Archive's save page for that address, and the Archive keeps a public copy of the page. Only use it for pages that are fine to be public. Hidden Shelf doesn't send anything itself.",
  },
  {
    q: "I lost my phone. Can I sign it out?",
    a: "Yes. Open Settings from another device and press Sign out everywhere else. Every other phone, tablet and browser signed in to your account is signed out; the one you're using stays signed in.",
  },
  {
    q: "I run my own Hidden Shelf. Is my data backed up?",
    a: "Yes. The server copies its database to db/backups/ once a day and keeps the last 30 days (BACKUP_KEEP_DAYS in .env changes that; 0 turns it off). Copy that folder to another machine too, so a broken disk doesn't take the backups with it.",
  },
];
