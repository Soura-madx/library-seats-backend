require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Admin = require('./models/Admin');

(async () => {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    console.error('ADMIN_EMAIL aur ADMIN_PASSWORD (min 8 chars) set karo');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  const exists = await Admin.findOne({ email: email.toLowerCase() });
  if (exists) {
    console.log('Admin already exists');
  } else {
    await Admin.create({
      name: 'Super Admin',
      email: email.toLowerCase(),
      password: await bcrypt.hash(password, 10),
    });
    console.log('Admin created:', email);
  }
  process.exit(0);
})();