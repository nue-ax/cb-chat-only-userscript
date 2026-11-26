# CB Chat Only

A userscript that turns Chaturbate into a discreet, chat-only app. You see the people you follow, your DMs and room chat, in your own theme. There's no video, no pictures and no Chaturbate look unless you choose to show the video.

It runs on the real site, so logins, chat, private messages and tips all work as normal. The script never sees or stores your password.

- **Phone:** Android with Firefox and Tampermonkey, or iPhone with Safari and the Userscripts app
- **Computer:** Brave, Chrome or Firefox with Tampermonkey or Violentmonkey
- **Current version:** see `@version` at the top of [`cb-chat-only.user.js`](cb-chat-only.user.js). Version history is in [CHANGELOG.md](CHANGELOG.md).
- **Problems or ideas:** open an [issue](https://github.com/nue-ax/cb-chat-only-userscript/issues). Free and open source under the [MIT licence](LICENSE).

> Unofficial. This project isn't made by or connected with Chaturbate. For adults (18+) only, and use it in line with the site's terms.

---

## Install

**One-tap install:** with a userscript manager installed (see below for your device), open this link and tap **Install**:

**https://raw.githubusercontent.com/nue-ax/cb-chat-only-userscript/main/cb-chat-only.user.js**

Tampermonkey and Violentmonkey then keep it up to date by themselves.

If the link only shows text or downloads a file instead of offering **Install**, copy all the text and paste it into a new script (steps below).

### Android (Firefox + Tampermonkey)

Brave and Chrome on Android don't support extensions, so use Firefox.

1. Install **Firefox** from the Play Store.
2. Firefox menu → **Add-ons** → find **Tampermonkey** → **Add**.
3. Open the install link above in Firefox and tap **Install**.
4. Open chaturbate.com. You should see the app's Following screen.

**If the install link doesn't offer Install:** Firefox menu → Add-ons → **Tampermonkey** → **Dashboard** → the **+** tab → delete the sample text → paste the whole script → **File → Save**.

### Computer (Brave, Chrome, Edge or Firefox)

1. Install **Tampermonkey** (or Violentmonkey) from your browser's extension store. Brave can use the Chrome Web Store.
2. Open the install link above and click **Install**.
3. Open chaturbate.com.

If nothing changes: open `brave://extensions` (or `chrome://extensions`) → Tampermonkey → **Details** and turn on **Allow user scripts**. Then reload the page.

### iPhone (Safari + Userscripts)

1. Install **Userscripts** (free) from the App Store, open it once, and pick a folder for scripts (for example in iCloud Drive).
2. Open the install link above in Safari → **aA** (or the puzzle icon) → Userscripts → **Install**. Or save the file into the Userscripts folder.
3. Settings → Apps → Safari → Extensions → **Userscripts** → turn it on and allow it on **chaturbate.com**.

### Recommended: start the script instantly

Without this, the site's own page can flash for a moment before the app covers it.

- **Tampermonkey:** Dashboard → Settings → **Config mode: Advanced** → **Inject Mode: Instant**.
- **Violentmonkey (Firefox):** Settings → turn on **Synchronous page mode**.

### Optional: put it on your home screen

- **Android:** in Firefox, open chaturbate.com → menu → **Add to Home screen**. It's saved as **Chat** with a chat-bubble icon.
- **iPhone:** Safari → Share → **Add to Home Screen**, named "Chat". Turn **Open as Web App** off, because Safari extensions may not run in web-app mode.

## Updating

Tampermonkey and Violentmonkey check for new versions by themselves (Tampermonkey: Dashboard → **Check for userscript updates** to check now). If you pasted the script by hand, paste the new version over it the same way.

Your nicknames, notes, groups and settings are kept. To check which version you have, open ☰ → **About**.

---

## How to use it

### Home: Following | DMs | Settings

- **Following:** the people you follow, with a green dot when they're online. Tap someone for:
  - **Watch:** opens their room with the **video off**. Tap **Video** in the top bar to show it. It asks first.
  - **🎧 Listen:** sound only, with the video hidden.
  - **Message:** a private conversation.
- **DMs:** your conversations, with unread counts. 📌 Pinned and ★ Favourite chats sit at the top, and Archived chats are tucked away at the bottom.
- **Settings:** everything else (see below).
- **On a computer:** with a wide window, the list stays on the left and rooms and chats open on the right (Settings → *Two panes on wide screens*).
- **⋯ next to anyone:** nickname, favourite, notes, pin, mute, archive, groups, notifications, block, profile.
- **Search box:** finds names and last messages. In DMs, **Search all chats for "…"** looks through recent messages in every conversation.

### In a room

- The top bar has **‹** (back), the name, **👥** (viewers), **🎧** (listen), **Video**, and **☰** (room options).
- With the video on, **⛶** makes it full screen. One click or tap anywhere closes it and hides the video.
- **Hide it instantly:** click or tap the video, or press **Esc**. **Esc twice** shows the clock screen. Video and sound stay off until you choose Video again.
- Rooms always open **silent and with the video off**, even after a reload. Video and sound only come on when you tap **Video** or **🎧**, and only for that room.
- **👥 Viewers:** everyone in the room, with the broadcaster, moderators, fan club and tippers first, plus search. Tap someone to message them or set a nickname.
- **Swipe a message to the right** to reply with @their name (on a computer, hover it and press **↩**).
- Scrolled up? A **New messages** line marks where you left off, and a button takes you down to them.
- **☰ → This chat:** Text size, Only mentions & friends, Privacy blur, Hide pictures & GIFs, Hide app notices.

### Conversations (DMs)

- The app's own chat screen: 📎 photos (shown only when you tap them), 😊 emoji, ⚡ quick replies, long-press to copy or quote, and a "New messages" line.
- Unsent text is kept as a **draft**.
- GIF links show as a **GIF · tap to show** button instead of the long address.
- ☰ in a chat: search this chat, translate, export, mute, pin, or open their room.
- Swipe right to go back.

### Privacy

- **Public mode** (on by default): rooms show only people's messages, explicit words are masked (tap a message to see it as written) and the wording is plainer. Turn it off in Settings → Privacy, or ☰ in a room. Settings → Privacy → Public mode also has a switch for each part.
- **Quick hide:** double-tap the top bar and the screen turns into a plain clock. Double-tap to come back. Shake to hide is optional.
- **Privacy blur** (optional): the screen blurs after a few seconds without a touch, and one tap clears it.
- **App lock:** a 4-digit PIN (Settings → Privacy).
- **Hide in app switcher:** the screen goes blank when you leave, so the recent-apps preview shows nothing.
- **Discreet everywhere:**
  - the tab says "Chat" with a chat-bubble icon
  - the login, password reset, signed-out and "page not found" pages are plain cards with no site name
  - the 18+ question is asked in the app's own dialog
  - message previews can be hidden
  - notifications can be set to say just "New message"
- **My collection** (Settings): purchased photos and videos as a plain list with no pictures. Titles stay hidden until you ask, and opening an item asks first.

### Accounts and devices

- **Log in / Log out** at the top of the home screen. Accounts you've used appear as chips on the sign-in screen, and **Switch** changes account. Passwords are never stored.
- **Sync between devices:** Settings → Backup & move → **Copy sync code** on one device → **Paste & import** on the other.
- **Several accounts at once:** use a private tab or another browser profile for each extra account. Each keeps its own login.

### Notifications

Settings → Notifications: alerts when chosen people come online, and for new DMs, with quiet hours. They only work while a Chaturbate tab is open, and work in Firefox on Android but not on iPhone.

---

## Troubleshooting

- **Something looks wrong:** ☰ → **About** → **Copy troubleshooting snapshot**, and paste it into your report (for example a GitHub issue) with a short description. It contains no messages, usernames or pictures. For video problems it also includes a log of what the Video button did.
- **Still seeing the site flash:** set Inject Mode to Instant (see Install).
- **A page looks broken:** temporarily disable the script in Tampermonkey to use the normal site, then save that page (Cmd+S → "Webpage, Complete") for fixing.
- **To use the normal site:** turn off **Start on Following** and **App view** in Settings, or disable the script.
- If Chaturbate changes its site, the script may need a small update.

---

## For development

- `cb-chat-only.user.js`: the whole app, in one file with no build step.
- `CHANGELOG.md`: what changed in each version.
- `LICENSE`: MIT.
- **Saved pages are never committed.** `.gitignore` excludes every `.html` file, `_files/` folders and `Saved pages/`, because they contain your username, login tokens and pictures.
- **Testing:** the script is checked against saved copies of real pages (computer and phone layouts), served locally with stand-ins for the site's data and driven by headless Chrome. Those test pages and harness are kept out of the repository.
- When making a change, bump `@version` and `VERSION` together, and add an entry to `CHANGELOG.md`.
