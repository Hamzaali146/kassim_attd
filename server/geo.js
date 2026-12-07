const EARTH_RADIUS_M = 6371000;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

function validateGeofence(location, settings) {
  if (!location || typeof location.lat !== 'number' || typeof location.lng !== 'number') {
    return {
      ok: false,
      reasonCode: 'MISSING_GPS',
      message: 'GPS location is required to mark attendance.',
      distanceMeters: null,
    };
  }

  const { lat, lng, accuracy = null, simulated = false } = location;

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return {
      ok: false,
      reasonCode: 'INVALID_GPS',
      message: 'Invalid GPS coordinates received.',
      distanceMeters: null,
    };
  }

  if (simulated && !settings.allowSimulatedGps) {
    return {
      ok: false,
      reasonCode: 'SIMULATED_GPS_BLOCKED',
      message: 'Simulated GPS is disabled by the godown manager.',
      distanceMeters: null,
    };
  }

  const distanceMeters = Math.round(haversineMeters(lat, lng, settings.godownLat, settings.godownLng));

  if (!simulated && typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > settings.maxGpsAccuracyM) {
    return {
      ok: false,
      reasonCode: 'POOR_GPS_ACCURACY',
      message: `GPS signal is too weak (±${Math.round(accuracy)}m). Step outside or enable High Accuracy GPS (max ±${settings.maxGpsAccuracyM}m).`,
      distanceMeters,
    };
  }

  if (distanceMeters > settings.godownRadiusM) {
    return {
      ok: false,
      reasonCode: 'OUTSIDE_GEOFENCE',
      message: `You are ${distanceMeters}m away from ${settings.godownName}. You must be within ${settings.godownRadiusM}m of the godown.`,
      distanceMeters,
    };
  }

  return {
    ok: true,
    reasonCode: 'OK',
    message: `Verified inside godown zone (${distanceMeters}m from center).`,
    distanceMeters,
  };
}

module.exports = {
  haversineMeters,
  validateGeofence,
};
