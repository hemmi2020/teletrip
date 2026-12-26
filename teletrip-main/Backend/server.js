const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const { corsOriginValidator } = require('./config/cors.config');
const { startEmailLifecycleScheduler } = require('./services/emailScheduler.service');
const { startScheduledReportRunner } = require('./services/scheduledReportRunner.service');
const { startUnpaidAutoCancelScheduler } = require('./services/unpaidAutoCancel.service');

const port = process.env.PORT || 3000;

const server = http.createServer(app);
server.requestTimeout = 180000;
server.keepAliveTimeout = 65000;

// Socket.IO setup with CORS matching frontend
const io = new Server(server, {
  cors: {
    origin: corsOriginValidator,
    credentials: true,
    methods: ['GET', 'POST']
  },
  transports: ['polling', 'websocket']
});

// Socket connection handling
io.on('connection', (socket) => {
  console.log(`[Socket] Client connected: ${socket.id}`);

  socket.on('disconnect', (reason) => {
    console.log(`[Socket] Client disconnected: ${socket.id}, reason: ${reason}`);
  });

  socket.on('error', (error) => {
    console.error(`[Socket] Error from ${socket.id}:`, error);
  });
});

// Make io available globally for other modules to emit events
app.set('io', io);

server.listen(port, () => {
  console.log(`Server is running on port ${port}`);
  console.log(`[Socket] Socket.IO ready on port ${port}`);
  startEmailLifecycleScheduler();
  startScheduledReportRunner();
  startUnpaidAutoCancelScheduler();
});
