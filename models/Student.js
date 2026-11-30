const mongoose = require('mongoose');
const { SLOT_MAP, SHIFTS } = require('../utils/seatLogic');

const studentSchema = new mongoose.Schema(
  {
    library_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Library', required: true, index: true },
    seat_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Seat', required: true },
    seat_number: { type: Number, required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true }, // 10 digits
    shift: { type: String, enum: SHIFTS, required: true },
    fee_amount: { type: Number, required: true, min: 0 },
    join_date: { type: Date, required: true },
    expiry_date: { type: Date, required: true },
    status: { type: String, enum: ['active', 'vacated'], default: 'active' },
    vacated_at: { type: Date },
    // Internal: slots this student occupies (Full Day => ['M','E']).
    slot_keys: { type: [String], default: [] },
  },
  { timestamps: true }
);

studentSchema.pre('validate', function () {
  this.slot_keys = SLOT_MAP[this.shift] || [];
});

// DB-level double-booking guard (race-condition safe):
// no two ACTIVE students can share the same (seat, slot). Full Day claims both M and E,
// so it automatically collides with any Morning/Evening student and vice-versa.
studentSchema.index(
  { seat_id: 1, slot_keys: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } }
);
studentSchema.index({ library_id: 1, status: 1, expiry_date: 1 });

module.exports = mongoose.model('Student', studentSchema);