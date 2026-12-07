import React, { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Loader2, ShieldCheck, Warehouse } from 'lucide-react';
import { api, setAdminToken } from '../lib/api';

export default function AdminLogin({ onSuccess, onBack }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [authInfo, setAuthInfo] = useState({ godownName: 'Nasir Jump Cotton Godown', usingDefaultPassword: false });

  useEffect(() => {
    api.getAuthStatus().then(setAuthInfo).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login(password);
      setAdminToken(res.token);
      onSuccess();
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-md border border-slate-200 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Worker Portal
          </button>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="w-4 h-4" />
            Manager Access
          </span>
        </div>

        <div className="text-center space-y-1.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-white mx-auto flex items-center justify-center shadow">
            <Warehouse className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold text-slate-900">{authInfo.godownName}</h1>
          <p className="text-xs text-slate-500">Sign in to manage workers, GPS geofence &amp; reports</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Manager Password</label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter manager password"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600 text-sm"
              />
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-400 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Sign In to Dashboard
          </button>
        </form>

        {authInfo.usingDefaultPassword && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <strong>First-time setup:</strong> Default password is{' '}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-bold">nasir1234</code>. Change it in Settings after signing in.
          </div>
        )}
      </div>
    </div>
  );
}
