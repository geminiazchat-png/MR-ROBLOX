import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Clapperboard,
  Copy,
  Edit3,
  Eye,
  Heart,
  Image as ImageIcon,
  Lock,
  MicOff,
  Minus,
  Palette,
  Phone,
  PhoneCall,
  PhoneOff,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { ASSETS, apiFetch, uploadMediaFile } from '../api';
import {
  AdminActiveCallRecord,
  AdminRoScrollAccount,
  AdminUserRecord,
  BADGE_CATALOG,
  BadgeType,
  GroupChat,
  LockedMsgTheme,
  MSG_COLOR_CATALOG,
  MSG_GAMING_THEME_CATALOG,
  MSG_THEME_CATALOG,
  PhoneRequestRecord,
  PlusPlan,
  PlusRequestRecord,
  RoScrollPost,
  ThemeRequestRecord,
  UserMe,
} from '../types';
import { Avatar } from './Avatar';
import { NoSpaceInput } from './NoSpaceInput';
import {
  PlusBadge,
  resolveAccountBadges,
  UltraPlusBadge,
  VerifiedBadge,
  VerifiedBadges,
} from './VerifiedBadge';

interface AdminModalProps {
  me: UserMe;
  externalActiveCalls?: AdminActiveCallRecord[];
  onClose: () => void;
  onDataChanged: () => void;
}

type AdminTab = 'users' | 'create_user' | 'groups' | 'requests' | 'calls' | 'roscroll';

