require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Admin = require('./models/Admin');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const email = 'korisourabh783@gmail.com';
  const exists = await Admin.findOne({ email });
  if (exists) {
    console.log('Admin already exists');
  } else {
    await Admin.create({
      name: 'Super Admin',
      email,
      password: await bcrypt.hash('Sking@123', 10),
    });
    console.log('Admin created: admin@test.com / admin123');
  }
  process.exit(0);
})();