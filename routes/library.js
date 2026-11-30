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
});

// GET /api/library
router.get('/', (req, res) => res.json({ library: publicLibrary(req.library) }));

// PUT /api/library  { name?, upi_id?, total_seats? }
router.put(
  '/',
  asyncHandler(async (req, res) => {
    const library = req.library;
    const { name, upi_id, total_seats } = req.body;

    if (name !== undefined) {
      if (!String(name).trim()) return res.status(400).json({ message: 'Library name cannot be empty' });
      library.name = String(name).trim();
    }
    if (upi_id !== undefined) library.upi_id = String(upi_id).trim();

    if (total_seats !== undefined) {
      const n = Number(total_seats);
      if (!Number.isInteger(n) || n < 1 || n > 1000) {
        return res.status(400).json({ message: 'total_seats must be an integer between 1 and 1000' });
      }

      const last = await Seat.findOne({ library_id: library._id }).sort({ seat_number: -1 }).lean();
      const current = last ? last.seat_number : 0;

      if (n > current) {
        const docs = [];
        for (let i = current + 1; i <= n; i++) docs.push({ library_id: library._id, seat_number: i });
        await Seat.insertMany(docs);
      } else if (n < current) {
        // Can't remove seats that still have active students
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