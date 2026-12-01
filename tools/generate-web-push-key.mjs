import { generateKeyPairSync } from 'node:crypto';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
console.log(`WEB_PUSH_PRIVATE_KEY=${privateKey.export({ format: 'jwk' }).d}`);
