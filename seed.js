require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Admin = require('./models/Admin');
const Library = require('./models/Library');
const Seat = require('./models/Seat');
const Student = require('./models/Student');
const Payment = require('./models/Payment');
const { startOfDayIST, addDays } = require('./utils/dates');

const SEED_PHONE = '9000000001';

// [seat_number, shift, student name, days_left]
// days_left: >3 green, 0..3 yellow, negative = red (expired)
const PLAN = [
  // Full Day (seats 1-6)
  [1, 'Full Day', 'Rahul Sharma', 20],
  [2, 'Full Day', 'Priya Verma', 15],
  [3, 'Full Day', 'Amit Patel', 2],
  [4, 'Full Day', 'Neha Singh', 0],
  [5, 'Full Day', 'Vikas Yadav', -5],
  [6, 'Full Day', 'Pooja Gupta', -12],

  // Sirf Morning (seats 7-12)
  [7, 'Morning', 'Rohit Jain', 25],
  [8, 'Morning', 'Sneha Joshi', 10],
  [9, 'Morning', 'Karan Mehta', 3],
  [10, 'Morning', 'Anjali Rao', 1],
  [11, 'Morning', 'Deepak Kumar', -3],
  [12, 'Morning', 'Ritu Sahu', -8],

  // Sirf Evening (seats 13-18)
  [13, 'Evening', 'Manish Tiwari', 22],
  [14, 'Evening', 'Kavita Mishra', 12],
  [15, 'Evening', 'Sachin Dubey', 2],
  [16, 'Evening', 'Divya Chouhan', 0],
  [17, 'Evening', 'Arjun Thakur', -2],
  [18, 'Evening', 'Meena Patil', -15],

  // Morning + Evening dono (seats 19-24)
  [19, 'Morning', 'Harsh Agrawal', 18],
  [19, 'Evening', 'Isha Soni', 9],
  [20, 'Morning', 'Nikhil Pandey', 2],
  [20, 'Evening', 'Swati Dixit', -4],
  [21, 'Morning', 'Gaurav Saxena', -6],
  [21, 'Evening', 'Komal Rathore', 14],
  [22, 'Morning', 'Yash Malviya', 7],
  [22, 'Evening', 'Tina Kushwaha', 1],
  [23, 'Morning', 'Ajay Solanki', -1],
  [23, 'Evening', 'Rekha Bhatt', -9],
  [24, 'Morning', 'Sunil Parmar', 28],
  [24, 'Evening', 'Payal Raghuwanshi', 5],
  // Seats 25-30 khaali (Available)
];

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected');

  // 1) Super Admin
  const adminEmail = 'admin@test.com';
  if (await Admin.findOne({ email: adminEmail })) {
    console.log('Admin already exists (skip)');
  } else {
    await Admin.create({
      name: 'Super Admin',
      email: adminEmail,
      password: await bcrypt.hash('admin123', 10),
    });
    console.log('Admin created');
  }

  // 2) Purani seed library (agar hai) saaf karo, sirf isi phone ki
  const old = await Library.findOne({ phone: SEED_PHONE });
  if (old) {
    await Promise.all([
      Payment.deleteMany({ library_id: old._id }),
      Student.deleteMany({ library_id: old._id }),
      Seat.deleteMany({ library_id: old._id }),
    ]);
    await Library.deleteOne({ _id: old._id });
    console.log('Old seed library removed');
  }

  // 3) Library + 30 seats
  const library = await Library.create({
    name: 'Demo Self Study Library',
    owner_name: 'Demo Owner',
    phone: SEED_PHONE,
    password: await bcrypt.hash('seed123', 10),
    total_seats: 30,
    upi_id: 'demolibrary@upi',
  });

  await Seat.insertMany(
    Array.from({ length: 30 }, (_, i) => ({ library_id: library._id, seat_number: i + 1 }))
  );
  const seats = await Seat.find({ library_id: library._id }).lean();
  const seatByNumber = new Map(seats.map((s) => [s.seat_number, s]));

  // 4) Students + payments
  const today = startOfDayIST();
  let i = 0;
  for (const [seatNo, shift, name, daysLeft] of PLAN) {
    const seat = seatByNumber.get(seatNo);
    const expiry = addDays(today, daysLeft);
    const join = addDays(expiry, -30);
    const fee = shift === 'Full Day' ? 1000 : 600;

    const student = await Student.create({
      library_id: library._id,
      seat_id: seat._id,
      seat_number: seatNo,
      name,
      phone: String(9800000000 + ++i),
      shift,
      fee_amount: fee,
      join_date: join,
      expiry_date: expiry,
    });

    await Payment.create({
      library_id: library._id,
      student_id: student._id,
      seat_id: seat._id,
      seat_number: seatNo,
      student_name: name,
      amount: fee,
      type: 'admission',
      paid_on: join,
      new_expiry: expiry,
    });
  }

  console.log(`\nDone: 30 seats, ${PLAN.length} students\n`);
  console.log('Super Admin : /admin/login  ->  admin@test.com / admin123');
  console.log(`Library Owner: /login        ->  ${SEED_PHONE} / seed123`);
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});