import { afterEach, expect, it, vi } from 'vitest';
import { api, ApiError } from './api.js';

afterEach(() => vi.unstubAllGlobals());

it('загружает таблицу с cookie и позволяет браузеру задать multipart boundary', async () => {
  const preview = { headers: ['Название'], preview: [], suggestedMapping: { Название: 'title' } };
  const fetch = vi.fn().mockResolvedValue(Response.json(preview));
  vi.stubGlobal('fetch', fetch);
  const file = new File(['Название\nТест'], 'test.csv');
  await expect(api.import.parse(file)).resolves.toEqual(preview);
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('/api/import/parse');
  expect(init.credentials).toBe('include');
  expect(init.body.get('file')).toBe(file);
  expect(init.headers).toBeUndefined();
});

it('передаёт проверенную сервером ошибку импорта пользователю', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
    Response.json({ error: 'Заголовки колонок должны быть уникальными' }, { status: 400 }),
  ));
  await expect(api.import.parse(new File(['a;a'], 'test.csv'))).rejects.toEqual(
    new ApiError(400, 'Заголовки колонок должны быть уникальными'),
  );
});
