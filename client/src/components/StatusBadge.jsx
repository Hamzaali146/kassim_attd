import React from 'react';

const STATUS_MAP = {
  PRESENT: {
    label: 'Present',
    cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  LATE: {
    label: 'Late',
    cls: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  HALF_DAY: {
    label: 'Half Day',
    cls: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  EARLY_OUT: {
    label: 'Early Out (Bunked)',
    cls: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  MISSED_CHECKOUT: {
    label: 'Missed Check-Out',
    cls: 'bg-red-100 text-red-800 border-red-200',
  },
  ABSENT: {
    label: 'Absent',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  OUTSIDE_GEOFENCE: {
    label: 'Outside Godown GPS',
    cls: 'bg-red-100 text-red-800 border-red-200',
  },
  POOR_GPS_ACCURACY: {
    label: 'Weak GPS Signal',
    cls: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  FACE_MISMATCH: {
    label: 'Face ID Mismatch',
    cls: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  LIVENESS_FAILED: {
    label: 'Liveness / Spoof Blocked',
    cls: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  SIMULATED_GPS_BLOCKED: {
    label: 'Fake GPS Blocked',
    cls: 'bg-red-100 text-red-800 border-red-200',
  },
  NO_FACE_ENROLLED: {
    label: 'Face Not Enrolled',
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export default function StatusBadge({ status, className = '' }) {
  const cfg = STATUS_MAP[status] || {
    label: status || 'Unknown',
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cfg.cls} ${className}`}
    >
      {cfg.label}
    </span>
  );
}
