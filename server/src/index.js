const http = require('http');
const env = require('./config/env');
const connectDB = require('./config/db');
const createApp = require('./app');
const setupSocket = require('./socket');

const start = async () => {
	await connectDB();
	const server = http.createServer(createApp());
	setupSocket(server);
	server.listen(env.port, () => console.log(`[server] listening on http://localhost:${env.port}`));
};

start().catch((err) => {
	console.error('[server] failed to start:', err.message);
	process.exit(1);
});
