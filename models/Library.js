const mongoose = require('mongoose');

const planSchema = new mongoose.Schema(
  { hours: { type: Number, required: true, min: 1, max: 24 }, monthly_fee: { type: Number, default: 0, min: 0 } },
  { _id: false }
);

const offerSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, default: '' },
    type: { type: String, enum: ['percent', 'flat', 'fixed'], default: 'percent' },
    value: { type: Number, default: 0, min: 0 },
    hours: { type: Number, default: 0, min: 0, max: 24 }, // 0 = sab plans
    min_months: { type: Number, default: 1, min: 1 },
    new_only: { type: Boolean, default: false },
    // purane fields (sirf compatibility ke liye)
    months: { type: Number },
    percent: { type: Number },
  },
  { _id: false }
);

const librarySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    owner_name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, trim: true },
    email: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    password: { type: String, required: true, select: false },
    total_seats: { type: Number, required: true, min: 1, max: 1000 },
    upi_id: { type: String, trim: true, default: '' },
    is_active: { type: Boolean, default: true },
    slot_plans: {
      type: [planSchema],
      default: () => [4, 6, 12, 24].map((hours) => ({ hours, monthly_fee: 0 })),
    },
    offers: { type: [offerSchema], default: [] },
    registration_fee: { type: Number, default: 0, min: 0 },
    registration_discount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Library', librarySchema);