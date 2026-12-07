const express = require('express');
const { getAllSettings, getPublicSettings, setSetting } = require('../db');
const { requireAdmin } = require('../auth');

const router = express.Router();

router.get('/public', async (req, res, next) => {
  try {
    res.json(await getPublicSettings());
  } catch (err) {
    next(err);
  }
});

router.get('/', requireAdmin, async (req, res, next) => {
  try {
    const s = await getAllSettings();
    const { _raw, ...clean } = s;
    res.json(clean);
  } catch (err) {
    next(err);
  }
});

router.put('/', requireAdmin, async (req, res, next) => {
  try {
    const body = req.body || {};
    const updates = [];

    if (typeof body.godownName === 'string' && body.godownName.trim()) {
      updates.push(['godown_name', body.godownName.trim()]);
    }
    if (typeof body.godownLat === 'number' && Number.isFinite(body.godownLat) && body.godownLat >= -90 && body.godownLat <= 90) {
      updates.push(['godown_lat', body.godownLat]);
    }
    if (typeof body.godownLng === 'number' && Number.isFinite(body.godownLng) && body.godownLng >= -180 && body.godownLng <= 180) {
      updates.push(['godown_lng', body.godownLng]);
    }
    if (typeof body.godownRadiusM === 'number' && body.godownRadiusM >= 15 && body.godownRadiusM <= 2000) {
      updates.push(['godown_radius_m', Math.round(body.godownRadiusM)]);
    }
    if (typeof body.maxGpsAccuracyM === 'number' && body.maxGpsAccuracyM >= 20 && body.maxGpsAccuracyM <= 2000) {
      updates.push(['max_gps_accuracy_m', Math.round(body.maxGpsAccuracyM)]);
    }
    if (typeof body.faceMatchThreshold === 'number' && body.faceMatchThreshold >= 0.3 && body.faceMatchThreshold <= 0.65) {
      updates.push(['face_match_threshold', Number(body.faceMatchThreshold.toFixed(2))]);
    }
    if (typeof body.requireLiveness === 'boolean') {
      updates.push(['require_liveness', body.requireLiveness ? 'true' : 'false']);
    }
    if (typeof body.allowSimulatedGps === 'boolean') {
      updates.push(['allow_simulated_gps', body.allowSimulatedGps ? 'true' : 'false']);
    }
    if (typeof body.shiftStart === 'string' && /^\d{2}:\d{2}$/.test(body.shiftStart)) {
      updates.push(['shift_start', body.shiftStart]);
    }
    if (typeof body.shiftEnd === 'string' && /^\d{2}:\d{2}$/.test(body.shiftEnd)) {
      updates.push(['shift_end', body.shiftEnd]);
    }
    if (typeof body.graceMinutes === 'number' && body.graceMinutes >= 0 && body.graceMinutes <= 180) {
      updates.push(['grace_minutes', Math.round(body.graceMinutes)]);
    }
    if (typeof body.minFullDayHours === 'number' && body.minFullDayHours >= 1 && body.minFullDayHours <= 16) {
      updates.push(['min_full_day_hours', Number(body.minFullDayHours.toFixed(1))]);
    }
    if (typeof body.timezone === 'string' && body.timezone.trim()) {
      updates.push(['timezone', body.timezone.trim()]);
    }

    for (const [k, v] of updates) {
      await setSetting(k, v);
    }

    const s = await getAllSettings();
    const { _raw, ...clean } = s;
    res.json(clean);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
