import * as webpushNs from 'web-push';
import type { RequestOptions } from 'web-push';
import { ChatStore } from './store.ts';

const webpush = (webpushNs as unknown as { default?: typeof webpushNs }).default ?? webpushNs;

export interface PushNotificationPayload {
  kind: 'message' | 'call' | 'announcement';
  roomKey: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl: string | null;
  groupId?: string;
  groupName?: string;
  msgType?: 'text' | 'image' | 'video' | 'audio';
  preview?: string;
  mediaUrl?: string | null;
  isVideo?: boolean;
  callAction?: 'incoming' | 'ended';
}

export async function sendPushToUsers(
  store: ChatStore,
  recipientUserIds: string[],
  payload: PushNotificationPayload,
): Promise<void> {
  const uniqueRecipients = Array.from(new Set(recipientUserIds.filter(Boolean)));
  if (uniqueRecipients.length === 0) return;

  const subs = await store.getPushSubscriptionsForUsers(uniqueRecipients);
  if (subs.length === 0) return;

  const vapid = await store.getOrCreateVapidKeys();
  const body = JSON.stringify({
    ...payload,
    senderAvatarUrl: payload.senderAvatarUrl || '/pwa-192x192.png',
  });

  const options: RequestOptions = {
    vapidDetails: {
      subject: 'mailto:support@robloxchat.app',
      publicKey: vapid.publicKey,
      privateKey: vapid.privateKey,
    },
    TTL: payload.kind === 'call' ? 60 : 86400,
    urgency: payload.kind === 'call' ? 'high' : 'normal',
  };

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          body,
          options,
        );
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await store.deletePushSubscriptionByEndpoint(sub.endpoint).catch(() => {});
        }
      }
    }),
  );
}
