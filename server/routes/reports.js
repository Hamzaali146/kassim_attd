const express = require('express');
const { db, getAllSettings, getLocalDateString } = require('../db');
const { requireAdmin } = require('../auth');

const router = express.Router();

function csvEscape(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getDateRange(query, today) {
  const from = typeof query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : today;
  const to = typeof query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : today;
  return { from, to };
}

async function buildReportData(from, to, workerId = null, timeZone = 'Asia/Karachi') {
  const today = getLocalDateString(new Date(), timeZone);
  let sql = `
    SELECT a.*, w.worker_code, w.name as worker_name, w.role as worker_role, w.daily_wage
    FROM attendance a
    JOIN workers w ON w.id = a.worker_id
    WHERE a.work_date >= ? AND a.work_date <= ?
  `;
  const params = [from, to];
  if (workerId) {
    sql += ' AND a.worker_id = ?';
    params.push(Number(workerId));
  }
  sql += ' ORDER BY a.work_date DESC, w.name ASC';

  const rawRecords = await db.query(sql, params);
  const records = rawRecords.map((r) => {
    const effectiveStatus =
      r.work_date < today && r.check_in_time && !r.check_out_time ? 'MISSED_CHECKOUT' : r.status;
    return { ...r, status: effectiveStatus };
  });

  const workers = workerId
    ? await db.query('SELECT * FROM workers WHERE id = ?', [Number(workerId)])
    : await db.query('SELECT * FROM workers WHERE active = 1 ORDER BY name ASC');

  const d1 = new Date(`${from}T00:00:00Z`);
  const d2 = new Date(`${to}T00:00:00Z`);
  const totalDays = Math.max(1, Math.round((d2 - d1) / 86400000) + 1);

  const byWorker = new Map();
  for (const w of workers) {
    byWorker.set(Number(w.id), {
      workerId: Number(w.id),
      workerCode: w.worker_code,
      name: w.name,
      role: w.role,
      dailyWage: Number(w.daily_wage || 0),
      presentDays: 0,
      lateDays: 0,
      earlyOutOrHalfDays: 0,
      missedCheckouts: 0,
      absentDays: totalDays,
      totalWorkedMinutes: 0,
      totalLateMinutes: 0,
    });
  }

  for (const r of records) {
    const item = byWorker.get(Number(r.worker_id));
    if (!item) continue;
    item.presentDays += 1;
    item.absentDays = Math.max(0, totalDays - item.presentDays);
    if (r.late_minutes > 0 || r.status === 'LATE') item.lateDays += 1;
    if (r.status === 'EARLY_OUT' || r.status === 'HALF_DAY') item.earlyOutOrHalfDays += 1;
    if (r.status === 'MISSED_CHECKOUT') item.missedCheckouts += 1;
    item.totalWorkedMinutes += Number(r.worked_minutes || 0);
    item.totalLateMinutes += Number(r.late_minutes || 0);
  }

  const workerSummary = Array.from(byWorker.values()).map((item) => {
    const attendanceRate = Math.round((item.presentDays / totalDays) * 100);
    const estPay = Math.round((item.presentDays - item.earlyOutOrHalfDays * 0.5) * item.dailyWage);
    return { ...item, totalDays, attendanceRate, estimatedPay: Math.max(0, estPay) };
  });

  return { from, to, totalDays, records, workerSummary };
}

router.get('/summary', requireAdmin, async (req, res, next) => {
  try {
    const settings = await getAllSettings();
    const today = getLocalDateString(new Date(), settings.timezone);
    const { from, to } = getDateRange(req.query, today);
    const workerId = req.query.workerId ? Number(req.query.workerId) : null;
    res.json(await buildReportData(from, to, workerId, settings.timezone));
  } catch (err) {
    next(err);
  }
});

router.get('/export.csv', requireAdmin, async (req, res, next) => {
  try {
    const settings = await getAllSettings();
    const today = getLocalDateString(new Date(), settings.timezone);
    const { from, to } = getDateRange(req.query, today);
    const workerId = req.query.workerId ? Number(req.query.workerId) : null;
    const { records } = await buildReportData(from, to, workerId, settings.timezone);

    const fmtTzTime = (iso) => {
      if (!iso) return '';
      try {
        return new Date(iso).toLocaleTimeString('en-GB', {
          timeZone: settings.timezone,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        });
      } catch {
        return new Date(iso).toLocaleTimeString();
      }
    };

    const headers = [
      'Date',
      'Worker Code',
      'Worker Name',
      'Role',
      'Status',
      'Check-In Time',
      'Check-In Distance (m)',
      'Check-In Face Dist',
      'Check-Out Time',
      'Check-Out Distance (m)',
      'Late (min)',
      'Worked (hrs)',
      'Simulated GPS',
      'Notes',
    ];

    const lines = [headers.map(csvEscape).join(',')];
    for (const r of records) {
      const workedHrs = r.worked_minutes ? (r.worked_minutes / 60).toFixed(2) : '0.00';
      lines.push(
        [
          r.work_date,
          r.worker_code,
          r.worker_name,
          r.worker_role,
          r.status,
          fmtTzTime(r.check_in_time),
          r.check_in_distance_m ?? '',
          r.check_in_face_distance ?? '',
          fmtTzTime(r.check_out_time),
          r.check_out_distance_m ?? '',
          r.late_minutes ?? 0,
          workedHrs,
          r.check_in_simulated_gps || r.check_out_simulated_gps ? 'YES' : 'NO',
          r.notes || '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nasir-jump-attendance-${from}-to-${to}.csv"`);
    res.send('\uFEFF' + lines.join('\r\n'));
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', requireAdmin, async (req, res, next) => {
  try {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const logs = await db.query('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [limit]);
    res.json(logs);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
