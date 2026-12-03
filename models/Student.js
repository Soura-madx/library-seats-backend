const mongoose = require('mongoose');
const { LEGACY_SLOTS, slotKeysFor } = require('../utils/seatLogic');

const studentSchema = new mongoose.Schema(
  {
    library_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Library', required: true, index: true },
    seat_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Seat', required: true },
    seat_number: { type: Number, required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    shift: { type: String, trim: true }, // sirf label (purana field)
    start_hour: { type: Number, required: true, min: 0, max: 23 },
    duration_hours: { type: Number, required: true, min: 1, max: 24 },
    plan_months: { type: Number, default: 1, min: 1 },
    discount_percent: { type: Number, default: 0, min: 0, max: 100 },
    discount_flat: { type: Number, default: 0, min: 0 },
        offer_label: { type: String, trim: true, default: '' },
    fee_amount: { type: Number, required: true, min: 0 },
    join_date: { type: Date, required: true },
    expiry_date: { type: Date, required: true },
    status: { type: String, enum: ['active', 'vacated'], default: 'active' },
    vacated_at: { type: Date },
    // Internal: jin ghanton par student baitha hai ('h0'..'h23')
    slot_keys: { type: [String], default: [] },
  },
  { timestamps: true }
);

studentSchema.pre('validate', function () {
  // Purane code/seed (sirf shift dete hain) ke liye
  if (!Number.isInteger(this.start_hour) || !Number.isInteger(this.duration_hours)) {
    const legacy = LEGACY_SLOTS[this.shift];
    if (legacy) {
      this.start_hour = legacy.start;
      this.duration_hours = legacy.duration;
    }
  }
  if (Number.isInteger(this.start_hour) && Number.isInteger(this.duration_hours)) {
    this.slot_keys = slotKeysFor(this.start_hour, this.duration_hours);
    if (!this.shift) {
      this.shift = this.duration_hours >= 24 ? 'Full Day' : `${this.duration_hours} Hours`;
    }
  }
});

// DB-level double-booking guard: ek seat ka ek ghanta do active students ko nahi mil sakta
studentSchema.index(
  { seat_id: 1, slot_keys: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } }
);
studentSchema.index({ library_id: 1, status: 1, expiry_date: 1 });

module.exports = mongoose.model('Student', studentSchema);