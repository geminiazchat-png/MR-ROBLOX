/* eslint-disable no-restricted-globals */
// HiChat Service Worker — Cross-platform Web Push (iOS 16.4+ PWA & Android Chrome)

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function resolveAssetUrl(rawUrl) {
  const fallback = new URL('/pwa-192x192.png', self.location.origin).href;
  if (!rawUrl || typeof rawUrl !== 'string') return fallback;
  try {
    return new URL(rawUrl, self.location.origin).href;
  } catch {
    return fallback;
  }
}

function formatGroupedCountsBody(counts, lastMsgType, lastPreview) {
  const video = Number(counts.video || 0);
  const text = Number(counts.text || 0);
  const image = Number(counts.image || 0);
  const audio = Number(counts.audio || 0);
  const total = video + text + image + audio;

  const parts = [];
  if (video > 0) parts.push(`${video} video`);
  if (text > 0) parts.push(`${text} mesaj`);
  if (image > 0) parts.push(`${image} rəsim`);
  if (audio > 0) parts.push(`${audio} səsli mesaj`);

  if (parts.length === 0) {
    return 'Yeni mesaj göndərdi';
  }

  const summary = `${parts.join(', ')} göndərdi`;
  if (total === 1 && lastMsgType === 'text' && lastPreview) {
    return `${summary}: ${lastPreview}`;
  }
  return summary;
}

