const http = require('http');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const app = require('./app');
const userModel = require('./models/user.model');
const blacklistTokenModel = require('./models/blacklistToken.model');
const { corsOriginValidator } = require('./config/cors.config');
const { startEmailLifecycleScheduler } = require('./services/emailScheduler.service');
const { startScheduledReportRunner } = require('./services/scheduledReportRunner.service');
const { startUnpaidAutoCancelScheduler } = require('./services/unpaidAutoCancel.service');
const { startDailyRiskSummaryScheduler } = require('./services/dailyRiskSummary.service');
const { syncEmailTemplatesIfNeeded } = require('./scripts/seedEmailTemplates');

const port = process.env.PORT || 3000;

const server = http.createServer(app);
server.requestTimeout = 180000;
server.keepAliveTimeout = 65000;

// Socket.IO setup with CORS matching frontend + strict resource guardrails
const io = new Server(server, {
  cors: {
    origin: corsOriginValidator,
    credentials: true,
    methods: ['GET', 'POST']
  },
  transports: ['polling', 'websocket'],
  pingInterval: 25000,
  pingTimeout: 20000,
  maxHttpBufferSize: 64 * 1024
});

// Authenticate every socket with JWT before allocating rooms/listeners
const STAFF_ROLES = new Set(['admin', 'super_admin', 'staff', 'support']);
const MAX_SOCKETS_PER_USER = 4;
const userSockets = new Map();

io.use(async (socket, next) => {
  try {
    if (!process.env.JWT_SECRET) {
      return next(new Error('Unauthorized'));
    }
    const rawToken = socket.handshake.auth?.token;
    const token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!token || token.split('.').length !== 3) {
      return next(new Error('Unauthorized'));
    }

    const isBlacklisted = await blacklistTokenModel.findOne({ token }).lean();
    if (isBlacklisted) {
      return next(new Error('Unauthorized'));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded?._id || decoded?.id;
    if (!userId) {
      return next(new Error('Unauthorized'));
    }

    const user = await userModel
      .findById(userId)
      .select('_id role status isDeleted')
      .lean();
    if (!user || user.isDeleted || (user.status && user.status !== 'active')) {
      return next(new Error('Unauthorized'));
    }

    socket.user = {
      id: String(user._id),
      role: user.role || 'user'
    };
    return next();
  } catch {
    return next(new Error('Unauthorized'));
  }
});

// Scoped rooms + per-user socket cap
io.on('connection', (socket) => {
  const { id: userId, role } = socket.user;

  let socketSet = userSockets.get(userId);
  if (!socketSet) {
    socketSet = new Set();
    userSockets.set(userId, socketSet);
  }
  while (socketSet.size >= MAX_SOCKETS_PER_USER) {
    const oldest = socketSet.values().next().value;
    socketSet.delete(oldest);
    if (oldest && oldest.id !== socket.id) {
      oldest.disconnect(true);
    }
  }
  socketSet.add(socket);

  socket.join(`user:${userId}`);
  if (STAFF_ROLES.has(role)) {
    socket.join('admins');
  }

  console.log(`[Socket] Client connected: ${socket.id} (user:${userId}, role:${role})`);

  socket.on('disconnect', (reason) => {
    const set = userSockets.get(userId);
    if (set) {
      set.delete(socket);
      if (set.size === 0) userSockets.delete(userId);
    }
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
  startDailyRiskSummaryScheduler();
  setTimeout(() => { syncEmailTemplatesIfNeeded().catch(() => {}); }, 10 * 1000);
});
