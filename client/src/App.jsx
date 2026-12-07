import React, { useEffect, useState } from 'react';
import { api, getAdminToken, setAdminToken } from './lib/api';
import WorkerPortal from './pages/WorkerPortal';
import AdminLogin from './pages/AdminLogin';
import AdminDashboard from './pages/AdminDashboard';

export default function App() {
  const [view, setView] = useState(() => (window.location.hash === '#/admin' ? 'admin' : 'worker'));
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(false);

  useEffect(() => {
    const onHash = () => {
      setView(window.location.hash === '#/admin' ? 'admin' : 'worker');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (view !== 'admin') return;
    const token = getAdminToken();
    if (!token) {
      setIsAdmin(false);
      return;
    }
    setCheckingAuth(true);
    api
      .checkAdmin()
      .then(() => setIsAdmin(true))
      .catch(() => {
        setAdminToken('');
        setIsAdmin(false);
      })
      .finally(() => setCheckingAuth(false));
  }, [view]);

  const openAdmin = () => {
    window.location.hash = '#/admin';
    setView('admin');
  };

  const openWorker = () => {
    window.location.hash = '';
    setView('worker');
  };

  if (view === 'admin') {
    if (checkingAuth) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-500 text-sm">
          Verifying manager session...
        </div>
      );
    }
    if (!isAdmin) {
      return <AdminLogin onSuccess={() => setIsAdmin(true)} onBack={openWorker} />;
    }
    return <AdminDashboard onBackToPortal={openWorker} onLogout={() => setIsAdmin(false)} />;
  }

  return <WorkerPortal onOpenAdmin={openAdmin} />;
}
