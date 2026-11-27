const os = require('os');
const express = require('express');
const Redis = require('ioredis');

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT) || 4000;
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
const REDIS_HOST = process.env.REDIS_HOST || 'redis';
const REDIS_PORT = Number(process.env.REDIS_PORT) || 6379;
const APP_SECRET_TOKEN = process.env.APP_SECRET_TOKEN || 'local-dev-secret';

const TASKS_KEY = 'devops:tasks';

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true,
  maxRetriesPerRequest: 2,
  retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
});

redis.on('error', (err) => {
  console.error(`[task-service] Redis error: ${err.message}`);
});

let isShuttingDown = false;

app.get('/healthz', (_req, res) => {
  res.status(200).json({
    status: 'alive',
    service: 'task-service',
    pod: os.hostname(),
  });
});

app.get('/readyz', async (_req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({ status: 'shutting_down' });
  }

  try {
    await redis.ping();
    return res.status(200).json({
      status: 'ready',
      service: 'task-service',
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

app.get('/tasks', async (_req, res) => {
  try {
    const raw = await redis.lrange(TASKS_KEY, 0, -1);
    const tasks = raw.map((item) => JSON.parse(item));
    res.json({
      taskServicePod: os.hostname(),
      logLevel: LOG_LEVEL,
      secretConfigured: Boolean(APP_SECRET_TOKEN),
      count: tasks.length,
      tasks,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tasks', details: err.message });
  }
});

app.post('/tasks', async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!title) {
    return res.status(400).json({ error: 'Task title is required' });
  }

  const task = {
    id: Date.now().toString(36),
    title,
    createdAt: new Date().toISOString(),
    createdByPod: os.hostname(),
  };

  try {
    await redis.lpush(TASKS_KEY, JSON.stringify(task));
    res.status(201).json({
      taskServicePod: os.hostname(),
      task,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save task', details: err.message });
  }
});

const server = app.listen(PORT, () => {
  console.log(`[task-service] listening on port ${PORT} (pod: ${os.hostname()}, logLevel: ${LOG_LEVEL})`);
});

process.on('SIGTERM', () => {
  console.log('[task-service] SIGTERM received, draining connections...');
  isShuttingDown = true;
  server.close(() => {
    redis.disconnect();
    process.exit(0);
  });
});
