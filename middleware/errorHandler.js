module.exports = (err, req, res, next) => {
  if (err.code === 11000) {
    const keys = Object.keys(err.keyPattern || {});
    if (keys.includes('slot_keys')) {
      return res.status(409).json({
        message: 'This seat/shift was just booked. Please refresh and try again.',
      });
    }
    if (keys.includes('phone')) return res.status(409).json({ message: 'Phone number already registered' });
    if (keys.includes('email')) return res.status(409).json({ message: 'Email already registered' });
    return res.status(409).json({ message: 'Duplicate entry' });
  }
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map((e) => e.message).join(', ');
    return res.status(400).json({ message });
  }
  if (err.name === 'CastError') return res.status(400).json({ message: 'Invalid id' });

  console.error(err);
  res.status(err.status || 500).json({ message: err.message || 'Server error' });
};