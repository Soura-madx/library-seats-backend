const router = require('express').Router();
const mongoose = require('mongoose');
const Seat = require('../models/Seat');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const asyncHandler = require('../utils/asyncHandler');
const { authOwner } = require('../middleware/auth');
const { parseDateInput, startOfDayIST, addDays } = require('../utils/dates');
const { SHIFTS, getAvailableShifts, buildSeatView } = require('../utils/seatLogic');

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

// POST /api/students  -> assign student to a seat/shift (with conflict validation)
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { seat_id, name, phone, shift, fee_amount, join_date, expiry_date } = req.body;

    if (!mongoose.isValidObjectId(seat_id)) return bad(res, 'Valid seat_id required');
    if (!name || !String(name).trim()) return bad(res, 'Student name required');
    const p = cleanPhone(phone);
    if (p.length !== 10) return bad(res, 'WhatsApp phone must be 10 digits');
    if (!SHIFTS.includes(shift)) return bad(res, `Shift must be one of: ${SHIFTS.join(', ')}`);
    const fee = Number(fee_amount);
    if (!Number.isFinite(fee) || fee < 0) return bad(res, 'Valid fee_amount required');
    const join = parseDateInput(join_date);
    const expiry = parseDateInput(expiry_date);
    if (!join) return bad(res, 'Valid join_date required');
    if (!expiry) return bad(res, 'Valid expiry_date required');
    if (expiry <= join) return bad(res, 'expiry_date must be after join_date');

    const seat = await Seat.findOne({ _id: seat_id, library_id: req.libraryId });
    if (!seat) return res.status(404).json({ message: 'Seat not found' });

    // App-level conflict check (friendly message) ...
    const active = await Student.find({
      library_id: req.libraryId,
      seat_id: seat._id,
      status: 'active',
    }).lean();
    const available = getAvailableShifts(active);
    if (!available.includes(shift)) {
      return res.status(409).json({
        message:
          available.length === 0
            ? `Seat ${seat.seat_number} is fully occupied`
            : `${shift} is not available on seat ${seat.seat_number}. Available: ${available.join(', ')}`,
        available_shifts: available,
      });
    }

    // ... and DB-level unique partial index guarantees no race-condition double booking.
    const student = await Student.create({
      library_id: req.libraryId,
      seat_id: seat._id,
      seat_number: seat.seat_number,
      name: String(name).trim(),
      phone: p,
      shift,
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

// PUT /api/students/:id -> edit details (name, phone, fee_amount, expiry_date)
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

// POST /api/students/:id/renew  { amount? }  -> +30 days and log payment
// If the membership is already expired, the 30 days are counted from today,
// otherwise from the current expiry date.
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

    let amount = student.fee_amount;
    if (req.body.amount !== undefined && req.body.amount !== '') {
      amount = Number(req.body.amount);
      if (!Number.isFinite(amount) || amount < 0) return bad(res, 'Invalid amount');
    }

    const today = startOfDayIST();
    const previous = student.expiry_date;
    const base = startOfDayIST(previous) > today ? startOfDayIST(previous) : today;
    student.expiry_date = addDays(base, 30);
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

// POST /api/students/:id/vacate -> frees the seat/shift immediately
router.post(
  '/:id/vacate',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Invalid id');
    const student = await Student.findOneAndUpdate(
      { _id: req.params.id, library_id: req.libraryId, status: 'active' },
      { status: 'vacated', vacated_at: new Date() },
      { new: true }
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