const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const cors = require('cors');
const { IS_POSTGRES, IS_VERCEL, UPLOADS_DIR, ensureInit } = require('./db');

const authRoutes = require('./routes/auth');
const settingsRoutes = require('./routes/settings');
const workersRoutes = require('./routes/workers');
const attendanceRoutes = require('./routes/attendance');
const reportsRoutes = require('./routes/reports');

const app = express();

app.use(cors());
app.use(express.json({ limit: '4mb' }));

// Ensure database schema & default settings are initialized (important for serverless cold starts)
app.use('/api', async (req, res, next) => {
  try {
    await ensureInit();
    next();
  } catch (err) {
    console.error('Database initialization error:', err);
    res.status(500).json({
      error: err.message || 'Database connection failed. Check DATABASE_URL environment variable.',
    });
  }
});

// Local static uploads (when running locally on SQLite)
if (!IS_VERCEL && fs.existsSync(UPLOADS_DIR)) {
  app.use('/uploads', express.static(UPLOADS_DIR));
}

// API routes
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'nasir-jump-attendance',
    database: IS_POSTGRES ? 'postgresql' : 'sqlite',
    runtime: IS_VERCEL ? 'vercel-serverless' : 'node-server',
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/workers', workersRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/reports', reportsRoutes);

// Serve built React app when running as a standalone Node server (local / Railway / Render)
if (!IS_VERCEL) {
  const clientDist = path.join(__dirname, '..', 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('/{*splat}', (req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        return res.status(404).json({ error: 'Not found' });
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }
}

// Global error handler
app.use((err, req, res, next) => {
  console.error('API Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error.',
  });
});

module.exports = app;
