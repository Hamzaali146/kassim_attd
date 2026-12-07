const express = require('express');
const {
  db,
  getAllSettings,
  getDatePartsInTz,
  getLocalDateString,
  getLocalTimestampString,
} = require('../db');
const { validateGeofence } = require('../geo');
const { matchWorkerFace, identifyWorkerByFace } = require('../face');
const { saveBase64Photo } = require('../uploads');
const { requireAdmin } = require('../auth');

const router = express.Router();

async function logAudit({
  workerId = null,
  workerName = '',
  action,
  reasonCode,
  message,
  location = {},
  distanceMeters = null,
  faceDistance = null,
  photoUrl = '',
  userAgent = '',
  timezone = 'Asia/Karachi',
}) {
  const ts = getLocalTimestampString(new Date(), timezone);
  await db.run(
    `INSERT INTO audit_logs (
      created_at, worker_id, worker_name, action, reason_code, message,
      lat, lng, accuracy_m, distance_m, face_distance, photo_url, user_agent
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ts,
      workerId,
      workerName,
      action,
      reasonCode,
      message,
      typeof location?.lat === 'number' ? location.lat : null,
      typeof location?.lng === 'number' ? location.lng : null,
      typeof location?.accuracy === 'number' ? location.accuracy : null,
      typeof distanceMeters === 'number' ? distanceMeters : null,
      typeof faceDistance === 'number' ? faceDistance : null,
      photoUrl,
      String(userAgent || '').slice(0, 200),
    ]
  );
}

function parseMinutesOfDay(hhmm) {
  const [h, m] = String(hhmm || '08:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function computeLateMinutes(now, shiftStart, graceMinutes, timeZone) {
  const parts = getDatePartsInTz(now, timeZone);
  const nowMin = parts.hour * 60 + parts.minute;
  const startMin = parseMinutesOfDay(shiftStart);
  const diff = nowMin - startMin;
  if (diff > graceMinutes) return diff;
  return 0;
}

// Mark Check-In or Check-Out (supports selected workerId OR auto-identify by Face ID)
router.post('/mark', async (req, res, next) => {
  try {
    const {
      workerId = null,
      action, // 'CHECK_IN' | 'CHECK_OUT' | 'AUTO'
      location,
      descriptor,
      liveness = {},
      photoDataUrl = '',
    } = req.body || {};

    const settings = await getAllSettings();
    const userAgent = req.headers['user-agent'] || '';
    const requestedAction = action === 'CHECK_OUT' ? 'CHECK_OUT' : action === 'CHECK_IN' ? 'CHECK_IN' : 'AUTO';

    // Save proof snapshot immediately if provided (helps catch proxy / spoofing attempts in audit log)
    const photoUrl = photoDataUrl ? saveBase64Photo(photoDataUrl, 'proof') : '';

    // Step 1: Identify or load worker
    let worker = null;
    let faceMatch = null;

    if (workerId) {
      worker = await db.get('SELECT * FROM workers WHERE id = ? AND active = 1', [Number(workerId)]);
      if (!worker) {
        return res.status(404).json({ error: 'Selected worker not found or inactive.' });
      }
    }

    // Step 2: Validate GPS Geofence first (server-side Haversine check)
    const geoCheck = validateGeofence(location, settings);
    if (!geoCheck.ok) {
      await logAudit({
        workerId: worker?.id ? Number(worker.id) : null,
        workerName: worker?.name || 'Auto-Scan',
        action: requestedAction,
        reasonCode: geoCheck.reasonCode,
        message: geoCheck.message,
        location,
        distanceMeters: geoCheck.distanceMeters,
        photoUrl,
        userAgent,
        timezone: settings.timezone,
      });
      return res.status(403).json({
        error: geoCheck.message,
        reasonCode: geoCheck.reasonCode,
        distanceMeters: geoCheck.distanceMeters,
        allowedRadiusM: settings.godownRadiusM,
      });
    }

    // Step 3: Check Active Liveness requirement
    if (settings.requireLiveness && !liveness?.passed) {
      const msg = 'Liveness check failed. Please blink or turn your head live in front of the camera (photos are blocked).';
      await logAudit({
        workerId: worker?.id ? Number(worker.id) : null,
        workerName: worker?.name || 'Auto-Scan',
        action: requestedAction,
        reasonCode: 'LIVENESS_FAILED',
        message: msg,
        location,
        distanceMeters: geoCheck.distanceMeters,
        photoUrl,
        userAgent,
        timezone: settings.timezone,
      });
      return res.status(403).json({
        error: msg,
        reasonCode: 'LIVENESS_FAILED',
      });
    }

    // Step 4: Server-side 128-D Face ID Verification
    if (worker) {
      let storedDescriptors = [];
      try {
        storedDescriptors = JSON.parse(worker.face_descriptors || '[]');
      } catch {
        storedDescriptors = [];
      }

      if (storedDescriptors.length === 0) {
        const msg = `Face ID is not enrolled for ${worker.name}. Please ask the manager to enroll their face first.`;
        await logAudit({
          workerId: Number(worker.id),
          workerName: worker.name,
          action: requestedAction,
          reasonCode: 'NO_FACE_ENROLLED',
          message: msg,
          location,
          distanceMeters: geoCheck.distanceMeters,
          photoUrl,
          userAgent,
          timezone: settings.timezone,
        });
        return res.status(400).json({ error: msg, reasonCode: 'NO_FACE_ENROLLED' });
      }

      faceMatch = matchWorkerFace(descriptor, storedDescriptors, settings.faceMatchThreshold);
      if (!faceMatch.matched) {
        const msg = `Face ID mismatch for ${worker.name}! Proxy check-in blocked and logged for manager review.`;
        await logAudit({
          workerId: Number(worker.id),
          workerName: worker.name,
          action: requestedAction,
          reasonCode: 'FACE_MISMATCH',
          message: msg,
          location,
          distanceMeters: geoCheck.distanceMeters,
          faceDistance: faceMatch.bestDistance,
          photoUrl,
          userAgent,
          timezone: settings.timezone,
        });
        return res.status(403).json({
          error: msg,
          reasonCode: 'FACE_MISMATCH',
          faceDistance: faceMatch.bestDistance,
          confidence: faceMatch.confidence,
        });
      }
    } else {
      const activeWorkers = await db.query('SELECT * FROM workers WHERE active = 1');
      const idResult = identifyWorkerByFace(descriptor, activeWorkers, settings.faceMatchThreshold);
      if (!idResult.matched || !idResult.worker) {
        const msg = idResult.ambiguous
          ? 'Multiple workers matched closely. Please select your name from the list and scan again.'
          : 'Face not recognized. Select your name or ask the manager to enroll your Face ID.';
        await logAudit({
          workerId: null,
          workerName: 'Unknown Face',
          action: requestedAction,
          reasonCode: 'FACE_MISMATCH',
          message: msg,
          location,
          distanceMeters: geoCheck.distanceMeters,
          faceDistance: idResult.bestDistance,
          photoUrl,
          userAgent,
          timezone: settings.timezone,
        });
        return res.status(403).json({
          error: msg,
          reasonCode: 'FACE_MISMATCH',
          faceDistance: idResult.bestDistance,
        });
      }
      worker = idResult.worker;
      faceMatch = {
        matched: true,
        bestDistance: idResult.bestDistance,
        confidence: idResult.confidence,
      };
    }

    // Step 5: Record Check-In or Check-Out for today (in Godown's local timezone!)
    const now = new Date();
    const workDate = getLocalDateString(now, settings.timezone);
    const nowIso = now.toISOString();
    const wId = Number(worker.id);
    const existing = await db.get('SELECT * FROM attendance WHERE worker_id = ? AND work_date = ?', [wId, workDate]);

    let effectiveAction = requestedAction;
    if (effectiveAction === 'AUTO') {
      if (!existing) effectiveAction = 'CHECK_IN';
      else if (!existing.check_out_time) effectiveAction = 'CHECK_OUT';
      else effectiveAction = 'ALREADY_DONE';
    }

    if (effectiveAction === 'ALREADY_DONE') {
      return res.status(409).json({
        error: `${worker.name} has already checked in and checked out today.`,
        reasonCode: 'ALREADY_COMPLETED',
        worker: { id: wId, name: worker.name, workerCode: worker.worker_code },
        record: existing,
      });
    }

    const livenessLabel = liveness?.challenge ? `${liveness.challenge}_passed` : liveness?.passed ? 'passed' : 'bypassed';
    const simFlag = location?.simulated ? 1 : 0;

    if (effectiveAction === 'CHECK_IN') {
      if (existing && existing.check_in_time) {
        return res.status(409).json({
          error: `${worker.name} is already checked in today.`,
          reasonCode: 'ALREADY_CHECKED_IN',
          worker: { id: wId, name: worker.name, workerCode: worker.worker_code },
          record: existing,
        });
      }

      const lateMinutes = computeLateMinutes(now, settings.shiftStart, settings.graceMinutes, settings.timezone);
      const status = lateMinutes > 0 ? 'LATE' : 'PRESENT';

      await db.run(
        `INSERT INTO attendance (
          worker_id, work_date, check_in_time, check_in_lat, check_in_lng,
          check_in_accuracy_m, check_in_distance_m, check_in_face_distance,
          check_in_liveness, check_in_photo, check_in_simulated_gps,
          status, late_minutes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          wId,
          workDate,
          nowIso,
          location.lat,
          location.lng,
          location.accuracy ?? null,
          geoCheck.distanceMeters,
          faceMatch.bestDistance,
          livenessLabel,
          photoUrl,
          simFlag,
          status,
          lateMinutes,
        ]
      );

      const saved = await db.get('SELECT * FROM attendance WHERE worker_id = ? AND work_date = ?', [wId, workDate]);

      return res.json({
        ok: true,
        action: 'CHECK_IN',
        message:
          lateMinutes > 0
            ? `Checked In (${lateMinutes} min late) at ${settings.godownName}.`
            : `Checked In On Time at ${settings.godownName}!`,
        worker: {
          id: wId,
          name: worker.name,
          workerCode: worker.worker_code,
          role: worker.role,
          avatarUrl: worker.avatar_url,
        },
        verification: {
          distanceMeters: geoCheck.distanceMeters,
          faceConfidence: faceMatch.confidence,
          faceDistance: faceMatch.bestDistance,
          liveness: livenessLabel,
          simulatedGps: Boolean(simFlag),
        },
        record: saved,
      });
    }

    // CHECK_OUT flow
    if (!existing || !existing.check_in_time) {
      return res.status(409).json({
        error: `${worker.name} has not checked in today yet. Please Check In first.`,
        reasonCode: 'NOT_CHECKED_IN',
      });
    }
    if (existing.check_out_time) {
      return res.status(409).json({
        error: `${worker.name} already checked out today.`,
        reasonCode: 'ALREADY_CHECKED_OUT',
        record: existing,
      });
    }

    const checkInDate = new Date(existing.check_in_time);
    const workedMinutes = Math.max(0, Math.round((now.getTime() - checkInDate.getTime()) / 60000));
    const minFullMinutes = Math.round(settings.minFullDayHours * 60);

    let finalStatus = existing.status;
    if (workedMinutes < minFullMinutes * 0.5) {
      finalStatus = 'EARLY_OUT';
    } else if (workedMinutes < minFullMinutes) {
      finalStatus = 'HALF_DAY';
    }

    await db.run(
      `UPDATE attendance
       SET check_out_time = ?,
           check_out_lat = ?,
           check_out_lng = ?,
           check_out_accuracy_m = ?,
           check_out_distance_m = ?,
           check_out_face_distance = ?,
           check_out_liveness = ?,
           check_out_photo = ?,
           check_out_simulated_gps = ?,
           worked_minutes = ?,
           status = ?
       WHERE id = ?`,
      [
        nowIso,
        location.lat,
        location.lng,
        location.accuracy ?? null,
        geoCheck.distanceMeters,
        faceMatch.bestDistance,
        livenessLabel,
        photoUrl,
        simFlag,
        workedMinutes,
        finalStatus,
        Number(existing.id),
      ]
    );

    const saved = await db.get('SELECT * FROM attendance WHERE id = ?', [Number(existing.id)]);
    const hrs = Math.floor(workedMinutes / 60);
    const mins = workedMinutes % 60;

    return res.json({
      ok: true,
      action: 'CHECK_OUT',
      message: `Checked Out! Total time worked: ${hrs}h ${mins}m.`,
      worker: {
        id: wId,
        name: worker.name,
        workerCode: worker.worker_code,
        role: worker.role,
        avatarUrl: worker.avatar_url,
      },
      verification: {
        distanceMeters: geoCheck.distanceMeters,
        faceConfidence: faceMatch.confidence,
        faceDistance: faceMatch.bestDistance,
        liveness: livenessLabel,
        simulatedGps: Boolean(simFlag),
      },
      record: saved,
    });
  } catch (err) {
    next(err);
  }
});

