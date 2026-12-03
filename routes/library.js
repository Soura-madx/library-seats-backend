const router = require('express').Router();
const Seat = require('../models/Seat');
const Student = require('../models/Student');
const asyncHandler = require('../utils/asyncHandler');
const { authOwner } = require('../middleware/auth');

router.use(authOwner);

const publicLibrary = (l) => ({
  _id: l._id,
  name: l.name,
  owner_name: l.owner_name,
  phone: l.phone,
  email: l.email,
  upi_id: l.upi_id,
  total_seats: l.total_seats,
  slot_plans: (l.slot_plans || []).map((p) => ({ hours: p.hours, monthly_fee: p.monthly_fee })),
   offers: (l.offers || []).map((o) => ({
    label: o.label,
    type: o.type || 'percent',
    value: o.value || o.percent || 0,
    hours: o.hours || 0,
    min_months: o.months || o.min_months || 1,
    new_only: !!o.new_only,
  })),
  registration_fee: l.registration_fee || 0,
  registration_discount: l.registration_discount || 0,
});

const bad = (res, message) => res.status(400).json({ message });

// GET /api/library
router.get('/', (req, res) => res.json({ library: publicLibrary(req.library) }));

// PUT /api/library
router.put(
  '/',
  asyncHandler(async (req, res) => {
    const library = req.library;
    const { name, upi_id, total_seats, slot_plans, offers, registration_fee, registration_discount } = req.body;

    if (name !== undefined) {
      if (!String(name).trim()) return bad(res, 'Library name cannot be empty');
      library.name = String(name).trim();
    }
    if (upi_id !== undefined) library.upi_id = String(upi_id).trim();

    if (registration_fee !== undefined) {
      const v = Number(registration_fee);
      if (!Number.isFinite(v) || v < 0) return bad(res, 'Invalid registration fee');
      library.registration_fee = v;
    }
    if (registration_discount !== undefined) {
      const v = Number(registration_discount);
      if (!Number.isFinite(v) || v < 0) return bad(res, 'Invalid registration discount');
      library.registration_discount = v;
    }

    if (slot_plans !== undefined) {
      if (!Array.isArray(slot_plans) || slot_plans.length === 0 || slot_plans.length > 12) {
        return bad(res, 'Kam se kam 1 aur zyada se zyada 12 slot plans rakho');
      }
      const seen = new Set();
      const clean = [];
      for (const p of slot_plans) {
        const hours = Number(p.hours);
        const fee = Number(p.monthly_fee);
        if (!Number.isInteger(hours) || hours < 1 || hours > 24) return bad(res, 'Plan hours 1 se 24 ke beech hone chahiye');
        if (!Number.isFinite(fee) || fee < 0) return bad(res, 'Plan ki fee galat hai');
        if (seen.has(hours)) return bad(res, `${hours} hours ka plan do baar hai`);
        seen.add(hours);
        clean.push({ hours, monthly_fee: fee });
      }
      library.slot_plans = clean.sort((a, b) => a.hours - b.hours);
    }

        if (offers !== undefined) {
      if (!Array.isArray(offers) || offers.length > 20) return bad(res, 'Zyada se zyada 20 offers');
      const clean = [];
      for (const o of offers) {
        const label = String(o.label || '').trim().slice(0, 40);
        const type = o.type;
        const value = Number(o.value);
        const hours = Number(o.hours || 0);
        const min_months = Number(o.min_months || 1);
        if (!label) return bad(res, 'Har offer ka naam likho');
        if (!['percent', 'flat', 'fixed'].includes(type)) return bad(res, 'Offer type galat hai');
        if (!Number.isFinite(value) || value < 0 || (type === 'percent' && value > 100)) {
          return bad(res, `"${label}" ki value galat hai`);
        }
        if (!Number.isInteger(hours) || hours < 0 || hours > 24) return bad(res, 'Offer ke ghante galat hain (0 = sab plans)');
        if (!Number.isInteger(min_months) || min_months < 1 || min_months > 36) return bad(res, 'Offer ke mahine 1 se 36 ke beech hone chahiye');
        clean.push({ label, type, value, hours, min_months, new_only: !!o.new_only });
      }
      library.offers = clean;
    }

    if (total_seats !== undefined) {
      const n = Number(total_seats);
      if (!Number.isInteger(n) || n < 1 || n > 1000) {
        return bad(res, 'total_seats must be an integer between 1 and 1000');
      }

      const last = await Seat.findOne({ library_id: library._id }).sort({ seat_number: -1 }).lean();
      const current = last ? last.seat_number : 0;

      if (n > current) {
        const docs = [];
        for (let i = current + 1; i <= n; i++) docs.push({ library_id: library._id, seat_number: i });
        await Seat.insertMany(docs);
      } else if (n < current) {
        const blockers = await Student.find({
          library_id: library._id,
          status: 'active',
          seat_number: { $gt: n },
        })
          .select('seat_number')
          .lean();
        if (blockers.length) {
          const nums = [...new Set(blockers.map((b) => b.seat_number))].sort((a, b) => a - b);
          return res.status(409).json({
            message: `Cannot reduce seats. Vacate students from seat(s) ${nums.join(', ')} first.`,
            blocking_seats: nums,
          });
        }
        await Seat.deleteMany({ library_id: library._id, seat_number: { $gt: n } });
      }
      library.total_seats = n;
    }

    await library.save();
    res.json({ library: publicLibrary(library) });
  })
);

module.exports = router;