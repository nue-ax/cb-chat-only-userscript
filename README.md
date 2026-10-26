# CB Chat Only

A userscript that turns Chaturbate into a chat-only app:

- **Home screen with three tabs: Following | DMs | Settings.** It remembers which one you used last. At the top: who you're logged in as, with **Log in / Log out**, plus a search box.
  - **Following** (for watching): the people you follow, as names with a green dot when online. No thumbnails or video. Tap someone to choose **Watch** (video on top, chat below; the dialog warns first), **Room chat** (no video) or **Message**.
  - **DMs** (for chatting): your conversations with last message, time and unread count. The tab shows how many are unread. Tap one to open just that conversation.
  - **Settings**: everything below, without leaving the home screen.
  - **⋯ next to anyone** (in Following or DMs): **Set / change nickname**, **Notifications on/off** for that person, and **Profile**.
- **Conversations**: only your private conversation with that person, full screen, like the PM view in a room. **‹ Following** goes back. **Watch** in the top bar opens their room with video (asks first). Conversations and the inbox use **our DM design**: one bubble per message (yours orange on the right, theirs grey on the left), clean header and message box. It's still Chaturbate's chat underneath, so sending, photos and tips work as usual. Settings → **Our DM design** switches back to Chaturbate's look.
- **Room chat**: full-screen chat with tabs (Chat / Message / Users). **Show video** (asks first) puts the video on top and the chat below, for that room only. Leave the room and video is hidden again. If the room view ever comes out blank, the page switches back to normal automatically, with video and pictures still hidden.
- **Browser notifications** for people you choose: get "Chat · [nickname] is online" when they come online, and optionally "New message from [nickname]". Turn them on per person from **⋯**, and manage them in Settings → **Notifications**. They only work while a Chaturbate tab is open (a background tab is fine), not when the browser is closed, and not on iPhone. On Android, Chrome, Brave and Edge can't show notifications from a website like this; the script tells you instead of pretending. Firefox on Android can.
- **Settings** sections:
  - **Your account**: My profile, Edit profile, Log out (or Log in)
  - **This page**: changes with where you are (conversation, room or home)
  - **App**: Start on Following, full-screen Messages, chat-only rooms, hide video & pictures, **Show video everywhere** (asks first), emoticons, discreet title, Nicknames, Backup & move
  - **Notifications**: master switch, new DMs, and the list of people you get alerts for
  - **Chaturbate account**: Edit profile, change password, change email, followers
- **Edit profile** in our own design: real name, location, gender, interested in, about me, wish list, languages (whatever the site lets you edit). Pictures and videos stay on the site.
- **Hides and stops the video** (and its sound) and blurs pictures everywhere else on the site
- **Nicknames**: pick what name shows for any username, including your own accounts. Only you see them.
- **Discreet tab title**: the tab says "Chat" instead of the site name
- **No site flash on refresh**: while a page loads you see a dark skeleton of the app, never Chaturbate's own page or grey loading skeleton. If something goes wrong, the page uncovers itself after a few seconds, so you never get stuck on a blank screen.
- **Fast lists**: Following and DMs are saved on your device, so they appear instantly and update quietly in the background. **⟳** spins while it reloads. Lists refresh by themselves only for the tab you're looking at (Following at most once a minute, DMs every 30 seconds).

**New in 1.21.2**
- **Show video fixed on phones:** hiding the video shrank the site's video box to nothing, and the site's player then resized itself to nothing too, so Show video changed the button but no video appeared. Now the chat simply covers the player while it's hidden, and when you show it the video gets its own space at the top.

**New in 1.21**
- **Show video works again:** keeping the room silent paused the site's player, and the site then treated it as stopped, so Show video uncovered a dark, blurred box. Now the app starts the video when you choose it. If the site's player won't restart, the room quickly reloads once with video on, and the site starts it normally. Listen works the same way. If the browser blocks sound, the video plays silently and **🔊 Sound** appears in the top bar.

**New in 1.20**
- **Sound always starts off too:** rooms open silent. That covers the video's sound, plus the site's other sounds (tip sounds and alerts played without a visible player, and Web Audio). Sound comes on only when you tap **Video** or **🎧 Listen** in that room.
- **Listen isn't remembered either:** tapping 🎧 Listen on someone opens their room with sound. Reopening or reloading a room later starts silent again.

