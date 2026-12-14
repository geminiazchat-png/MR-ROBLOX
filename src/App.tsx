import { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { apiFetch } from './api';
import { setCallDeviceProfile } from './callKeepAlive';
import { ChatWorkspace } from './components/ChatWorkspace';
import { DeviceOnboardingModal } from './components/DeviceOnboardingModal';
import { LoginScreen } from './components/LoginScreen';
import { PromptNoticeModal } from './components/PromptNoticeModal';
import {
  getSelectedDevice,
  hasCompletedDeviceOnboarding,
  resetDeviceOnboarding,
} from './deviceProfile';
import { peekGoogleRedirectContext } from './firebaseClient';
import { useTr } from './i18n';
import { registerServiceWorker } from './pushNotifications';
import { UserMe } from './types';

export default function App() {
  const tr = useTr();
  const [me, setMe] = useState<UserMe | null>(null);
  const [booting, setBooting] = useState(true);
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [deviceModalStep, setDeviceModalStep] = useState<1 | 3>(1);
  const [devicePromptOpen, setDevicePromptOpen] = useState(false);
  const [gmailPromptOpen, setGmailPromptOpen] = useState(false);
  const [gmailOnboardingTrigger, setGmailOnboardingTrigger] = useState(0);
  const promptedGmailUserIdRef = useRef<string | null>(null);

  const maybePromptMissingGmail = useCallback((user: UserMe, isNewRegistration = false) => {
    if (
      !user.isGuest &&
      !isNewRegistration &&
      user.firstLoginCompleted &&
      !user.email &&
      peekGoogleRedirectContext() !== 'profile' &&
      promptedGmailUserIdRef.current !== user.id
    ) {
      promptedGmailUserIdRef.current = user.id;
      setGmailPromptOpen(true);
    }
  }, []);

  const handleLoggedOut = useCallback(() => {
    promptedGmailUserIdRef.current = null;
    setDevicePromptOpen(false);
    setGmailPromptOpen(false);
    setMe(null);
  }, []);

  useEffect(() => {
    registerServiceWorker();
    setCallDeviceProfile(getSelectedDevice());

    const openListener = (ev: Event) => {
      const custom = ev as CustomEvent<{ step?: 1 | 3 }>;
      setDevicePromptOpen(false);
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
        maybePromptMissingGmail(res.user, false);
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
  }, [maybePromptMissingGmail]);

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
        <div className="text-sm font-semibold tracking-wide">{tr('WChat yüklənir...')}</div>
      </div>
    );
  }

  const activePromptKind = devicePromptOpen
    ? 'device'
    : gmailPromptOpen
      ? 'gmail'
      : null;

  return (
    <MotionConfig reducedMotion="user">
      {me ? (
        <ChatWorkspace
          initialMe={me}
          pauseTour={devicePromptOpen || deviceModalOpen || gmailPromptOpen}
          openGmailOnboardingTrigger={gmailOnboardingTrigger}
          onMeChange={setMe}
          onLoggedOut={handleLoggedOut}
        />
      ) : (
        <LoginScreen
          onSuccess={(user, opts) => {
            if (!user.isGuest && !opts?.isGuest) {
              if (opts?.isNewRegistration) {
                resetDeviceOnboarding();
                setDevicePromptOpen(true);
              } else {
                maybePromptMissingGmail(user, false);
              }
            }
            setMe(user);
          }}
        />
      )}
      <PromptNoticeModal
        kind={activePromptKind}
        onConfirm={() => {
          if (activePromptKind === 'device') {
            setDevicePromptOpen(false);
            setDeviceModalStep(1);
            setDeviceModalOpen(true);
          } else if (activePromptKind === 'gmail') {
            setGmailPromptOpen(false);
            setGmailOnboardingTrigger((n) => n + 1);
          }
        }}
        onDismiss={() => {
          if (activePromptKind === 'device') {
            setDevicePromptOpen(false);
          } else if (activePromptKind === 'gmail') {
            setGmailPromptOpen(false);
          }
        }}
      />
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
