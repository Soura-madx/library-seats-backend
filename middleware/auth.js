const jwt = require('jsonwebtoken');
const Library = require('../models/Library');
const Admin = require('../models/Admin');

const getToken = (req) => {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
};

const verify = (req) => {
  const token = getToken(req);
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
};

exports.authAdmin = async (req, res, next) => {
  try {
    const payload = verify(req);
    if (!payload) return res.status(401).json({ message: 'Unauthorized' });
    if (payload.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });
    const admin = await Admin.findById(payload.id);
    if (!admin) return res.status(401).json({ message: 'Unauthorized' });
    req.admin = admin;
    next();
  } catch (err) {
    next(err);
  }
};

// library_id is ALWAYS taken from the verified token, never from request body/query.
exports.authOwner = async (req, res, next) => {
  try {
    const payload = verify(req);
    if (!payload) return res.status(401).json({ message: 'Unauthorized' });
    if (payload.role !== 'owner') return res.status(403).json({ message: 'Forbidden' });
    const library = await Library.findById(payload.id);
    if (!library) return res.status(401).json({ message: 'Unauthorized' });
    if (!library.is_active) {
      return res.status(403).json({ message: 'Your account is deactivated. Contact support.' });
    }
    req.library = library;
    req.libraryId = library._id;
    next();
  } catch (err) {
    next(err);
  }
};

exports.signToken = (id, role) =>
  jwt.sign({ id, role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });