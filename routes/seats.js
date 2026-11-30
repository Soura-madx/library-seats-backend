const router = require('express').Router();
const mongoose = require('mongoose');
const Seat = require('../models/Seat');
const Student = require('../models/Student');
const asyncHandler = require('../utils/asyncHandler');
const { authOwner } = require('../middleware/auth');
const { startOfDayIST, addDays } = require('../utils/dates');
const { buildSeatView } = require('../utils/seatLogic');

router.use(authOwner);

// GET /api/seats/summary  -> top bar metrics
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const library_id = req.libraryId;
    const today = startOfDayIST();
    const soonEnd = addDays(today, 4); // today + 3 days inclusive

    const [total_seats, active_students, expiring_soon, expired, due_today, seats, active] =
      await Promise.all([
        Seat.countDocuments({ library_id }),
        Student.countDocuments({ library_id, status: 'active' }),
        Student.countDocuments({ library_id, status: 'active', expiry_date: { $gte: today, $lt: soonEnd } }),
        Student.countDocuments({ library_id, status: 'active', expiry_date: { $lt: today } }),
        Student.countDocuments({ library_id, status: 'active', expiry_date: { $gte: today, $lt: addDays(today, 1) } }),
        Seat.find({ library_id }).select('_id').lean(),
        Student.find({ library_id, status: 'active' }).select('seat_id shift').lean(),
      ]);

    const bySeat = new Map();
    active.forEach((s) => {
      const k = String(s.seat_id);
      if (!bySeat.has(k)) bySeat.set(k, []);
      bySeat.get(k).push(s);
    });
    const { getAvailableShifts } = require('../utils/seatLogic');
    const available_seats = seats.filter(
      (s) => getAvailableShifts(bySeat.get(String(s._id)) || []).length > 0
    ).length;

    res.json({
      total_seats,
      active_students,
      expiring_soon, // expiring within next 3 days (includes today)
      due_today,
      expired,
      expiring_or_due: expiring_soon,
      available_seats,
    });
  })
);

// GET /api/seats?filter=all|available|expiring|expired
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const library_id = req.libraryId;
    const filter = req.query.filter || 'all';

    const [seats, students] = await Promise.all([
      Seat.find({ library_id }).sort({ seat_number: 1 }).lean(),
      Student.find({ library_id, status: 'active' }).lean(),
    ]);

    const bySeat = new Map();
    students.forEach((s) => {
      const k = String(s.seat_id);
      if (!bySeat.has(k)) bySeat.set(k, []);
      bySeat.get(k).push(s);
    });

    let views = seats.map((seat) => buildSeatView(seat, bySeat.get(String(seat._id)) || []));

    if (filter === 'available') views = views.filter((v) => v.available_shifts.length > 0);
    else if (filter === 'expiring') views = views.filter((v) => v.has_expiring);
    else if (filter === 'expired') views = views.filter((v) => v.has_expired);

    res.json({ seats: views });
  })
);

// GET /api/seats/:id  -> single seat (for the modal)
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid id' });
    const seat = await Seat.findOne({ _id: req.params.id, library_id: req.libraryId }).lean();
    if (!seat) return res.status(404).json({ message: 'Seat not found' });
    const students = await Student.find({
      library_id: req.libraryId,
      seat_id: seat._id,
      status: 'active',
    }).lean();
    res.json({ seat: buildSeatView(seat, students) });
  })
);

module.exports = router;