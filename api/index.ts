import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from '../server/app.ts';
import {
  createSupabaseClient,
  createSupabaseRealtimeEmitter,
  createSupabaseStore,
} from '../server/supabaseStore.ts';

let cachedApp: ReturnType<typeof createApp> | null = null;

function getApp() {
  if (!cachedApp) {
    const supabase = createSupabaseClient();
    const store = createSupabaseStore(supabase);
    const realtime = createSupabaseRealtimeEmitter(supabase);
    cachedApp = createApp(store, realtime);
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  // Normalize Vercel rewrite paths like /api/index?path=auth/login -> /api/auth/login
  if (req.url && req.url.startsWith('/api/index')) {
    const u = new URL(req.url, 'http://localhost');
    const subPath = u.searchParams.get('path') || '';
    u.searchParams.delete('path');
    const qs = u.searchParams.toString();
    if (subPath.startsWith('__auth/')) {
      req.url = `/__/auth/${subPath.slice('__auth/'.length)}${qs ? `?${qs}` : ''}`;
    } else {
      req.url = `/api/${subPath.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
    }
  }

  try {
    const app = getApp();
    return app(req, res);
  } catch (err: unknown) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error:
          err instanceof Error
            ? err.message
            : 'Vercel server konfiqurasiyası xətası (SUPABASE_URL və SUPABASE_SERVICE_ROLE_KEY yoxlayın).',
      }),
    );
  }
}
