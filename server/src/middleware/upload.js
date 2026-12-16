const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const HttpError = require('../utils/httpError');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const MAX_FILES = 6;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

// Anything that a browser would run (html, svg, js) is not allowed: files are served from this origin
const KIND_BY_MIME = (mime = '') =>
	mime.startsWith('image/') && mime !== 'image/svg+xml'
		? 'image'
		: mime.startsWith('video/')
		? 'video'
		: mime.startsWith('audio/')
		? 'audio'
		: ['application/pdf', 'text/plain', 'application/zip', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(mime)
		? 'file'
		: null;

const storage = multer.diskStorage({
	destination: (_req, _file, cb) => {
		fs.mkdirSync(UPLOAD_DIR, { recursive: true });
		cb(null, UPLOAD_DIR);
	},
	// Random name, original extension (letters/digits only): the original name is kept in the database
	filename: (_req, file, cb) => {
		const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8);
		cb(null, `${crypto.randomUUID()}${ext}`);
	},
});

const attachmentUpload = multer({
	storage,
	limits: { fileSize: MAX_BYTES, files: MAX_FILES },
	fileFilter: (_req, file, cb) => (KIND_BY_MIME(file.mimetype) ? cb(null, true) : cb(new HttpError(400, `"${file.originalname}": this type of file can't be sent`))),
}).array('files', MAX_FILES);

const avatarUpload = multer({
	storage,
	limits: { fileSize: MAX_AVATAR_BYTES, files: 1 },
	fileFilter: (_req, file, cb) =>
		KIND_BY_MIME(file.mimetype) === 'image' ? cb(null, true) : cb(new HttpError(400, 'Avatar must be a PNG, JPG, GIF, or WebP image')),
}).single('avatar');

const removeUploadedFiles = async (attachments = []) => {
	for (const a of attachments) {
		if (!a?.url || !a.url.startsWith('/uploads/')) continue;
		const safeName = path.basename(a.url);
		if (!safeName) continue;
		try {
			await fs.promises.unlink(path.join(UPLOAD_DIR, safeName));
		} catch (err) {
			if (err.code !== 'ENOENT') console.error('[upload] failed to delete file:', err.message);
		}
	}
};

module.exports = { attachmentUpload, avatarUpload, removeUploadedFiles, kindOfMime: (m) => KIND_BY_MIME(m) || 'file', UPLOAD_DIR };
