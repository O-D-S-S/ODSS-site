// The ODSS task pane in Excel. The layout, wallet, vault and payment code is the Google Sheets sidebar's
// (site/src/sidebar); only the calls that read and write the sheet are different (sheet.ts).
declare global {
  interface Window { odssHistory: Pick<History, "pushState" | "replaceState"> }
}

const stop = (text: string) => {
  document.getElementById("app")!.textContent = text;
};

if (typeof Office === "undefined") {
  stop("Could not load Microsoft's Office library. Check your connection, then reopen ODSS.");
} else {
  const { host } = await Office.onReady();
  Object.assign(history, window.odssHistory);
  if (host !== Office.HostType.Excel) stop("ODSS runs inside Excel. See microsoft/README.md for how to add it.");
  else if (!Office.context.requirements.isSetSupported("ExcelApi", "1.9")) stop("This version of Excel is too old for ODSS. Use Excel on the web or update Excel.");
  else {
    await Promise.all([import("./pane.css"), import("../../src/sidebar/main.ts")]).catch((err: unknown) => {
      console.error(err);
      stop("Could not load ODSS. Check your connection, then reopen it.");
    });
  }
}

export {};
