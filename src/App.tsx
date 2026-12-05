import { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { apiFetch } from './api';
import { ChatWorkspace } from './components/ChatWorkspace';
import { LoginScreen } from './components/LoginScreen';
import { UserMe } from './types';

export default function App() {
  const [me, setMe] = useState<UserMe | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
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
  }, []);

  // Keep <html> .dark class synchronized with authenticated user's saved themeMode
  useEffect(() => {
    const isDark = me ? me.themeMode === 'dark' : true;
    document.documentElement.classList.toggle('dark', isDark);
  }, [me]);

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] text-slate-200">
        <div className="text-sm font-semibold tracking-wide">ROBLOX CHAT yüklənir...</div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {me ? (
        <ChatWorkspace
          initialMe={me}
          onMeChange={(u) => setMe(u)}
          onLoggedOut={() => setMe(null)}
        />
      ) : (
        <LoginScreen onSuccess={(u) => setMe(u)} />
      )}
    </MotionConfig>
  );
}
