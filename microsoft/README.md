# ODSS for Excel (testnet)

The Excel version of the Google Sheets add-on: highlight rows with **Name / Wallet address / Amount**, review them, and pay
in USDC on Stellar Testnet from your phone wallet. A wallet payment (up to 100 rows) takes one approval; a vault payment
takes one per 50 rows, up to 200.

## Try it in Excel on the web

You need Node 22.18 or newer. In PowerShell, from this folder (`site/microsoft`):

1. Install the packages. The add-in shares code with `site/`, the folder above, so both need theirs, and `site/.env` must hold `VITE_WC_PROJECT_ID`.

   ```powershell
   npm install; npm install --prefix ..
   ```

2. Create a certificate for `https://localhost`, once. Windows asks whether to trust it: this adds a developer certificate
   authority, valid for about a month, to your Windows account. `npx office-addin-dev-certs uninstall` removes it.

   ```powershell
   npm run certs
   ```

3. Start the add-in and leave the window open while you use it.

   ```powershell
   npm start
   ```

4. Open https://localhost:3000 in the same browser. It should say that ODSS runs inside Excel, with no certificate warning.
5. Open a workbook at https://excel.cloud.microsoft, choose **Home > Add-ins > More Add-ins** (or **More Settings**), then
   **My Add-ins > Upload My Add-in**, and pick `manifest.local.xml` from this folder.
6. Click **ODSS payroll (local)** on the Home tab.

If the pane stays blank, the browser may be blocking the page's access to this computer. Look for a "local network" permission
in the site settings, allow it and reload. The browser forgets an uploaded add-in when its site data is cleared; upload it again.

## Prepare the sheet

Put headers named `Name`, `Wallet address` and `Amount` in row 1, in any order. ODSS adds an `ODSS tx` column with a link for
each paid row, and skips rows marked there as paid.

## What is here

| Path | What |
|---|---|
| `manifest.xml` | Upload this to Excel for the live add-in. It points to `https://microsoft.odss.beaconmcu.space`. |
| `manifest.local.xml` | Upload this to Excel for `npm start`. It points to `https://localhost:3000`. |
| `src/sheet.ts` | Reads the highlighted rows and marks them paid: the Excel version of `apps-script/Code.js`. |
| `src/main.ts` | Starts Office, then the shared sidebar. |
| `src/pane.css` | Lays the sidebar out for Excel's pane: both cards next to each other above 500px, tighter below 270px, never stretched. Lists the pane widths Microsoft documents. |
| `vite.config.ts` | Builds the sidebar in `site/src/sidebar` with `src/sheet.ts` in place of the Google calls. |
| `scripts/` | Offline tests: `npm test`. |
| `vercel.json` | Settings for hosting the add-in as its own Vercel project. |

The layout, wallet, vault and payment code is imported from `site/src`, so a change there also changes this add-in.

Different from Google Sheets:

- The connected wallet is remembered in the browser, not in your account or the workbook.
- A protected sheet or a view-only workbook is refused at review, because ODSS could not mark the rows as paid.
- Dates in the amount column are refused. Excel stores them as plain numbers.
- Any hidden row is flagged, not only rows hidden by a filter.

## Letting other people use it

Give them `manifest.xml`. They upload it the same way as in step 5 and need nothing else: it opens the live add-in at
https://microsoft.odss.beaconmcu.space. It has its own Id, so you can have it and the local one in Excel together.

The live add-in is a second Vercel project from the same repository as the site. Its settings:

1. Set **Root Directory** to `microsoft` and keep **Include files outside the root directory** on: the build uses the site's code and packages.
2. Add `VITE_WC_PROJECT_ID` under **Settings > Environment Variables**.
3. If the list of allowed domains in the WalletConnect dashboard is not empty, add `https://microsoft.odss.beaconmcu.space`
   (and `https://localhost:3000` for `npm start`).

If the address changes, replace it in `manifest.xml` and `scripts/unit.test.ts`, then upload the manifest again.

The site's own Vercel project can't host it: its headers stop Microsoft from showing the page in a frame.
