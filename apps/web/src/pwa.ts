import { api } from './api.js';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let installPrompt: InstallPrompt | undefined;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event as InstallPrompt;
    window.dispatchEvent(new Event('desk-install-available'));
  });
}

export function installAvailable() {
  return !!installPrompt;
}

export async function installApp() {
  const prompt = installPrompt;
  installPrompt = undefined;
  await prompt?.prompt();
}

let registration: Promise<ServiceWorkerRegistration | undefined> | undefined;
export function registerPwa() {
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    registration ??= navigator.serviceWorker.register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .catch(() => {
        registration = undefined;
        return undefined;
      });
  }
  return registration;
}

export function supportsPush() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function currentSubscription() {
  return (await registerPwa())?.pushManager?.getSubscription();
}

function pushKey(publicKey: string) {
  const decoded = atob(publicKey.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(decoded, (char) => char.charCodeAt(0));
}

function usesKey(subscription: PushSubscription, key: Uint8Array) {
  const value = subscription.options.applicationServerKey;
  return value == null || (value.byteLength === key.length &&
    new Uint8Array(value).every((byte, index) => byte === key[index]));
}

export async function hasPushSubscription(publicKey: string) {
  const subscription = await currentSubscription();
  if (!subscription || !usesKey(subscription, pushKey(publicKey))) return false;
  return (await api.push.subscriptionStatus(subscription.endpoint)).subscribed;
}

export async function enablePush(publicKey: string) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Разрешите уведомления в настройках браузера');
  const worker = await registerPwa();
  if (!worker) throw new Error('Не удалось запустить уведомления');
  const key = pushKey(publicKey);
  let subscription = await worker.pushManager.getSubscription();
  if (subscription && !usesKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  try {
    await api.push.subscribe(subscription.toJSON());
  } catch (error) {
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function disablePush() {
  const subscription = await currentSubscription().catch(() => null);
  if (!subscription) return;
  try {
    await api.push.unsubscribe(subscription.endpoint);
  } finally {
    await subscription.unsubscribe();
  }
}
