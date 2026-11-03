import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { requireAuth } from '../auth.js';
import { ImportService } from '../services/import.service.js';
import type { IImportBatchRepo } from '../repos/interfaces.js';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

export function importRoutes(app: FastifyInstance, importService: ImportService, batchRepo: IImportBatchRepo) {
  app.register(multipart, { limits: { fileSize: MAX_FILE_SIZE } });

  app.post('/api/import/parse', { preHandler: requireAuth }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.status(400).send({ error: 'Файл не загружен' });

    const buffer = await file.toBuffer();
    const result = await importService.parseFile(buffer, file.filename);
    return result;
  });

  app.post('/api/import/run', { preHandler: requireAuth }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.status(400).send({ error: 'Файл не загружен' });

    const buffer = await file.toBuffer();

    const mappingField = file.fields?.mapping;
    let mapping: Record<string, string> = {};
    if (mappingField && 'value' in mappingField) {
      mapping = JSON.parse(mappingField.value as string);
    }

    const { userId } = (req as any).user;
    const batch = await importService.runImport(buffer, file.filename, mapping, {
      type: 'user',
      id: userId,
    });

    return batch;
  });

  app.get('/api/import/batches', { preHandler: requireAuth }, async () => {
    return batchRepo.list();
  });

  app.get('/api/import/batches/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const batch = await batchRepo.getById(Number(id));
    if (!batch) return reply.status(404).send({ error: 'Пакет не найден' });
    return batch;
  });
}
