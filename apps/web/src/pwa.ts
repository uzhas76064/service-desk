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
      .catch(() => undefined);
  }
  return registration;
}

export function supportsPush() {
  return window.isSecureContext && 'PushManager' in window && 'Notification' in window;
}

export async function currentSubscription() {
  return (await registerPwa())?.pushManager?.getSubscription();
}

export async function enablePush(publicKey: string) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Разрешите уведомления в настройках браузера');
  const worker = await registerPwa();
  if (!worker) throw new Error('Не удалось запустить уведомления');
  const decoded = atob(publicKey.replace(/-/g, '+').replace(/_/g, '/'));
  const key = Uint8Array.from(decoded, (char) => char.charCodeAt(0));
  let subscription = await worker.pushManager.getSubscription();
  const currentKey = subscription?.options.applicationServerKey;
  if (subscription && currentKey && new Uint8Array(currentKey).some((byte, index) => byte !== key[index])) {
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
