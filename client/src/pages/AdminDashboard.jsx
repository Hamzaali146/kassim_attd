import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Crosshair,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  ScanFace,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { api, setAdminToken } from '../lib/api';
import { getCurrentPosition } from '../lib/geo';
import FaceCamera from '../components/FaceCamera';
import GeofenceMap from '../components/GeofenceMap';
import StatusBadge from '../components/StatusBadge';

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtHours(mins) {
  if (!mins || mins <= 0) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

const ROLES = ['Loader', 'Weighman', 'Press Operator', 'Bale Handler', 'Watchman', 'Driver', 'Supervisor', 'Worker'];

export default function AdminDashboard({ onBackToPortal, onLogout }) {
  const [tab, setTab] = useState('today'); // today | workers | reports | audit | settings
  const [toast, setToast] = useState(null);
  const [previewPhoto, setPreviewPhoto] = useState(null);

  // Today tab state
  const [selectedDate, setSelectedDate] = useState(localToday());
  const [todayData, setTodayData] = useState(null);
  const [loadingToday, setLoadingToday] = useState(false);

  // Workers tab state
  const [workers, setWorkers] = useState([]);
  const [loadingWorkers, setLoadingWorkers] = useState(false);
  const [showAddWorker, setShowAddWorker] = useState(false);
  const [editingWorker, setEditingWorker] = useState(null);
  const [enrollTarget, setEnrollTarget] = useState(null); // worker object
  const [savingWorker, setSavingWorker] = useState(false);
  const [workerForm, setWorkerForm] = useState({
    name: '',
    workerCode: '',
    phone: '',
    role: 'Loader',
    dailyWage: '',
  });

  // Reports tab state
  const [reportFrom, setReportFrom] = useState(daysAgo(6));
  const [reportTo, setReportTo] = useState(localToday());
  const [reportWorkerId, setReportWorkerId] = useState('');
  const [reportData, setReportData] = useState(null);
  const [loadingReport, setLoadingReport] = useState(false);

  // Audit logs tab state
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Settings tab state
  const [settings, setSettings] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [locatingGodown, setLocatingGodown] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [savingPw, setSavingPw] = useState(false);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleAuthError = useCallback(
    (err) => {
      if (err?.status === 401) {
        setAdminToken('');
        onLogout();
      } else {
        showToast(err?.message || 'Action failed', 'error');
      }
    },
    [onLogout]
  );

  const loadToday = useCallback(
    async (date = selectedDate) => {
      setLoadingToday(true);
      try {
        const data = await api.getTodayAttendance(date);
        setTodayData(data);
      } catch (err) {
        handleAuthError(err);
      } finally {
        setLoadingToday(false);
      }
    },
    [selectedDate, handleAuthError]
  );

  const loadWorkers = useCallback(async () => {
    setLoadingWorkers(true);
    try {
      const list = await api.getWorkers();
      setWorkers(list);
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoadingWorkers(false);
    }
  }, [handleAuthError]);

  const loadReports = useCallback(async () => {
    setLoadingReport(true);
    try {
      const data = await api.getReportSummary({
        from: reportFrom,
        to: reportTo,
        workerId: reportWorkerId || undefined,
      });
      setReportData(data);
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoadingReport(false);
    }
  }, [reportFrom, reportTo, reportWorkerId, handleAuthError]);

  const loadAudit = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const logs = await api.getAuditLogs(150);
      setAuditLogs(logs);
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoadingAudit(false);
    }
  }, [handleAuthError]);

  const loadSettings = useCallback(async () => {
    try {
      const s = await api.getSettings();
      setSettings(s);
    } catch (err) {
      handleAuthError(err);
    }
  }, [handleAuthError]);

  useEffect(() => {
    loadSettings();
    loadWorkers();
  }, [loadSettings, loadWorkers]);

  useEffect(() => {
    if (tab === 'today') loadToday(selectedDate);
    if (tab === 'workers') loadWorkers();
    if (tab === 'reports') loadReports();
    if (tab === 'audit') loadAudit();
    if (tab === 'settings') loadSettings();
  }, [tab, selectedDate, loadToday, loadWorkers, loadReports, loadAudit, loadSettings]);

  // Worker CRUD handlers
  const openCreateWorker = () => {
    setEditingWorker(null);
    setWorkerForm({ name: '', workerCode: '', phone: '', role: 'Loader', dailyWage: '' });
    setShowAddWorker(true);
  };

  const openEditWorker = (w) => {
    setEditingWorker(w);
    setWorkerForm({
      name: w.name,
      workerCode: w.workerCode,
      phone: w.phone || '',
      role: w.role || 'Worker',
      dailyWage: w.dailyWage ? String(w.dailyWage) : '',
    });
    setShowAddWorker(true);
  };

  const handleSaveWorker = async (e) => {
    e.preventDefault();
    setSavingWorker(true);
    try {
      const payload = {
        name: workerForm.name,
        workerCode: workerForm.workerCode,
        phone: workerForm.phone,
        role: workerForm.role,
        dailyWage: Number(workerForm.dailyWage) || 0,
      };
      if (editingWorker) {
        await api.updateWorker(editingWorker.id, payload);
        showToast('Worker updated successfully.');
        setShowAddWorker(false);
      } else {
        const created = await api.createWorker(payload);
        showToast(`${created.name} added! Now enroll their Face ID.`);
        setShowAddWorker(false);
        setEnrollTarget(created);
      }
      await loadWorkers();
    } catch (err) {
      handleAuthError(err);
    } finally {
      setSavingWorker(false);
    }
  };

  const handleFaceEnrolled = async ({ descriptors, photoDataUrl }) => {
    if (!enrollTarget) return;
    setSavingWorker(true);
    try {
      await api.enrollWorkerFace(enrollTarget.id, { descriptors, photoDataUrl });
      showToast(`Face ID enrolled for ${enrollTarget.name}!`);
      setEnrollTarget(null);
      await loadWorkers();
    } catch (err) {
      handleAuthError(err);
    } finally {
      setSavingWorker(false);
    }
  };

  const toggleWorkerActive = async (w) => {
    try {
      await api.updateWorker(w.id, { active: !w.active });
      showToast(`${w.name} marked ${!w.active ? 'active' : 'inactive'}.`);
      await loadWorkers();
    } catch (err) {
      handleAuthError(err);
    }
  };

  const handleDeleteWorker = async (w) => {
    if (!window.confirm(`Delete worker ${w.name} (${w.workerCode}) and all their attendance records?`)) return;
    try {
      await api.deleteWorker(w.id);
      showToast(`Deleted ${w.name}.`);
      await loadWorkers();
    } catch (err) {
      handleAuthError(err);
    }
  };

  // Settings handlers
  const handleUseCurrentLocation = async () => {
    setLocatingGodown(true);
    try {
      const pos = await getCurrentPosition();
      setSettings((prev) => ({
        ...prev,
        godownLat: Number(pos.lat.toFixed(6)),
        godownLng: Number(pos.lng.toFixed(6)),
      }));
      showToast(`Godown coordinates set to current GPS (±${pos.accuracy}m). Click Save Settings!`);
    } catch (err) {
      showToast(err.message || 'Could not read GPS', 'error');
    } finally {
      setLocatingGodown(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const updated = await api.updateSettings({
        godownName: settings.godownName,
        godownLat: Number(settings.godownLat),
        godownLng: Number(settings.godownLng),
        godownRadiusM: Number(settings.godownRadiusM),
        maxGpsAccuracyM: Number(settings.maxGpsAccuracyM),
        faceMatchThreshold: Number(settings.faceMatchThreshold),
        requireLiveness: Boolean(settings.requireLiveness),
        allowSimulatedGps: Boolean(settings.allowSimulatedGps),
        shiftStart: settings.shiftStart,
        shiftEnd: settings.shiftEnd,
        graceMinutes: Number(settings.graceMinutes),
        minFullDayHours: Number(settings.minFullDayHours),
      });
      setSettings(updated);
      showToast('Godown settings & geofence saved!');
    } catch (err) {
      handleAuthError(err);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSavingPw(true);
    try {
      await api.changePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '' });
      showToast('Manager password updated!');
    } catch (err) {
      handleAuthError(err);
    } finally {
      setSavingPw(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await api.downloadCsv({
        from: reportFrom,
        to: reportTo,
        workerId: reportWorkerId || undefined,
      });
      showToast('CSV report downloaded.');
    } catch (err) {
      showToast(err.message || 'Export failed', 'error');
    }
  };

  const handleSignOut = () => {
    setAdminToken('');
    onLogout();
  };

  const navItems = [
    { id: 'today', label: 'Live Today', icon: ClipboardList },
    { id: 'workers', label: 'Workers & Face ID', icon: Users },
    { id: 'reports', label: 'Reports & CSV', icon: FileSpreadsheet },
    { id: 'audit', label: 'Cheat Log', icon: ShieldAlert },
    { id: 'settings', label: 'Godown GPS', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      {/* Top Bar */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
              <Warehouse className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base leading-tight truncate">
                {settings?.godownName || 'Nasir Jump Cotton Godown'}
              </h1>
              <p className="text-[11px] text-slate-400">Manager Control Panel</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Worker Check-In</span>
              <span className="sm:hidden">Portal</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-6xl mx-auto px-4 overflow-x-auto">
          <nav className="flex gap-1 border-t border-slate-800 pt-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'border-emerald-400 text-emerald-300'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm">
          <div
            className={`px-4 py-3 rounded-xl shadow-lg text-sm font-semibold flex items-center gap-2 border ${
              toast.type === 'error'
                ? 'bg-rose-600 text-white border-rose-700'
                : 'bg-emerald-700 text-white border-emerald-800'
            }`}
          >
            {toast.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{toast.msg}</span>
          </div>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-4 pt-5 space-y-5">
        {/* ================= TAB 1: LIVE TODAY ================= */}
        {tab === 'today' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Daily Attendance Sheet</h2>
                <p className="text-xs text-slate-500">Live check-ins, late arrivals, bunking flags, and proof selfies</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-700"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => loadToday(selectedDate)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingToday ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {/* KPI Cards */}
            {todayData?.summary && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                  <div className="text-xs font-medium text-slate-500">Total Workers</div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{todayData.summary.totalWorkers}</div>
                </div>
                <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-200 shadow-xs">
                  <div className="text-xs font-medium text-emerald-800">Present Today</div>
                  <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                    {todayData.summary.presentCount}
                    <span className="text-xs font-semibold text-emerald-600 ml-1">
                      ({todayData.summary.checkedInNow} on site)
                    </span>
                  </div>
                </div>
                <div className="bg-amber-50 rounded-2xl p-4 border border-amber-200 shadow-xs">
                  <div className="text-xs font-medium text-amber-800">Late Arrivals</div>
                  <div className="text-2xl font-extrabold text-amber-700 mt-1">{todayData.summary.lateCount}</div>
                </div>
                <div className="bg-rose-50 rounded-2xl p-4 border border-rose-200 shadow-xs">
                  <div className="text-xs font-medium text-rose-800">Absent / Early Out</div>
                  <div className="text-2xl font-extrabold text-rose-700 mt-1">
                    {todayData.summary.absentCount + todayData.summary.earlyOutOrHalfCount}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('audit')}
                  className="bg-slate-900 text-left rounded-2xl p-4 border border-slate-800 shadow-xs hover:bg-slate-800 transition col-span-2 sm:col-span-1 cursor-pointer"
                >
                  <div className="text-xs font-medium text-rose-300 flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Blocked Cheats
                  </div>
                  <div className="text-2xl font-extrabold text-white mt-1">
                    {todayData.summary.blockedAttemptsToday}
                  </div>
                </button>
              </div>
            )}

            {/* Attendance Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Worker</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Check-In</th>
                      <th className="px-4 py-3 font-semibold">Check-Out</th>
                      <th className="px-4 py-3 font-semibold">Worked</th>
                      <th className="px-4 py-3 font-semibold">Proof Selfie</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {!todayData || todayData.rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-400 text-sm">
                          No active workers yet. Go to <strong>Workers &amp; Face ID</strong> to register your team.
                        </td>
                      </tr>
                    ) : (
                      todayData.rows.map((row) => (
                        <tr key={row.workerId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              {row.avatarUrl ? (
                                <img
                                  src={row.avatarUrl}
                                  alt={row.name}
                                  className="w-9 h-9 rounded-full object-cover border border-slate-200"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center">
                                  {row.name.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <div className="font-semibold text-slate-900">{row.name}</div>
                                <div className="text-xs text-slate-500 font-mono">
                                  {row.workerCode} • {row.role}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col items-start gap-1">
                              <StatusBadge status={row.status} />
                              {row.record?.late_minutes > 0 && (
                                <span className="text-[11px] text-amber-700 font-medium">
                                  +{row.record.late_minutes} min late
                                </span>
                              )}
                              {(row.record?.check_in_simulated_gps === 1 || row.record?.check_out_simulated_gps === 1) && (
                                <span className="text-[10px] font-bold uppercase text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                                  Test GPS
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            {row.record?.check_in_time ? (
                              <div>
                                <div className="font-bold text-slate-900">{fmtTime(row.record.check_in_time)}</div>
                                <div className="text-slate-500">
                                  {row.record.check_in_distance_m}m • Face {row.record.check_in_face_distance}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            {row.record?.check_out_time ? (
                              <div>
                                <div className="font-bold text-slate-900">{fmtTime(row.record.check_out_time)}</div>
                                <div className="text-slate-500">{row.record.check_out_distance_m}m</div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                            {fmtHours(row.record?.worked_minutes)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              {row.record?.check_in_photo && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewPhoto({
                                      url: row.record.check_in_photo,
                                      title: `${row.name} — Check-In (${fmtTime(row.record.check_in_time)})`,
                                    })
                                  }
                                  className="relative group cursor-pointer"
                                  title="View Check-In Selfie"
                                >
                                  <img
                                    src={row.record.check_in_photo}
                                    alt="In"
                                    className="w-10 h-10 rounded-lg object-cover border border-emerald-300"
                                  />
                                  <span className="absolute bottom-0 inset-x-0 bg-emerald-700/80 text-[9px] text-white text-center rounded-b-lg">
                                    IN
                                  </span>
                                </button>
                              )}
                              {row.record?.check_out_photo && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewPhoto({
                                      url: row.record.check_out_photo,
                                      title: `${row.name} — Check-Out (${fmtTime(row.record.check_out_time)})`,
                                    })
                                  }
                                  className="relative group cursor-pointer"
                                  title="View Check-Out Selfie"
                                >
                                  <img
                                    src={row.record.check_out_photo}
                                    alt="Out"
                                    className="w-10 h-10 rounded-lg object-cover border border-amber-300"
                                  />
                                  <span className="absolute bottom-0 inset-x-0 bg-amber-700/80 text-[9px] text-white text-center rounded-b-lg">
                                    OUT
                                  </span>
                                </button>
                              )}
                              {!row.record?.check_in_photo && !row.record?.check_out_photo && (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 2: WORKERS & FACE ENROLLMENT ================= */}
        {tab === 'workers' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Workers &amp; Face ID Enrollment</h2>
                <p className="text-xs text-slate-500">
                  Register workers and scan 3 face angles so nobody can proxy check-in for them
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateWorker}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Worker
              </button>
            </div>

            {loadingWorkers ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-emerald-700" />
              </div>
            ) : workers.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
                <Users className="w-10 h-10 text-slate-300 mx-auto" />
                <h3 className="font-bold text-slate-700">No workers added yet</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Add your first cotton godown worker and enroll their Face ID right from your camera or photo.
                </p>
                <button
                  type="button"
                  onClick={openCreateWorker}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add First Worker
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {workers.map((w) => (
                  <div
                    key={w.id}
                    className={`bg-white rounded-2xl p-4 border shadow-xs flex flex-col justify-between gap-3 ${
                      w.active ? 'border-slate-200' : 'border-slate-200 opacity-65 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {w.avatarUrl ? (
                        <img
                          src={w.avatarUrl}
                          alt={w.name}
                          className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-xl bg-emerald-100 text-emerald-800 font-bold text-base flex items-center justify-center shrink-0">
                          {w.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <h3 className="font-bold text-slate-900 truncate">{w.name}</h3>
                          <span className="font-mono text-[11px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {w.workerCode}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">{w.role}</p>
                        {w.phone && <p className="text-xs text-slate-500 font-mono mt-0.5">{w.phone}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {w.faceEnrolled ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                              <ScanFace className="w-3 h-3" />
                              Face ID ({w.faceSampleCount} scans)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                              <AlertTriangle className="w-3 h-3" />
                              Face Not Enrolled
                            </span>
                          )}
                          {!w.active && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-600">
                              Inactive
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setEnrollTarget(w)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-xs cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        {w.faceEnrolled ? 'Re-scan Face' : 'Enroll Face ID'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditWorker(w)}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                        title="Edit Worker"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWorkerActive(w)}
                        className="px-2.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
                      >
                        {w.active ? 'Pause' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteWorker(w)}
                        className="p-2 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                        title="Delete Worker"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: REPORTS & CSV EXPORT ================= */}
        {tab === 'reports' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
                  <input
                    type="date"
                    value={reportFrom}
                    onChange={(e) => setReportFrom(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
                  <input
                    type="date"
                    value={reportTo}
                    onChange={(e) => setReportTo(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Worker</label>
                  <select
                    value={reportWorkerId}
                    onChange={(e) => setReportWorkerId(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">All Workers</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.workerCode})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={loadReports}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Apply Filter
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReportFrom(localToday());
                    setReportTo(localToday());
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportFrom(daysAgo(6));
                    setReportTo(localToday());
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  7 Days
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportFrom(daysAgo(29));
                    setReportTo(localToday());
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  30 Days
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export CSV / Excel
                </button>
              </div>
            </div>

            {loadingReport ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-emerald-700" />
              </div>
            ) : reportData ? (
              <>
                {/* Worker Bunking & Attendance Summary */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                    <h3 className="font-bold text-sm text-slate-800">
                      Worker Attendance &amp; Bunking Summary ({reportData.from} to {reportData.to} • {reportData.totalDays}{' '}
                      {reportData.totalDays === 1 ? 'day' : 'days'})
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50/60 border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Worker</th>
                          <th className="px-4 py-2.5">Attendance %</th>
                          <th className="px-4 py-2.5">Present</th>
                          <th className="px-4 py-2.5">Late</th>
                          <th className="px-4 py-2.5">Early / Half</th>
                          <th className="px-4 py-2.5">Missed Out</th>
                          <th className="px-4 py-2.5">Absent</th>
                          <th className="px-4 py-2.5">Total Hours</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reportData.workerSummary.map((w) => (
                          <tr key={w.workerId} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{w.name}</div>
                              <div className="text-xs text-slate-500 font-mono">
                                {w.workerCode} • {w.role}
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`font-mono font-bold text-xs px-2 py-0.5 rounded-full ${
                                  w.attendanceRate >= 85
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : w.attendanceRate >= 60
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {w.attendanceRate}%
                              </span>
                            </td>
                            <td className="px-4 py-2.5 font-mono font-semibold text-emerald-700">{w.presentDays}</td>
                            <td className="px-4 py-2.5 font-mono text-amber-700">{w.lateDays}</td>
                            <td className="px-4 py-2.5 font-mono text-rose-700">{w.earlyOutOrHalfDays}</td>
                            <td className="px-4 py-2.5 font-mono text-red-700">{w.missedCheckouts}</td>
                            <td className="px-4 py-2.5 font-mono text-slate-500">{w.absentDays}</td>
                            <td className="px-4 py-2.5 font-mono font-semibold">{fmtHours(w.totalWorkedMinutes)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Detailed Records */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                    <h3 className="font-bold text-sm text-slate-800">
                      Detailed Check-In / Out Logs ({reportData.records.length})
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50/60 border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Worker</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">In</th>
                          <th className="px-4 py-2.5">Out</th>
                          <th className="px-4 py-2.5">Hours</th>
                          <th className="px-4 py-2.5">GPS Dist</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reportData.records.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                              No attendance records in this date range.
                            </td>
                          </tr>
                        ) : (
                          reportData.records.map((r) => (
                            <tr key={r.id}>
                              <td className="px-4 py-2.5 font-mono text-xs">{r.work_date}</td>
                              <td className="px-4 py-2.5 font-semibold text-slate-900">
                                {r.worker_name} <span className="text-xs text-slate-400 font-mono">({r.worker_code})</span>
                              </td>
                              <td className="px-4 py-2.5">
                                <StatusBadge status={r.status} />
                              </td>
                              <td className="px-4 py-2.5 font-mono text-xs">{fmtTime(r.check_in_time)}</td>
                              <td className="px-4 py-2.5 font-mono text-xs">{fmtTime(r.check_out_time)}</td>
                              <td className="px-4 py-2.5 font-mono text-xs font-semibold">{fmtHours(r.worked_minutes)}</td>
                              <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                                {r.check_in_distance_m !== null ? `${r.check_in_distance_m}m` : '—'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}

        {/* ================= TAB 4: CHEAT & SECURITY AUDIT LOG ================= */}
        {tab === 'audit' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-rose-600" />
                  Blocked Cheat &amp; Suspicious Attempts Log
                </h2>
                <p className="text-xs text-slate-500">
                  Every out-of-godown GPS check-in, Face ID proxy mismatch, or photo spoof attempt is caught here
                </p>
              </div>
              <button
                type="button"
                onClick={loadAudit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Worker Claimed</th>
                      <th className="px-4 py-3">Violation</th>
                      <th className="px-4 py-3">Details</th>
                      <th className="px-4 py-3">Captured Photo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                          No blocked or suspicious attempts recorded yet.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-rose-50/40">
                          <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {log.created_at}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {log.worker_name || 'Unknown'}
                            <div className="text-[11px] text-slate-500 font-normal">{log.action}</div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={log.reason_code} />
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 max-w-sm">
                            <p>{log.message}</p>
                            <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                              {log.distance_m !== null && `Dist: ${log.distance_m}m `}
                              {log.face_distance !== null && `• Face dist: ${log.face_distance}`}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {log.photo_url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPhoto({
                                    url: log.photo_url,
                                    title: `Blocked: ${log.worker_name} (${log.reason_code})`,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <img
                                  src={log.photo_url}
                                  alt="Attempt"
                                  className="w-11 h-11 rounded-lg object-cover border border-rose-300"
                                />
                                <Eye className="w-4 h-4 text-slate-400" />
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 5: GODOWN GEOFENCE & SETTINGS ================= */}
        {tab === 'settings' && settings && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form onSubmit={handleSaveSettings} className="lg:col-span-2 space-y-5">
              {/* Map Card */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                      <MapPin className="w-5 h-5 text-emerald-700" />
                      Godown GPS Geofence Pin
                    </h2>
                    <p className="text-xs text-slate-500">
                      Workers can ONLY check in / check out inside the green circle on the map
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={locatingGodown}
                    onClick={handleUseCurrentLocation}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                  >
                    {locatingGodown ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
                    Use My Current Location
                  </button>
                </div>

                <GeofenceMap
                  lat={Number(settings.godownLat)}
                  lng={Number(settings.godownLng)}
                  radiusM={Number(settings.godownRadiusM)}
                  onSelectLocation={(lat, lng) =>
                    setSettings((prev) => ({ ...prev, godownLat: lat, godownLng: lng }))
                  }
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Godown Name</label>
                    <input
                      type="text"
                      value={settings.godownName}
                      onChange={(e) => setSettings({ ...settings, godownName: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Latitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={settings.godownLat}
                      onChange={(e) => setSettings({ ...settings, godownLat: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Longitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={settings.godownLng}
                      onChange={(e) => setSettings({ ...settings, godownLng: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>Allowed Geofence Radius</span>
                      <span className="font-mono text-emerald-700">{settings.godownRadiusM} meters</span>
                    </div>
                    <input
                      type="range"
                      min="25"
                      max="500"
                      step="5"
                      value={settings.godownRadiusM}
                      onChange={(e) => setSettings({ ...settings, godownRadiusM: Number(e.target.value) })}
                      className="w-full accent-emerald-700"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>Max GPS Error Tolerance</span>
                      <span className="font-mono text-slate-700">±{settings.maxGpsAccuracyM} meters</span>
                    </div>
                    <input
                      type="range"
                      min="30"
                      max="500"
                      step="10"
                      value={settings.maxGpsAccuracyM}
                      onChange={(e) => setSettings({ ...settings, maxGpsAccuracyM: Number(e.target.value) })}
                      className="w-full accent-slate-700"
                    />
                  </div>
                </div>
              </div>

              {/* Anti-Cheat & Shift Timing Card */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
                <h3 className="font-extrabold text-base text-slate-900">Shift Rules &amp; Face ID Anti-Cheating</h3>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Shift Start</label>
                    <input
                      type="time"
                      value={settings.shiftStart}
                      onChange={(e) => setSettings({ ...settings, shiftStart: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Shift End</label>
                    <input
                      type="time"
                      value={settings.shiftEnd}
                      onChange={(e) => setSettings({ ...settings, shiftEnd: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Grace (min)</label>
                    <input
                      type="number"
                      min="0"
                      max="120"
                      value={settings.graceMinutes}
                      onChange={(e) => setSettings({ ...settings, graceMinutes: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Full Day (hrs)</label>
                    <input
                      type="number"
                      min="1"
                      max="16"
                      step="0.5"
                      value={settings.minFullDayHours}
                      onChange={(e) => setSettings({ ...settings, minFullDayHours: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                    <span>Face ID Match Strictness (Lower = Stricter)</span>
                    <span className="font-mono text-emerald-700">{settings.faceMatchThreshold}</span>
                  </div>
                  <input
                    type="range"
                    min="0.38"
                    max="0.56"
                    step="0.01"
                    value={settings.faceMatchThreshold}
                    onChange={(e) => setSettings({ ...settings, faceMatchThreshold: Number(e.target.value) })}
                    className="w-full accent-emerald-700"
                  />
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>0.38 (Very Strict)</span>
                    <span>0.48 (Recommended)</span>
                    <span>0.56 (Relaxed)</span>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2">
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.requireLiveness)}
                      onChange={(e) => setSettings({ ...settings, requireLiveness: e.target.checked })}
                      className="mt-0.5 w-4 h-4 accent-emerald-700"
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">Require Active Liveness Check (Recommended)</div>
                      <div className="text-xs text-slate-500">
                        Asks workers to blink or turn their head live so nobody can hold up a phone photo.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50/50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.allowSimulatedGps)}
                      onChange={(e) => setSettings({ ...settings, allowSimulatedGps: e.target.checked })}
                      className="mt-0.5 w-4 h-4 accent-amber-600"
                    />
                    <div>
                      <div className="text-sm font-semibold text-amber-900">Allow Test / Simulated GPS (Desktop Testing Only)</div>
                      <div className="text-xs text-amber-800">
                        Keep OFF for real godown operations. Turn ON only while testing on a PC without GPS; marks logs as TEST GPS.
                      </div>
                    </div>
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm shadow-xs cursor-pointer"
                  >
                    {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save Godown Settings
                  </button>
                </div>
              </div>
            </form>

            {/* Manager Password Card */}
            <div className="space-y-5">
              <form onSubmit={handleChangePassword} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3.5">
                <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-slate-700" />
                  Manager Password
                </h3>
                <p className="text-xs text-slate-500">
                  Change the manager login password so workers cannot alter GPS rules or attendance logs.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Current Password</label>
                  <input
                    type="password"
                    required
                    value={pwForm.currentPassword}
                    onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">New Password (min 6 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={pwForm.newPassword}
                    onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPw}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  {savingPw && <Loader2 className="w-4 h-4 animate-spin" />}
                  Update Password
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* ================= MODAL: ADD / EDIT WORKER ================= */}
      {showAddWorker && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base text-slate-900">
                {editingWorker ? 'Edit Worker Profile' : 'Add New Worker'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddWorker(false)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleSaveWorker} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={workerForm.name}
                  onChange={(e) => setWorkerForm({ ...workerForm, name: e.target.value })}
                  placeholder="e.g. Muhammad Bilal"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Worker Code</label>
                  <input
                    type="text"
                    value={workerForm.workerCode}
                    onChange={(e) => setWorkerForm({ ...workerForm, workerCode: e.target.value })}
                    placeholder="Auto (NJ-001)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Role</label>
                  <select
                    value={workerForm.role}
                    onChange={(e) => setWorkerForm({ ...workerForm, role: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={workerForm.phone}
                    onChange={(e) => setWorkerForm({ ...workerForm, phone: e.target.value })}
                    placeholder="0300-1234567"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Daily Wage (Optional)</label>
                  <input
                    type="number"
                    min="0"
                    value={workerForm.dailyWage}
                    onChange={(e) => setWorkerForm({ ...workerForm, dailyWage: e.target.value })}
                    placeholder="e.g. 1500"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddWorker(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingWorker}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold cursor-pointer"
                >
                  {savingWorker && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingWorker ? 'Save Changes' : 'Add & Enroll Face ID'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: ENROLL FACE ID ================= */}
      {enrollTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-3 my-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                  <ScanFace className="w-5 h-5 text-emerald-700" />
                  Enroll Face ID: {enrollTarget.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Capture 3 angles (straight, slight left, slight right) for reliable matching in godown lighting
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnrollTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <FaceCamera
              mode="enroll"
              busy={savingWorker}
              onCaptured={handleFaceEnrolled}
              onCancel={() => setEnrollTarget(null)}
            />
          </div>
        </div>
      )}

      {/* ================= MODAL: PROOF PHOTO PREVIEW ================= */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-bold text-sm text-slate-900 truncate">{previewPhoto.title}</h4>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-600" />
              </button>
            </div>
            <img src={previewPhoto.url} alt={previewPhoto.title} className="w-full max-h-[70vh] object-contain bg-slate-950" />
          </div>
        </div>
      )}
    </div>
  );
}
