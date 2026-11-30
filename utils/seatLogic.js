const { getStatus } = require('./dates');

const SHIFTS = ['Full Day', 'Morning', 'Evening'];

// Which half-slots each shift occupies. Full Day takes both.
const SLOT_MAP = {
  'Full Day': ['M', 'E'],
  Morning: ['M'],
  Evening: ['E'],
};

// Rules:
// Full Day active            -> nothing else available
// Morning active             -> only Evening available
// Evening active             -> only Morning available
// Morning + Evening active   -> seat fully occupied
function getAvailableShifts(activeStudents) {
  const taken = new Set();
  activeStudents.forEach((s) => (SLOT_MAP[s.shift] || []).forEach((k) => taken.add(k)));
  const available = [];
  if (!taken.has('M') && !taken.has('E')) available.push('Full Day');
  if (!taken.has('M')) available.push('Morning');
  if (!taken.has('E')) available.push('Evening');
  return available;
}

function decorateStudent(s) {
  if (!s) return null;
  return {
    _id: s._id,
    seat_id: s.seat_id,
    seat_number: s.seat_number,
    name: s.name,
    phone: s.phone,
    shift: s.shift,
    fee_amount: s.fee_amount,
    join_date: s.join_date,
    expiry_date: s.expiry_date,
    status: s.status,
    ...getStatus(s.expiry_date), // adds: status overwritten? no -> see below
  };
}

// NOTE: student.status is 'active'|'vacated' (DB), color status is `color_status`.
function decorate(s) {
  if (!s) return null;
  const { status: colorStatus, days_left } = getStatus(s.expiry_date);
  return {
    _id: s._id,
    seat_id: s.seat_id,
    seat_number: s.seat_number,
    name: s.name,
    phone: s.phone,
    shift: s.shift,
    fee_amount: s.fee_amount,
    join_date: s.join_date,
    expiry_date: s.expiry_date,
    status: s.status,
    color_status: colorStatus, // 'active' (green) | 'expiring' (yellow) | 'expired' (red)
    days_left,
  };
}

function buildSeatView(seat, activeStudents) {
  const full = activeStudents.find((s) => s.shift === 'Full Day');
  const morning = activeStudents.find((s) => s.shift === 'Morning');
  const evening = activeStudents.find((s) => s.shift === 'Evening');
  const available_shifts = getAvailableShifts(activeStudents);
  const occupants = [full, morning, evening].filter(Boolean).map(decorate);

  return {
    _id: seat._id,
    seat_number: seat.seat_number,
    full_day: decorate(full),
    morning: decorate(morning),
    evening: decorate(evening),
    available_shifts,
    is_fully_occupied: available_shifts.length === 0,
    is_empty: activeStudents.length === 0,
    has_expiring: occupants.some((o) => o.color_status === 'expiring'),
    has_expired: occupants.some((o) => o.color_status === 'expired'),
  };
}

module.exports = { SHIFTS, SLOT_MAP, getAvailableShifts, buildSeatView, decorate };