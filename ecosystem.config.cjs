module.exports = {
  apps: [
    {
      name: 'service-desk',
      script: 'apps/server/dist/index.js',
      node_args: '--env-file=.env',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      instances: 1,
      autorestart: true,
      max_memory_restart: '256M',
    },
  ],
};
