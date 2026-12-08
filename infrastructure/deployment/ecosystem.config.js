module.exports = {
  apps: [
    {
      name: 'radhix-api',
      cwd: '/opt/radhix-marketing-hub/apps/backend',
      script: 'dist/main.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '750M',
      env_file: '/opt/radhix-marketing-hub/.env',
      env: {
        NODE_ENV: 'production',
      },
      out_file: '/var/log/radhix-marketing-hub/api-out.log',
      error_file: '/var/log/radhix-marketing-hub/api-err.log',
      merge_logs: true,
      kill_timeout: 10000,
    },
    {
      name: 'radhix-worker',
      cwd: '/opt/radhix-marketing-hub/apps/backend',
      script: 'dist/worker.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '750M',
      env_file: '/opt/radhix-marketing-hub/.env',
      env: {
        NODE_ENV: 'production',
      },
      out_file: '/var/log/radhix-marketing-hub/worker-out.log',
      error_file: '/var/log/radhix-marketing-hub/worker-err.log',
      merge_logs: true,
      kill_timeout: 15000,
    },
  ],
};
