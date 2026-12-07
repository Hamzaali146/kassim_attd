const app = require('./app');
const { IS_POSTGRES, ensureInit } = require('./db');

const PORT = Number(process.env.PORT) || 3001;

ensureInit()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`\n✅ Nasir Jump Attendance Server running on http://localhost:${PORT}`);
      console.log(`   Database: ${IS_POSTGRES ? 'PostgreSQL (cloud)' : 'SQLite (local)'}`);
      console.log(`   Default manager password (until changed): nasir1234\n`);
    });
  })
  .catch((err) => {
    console.error('❌ Failed to initialize database:', err);
    process.exit(1);
  });
