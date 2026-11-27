const os = require('os');
const express = require('express');
const Redis = require('ioredis');

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT) || 3000;
const APP_VERSION = process.env.APP_VERSION || '1.0.0';
const NODE_ENV = process.env.NODE_ENV || 'development';
const TASK_SERVICE_URL = process.env.TASK_SERVICE_URL || 'http://task-service:4000';
const REDIS_HOST = process.env.REDIS_HOST || 'redis';
const REDIS_PORT = Number(process.env.REDIS_PORT) || 6379;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true,
  maxRetriesPerRequest: 2,
  retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
});

redis.on('error', (err) => {
  console.error(`[api-gateway] Redis error: ${err.message}`);
});

let isShuttingDown = false;

// Liveness probe: confirms the Node.js process is responsive
app.get('/healthz', (_req, res) => {
  res.status(200).json({
    status: 'alive',
    service: 'api-gateway',
    pod: os.hostname(),
  });
});

// Readiness probe: verifies dependencies before receiving Ingress/Service traffic
app.get('/readyz', async (_req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({ status: 'shutting_down' });
  }

  try {
    await redis.ping();
    return res.status(200).json({
      status: 'ready',
      service: 'api-gateway',
      redis: 'connected',
      pod: os.hostname(),
    });
  } catch (err) {
    return res.status(503).json({
      status: 'not_ready',
      redis: err.message,
    });
  }
});

app.get('/', (_req, res) => {
  res.json({
    message: 'Welcome to Kubernetes Microservices API Gateway',
    version: APP_VERSION,
    pod: os.hostname(),
    endpoints: ['/healthz', '/readyz', '/api/info', '/api/tasks', '/api/stress?ms=200'],
  });
});

app.get('/api/info', async (_req, res) => {
  let visits = 0;
  try {
    visits = await redis.incr('gateway:visits');
  } catch {
    visits = -1;
  }

  res.json({
    service: 'api-gateway',
    version: APP_VERSION,
    environment: NODE_ENV,
    pod: os.hostname(),
    totalVisits: visits,
  });
});

app.get('/api/tasks', async (_req, res) => {
  try {
    const response = await fetch(`${TASK_SERVICE_URL}/tasks`);
    const data = await response.json();
    res.status(response.status).json({
      gatewayPod: os.hostname(),
      ...data,
    });
  } catch (err) {
    res.status(502).json({
      error: 'Failed to reach task-service',
      details: err.message,
    });
  }
});

app.post('/api/tasks', async (req, res) => {
  try {
    const response = await fetch(`${TASK_SERVICE_URL}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    const data = await response.json();
    res.status(response.status).json({
      gatewayPod: os.hostname(),
      ...data,
    });
  } catch (err) {
    res.status(502).json({
      error: 'Failed to reach task-service',
      details: err.message,
    });
  }
});

// CPU-bound endpoint for demonstrating Kubernetes HPA autoscaling
app.get('/api/stress', (req, res) => {
  const durationMs = Math.min(Math.max(Number(req.query.ms) || 150, 10), 2000);
  const end = Date.now() + durationMs;
  let count = 0;
  while (Date.now() < end) {
    count += Math.sqrt(Math.random() * 1000);
  }
  res.json({
    pod: os.hostname(),
    durationMs,
    computed: Math.round(count),
  });
});

const server = app.listen(PORT, () => {
  console.log(`[api-gateway] v${APP_VERSION} listening on port ${PORT} (pod: ${os.hostname()})`);
});

process.on('SIGTERM', () => {
  console.log('[api-gateway] SIGTERM received, draining connections...');
  isShuttingDown = true;
  server.close(() => {
    redis.disconnect();
    process.exit(0);
  });
});
