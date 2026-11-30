const router = require('express').Router();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Library = require('../models/Library');
const Seat = require('../models/Seat');
const Student = require('../models/Student');
const asyncHandler = require('../utils/asyncHandler');
const { authAdmin } = require('../middleware/auth');

router.use(authAdmin);

const cleanPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);

// POST /api/admin/libraries
router.post(
  '/libraries',
  asyncHandler(async (req, res) => {
    const { name, owner_name, phone, email, password, total_seats, upi_id } = req.body;

    if (!name || !owner_name || !phone || !password || total_seats === undefined) {
      return res.status(400).json({
        message: 'name, owner_name, phone, password and total_seats are required',
      });
    }
    const p = cleanPhone(phone);
    if (p.length !== 10) return res.status(400).json({ message: 'Phone must be 10 digits' });
    if (String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    const seats = Number(total_seats);
    if (!Number.isInteger(seats) || seats < 1 || seats > 1000) {
      return res.status(400).json({ message: 'total_seats must be an integer between 1 and 1000' });
    }

    const hashed = await bcrypt.hash(String(password), 10);
    const library = await Library.create({
      name: String(name).trim(),
      owner_name: String(owner_name).trim(),
      phone: p,
      email: email ? String(email).toLowerCase().trim() : undefined,
      password: hashed,
      total_seats: seats,
      upi_id: upi_id ? String(upi_id).trim() : '',
    });

    try {
      const docs = Array.from({ length: seats }, (_, i) => ({
        library_id: library._id,
        seat_number: i + 1,
      }));
      await Seat.insertMany(docs);
    } catch (err) {
      // rollback so we never keep a library without seats
      await Seat.deleteMany({ library_id: library._id });
      await Library.deleteOne({ _id: library._id });
      throw err;
    }

    const out = library.toObject();
    delete out.password;
    res.status(201).json({ library: out });
  })
);

// GET /api/admin/libraries
router.get(
  '/libraries',
  asyncHandler(async (req, res) => {
    const libraries = await Library.find().sort({ createdAt: -1 }).lean();
    const counts = await Student.aggregate([
      { $match: { status: 'active' } },
      { $group: { _id: '$library_id', count: { $sum: 1 } } },
    ]);
    const map = new Map(counts.map((c) => [String(c._id), c.count]));
    res.json({
      libraries: libraries.map((l) => ({ ...l, active_students: map.get(String(l._id)) || 0 })),
    });
  })
);

// PATCH /api/admin/libraries/:id/toggle  -> flips is_active
router.patch(
  '/libraries/:id/toggle',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid id' });
    const library = await Library.findById(req.params.id);
    if (!library) return res.status(404).json({ message: 'Library not found' });
    library.is_active = !library.is_active;
    await library.save();
    res.json({ _id: library._id, is_active: library.is_active });
  })
);

// PATCH /api/admin/libraries/:id/reset-password  { password }
router.patch(
  '/libraries/:id/reset-password',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid id' });
    const { password } = req.body;
    if (!password || String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    const library = await Library.findById(req.params.id);
    if (!library) return res.status(404).json({ message: 'Library not found' });
    library.password = await bcrypt.hash(String(password), 10);
    await library.save();
    res.json({ message: 'Password updated' });
  })
);

module.exports = router;
