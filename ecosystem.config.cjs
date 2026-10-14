module.exports = {
  apps: [
    {
      name: 'cockpit-ai',
      script: 'build/server.cjs',
      instances: 1,
      exec_mode: 'fork',
      kill_timeout: 5000,
      env: {
        NODE_ENV: 'production',
        PORT: process.env.PORT || 3000,
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: process.env.PORT || 3000,
      },
      node_args: '--max-old-space-size=1024',
      max_memory_restart: '800M',
      restart_delay: 3000,
      autorestart: true,
      watch: false,
    },
  ],
};
