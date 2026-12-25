const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const uri = process.env.MONGODB_URI || process.env.DB_CONNECT;
if (!uri) {
  console.error('[Backup] Missing MONGODB_URI or DB_CONNECT in environment/.env');
  process.exit(1);
}

const backupsDir = path.join(__dirname, '..', 'backups');
if (!fs.existsSync(backupsDir)) {
  fs.mkdirSync(backupsDir, { recursive: true });
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outFile = path.join(backupsDir, `telitrip-mongo-${stamp}.gz`);

console.log(`[Backup] Starting mongodump -> ${outFile}`);
const res = spawnSync('mongodump', [`--uri=${uri}`, `--archive=${outFile}`, '--gzip'], {
  stdio: 'inherit'
});

if (res.error) {
  if (res.error.code === 'ENOENT') {
    console.error('[Backup] `mongodump` CLI not found. Install MongoDB Database Tools or use the GitHub Actions daily backup workflow (.github/workflows/mongodb-backup.yml).');
  } else {
    console.error('[Backup] Failed to run mongodump:', res.error.message);
  }
  process.exit(1);
}

if (res.status !== 0) {
  console.error(`[Backup] mongodump exited with code ${res.status}`);
  process.exit(res.status || 1);
}

const sizeMb = (fs.statSync(outFile).size / (1024 * 1024)).toFixed(2);
console.log(`[Backup] Completed successfully (${sizeMb} MB): ${outFile}`);
