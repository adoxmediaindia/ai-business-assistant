import { createServer } from './server.js';
import { env } from './config/env.js';

const app = createServer();

const server = app.listen(env.PORT, env.API_HOST, () => {
  console.log(`
============================================================
🚀 AI Business Assistant API Server Running
------------------------------------------------------------
🌍 Environment: ${env.NODE_ENV}
📡 Host:        ${env.API_HOST}
🔌 Port:        ${env.PORT}
🩺 Health Check: http://${env.API_HOST === '0.0.0.0' ? 'localhost' : env.API_HOST}:${env.PORT}/health
🏢 Niche:        FMCG Distributor SaaS
============================================================
  `);
});

// Graceful Shutdown Handlers
function shutdown(signal: string) {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });

  setTimeout(() => {
    console.error('Forced shutdown due to timeout.');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default server;
