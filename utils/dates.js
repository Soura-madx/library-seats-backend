// All day calculations are done in IST (India has no DST).
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDayIST(date = new Date()) {
  const shifted = new Date(new Date(date).getTime() + IST_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - IST_OFFSET_MS);
}

// Calendar months add karta hai (IST). 31 Jan + 1 month = 28/29 Feb
function addMonths(date, months) {
  const s = new Date(startOfDayIST(date).getTime() + IST_OFFSET_MS);
  const day = s.getUTCDate();
  s.setUTCDate(1);
  s.setUTCMonth(s.getUTCMonth() + months);
  const last = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 0)).getUTCDate();
  s.setUTCDate(Math.min(day, last));
  return new Date(s.getTime() - IST_OFFSET_MS);
}

// Accepts 'YYYY-MM-DD' or any ISO date string. Returns IST midnight Date or null.
function parseDateInput(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const d = new Date(`${value}T00:00:00+05:30`);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return startOfDayIST(d);
}

function addDays(date, days) {
  return new Date(startOfDayIST(date).getTime() + days * DAY_MS);
}

function daysLeft(expiry, now = new Date()) {
  return Math.round((startOfDayIST(expiry) - startOfDayIST(now)) / DAY_MS);
}

// expired: expiry < today | expiring: 0..3 days left | active: > 3 days
function getStatus(expiry, now = new Date()) {
  const d = daysLeft(expiry, now);
  if (d < 0) return { status: 'expired', days_left: d };
  if (d <= 3) return { status: 'expiring', days_left: d };
  return { status: 'active', days_left: d };
}

module.exports = { startOfDayIST, parseDateInput, addDays, addMonths, daysLeft, getStatus, DAY_MS };