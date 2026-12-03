const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    library_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Library', required: true, index: true },
    student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    seat_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Seat', required: true },
    seat_number: { type: Number, required: true },
    student_name: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
        type: { type: String, enum: ['admission', 'renewal', 'shift_change'], required: true },
    paid_on: { type: Date, default: Date.now },
    previous_expiry: { type: Date },
    new_expiry: { type: Date, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Payment', paymentSchema);