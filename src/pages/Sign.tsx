// /sign was the old approval window; sidebars from before the change may still open it.
export default function Sign() {
  return (
    <>
      <h1>Approvals moved to the sidebar</h1>
      <p>
        ODSS no longer uses this window. You now connect your wallet and approve payments in the Google Sheets sidebar.
        If your sidebar opened this page, reload the sheet. If you installed ODSS from source, update <code>Code.js</code>{" "}
        and <code>Sidebar.html</code> as described in the <a href="/install">install guide</a>.
      </p>
    </>
  );
}
