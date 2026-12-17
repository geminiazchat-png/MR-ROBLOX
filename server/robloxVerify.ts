export interface RobloxVerifyResult {
  verified: boolean;
  robloxUserId?: string;
  resolvedUsername?: string;
  reason?:
    | 'invalid_username'
    | 'invalid_target_id'
    | 'user_not_found'
    | 'not_following'
    | 'not_in_group'
    | 'followings_unavailable'
    | 'roblox_unavailable';
  message: string;
}

export const DEFAULT_PRIMARY_ROBLOX_USER_ID = '9397068844';

const ROBLOX_USERNAME_REGEX = /^[a-zA-Z0-9_]{2,32}$/;
const NUMERIC_ID_REGEX = /^\d{1,20}$/;
const REQUEST_TIMEOUT_MS = 4500;

function getRobloxCookieHeader(): string | null {
  const raw = (process.env.ROBLOX_COOKIE || '').trim().replace(/^["']|["']$/g, '');
  if (!raw) return null;
  return `.ROBLOSECURITY=${raw}`;
}

export async function resolveRobloxUserIdByUsername(
  usernameInput: string,
): Promise<
  | { ok: true; userId: string; name: string }
  | { ok: false; reason: 'invalid_username' | 'user_not_found' | 'roblox_unavailable'; message: string }
> {
  const username = String(usernameInput || '').trim();
  if (!ROBLOX_USERNAME_REGEX.test(username)) {
    return {
      ok: false,
      reason: 'invalid_username',
      message: 'Roblox istifadəçi adı düzgün deyil.',
    };
  }

  try {
    const res = await fetch('https://users.roblox.com/v1/usernames/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        usernames: [username],
        excludeBannedUsers: true,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        ok: false,
        reason: 'roblox_unavailable',
        message: 'Roblox xidməti ilə əlaqə yaradıla bilmədi.',
      };
    }

    const data = (await res.json()) as {
      data?: Array<{ id?: number | string; name?: string; requestedUsername?: string }>;
    };
    const match = Array.isArray(data?.data) ? data.data[0] : undefined;
    if (!match || match.id === undefined || match.id === null) {
      return {
        ok: false,
        reason: 'user_not_found',
        message: 'Bu Roblox istifadəçi adı tapılmadı.',
      };
    }

    return {
      ok: true,
      userId: String(match.id),
      name: String(match.name || username),
    };
  } catch {
    return {
      ok: false,
      reason: 'roblox_unavailable',
      message: 'Roblox xidməti ilə əlaqə yaradıla bilmədi.',
    };
  }
}

async function checkUserFollowings(
  robloxUserId: string,
  targetUserId: string,
): Promise<RobloxVerifyResult> {
  const cookieHeader = getRobloxCookieHeader();
  if (!cookieHeader) {
    return {
      verified: false,
      robloxUserId,
      reason: 'followings_unavailable',
      message:
        'ROBLOX_COOKIE serverdə təyin edilməyib (Settings -> Secrets və ya Vercel Environment Variables bölməsinə əlavə edin).',
    };
  }

  let cursor = '';
  const maxPages = 3;

  for (let page = 0; page < maxPages; page++) {
    const qs = cursor
      ? `limit=100&sortOrder=Desc&cursor=${encodeURIComponent(cursor)}`
      : 'limit=100&sortOrder=Desc';
    const url = `https://friends.roblox.com/v1/users/${encodeURIComponent(robloxUserId)}/followings?${qs}`;

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Cookie: cookieHeader,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (res.status === 401 || res.status === 403) {
        return {
          verified: false,
          robloxUserId,
          reason: 'followings_unavailable',
          message:
            'Roblox təqib siyahısı sorğusu rədd edildi (ROBLOX_COOKIE dəyərinin etibarlılığını yoxlayın).',
        };
      }

      if (!res.ok) {
        return {
          verified: false,
          robloxUserId,
          reason: 'roblox_unavailable',
          message: 'Roblox təqib siyahısı yoxlanıla bilmədi.',
        };
      }

      const payload = (await res.json()) as {
        data?: Array<{ id?: number | string }>;
        nextPageCursor?: string | null;
      };
      const items = Array.isArray(payload?.data) ? payload.data : [];
      if (items.some((entry) => String(entry?.id ?? '') === targetUserId)) {
        return {
          verified: true,
          robloxUserId,
          message: 'Sorğu Təsdiqləndi',
        };
      }

      if (!payload?.nextPageCursor) {
        break;
      }
      cursor = String(payload.nextPageCursor);
    } catch {
      return {
        verified: false,
        robloxUserId,
        reason: 'roblox_unavailable',
        message: 'Roblox xidməti ilə əlaqə yaradıla bilmədi.',
      };
    }
  }

  return {
    verified: false,
    robloxUserId,
    reason: 'not_following',
    message: 'Roblox hesabınızda bu istifadəçini təqib etdiyiniz tapılmadı.',
  };
}

async function checkUserGroupMembership(
  robloxUserId: string,
  targetGroupId: string,
): Promise<RobloxVerifyResult> {
  const url = `https://groups.roblox.com/v1/users/${encodeURIComponent(robloxUserId)}/groups/roles`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        verified: false,
        robloxUserId,
        reason: 'roblox_unavailable',
        message: 'Roblox topluluq məlumatı yoxlanıla bilmədi.',
      };
    }

    const payload = (await res.json()) as {
      data?: Array<{ group?: { id?: number | string; name?: string } }>;
    };
    const groups = Array.isArray(payload?.data) ? payload.data : [];
    const matched = groups.some(
      (entry) => String(entry?.group?.id ?? '') === String(targetGroupId),
    );

    if (matched) {
      return {
        verified: true,
        robloxUserId,
        message: 'Sorğu Təsdiqləndi',
      };
    }

    return {
      verified: false,
      robloxUserId,
      reason: 'not_in_group',
      message: 'Roblox hesabınız bu topluluğa üzv deyil.',
    };
  } catch {
    return {
      verified: false,
      robloxUserId,
      reason: 'roblox_unavailable',
      message: 'Roblox xidməti ilə əlaqə yaradıla bilmədi.',
    };
  }
}

export async function verifyRobloxTaskCompletion(params: {
  robloxUsername: string;
  taskType: 'user' | 'community';
  robloxTargetId: string;
}): Promise<RobloxVerifyResult> {
  const targetId = String(params.robloxTargetId || '').trim();
  if (!NUMERIC_ID_REGEX.test(targetId)) {
    return {
      verified: false,
      reason: 'invalid_target_id',
      message: 'Görev üçün etibarlı Roblox ID təyin edilməyib.',
    };
  }

  const userLookup = await resolveRobloxUserIdByUsername(params.robloxUsername);
  if (userLookup.ok === false) {
    return {
      verified: false,
      reason: userLookup.reason,
      message: userLookup.message,
    };
  }

  if (params.taskType === 'community') {
    const res = await checkUserGroupMembership(userLookup.userId, targetId);
    return { ...res, resolvedUsername: userLookup.name };
  }

  const res = await checkUserFollowings(userLookup.userId, targetId);
  return { ...res, resolvedUsername: userLookup.name };
}
