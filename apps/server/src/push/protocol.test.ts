import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { afterEach, expect, it, vi } from 'vitest';
import { encryptPush, pushCredentials, pushEndpoint, sendPush } from './protocol.js';

afterEach(() => vi.unstubAllGlobals());

it('шифрует уведомление для ключа браузера и подписывает запрос VAPID', async () => {
  const receiver = createECDH('prime256v1');
  const publicPoint = receiver.generateKeys();
  const auth = randomBytes(16);
  const text = '{"title":"Вам назначен наряд","orderId":1}';
  const encrypted = encryptPush(text, publicPoint.toString('base64url'), auth.toString('base64url'));
  const senderPoint = encrypted.subarray(21, 86);
  const ikm = Buffer.from(hkdfSync('sha256', receiver.computeSecret(senderPoint), auth,
    Buffer.concat([Buffer.from('WebPush: info\0'), publicPoint, senderPoint]), 32));
  const salt = encrypted.subarray(0, 16);
  expect(encrypted.readUInt32BE(16)).toBe(4096);
  expect(encrypted[20]).toBe(65);
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(encrypted.subarray(-16));
  expect(Buffer.concat([decipher.update(encrypted.subarray(86, -16)), decipher.final()]))
    .toEqual(Buffer.concat([Buffer.from(text), Buffer.from([2])]));
  const signing = createECDH('prime256v1');
  signing.generateKeys();
  const credentials = pushCredentials(signing.getPrivateKey().toString('base64url'), 'mailto:test@example.com');
  const endpoint = pushEndpoint('https://fcm.googleapis.com/fcm/send/example')!;
  const fetch = vi.fn(async (_url: URL, options: RequestInit) => {
    const header = new Headers(options.headers).get('Authorization')!;
    const [, token, publicKey] = header.match(/^vapid t=(.+), k=(.+)$/)!;
    expect(publicKey).toBe(credentials.publicKey);
    expect(jwt.verify(token, createPublicKey(credentials.key), { algorithms: ['ES256'], audience: endpoint.origin }))
      .toMatchObject({ sub: 'mailto:test@example.com' });
    expect(options.redirect).toBe('error');
    return new Response(null, { status: 201 });
  });
  vi.stubGlobal('fetch', fetch);
  expect(await sendPush(credentials, endpoint, publicPoint.toString('base64url'), auth.toString('base64url'), text)).toBe(201);
});

it('принимает HTTPS-адрес сервиса подписок и отклоняет сторонние адреса', () => {
  expect(pushEndpoint('https://web.push.apple.com/example')).toBeInstanceOf(URL);
  expect(pushEndpoint('https://example.com/')).toBeNull();
  expect(pushEndpoint('http://fcm.googleapis.com/example')).toBeNull();
});
