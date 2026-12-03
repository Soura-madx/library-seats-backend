const router = require('express').Router();
const mongoose = require('mongoose');
const Seat = require('../models/Seat');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const asyncHandler = require('../utils/asyncHandler');
const { authOwner } = require('../middleware/auth');
const { parseDateInput, startOfDayIST, addMonths } = require('../utils/dates');
const { LEGACY_SLOTS, findConflicts, buildSeatView, rangeLabel } = require('../utils/seatLogic');

router.use(authOwner);

const cleanPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const bad = (res, message) => res.status(400).json({ message });

async function seatViewById(seatId, library_id) {
  const seat = await Seat.findOne({ _id: seatId, library_id }).lean();
  if (!seat) return null;
  const active = await Student.find({ library_id, seat_id: seat._id, status: 'active' }).lean();
  return buildSeatView(seat, active);
}

// GET /api/students?status=active|vacated
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = { library_id: req.libraryId };
    if (['active', 'vacated'].includes(req.query.status)) q.status = req.query.status;
    const students = await Student.find(q).sort({ seat_number: 1, createdAt: -1 }).lean();
    res.json({ students });
  })
);

// POST /api/students -> student assign (time conflict check ke saath)
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { seat_id, name, phone, fee_amount, join_date, expiry_date } = req.body;

    if (!mongoose.isValidObjectId(seat_id)) return bad(res, 'Valid seat_id required');
    if (!name || !String(name).trim()) return bad(res, 'Student name required');
    const p = cleanPhone(phone);
    if (p.length !== 10) return bad(res, 'WhatsApp phone must be 10 digits');

    let start = req.body.start_hour;
    let duration = req.body.duration_hours;
    if ((duration === undefined || duration === null) && LEGACY_SLOTS[req.body.shift]) {
      start = LEGACY_SLOTS[req.body.shift].start;
      duration = LEGACY_SLOTS[req.body.shift].duration;
    }
    duration = Number(duration);
    if (!Number.isInteger(duration) || duration < 1 || duration > 24) return bad(res, 'duration_hours 1 se 24 ke beech hona chahiye');
    start = duration === 24 ? 0 : Number(start ?? 0);
    if (!Number.isInteger(start) || start < 0 || start > 23) return bad(res, 'start_hour 0 se 23 ke beech hona chahiye');

    const plan_months = Number(req.body.plan_months || 1);
    if (!Number.isInteger(plan_months) || plan_months < 1 || plan_months > 36) return bad(res, 'plan_months 1 se 36');
    const discount_percent = Number(req.body.discount_percent || 0);
    if (!Number.isFinite(discount_percent) || discount_percent < 0 || discount_percent > 100) return bad(res, 'discount_percent 0 se 100');
    const discount_flat = Number(req.body.discount_flat || 0);
    if (!Number.isFinite(discount_flat) || discount_flat < 0) return bad(res, 'Invalid discount_flat');

    const fee = Number(fee_amount);
    if (!Number.isFinite(fee) || fee < 0) return bad(res, 'Valid fee_amount required');
    const join = parseDateInput(join_date);
    const expiry = parseDateInput(expiry_date);
    if (!join) return bad(res, 'Valid join_date required');
    if (!expiry) return bad(res, 'Valid expiry_date required');
    if (expiry <= join) return bad(res, 'expiry_date must be after join_date');

    const seat = await Seat.findOne({ _id: seat_id, library_id: req.libraryId });
    if (!seat) return res.status(404).json({ message: 'Seat not found' });

    const active = await Student.find({
      library_id: req.libraryId,
      seat_id: seat._id,
      status: 'active',
    }).lean();

    const conflicts = findConflicts(active, start, duration);
    if (conflicts.length) {
      const list = conflicts
        .map((c) => `${c.name} (${rangeLabel(c.start_hour, c.duration_hours)})`)
        .join(', ');
      return res.status(409).json({
        message: `Seat ${seat.seat_number} par ye time pehle se booked hai: ${list}`,
      });
    }

    // DB ka unique partial index race-condition mein bhi double booking rokta hai
    const student = await Student.create({
      library_id: req.libraryId,
      seat_id: seat._id,
      seat_number: seat.seat_number,
      name: String(name).trim(),
      phone: p,
      start_hour: start,
      duration_hours: duration,
      plan_months,
      discount_percent,
      discount_flat,
            offer_label: String(req.body.offer_label || '').trim().slice(0, 40),
      fee_amount: fee,
      join_date: join,
      expiry_date: expiry,
    });

    await Payment.create({
      library_id: req.libraryId,
      student_id: student._id,
      seat_id: seat._id,
      seat_number: seat.seat_number,
      student_name: student.name,
      amount: fee,
      type: 'admission',
      paid_on: new Date(),
      new_expiry: expiry,
    });

    res.status(201).json({ student, seat: await seatViewById(seat._id, req.libraryId) });
  })
);

