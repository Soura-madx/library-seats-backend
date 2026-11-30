const mongoose = require('mongoose');

const librarySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    owner_name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, trim: true }, // 10 digits
    email: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    password: { type: String, required: true, select: false },
    total_seats: { type: Number, required: true, min: 1, max: 1000 },
    upi_id: { type: String, trim: true, default: '' },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Library', librarySchema);