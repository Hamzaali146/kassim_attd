const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { IS_POSTGRES, IS_VERCEL, UPLOADS_DIR } = require('./db');

const MAX_BYTES = 1.5 * 1024 * 1024; // 1.5 MB

function saveBase64Photo(dataUrl, prefix = 'snap') {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
  if (!match) return '';

  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_BYTES) return '';

  // On Vercel / cloud PostgreSQL, filesystem is ephemeral — store compact JPEG data URL directly in DB
  if (IS_POSTGRES || IS_VERCEL) {
    return dataUrl;
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, buffer);
  return `/uploads/${filename}`;
}

module.exports = {
  saveBase64Photo,
};