// PUT /api/students/:id -> name, phone, fee_amount, expiry_date
router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Invalid id');
    const student = await Student.findOne({
      _id: req.params.id,
      library_id: req.libraryId,
      status: 'active',
    });
    if (!student) return res.status(404).json({ message: 'Active student not found' });

    const { name, phone, fee_amount, expiry_date } = req.body;
    if (name !== undefined) {
      if (!String(name).trim()) return bad(res, 'Name cannot be empty');
      student.name = String(name).trim();
    }
    if (phone !== undefined) {
      const p = cleanPhone(phone);
      if (p.length !== 10) return bad(res, 'Phone must be 10 digits');
      student.phone = p;
    }
    if (fee_amount !== undefined) {
      const fee = Number(fee_amount);
      if (!Number.isFinite(fee) || fee < 0) return bad(res, 'Invalid fee_amount');
      student.fee_amount = fee;
    }
    if (expiry_date !== undefined) {
      const e = parseDateInput(expiry_date);
      if (!e || e <= student.join_date) return bad(res, 'Invalid expiry_date');
      student.expiry_date = e;
    }
    await student.save();
    res.json({ student, seat: await seatViewById(student.seat_id, req.libraryId) });
  })
);

// POST /api/students/:id/renew  { months?, amount? }
// Expired ho to aaj se months count hote hain, warna purani expiry se.
router.post(
  '/:id/renew',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Invalid id');
    const student = await Student.findOne({
      _id: req.params.id,
      library_id: req.libraryId,
      status: 'active',
    });
    if (!student) return res.status(404).json({ message: 'Active student not found' });

    const months = Number(req.body.months || 1);
    if (!Number.isInteger(months) || months < 1 || months > 36) return bad(res, 'months 1 se 36 ke beech hone chahiye');

    let amount = student.fee_amount;
    if (req.body.amount !== undefined && req.body.amount !== '') {
      amount = Number(req.body.amount);
      if (!Number.isFinite(amount) || amount < 0) return bad(res, 'Invalid amount');
    }

    const today = startOfDayIST();
    const previous = student.expiry_date;
    const base = startOfDayIST(previous) > today ? startOfDayIST(previous) : today;
    student.expiry_date = addMonths(base, months);
    student.plan_months = months;
    await student.save();

    const payment = await Payment.create({
      library_id: req.libraryId,
      student_id: student._id,
      seat_id: student.seat_id,
      seat_number: student.seat_number,
      student_name: student.name,
      amount,
      type: 'renewal',
      paid_on: new Date(),
      previous_expiry: previous,
      new_expiry: student.expiry_date,
    });

    res.json({ student, payment, seat: await seatViewById(student.seat_id, req.libraryId) });
  })
);

// POST /api/students/:id/change-shift  { start_hour, duration_hours, fee_amount?, extra_amount? }
router.post(
  '/:id/change-shift',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Invalid id');
    const student = await Student.findOne({
      _id: req.params.id,
      library_id: req.libraryId,
      status: 'active',
    });
    if (!student) return res.status(404).json({ message: 'Active student not found' });

    const duration = Number(req.body.duration_hours);
    if (!Number.isInteger(duration) || duration < 1 || duration > 24) return bad(res, 'duration_hours 1 se 24 ke beech hona chahiye');
    const start = duration === 24 ? 0 : Number(req.body.start_hour ?? 0);
    if (!Number.isInteger(start) || start < 0 || start > 23) return bad(res, 'start_hour 0 se 23 ke beech hona chahiye');

    // Is student ko chhodke baaki active students se overlap check
    const others = await Student.find({
      library_id: req.libraryId,
      seat_id: student.seat_id,
      status: 'active',
      _id: { $ne: student._id },
    }).lean();
    const conflicts = findConflicts(others, start, duration);
    if (conflicts.length) {
      const list = conflicts.map((c) => `${c.name} (${rangeLabel(c.start_hour, c.duration_hours)})`).join(', ');
      return res.status(409).json({
        message: `Seat ${student.seat_number} par ye time pehle se booked hai: ${list}`,
      });
    }

    if (req.body.fee_amount !== undefined && req.body.fee_amount !== '') {
      const fee = Number(req.body.fee_amount);
      if (!Number.isFinite(fee) || fee < 0) return bad(res, 'Invalid fee_amount');
      student.fee_amount = fee;
    }
    let extra = 0;
    if (req.body.extra_amount !== undefined && req.body.extra_amount !== '') {
      extra = Number(req.body.extra_amount);
      if (!Number.isFinite(extra) || extra < 0) return bad(res, 'Invalid extra_amount');
    }

    student.start_hour = start;
    student.duration_hours = duration;
    student.shift = duration >= 24 ? 'Full Day' : `${duration} Hours`;
    await student.save(); // slot_keys apne aap dobara bante hain

    if (extra > 0) {
      await Payment.create({
        library_id: req.libraryId,
        student_id: student._id,
        seat_id: student.seat_id,
        seat_number: student.seat_number,
        student_name: student.name,
        amount: extra,
        type: 'shift_change',
        paid_on: new Date(),
        previous_expiry: student.expiry_date,
        new_expiry: student.expiry_date,
      });
    }

    res.json({ student, seat: await seatViewById(student.seat_id, req.libraryId) });
  })
);

// POST /api/students/:id/vacate
router.post(
  '/:id/vacate',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Invalid id');
    const student = await Student.findOneAndUpdate(
      { _id: req.params.id, library_id: req.libraryId, status: 'active' },
      { status: 'vacated', vacated_at: new Date() },
      { returnDocument: 'after' }
    );
    if (!student) return res.status(404).json({ message: 'Active student not found' });
    res.json({ student, seat: await seatViewById(student.seat_id, req.libraryId) });
  })
);

// GET /api/students/:id/payments
router.get(
  '/:id/payments',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Invalid id');
    const payments = await Payment.find({
      library_id: req.libraryId,
      student_id: req.params.id,
    })
      .sort({ paid_on: -1 })
      .lean();
    res.json({ payments });
  })
);

module.exports = router;