# My Finance – personal finance web app

A phone- and PC-friendly web app (it installs like a normal app, with your photo as the icon). It saves its data to **your own Google Sheet**.

* **Phone:** add daily transactions (expense, income, fuel, card payment, chitty, loans, SIP…) in a few taps. Each one is written straight to the Google Sheet.
* **PC:** maintain the **Register**: accounts (KSA & India), cards, vehicles, fuel prices, chitty, crypto, SIP, deposits, people and subscriptions.
* **Automatic:** balances, card dues and statements, fuel litres and mileage, chitty status, investment value, alerts, and a dashboard with 14 charts.
* **Sync:** when you're offline, entries wait on the device and upload automatically when you're back online. The ⟳ button at the top syncs on demand.

```
Phone / PC (web app on GitHub Pages)  ⇄  Google Apps Script (small API)  ⇄  Google Sheet (your data)
```

---

## 1  Create the Google Sheet + API (≈5 minutes)

1. Go to <https://sheets.new> and name the sheet, e.g. **My Finance Data**.
2. **Extensions → Apps Script**. Delete the sample code and paste everything from `apps-script/Code.gs`. Click **Save** 💾.
3. In the function drop-down, choose **`setup`** and click **Run**. Allow access when Google asks (*Advanced → Go to project → Allow*).
   * This creates every tab (Accounts, Cards, Vehicles, …, Transactions).
   * Open **Execution log** and copy your **API KEY** (you can show it again any time by running `showApiKey`).
4. **Deploy → New deployment →** ⚙ **Web app**
   * *Execute as:* **Me**
   * *Who has access:* **Anyone** (the API key protects your data)
   * Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

> If you edit `Code.gs` later, go to **Deploy → Manage deployments → ✏️ → Version: New version**. The URL stays the same.

## 2  Put the app on GitHub Pages

1. On GitHub, create a new repository, e.g. `my-finance`.
2. Upload **all files in this folder** (`index.html`, `app.js`, `demo-data.js`, `sw.js`, `manifest.webmanifest`, `.nojekyll`, and all the `.png` / `.jpg` / `.ico` icon files – keep them at the top level, not in a folder; `apps-script/` is optional). Use **Add file → Upload files**, or git:
   ```bash
   git init && git add . && git commit -m "My Finance web app"
   git branch -M main
   git remote add origin https://github.com/<your-user>/my-finance.git
   git push -u origin main
   ```
3. **Settings → Pages →** Source: *Deploy from a branch* · Branch: `main` / `root` → **Save**.
   After a minute the app is live at `https://<your-user>.github.io/my-finance/`.

## 3  Connect & install

1. Open the app link → **Settings** → paste the **Web app URL** and the **API key** → **Connect & load my data**.
   (Until you connect, the app shows sample data so you can explore.)
2. Do the same on every device you use (phone, office PC, home PC). They all share one Google Sheet.
3. **Install it:**
   * **Android / Chrome / Edge:** menu ⋮ → **Install app** (or **Settings → Install app**)
   * **iPhone (Safari):** Share → **Add to Home Screen**
   * **Windows / Mac:** the install icon in Chrome's or Edge's address bar
   The icon is your photo. If you installed before uploading the icon files, remove the app and install it again.

## 4  Daily use

| Task | How |
|---|---|
| Expense | **＋** → Expense → amount → category → *From* (account/card) |
| Fuel | **＋** → Expense → category **Fuel** → *From* card/account → *For* the vehicle → **odometer** → amount. Litres = amount ÷ price on that date; mileage is worked out when you record the next fill. |
| Car service / repair / wash | Expense → `Vehicle – …` category → *For* the vehicle → odometer |
| Salary / income | Income → category → *To* account |
| Pay a card bill | **Card Payment** → *From* bank → *To* card |
| SAR → INR transfer | Transfer → *From* SAR account → *To* INR account → amount in SAR (+ the INR that actually arrived) |
| SIP / crypto / FD / gold | **Investment** → *To* the holding (+ units). Selling = **Redemption** |
| Chitty | **Chitty Paid** / **Chitty Received** |
| Loans | **Lent / Recovered** (money you give) · **Borrowed / Repaid** (money you take) |
| Subscription renewal | Expense → *Subscriptions & Memberships* → *For* the subscription |

**Register (best on a PC):** edit any table and press **Save**. Each *Short Name* (e.g. `ALR`, `SBI-NRE`, `CAMRY`) is what appears in the phone drop-downs. Opening balances, the vehicle **Base KM**, chitty instalments already paid, and units already held are the starting point. Every transaction after that updates them automatically.
**Investment Tracker:** add month-end prices / NAVs in *Register → Month-end Prices*.
**Excel:** *Settings → Move data* imports the *Personal Finance Manager v2* workbook (Register, Transactions, Settings, prices).

## Good to know

* **Privacy:** your financial data lives only in your Google Sheet and on your devices. The GitHub repo holds just the app code and your photo. A public repository makes the photo visible to anyone who finds it. Private repos can use GitHub Pages only on a paid plan.
* Keep the **API key** private. To change it, run `resetApiKey` in Apps Script and enter the new key on each device.
* You can also edit data directly in the Google Sheet (values are stored as plain text, dates as `yyyy-mm-dd`). Press ⟳ in the app afterwards.
* **Backup:** *Settings → Backup (JSON)*. Google Sheets also keeps its own version history.
* The exchange rate, alert windows and budgets are under *Register → Settings / Categories & Budgets*.