export function AdminModal({
  me,
  externalActiveCalls = [],
  onClose,
  onDataChanged,
}: AdminModalProps) {
  const [tab, setTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [groups, setGroups] = useState<GroupChat[]>([]);
  const [serverActiveCalls, setServerActiveCalls] = useState<AdminActiveCallRecord[]>([]);
  const [requests, setRequests] = useState<PhoneRequestRecord[]>([]);
  const [plusRequests, setPlusRequests] = useState<PlusRequestRecord[]>([]);
  const [themeRequests, setThemeRequests] = useState<ThemeRequestRecord[]>([]);
  const [roAccounts, setRoAccounts] = useState<AdminRoScrollAccount[]>([]);
  const [roPosts, setRoPosts] = useState<RoScrollPost[]>([]);
  const [selectedRoAccountId, setSelectedRoAccountId] = useState<string>('');
  const [selectedRoPostId, setSelectedRoPostId] = useState<string>('');
  const [followerAmount, setFollowerAmount] = useState<string>('50');
  const [postMetricAmount, setPostMetricAmount] = useState<string>('100');
  const [roBusy, setRoBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Merge server calls (WS mode) with client Presence calls (Supabase Realtime mode)
  const activeCalls = React.useMemo(() => {
    const map = new Map<string, AdminActiveCallRecord>();
    for (const c of serverActiveCalls) map.set(c.id, c);
    for (const c of externalActiveCalls) {
      if (!map.has(c.id)) map.set(c.id, c);
    }
    return Array.from(map.values());
  }, [serverActiveCalls, externalActiveCalls]);

  // Create user state
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAvatar, setNewAvatar] = useState<string | null>(null);
  const [newUnlockedThemes, setNewUnlockedThemes] = useState<LockedMsgTheme[]>([]);
  const [newBadges, setNewBadges] = useState<BadgeType[]>([]);
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);
  const newUserFileRef = useRef<HTMLInputElement>(null);

  // Edit user state
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editPhone, setEditPhone] = useState('');

  // Group create/edit state
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupAvatar, setGroupAvatar] = useState<string>(ASSETS.defaultGroup);
  const [groupMembers, setGroupMembers] = useState<string[]>([me.id]);
  const groupFileRef = useRef<HTMLInputElement>(null);

  async function loadOverview() {
    setLoading(true);
    try {
      const data = await apiFetch<{
        users: AdminUserRecord[];
        groups: GroupChat[];
        activeCalls?: AdminActiveCallRecord[];
        phoneRequests: PhoneRequestRecord[];
        plusRequests?: PlusRequestRecord[];
        themeRequests?: ThemeRequestRecord[];
      }>('/api/admin/overview');
      setUsers(data.users);
      setGroups(data.groups);
      setServerActiveCalls(data.activeCalls || []);
      setRequests(data.phoneRequests);
      setPlusRequests(data.plusRequests || []);
      setThemeRequests(data.themeRequests || []);
      await loadRoScrollOverview();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Məlumatlar yüklənmədi');
    } finally {
      setLoading(false);
    }
  }

  async function loadRoScrollOverview() {
    try {
      const ro = await apiFetch<{
        accounts: AdminRoScrollAccount[];
        posts: RoScrollPost[];
      }>('/api/admin/roscroll/overview');
      setRoAccounts(ro.accounts);
      setRoPosts(ro.posts);
      if (ro.accounts.length > 0) {
        setSelectedRoAccountId((prev) =>
          prev && ro.accounts.some((a) => a.id === prev) ? prev : ro.accounts[0].id,
        );
      } else {
        setSelectedRoAccountId('');
      }
    } catch {
      // Ignore if unavailable
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  function flashStatus(msg: string) {
    setStatusMsg(msg);
    setErrorMsg('');
    window.setTimeout(() => setStatusMsg(''), 3500);
  }

  async function copyPassword(userId: string, plain: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plain);
      } else {
        const ta = document.createElement('textarea');
        ta.value = plain;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedUserId(userId);
      window.setTimeout(() => {
        setCopiedUserId((prev) => (prev === userId ? null : prev));
      }, 2000);
      flashStatus('Şifrə kopyalandı!');
    } catch {
      setErrorMsg('Şifrəni kopyalamaq mümkün olmadı');
    }
  }

  function toggleNewUserTheme(themeId: LockedMsgTheme) {
    setNewUnlockedThemes((prev) =>
      prev.includes(themeId) ? prev.filter((t) => t !== themeId) : [...prev, themeId],
    );
  }

  function toggleNewUserBadge(badgeId: BadgeType) {
    setNewBadges((prev) => {
      if (prev.includes(badgeId)) return prev.filter((b) => b !== badgeId);
      if (prev.length >= 3) return prev;
      return [...prev, badgeId];
    });
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername,
          password: newPassword,
          phone: newPhone,
          avatarUrl: newAvatar,
          unlockedThemes: newUnlockedThemes,
          badges: newBadges,
        }),
      });
      setNewUsername('');
      setNewPassword('');
      setNewPhone('');
      setNewAvatar(null);
      setNewUnlockedThemes([]);
      setNewBadges([]);
      await loadOverview();
      onDataChanged();
      setTab('users');
      flashStatus('Yeni hesab yaradıldı!');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Hesab yaradılmadı');
    }
  }

  async function toggleUserBadge(u: AdminUserRecord, badgeId: BadgeType) {
    const current = resolveAccountBadges(u.badges, u.username, u.id);
    const has = current.includes(badgeId);
    if (!has && current.length >= 3) {
      setErrorMsg('1 hesaba maksimum 3 tik verilə bilər.');
      return;
    }
    const next = has ? current.filter((b) => b !== badgeId) : [...current, badgeId];
    const meta = BADGE_CATALOG.find((b) => b.id === badgeId);
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ badges: next }),
      });
      await loadOverview();
      onDataChanged();
      flashStatus(
        `${u.username} üçün ${meta?.title || badgeId} (${meta?.meaning || ''}) ${
          has ? 'silindi' : 'verildi'
        }.`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Tik yenilənmədi');
    }
  }

  async function toggleUserPlus(
    u: AdminUserRecord,
    nextActive: boolean,
    tier: PlusPlan = 'plus',
  ) {
    try {
      await apiFetch(`/api/admin/users/${u.id}/plus`, {
        method: 'POST',
        body: JSON.stringify({ active: nextActive, tier, months: 1 }),
      });
      await loadOverview();
      onDataChanged();
      const label = tier === 'ultraplus' ? 'UltraPlus' : 'HiChat Plus';
      flashStatus(
        nextActive
          ? `${u.username} üçün ${label} (1 ay) aktiv edildi!`
          : `${u.username} üçün Plus/UltraPlus ləğv edildi.`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Plus statusu dəyişdirilmədi');
    }
  }

  async function toggleUserTheme(u: AdminUserRecord, theme: LockedMsgTheme) {
    const has = u.unlockedThemes.includes(theme);
    const next = has
      ? u.unlockedThemes.filter((t) => t !== theme)
      : [...u.unlockedThemes, theme];
    const meta = MSG_THEME_CATALOG.find((t) => t.id === theme);
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ unlockedThemes: next }),
      });
      await loadOverview();
      onDataChanged();
      flashStatus(
        `${u.username} üçün ${meta?.label || theme} teması ${
          has ? 'kilidləndi' : 'açıldı'
        }.`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Tema yenilənmədi');
    }
  }

  function startEditUser(u: AdminUserRecord) {
    setEditingUser(u);
    setEditUsername(u.username);
    setEditPassword(u.passwordPlain);
    setEditPhone(u.phone);
  }

  async function saveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    try {
      await apiFetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          username: editUsername,
          password: editPassword,
          phone: editPhone,
        }),
      });
      setEditingUser(null);
      await loadOverview();
      onDataChanged();
      flashStatus('İstifadəçi məlumatları yeniləndi!');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Yenilənə bilmədi');
    }
  }

  async function handleDeleteUser(u: AdminUserRecord) {
    try {
      await apiFetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      await loadOverview();
      onDataChanged();
      flashStatus(`${u.username} hesabı silindi.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Silinmədi');
    }
  }

  function startCreateGroup() {
    setEditingGroupId(null);
    setGroupName('');
    setGroupAvatar(ASSETS.defaultGroup);
    setGroupMembers([me.id]);
  }

  function startEditGroup(g: GroupChat) {
    setEditingGroupId(g.id);
    setGroupName(g.name);
    setGroupAvatar(g.avatarUrl || ASSETS.defaultGroup);
    setGroupMembers(g.memberIds);
  }

  function toggleGroupMember(uid: string) {
    setGroupMembers((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  }

  async function handleSaveGroup(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      if (editingGroupId) {
        await apiFetch(`/api/admin/groups/${editingGroupId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: groupName,
            avatarUrl: groupAvatar,
            memberIds: groupMembers,
          }),
        });
        flashStatus('Qrup yeniləndi!');
      } else {
        await apiFetch('/api/admin/groups', {
          method: 'POST',
          body: JSON.stringify({
            name: groupName,
            avatarUrl: groupAvatar,
            memberIds: groupMembers,
          }),
        });
        flashStatus('Yeni qrup yaradıldı!');
      }
      startCreateGroup();
      await loadOverview();
      onDataChanged();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Qrup yadda saxlanılmadı');
    }
  }

  async function handleDeleteGroup(groupId: string) {
    try {
      await apiFetch(`/api/admin/groups/${groupId}`, { method: 'DELETE' });
      if (editingGroupId === groupId) startCreateGroup();
      await loadOverview();
      onDataChanged();
      flashStatus('Qrup silindi.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Qrup silinmədi');
    }
  }

  async function resolveRequest(reqId: string, decision: 'approved' | 'rejected') {
    try {
      await apiFetch(`/api/admin/phone-requests/${reqId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await loadOverview();
      onDataChanged();
      flashStatus(
        decision === 'approved'
          ? 'Nömrə dəyişdirmə icazəsi təsdiqləndi!'
          : 'İstək rədd edildi.',
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Əməliyyat alınmadı');
    }
  }

  async function resolvePlusRequest(reqId: string, decision: 'approved' | 'rejected') {
    try {
      await apiFetch(`/api/admin/plus-requests/${reqId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await loadOverview();
      onDataChanged();
      flashStatus(
        decision === 'approved'
          ? 'HiChat Plus ödənişi təsdiqləndi və abunəlik aktiv edildi!'
          : 'HiChat Plus sorğusu rədd edildi.',
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Əməliyyat alınmadı');
    }
  }

  async function resolveThemeRequest(reqId: string, decision: 'approved' | 'rejected') {
    try {
      await apiFetch(`/api/admin/theme-requests/${reqId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await loadOverview();
      onDataChanged();
      flashStatus(
        decision === 'approved'
          ? 'Mesaj teması ödənişi təsdiqləndi və istifadəçiyə açıldı!'
          : 'Mesaj teması sorğusu rədd edildi.',
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Əməliyyat alınmadı');
    }
  }

  async function kickFromCall(targetUserId: string, call: AdminActiveCallRecord) {
    try {
      await apiFetch('/api/admin/calls/kick', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId,
          kind: call.kind,
          groupId: call.groupId,
        }),
      });
      await loadOverview();
      onDataChanged();
      const targetName = users.find((u) => u.id === targetUserId)?.username || 'İstifadəçi';
      flashStatus(`${targetName} canlı zəngdən çıxarıldı.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Zəngdən çıxarmaq mümkün olmadı');
    }
  }

  async function controlCallParticipant(
    targetUserId: string,
    call: AdminActiveCallRecord,
    action: 'mute' | 'video-off',
  ) {
    try {
      await apiFetch('/api/admin/calls/control', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId,
          action,
          kind: call.kind,
          groupId: call.groupId,
        }),
      });
      const targetName = users.find((u) => u.id === targetUserId)?.username || 'İstifadəçi';
      flashStatus(
        action === 'mute'
          ? `${targetName} üçün mikrofon bağlandı.`
          : `${targetName} üçün kamera bağlandı.`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Əməliyyat yerinə yetirilmədi');
    }
  }

  async function handleBoostFollowers(mode: 'add' | 'remove') {
    if (!selectedRoAccountId) {
      setErrorMsg('Zəhmət olmasa HiScroll profili seçin');
      return;
    }
    const qty = Math.floor(Number(followerAmount));
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorMsg('Düzgün takipçi sayı daxil edin (minimum 1)');
      return;
    }
    setRoBusy(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ accounts: AdminRoScrollAccount[]; posts: RoScrollPost[] }>(
        '/api/admin/roscroll/boost-followers',
        {
          method: 'POST',
          body: JSON.stringify({ accountId: selectedRoAccountId, amount: qty, mode }),
        },
      );
      setRoAccounts(res.accounts);
      setRoPosts(res.posts);
      onDataChanged();
      const target = res.accounts.find((a) => a.id === selectedRoAccountId);
      flashStatus(
        `@${target?.handle || 'profil'} üçün ${qty} takipçi ${
          mode === 'add' ? 'göndərildi' : 'silindi'
        }!`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Əməliyyat alınmadı');
    } finally {
      setRoBusy(false);
    }
  }

  async function handleBoostPostMetricFor(
    postId: string,
    metric: 'views' | 'likes',
    mode: 'add' | 'remove',
  ) {
    if (!postId) {
      setErrorMsg('Zəhmət olmasa əvvəlcə video və ya şəkil seçin');
      return;
    }
    const qty = Math.floor(Number(postMetricAmount));
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorMsg('Düzgün say daxil edin (minimum 1)');
      return;
    }
    setRoBusy(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ accounts: AdminRoScrollAccount[]; posts: RoScrollPost[] }>(
        '/api/admin/roscroll/boost-post',
        {
          method: 'POST',
          body: JSON.stringify({ postId, metric, amount: qty, mode }),
        },
      );
      setRoAccounts(res.accounts);
      setRoPosts(res.posts);
      onDataChanged();
      flashStatus(
        `Seçilən videoya ${qty} ${metric === 'views' ? 'baxış' : 'bəyənmə'} ${
          mode === 'add' ? 'göndərildi' : 'silindi'
        }!`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Əməliyyat alınmadı');
    } finally {
      setRoBusy(false);
    }
  }

  const pendingCount =
    requests.filter((r) => r.status === 'pending').length +
    plusRequests.filter((r) => r.status === 'pending').length +
    themeRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#131A26]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold">İDARƏ — Admin Paneli</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hesablar, şifrələr, kilidli mesaj temaları, qruplar və nömrə icazələri
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-6 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'users'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Bütün hesablar ({users.length})
          </button>

          <button
            type="button"
            onClick={() => setTab('create_user')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'create_user'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Yeni hesab yarat
          </button>

          <button
            type="button"
            onClick={() => setTab('groups')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'groups'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Qruplar ({groups.length})
          </button>

          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'requests'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Phone className="h-3.5 w-3.5" />
            İcazə istəkləri {pendingCount > 0 ? `(${pendingCount})` : ''}
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('calls');
              loadOverview();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'calls'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Aktiv zənglər {activeCalls.length > 0 ? `(${activeCalls.length})` : ''}
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('roscroll');
              loadRoScrollOverview();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'roscroll'
                ? 'bg-white text-rose-600 shadow-sm dark:bg-slate-800 dark:text-rose-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Clapperboard className="h-3.5 w-3.5" />
            HiScroll İdarəsi ({roAccounts.length})
          </button>
        </div>

        {(statusMsg || errorMsg) && (
          <div className="px-6 pt-3">
            {statusMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {errorMsg}
              </div>
            )}
          </div>
        )}

        {/* Content Viewport */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">Yüklənir...</div>
          ) : (
            <AnimatePresence mode="wait">
              {tab === 'users' && (
                <motion.div
                  key="tab-users"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-4"
                >
                  {editingUser && (
                    <form
                      onSubmit={saveEditUser}
                      className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/60 dark:bg-blue-950/20"
                    >
                      <div className="mb-3 flex items-center justify-between">
                        <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                          Hesabı redaktə et: {editingUser.username}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingUser(null)}
                          className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
                        >
                          Ləğv et
                        </button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <NoSpaceInput
                          label="İstifadəçi adı"
                          value={editUsername}
                          onChange={setEditUsername}
                        />
                        <NoSpaceInput
                          label="Şifrə"
                          value={editPassword}
                          onChange={setEditPassword}
                        />
                        <NoSpaceInput
                          label="Əlaqə nömrəsi"
                          type="tel"
                          value={editPhone}
                          onChange={setEditPhone}
                        />
                      </div>
                      <div className="mt-3 flex justify-end">
                        <button
                          type="submit"
                          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          Dəyişiklikləri saxla
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Hesab</th>
                          <th className="px-4 py-3 font-semibold">Parol</th>
                          <th className="px-4 py-3 font-semibold">Telefon nömrəsi</th>
                          <th className="px-4 py-3 font-semibold">Tiklər (max 3)</th>
                          <th className="px-4 py-3 font-semibold">HiChat Plus</th>
                          <th className="px-4 py-3 font-semibold">Rənglər və Temalar</th>
                          <th className="px-4 py-3 text-right font-semibold">Əməliyyatlar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {users.map((u) => {
                          const userBadges = resolveAccountBadges(u.badges, u.username, u.id);
                          return (
                            <tr
                              key={u.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                            >
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2.5">
                                  <Avatar src={u.avatarUrl} name={u.username} size="sm" />
                                  <div>
                                    <div className="flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                                      <span>{u.username}</span>
                                      <VerifiedBadges
                                        badges={u.badges}
                                        username={u.username}
                                        userId={u.id}
                                        isPlus={u.isPlus}
                                        plusTier={u.plusTier}
                                      />
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {u.role === 'admin' ? 'Admin (HiChat)' : 'İstifadəçi'}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="inline-flex items-center gap-1.5">
                                  <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
                                    {u.passwordPlain}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyPassword(u.id, u.passwordPlain)}
                                    title="Şifrəni kopyala"
                                    aria-label="Şifrəni kopyala"
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-500 hover:bg-blue-50 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-blue-400"
                                  >
                                    {copiedUserId === u.id ? (
                                      <Check className="h-3 w-3 text-emerald-500" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono-num text-slate-700 dark:text-slate-300">
                                {u.phone ? u.phone : <span className="text-slate-400">Qeyd edilməyib</span>}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-1">
                                  {BADGE_CATALOG.map((b) => {
                                    const active = userBadges.includes(b.id);
                                    return (
                                      <button
                                        key={b.id}
                                        type="button"
                                        onClick={() => toggleUserBadge(u, b.id)}
                                        title={`${b.title} — ${b.meaning}`}
                                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                          active
                                            ? `${b.bgClass} ${b.borderClass} text-slate-900 dark:text-white`
                                            : 'border-slate-200 bg-slate-50 text-slate-400 opacity-70 hover:opacity-100 dark:border-slate-700 dark:bg-slate-800'
                                        }`}
                                      >
                                        <VerifiedBadge badge={b.id} sizeClass="h-3.5 w-3.5" />
                                        <span>{b.title.split(' ')[0]}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex flex-col items-start gap-1">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        toggleUserPlus(
                                          u,
                                          u.plusTier !== 'plus',
                                          'plus',
                                        )
                                      }
                                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                        u.plusTier === 'plus'
                                          ? 'border-amber-400/60 bg-gradient-to-r from-amber-500/20 to-violet-500/20 text-amber-700 dark:text-amber-300'
                                          : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-amber-400/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                      }`}
                                    >
                                      <PlusBadge sizeClass="h-3.5 w-3.5" />
                                      <span>{u.plusTier === 'plus' ? 'Plus (Ləğv)' : 'Plus'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        toggleUserPlus(
                                          u,
                                          u.plusTier !== 'ultraplus',
                                          'ultraplus',
                                        )
                                      }
                                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                        u.plusTier === 'ultraplus'
                                          ? 'border-cyan-400/70 bg-gradient-to-r from-cyan-500/20 to-amber-500/20 text-cyan-700 dark:text-cyan-300'
                                          : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-cyan-400/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                      }`}
                                    >
                                      <UltraPlusBadge sizeClass="h-3.5 w-3.5" />
                                      <span>
                                        {u.plusTier === 'ultraplus'
                                          ? 'UltraPlus (Ləğv)'
                                          : 'UltraPlus'}
                                      </span>
                                    </button>
                                  </div>
                                  {u.isPlus && u.plusInfo?.expiresAt && (
                                    <span className="text-[10px] font-mono-num text-slate-400">
                                      {u.plusTier === 'ultraplus' ? 'UltraPlus' : 'Plus'} ·{' '}
                                      {new Date(u.plusInfo.expiresAt).toLocaleDateString('az-AZ')}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex max-w-[330px] flex-col gap-2">
                                  <div>
                                    <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      Mesaj Rəngləri
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {MSG_COLOR_CATALOG.map((theme) => {
                                        const unlocked = u.unlockedThemes.includes(theme.id);
                                        return (
                                          <button
                                            key={theme.id}
                                            type="button"
                                            onClick={() => toggleUserTheme(u, theme.id)}
                                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                              unlocked
                                                ? `${theme.cssClass} border-transparent ${
                                                    theme.id === 'gold'
                                                      ? '!text-amber-950'
                                                      : 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]'
                                                  } shadow-sm`
                                                : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                            }`}
                                          >
                                            {unlocked ? (
                                              <Unlock className="h-2.5 w-2.5" />
                                            ) : (
                                              <Lock className="h-2.5 w-2.5" />
                                            )}
                                            <span>{theme.label}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div>
                                    <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-indigo-500 dark:text-indigo-400">
                                      Mesaj Temaları
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {MSG_GAMING_THEME_CATALOG.map((theme) => {
                                        const unlocked = u.unlockedThemes.includes(theme.id);
                                        return (
                                          <button
                                            key={theme.id}
                                            type="button"
                                            onClick={() => toggleUserTheme(u, theme.id)}
                                            title={`${theme.label} (${theme.priceAzn.toFixed(2)} ₼)`}
                                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                              unlocked
                                                ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                                                : 'border-slate-200 bg-slate-100 text-slate-500 hover:border-indigo-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                            }`}
                                          >
                                            {unlocked ? (
                                              <Unlock className="h-2.5 w-2.5" />
                                            ) : (
                                              <Lock className="h-2.5 w-2.5" />
                                            )}
                                            <span>{theme.label}</span>
                                            <span className="opacity-75">{theme.priceAzn.toFixed(2)}₼</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditUser(u)}
                                    title="Redaktə et"
                                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                                  >
                                    <Edit3 className="h-4 w-4" />
                                  </button>
                                  {u.id !== me.id && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteUser(u)}
                                      title="Hesabı sil"
                                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </motion.div>
              )}

              {tab === 'create_user' && (
                <motion.form
                  key="tab-create-user"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  onSubmit={handleCreateUser}
                  className="mx-auto max-w-xl space-y-4 rounded-2xl border border-slate-200 p-5 dark:border-slate-800"
                >
                  <h3 className="font-display text-sm font-bold">Yeni istifadəçi hesabı yarat</h3>

                  <div className="flex items-center gap-4">
                    <Avatar src={newAvatar} name={newUsername || 'Yeni'} size="lg" />
                    <div>
                      <input
                        ref={newUserFileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const up = await uploadMediaFile(file);
                          setNewAvatar(up.url);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => newUserFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        Profil şəkli seç (istəyə bağlı)
                      </button>
                    </div>
                  </div>

                  <NoSpaceInput
                    label="İstifadəçi adı"
                    value={newUsername}
                    onChange={setNewUsername}
                    placeholder="Məsələn: ƏLİ_PRO"
                  />
                  <NoSpaceInput
                    label="Şifrə"
                    type="password"
                    value={newPassword}
                    onChange={setNewPassword}
                    placeholder="Minimum 4 simvol, boşluqsuz"
                  />
                  <NoSpaceInput
                    label="Əlaqə nömrəsi (istəyə bağlı)"
                    type="tel"
                    value={newPhone}
                    onChange={setNewPhone}
                    placeholder="İstəsəniz boş buraxa bilərsiniz"
                  />

                  <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Palette className="h-3.5 w-3.5 text-blue-500" />
                        Başlanğıcda açılacaq mesaj rəngləri
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {MSG_COLOR_CATALOG.map((theme) => {
                          const checked = newUnlockedThemes.includes(theme.id);
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => toggleNewUserTheme(theme.id)}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                                checked
                                  ? `${theme.cssClass} border-transparent ${
                                      theme.id === 'gold'
                                        ? '!text-amber-950'
                                        : 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]'
                                    } shadow-sm`
                                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                              }`}
                            >
                              {checked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                              <span>{theme.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                        Başlanğıcda açılacaq mesaj temaları
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {MSG_GAMING_THEME_CATALOG.map((theme) => {
                          const checked = newUnlockedThemes.includes(theme.id);
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => toggleNewUserTheme(theme.id)}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                                checked
                                  ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                              }`}
                            >
                              {checked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                              <span>{theme.label}</span>
                              <span className="opacity-75">({theme.priceAzn.toFixed(2)} ₼)</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Başlanğıc tiklər (1 nəfərə max 3 tik)</span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {BADGE_CATALOG.map((b) => {
                        const checked = newBadges.includes(b.id);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => toggleNewUserBadge(b.id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                              checked
                                ? `${b.bgClass} ${b.borderClass} text-slate-900 dark:text-white`
                                : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                            }`}
                          >
                            <VerifiedBadge badge={b.id} sizeClass="h-4 w-4" />
                            <span>
                              {b.title} ({b.meaning})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full rounded-xl bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Hesabı yarat
                  </button>
                </motion.form>
              )}

              {tab === 'groups' && (
                <motion.div
                  key="tab-groups"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="grid gap-6 lg:grid-cols-2"
                >
                  {/* Group Create/Edit Form */}
                  <form
                    onSubmit={handleSaveGroup}
                    className="space-y-4 rounded-2xl border border-slate-200 p-5 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold">
                        {editingGroupId ? 'Qrupu redaktə et' : 'Yeni qrup yarat'}
                      </h3>
                      {editingGroupId && (
                        <button
                          type="button"
                          onClick={startCreateGroup}
                          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Yeni qrup rejiminə keç
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-4">
                      <Avatar src={groupAvatar} name={groupName || 'Qrup'} size="lg" />
                      <div>
                        <input
                          ref={groupFileRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const up = await uploadMediaFile(file);
                            setGroupAvatar(up.url);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => groupFileRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          Qrup profil şəkli seç
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Qrupun adı
                      </label>
                      <input
                        type="text"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        placeholder="Məsələn: Blox Fruits Komandası"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Qrupda kimlər olacaq?
                      </label>
                      <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                        {users.map((u) => {
                          const checked = groupMembers.includes(u.id);
                          const isCreator = u.id === me.id;
                          return (
                            <label
                              key={u.id}
                              className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                            >
                              <div className="flex items-center gap-2.5">
                                <Avatar src={u.avatarUrl} name={u.username} size="xs" />
                                <span className="inline-flex items-center gap-1 text-xs font-semibold">
                                  {u.username}
                                  <VerifiedBadges
                                    badges={u.badges}
                                    username={u.username}
                                    userId={u.id}
                                    isPlus={u.isPlus}
                                    plusTier={u.plusTier}
                                  />
                                </span>
                              </div>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isCreator}
                                onChange={() => toggleGroupMember(u.id)}
                                className="h-4 w-4 rounded border-slate-300 text-blue-600"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full rounded-xl bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      {editingGroupId ? 'Qrup dəyişikliklərini saxla' : 'Qrupu yarat'}
                    </button>
                  </form>

                  {/* Existing Groups List */}
                  <div className="space-y-3">
                    <h3 className="font-display text-sm font-bold">Mövcud qruplar</h3>
                    {groups.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-800">
                        Hələ heç bir qrup yaradılmayıb. Sol tərəfdən yeni qrup yarada bilərsiniz.
                      </div>
                    ) : (
                      groups.map((g) => (
                        <div
                          key={g.id}
                          className="flex items-center justify-between rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar src={g.avatarUrl} name={g.name} size="md" />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold">{g.name}</div>
                              <div className="text-xs text-slate-500">
                                {g.memberIds.length} üzv
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEditGroup(g)}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                            >
                              Redaktə et
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteGroup(g.id)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}

              {tab === 'requests' && (
                <motion.div
                  key="tab-requests"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-6"
                >
                  {/* HiChat Plus & UltraPlus Ödəniş Sorğuları */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <UltraPlusBadge sizeClass="h-4 w-4" />
                      <h3 className="font-display text-sm font-bold">
                        HiChat Plus və UltraPlus Ödəniş Sorğuları
                      </h3>
                    </div>
                    {plusRequests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
                        Hələ abunəlik sifarişi yoxdur.
                      </div>
                    ) : (
                      plusRequests.map((pr) => {
                        const isUltra = pr.plan === 'ultraplus';
                        return (
                          <div
                            key={pr.id}
                            className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
                              isUltra
                                ? 'border-cyan-400/50 bg-cyan-50/40 dark:border-cyan-500/35 dark:bg-cyan-950/15'
                                : 'border-amber-300/50 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-950/15'
                            }`}
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                                {isUltra ? (
                                  <UltraPlusBadge sizeClass="h-4 w-4" />
                                ) : (
                                  <PlusBadge sizeClass="h-4 w-4" />
                                )}
                                <span>{pr.username}</span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                                    isUltra
                                      ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300'
                                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  {isUltra ? 'UltraPlus' : 'Plus'}
                                </span>
                                <span className="rounded bg-slate-900/10 px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-slate-800 dark:bg-white/10 dark:text-white">
                                  {pr.priceAzn.toFixed(2)} ₼
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {pr.monthNumber}-ci ay ·{' '}
                                {pr.paymentMethod === 'm10'
                                  ? 'm10 (+994 60 579 65 91)'
                                  : pr.paymentMethod === 'card'
                                    ? 'Bank kartı (5243 ... 7290)'
                                    : 'Ödəniş'}{' '}
                                {pr.last4 ? `· Son 4 rəqəm: ${pr.last4}` : ''} ·{' '}
                                {new Date(pr.createdAt).toLocaleString('az-AZ')}
                              </div>
                              {pr.note && (
                                <div className="mt-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] text-slate-700 dark:bg-slate-900/80 dark:text-slate-200">
                                  Qeyd: {pr.note}
                                </div>
                              )}
                            </div>
                            {pr.status === 'pending' ? (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => resolvePlusRequest(pr.id, 'rejected')}
                                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  Rədd et
                                </button>
                                <button
                                  type="button"
                                  onClick={() => resolvePlusRequest(pr.id, 'approved')}
                                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Ödənişi təsdiqlə və aktiv et
                                </button>
                              </div>
                            ) : (
                              <span
                                className={`text-xs font-semibold ${
                                  pr.status === 'approved' ? 'text-emerald-600' : 'text-red-500'
                                }`}
                              >
                                {pr.status === 'approved'
                                  ? `Təsdiqləndi (${isUltra ? 'UltraPlus' : 'Plus'} aktiv)`
                                  : 'Rədd edildi'}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Mesaj Temaları Ödəniş Sorğuları */}
                  <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-indigo-500" />
                      <h3 className="font-display text-sm font-bold">
                        Mesaj Temaları Ödəniş Sorğuları
                      </h3>
                    </div>
                    {themeRequests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
                        Hələ mesaj teması sifarişi yoxdur.
                      </div>
                    ) : (
                      themeRequests.map((tr) => (
                        <div
                          key={tr.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-300/60 bg-indigo-50/40 p-4 dark:border-indigo-500/30 dark:bg-indigo-950/15"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                              <Sparkles className="h-4 w-4 text-indigo-500" />
                              <span>{tr.username}</span>
                              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-700 dark:text-indigo-300">
                                {tr.themeLabel}
                              </span>
                              <span className="rounded bg-slate-900/10 px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-slate-800 dark:bg-white/10 dark:text-white">
                                {tr.priceAzn.toFixed(2)} ₼
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {tr.paymentMethod === 'm10'
                                ? 'm10 (+994 60 579 65 91)'
                                : 'Bank kartı (5243 ... 7290)'}{' '}
                              · Son 4 rəqəm: <span className="font-mono-num font-bold">{tr.last4}</span> ·{' '}
                              {new Date(tr.createdAt).toLocaleString('az-AZ')}
                            </div>
                          </div>
                          {tr.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => resolveThemeRequest(tr.id, 'rejected')}
                                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                              >
                                <X className="h-3.5 w-3.5" />
                                Rədd et
                              </button>
                              <button
                                type="button"
                                onClick={() => resolveThemeRequest(tr.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Ödənişi təsdiqlə və aç
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                tr.status === 'approved' ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {tr.status === 'approved' ? 'Təsdiqləndi (Tema açıldı)' : 'Rədd edildi'}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Telefon nömrəsi dəyişdirmə icazə istəkləri */}
                  <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                    <h3 className="font-display text-sm font-bold">
                      Telefon nömrəsi dəyişdirmə icazə istəkləri
                    </h3>
                    {requests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-800">
                        Hələ telefon nömrəsi dəyişdirmə icazə istəyi yoxdur.
                      </div>
                    ) : (
                      requests.map((r) => (
                        <div
                          key={r.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-800"
                        >
                          <div>
                            <div className="text-sm font-bold">{r.username}</div>
                            <div className="mt-0.5 text-xs text-slate-500">
                              Hazırkı nömrə: <span className="font-mono-num">{r.phone}</span> ·{' '}
                              {new Date(r.createdAt).toLocaleString('az-AZ')}
                            </div>
                          </div>
                          {r.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => resolveRequest(r.id, 'rejected')}
                                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                              >
                                <X className="h-3.5 w-3.5" />
                                Rədd et
                              </button>
                              <button
                                type="button"
                                onClick={() => resolveRequest(r.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Qəbul et
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                r.status === 'approved' ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {r.status === 'approved' ? 'Qəbul edildi' : 'Rədd edildi'}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
              {tab === 'calls' && (
                <motion.div
                  key="tab-calls"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display text-sm font-bold">
                        Hazırda davam edən canlı zənglər
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Admin olaraq istənilən oyunçunu zəngdən dərhal ata bilərsiniz.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={loadOverview}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Yenilə
                    </button>
                  </div>

                  {activeCalls.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500 dark:border-slate-800">
                      Hazırda heç bir aktiv səsli və ya görüntülü zəng yoxdur.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activeCalls.map((call) => (
                        <div
                          key={call.id}
                          className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                              {call.isVideo ? (
                                <Video className="h-4 w-4 text-blue-500" />
                              ) : (
                                <PhoneCall className="h-4 w-4 text-emerald-500" />
                              )}
                              <span className="text-sm font-bold">{call.roomLabel}</span>
                              <span className="text-xs text-slate-400">
                                · {call.kind === 'group' ? 'Qrup zəngi' : 'Şəxsi zəng'}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono-num text-slate-400">
                              {new Date(call.startedAt).toLocaleTimeString('az-AZ', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-2">
                            {call.participantIds.map((pid) => {
                              const participant = users.find((u) => u.id === pid);
                              const uname = participant?.username || 'İstifadəçi';
                              return (
                                <div
                                  key={pid}
                                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60"
                                >
                                  <Avatar
                                    src={participant?.avatarUrl}
                                    name={uname}
                                    size="xs"
                                  />
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold">
                                    {uname}
                                    <VerifiedBadges
                                      badges={participant?.badges}
                                      username={uname}
                                      userId={pid}
                                      isPlus={participant?.isPlus}
                                      plusTier={participant?.plusTier}
                                    />
                                  </span>
                                  {pid !== me.id && (
                                    <div className="flex flex-wrap items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => controlCallParticipant(pid, call, 'mute')}
                                        title="Səsini bağla"
                                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                                      >
                                        <MicOff className="h-3 w-3" />
                                        Səs bağla
                                      </button>
                                      {call.isVideo && (
                                        <button
                                          type="button"
                                          onClick={() => controlCallParticipant(pid, call, 'video-off')}
                                          title="Kameranı bağla"
                                          className="inline-flex items-center gap-1 rounded-lg border border-blue-400/50 bg-blue-500/15 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-500/25 dark:text-blue-300"
                                        >
                                          <VideoOff className="h-3 w-3" />
                                          Görüntü bağla
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => kickFromCall(pid, call)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                                      >
                                        <PhoneOff className="h-3 w-3" />
                                        Zəngdən at
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {tab === 'roscroll' && (
                <motion.div
                  key="tab-roscroll"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold">
                        HiScroll Takipçi, Baxış və Bəyənmə İdarəetməsi
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        İstənilən HiScroll profilinə takipçi, seçilən videosuna isə baxış və ya bəyənmə göndərib silə bilərsiniz.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={loadRoScrollOverview}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Yenilə
                    </button>
                  </div>

                  {roAccounts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500 dark:border-slate-800">
                      Hələ heç bir HiScroll hesabı yaradılmayıb.
                    </div>
                  ) : (
                    (() => {
                      const selectedAcc =
                        roAccounts.find((a) => a.id === selectedRoAccountId) || roAccounts[0];
                      const accPosts = roPosts.filter((p) => p.authorId === selectedAcc?.id);
                      const activePost =
                        accPosts.find((p) => p.id === selectedRoPostId) || accPosts[0] || null;
                      const effectivePostId = activePost?.id || '';

                      return (
                        <div className="grid gap-5 lg:grid-cols-2">
                          {/* Follower Boost / Remove Card */}
                          <div className="rounded-2xl border border-slate-200 p-4 space-y-4 dark:border-slate-800">
                            <div>
                              <label className="mb-1.5 block text-xs font-bold">
                                1. HiScroll Profilini seçin
                              </label>
                              <select
                                value={selectedAcc?.id || ''}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  setSelectedRoAccountId(nextId);
                                  const firstPost = roPosts.find((p) => p.authorId === nextId);
                                  setSelectedRoPostId(firstPost?.id || '');
                                }}
                                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-900"
                              >
                                {roAccounts.map((acc) => (
                                  <option key={acc.id} value={acc.id}>
                                    @{acc.handle} ({acc.displayName}) — {acc.followersCount} takipçi
                                  </option>
                                ))}
                              </select>
                            </div>

                            {selectedAcc && (
                              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Avatar
                                    src={selectedAcc.avatarUrl}
                                    name={selectedAcc.displayName}
                                    size="md"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1 truncate text-xs font-bold">
                                      <span className="truncate">{selectedAcc.displayName} (@{selectedAcc.handle})</span>
                                      <VerifiedBadges
                                        badges={selectedAcc.badges}
                                        isPlus={selectedAcc.isPlus}
                                        plusTier={selectedAcc.plusTier}
                                      />
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                      Takipçi: <span className="font-mono-num font-bold">{selectedAcc.followersCount}</span> · Video/Şəkil: {selectedAcc.postsCount}
                                    </div>
                                    {selectedAcc.linkedChatUsername && (
                                      <div className="text-[10px] text-blue-500">
                                        Bağlı hesab: {selectedAcc.linkedChatUsername}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyPassword(selectedAcc.id, selectedAcc.passwordPlain)
                                  }
                                  title="HiScroll şifrəsini kopyala"
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-200/70 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  {copiedUserId === selectedAcc.id ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                  Şifrə
                                </button>
                              </div>
                            )}

                            <div>
                              <label className="mb-1.5 block text-xs font-bold">
                                Takipçi sayı
                              </label>
                              <input
                                type="number"
                                min={1}
                                value={followerAmount}
                                onChange={(e) => setFollowerAmount(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono-num outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={roBusy}
                                onClick={() => handleBoostFollowers('add')}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Takipçi göndər
                              </button>
                              <button
                                type="button"
                                disabled={roBusy}
                                onClick={() => handleBoostFollowers('remove')}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                <Minus className="h-3.5 w-3.5" />
                                Takipçi sil
                              </button>
                            </div>
                          </div>

                          {/* Post Views & Likes Boost / Remove Card */}
                          <div className="rounded-2xl border border-slate-200 p-4 space-y-4 dark:border-slate-800">
                            <div>
                              <label className="mb-1.5 block text-xs font-bold">
                                2. @{selectedAcc?.handle} profilinin videosunu / şəklini seçin
                              </label>
                              {accPosts.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                                  Bu profilin hələ paylaşdığı video və ya şəkil yoxdur.
                                </div>
                              ) : (
                                <select
                                  value={effectivePostId}
                                  onChange={(e) => setSelectedRoPostId(e.target.value)}
                                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-900"
                                >
                                  {accPosts.map((p, i) => (
                                    <option key={p.id} value={p.id}>
                                      #{i + 1} [{p.mediaType === 'video' ? 'Video' : 'Şəkil'}]{' '}
                                      {p.caption ? p.caption.slice(0, 36) : 'Başlıqsız paylaşım'} —{' '}
                                      {p.viewsCount} baxış · {p.likesCount} bəyənmə
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>

                            {activePost && (
                              <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
                                {activePost.mediaType === 'video' ? (
                                  <video
                                    src={activePost.mediaUrl}
                                    muted
                                    className="h-14 w-11 rounded-lg bg-black object-cover shrink-0"
                                  />
                                ) : (
                                  <img
                                    src={activePost.mediaUrl}
                                    alt=""
                                    className="h-14 w-11 rounded-lg bg-black object-cover shrink-0"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-xs font-bold">
                                    {activePost.caption || 'Başlıqsız paylaşım'}
                                  </div>
                                  <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                                    <span className="inline-flex items-center gap-1 font-mono-num">
                                      <Eye className="h-3.5 w-3.5 text-blue-500" />
                                      {activePost.viewsCount} baxış
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-mono-num">
                                      <Heart className="h-3.5 w-3.5 text-rose-500" />
                                      {activePost.likesCount} bəyənmə
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}

                            <div>
                              <label className="mb-1.5 block text-xs font-bold">
                                Baxış / Bəyənmə sayı
                              </label>
                              <input
                                type="number"
                                min={1}
                                value={postMetricAmount}
                                onChange={(e) => setPostMetricAmount(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono-num outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={roBusy || !effectivePostId}
                                onClick={() => {
                                  if (effectivePostId !== selectedRoPostId) {
                                    setSelectedRoPostId(effectivePostId);
                                  }
                                  handleBoostPostMetricFor(effectivePostId, 'views', 'add');
                                }}
                                className="inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Baxış göndər
                              </button>
                              <button
                                type="button"
                                disabled={roBusy || !effectivePostId}
                                onClick={() =>
                                  handleBoostPostMetricFor(effectivePostId, 'views', 'remove')
                                }
                                className="inline-flex items-center justify-center gap-1 rounded-xl border border-blue-300 bg-blue-50 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                              >
                                <Minus className="h-3.5 w-3.5" />
                                Baxış sil
                              </button>
                              <button
                                type="button"
                                disabled={roBusy || !effectivePostId}
                                onClick={() =>
                                  handleBoostPostMetricFor(effectivePostId, 'likes', 'add')
                                }
                                className="inline-flex items-center justify-center gap-1 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                              >
                                <Heart className="h-3.5 w-3.5" />
                                Bəyənmə göndər
                              </button>
                              <button
                                type="button"
                                disabled={roBusy || !effectivePostId}
                                onClick={() =>
                                  handleBoostPostMetricFor(effectivePostId, 'likes', 'remove')
                                }
                                className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-300 bg-rose-50 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                              >
                                <Minus className="h-3.5 w-3.5" />
                                Bəyənmə sil
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>
      </motion.div>
    </div>
  );
}
