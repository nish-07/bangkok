# Trip Split

An offline Android expense splitter for the Bangkok–Pattaya trip. It has no server and no login, and nothing leaves your phones except the sync files you send each other.

## Get the APK (about 5 minutes, nothing to install)

1. Sign in at github.com and create a new repository called `trip-split`. Private is fine.
2. On the empty repo page, click **uploading an existing file**. Drag in **everything inside** this folder, including the `.github` folder, then click **Commit changes**.
   - If the `.github` folder didn't upload (some browsers skip hidden folders), click **Add file → Create new file** and name it `.github/workflows/build-apk.yml`. Paste in the contents of that file from this zip and commit.
3. Open the **Actions** tab. The "Build APK" run takes about 4 minutes. A green tick means it's ready.
4. On your phone, open the repo's **Releases → Trip Split (latest build)** page and tap **TripSplit.apk**. Allow "Install unknown apps" for your browser or WhatsApp when Android asks.
   - You can also forward the APK to your friends on WhatsApp.

Every time you change something and commit, GitHub rebuilds the APK and replaces the release.

## First use

1. **One person** creates the trip with all five names, then goes to **More → Send sync file** and sends it to the WhatsApp group.
2. Everyone else installs the app, taps **Join with sync file** (or opens the file from WhatsApp with Trip Split), and picks their name.
3. Each person goes to **Tracker → Add card or cash** and adds their forex card, cash baht or Indian card, then taps **Load** to record rupees converted to baht.

## Daily use

- **+** adds an expense. It splits equally among everyone by default. Tap names to remove people, use **Just the payer** for personal spends, or use **Exact** for custom amounts.
- **Home** shows who pays whom, using the fewest payments. Tap **Paid** when someone settles up in cash or UPI.
- **Tracker** shows each person's own spending by category, what they paid for the group, and what's left on each card.
- **Bank SMS** reads debit alerts from your bank or forex card (₹ or ฿) since the date you pick, and turns them into expenses with one tap. OTPs, credits and bill reminders are skipped.
- **Sync every evening**: everyone taps **Send sync file** in the group, and everyone opens the others' files. Records merge by ID and the newest edit wins, so importing the same file twice is harmless. Deletions sync too.

## Notes

- Amounts are stored in the currency you entered. ₹ expenses convert to ฿ at the rate saved on the expense when it was created, so changing the rate later doesn't change old splits.
- Data is saved in the app's private storage. Uninstalling the app deletes it, so send a sync file first.
- Logic tests: `node test/core.test.js`. These also run on every GitHub build.
