require('dotenv').config();
const mongoose = require('mongoose');
const Student = require('./models/Student');
const { LEGACY_SLOTS, slotKeysFor } = require('./utils/seatLogic');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const docs = await Student.collection.find({ start_hour: { $exists: false } }).toArray();
  let n = 0;
  for (const s of docs) {
    const l = LEGACY_SLOTS[s.shift] || LEGACY_SLOTS['Full Day'];
    await Student.collection.updateOne(
      { _id: s._id },
      {
        $set: {
          start_hour: l.start,
          duration_hours: l.duration,
          plan_months: 1,
          discount_percent: 0,
          discount_flat: 0,
          slot_keys: slotKeysFor(l.start, l.duration),
        },
      }
    );
    n++;
  }
  console.log(`Migrated ${n} students`);
  process.exit(0);
})();