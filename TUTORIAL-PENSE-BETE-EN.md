# Pense-Bête: a 5-minute quick-start tutorial

Pense-Bête is sormick Cloud's notebook for notes and tasks: calendar, folders, rich editor, attachments, reminders. **Everything is encrypted in your browser before being sent to YOUR WebDAV drives**: nobody else (not even the site's host) can read your notes.

It opens in two ways:
- from the desktop (the **Pense-Bête** app);
- on its own, as an independent app: `https://YOUR-NAME.github.io/sormick-cloud/Pense-Bete/` (installable on phone, tablet or PC: browser menu → "Install app").

## 1. First start (3 steps)

1. **Add 1 or 2 WebDAV drives.** For each: a name, the `https://…` address, the user and an **app password** (not your main password if your provider offers one). With 2 drives your notes are copied to both: if one goes down, the other takes over and the first catches up on its own when it returns.
   - Already set up in the desktop? In the desktop's Pense-Bête, open **Settings → Other devices**. Three ways to link another device, none of which needs you to retype anything:
     - **Save a link file (.PB)**: a small file that opens in no text editor. On the other device, open `/Pense-Bete/` → "Find my Pense-Bête" → **Load a .PB file**. The file is read without ever showing its content.
     - **Copy a link code** (`PB1.…`): text you can paste on the other device.
     - **Open Pense-Bête outside the desktop**: a button / URL that opens the stand-alone Pense-Bête in its own tab.
