const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const routes = require('./routes');
const { UPLOAD_DIR } = require('./middleware/upload');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const createApp = () => {
	const app = express();
	app.set('trust proxy', 1);
	app.use(
		helmet({
			crossOriginResourcePolicy: { policy: 'cross-origin' },
			contentSecurityPolicy: {
				directives: {
					defaultSrc: ["'self'"],
					imgSrc: ["'self'", 'data:', 'blob:'],
					mediaSrc: ["'self'", 'data:', 'blob:'],
					connectSrc: ["'self'", 'ws:', 'wss:', 'https:'],
					scriptSrc: ["'self'"],
					styleSrc: ["'self'", "'unsafe-inline'"],
				},
			},
		})
	);
	app.use(cors({ origin: env.clientOrigins, credentials: true }));
	app.use(express.json({ limit: '100kb' }));
	// Uploaded files: never let a browser guess a type and run it
	app.use('/uploads', express.static(UPLOAD_DIR, { setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') }));
	app.use('/api', routes);

	const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
	if (env.isProd && fs.existsSync(path.join(clientDist, 'index.html'))) {
		app.use(express.static(clientDist));
		app.get('*', (req, res, next) => {
			if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/socket.io')) return next();
			res.sendFile(path.join(clientDist, 'index.html'));
		});
	}

	app.use(notFound);
	app.use(errorHandler);
	return app;
};

module.exports = createApp;
