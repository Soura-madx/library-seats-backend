const router = require('express').Router();
const Payment = require('../models/Payment');
const asyncHandler = require('../utils/asyncHandler');
const { authOwner } = require('../middleware/auth');

router.use(authOwner);

// GET /api/payments?limit=50
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const payments = await Payment.find({ library_id: req.libraryId })
      .sort({ paid_on: -1 })
      .limit(limit)
      .lean();
    res.json({ payments });
  })
);

// GET /api/payments/report?month=YYYY-MM  (IST month)
router.get(
  '/report',
  asyncHandler(async (req, res) => {
    const month = String(req.query.month || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({ message: 'month must be YYYY-MM' });
    }
    const [y, m] = month.split('-').map(Number);
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    const start = new Date(`${month}-01T00:00:00+05:30`);
    const end = new Date(`${ny}-${String(nm).padStart(2, '0')}-01T00:00:00+05:30`);

    const payments = await Payment.find({
      library_id: req.libraryId,
      paid_on: { $gte: start, $lt: end },
    })
      .sort({ paid_on: -1 })
      .lean();

    let total = 0;
    let admission_total = 0;
    let renewal_total = 0;
    let admission_count = 0;
    let renewal_count = 0;
        payments.forEach((p) => {
      total += p.amount;
      if (p.type === 'admission') {
        admission_total += p.amount;
        admission_count++;
      } else if (p.type === 'renewal') {
        renewal_total += p.amount;
        renewal_count++;
      }
    });

    res.json({
      month,
      total,
      count: payments.length,
      admission_total,
      admission_count,
      renewal_total,
      renewal_count,
      payments,
    });
  })
);

module.exports = router;