2. **Choose the folder** where the encrypted data will be stored ("Choose the folder on the drive…" button): a folder or sub-folder, on each drive.
3. **Create your Pense-Bête password** (distinct from the desktop's) and, if your device allows it, a **passkey** (fingerprint, face, security key) to sign back in with one gesture. **Write down the recovery key** shown at the end: without it and the password, nothing can be recovered.

## 2. How the link code / .PB file works

- It contains what the new device needs: your WebDAV drives (address, user, password), the relay (address + token) and the vault folder. It does **not** contain your Pense-Bête password or your notes.
- It is **encrypted** (AES-GCM, key derived from a passphrase with PBKDF2). The `.PB` file is in a binary format, unreadable in Notepad; the passphrase is asked when you load it (or an optional file password).
- When you load it, the content is used internally and **never displayed**: no code to copy or read. You still need your Pense-Bête password afterwards to open the vault.
- Without a file password, a `.PB` is unreadable to the eye but **not secret** (it carries a built-in key): treat it like a key, don't leave it lying around, and delete it after use. Add a file password for real protection.

## 3. "Access to the server": direct, relay or automatic

In each drive's card, the **Access to the server** setting lets you mix both worlds:

- **Automatic** (default): direct attempt, then via the relay if the server refuses browsers (CORS error).
- **Direct, no relay**: for a server that accepts browsers, for example **your own rclone** or a well-configured Nextcloud. Nothing goes through a third party, and if the drive is down it is never redirected to the relay.
- **Always via the relay**: for a provider that refuses browsers. You need a Cloudflare relay (see the main guide): address and token in Settings → Relay.

The relay can only reach public https addresses (not a server on your local network). It sees your WebDAV credentials while forwarding requests, but your files are already encrypted before they reach it.

## 4. The two clouds (drive status)

At the top, **one cloud per drive**: A (filled cloud, round badge) and B (outline cloud, square badge).

- **Green**: everything is saved on this drive.
- **Orange** (spinning icon): saving or syncing in progress (it turns orange as soon as you type).
- **Red** (alert icon): problem with this drive. Tap the cloud to read the message. Your data stays encrypted on the device and goes out as soon as the drive is back.

The desktop shows the same status for **all** its connected WebDAV drives, at the top right of the screen.

## 5. Day to day

- **New** (yellow + button): note, task, folder, or "From a template". Right-click (or long press) an item for all actions.
- **Calendar**: click a day to see its notes and tasks; "Today" gathers everything waiting for you (the list scrolls).
- **Search** (`/` key): words, "exact phrase", `-word` to exclude. The calendar button next to it filters by **day, week, month, year** or between two dates, by modification date, creation date, or the note's day / the task's due date. Quick entry: `meeting date:2026-11`.
- **Editor**: images, tables (paste from Excel or Word), code in many languages, diagrams, drawing, callouts, collapsible sections, columns, table of contents, footnotes, links between notes (`[[`), embedded site, voice dictation, Markdown mode. **Other writing systems**: right-to-left (Arabic, Hebrew, Persian) and left-to-right buttons; Chinese, Japanese, Korean, Hindi and other input methods work.
- **Excel-like calculations (for beginners)**: the **🧮 Calculation** button in the toolbar opens an assistant. A **search bar** lists every action (Add, Subtract, Multiply, Divide, Percentage, Total, Average, Count if…) and every function (SUM, COUNTIF, IF…). Click one: a **box** explains very simply what it is for and how to write it, with a worked example (`=5/2`, `=SUM(A1:A10)`, `=COUNTIF(A1:A20;"Paid")`) and a plain-words sentence. Outside a table it is a calculator; inside a table, fill the boxes (or click cells) and the result shows before you apply it. Errors are explained in plain words. You can also type `=…` directly in a cell (French or English function names).
- **Copy for another application** (right-click menu): text, images and tables are kept when you paste into Word, an e-mail, etc.
- **Export** (+ button → Export): you **tick exactly the notes and tasks** you want, and the formats (Word, PDF via print, HTML, text, Markdown…), plus Excel tables (.csv) and an **.ics calendar to import into Outlook, Google Calendar or Apple Calendar**. Careful: an export is no longer encrypted, keep it somewhere safe.

## 6. Protect and clean up

- **Locked folders = hidden folders** (right-click a folder → *Lock this folder*, or Settings → Locked folders): the folder becomes **invisible** (list, search, calendar) but Pense-Bête and the desktop keep using it normally (sync, backups, reminders). To see it again: **Show hidden folders** button and the password; they hide again after 10 minutes (or with the **Hide again** button). This is hiding inside the app (your data is encrypted anyway; other WebDAV software can see the folder). "Remove the lock" (permanent) is a separate action.
- **Sign-in**: on a trusted device, your password **or passkey** is enough, no need for "Find my Pense-Bête": a new tab, a reload or the standalone `/Pense-Bete/` page show the sign-in screen (password or passkey) directly as soon as the device already knows your Pense-Bête. If no passkey exists, type your password and the button under the field creates one. The **Open standalone Pense-Bête** button (next to "Create my Pense-Bête" in the desktop window) opens the `/Pense-Bete/` page.
- **Auto-lock**: Pense-Bête only locks itself after the inactivity time set in Settings, never while you are using it.
- **Trusted device** (Settings → Traces on this device): this device keeps an encrypted copy of your data and drives, so your password or passkey is enough. For a device that is yours alone; changing the option removes the trust and erases the local copy.
- **Red zone** (Settings): erase your entire Pense-Bête (drives + this device). It asks for your password **and** the link code (or .PB file) **and** typing "EFFACER". It cannot be undone.

## 7. Good to know (honestly)

- Forgotten password **and** lost recovery key = data permanently unreadable. That is the price of end-to-end encryption.
- A drive sees the number of files, their size, their dates and the path of the chosen folder, but never titles or content.
- Reminders only ring if the app is open.
- Voice dictation sends your voice to your browser's provider; your notes themselves stay encrypted.
- Passkeys need a compatible browser and device ("PRF" extension). Otherwise the password always works.
- The app cannot erase your browser's history or cache: on a shared computer, use "Lock" and a private session.
- The calendar is local (years 1900 to 2200): there is no subscription to external calendars.
- Formulas: the first row of the table counts as row 1; merged cells are only approximated.

## 8. Desktop profiles: same principle

To move your **desktop profiles** (accounts, with their drives, relay and tokens) to another device: *My account → Export all my profiles*.

- You get an **`.SPR` file** (binary, unreadable in Notepad) and a **`PR1.…` code** with a Copy button.
- On the other device, on the sign-in screen: **Import a profile** (`.SPR` file, loaded without showing its content) or **Import a profiles code**.
- Three protections: each profile stays encrypted by its password; the whole is encrypted by the **export password** (asked on import); the file can also have a **file password** (optional, recommended).
- Without a file password, the `.SPR` is unreadable to the eye but **not secret**: treat it like a key and delete it after use. Old `.json` exports can still be imported.

## 9. Changing WebDAV drive: getting your data back

Your notes are encrypted on **your** drive. To move to a **new drive**:
1. With your usual tool (the desktop file explorer, rclone, WinSCP…), copy the **`PenseBete`** data folder **and** the **`Pieces-jointes`** folder (images and attached files, at the drive root) to the new drive. Without `Pieces-jointes`, notes open but attachments are missing.
2. On the desktop, add the new WebDAV drive, then choose it in Pense-Bête (Settings → drives, or "Find my Pense-Bête" on a fresh device).
3. Pense-Bête reads the copied folder, asks for your password (or passkey) and **recovers everything automatically**. Nothing to retype: the encryption key lives in the folder itself, protected by your password.
Keep the old drive until you have checked that everything opens.