**New in 1.19**
- **Video always starts off:** **Watch** opens the room with the video off. Tap **Video** at the top to see it (it asks first). The app never remembers that a video was on, so reopening or reloading a room starts with it off again. (Settings → *Show video everywhere* still turns video on for every room, if you choose that.)
- **👥 Viewers:** a button in the room's top bar (and ☰ → Viewers) shows everyone in the room: broadcaster, moderators, fan club and tippers first, then everyone else, with search. Tap someone to message them, see their profile, or set a nickname. Anonymous viewers are counted but the site doesn't name them.
- **Phone rooms look right:** no empty video box while video is hidden, and the chat fills the screen down to a clean message bar with a round send button and a small Tip button. No black band at the bottom, no white line under the tabs. Tip-goal tables and the Private/Tokens tabs use your theme.

**New in 1.18** (checked against your saved real pages)
- **My collection:** a plain list in your theme showing who, what kind (photos or video), how long and when. No pictures, and titles stay hidden until you tap **Show titles**. Tabs for Photos & videos and Recorded shows, plus search. Tapping an item asks first, then opens it with pictures showing for that item only. Open it from Settings → **My collection**. To remove items, use the "open the normal page" link at the bottom (pictures stay hidden there).
- **18+ question:** now matches the real one. It's asked in our dialog even on top of the app's screens, and "I'm 18 or older" presses the site's own I AGREE button.
- **Page not found:** recognised from the real page (its tab title doesn't say 404).
- **Wrong password and logged out** both show the plain Sign in card. The error message appears inside it.
- Settings → **Plain pages** switches all of these off at once.

**New in 1.17**
- **Covered from the first moment on every page:** every Chaturbate page now starts behind the app's own loading screen, and the redesigned version appears on top when it's ready. Pages that aren't redesigned (buying tokens, billing) are uncovered once they've fully loaded, so the site's grey skeleton never shows. (Set Tampermonkey's *Inject Mode* to *Instant* so the cover arrives as early as possible.)
- **Plain pages:** password reset, signed out and "page not found" use the same plain card as Sign in, with no site name. The 18+ question is asked in the app's own dialog, and your tap answers the site's real question.
- **Chat-bubble tab icon** instead of the site's logo. **Add to Home screen** saves it as **Chat** with the same icon. Both follow Settings → *Discreet tab title & icon*.
- **Hide in app switcher:** the screen goes blank the moment you leave (home button, recent apps, another tab), so the preview shows nothing. On by default, under Settings → Privacy.
- **Plain notifications:** an option for alerts that only say "New message" or "Someone is online", with no names.
- **📌 Pin chats:** keep chosen conversations at the top of DMs (⋯ → Pin chat).
- **Drafts:** unsent text stays in each chat, even after closing the app, and DMs shows "Draft" on that chat.
- **Search all chats:** type in the DMs search, then tap **Search all chats for "…"** to look through recent messages in every conversation. Tap a result to open that chat with the search already showing.
- **Sync between devices:** Settings → Backup & move → **Copy sync code** on one device, then **Paste & import** on the other. It moves nicknames, favourites, groups, notes, pinned and muted chats, notification picks, saved account names and settings. Passwords, your PIN and video settings are never included.

**New in 1.16**
- **Discreet login page** (computer and phone): a plain **Sign in** card in your theme, with no site name, logo, header, pictures or Google button. The site's page and its grey skeleton never show; you see our skeleton while it loads.
  - It is the site's real login form, so "Keep me signed in", your browser's password manager, wrong-password messages and the robot check all work as before. The robot check pops up on top when the site asks for it.
  - Accounts you've used before show as chips: tap one to fill in the username. Switching accounts fills it in for you too. Passwords are never saved by the app.
  - **Forgot password?** opens the site's normal reset page.
  - Switch it off in Settings → **Discreet login page**.

**New in 1.15**
- **🎧 Listen (audio only):** the room's sound plays and the video stays hidden.
  - **Where:** tap someone in Following → 🎧 Listen, use the 🎧 button in a room's top bar, or ☰ → Listen to their room from a conversation.
  - **Same rules as Watch:** for that room only, so leaving stops the sound. Switching to Show video turns Listen off.
  - **If the browser blocks sound:** tap **🔊 Sound** in the top bar.
  - **Lock screen:** shows only "Chat".
  - **Data:** the video still downloads in the background (Chaturbate only offers a combined stream), so it uses about the same data as Watch.
- On narrow phones the room's top bar uses shorter buttons (‹ and Video), so the name fits.

**New in 1.14**
- **DMs**
  - **Online dot:** a green dot on DM avatars for people online now.
  - **"New messages" line:** opening a chat jumps to where your unread messages start.
  - **Long-press a message** (right-click on a computer): Copy, or Quote in reply.
  - **😊 Emoji picker,** with your recent emoji first.
  - **Mute a chat:** no notifications from it, and a 🔇 by the name.
  - **Archive a chat:** moves it to a collapsed "Archived" section. It comes back when they message again.
