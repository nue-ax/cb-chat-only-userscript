# Changelog

What changed in each version of CB Chat Only. The newest version is first.

## 1.27
- **Password rooms get the plain card.** A room that asks for a password (the site's "roomlogin" page) no longer shows the site's page: you get the app's plain "Room password" card with just the password box. If the card can't be built, the site's page shows as before so you can still get in.

## 1.26
- **The site's "For You" page opens the app.** The site now sends you to a For You page first; the app treats it as home and shows your Following list instead of the site.
- **Sent messages no longer come back as drafts.** After sending, the message could reappear in the box the next time you opened the chat, and get sent twice. The draft is now cleared the moment you send, a draft that is word for word your latest message is dropped, and unsent text is saved when you leave the tab or close the browser. On phones, the keyboard can no longer put its last word back in the box after Send.
- **Double tap on Send sends once.** The same text to the same person twice within 3 seconds counts as one message.
- **Several tabs no longer undo each other's settings.** An older tab used to save its own old copy over changes made in another tab (video setting, PIN, nicknames, favourites). Tabs now pick up each other's changes straight away.
- **Troubleshooting snapshot shares less.** It no longer contains your quick replies or anything your PIN could be worked out from.
- **GIFs only show in place from Giphy and Tenor.** A ".gif" link to any other server now says **GIF link · tap to open** and asks before opening it in a new tab, because loading it would show that server your IP address.
- **App lock always asks at start** when a PIN is set, also when the browser has cleared its site data.
- **Lighter on battery and data:** the offline part of Following refreshes every 10 minutes instead of every minute (⟳ still refreshes everything).
- **Word masking leaves ordinary words alone:** cocktail, lush, Dickens, and names like document_guy, essex_lad or peacock22 are no longer starred.
- **A little polish:** softer avatars, rounded rows that light up under your finger, unread chats tinted in your theme colour, dialogs and notes that fade in, a little depth on chat bubbles, and a clear ring around whatever the keyboard is on. Nothing moves if your device is set to reduce motion.
- **No false "came online" alerts when you open the app.** The app no longer compares who is online with an old list from your last visit, so Online history shows real times too.
- **Export chat only saves the file.** It no longer also copies the whole conversation to the clipboard.
- **DMs list is lighter too:** between full refreshes (every 10 minutes, or ⟳) only the newest 50 chats are fetched.
- **Nicknames and word masking no longer clash in room chat:** a name you gave a nickname is never starred first, and your nicknames are never starred.
- **App lock slows down guessing:** after 5 wrong PINs there's a wait before the next try (30 seconds, doubling, up to 15 minutes).
- **A sent message no longer shows twice** when the device's clock is a few minutes off.
- Searching a translated chat no longer scrambles a message when the match is only in the translation.

## 1.25
- **Privacy blur** (off by default; Settings → Privacy, or ☰ in a room). When you haven't touched the screen for a few seconds, it blurs, so someone glancing over your shoulder can't read it. One tap clears it, and that tap doesn't press anything underneath. Choose 5 s, 10 s, 30 s or 1 min.
- **Swipe to reply** in rooms: swipe a message to the right and your reply starts with @their name, with the keyboard open. On a computer, hover a message and press **↩**. Settings → App → *Swipe to reply*.
- **New-messages line:** when you've scrolled up in a room, the site's "New" line (where the new messages start) and its "10+ new messages" button now show in the app's colours. Before, Public mode hid that line. Settings → App → *New-messages line*.

## 1.24
- **Choose what Public mode hides.** Settings → Privacy → **Public mode** (or ☰ in a room → *Choose what Public mode hides*) now has a switch for each part: hide the site's own lines, mask explicit words, simple phone tabs, hide prices in Private, and plain wording in your lists. The main switch still turns it all on or off at once.
- **Video settings** (Settings → Privacy → **Video**):
  - **Tap the video to hide it** can be turned off, if you'd rather only use Hide at the top or Esc.
  - **Show the site's player buttons** (phone) brings back its own bar for pause, volume and quality. It's off by default because it covers the bottom of the picture.

## 1.23
- **Public mode** (on by default; Settings → Privacy, or ☰ in a room). The app works exactly as before, it just reads like an ordinary group chat, so it's easier to use around other people. Turn it off and everything shows as it was.
  - **Rooms show only people's messages.** The room rules, "running these apps" lines, the room subject and its #hashtags, tip lines, tip menus, goal boards and bots are hidden. In Private, show prices and the site's warnings are hidden too.
  - **Explicit words are masked** (f***) in chat, in user lists and in your DM previews and conversations. Tap a message to see it as written. Nicknames you set are shown as you wrote them.
  - **Phone rooms look like a group chat:** just Chat, Private and the ••• menu (Users, chat settings, report). Tip moved to ☰ → **Send a tip**.
  - **Plainer words in your lists:** "Active · 37 in chat" instead of "Live · 37 watching", and "Busy" instead of private or group show.
- **Computer: two panes, like a desktop chat app.** On a wide window (1100 pixels or more), your Following and DMs list stays docked on the left, and rooms, conversations and settings open on the right. The person you're with is highlighted in the list, and one click takes you to someone else. With nothing open, the right side shows how many people are online and how many chats are unread. Switch it off in Settings → **Two panes on wide screens**.
  - **While a room's video is on**, the list shrinks to a slim strip of pictures so the video gets the space. Hover a picture for the name. The **⇤** button in the top bar makes the list slim (or full again) any time.
  - **▶ next to everyone online** opens their room with the video already showing. It asks first, like the Video button. Following → tap someone also offers **▶ Watch with video**, on phones too.
- **Video shows the whole picture.** When you scrolled the chat, the site shrank its player and cropped the sides, and the app kept that crop after making the video full size again, so you saw a narrow, cut-off picture with grey bars. The crop is removed now. The site's own control bar no longer covers the bottom of the picture either. On a computer the video keeps its 16:9 shape at the top of its side instead of sitting in a tall black box.
- **Hide it instantly:**
  - **One click (or tap) on the video** hides it, and the sound goes off with it. You stay in the room with the chat.
  - **Esc** does the same on a computer. **Esc twice quickly** jumps straight to the clock screen (Quick hide).
  - **Quick hide now turns the video and sound off for good.** Coming back from the clock no longer starts the video again. Showing it again always asks first.
  - When the video first shows, a short note says how to hide it.
  - The clock screen's date no longer overlaps the time on a computer.
- **Full screen video (computer and phone):** **⛶** in the top bar while the video is on. The video fills the screen. One click or tap anywhere (or Esc) closes it **and hides the video**, so you're straight back to chat only.
- **Computer: a proper wide-screen layout.**
  - **Rooms** sit in a centred column, so chat lines don't stretch across the whole screen.
  - **Video on:** the video fills the left side and the chat is a column on the right, like a desktop app, instead of the video squeezing the chat underneath.
  - **Conversations** (our DM screen) are centred too, with bubbles at a comfortable width.
  - **Home and Settings** are a little wider on big screens.
- **Computer room tabs in your theme:** the Users tab and the gear (chat settings) tab no longer look like the site. No more orange switches, tiny grey text or dark-blue dropdowns. Settings are grouped under small headings, and the gear tab has no stray message box.
- **Tabs and message bar match the phone:** "Chat", "Message", "Users" instead of capitals, a rounded message box and a rounded **Send** button. Links in chat use your theme colour.
- The site's page no longer shows through at the sides of the screen.

## 1.22
- **Typing no longer covers the screen (phones):** when the keyboard opened, the site pinned the chat list in a way that clashed with the app's layout, so the list grew into a big box over everything and the message bar jumped to the top. The chat, video and message bar now stay in place, and the message bar sits above the keyboard.
- **Staying logged in:** **Keep me signed in** on the Sign in card is now ticked by default, and if you untick it, that choice is remembered. Unticked, the login ends when the browser closes, which on phones happens all the time. The list loading no longer goes through the userscript manager unless the site's answer looks logged out, because those requests run outside the page and can change the site's cookies. Copy troubleshooting snapshot now includes a short log of login changes, with no names.
- **Phone rooms look like the app everywhere:** Private, Tokens, Bio, More Rooms and the ••• menu with Users, Satisfied, Report Room and Chat Settings use your theme, with or without video. No more white boxes, unreadable dark text or the site's orange. Pop-ups such as the emoticon and @mention lists match too.
- **The site's side menu and phone header** use your theme on pages the app doesn't redesign, with the logo, site theme switch, footer links and copyright line removed.
- **GIFs:** a GIF link in a chat or room shows as a small **GIF · tap to show** button instead of the long address. Tapping it asks first, then shows the GIF. Links that can't be shown directly, such as Tenor pages, open in a new tab. The DMs list says "GIF" too.
- **Narrow phones with video on:** the top bar has room for the name. 🔊 is icon only, and 🎧 returns when you hide the video.

## 1.21.3
- **Automatic updates:** installed from the public link, Tampermonkey and Violentmonkey keep the script up to date by themselves.
- The snapshot option in ☰ → About is now called **Copy troubleshooting snapshot**.

## 1.21.2
- **Show video fixed on phones:** hiding the video shrank the site's video box to nothing, and the site's player then resized itself to nothing too, so Show video changed the button but no video appeared. Now the chat simply covers the player while it's hidden, and when you show it the video gets its own space at the top.

## 1.21
- **Show video works again:** keeping the room silent paused the site's player, and the site then treated it as stopped, so Show video uncovered a dark, blurred box. Now the app starts the video when you choose it. If the site's player won't restart, the room quickly reloads once with video on, and the site starts it normally. Listen works the same way. If the browser blocks sound, the video plays silently and **🔊 Sound** appears in the top bar.

## 1.20
- **Sound always starts off too:** rooms open silent. That covers the video's sound, plus the site's other sounds (tip sounds and alerts played without a visible player, and Web Audio). Sound comes on only when you tap **Video** or **🎧 Listen** in that room.
- **Listen isn't remembered either:** tapping 🎧 Listen on someone opens their room with sound. Reopening or reloading a room later starts silent again.

## 1.19
- **Video always starts off:** **Watch** opens the room with the video off. Tap **Video** at the top to see it (it asks first). The app never remembers that a video was on, so reopening or reloading a room starts with it off again. (Settings → *Show video everywhere* still turns video on for every room, if you choose that.)
- **👥 Viewers:** a button in the room's top bar (and ☰ → Viewers) shows everyone in the room: broadcaster, moderators, fan club and tippers first, then everyone else, with search. Tap someone to message them, see their profile, or set a nickname. Anonymous viewers are counted but the site doesn't name them.
- **Phone rooms look right:** no empty video box while video is hidden, and the chat fills the screen down to a clean message bar with a round send button and a small Tip button. No black band at the bottom, no white line under the tabs. Tip-goal tables and the Private/Tokens tabs use your theme.

## 1.18
- **My collection:** a plain list in your theme showing who, what kind (photos or video), how long and when. No pictures, and titles stay hidden until you tap **Show titles**. Tabs for Photos & videos and Recorded shows, plus search. Tapping an item asks first, then opens it with pictures showing for that item only. Open it from Settings → **My collection**. To remove items, use the "open the normal page" link at the bottom (pictures stay hidden there).
- **18+ question:** now matches the real one. It's asked in our dialog even on top of the app's screens, and "I'm 18 or older" presses the site's own I AGREE button.
- **Page not found:** recognised from the real page (its tab title doesn't say 404).
- **Wrong password and logged out** both show the plain Sign in card. The error message appears inside it.
- Settings → **Plain pages** switches all of these off at once.

## 1.17
- **Covered from the first moment on every page:** every Chaturbate page now starts behind the app's own loading screen, and the redesigned version appears on top when it's ready. Pages that aren't redesigned (buying tokens, billing) are uncovered once they've fully loaded, so the site's grey skeleton never shows. (Set Tampermonkey's *Inject Mode* to *Instant* so the cover arrives as early as possible.)
- **Plain pages:** password reset, signed out and "page not found" use the same plain card as Sign in, with no site name. The 18+ question is asked in the app's own dialog, and your tap answers the site's real question.
- **Chat-bubble tab icon** instead of the site's logo. **Add to Home screen** saves it as **Chat** with the same icon. Both follow Settings → *Discreet tab title & icon*.
- **Hide in app switcher:** the screen goes blank the moment you leave (home button, recent apps, another tab), so the preview shows nothing. On by default, under Settings → Privacy.
- **Plain notifications:** an option for alerts that only say "New message" or "Someone is online", with no names.
- **📌 Pin chats:** keep chosen conversations at the top of DMs (⋯ → Pin chat).
- **Drafts:** unsent text stays in each chat, even after closing the app, and DMs shows "Draft" on that chat.
- **Search all chats:** type in the DMs search, then tap **Search all chats for "…"** to look through recent messages in every conversation. Tap a result to open that chat with the search already showing.
- **Sync between devices:** Settings → Backup & move → **Copy sync code** on one device, then **Paste & import** on the other. It moves nicknames, favourites, groups, notes, pinned and muted chats, notification picks, saved account names and settings. Passwords, your PIN and video settings are never included.

## 1.16
- **Discreet login page** (computer and phone): a plain **Sign in** card in your theme, with no site name, logo, header, pictures or Google button. The site's page and its grey skeleton never show; you see our skeleton while it loads.
  - It is the site's real login form, so "Keep me signed in", your browser's password manager, wrong-password messages and the robot check all work as before. The robot check pops up on top when the site asks for it.
  - Accounts you've used before show as chips: tap one to fill in the username. Switching accounts fills it in for you too. Passwords are never saved by the app.
  - **Forgot password?** opens the site's normal reset page.
  - Switch it off in Settings → **Discreet login page**.

## 1.15
- **🎧 Listen (audio only):** the room's sound plays and the video stays hidden.
  - **Where:** tap someone in Following → 🎧 Listen, use the 🎧 button in a room's top bar, or ☰ → Listen to their room from a conversation.
  - **Same rules as Watch:** for that room only, so leaving stops the sound. Switching to Show video turns Listen off.
  - **If the browser blocks sound:** tap **🔊 Sound** in the top bar.
  - **Lock screen:** shows only "Chat".
  - **Data:** the video still downloads in the background (Chaturbate only offers a combined stream), so it uses about the same data as Watch.
- On narrow phones the room's top bar uses shorter buttons (‹ and Video), so the name fits.

## 1.14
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

## 1.13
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

## 1.12
- **Back after opening a room or DM** from our screens shows Following/DMs instantly, with no page load. The inbox can no longer trap the Back button.
- **Copy troubleshooting snapshot** (☰ → About): copies the page's layout and the app's state, with no messages, usernames or pictures, to include when reporting a problem. It also shows whether the script started before or after the page appeared (the cause of any skeleton flash).
- **DM screen:**
  - stays where you scrolled while new messages arrive
  - checks for messages faster when the chat is active and slower when quiet (saves battery)
  - each conversation keeps its own half-typed message
  - on phones the keyboard stays open after Send
  - sent messages never show twice
  - nothing can get stuck "Loading…" or "Sending…" (20-second limit)
- **Themes:** Light theme fixes, and better contrast for usernames in room chat on dark themes.

## 1.11
- **Our own DM screen:** conversations are drawn by the app (no Chaturbate DM, menus or buttons): day separators, your messages on the right, theirs on the left, times, "Photo (hidden)" and "Tip · N tokens" notes, a message box with Send (Enter sends on a computer). New messages appear within a few seconds. If a conversation can't load, Chaturbate's DM shows instead. Switch: Settings → **Our own DM screen**.
- **Themes, none in Chaturbate's orange:** Midnight (violet, default), Ocean, Graphite and Light. Settings → **Look**.
- **Room chat in our style**, with options to **hide pictures & GIFs in chat** (on by default), **hide app notices** (tip menus, goal boards, bots) and **hide tip and token buttons**.
- **Instant back:** ‹ Following and the back arrow in a conversation show our Following/DMs screen without loading a page, so Chaturbate's page never flashes. The inbox (/messages/ or ?messaging=) opens our DMs tab.
