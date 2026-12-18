import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.js';
import { useAuth } from '../auth.js';
import { hasPushSubscription, disablePush, enablePush, installApp, installAvailable, supportsPush } from '../pwa.js';
import { useToast } from './Toast.js';

export function PwaControls() {
  const { user } = useAuth();
  const toast = useToast();
  const [canInstall, setCanInstall] = useState(installAvailable);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const config = useQuery({ queryKey: ['push-config', user?.id], queryFn: api.push.config, enabled: !!user?.executor_id });
  const publicKey = config.data?.publicKey;
  const standalone = matchMedia('(display-mode: standalone)').matches;
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  useEffect(() => {
    const refresh = () => setCanInstall(installAvailable());
    window.addEventListener('desk-install-available', refresh);
    refresh();
    return () => window.removeEventListener('desk-install-available', refresh);
  }, []);

  useEffect(() => {
    if (!publicKey || !supportsPush()) return;
    let active = true;
    void hasPushSubscription(publicKey).then((enabled) => { if (active) setSubscribed(enabled); }).catch(() => {});
    return () => { active = false; };
  }, [publicKey]);

  async function toggle() {
    if (!publicKey) return;
    setBusy(true);
    try {
      if (subscribed) await disablePush();
      else await enablePush(publicKey);
      setSubscribed(!subscribed);
    } catch (error) {
      toast({ type: 'error', title: 'Уведомления', message: error instanceof Error ? error.message : 'Не удалось изменить настройки' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {canInstall && <button className="btn btn-sm" onClick={() => {
        void installApp().catch(() => toast({ type: 'error', title: 'Откройте меню браузера для установки' }));
        setCanInstall(false);
      }}>Установить приложение</button>}
      {user?.executor_id != null && config.isSuccess && !publicKey && (
        <span className="pwa-hint">Уведомления браузера ещё не настроены. Новые события доступны в разделе «Уведомления».</span>
      )}
      {publicKey && !standalone && appleMobile && (
        <span className="pwa-hint">В Safari выберите «Поделиться» → «На экран Домой» и откройте сайт с этого экрана.</span>
      )}
      {publicKey && (!appleMobile || standalone) && !supportsPush() && (
        <span className="pwa-hint">Этот браузер не поддерживает фоновые уведомления для сайта.</span>
      )}
      {publicKey && supportsPush() && (!appleMobile || standalone) && (
        <button className="btn btn-sm" disabled={busy} onClick={toggle}>
          {subscribed ? 'Выключить уведомления браузера' : 'Включить уведомления браузера'}
        </button>
      )}
    </>
  );
}
