import { createCipheriv, createECDH, createPrivateKey, ECDH, hkdfSync, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';

export function pushEndpoint(value: string): URL | null {
  try {
    const url = new URL(value);
    const host = url.hostname;
    const allowed = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(host)
      || host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com');
    if (allowed && url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash && url.pathname !== '/') {
      return url;
    }
  } catch {
    // Invalid subscription URLs are rejected.
  }
  return null;
}

export function validPublicKey(value: string) {
  if (!/^[\w-]{87}$/.test(value)) return false;
  try {
    return Buffer.from(ECDH.convertKey(Buffer.from(value, 'base64url'), 'prime256v1')).length === 65;
  } catch {
    return false;
  }
}

export function pushCredentials(privateValue: string, subject: string) {
  const curve = createECDH('prime256v1');
  const privateKey = Buffer.from(privateValue, 'base64url');
  curve.setPrivateKey(privateKey);
  const point = curve.getPublicKey();
  const key = createPrivateKey({ format: 'jwk', key: {
    kty: 'EC', crv: 'P-256', d: privateKey.toString('base64url'),
    x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url'),
  } });
  return { key, publicKey: point.toString('base64url'), subject };
}

export function encryptPush(value: string, receiverKey: string, authSecret: string) {
  const receiver = Buffer.from(receiverKey, 'base64url');
  const sender = createECDH('prime256v1');
  const publicKey = sender.generateKeys();
  const secret = sender.computeSecret(receiver);
  const salt = randomBytes(16);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), receiver, publicKey]);
  const ikm = Buffer.from(hkdfSync('sha256', secret, Buffer.from(authSecret, 'base64url'), info, 32));
  const key = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const encrypted = createCipheriv('aes-128-gcm', key, nonce);
  const header = Buffer.alloc(5);
  header.writeUInt32BE(4096);
  header[4] = publicKey.length;
  return Buffer.concat([salt, header, publicKey, encrypted.update(value), encrypted.update(Buffer.from([2])),
    encrypted.final(), encrypted.getAuthTag()]);
}

export async function sendPush(
  credentials: ReturnType<typeof pushCredentials>, endpoint: URL, receiverKey: string, authSecret: string,
  message: string,
) {
  const token = jwt.sign({ sub: credentials.subject }, credentials.key, {
    algorithm: 'ES256', audience: endpoint.origin, expiresIn: '12h',
  });
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
    headers: {
      Authorization: `vapid t=${token}, k=${credentials.publicKey}`,
      'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
      TTL: '3600',
    },
    body: new Uint8Array(encryptPush(message, receiverKey, authSecret)),
  });
  await response.body?.cancel().catch(() => {});
  return response.status;
}