- **Gestures**
  - **Swipe right to go back** from a conversation, or from a Settings sub-page.
  - **Pull down to refresh** Following and DMs. Firefox's own reload-on-pull is blocked inside the app.
- **People**
  - **Your own groups:** ⋯ → 🏷 Groups. Filter chips at the top of Following and DMs (All · ★ Favourites · your groups).
  - **Block / Unblock:** ⋯ menu, using Chaturbate's ignore list. Blocked people disappear from DMs. Manage them in Settings → Blocked people.
  - **Online history:** who came online and went offline, and when (Settings → Online history, plus "Last online …" on profiles). Recorded while the app is open, kept 7 days.
- **Accounts**
  - **Account switcher:** a colour dot shows which account is active. **Switch** on the Following screen logs out and opens the login page with the other username filled in. Passwords are never stored.
- **Keyboard (computer)**
  - **/** search, **1/2/3** switch tabs, **Esc** close or go back, **Ctrl+Enter** send, **?** list all shortcuts.

**New in 1.13**
- **Privacy**
  - **Quick hide:** double-tap the top bar and the screen becomes a plain clock (tab says "Clock", video pauses). Double-tap to come back.
  - **Shake to hide:** optional, off by default.
  - **Hide message previews** in the DMs list.
  - **App lock:** a 4-digit PIN when the app opens, after Always / 1 / 5 / 15 minutes away. "Forgot PIN" logs you out and clears it. (It stops casual snooping. Anyone who turns off the userscript can still see the site.)
- **DMs**
  - **Photos:** 📎 sends them. Received photos show as "Photo · tap to show" and ask first while pictures are hidden.
  - **Quick replies:** ⚡ shows your saved replies. Tapping one fills the box. Edit the list in Settings → Quick replies.
  - **Search a chat:** ☰ → Search this chat.
  - **Export chat:** ☰ → Export chat saves it as a text file.
  - **Translate:** ☰ → Translate this chat, into your phone's language.
- **People**
  - **Favourites:** ⋯ → ☆ Add to favourites. They sit at the top of Following and DMs, and get a gold edge in room chat.
  - **Notes:** ⋯ → 📝 Notes opens its own page to read and edit a private note. It's saved to your Chaturbate notes, with a copy on your device, and shows in the ⋯ menu and on their profile.
- **Convenience**
  - **Unread count** in the tab title, like "(2) Chat".
  - **Quiet hours** for notifications.
  - **Auto theme:** Light by day, Midnight when your phone is in dark mode.
- **Room chat**
  - Messages that mention you are highlighted.
  - ☰ → **Only mentions & friends** hides everything else.
- **Backup** now includes favourites, notes and quick replies. It never includes your PIN.

**New in 1.12**
- **Back after opening a room or DM** from our screens shows Following/DMs instantly, with no page load. The inbox can no longer trap the Back button.
- **Copy snapshot for Claude** (☰ → About): copies the page's layout and the app's state, with no messages, usernames or pictures, to paste into a chat for troubleshooting. It also shows whether the script started before or after the page appeared (the cause of any skeleton flash).
- **DM screen:**
  - stays where you scrolled while new messages arrive
  - checks for messages faster when the chat is active and slower when quiet (saves battery)
  - each conversation keeps its own half-typed message
  - on phones the keyboard stays open after Send
  - sent messages never show twice
  - nothing can get stuck "Loading…" or "Sending…" (20-second limit)
- **Themes:** Light theme fixes, and better contrast for usernames in room chat on dark themes.

**New in 1.11**
- **Our own DM screen:** conversations are drawn by the app (no Chaturbate DM, menus or buttons): day separators, your messages on the right, theirs on the left, times, "Photo (hidden)" and "Tip · N tokens" notes, a message box with Send (Enter sends on a computer). New messages appear within a few seconds. If a conversation can't load, Chaturbate's DM shows instead. Switch: Settings → **Our own DM screen**.
- **Themes, none in Chaturbate's orange:** Midnight (violet, default), Ocean, Graphite and Light. Settings → **Look**.
- **Room chat in our style**, with options to **hide pictures & GIFs in chat** (on by default), **hide app notices** (tip menus, goal boards, bots) and **hide tip and token buttons**.
- **Instant back:** ‹ Following and the back arrow in a conversation show our Following/DMs screen without loading a page, so Chaturbate's page never flashes. The inbox (/messages/ or ?messaging=) opens our DMs tab.

It's the real Chaturbate site underneath, so logins, chat, PMs and tips all work as normal. You log in once on Chaturbate's own login page. The script never sees or stores your password.

**Updating:** open Violentmonkey/Tampermonkey, edit the "CB Chat Only" script, replace all the text with the new version and save. Your nicknames and settings are kept.

File to install: [`cb-chat-only.user.js`](cb-chat-only.user.js)

---

## Computer (Brave)

1. Install **Violentmonkey** from the Chrome Web Store (Brave can install Chrome extensions).
2. Click the Violentmonkey icon → **+** (Create a new script) → delete the sample text.
3. Open `cb-chat-only.user.js` in a text editor, copy everything, paste it in, and click **Save & Close**.
4. Open any Chaturbate room. You should see the dark top bar with **Show video** and **☰**.

If nothing changes: go to `brave://extensions` → Violentmonkey → **Details** and turn on **Allow User Scripts** (newer Brave versions ask for this). Then reload the page.

**Several accounts at once:** Brave keeps logins separate per **profile**. Menu → Profiles → Add profile, once per account, and install Violentmonkey + the script in each. Each profile opens in its own window. A **private window** also has its own login, so it can serve as one extra account.

## Android

Brave on Android doesn't support extensions, so use **Firefox**:

1. Install **Firefox** from the Play Store.
2. Firefox menu → **Add-ons** → find **Violentmonkey** → Add.
3. Get the script text onto your phone (email it to yourself, or put the file in Google Drive) and copy all of it.
4. Firefox menu → Add-ons → Violentmonkey → open its dashboard → **+** → paste → Save.

**Several accounts:** one account in a normal tab, another in a **private tab** (private tabs keep their own login, but log out when closed). For a third account, use a second browser.

## iPhone

1. Install **Userscripts** (free) from the App Store and open it once. Pick a folder for scripts, for example in iCloud Drive.
2. Save `cb-chat-only.user.js` into that folder (AirDrop or iCloud Drive from your Mac, then move it with the Files app).
3. Settings → Apps → Safari → Extensions → **Userscripts** → turn it on and allow it on **chaturbate.com**.
4. In Safari, open Chaturbate, tap the **aA / puzzle** icon in the address bar → Userscripts → make sure it's enabled.

**Several accounts:** Safari **Profiles** (Settings → Apps → Safari → New Profile) keep separate logins. Make one per account, and a private tab gives you one more.

## Home screen icon (looks like an app)

- **iPhone:** Safari → Share → **Add to Home Screen**, and name it something neutral like "Chat". If the video shows when you open it from the icon, add it again with **Open as Web App** turned **off**. Safari extensions may not run in web-app mode.
- **Android:** Firefox menu → **Add to Home screen**.

## Nicknames

☰ menu → **Nicknames**: type the username and the name you want to see, then Save. Names of people chatting show up under **People on this page**, and tapping one fills in the form. Nicknames also replace the name inside messages and notices.

Each device keeps its own nickname list. To copy it to another device: ☰ → **Export** (copies a backup text), then on the other device paste it into the box and press **Import**.

## Phones

- Works with the **phone version of Chaturbate** too (it's a different layout): DMs that open as `?messaging=` on any page, open conversations, the phone room (video strip, tabs, chat, message box) and the side menu's Following link all get the same app view.
- The app always uses your phone's real screen width (some Chaturbate pages would otherwise show tiny), and lifts the message box above the keyboard.
- Buttons are tuned for touch: no double-tap zoom, no grey tap flash, no accidental text selection.
- Payment, login and account pages keep their forms visible even with pictures hidden.

## Good to know

- **Still seeing Chaturbate's page flash when a page loads?** Your userscript manager is starting the script late. In **Tampermonkey**: Dashboard → Settings → Config mode "Advanced" → set **Inject Mode** to **Instant** (Firefox: enable instant injection). In **Violentmonkey** (Firefox): Settings → turn on **Synchronous page mode**. Then reload.
- Nicknames only change what **you** see. Everyone else still sees real usernames.
- Tested against saved copies of the computer pages (Following, room, broadcaster page, Messages) and the phone pages (DM inbox, open conversation, room), with stand-ins for the site's data. Not yet tested on the live site.
- If the Following list looks wrong, open ☰ → **List diagnostics** and share what it shows. It contains counts only, no usernames.
- To use the normal site again, turn off **Start on Following** and **App view** in the ☰ menu (or disable the script). If something looks off there, save that page (Cmd+S → "Webpage, Complete") into `Saved pages/` so the script can be adjusted.
- If Chaturbate changes its site, the script may need a small update.
- `Saved pages/` holds a copy of your account page and PMs. It's only on this computer, but don't share it.
