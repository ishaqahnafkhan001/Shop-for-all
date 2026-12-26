const timezone = 'Asia/Dhaka';
const date = new Intl.DateTimeFormat('en-GB', { timeZone: timezone });

// Reporting intervals are half-open. The picker shows inclusive calendar days.
export function formatGrowthPeriod({ from, to }, now = new Date()) {
    const first = new Date(from);
    const last = new Date(+new Date(to) - 1);
    if (!(last >= first)) return 'Reporting dates unavailable';
    const end = date.format(last);
    const caveat = end === date.format(now) ? ' · Current-day totals are partial.' : '';
    return `${timezone} · ${date.format(first)} to ${end}${caveat}`;
}
