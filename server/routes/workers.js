const express = require('express');
const {
  db,
  getAllSettings,
  getLocalDateString,
  getLocalTimestampString,
  isUniqueConstraintError,
} = require('../db');
const { requireAdmin } = require('../auth');
const { validateDescriptor } = require('../face');
const { saveBase64Photo } = require('../uploads');

const router = express.Router();

function formatWorker(row, includeToday = null) {
  let descriptors = [];
  try {
    descriptors = JSON.parse(row.face_descriptors || '[]');
  } catch {
    descriptors = [];
  }
  return {
    id: Number(row.id),
    workerCode: row.worker_code,
    name: row.name,
    phone: row.phone || '',
    role: row.role || 'Worker',
    dailyWage: Number(row.daily_wage || 0),
    avatarUrl: row.avatar_url || '',
    faceEnrolled: Array.isArray(descriptors) && descriptors.length > 0,
    faceSampleCount: Array.isArray(descriptors) ? descriptors.length : 0,
    active: Boolean(row.active),
    createdAt: row.created_at,
    today: includeToday,
  };
}

// Public active worker list for the Worker Portal (never exposes raw face descriptors)
router.get('/public', async (req, res, next) => {
  try {
    const settings = await getAllSettings();
    const today = getLocalDateString(new Date(), settings.timezone);
    const workers = await db.query(
      'SELECT id, worker_code, name, role, avatar_url, face_descriptors, active, created_at FROM workers WHERE active = 1 ORDER BY name ASC'
    );

    const attRows = await db.query('SELECT * FROM attendance WHERE work_date = ?', [today]);
    const attMap = new Map(attRows.map((a) => [Number(a.worker_id), a]));

    const list = workers.map((w) => {
      const att = attMap.get(Number(w.id));
      return formatWorker(
        w,
        att
          ? {
              checkInTime: att.check_in_time,
              checkOutTime: att.check_out_time,
              status: att.status,
              lateMinutes: att.late_minutes,
              workedMinutes: att.worked_minutes,
            }
          : null
      );
    });

    res.json(list);
  } catch (err) {
    next(err);
  }
});

// Admin: list all workers
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    const rows = await db.query('SELECT * FROM workers ORDER BY active DESC, name ASC');
    res.json(rows.map((r) => formatWorker(r)));
  } catch (err) {
    next(err);
  }
});

// Admin: create worker
router.post('/', requireAdmin, async (req, res, next) => {
  try {
    const { name, workerCode, phone = '', role = 'Worker', dailyWage = 0, descriptors = [], photoDataUrl = '' } =
      req.body || {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Worker name is required.' });
    }

    const settings = await getAllSettings();
    const ts = getLocalTimestampString(new Date(), settings.timezone);

    let code = typeof workerCode === 'string' && workerCode.trim() ? workerCode.trim().toUpperCase() : '';
    if (!code) {
      const maxRow = await db.get('SELECT MAX(id) as maxid FROM workers');
      const nextNum = Number(maxRow?.maxid || 0) + 1;
      code = `NJ-${String(nextNum).padStart(3, '0')}`;
    }

    const validDescriptors = [];
    if (Array.isArray(descriptors)) {
      for (const d of descriptors) {
        if (validateDescriptor(d)) validDescriptors.push(d);
      }
    }

    const avatarUrl = photoDataUrl ? saveBase64Photo(photoDataUrl, 'avatar') : '';

    try {
      const id = await db.insert(
        `INSERT INTO workers (worker_code, name, phone, role, daily_wage, avatar_url, face_descriptors, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          name.trim(),
          String(phone || '').trim(),
          String(role || 'Worker').trim(),
          Number(dailyWage) || 0,
          avatarUrl,
          JSON.stringify(validDescriptors),
          ts,
          ts,
        ]
      );
      const created = await db.get('SELECT * FROM workers WHERE id = ?', [id]);
      res.status(201).json(formatWorker(created));
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return res.status(409).json({ error: `Worker code "${code}" already exists.` });
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// Admin: update worker profile
router.put('/:id', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM workers WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Worker not found.' });
    }

    const settings = await getAllSettings();
    const ts = getLocalTimestampString(new Date(), settings.timezone);

    const { name, workerCode, phone, role, dailyWage, active } = req.body || {};
    const nextName = typeof name === 'string' && name.trim() ? name.trim() : existing.name;
    const nextCode =
      typeof workerCode === 'string' && workerCode.trim() ? workerCode.trim().toUpperCase() : existing.worker_code;
    const nextPhone = typeof phone === 'string' ? phone.trim() : existing.phone;
    const nextRole = typeof role === 'string' && role.trim() ? role.trim() : existing.role;
    const nextWage = typeof dailyWage === 'number' && Number.isFinite(dailyWage) ? dailyWage : existing.daily_wage;
    const nextActive = typeof active === 'boolean' ? (active ? 1 : 0) : existing.active;

    try {
      await db.run(
        `UPDATE workers
         SET worker_code = ?, name = ?, phone = ?, role = ?, daily_wage = ?, active = ?, updated_at = ?
         WHERE id = ?`,
        [nextCode, nextName, nextPhone, nextRole, nextWage, nextActive, ts, id]
      );

      const updated = await db.get('SELECT * FROM workers WHERE id = ?', [id]);
      res.json(formatWorker(updated));
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return res.status(409).json({ error: `Worker code "${nextCode}" already exists.` });
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// Admin: enroll / replace Face ID descriptors for a worker
router.post('/:id/enroll-face', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM workers WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Worker not found.' });
    }

    const { descriptors, photoDataUrl } = req.body || {};
    if (!Array.isArray(descriptors) || descriptors.length === 0) {
      return res.status(400).json({ error: 'At least one valid face scan is required.' });
    }

    const valid = descriptors.filter(validateDescriptor).slice(0, 5);
    if (valid.length === 0) {
      return res.status(400).json({ error: 'Invalid face descriptor format.' });
    }

    const settings = await getAllSettings();
    const ts = getLocalTimestampString(new Date(), settings.timezone);
    const avatarUrl = photoDataUrl ? saveBase64Photo(photoDataUrl, `worker-${id}`) : existing.avatar_url;

    await db.run(
      `UPDATE workers
       SET face_descriptors = ?, avatar_url = ?, updated_at = ?
       WHERE id = ?`,
      [JSON.stringify(valid), avatarUrl, ts, id]
    );

    const updated = await db.get('SELECT * FROM workers WHERE id = ?', [id]);
    res.json(formatWorker(updated));
  } catch (err) {
    next(err);
  }
});

// Admin: delete worker
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const result = await db.run('DELETE FROM workers WHERE id = ?', [id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Worker not found.' });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
