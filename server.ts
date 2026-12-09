import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { COOKIE_NAME, createApp, parseCookies } from './server/app.ts';
import { ChatStore, DbUser, getPublicUser, GroupRecord, RealtimeEmitter } from './server/store.ts';
import {
  createSupabaseClient,
  createSupabaseRealtimeEmitter,
  createSupabaseStore,
} from './server/supabaseStore.ts';

const PORT = 3000;

const EXT_CONTENT_TYPE_MAP: Record<string, string> = {
  '.wav': 'audio/wav',
  '.weba': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

async function startServer() {
  const hasSupabase = Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
  );

  let store: ChatStore;
  let uploadsDir: string | null = null;
  let supabaseRealtime: RealtimeEmitter | null = null;

  if (hasSupabase) {
    const supabase = createSupabaseClient();
    store = createSupabaseStore(supabase);
    supabaseRealtime = createSupabaseRealtimeEmitter(supabase);
    console.log('ROBLOX CHAT backend mode: Supabase');
  } else {
    const sqliteDb = await import('./server/db.ts');
    const { createSqliteStore } = await import('./server/sqliteStore.ts');
    uploadsDir = sqliteDb.uploadsDir;
    store = createSqliteStore();
    console.log('ROBLOX CHAT backend mode: Local SQLite fallback');
  }

  // Local WebSocket hub (used when Supabase Realtime is not configured)
  const userSockets = new Map<string, Set<WebSocket>>();
  const groupVoiceRooms = new Map<string, Map<string, { isVideo: boolean; joinedAt: number }>>();
  const activeDirectCalls = new Map<
    string,
    { id: string; userA: string; userB: string; isVideo: boolean; startedAt: number }
  >();

  function directCallKey(a: string, b: string) {
    return a < b ? `${a}:${b}` : `${b}:${a}`;
  }

  function getGroupRoomSyncPayload(groupId: string) {
    const membersMap = groupVoiceRooms.get(groupId);
    const participantIds = membersMap ? Array.from(membersMap.keys()) : [];
    const videoUserIds = membersMap
      ? Array.from(membersMap.entries())
          .filter(([, meta]) => meta.isVideo)
          .map(([uid]) => uid)
      : [];
    return {
      type: 'voice:group-state',
      groupId,
      participantIds,
      videoUserIds,
    };
  }

  function wsSendToUser(userId: string, event: unknown) {
    const sockets = userSockets.get(userId);
    if (!sockets) return;
    const payload = JSON.stringify(event);
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }

  function wsSendToUsers(userIds: string[], event: unknown) {
    const payload = JSON.stringify(event);
    const seen = new Set<string>();
    for (const uid of userIds) {
      if (seen.has(uid)) continue;
      seen.add(uid);
      const sockets = userSockets.get(uid);
      if (!sockets) continue;
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) ws.send(payload);
      }
    }
  }

  function wsBroadcastAll(event: unknown) {
    const payload = JSON.stringify(event);
    for (const sockets of userSockets.values()) {
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) ws.send(payload);
      }
    }
  }

  const realtime: RealtimeEmitter = {
    async sendToUser(userId, event) {
      wsSendToUser(userId, event);
      if (supabaseRealtime) await supabaseRealtime.sendToUser(userId, event);
    },
    async sendToUsers(userIds, event) {
      wsSendToUsers(userIds, event);
      if (supabaseRealtime) await supabaseRealtime.sendToUsers(userIds, event);
    },
    async broadcastAll(event) {
      wsBroadcastAll(event);
      if (supabaseRealtime) await supabaseRealtime.broadcastAll(event);
    },
    getOnlineUserIds() {
      return Array.from(userSockets.keys());
    },
    getActiveCallsSnapshot(usersRaw: DbUser[], groups: GroupRecord[]) {
      const out: {
        id: string;
        kind: 'direct' | 'group';
        roomLabel: string;
        groupId?: string;
        isVideo: boolean;
        participantIds: string[];
        startedAt: number;
      }[] = [];

      for (const c of activeDirectCalls.values()) {
        const uA = usersRaw.find((u) => u.id === c.userA)?.username || 'İstifadəçi';
        const uB = usersRaw.find((u) => u.id === c.userB)?.username || 'İstifadəçi';
        out.push({
          id: c.id,
          kind: 'direct',
          roomLabel: `${uA} ↔ ${uB}`,
          isVideo: c.isVideo,
          participantIds: [c.userA, c.userB],
          startedAt: c.startedAt,
        });
      }

      for (const [gId, membersMap] of groupVoiceRooms.entries()) {
        if (membersMap.size === 0) continue;
        const gName = groups.find((g) => g.id === gId)?.name || 'Qrup otağı';
        const metas = Array.from(membersMap.values());
        out.push({
          id: `gcall-${gId}`,
          kind: 'group',
          roomLabel: gName,
          groupId: gId,
          isVideo: metas.some((m) => m.isVideo),
          participantIds: Array.from(membersMap.keys()),
          startedAt: Math.min(...metas.map((m) => m.joinedAt)),
        });
      }
      return out;
    },
    async kickFromCall(authAdminUsername, targetUserId, kind, groupId) {
      if (kind === 'group' && groupId) {
        const roomMap = groupVoiceRooms.get(groupId);
        if (roomMap && roomMap.delete(targetUserId)) {
          const groupMemberIds = await store.getRoomParticipantIds(`group:${groupId}`);
          wsSendToUsers(groupMemberIds, getGroupRoomSyncPayload(groupId));
          wsSendToUser(targetUserId, {
            type: 'voice:kicked',
            groupId,
            byAdmin: authAdminUsername,
          });
          if (roomMap.size === 0) groupVoiceRooms.delete(groupId);
        }
      } else {
        for (const [key, call] of activeDirectCalls.entries()) {
          if (call.userA === targetUserId || call.userB === targetUserId) {
            activeDirectCalls.delete(key);
            const otherId = call.userA === targetUserId ? call.userB : call.userA;
            wsSendToUser(targetUserId, {
              type: 'call:admin-kicked',
              byAdmin: authAdminUsername,
            });
            wsSendToUser(otherId, {
              type: 'call:end',
              fromUserId: targetUserId,
              reason: 'Admin zəngi sonlandırdı',
            });
          }
        }
      }
      if (supabaseRealtime?.kickFromCall) {
        await supabaseRealtime.kickFromCall(authAdminUsername, targetUserId, kind, groupId);
      }
    },
    async controlCallParticipant(authAdminUsername, targetUserId, action, kind, groupId) {
      if (kind === 'group' && groupId) {
        wsSendToUser(targetUserId, {
          type: 'voice:admin-control',
          groupId,
          action,
          byAdmin: authAdminUsername,
        });
        const roomMap = groupVoiceRooms.get(groupId);
        const memberMeta = roomMap?.get(targetUserId);
        if (memberMeta && (action === 'video-off' || action === 'video-on')) {
          memberMeta.isVideo = action === 'video-on';
          const groupMemberIds = await store.getRoomParticipantIds(`group:${groupId}`);
          wsSendToUsers(groupMemberIds, getGroupRoomSyncPayload(groupId));
        }
      } else {
        wsSendToUser(targetUserId, {
          type: 'call:admin-control',
          action,
          byAdmin: authAdminUsername,
        });
      }
      if (supabaseRealtime?.controlCallParticipant) {
        await supabaseRealtime.controlCallParticipant(
          authAdminUsername,
          targetUserId,
          action,
          kind,
          groupId,
        );
      }
    },
  };

  const app = createApp(store, realtime);

  // Serve local uploads only when SQLite local uploadsDir is active
  if (uploadsDir) {
    const localUploadsDir = uploadsDir;
    app.get('/uploads/:filename', (req, res) => {
      const filename = path.basename(req.params.filename || '');
      if (!filename) {
        res.status(404).end();
        return;
      }
      const resolved = path.resolve(localUploadsDir, filename);
      if (!resolved.startsWith(localUploadsDir + path.sep) || !fs.existsSync(resolved)) {
        res.status(404).end();
        return;
      }
      const ext = path.extname(filename).toLowerCase();
      const mappedType = EXT_CONTENT_TYPE_MAP[ext];
      if (mappedType) {
        res.setHeader('Content-Type', mappedType);
      }
      res.sendFile(resolved);
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    try {
      await store.ensureSeeded();
      const cookies = parseCookies(req.headers.cookie);
      const sess = await store.getSessionByToken(cookies[COOKIE_NAME]);
      if (!sess) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const user = sess.user;
      const userId = user.id;
      if (!userSockets.has(userId)) userSockets.set(userId, new Set());
      userSockets.get(userId)!.add(ws);
      const lastSeenOnConnect = await store.updateUserLastSeen(userId, Date.now()).catch(() => ({}));
      wsBroadcastAll({
        type: 'presence:sync',
        onlineUserIds: Array.from(userSockets.keys()),
        lastSeenByUser: lastSeenOnConnect,
      });

      const voiceState: Record<string, string[]> = {};
      const voiceVideoState: Record<string, string[]> = {};
      for (const [gId, members] of groupVoiceRooms.entries()) {
        if (members.size > 0) {
          voiceState[gId] = Array.from(members.keys());
          voiceVideoState[gId] = Array.from(members.entries())
            .filter(([, meta]) => meta.isVideo)
            .map(([uid]) => uid);
        }
      }
      ws.send(
        JSON.stringify({
          type: 'voice:rooms-sync',
          rooms: voiceState,
          videoRooms: voiceVideoState,
        }),
      );

      ws.on('message', async (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (!msg || typeof msg.type !== 'string') return;

          if (msg.type === 'chat:typing' && typeof msg.roomKey === 'string') {
            if (!(await store.canAccessRoom(userId, msg.roomKey))) return;
            const participants = (await store.getRoomParticipantIds(msg.roomKey)).filter(
              (id) => id !== userId,
            );
            wsSendToUsers(participants, {
              type: 'chat:typing',
              roomKey: msg.roomKey,
              userId,
              username: user.username,
              isTyping: Boolean(msg.isTyping),
            });
            return;
          }

          if (
            msg.type === 'call:offer' ||
            msg.type === 'call:answer' ||
            msg.type === 'call:ice' ||
            msg.type === 'call:reject' ||
            msg.type === 'call:end' ||
            msg.type === 'call:video-state'
          ) {
            const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
            if (!targetUserId || targetUserId === userId) return;
            const key = directCallKey(userId, targetUserId);
            if (msg.type === 'call:offer') {
              activeDirectCalls.set(key, {
                id: `dcall-${key}`,
                userA: userId,
                userB: targetUserId,
                isVideo: Boolean(msg.isVideo),
                startedAt: Date.now(),
              });
            } else if (msg.type === 'call:answer') {
              const existing = activeDirectCalls.get(key);
              if (existing) existing.startedAt = Date.now();
            } else if (msg.type === 'call:reject' || msg.type === 'call:end') {
              activeDirectCalls.delete(key);
            }
            const freshSender = await store.getUserById(userId);
            wsSendToUser(targetUserId, {
              ...msg,
              fromUserId: userId,
              fromUser: freshSender ? getPublicUser(freshSender) : getPublicUser(user),
            });
            return;
          }

          if (msg.type === 'voice:group-join' && typeof msg.groupId === 'string') {
            if (!(await store.canAccessRoom(userId, `group:${msg.groupId}`))) return;
            if (!groupVoiceRooms.has(msg.groupId)) groupVoiceRooms.set(msg.groupId, new Map());
            const roomMap = groupVoiceRooms.get(msg.groupId)!;
            const existingMembers = Array.from(roomMap.keys()).filter((id) => id !== userId);
            roomMap.set(userId, { isVideo: Boolean(msg.isVideo), joinedAt: Date.now() });
            const groupMemberIds = await store.getRoomParticipantIds(`group:${msg.groupId}`);
            wsSendToUsers(groupMemberIds, getGroupRoomSyncPayload(msg.groupId));
            ws.send(
              JSON.stringify({
                type: 'voice:group-peers',
                groupId: msg.groupId,
                peerIds: existingMembers,
              }),
            );
            return;
          }

          if (msg.type === 'voice:group-leave' && typeof msg.groupId === 'string') {
            const roomMap = groupVoiceRooms.get(msg.groupId);
            if (roomMap && roomMap.delete(userId)) {
              const groupMemberIds = await store.getRoomParticipantIds(`group:${msg.groupId}`);
              wsSendToUsers(groupMemberIds, getGroupRoomSyncPayload(msg.groupId));
              if (roomMap.size === 0) groupVoiceRooms.delete(msg.groupId);
            }
            return;
          }

          if (msg.type === 'voice:video-state' && typeof msg.groupId === 'string') {
            const roomMap = groupVoiceRooms.get(msg.groupId);
            const meta = roomMap?.get(userId);
            if (meta) {
              meta.isVideo = Boolean(msg.isVideo);
              const groupMemberIds = await store.getRoomParticipantIds(`group:${msg.groupId}`);
              wsSendToUsers(groupMemberIds, getGroupRoomSyncPayload(msg.groupId));
            }
            return;
          }

          if (
            msg.type === 'voice:admin-kick' &&
            typeof msg.groupId === 'string' &&
            typeof msg.targetUserId === 'string'
          ) {
            const freshAdmin = await store.getUserById(userId);
            if (!freshAdmin || freshAdmin.role !== 'admin') return;
            await realtime.kickFromCall?.(
              freshAdmin.username,
              msg.targetUserId,
              'group',
              msg.groupId,
            );
            return;
          }

          if (
            (msg.type === 'voice:admin-control' || msg.type === 'call:admin-control') &&
            typeof msg.targetUserId === 'string' &&
            typeof msg.action === 'string'
          ) {
            const freshAdmin = await store.getUserById(userId);
            if (!freshAdmin || freshAdmin.role !== 'admin') return;
            const validActions = ['mute', 'unmute', 'video-off', 'video-on'];
            if (!validActions.includes(msg.action)) return;
            await realtime.controlCallParticipant?.(
              freshAdmin.username,
              msg.targetUserId,
              msg.action,
              msg.type === 'voice:admin-control' ? 'group' : 'direct',
              typeof msg.groupId === 'string' ? msg.groupId : undefined,
            );
            return;
          }

          if (
            msg.type === 'voice:group-signal' &&
            typeof msg.groupId === 'string' &&
            typeof msg.targetUserId === 'string'
          ) {
            if (!(await store.canAccessRoom(userId, `group:${msg.groupId}`))) return;
            wsSendToUser(msg.targetUserId, {
              type: 'voice:group-signal',
              groupId: msg.groupId,
              fromUserId: userId,
              signal: msg.signal,
            });
          }
        } catch {
          // Ignore malformed WS payloads
        }
      });

      ws.on('close', () => {
        const set = userSockets.get(userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            userSockets.delete(userId);
            setTimeout(async () => {
              if ((userSockets.get(userId)?.size || 0) > 0) return;
              const lastSeenNow = await store
                .updateUserLastSeen(userId, Date.now())
                .catch(() => ({}));
              wsBroadcastAll({
                type: 'presence:sync',
                onlineUserIds: Array.from(userSockets.keys()),
                lastSeenByUser: lastSeenNow,
              });
            }, 1200);
            setTimeout(async () => {
              // If user reconnected quickly (e.g. mobile network blip), keep call & voice state
              if ((userSockets.get(userId)?.size || 0) > 0) return;
              for (const [key, call] of activeDirectCalls.entries()) {
                if (call.userA === userId || call.userB === userId) {
                  activeDirectCalls.delete(key);
                  const peerId = call.userA === userId ? call.userB : call.userA;
                  wsSendToUser(peerId, { type: 'call:end', fromUserId: userId });
                }
              }
              for (const [gId, members] of groupVoiceRooms.entries()) {
                if (members.delete(userId)) {
                  const groupMemberIds = await store.getRoomParticipantIds(`group:${gId}`);
                  wsSendToUsers(groupMemberIds, getGroupRoomSyncPayload(gId));
                  if (members.size === 0) groupVoiceRooms.delete(gId);
                }
              }
            }, 8000);
          }
        }
      });
    } catch {
      ws.close(1011, 'Internal error');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ROBLOX CHAT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