// Admin: Today's live attendance board (includes absent workers)
router.get('/today', requireAdmin, async (req, res, next) => {
  try {
    const settings = await getAllSettings();
    const todayStr = getLocalDateString(new Date(), settings.timezone);
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : todayStr;
    const isPastDate = date < todayStr;

    const workers = await db.query('SELECT * FROM workers WHERE active = 1 ORDER BY name ASC');
    const records = await db.query('SELECT * FROM attendance WHERE work_date = ?', [date]);
    const recordMap = new Map(records.map((r) => [Number(r.worker_id), r]));

    const rows = workers.map((w) => {
      const r = recordMap.get(Number(w.id));
      let derivedStatus = 'ABSENT';
      if (r) {
        if (isPastDate && r.check_in_time && !r.check_out_time) {
          derivedStatus = 'MISSED_CHECKOUT';
        } else {
          derivedStatus = r.status;
        }
      }
      return {
        workerId: Number(w.id),
        workerCode: w.worker_code,
        name: w.name,
        role: w.role,
        phone: w.phone,
        avatarUrl: w.avatar_url,
        faceEnrolled: JSON.parse(w.face_descriptors || '[]').length > 0,
        workDate: date,
        status: derivedStatus,
        record: r || null,
      };
    });

    const auditRow = await db.get('SELECT COUNT(*) as c FROM audit_logs WHERE SUBSTR(created_at, 1, 10) = ?', [date]);
    const auditCount = Number(auditRow?.c || 0);

    const summary = {
      date,
      totalWorkers: workers.length,
      checkedInNow: rows.filter((x) => x.record?.check_in_time && !x.record?.check_out_time).length,
      presentCount: rows.filter((x) => x.record?.check_in_time).length,
      onTimeCount: rows.filter((x) => x.status === 'PRESENT').length,
      lateCount: rows.filter((x) => x.status === 'LATE').length,
      earlyOutOrHalfCount: rows.filter(
        (x) => x.status === 'EARLY_OUT' || x.status === 'HALF_DAY' || x.status === 'MISSED_CHECKOUT'
      ).length,
      absentCount: rows.filter((x) => x.status === 'ABSENT').length,
      blockedAttemptsToday: auditCount,
    };

    res.json({ summary, rows });
  } catch (err) {
    next(err);
  }
});

// Admin: add a manager note or update status
router.patch('/:id/note', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { notes = '', status } = req.body || {};
    const existing = await db.get('SELECT * FROM attendance WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }
    const allowedStatuses = ['PRESENT', 'LATE', 'HALF_DAY', 'EARLY_OUT', 'MISSED_CHECKOUT'];
    const nextStatus = allowedStatuses.includes(status) ? status : existing.status;

    await db.run('UPDATE attendance SET notes = ?, status = ? WHERE id = ?', [String(notes), nextStatus, id]);
    res.json(await db.get('SELECT * FROM attendance WHERE id = ?', [id]));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
