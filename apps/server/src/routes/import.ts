import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { ImportInputError, ImportService } from '../services/import.service.js';
import type { IImportBatchRepo } from '../repos/interfaces.js';
import { getSession, requireOrderCreator } from '../auth.js';
import { z } from 'zod';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

export function importRoutes(app: FastifyInstance, importService: ImportService, batchRepo: IImportBatchRepo) {
  app.register(multipart, { limits: { fileSize: MAX_FILE_SIZE } });

  app.post('/api/import/parse', async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.status(400).send({ error: 'Файл не загружен' });

    const buffer = await file.toBuffer();
    try {
      return await importService.parseFile(buffer, file.filename);
    } catch (error) {
      if (error instanceof ImportInputError) return reply.code(400).send({ error: error.message });
      throw error;
    }
  });

  app.post('/api/import/run', { preHandler: requireOrderCreator }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.status(400).send({ error: 'Файл не загружен' });

    const buffer = await file.toBuffer();

    const mappingField = file.fields?.mapping;
    let mapping: unknown;
    try {
      if (mappingField && 'value' in mappingField && typeof mappingField.value === 'string') {
        mapping = JSON.parse(mappingField.value);
      }
    } catch {
      return reply.code(400).send({ error: 'Некорректное сопоставление колонок' });
    }

    const parsed = z.record(z.string()).safeParse(mapping);
    if (!parsed.success) return reply.code(400).send({ error: 'Укажите сопоставление колонок' });
    try {
      return await importService.runImport(buffer, file.filename, parsed.data, {
        type: 'user',
        id: getSession(req).userId,
      });
    } catch (error) {
      if (error instanceof ImportInputError) return reply.code(400).send({ error: error.message });
      throw error;
    }
  });

  app.get('/api/import/batches', async () => {
    return batchRepo.list();
  });

  app.get('/api/import/batches/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const batch = await batchRepo.getById(Number(id));
    if (!batch) return reply.status(404).send({ error: 'Пакет не найден' });
    return batch;
  });
}
