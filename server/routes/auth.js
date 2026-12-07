const express = require('express');
const { getAllSettings, verifyPassword, hashPassword, setSetting } = require('../db');
const { signToken, requireAdmin } = require('../auth');

const router = express.Router();

router.get('/status', async (req, res, next) => {
  try {
    const s = await getAllSettings();
    res.json({
      godownName: s.godownName,
      usingDefaultPassword: !s.adminPasswordChanged,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { password } = req.body || {};
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Password is required.' });
    }
    const s = await getAllSettings();
    if (!verifyPassword(password, s._raw.admin_password_hash)) {
      return res.status(401).json({ error: 'Incorrect manager password.' });
    }
    const token = await signToken({ role: 'admin' });
    res.json({
      token,
      usingDefaultPassword: !s.adminPasswordChanged,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAdmin, async (req, res, next) => {
  try {
    const s = await getAllSettings();
    res.json({
      role: 'admin',
      usingDefaultPassword: !s.adminPasswordChanged,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', requireAdmin, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const s = await getAllSettings();
    if (!verifyPassword(currentPassword || '', s._raw.admin_password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    await setSetting('admin_password_hash', hashPassword(newPassword));
    await setSetting('admin_password_changed', 'true');
    res.json({ ok: true, message: 'Manager password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
