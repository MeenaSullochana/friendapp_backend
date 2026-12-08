const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const connectDB = require('./config/db');
const config = require('./config');
const { initSockets } = require('./sockets');

const start = async () => {
  await connectDB();

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: config.corsAllowAll ? true : [...config.allowedOrigins, /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i],
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  app.set('io', io);
  initSockets(io);

  server.listen(config.port, () => {
    console.log(`FriendApp API running on port ${config.port}`);
    console.log(`Swagger docs: http://localhost:${config.port}/api/docs`);
  });
};

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
