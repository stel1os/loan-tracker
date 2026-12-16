export default function Help({ onClose }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Help">
        <h2>How Loan Tracker works</h2>
        <h3>Dashboard</h3>
        <p>The app opens here. It shows what you owe across all loans, what is due this month, anything overdue, and how much interest your extra payments save. Click a loan to open its control center.</p>
        <h3>Monthly budget</h3>
        <p>Enter what Stelios and Rena each put in every month; the two add up to the monthly budget. Split it across loans with the sliders. For each loan, the part above its regular instalment builds up and is paid as an annual extra payment in the months you chose on that loan.</p>
        <h3>Extras in a lump month</h3>
        <p>In a month with an extra payment, enter any cash you have on hand. It is split across the loans the same way as the budget and added to what the budget built up. Press Fill in to set that month's extra payments, then mark each one paid when it leaves your account.</p>
        <h3>Payments</h3>
        <p>Every instalment and every extra payment is recorded on its own, with the date you paid it. Paying an extra amount early in a month does not mark that month's instalment as paid.</p>
        <h3>After an extra payment</h3>
        <p>Choose per loan whether an extra payment lowers your instalment and keeps the end date, or keeps the instalment and finishes sooner.</p>
        <h3>Paying off the rest early</h3>
        <p>If you switch this on, the app plans to pay off the remaining balance in one go once it falls below the amount you set.</p>
        <h3>Target</h3>
        <p>Each loan can have a target debt-free month. If you leave it empty, the target is the end of the fixed-rate period.</p>
        <h3>Yearly schedule and ΣΕΠΠΕ</h3>
        <p>The yearly schedule adds up each calendar year: instalments (split into interest and principal), extra payments and pay-offs, the total that leaves your account, and the balance at year end. The total row shows the ΣΕΠΠΕ: the yearly rate at which all those payments repay what was owed at the start, counting when each is paid. It includes interest and the Law 128/75 contribution only, since the app does not know your bank fees.</p>
        <h3>Backups</h3>
        <p>Your data is saved online as you work. Use Export to download a copy as a file, and Import to restore one. Import also accepts backup files from the old version of the app. Import replaces everything, so export first.</p>
        <div className="modal-actions"><span /><button className="btn primary" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
