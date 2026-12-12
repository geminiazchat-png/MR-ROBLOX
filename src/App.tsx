import { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { apiFetch } from './api';
import { setCallDeviceProfile } from './callKeepAlive';
import { ChatWorkspace } from './components/ChatWorkspace';
import { DeviceOnboardingModal } from './components/DeviceOnboardingModal';
import { LoginScreen } from './components/LoginScreen';
import {
  getSelectedDevice,
  hasCompletedDeviceOnboarding,
  resetDeviceOnboarding,
} from './deviceProfile';
import { registerServiceWorker } from './pushNotifications';
import { UserMe } from './types';

export default function App() {
  const [me, setMe] = useState<UserMe | null>(null);
  const [booting, setBooting] = useState(true);
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [deviceModalStep, setDeviceModalStep] = useState<1 | 3>(1);

  const handleLoggedOut = useCallback(() => {
    setMe(null);
  }, []);

  useEffect(() => {
    registerServiceWorker();
    setCallDeviceProfile(getSelectedDevice());

    const openListener = (ev: Event) => {
      const custom = ev as CustomEvent<{ step?: 1 | 3 }>;
      setDeviceModalStep(custom.detail?.step === 3 ? 3 : 1);
      setDeviceModalOpen(true);
    };
    window.addEventListener('rc-open-device-onboarding', openListener);

    apiFetch<{ user: UserMe | null; sessionPersistent?: boolean }>('/api/auth/me')
      .then(async (res) => {
        if (!res.user) {
          setMe(null);
          return;
        }
        const tabAlive = sessionStorage.getItem('rc_tab_alive') === '1';
        if (res.sessionPersistent === false && !tabAlive) {
          await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
          setMe(null);
          return;
        }
        sessionStorage.setItem('rc_tab_alive', '1');
        setMe(res.user);
      })
      .catch(() => {
        setMe(null);
      })
      .finally(() => {
        setBooting(false);
      });

    return () => {
      window.removeEventListener('rc-open-device-onboarding', openListener);
    };
  }, []);

  // Keep <html> .dark class & viewport/iOS status bar synchronized with user's themeMode
  useEffect(() => {
    const isDark = me ? me.themeMode === 'dark' : true;
    const bg = isDark ? '#0B0F17' : '#FFFFFF';
    const pageBg = isDark ? '#0B0F17' : '#F6F7FB';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.backgroundColor = pageBg;
    document.body.style.backgroundColor = pageBg;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', bg);
    }
    const appleStatusMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (appleStatusMeta) {
      appleStatusMeta.setAttribute('content', isDark ? 'black' : 'default');
    }
  }, [me]);

  if (booting) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#0B0F17] text-slate-200">
        <div className="text-sm font-semibold tracking-wide">HiChat yüklənir...</div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {me ? (
        <ChatWorkspace
          initialMe={me}
          pauseTour={deviceModalOpen}
          onMeChange={setMe}
          onLoggedOut={handleLoggedOut}
        />
      ) : (
        <LoginScreen
          onSuccess={(user, opts) => {
            if (opts?.isNewRegistration) {
              resetDeviceOnboarding();
              setDeviceModalStep(1);
              setDeviceModalOpen(true);
            }
            setMe(user);
          }}
        />
      )}
      <DeviceOnboardingModal
        open={deviceModalOpen}
        initialStep={deviceModalStep}
        allowClose={hasCompletedDeviceOnboarding()}
        onComplete={(dev) => {
          setCallDeviceProfile(dev);
          setDeviceModalOpen(false);
        }}
        onClose={() => setDeviceModalOpen(false)}
      />
    </MotionConfig>
  );
}
