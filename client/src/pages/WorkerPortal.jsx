import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Fingerprint,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  ScanFace,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Warehouse,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDistance, getCurrentPosition, haversineMeters } from '../lib/geo';
import FaceCamera from '../components/FaceCamera';
import StatusBadge from '../components/StatusBadge';

function formatTimeShort(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function WorkerPortal({ onOpenAdmin }) {
  const [settings, setSettings] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(new Date());

  // GPS state
  const [gps, setGps] = useState(null); // { lat, lng, accuracy, simulated }
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');

  // Flow state
  const [search, setSearch] = useState('');
  const [selectedWorker, setSelectedWorker] = useState(null);
  const [scanMode, setScanMode] = useState(null); // null | { action: 'AUTO' | 'CHECK_IN' | 'CHECK_OUT', worker: obj | null }
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null); // { ok: boolean, data / error }

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [s, w] = await Promise.all([api.getPublicSettings(), api.getPublicWorkers()]);
      setSettings(s);
      setWorkers(w);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchGps = useCallback(async () => {
    setGpsLoading(true);
    setGpsError('');
    try {
      const pos = await getCurrentPosition();
      setGps(pos);
    } catch (err) {
      setGpsError(err.message || 'Could not read GPS location.');
    } finally {
      setGpsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    fetchGps();
  }, [loadData, fetchGps]);

  const distanceM = useMemo(() => {
    if (!gps || !settings) return null;
    return haversineMeters(gps.lat, gps.lng, settings.godownLat, settings.godownLng);
  }, [gps, settings]);

  const insideGeofence = useMemo(() => {
    if (distanceM === null || !settings) return false;
    return distanceM <= settings.godownRadiusM;
  }, [distanceM, settings]);

  const gpsAccuracyTooWeak = useMemo(() => {
    if (!gps || !settings || gps.simulated) return false;
    return typeof gps.accuracy === 'number' && gps.accuracy > settings.maxGpsAccuracyM;
  }, [gps, settings]);

  const gpsReadyToMark = Boolean(gps && insideGeofence && !gpsAccuracyTooWeak);

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return workers;
    return workers.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.workerCode.toLowerCase().includes(q) ||
        w.role.toLowerCase().includes(q)
    );
  }, [workers, search]);

  const useSimulatedGodownGps = () => {
    if (!settings?.allowSimulatedGps) return;
    setGpsError('');
    setGps({
      lat: settings.godownLat,
      lng: settings.godownLng,
      accuracy: 5,
      timestamp: Date.now(),
      simulated: true,
    });
  };

  const startScan = (action, worker = null) => {
    setResult(null);
    setScanMode({ action, worker });
  };

  const handleFaceCaptured = useCallback(
    async ({ descriptor, photoDataUrl, liveness }) => {
      if (!scanMode || !gps) return;
      setSubmitting(true);
      try {
        const res = await api.markAttendance({
          workerId: scanMode.worker?.id || null,
          action: scanMode.action,
          location: {
            lat: gps.lat,
            lng: gps.lng,
            accuracy: gps.accuracy,
            simulated: Boolean(gps.simulated),
          },
          descriptor,
          liveness,
          photoDataUrl,
        });
        setResult({ ok: true, data: res });
        setScanMode(null);
        setSelectedWorker(null);
        await loadData();
      } catch (err) {
        setResult({
          ok: false,
          error: err.message || 'Attendance verification failed.',
          details: err.data || {},
        });
        setScanMode(null);
      } finally {
        setSubmitting(false);
      }
    },
    [scanMode, gps, loadData]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-700" />
          <p className="text-sm font-medium">Loading Nasir Jump Attendance...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-10">
      {/* Top Header */}
      <header className="bg-emerald-900 text-white shadow-md sticky top-0 z-20">
        <div className="max-w-xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-700/80 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <Warehouse className="w-5 h-5 text-emerald-100" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-base leading-tight truncate">
                {settings?.godownName || 'Nasir Jump Cotton Godown'}
              </h1>
              <p className="text-xs text-emerald-200 flex items-center gap-1.5">
                <Clock className="w-3 h-3" />
                <span className="font-mono">
                  {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
                <span className="opacity-60">•</span>
                <span>
                  Shift {settings?.shiftStart}–{settings?.shiftEnd}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white border border-white/15 shrink-0 transition cursor-pointer"
          >
            Manager
          </button>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 pt-4 space-y-4">
        {/* GPS Location Verification Card */}
        <section
          className={`rounded-2xl p-4 border shadow-sm transition ${
            gpsReadyToMark
              ? 'bg-emerald-50 border-emerald-200'
              : gpsError || (gps && !insideGeofence) || gpsAccuracyTooWeak
              ? 'bg-rose-50 border-rose-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  gpsReadyToMark
                    ? 'bg-emerald-600 text-white'
                    : gpsLoading
                    ? 'bg-slate-200 text-slate-600'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {gpsLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <MapPin className="w-5 h-5" />
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-sm text-slate-900">
                    {gpsLoading
                      ? 'Checking Godown GPS...'
                      : gpsReadyToMark
                      ? 'Inside Godown Location'
                      : gps && !insideGeofence
                      ? 'Outside Godown Zone'
                      : gpsAccuracyTooWeak
                      ? 'GPS Signal Too Weak'
                      : 'GPS Location Required'}
                  </h2>
                  {gps?.simulated && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-200 text-amber-900">
                      Test GPS
                    </span>
                  )}
                </div>

                {gps ? (
                  <p className="text-xs text-slate-700 mt-0.5">
                    Distance from godown:{' '}
                    <span className="font-mono font-bold">{formatDistance(distanceM)}</span>{' '}
                    <span className="text-slate-500">
                      (Allowed: ≤ {settings?.godownRadiusM} m • Accuracy ±{gps.accuracy} m)
                    </span>
                  </p>
                ) : gpsError ? (
                  <p className="text-xs text-rose-700 mt-0.5">{gpsError}</p>
                ) : (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Waiting for high-accuracy GPS fix...
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={fetchGps}
              disabled={gpsLoading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-xs shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {settings?.allowSimulatedGps && !gps?.simulated && (
            <div className="mt-3 pt-3 border-t border-slate-200/70 flex items-center justify-between gap-2">
              <span className="text-[11px] text-amber-800 font-medium">
                Testing mode enabled by Manager (desktop/demo only)
              </span>
              <button
                type="button"
                onClick={useSimulatedGodownGps}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold cursor-pointer"
              >
                Use Godown Test GPS
              </button>
            </div>
          )}
        </section>

        {/* Verification Result Banner */}
        {result && (
          <section
            className={`rounded-2xl p-5 border shadow-sm ${
              result.ok
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'bg-rose-50 text-rose-900 border-rose-300'
            }`}
          >
            {result.ok ? (
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-8 h-8 text-emerald-100 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs uppercase tracking-wider font-bold text-emerald-100">
                      {result.data.action === 'CHECK_IN' ? 'Check-In Confirmed' : 'Check-Out Confirmed'}
                    </p>
                    <h3 className="text-xl font-extrabold">{result.data.worker.name}</h3>
                    <p className="text-sm text-emerald-50 mt-0.5">{result.data.message}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 bg-emerald-700/50 rounded-xl p-3 text-center text-xs">
                  <div>
                    <div className="text-emerald-200">Time</div>
                    <div className="font-mono font-bold text-sm">
                      {formatTimeShort(
                        result.data.action === 'CHECK_IN'
                          ? result.data.record.check_in_time
                          : result.data.record.check_out_time
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-emerald-200">GPS Dist</div>
                    <div className="font-mono font-bold text-sm">
                      {result.data.verification.distanceMeters} m
                    </div>
                  </div>
                  <div>
                    <div className="text-emerald-200">Face Match</div>
                    <div className="font-mono font-bold text-sm">
                      {result.data.verification.faceConfidence}%
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="w-full py-2.5 rounded-xl bg-white text-emerald-800 font-bold text-sm hover:bg-emerald-50 cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="w-7 h-7 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-bold text-base text-rose-900">Verification Blocked</h3>
                    <p className="text-sm text-rose-800 mt-0.5">{result.error}</p>
                    <p className="text-xs text-rose-600 mt-1">
                      This failed attempt has been recorded in the manager security log.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm cursor-pointer"
                >
                  Dismiss & Try Again
                </button>
              </div>
            )}
          </section>
        )}

        {/* Active Face ID Scanner View */}
        {scanMode ? (
          <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
                  <ScanFace className="w-5 h-5 text-emerald-700" />
                  {scanMode.worker
                    ? `${scanMode.action === 'CHECK_OUT' ? 'Check Out' : 'Check In'}: ${scanMode.worker.name}`
                    : 'Quick Face ID Check-In / Out'}
                </h2>
                <p className="text-xs text-slate-500">
                  Hold phone at eye level in clear light. Live check prevents photo cheating.
                </p>
              </div>
            </div>

            <FaceCamera
              mode="verify"
              requireLiveness={settings?.requireLiveness !== false}
              busy={submitting}
              onCaptured={handleFaceCaptured}
              onCancel={() => setScanMode(null)}
            />
          </section>
        ) : (
          <>
            {/* Quick Auto-Face Scan CTA */}
            <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-base text-slate-900">Fast Face ID Attendance</h2>
                  <p className="text-xs text-slate-500">
                    Tap below to auto-recognize your face and check in or check out instantly.
                  </p>
                </div>
                <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
              </div>

              <button
                type="button"
                disabled={!gpsReadyToMark || workers.filter((w) => w.faceEnrolled).length === 0}
                onClick={() => startScan('AUTO', null)}
                className="w-full py-4 px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold text-base flex items-center justify-center gap-2.5 shadow-sm transition cursor-pointer"
              >
                <ScanFace className="w-6 h-6" />
                {!gpsReadyToMark
                  ? 'Move Inside Godown Zone to Scan'
                  : 'Scan Face to Check In / Out'}
              </button>

              {workers.length === 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    No workers registered yet. Tap <strong>Manager</strong> in the top right to add workers and enroll their Face IDs.
                  </span>
                </div>
              )}
            </section>

            {/* Worker Roster Selection */}
            <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-emerald-700" />
                  Or Select Your Name ({workers.length})
                </h2>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, code (NJ-001), or role..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
                />
              </div>

              <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto -mx-1 px-1">
                {filteredWorkers.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-8">No matching workers found.</p>
                ) : (
                  filteredWorkers.map((w) => {
                    const isSelected = selectedWorker?.id === w.id;
                    const checkedIn = Boolean(w.today?.checkInTime);
                    const checkedOut = Boolean(w.today?.checkOutTime);

                    return (
                      <div key={w.id} className="py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedWorker(isSelected ? null : w)}
                          className={`w-full flex items-center justify-between gap-3 p-2 rounded-xl text-left transition cursor-pointer ${
                            isSelected ? 'bg-emerald-50 ring-1 ring-emerald-300' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {w.avatarUrl ? (
                              <img
                                src={w.avatarUrl}
                                alt={w.name}
                                className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-800 font-bold text-sm flex items-center justify-center shrink-0">
                                {w.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-slate-900 truncate">{w.name}</div>
                              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                <span className="font-mono">{w.workerCode}</span>
                                <span>•</span>
                                <span className="truncate">{w.role}</span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            {checkedOut ? (
                              <div className="space-y-0.5">
                                <StatusBadge status={w.today.status} />
                                <div className="text-[11px] text-slate-500 font-mono">
                                  {formatTimeShort(w.today.checkInTime)}–{formatTimeShort(w.today.checkOutTime)}
                                </div>
                              </div>
                            ) : checkedIn ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800">
                                  Working
                                </span>
                                <div className="text-[11px] text-slate-500 font-mono">
                                  In {formatTimeShort(w.today.checkInTime)}
                                </div>
                              </div>
                            ) : !w.faceEnrolled ? (
                              <span className="text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                No Face ID
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-slate-400">Not In</span>
                            )}
                          </div>
                        </button>

                        {/* Action drawer when worker selected */}
                        {isSelected && (
                          <div className="mt-2 px-2 flex items-center gap-2">
                            {!w.faceEnrolled ? (
                              <div className="w-full p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                                Face ID not enrolled yet. Please ask the manager to enroll {w.name}&apos;s face.
                              </div>
                            ) : checkedOut ? (
                              <div className="w-full p-2.5 rounded-xl bg-slate-100 text-xs text-slate-600 text-center font-medium">
                                Shift completed for today ({Math.floor((w.today.workedMinutes || 0) / 60)}h{' '}
                                {(w.today.workedMinutes || 0) % 60}m)
                              </div>
                            ) : !checkedIn ? (
                              <button
                                type="button"
                                disabled={!gpsReadyToMark}
                                onClick={() => startScan('CHECK_IN', w)}
                                className="flex-1 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <LogIn className="w-4 h-4" />
                                Check In with Face ID
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!gpsReadyToMark}
                                onClick={() => startScan('CHECK_OUT', w)}
                                className="flex-1 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <LogOut className="w-4 h-4" />
                                Check Out with Face ID
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </>
        )}

        {/* Footer security notice */}
        <p className="text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5 pt-2">
          <Fingerprint className="w-3.5 h-3.5" />
          Protected by GPS Geofence &amp; Live Face ID Anti-Spoofing
        </p>
      </main>
    </div>
  );
}
