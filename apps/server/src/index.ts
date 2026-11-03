import Fastify from 'fastify';

const port = Number(process.env.PORT) || 3000;

const app = Fastify({ logger: false });

app.get('/api/health', async () => ({ status: 'ok' }));

app.listen({ port, host: '0.0.0.0' }).then(() => {
  console.log(`Server listening on http://localhost:${port}`);
});