self.addEventListener('push', (event) => {
  let data = null;
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      try {
        const txt = event.data.text();
        data = { kind: 'message', senderName: 'HiChat', preview: txt, msgType: 'text' };
      } catch {
        data = null;
      }
    }
  }
  if (!data || typeof data !== 'object') return;

  event.waitUntil(
    (async () => {
      const kind =
        data.kind === 'call'
          ? 'call'
          : data.kind === 'announcement'
            ? 'announcement'
            : 'message';
      const roomKey = typeof data.roomKey === 'string' ? data.roomKey : '';
      const senderId = typeof data.senderId === 'string' ? data.senderId : 'unknown';
      const senderName =
        typeof data.senderName === 'string' && data.senderName.trim()
          ? data.senderName.trim()
          : 'İstifadəçi';
      const groupName =
        typeof data.groupName === 'string' && data.groupName.trim()
          ? data.groupName.trim()
          : '';
      const iconUrl = resolveAssetUrl(data.senderAvatarUrl);
      const badgeUrl = new URL('/pwa-192x192.png', self.location.origin).href;

      if (kind === 'announcement') {
        try {
          const clientsList = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          });
          const hasVisibleWindow = clientsList.some((c) => c.visibilityState === 'visible');
          if (hasVisibleWindow) return;
        } catch {
          // Proceed to notify
        }

        const preview = typeof data.preview === 'string' ? data.preview.trim() : '';
        await self.registration.showNotification(`📢 ${senderName} — Duyuru`, {
          body: preview || 'Yeni duyuru yayımlandı.',
          icon: iconUrl,
          badge: badgeUrl,
          tag: `rc-announcement-${Date.now()}`,
          renotify: true,
          vibrate: [220, 100, 220],
          data: {
            kind: 'announcement',
            url: '/',
          },
        });
        return;
      }

      if (kind === 'call') {
        const callTag = `rc-call::${roomKey || senderId}::${senderId}`;
        const groupId =
          typeof data.groupId === 'string' && data.groupId
            ? data.groupId
            : roomKey.startsWith('group:')
              ? roomKey.slice('group:'.length)
              : '';
        const callKind = groupId ? 'group' : 'direct';

        if (data.callAction === 'ended') {
          try {
            const existingCalls = await self.registration.getNotifications({ tag: callTag });
            for (const n of existingCalls) n.close();
          } catch {
            // Ignore
          }
          return;
        }

        // If app window is currently visible & focused, in-app CallOverlay handles the ring
        try {
          const clientsList = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          });
          const hasFocusedVisible = clientsList.some(
            (c) => c.visibilityState === 'visible' && c.focused,
          );
          if (hasFocusedVisible) return;
        } catch {
          // Proceed to notify
        }

        const title = groupName ? `${senderName} • ${groupName}` : senderName;
        const body = groupName
          ? data.isVideo
            ? 'Qrup görüntülü zənginə qoşuldu'
            : 'Qrup səsli zənginə qoşuldu'
          : data.isVideo
            ? 'Sizə görüntülü zəng edir...'
            : 'Sizə səsli zəng edir...';

        const params = new URLSearchParams();
        if (roomKey) params.set('room', roomKey);
        params.set('call', '1');
        params.set('callerId', senderId);
        if (groupId) params.set('groupId', groupId);
        if (data.isVideo) params.set('video', '1');

        await self.registration.showNotification(title, {
          body,
          icon: iconUrl,
          badge: badgeUrl,
          tag: callTag,
          renotify: true,
          requireInteraction: true,
          vibrate: [500, 200, 500, 200, 500, 200, 500],
          actions: [
            { action: 'accept-call', title: 'Zəngi aç' },
            { action: 'reject-call', title: 'Bağla' },
          ],
          data: {
            kind: 'call',
            callKind,
            groupId,
            isVideo: Boolean(data.isVideo),
            roomKey,
            senderId,
            url: `/?${params.toString()}`,
          },
        });
        return;
      }

      // kind === 'message' — Do not trigger OS notification if user currently has HiChat open & visible
      try {
        const clientsList = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        const hasVisibleWindow = clientsList.some((c) => c.visibilityState === 'visible');
        if (hasVisibleWindow) return;
      } catch {
        // Proceed to notify
      }

      const msgType = ['text', 'image', 'video', 'audio'].includes(data.msgType)
        ? data.msgType
        : 'text';
      const preview = typeof data.preview === 'string' ? data.preview.trim() : '';
      const msgTag = `rc-msg::${roomKey || 'chat'}::${senderId}`;

      const counts = { text: 0, audio: 0, video: 0, image: 0 };
      try {
        const existing = await self.registration.getNotifications({ tag: msgTag });
        if (existing.length > 0 && existing[0].data && existing[0].data.counts) {
          const prev = existing[0].data.counts;
          counts.text = Number(prev.text || 0);
          counts.audio = Number(prev.audio || 0);
          counts.video = Number(prev.video || 0);
          counts.image = Number(prev.image || 0);
        }
      } catch {
        // Ignore if getNotifications is unsupported
      }
      counts[msgType] = (counts[msgType] || 0) + 1;

      const title = groupName ? `${senderName} (${groupName})` : senderName;
      const body = formatGroupedCountsBody(counts, msgType, preview);

      const notifOptions = {
        body,
        icon: iconUrl,
        badge: badgeUrl,
        tag: msgTag,
        renotify: true,
        vibrate: [180, 80, 180],
        data: {
          kind: 'message',
          roomKey,
          senderId,
          counts,
          url: roomKey ? `/?room=${encodeURIComponent(roomKey)}` : '/',
        },
      };

      if (msgType === 'image' && typeof data.mediaUrl === 'string' && data.mediaUrl) {
        notifOptions.image = resolveAssetUrl(data.mediaUrl);
      }

      await self.registration.showNotification(title, notifOptions);
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  const notif = event.notification;
  const data = notif?.data || {};
  const action = event.action || '';
  const roomKey = typeof data.roomKey === 'string' ? data.roomKey : '';
  const targetUrl = typeof data.url === 'string' && data.url ? data.url : '/';
  notif.close();

  if (action === 'reject-call') {
    event.waitUntil(
      fetch('/api/calls/notify', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RobloxChat',
        },
        body: JSON.stringify({
          kind: data.callKind === 'group' ? 'group' : 'direct',
          targetUserId: data.senderId || '',
          groupId: data.groupId || undefined,
          action: 'rejected',
        }),
      }).catch(() => {}),
    );
    return;
  }

  const autoAccept = action === 'accept-call';
  const finalUrl = autoAccept
    ? `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}autoAccept=1`
    : targetUrl;

  event.waitUntil(
    (async () => {
      const clientsList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of clientsList) {
        if ('focus' in client) {
          try {
            await client.focus();
            client.postMessage({
              type: 'rc-open-room',
              roomKey,
              kind: data.kind || 'message',
              callerId: data.senderId || '',
              groupId: data.groupId || '',
              isVideo: Boolean(data.isVideo),
              autoAccept,
              ts: Date.now(),
            });
            return;
          } catch {
            // Try next or openWindow
          }
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(finalUrl);
      }
    })(),
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'rc-clear-room-notifs' && typeof msg.roomKey === 'string') {
    event.waitUntil(
      (async () => {
        try {
          const all = await self.registration.getNotifications();
          for (const n of all) {
            if (n.data && n.data.roomKey === msg.roomKey) {
              n.close();
            }
          }
        } catch {
          // Ignore
        }
      })(),
    );
  }
});
