const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const Library = require('../models/Library');
const Admin = require('../models/Admin');
const asyncHandler = require('../utils/asyncHandler');
const { signToken } = require('../middleware/auth');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { message: 'Too many login attempts. Try again later.' },
});

// POST /api/auth/login  (Library Owner) { identifier: phone|email, password }
router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
      return res.status(400).json({ message: 'Phone/Email and password required' });
    }
    const id = String(identifier).trim();
    const query = id.includes('@')
      ? { email: id.toLowerCase() }
      : { phone: id.replace(/\D/g, '').slice(-10) };

    const library = await Library.findOne(query).select('+password');
    if (!library || !(await bcrypt.compare(password, library.password))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    if (!library.is_active) {
      return res.status(403).json({ message: 'Your account is deactivated. Contact support.' });
    }

    res.json({
      token: signToken(library._id, 'owner'),
      library: {
        _id: library._id,
        name: library.name,
        owner_name: library.owner_name,
        phone: library.phone,
        email: library.email,
        upi_id: library.upi_id,
        total_seats: library.total_seats,
      },
    });
  })
);

// POST /api/auth/admin/login  { email, password }
router.post(
  '/admin/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email and password required' });

    const admin = await Admin.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
    if (!admin || !(await bcrypt.compare(password, admin.password))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    res.json({
      token: signToken(admin._id, 'admin'),
      admin: { _id: admin._id, name: admin.name, email: admin.email },
    });
  })
);

module.exports = router;