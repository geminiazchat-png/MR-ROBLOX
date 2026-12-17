import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Clapperboard,
  ClipboardList,
  Clock,
  Copy,
  Edit3,
  Eye,
  Heart,
  Image as ImageIcon,
  Lock,
  Megaphone,
  MicOff,
  Minus,
  Palette,
  Phone,
  PhoneCall,
  PhoneOff,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  Tag,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Wand2,
  X,
} from 'lucide-react';
import { ASSETS, apiFetch, formatPhoneDisplay, uploadMediaFile } from '../api';
import { TASK_PRESET_IMAGES } from '../taskAssets';
import {
  AdminActiveCallRecord,
  AdminRoScrollAccount,
  AdminUserRecord,
  BADGE_CATALOG,
  BORDER_CATALOG,
  BadgeType,
  BorderRequestRecord,
  GroupChat,
  LockedBorderId,
  LockedMsgTheme,
  MSG_COLOR_CATALOG,
  MSG_GAMING_THEME_CATALOG,
  MSG_THEME_CATALOG,
  NovaPurchaseRequestRecord,
  OrderReceiptPayload,
  PhoneRequestRecord,
  PlusPlan,
  PlusRequestRecord,
  PricingMap,
  PromoDurationUnit,
  RegistrationRequestRecord,
  RoScrollPost,
  TaskItem,
  TaskTargetType,
  ThemeRequestRecord,
  UserMe,
} from '../types';
import { sendOrderReceiptEmail } from '../emailOtp';
import { Avatar } from './Avatar';
import { NoSpaceInput } from './NoSpaceInput';
import { PhoneCountryInput } from './PhoneCountryInput';
import {
  NovaIcon,
  PlusBadge,
  resolveAccountBadges,
  UltraPlusBadge,
  VerifiedBadge,
  VerifiedBadges,
} from './VerifiedBadge';
import {
  getLocaleForLanguage,
  localizeServerMessage,
  useLanguage,
  useTr,
} from '../i18n';

interface AdminModalProps {
  me: UserMe;
  externalActiveCalls?: AdminActiveCallRecord[];
  onClose: () => void;
  onDataChanged: () => void;
}

type AdminTab =
  | 'users'
  | 'guests'
  | 'create_user'
  | 'registrations'
  | 'groups'
  | 'announcement'
  | 'requests'
  | 'pricing'
  | 'tasks'
  | 'calls'
  | 'roscroll';

export function AdminModal({
  me,
  externalActiveCalls = [],
  onClose,
  onDataChanged,
}: AdminModalProps) {
  const [lang] = useLanguage();
  const locale = getLocaleForLanguage(lang);
  const tr = useTr();
  const [tab, setTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [groups, setGroups] = useState<GroupChat[]>([]);
  const [serverActiveCalls, setServerActiveCalls] = useState<AdminActiveCallRecord[]>([]);
  const [requests, setRequests] = useState<PhoneRequestRecord[]>([]);
  const [plusRequests, setPlusRequests] = useState<PlusRequestRecord[]>([]);
  const [themeRequests, setThemeRequests] = useState<ThemeRequestRecord[]>([]);
  const [borderRequests, setBorderRequests] = useState<BorderRequestRecord[]>([]);
  const [novaRequests, setNovaRequests] = useState<NovaPurchaseRequestRecord[]>([]);
  const [registrationRequests, setRegistrationRequests] = useState<RegistrationRequestRecord[]>([]);
  const [pricingMap, setPricingMap] = useState<PricingMap>({});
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

  const regularUsers = React.useMemo(() => users.filter((u) => !u.isGuest), [users]);
  const guestUsers = React.useMemo(() => users.filter((u) => Boolean(u.isGuest)), [users]);

  // Create user state
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAvatar, setNewAvatar] = useState<string | null>(null);
  const [newUnlockedThemes, setNewUnlockedThemes] = useState<LockedMsgTheme[]>([]);
  const [newBadges, setNewBadges] = useState<BadgeType[]>([]);
  const [pendingRegReqForCreate, setPendingRegReqForCreate] = useState<{
    id: string;
    requestedName: string;
  } | null>(null);
  const [lastAutoCreatedCreds, setLastAutoCreatedCreds] = useState<{
    requestedName: string;
    username: string;
    password: string;
  } | null>(null);
  const [regBusyId, setRegBusyId] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);
  const newUserFileRef = useRef<HTMLInputElement>(null);

  // Edit user state
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editBio, setEditBio] = useState('');

  // Group create/edit state
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupAvatar, setGroupAvatar] = useState<string>(ASSETS.defaultGroup);
  const [groupAvatarUploading, setGroupAvatarUploading] = useState(false);
  const [updatingGroupAvatarId, setUpdatingGroupAvatarId] = useState<string | null>(null);
  const [groupMembers, setGroupMembers] = useState<string[]>([me.id]);
  const [groupMemberSearch, setGroupMemberSearch] = useState('');

  // MV_TOFİQ Duyuru (Broadcast Announcement) state
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [announcementSending, setAnnouncementSending] = useState(false);

  // Dynamic Pricing Editor State
  const [customNovaInputs, setCustomNovaInputs] = useState<Record<string, string>>({});
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(null);
  const [pricePermanentInput, setPricePermanentInput] = useState('');
  const [pricePromoInput, setPricePromoInput] = useState('');
  const [priceDurationValue, setPriceDurationValue] = useState('24');
  const [priceDurationUnit, setPriceDurationUnit] = useState<PromoDurationUnit>('hour');
  const [pricePermanentNovaInput, setPricePermanentNovaInput] = useState('');
  const [pricePromoNovaInput, setPricePromoNovaInput] = useState('');
  const [priceNovaDurationValue, setPriceNovaDurationValue] = useState('24');
  const [priceNovaDurationUnit, setPriceNovaDurationUnit] = useState<PromoDurationUnit>('hour');
  const [priceSaving, setPriceSaving] = useState(false);

  // Tasks (Görevlər) Admin State
  const [tasksList, setTasksList] = useState<TaskItem[]>([]);
  const [tasksDailyLimitInput, setTasksDailyLimitInput] = useState('2');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitleInput, setTaskTitleInput] = useState('');
  const [taskDescInput, setTaskDescInput] = useState('');
  const [taskDurationInput, setTaskDurationInput] = useState('3-5 dəqiqə');
  const [taskRewardInput, setTaskRewardInput] = useState('5');
  const [taskActionUrlInput, setTaskActionUrlInput] = useState('');
  const [taskTypeInput, setTaskTypeInput] = useState<TaskTargetType>('user');
  const [taskTargetIdInput, setTaskTargetIdInput] = useState('');
  const [taskImageInput, setTaskImageInput] = useState(TASK_PRESET_IMAGES[0].url);
  const [taskImageUploading, setTaskImageUploading] = useState(false);
  const [taskBusy, setTaskBusy] = useState(false);
  const taskImageFileRef = useRef<HTMLInputElement>(null);

  async function loadOverview(silent = false) {
    if (!silent && users.length === 0) {
      setLoading(true);
    }
    try {
      const data = await apiFetch<{
        users: AdminUserRecord[];
        groups: GroupChat[];
        activeCalls?: AdminActiveCallRecord[];
        phoneRequests: PhoneRequestRecord[];
        plusRequests?: PlusRequestRecord[];
        themeRequests?: ThemeRequestRecord[];
        borderRequests?: BorderRequestRecord[];
        novaRequests?: NovaPurchaseRequestRecord[];
        registrationRequests?: RegistrationRequestRecord[];
        pricing?: PricingMap;
        roscroll?: {
          accounts: AdminRoScrollAccount[];
          posts: RoScrollPost[];
        };
        tasksConfig?: {
          dailyLimit: number;
          tasks: TaskItem[];
        };
      }>('/api/admin/overview');
      setUsers(data.users);
      setGroups(data.groups);
      setServerActiveCalls(data.activeCalls || []);
      setRequests(data.phoneRequests);
      setPlusRequests(data.plusRequests || []);
      setThemeRequests(data.themeRequests || []);
      setBorderRequests(data.borderRequests || []);
      setNovaRequests(data.novaRequests || []);
      setRegistrationRequests(data.registrationRequests || []);
      if (data.pricing) {
        setPricingMap(data.pricing);
      }
      if (data.tasksConfig) {
        setTasksList(data.tasksConfig.tasks || []);
        setTasksDailyLimitInput(String(data.tasksConfig.dailyLimit ?? 2));
      }
      if (data.roscroll) {
        const accounts = data.roscroll.accounts || [];
        setRoAccounts(accounts);
        setRoPosts(data.roscroll.posts || []);
        if (accounts.length > 0) {
          setSelectedRoAccountId((prev) =>
            prev && accounts.some((a) => a.id === prev) ? prev : accounts[0].id,
          );
        } else {
          setSelectedRoAccountId('');
        }
      }
      // Pre-select admin accounts for new groups by default when first loaded
      if (!editingGroupId) {
        const defaultAdminIds = data.users
          .filter((u) => u.role === 'admin' || u.id === me.id)
          .map((u) => u.id);
        setGroupMembers((prev) =>
          prev.length <= 1 && defaultAdminIds.length > 1
            ? Array.from(new Set([me.id, ...defaultAdminIds]))
            : prev,
        );
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Məlumatlar yüklənmədi'),
      );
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
      flashStatus(tr('Şifrə kopyalandı!'));
    } catch {
      setErrorMsg(tr('Şifrəni kopyalamaq mümkün olmadı'));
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
          registrationRequestId: pendingRegReqForCreate?.id || undefined,
        }),
      });
      const wasRegReq = Boolean(pendingRegReqForCreate);
      setNewUsername('');
      setNewPassword('');
      setNewPhone('');
      setNewAvatar(null);
      setNewUnlockedThemes([]);
      setNewBadges([]);
      setPendingRegReqForCreate(null);
      await loadOverview(true);
      onDataChanged();
      setTab('users');
      flashStatus(
        wasRegReq ? tr('Müraciət üzrə hesab yaradıldı!') : tr('Yeni hesab yaradıldı!'),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Hesab yaradılmadı'),
      );
    }
  }

  async function handleAutoApproveRegistration(req: RegistrationRequestRecord) {
    setRegBusyId(req.id);
    setErrorMsg('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        user: AdminUserRecord;
        request: RegistrationRequestRecord;
      }>(`/api/admin/registration-requests/${req.id}/auto`, {
        method: 'POST',
      });
      setLastAutoCreatedCreds({
        requestedName: req.requestedName,
        username: res.request.createdUsername || res.user.username,
        password: res.request.createdPasswordPlain || res.user.passwordPlain,
      });
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Avtomatik hesab yaradıldı: {username}', { username: res.user.username }));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Avtomatik hesab yaradılmadı'),
      );
    } finally {
      setRegBusyId(null);
    }
  }

  async function handleRejectRegistration(reqId: string) {
    setRegBusyId(reqId);
    setErrorMsg('');
    try {
      await apiFetch(`/api/admin/registration-requests/${reqId}/reject`, {
        method: 'POST',
      });
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Qeydiyyat müraciəti rədd edildi.'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Əməliyyat alınmadı'),
      );
    } finally {
      setRegBusyId(null);
    }
  }

  function startManualRegistration(req: RegistrationRequestRecord) {
    setPendingRegReqForCreate({ id: req.id, requestedName: req.requestedName });
    const suggested = req.requestedName.replace(/\s+/g, '');
    setNewUsername(suggested);
    setNewPassword('');
    setNewPhone('');
    setNewAvatar(null);
    setNewUnlockedThemes([]);
    setNewBadges([]);
    setTab('create_user');
  }

  async function toggleUserBadge(u: AdminUserRecord, badgeId: BadgeType) {
    const current = resolveAccountBadges(u.badges, u.username, u.id);
    const has = current.includes(badgeId);
    if (!has && current.length >= 3) {
      setErrorMsg(tr('1 hesaba maksimum 3 tik verilə bilər.'));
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
      const titleText = meta ? tr(meta.title) : badgeId;
      const meaningText = meta ? tr(meta.meaning) : '';
      flashStatus(
        has
          ? tr('{username} üçün {title} ({meaning}) silindi.', {
              username: u.username,
              title: titleText,
              meaning: meaningText,
            })
          : tr('{username} üçün {title} ({meaning}) verildi.', {
              username: u.username,
              title: titleText,
              meaning: meaningText,
            }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Tik yenilənmədi'),
      );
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
      const label = tier === 'ultraplus' ? 'UltraPlus' : 'WChat Plus';
      flashStatus(
        nextActive
          ? tr('{username} üçün {label} (1 ay) aktiv edildi!', { username: u.username, label })
          : tr('{username} üçün Plus/UltraPlus ləğv edildi.', { username: u.username }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Plus statusu dəyişdirilmədi'),
      );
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
      const themeLabel = meta ? tr(meta.label) : theme;
      flashStatus(
        has
          ? tr('{username} üçün {label} teması kilidləndi.', {
              username: u.username,
              label: themeLabel,
            })
          : tr('{username} üçün {label} teması açıldı.', {
              username: u.username,
              label: themeLabel,
            }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Tema yenilənmədi'),
      );
    }
  }

  async function toggleUserBorder(u: AdminUserRecord, borderId: LockedBorderId) {
    const current = u.unlockedBorders || [];
    const has = current.includes(borderId);
    const next = has
      ? current.filter((b) => b !== borderId)
      : [...current, borderId];
    const nextActive =
      has && u.activeAvatarBorder === borderId
        ? 'none'
        : !has
          ? borderId
          : u.activeAvatarBorder || 'none';
    const meta = BORDER_CATALOG.find((b) => b.id === borderId);
    try {
      await apiFetch(`/api/admin/users/${u.id}/borders`, {
        method: 'POST',
        body: JSON.stringify({
          unlockedBorders: next,
          activeAvatarBorder: nextActive,
        }),
      });
      await loadOverview(true);
      onDataChanged();
      const borderLabel = meta ? tr(meta.label) : borderId;
      flashStatus(
        has
          ? tr('{username} üçün {label} profil kənarlığı kilidləndi.', {
              username: u.username,
              label: borderLabel,
            })
          : tr('{username} üçün {label} profil kənarlığı açıldı və taxıldı.', {
              username: u.username,
              label: borderLabel,
            }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Profil kənarlığı yenilənmədi'),
      );
    }
  }

  async function adjustUserNova(u: AdminUserRecord, delta: number) {
    try {
      await apiFetch(`/api/admin/users/${u.id}/nova`, {
        method: 'POST',
        body: JSON.stringify({ delta }),
      });
      await loadOverview(true);
      onDataChanged();
      flashStatus(
        tr('{username} üçün NOVA balansı {delta} dəyişdirildi.', {
          username: u.username,
          delta: delta > 0 ? `+${delta}` : String(delta),
        }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('NOVA balansı dəyişdirilmədi'),
      );
    }
  }

  async function toggleUserNovaTransfer(u: AdminUserRecord) {
    const nextAllowed = u.canSendNova === false;
    try {
      await apiFetch(`/api/admin/users/${u.id}/nova-transfer-permission`, {
        method: 'POST',
        body: JSON.stringify({ canSendNova: nextAllowed }),
      });
      await loadOverview(true);
      onDataChanged();
      flashStatus(
        nextAllowed
          ? tr('{username} üçün dosta NOVA göndərmək açıldı.', { username: u.username })
          : tr('{username} üçün dosta NOVA göndərmək bağlandı.', { username: u.username }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('NOVA göndərmə icazəsi yenilənə bilmədi'),
      );
    }
  }

  function startEditUser(u: AdminUserRecord) {
    setEditingUser(u);
    setEditUsername(u.username);
    setEditPassword(u.passwordPlain);
    setEditPhone(u.phone);
    setEditBio(u.bio || '');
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
          bio: editBio.trim(),
        }),
      });
      setEditingUser(null);
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('İstifadəçi məlumatları yeniləndi!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Yenilənə bilmədi'),
      );
    }
  }

  async function handleDeleteUser(u: AdminUserRecord) {
    try {
      await apiFetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('{username} hesabı silindi.', { username: u.username }));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Silinmədi'),
      );
    }
  }

  function startCreateGroup() {
    setEditingGroupId(null);
    setGroupName('');
    setGroupAvatar(ASSETS.defaultGroup);
    setGroupMemberSearch('');
    const adminIds = users
      .filter((u) => u.role === 'admin' || u.id === me.id)
      .map((u) => u.id);
    setGroupMembers(Array.from(new Set([me.id, ...adminIds])));
  }

  function startEditGroup(g: GroupChat) {
    setEditingGroupId(g.id);
    setGroupName(g.name);
    setGroupAvatar(g.avatarUrl || ASSETS.defaultGroup);
    setGroupMemberSearch('');
    setGroupMembers(g.memberIds);
  }

  function toggleGroupMember(uid: string) {
    setGroupMembers((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  }

  async function handleSaveGroup(e: React.FormEvent) {
    e.preventDefault();
    if (groupAvatarUploading) return;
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
        flashStatus(tr('Qrup yeniləndi!'));
      } else {
        await apiFetch('/api/admin/groups', {
          method: 'POST',
          body: JSON.stringify({
            name: groupName,
            avatarUrl: groupAvatar,
            memberIds: groupMembers,
          }),
        });
        flashStatus(tr('Yeni qrup yaradıldı!'));
      }
      startCreateGroup();
      await loadOverview(true);
      onDataChanged();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Qrup yadda saxlanılmadı'),
      );
    }
  }

  async function handleQuickGroupAvatarUpload(groupId: string, file: File) {
    setUpdatingGroupAvatarId(groupId);
    setErrorMsg('');
    try {
      const up = await uploadMediaFile(file);
      await apiFetch(`/api/admin/groups/${encodeURIComponent(groupId)}/avatar`, {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: up.url }),
      });
      if (editingGroupId === groupId) {
        setGroupAvatar(up.url);
      }
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Qrup profil şəkli yeniləndi!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Qrup profil şəkli yüklənmədi'),
      );
    } finally {
      setUpdatingGroupAvatarId(null);
    }
  }

  async function handleSendAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    const cleanBody = announcementBody.trim();
    if (!cleanBody) {
      setErrorMsg(tr('Duyuru mətni yazın.'));
      return;
    }
    setAnnouncementSending(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; sentCount: number }>(
        '/api/admin/announcement',
        {
          method: 'POST',
          body: JSON.stringify({
            title: announcementTitle.trim(),
            body: cleanBody,
          }),
        },
      );
      setAnnouncementTitle('');
      setAnnouncementBody('');
      onDataChanged();
      flashStatus(
        tr('Duyuru bütün istifadəçilərə ({count} nəfər) göndərildi!', {
          count: res.sentCount,
        }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Duyuru göndərilə bilmədi'),
      );
    } finally {
      setAnnouncementSending(false);
    }
  }

  async function handleDeleteGroup(groupId: string) {
    try {
      await apiFetch(`/api/admin/groups/${groupId}`, { method: 'DELETE' });
      if (editingGroupId === groupId) startCreateGroup();
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Qrup silindi.'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Qrup silinmədi'),
      );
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
          ? tr('Nömrə dəyişdirmə icazəsi təsdiqləndi!')
          : tr('İstək rədd edildi.'),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Əməliyyat alınmadı'),
      );
    }
  }

  async function resolvePlusRequest(reqId: string, decision: 'approved' | 'rejected') {
    try {
      const res = await apiFetch<{
        ok: boolean;
        decision: string;
        orderReceipt?: OrderReceiptPayload | null;
      }>(`/api/admin/plus-requests/${reqId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (decision === 'approved' && res.orderReceipt?.email) {
        void sendOrderReceiptEmail(res.orderReceipt).catch(() => {});
      }
      await loadOverview();
      onDataChanged();
      flashStatus(
        decision === 'approved'
          ? tr('WChat Plus ödənişi təsdiqləndi və abunəlik aktiv edildi!')
          : tr('WChat Plus sorğusu rədd edildi.'),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Əməliyyat alınmadı'),
      );
    }
  }

  async function resolveThemeRequest(reqId: string, decision: 'approved' | 'rejected') {
    try {
      const res = await apiFetch<{
        ok: boolean;
        decision: string;
        orderReceipt?: OrderReceiptPayload | null;
      }>(`/api/admin/theme-requests/${reqId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (decision === 'approved' && res.orderReceipt?.email) {
        void sendOrderReceiptEmail(res.orderReceipt).catch(() => {});
      }
      await loadOverview();
      onDataChanged();
      flashStatus(
        decision === 'approved'
          ? tr('Mesaj teması ödənişi təsdiqləndi və istifadəçiyə açıldı!')
          : tr('Mesaj teması sorğusu rədd edildi.'),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Əməliyyat alınmadı'),
      );
    }
  }

  async function resolveBorderRequest(reqId: string, decision: 'approved' | 'rejected') {
    try {
      const res = await apiFetch<{
        ok: boolean;
        decision: string;
        orderReceipt?: OrderReceiptPayload | null;
      }>(`/api/admin/border-requests/${reqId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (decision === 'approved' && res.orderReceipt?.email) {
        void sendOrderReceiptEmail(res.orderReceipt).catch(() => {});
      }
      await loadOverview(true);
      onDataChanged();
      flashStatus(
        decision === 'approved'
          ? tr('Profil kənarlığı ödənişi təsdiqləndi və istifadəçiyə açıldı!')
          : tr('Profil kənarlığı sorğusu rədd edildi.'),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Əməliyyat alınmadı'),
      );
    }
  }

  async function resolveNovaRequest(reqId: string, decision: 'approved' | 'rejected') {
    try {
      const res = await apiFetch<{
        ok: boolean;
        decision: string;
        orderReceipt?: OrderReceiptPayload | null;
      }>(`/api/admin/nova-requests/${reqId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (decision === 'approved' && res.orderReceipt?.email) {
        void sendOrderReceiptEmail(res.orderReceipt).catch(() => {});
      }
      await loadOverview(true);
      onDataChanged();
      flashStatus(
        decision === 'approved'
          ? tr('NOVA paketi ödənişi təsdiqləndi və balans artırıldı!')
          : tr('NOVA paketi sorğusu rədd edildi.'),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Əməliyyat alınmadı'),
      );
    }
  }

  function startEditPrice(itemKey: string) {
    const item = pricingMap[itemKey];
    if (!item) return;
    setEditingPriceKey(itemKey);
    setPricePermanentInput(String(item.regularPriceAzn.toFixed(2)));
    setPricePromoInput(
      item.isPromoActive
        ? String(item.priceAzn.toFixed(2))
        : String(Math.max(0.01, Number((item.regularPriceAzn * 0.7).toFixed(2)))),
    );
    setPriceDurationValue('24');
    setPriceDurationUnit('hour');
    setPricePermanentNovaInput(String(item.regularNovaPrice));
    setPricePromoNovaInput(
      item.isNovaPromoActive
        ? String(item.novaPrice)
        : String(Math.max(1, Math.round(item.regularNovaPrice * 0.7))),
    );
    setPriceNovaDurationValue('24');
    setPriceNovaDurationUnit('hour');
  }

  async function handleSavePermanentPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPriceKey) return;
    const val = Number(pricePermanentInput);
    if (!Number.isFinite(val) || val <= 0) {
      setErrorMsg(tr('Düzgün daimi qiymət daxil edin.'));
      return;
    }
    setPriceSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; pricing: PricingMap }>('/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          itemKey: editingPriceKey,
          permanentPriceAzn: val,
        }),
      });
      if (res.pricing) {
        setPricingMap(res.pricing);
        if (res.pricing[editingPriceKey]) {
          setPricePermanentNovaInput(String(res.pricing[editingPriceKey].regularNovaPrice));
        }
      }
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Daimi qiymət yeniləndi!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Qiymət yenilənmədi'),
      );
    } finally {
      setPriceSaving(false);
    }
  }

  async function handleSavePromoPrice() {
    if (!editingPriceKey) return;
    const val = Number(pricePromoInput);
    const dur = Math.floor(Number(priceDurationValue));
    if (!Number.isFinite(val) || val <= 0) {
      setErrorMsg(tr('Düzgün endirim qiyməti daxil edin.'));
      return;
    }
    if (!Number.isFinite(dur) || dur <= 0) {
      setErrorMsg(tr('Müddət minimum 1 olmalıdır.'));
      return;
    }
    setPriceSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; pricing: PricingMap }>('/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          itemKey: editingPriceKey,
          promoPriceAzn: val,
          durationValue: dur,
          durationUnit: priceDurationUnit,
        }),
      });
      if (res.pricing) setPricingMap(res.pricing);
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Müvəqqəti kampaniya aktiv edildi!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Kampaniya başladılmadı'),
      );
    } finally {
      setPriceSaving(false);
    }
  }

  async function handleClearPromoPrice(itemKey: string) {
    setPriceSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; pricing: PricingMap }>('/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          itemKey,
          clearPromo: true,
        }),
      });
      if (res.pricing) setPricingMap(res.pricing);
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Kampaniya dayandırıldı və adi qiymətə qayıdıldı.'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Kampaniya dayandırılmadı'),
      );
    } finally {
      setPriceSaving(false);
    }
  }

  async function handleSavePermanentNovaPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPriceKey) return;
    const val = Math.round(Number(pricePermanentNovaInput));
    if (!Number.isFinite(val) || val <= 0) {
      setErrorMsg(tr('Düzgün daimi NOVA qiyməti daxil edin.'));
      return;
    }
    setPriceSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; pricing: PricingMap }>('/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          itemKey: editingPriceKey,
          permanentNovaPrice: val,
        }),
      });
      if (res.pricing) {
        setPricingMap(res.pricing);
        if (res.pricing[editingPriceKey]) {
          setPricePermanentNovaInput(String(res.pricing[editingPriceKey].regularNovaPrice));
        }
      }
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Daimi NOVA qiyməti yeniləndi!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('NOVA qiyməti yenilənmədi'),
      );
    } finally {
      setPriceSaving(false);
    }
  }

  async function handleResetNovaAuto() {
    if (!editingPriceKey) return;
    setPriceSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; pricing: PricingMap }>('/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          itemKey: editingPriceKey,
          resetNovaAuto: true,
        }),
      });
      if (res.pricing) {
        setPricingMap(res.pricing);
        if (res.pricing[editingPriceKey]) {
          setPricePermanentNovaInput(String(res.pricing[editingPriceKey].regularNovaPrice));
        }
      }
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('NOVA qiyməti avtomatik 15x qaydasına qaytarıldı.'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('NOVA qiyməti sıfırlanmadı'),
      );
    } finally {
      setPriceSaving(false);
    }
  }

  async function handleSavePromoNovaPrice() {
    if (!editingPriceKey) return;
    const val = Math.round(Number(pricePromoNovaInput));
    const dur = Math.floor(Number(priceNovaDurationValue));
    if (!Number.isFinite(val) || val <= 0) {
      setErrorMsg(tr('Düzgün NOVA kampaniya qiyməti daxil edin.'));
      return;
    }
    if (!Number.isFinite(dur) || dur <= 0) {
      setErrorMsg(tr('Müddət minimum 1 olmalıdır.'));
      return;
    }
    setPriceSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; pricing: PricingMap }>('/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          itemKey: editingPriceKey,
          promoNovaPrice: val,
          novaDurationValue: dur,
          novaDurationUnit: priceNovaDurationUnit,
        }),
      });
      if (res.pricing) setPricingMap(res.pricing);
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('Müvəqqəti NOVA kampaniyası aktiv edildi!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('NOVA kampaniyası başladılmadı'),
      );
    } finally {
      setPriceSaving(false);
    }
  }

  async function handleClearPromoNovaPrice(itemKey: string) {
    setPriceSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; pricing: PricingMap }>('/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          itemKey,
          clearNovaPromo: true,
        }),
      });
      if (res.pricing) setPricingMap(res.pricing);
      await loadOverview(true);
      onDataChanged();
      flashStatus(tr('NOVA kampaniyası dayandırıldı.'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('NOVA kampaniyası dayandırılmadı'),
      );
    } finally {
      setPriceSaving(false);
    }
  }

  function startCreateTask() {
    setEditingTaskId(null);
    setTaskTitleInput('');
    setTaskDescInput('');
    setTaskDurationInput('3-5 dəqiqə');
    setTaskRewardInput('5');
    setTaskActionUrlInput('');
    setTaskTypeInput('user');
    setTaskTargetIdInput('');
    setTaskImageInput(TASK_PRESET_IMAGES[0].url);
  }

  function startEditTask(task: TaskItem) {
    setEditingTaskId(task.id);
    setTaskTitleInput(task.title);
    setTaskDescInput(task.description);
    setTaskDurationInput(task.durationText);
    setTaskRewardInput(String(task.rewardNova));
    setTaskActionUrlInput(task.actionUrl || '');
    setTaskTypeInput(task.taskType === 'community' ? 'community' : 'user');
    setTaskTargetIdInput(task.robloxTargetId || '');
    setTaskImageInput(task.imageUrl || TASK_PRESET_IMAGES[0].url);
  }

  async function handleTaskImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setTaskImageUploading(true);
    setErrorMsg('');
    try {
      const res = await uploadMediaFile(file, file.name);
      if (res.mediaType !== 'image') {
        setErrorMsg(tr('Zəhmət olmasa yalnız şəkil faylı seçin.'));
        return;
      }
      setTaskImageInput(res.url);
      flashStatus(tr('Qalereyadan şəkil yükləndi!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Şəkil yüklənə bilmədi'),
      );
    } finally {
      setTaskImageUploading(false);
    }
  }

  async function handleSaveTaskDailyLimit(e: React.FormEvent) {
    e.preventDefault();
    const limit = Math.floor(Number(tasksDailyLimitInput));
    if (!Number.isFinite(limit) || limit < 1 || limit > 50) {
      setErrorMsg(tr('Gündəlik görev limiti 1 ilə 50 arasında olmalıdır'));
      return;
    }
    setTaskBusy(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        tasksConfig: { dailyLimit: number; tasks: TaskItem[] };
      }>('/api/admin/tasks/settings', {
        method: 'POST',
        body: JSON.stringify({ dailyLimit: limit }),
      });
      if (res.tasksConfig) {
        setTasksList(res.tasksConfig.tasks || []);
        setTasksDailyLimitInput(String(res.tasksConfig.dailyLimit));
      }
      onDataChanged();
      flashStatus(tr('Gündəlik görev limiti yeniləndi!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Limit yenilənə bilmədi'),
      );
    } finally {
      setTaskBusy(false);
    }
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    const title = taskTitleInput.trim();
    const rewardNova = Math.floor(Number(taskRewardInput));
    const cleanTargetId = taskTargetIdInput.replace(/\D/g, '').trim();
    if (!title) {
      setErrorMsg(tr('Görev başlığını daxil edin.'));
      return;
    }
    if (!Number.isFinite(rewardNova) || rewardNova < 1) {
      setErrorMsg(tr('Veriləcək NOVA miqdarı ən azı 1 olmalıdır'));
      return;
    }
    if (!cleanTargetId) {
      setErrorMsg(
        taskTypeInput === 'community'
          ? tr('Roblox topluluq ID-sini düzgün daxil edin (yalnız rəqəmlər).')
          : tr('Roblox istifadəçi ID-sini düzgün daxil edin (yalnız rəqəmlər).'),
      );
      return;
    }
    setTaskBusy(true);
    setErrorMsg('');
    try {
      const payload = {
        title,
        description: taskDescInput.trim(),
        durationText: taskDurationInput.trim() || '3-5 dəqiqə',
        rewardNova,
        actionUrl: taskActionUrlInput.trim(),
        imageUrl: taskImageInput || TASK_PRESET_IMAGES[0].url,
        taskType: taskTypeInput,
        robloxTargetId: cleanTargetId,
      };
      const res = await apiFetch<{
        ok: boolean;
        tasksConfig: { dailyLimit: number; tasks: TaskItem[] };
      }>(editingTaskId ? `/api/admin/tasks/${encodeURIComponent(editingTaskId)}` : '/api/admin/tasks', {
        method: editingTaskId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      if (res.tasksConfig) {
        setTasksList(res.tasksConfig.tasks || []);
      }
      const wasEditing = Boolean(editingTaskId);
      startCreateTask();
      onDataChanged();
      flashStatus(wasEditing ? tr('Görev yeniləndi!') : tr('Yeni görev yaradıldı!'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Görev saxlanıla bilmədi'),
      );
    } finally {
      setTaskBusy(false);
    }
  }

  async function handleDeleteTask(taskId: string) {
    setTaskBusy(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        tasksConfig: { dailyLimit: number; tasks: TaskItem[] };
      }>(`/api/admin/tasks/${encodeURIComponent(taskId)}`, {
        method: 'DELETE',
      });
      if (res.tasksConfig) {
        setTasksList(res.tasksConfig.tasks || []);
      }
      if (editingTaskId === taskId) {
        startCreateTask();
      }
      onDataChanged();
      flashStatus(tr('Görev silindi.'));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Görev silinə bilmədi'),
      );
    } finally {
      setTaskBusy(false);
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
      const targetName = users.find((u) => u.id === targetUserId)?.username || tr('İstifadəçi');
      flashStatus(tr('{name} canlı zəngdən çıxarıldı.', { name: targetName }));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Zəngdən çıxarmaq mümkün olmadı'),
      );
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
      const targetName = users.find((u) => u.id === targetUserId)?.username || tr('İstifadəçi');
      flashStatus(
        action === 'mute'
          ? tr('{name} üçün mikrofon bağlandı.', { name: targetName })
          : tr('{name} üçün kamera bağlandı.', { name: targetName }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Əməliyyat yerinə yetirilmədi'),
      );
    }
  }

  async function handleBoostFollowers(mode: 'add' | 'remove') {
    if (!selectedRoAccountId) {
      setErrorMsg(tr('Zəhmət olmasa WScroll profili seçin'));
      return;
    }
    const qty = Math.floor(Number(followerAmount));
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorMsg(tr('Düzgün takipçi sayı daxil edin (minimum 1)'));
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
        mode === 'add'
          ? tr('@{handle} üçün {qty} takipçi göndərildi!', {
              handle: target?.handle || 'profil',
              qty,
            })
          : tr('@{handle} üçün {qty} takipçi silindi!', {
              handle: target?.handle || 'profil',
              qty,
            }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Əməliyyat alınmadı'),
      );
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
      setErrorMsg(tr('Zəhmət olmasa əvvəlcə video və ya şəkil seçin'));
      return;
    }
    const qty = Math.floor(Number(postMetricAmount));
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorMsg(tr('Düzgün say daxil edin (minimum 1)'));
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
        metric === 'views'
          ? mode === 'add'
            ? tr('Seçilən videoya {qty} baxış göndərildi!', { qty })
            : tr('Seçilən videoya {qty} baxış silindi!', { qty })
          : mode === 'add'
            ? tr('Seçilən videoya {qty} bəyənmə göndərildi!', { qty })
            : tr('Seçilən videoya {qty} bəyənmə silindi!', { qty }),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Əməliyyat alınmadı'),
      );
    } finally {
      setRoBusy(false);
    }
  }

  const pendingCount =
    requests.filter((r) => r.status === 'pending').length +
    plusRequests.filter((r) => r.status === 'pending').length +
    themeRequests.filter((r) => r.status === 'pending').length +
    borderRequests.filter((r) => r.status === 'pending').length +
    novaRequests.filter((r) => r.status === 'pending').length;

  const pendingRegCount = registrationRequests.filter((r) => r.status === 'pending').length;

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
              <h2 className="font-display text-lg font-bold">{tr('İDARƏ — Admin Paneli')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr('Hesablar, qeydiyyatlar, kənarlıqlar, temalar, qiymətlər və qruplar')}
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
            {tr('Bütün hesablar')} ({regularUsers.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('guests');
              loadOverview(true);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'guests'
                ? 'bg-white text-amber-600 shadow-sm dark:bg-slate-800 dark:text-amber-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {tr('Guest hesablar')} ({guestUsers.length})
          </button>

          <button
            type="button"
            onClick={() => setTab('registrations')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'registrations'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {tr('Qeydiyyat')} {pendingRegCount > 0 ? `(${pendingRegCount})` : ''}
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
            {tr('Yeni hesab yarat')}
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
            {tr('Qruplar')} ({groups.length})
          </button>

          <button
            type="button"
            onClick={() => setTab('announcement')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'announcement'
                ? 'bg-white text-amber-600 shadow-sm dark:bg-slate-800 dark:text-amber-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Megaphone className="h-3.5 w-3.5" />
            {tr('Duyuru')}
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
            {tr('İcazə istəkləri')} {pendingCount > 0 ? `(${pendingCount})` : ''}
          </button>

          <button
            type="button"
            onClick={() => setTab('pricing')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'pricing'
                ? 'bg-white text-emerald-600 shadow-sm dark:bg-slate-800 dark:text-emerald-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            {tr('Qiymətlər')}
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('tasks');
              loadOverview(true);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'tasks'
                ? 'bg-white text-amber-600 shadow-sm dark:bg-slate-800 dark:text-amber-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            {tr('Görevlər')} ({tasksList.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('calls');
              loadOverview(true);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'calls'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <PhoneCall className="h-3.5 w-3.5" />
            {tr('Aktiv zənglər')} {activeCalls.length > 0 ? `(${activeCalls.length})` : ''}
          </button>

          <button
            type="button"
            onClick={() => setTab('roscroll')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'roscroll'
                ? 'bg-white text-rose-600 shadow-sm dark:bg-slate-800 dark:text-rose-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Clapperboard className="h-3.5 w-3.5" />
            {tr('WScroll İdarəsi')} ({roAccounts.length})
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
          {loading && users.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">{tr('Yüklənir...')}</div>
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
                          {tr('Hesabı redaktə et')}: {editingUser.username}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingUser(null)}
                          className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
                        >
                          {tr('Ləğv et')}
                        </button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-4">
                        <NoSpaceInput
                          label={tr('İstifadəçi adı')}
                          value={editUsername}
                          onChange={setEditUsername}
                        />
                        <NoSpaceInput
                          label={tr('Şifrə')}
                          value={editPassword}
                          onChange={setEditPassword}
                        />
                        <PhoneCountryInput
                          label={tr('Əlaqə nömrəsi')}
                          value={editPhone}
                          onChange={setEditPhone}
                          placeholder="xx-xxx-xx-xx"
                        />
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {tr('Biyografi')}
                          </label>
                          <input
                            type="text"
                            maxLength={220}
                            value={editBio}
                            onChange={(e) => setEditBio(e.target.value)}
                            placeholder={tr('Bio...')}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                      <div className="mt-3 flex justify-end">
                        <button
                          type="submit"
                          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          {tr('Dəyişiklikləri saxla')}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-3 font-semibold">{tr('Hesab')}</th>
                          <th className="px-4 py-3 font-semibold">{tr('Parol')}</th>
                          <th className="px-4 py-3 font-semibold">{tr('Telefon nömrəsi')}</th>
                          <th className="px-4 py-3 font-semibold">{tr('Tiklər (max 3)')}</th>
                          <th className="px-4 py-3 font-semibold">WChat Plus</th>
                          <th className="px-4 py-3 font-semibold">{tr('Rənglər və Temalar')}</th>
                          <th className="px-4 py-3 text-right font-semibold">{tr('Əməliyyatlar')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {regularUsers.map((u) => {
                          const userBadges = resolveAccountBadges(u.badges, u.username, u.id);
                          return (
                            <tr
                              key={u.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                            >
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2.5">
                                  <Avatar
                                    src={u.avatarUrl}
                                    name={u.username}
                                    size="sm"
                                    borderId={u.activeAvatarBorder}
                                  />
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
                                      {u.role === 'admin' ? tr('Admin (WChat)') : tr('İstifadəçi')}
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
                                    title={tr('Şifrəni kopyala')}
                                    aria-label={tr('Şifrəni kopyala')}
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
                                <div>
                                  {u.phone ? (
                                    formatPhoneDisplay(u.phone)
                                  ) : (
                                    <span className="text-slate-400">{tr('Qeyd edilməyib')}</span>
                                  )}
                                </div>
                                {u.email && (
                                  <div className="mt-0.5 text-[10px] text-blue-600 dark:text-blue-400">
                                    {u.email}
                                  </div>
                                )}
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
                                        title={`${tr(b.title)} — ${tr(b.meaning)}`}
                                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                          active
                                            ? `${b.bgClass} ${b.borderClass} text-slate-900 dark:text-white`
                                            : 'border-slate-200 bg-slate-50 text-slate-400 opacity-70 hover:opacity-100 dark:border-slate-700 dark:bg-slate-800'
                                        }`}
                                      >
                                        <VerifiedBadge badge={b.id} sizeClass="h-3.5 w-3.5" />
                                        <span>{tr(b.title).split(' ')[0]}</span>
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
                                      <span>{u.plusTier === 'plus' ? tr('Plus (Ləğv)') : 'Plus'}</span>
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
                                          ? tr('UltraPlus (Ləğv)')
                                          : 'UltraPlus'}
                                      </span>
                                    </button>
                                  </div>
                                  {u.isPlus && u.plusInfo?.expiresAt && (
                                    <span className="text-[10px] font-mono-num text-slate-400">
                                      {u.plusTier === 'ultraplus' ? 'UltraPlus' : 'Plus'} ·{' '}
                                      {new Date(u.plusInfo.expiresAt).toLocaleDateString(locale)}
                                    </span>
                                  )}
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold text-amber-700 dark:text-amber-300">
                                      <NovaIcon sizeClass="h-3 w-3" />
                                      {u.novaBalance ?? 0} NOVA
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => adjustUserNova(u, 10)}
                                      className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-bold text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-300"
                                    >
                                      +10
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => adjustUserNova(u, 50)}
                                      className="rounded border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[9px] font-bold text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-300"
                                    >
                                      +50
                                    </button>
                                    {(u.novaBalance ?? 0) > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => adjustUserNova(u, -10)}
                                        className="rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-500/20 dark:text-rose-300"
                                      >
                                        -10
                                      </button>
                                    )}
                                    <form
                                      onSubmit={(e) => {
                                        e.preventDefault();
                                        const raw = (customNovaInputs[u.id] || '').trim();
                                        const val = Math.trunc(Number(raw));
                                        if (!raw || !Number.isFinite(val) || val === 0) {
                                          setErrorMsg(tr('Düzgün NOVA miqdarı yazın (məsələn: 25 və ya -15).'));
                                          return;
                                        }
                                        adjustUserNova(u, val).then(() => {
                                          setCustomNovaInputs((prev) => ({ ...prev, [u.id]: '' }));
                                        });
                                      }}
                                      className="inline-flex items-center gap-1"
                                    >
                                      <input
                                        type="number"
                                        step="1"
                                        value={customNovaInputs[u.id] ?? ''}
                                        onChange={(e) =>
                                          setCustomNovaInputs((prev) => ({
                                            ...prev,
                                            [u.id]: e.target.value,
                                          }))
                                        }
                                        placeholder={tr('Say')}
                                        className="w-14 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono-num text-[10px] outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-900"
                                      />
                                      <button
                                        type="submit"
                                        className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                                      >
                                        {tr('NOVA Ver')}
                                      </button>
                                    </form>
                                  </div>
                                  <div className="mt-1">
                                    <button
                                      type="button"
                                      onClick={() => toggleUserNovaTransfer(u)}
                                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold transition ${
                                        u.canSendNova !== false
                                          ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                                          : 'border-rose-500/45 bg-rose-500/12 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300'
                                      }`}
                                    >
                                      <Send className="h-2.5 w-2.5" />
                                      <span>
                                        {u.canSendNova !== false
                                          ? tr('NOVA göndər: Açıq')
                                          : tr('NOVA göndər: Bağlı')}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex max-w-[330px] flex-col gap-2">
                                  <div>
                                    <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      {tr('Mesaj Rəngləri')}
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
                                            <span>{tr(theme.label)}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div>
                                    <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-indigo-500 dark:text-indigo-400">
                                      {tr('Mesaj Temaları')}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {MSG_GAMING_THEME_CATALOG.map((theme) => {
                                        const unlocked = u.unlockedThemes.includes(theme.id);
                                        return (
                                          <button
                                            key={theme.id}
                                            type="button"
                                            onClick={() => toggleUserTheme(u, theme.id)}
                                            title={`${tr(theme.label)} (${theme.priceAzn.toFixed(2)} ₼)`}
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
                                            <span>{tr(theme.label)}</span>
                                            <span className="opacity-75">{theme.priceAzn.toFixed(2)}₼</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-purple-500 dark:text-purple-400">
                                      {tr('Profil Kənarlıqları')}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {BORDER_CATALOG.map((borderItem) => {
                                        const unlocked = (u.unlockedBorders || []).includes(
                                          borderItem.id,
                                        );
                                        return (
                                          <button
                                            key={borderItem.id}
                                            type="button"
                                            onClick={() => toggleUserBorder(u, borderItem.id)}
                                            title={`${tr(borderItem.label)} (${borderItem.priceAzn.toFixed(2)} ₼)`}
                                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                              unlocked
                                                ? 'border-purple-500 bg-purple-600 text-white shadow-sm'
                                                : 'border-slate-200 bg-slate-100 text-slate-500 hover:border-purple-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                            }`}
                                          >
                                            {unlocked ? (
                                              <Unlock className="h-2.5 w-2.5" />
                                            ) : (
                                              <Lock className="h-2.5 w-2.5" />
                                            )}
                                            <span>{tr(borderItem.label)}</span>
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
                                    title={tr('Redaktə et')}
                                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                                  >
                                    <Edit3 className="h-4 w-4" />
                                  </button>
                                  {u.id !== me.id && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteUser(u)}
                                      title={tr('Hesabı sil')}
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

              {tab === 'guests' && (
                <motion.div
                  key="tab-guests"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold">
                        {tr('Aktiv Guest Hesablar')} ({guestUsers.length})
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {tr('Tək istifadəlik hesablar çıxış edildikdə və ya silindikdə bütün məlumatları ilə birlikdə yox olur.')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadOverview(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {tr('Yenilə')}
                    </button>
                  </div>

                  {guestUsers.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500 dark:border-slate-800">
                      {tr('Hal-hazırda aktiv guest hesabı yoxdur.')}
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                          <tr>
                            <th className="px-4 py-3 font-semibold">{tr('Guest hesab')}</th>
                            <th className="px-4 py-3 font-semibold">{tr('Yaradılma vaxtı')}</th>
                            <th className="px-4 py-3 font-semibold">{tr('Son aktivlik')}</th>
                            <th className="px-4 py-3 font-semibold">{tr('Bio')}</th>
                            <th className="px-4 py-3 text-right font-semibold">{tr('Əməliyyat')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {guestUsers.map((u) => (
                            <tr
                              key={u.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                            >
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2.5">
                                  <Avatar src={u.avatarUrl} name={u.username} size="sm" />
                                  <div>
                                    <div className="flex items-center gap-1.5 font-mono-num font-bold text-slate-900 dark:text-white">
                                      <span>{u.username}</span>
                                      <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                        {tr('Aktiv Guest')}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {tr('Tək istifadəlik hesab')}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono-num text-slate-700 dark:text-slate-300">
                                {new Date(u.guestCreatedAt ?? u.createdAt).toLocaleString(locale)}
                              </td>
                              <td className="px-4 py-3 font-mono-num text-slate-600 dark:text-slate-400">
                                {u.lastSeenAt
                                  ? new Date(u.lastSeenAt).toLocaleString(locale)
                                  : tr('Aktiv')}
                              </td>
                              <td className="px-4 py-3 max-w-[220px] truncate text-slate-600 dark:text-slate-300">
                                {u.bio ? u.bio : <span className="text-slate-400">—</span>}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-400 dark:hover:bg-red-950/60"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>{tr('Sil')}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </motion.div>
              )}

              {tab === 'registrations' && (
                <motion.div
                  key="tab-registrations"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold">
                        {tr('Qeydiyyat Müraciətləri')} ({registrationRequests.length})
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {tr('Manuel hesab yaradın və ya Otomatik (userXXXX / userXXXXXXXXXX) təsdiqləyin.')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadOverview(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {tr('Yenilə')}
                    </button>
                  </div>

                  {lastAutoCreatedCreds && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs dark:border-emerald-700/60 dark:bg-emerald-950/35">
                      <div>
                        <div className="font-bold text-emerald-800 dark:text-emerald-300">
                          {tr('Otomatik hesab yaradıldı')} ({lastAutoCreatedCreds.requestedName})
                        </div>
                        <div className="mt-1 font-mono-num text-slate-800 dark:text-slate-200">
                          {tr('İstifadəçi adı')}:{' '}
                          <strong className="text-blue-600 dark:text-blue-400">
                            {lastAutoCreatedCreds.username}
                          </strong>{' '}
                          · {tr('Şifrə')}:{' '}
                          <strong className="text-emerald-600 dark:text-emerald-400">
                            {lastAutoCreatedCreds.password}
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyPassword(
                            'auto-creds',
                            `${lastAutoCreatedCreds.username} / ${lastAutoCreatedCreds.password}`,
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {tr('Kopyala')}
                      </button>
                    </div>
                  )}

                  {registrationRequests.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500 dark:border-slate-800">
                      {tr('Hələ qeydiyyat müraciəti yoxdur.')}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {registrationRequests.map((req) => (
                        <div
                          key={req.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-800"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                                {req.requestedName}
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  req.status === 'pending'
                                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                    : req.status === 'rejected'
                                      ? 'bg-red-500/20 text-red-600 dark:text-red-300'
                                      : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {req.status === 'pending'
                                  ? tr('Gözləyir')
                                  : req.status === 'approved_auto'
                                    ? tr('Otomatik təsdiqləndi')
                                    : req.status === 'approved_manual'
                                      ? tr('Manuel təsdiqləndi')
                                      : tr('Rədd edildi')}
                              </span>
                            </div>
                            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {new Date(req.createdAt).toLocaleString(locale)}
                              {req.createdUsername ? (
                                <span className="ml-2 font-mono-num font-semibold text-blue-600 dark:text-blue-400">
                                  · {req.createdUsername}
                                  {req.createdPasswordPlain ? ` / ${req.createdPasswordPlain}` : ''}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {req.status === 'pending' ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={regBusyId === req.id}
                                onClick={() => startManualRegistration(req)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300"
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                {tr('Manuel')}
                              </button>
                              <button
                                type="button"
                                disabled={regBusyId === req.id}
                                onClick={() => handleAutoApproveRegistration(req)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <Wand2 className="h-3.5 w-3.5" />
                                {regBusyId === req.id ? tr('Yaradılır...') : tr('Otomatik')}
                              </button>
                              <button
                                type="button"
                                disabled={regBusyId === req.id}
                                onClick={() => handleRejectRegistration(req.id)}
                                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                              >
                                <X className="h-3.5 w-3.5" />
                                {tr('Rədd et')}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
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
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold">{tr('Yeni istifadəçi hesabı yarat')}</h3>
                  </div>

                  {pendingRegReqForCreate && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs dark:border-blue-800 dark:bg-blue-950/40">
                      <span className="font-semibold text-blue-700 dark:text-blue-300">
                        {tr('Qeydiyyat müraciəti üçün manuel hesab:')}{' '}
                        <strong>{pendingRegReqForCreate.requestedName}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setPendingRegReqForCreate(null)}
                        className="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                      >
                        {tr('Ləğv et')}
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-4">
                    <Avatar src={newAvatar} name={newUsername || tr('Yeni')} size="lg" />
                    <div>
                      <input
                        ref={newUserFileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const up = await uploadMediaFile(file);
                            setNewAvatar(up.url);
                          } catch (err: unknown) {
                            setErrorMsg(
                              err instanceof Error
                                ? localizeServerMessage(err.message, lang)
                                : tr('Şəkil yüklənmədi'),
                            );
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => newUserFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        {tr('Profil şəkli seç (istəyə bağlı)')}
                      </button>
                    </div>
                  </div>

                  <NoSpaceInput
                    label={tr('İstifadəçi adı')}
                    value={newUsername}
                    onChange={setNewUsername}
                    placeholder="xxxxxxxx"
                  />
                  <NoSpaceInput
                    label={tr('Şifrə')}
                    type="password"
                    value={newPassword}
                    onChange={setNewPassword}
                    placeholder={tr('Minimum 4 simvol, boşluqsuz')}
                  />
                  <PhoneCountryInput
                    label={tr('Əlaqə nömrəsi (istəyə bağlı)')}
                    value={newPhone}
                    onChange={setNewPhone}
                    placeholder="xx-xxx-xx-xx"
                  />

                  <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Palette className="h-3.5 w-3.5 text-blue-500" />
                        {tr('Başlanğıcda açılacaq mesaj rəngləri')}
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
                              <span>{tr(theme.label)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                        {tr('Başlanğıcda açılacaq mesaj temaları')}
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
                              <span>{tr(theme.label)}</span>
                              <span className="opacity-75">({theme.priceAzn.toFixed(2)} ₼)</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{tr('Başlanğıc tiklər (1 nəfərə max 3 tik)')}</span>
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
                              {tr(b.title)} ({tr(b.meaning)})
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
                    {tr('Hesabı yarat')}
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
                        {editingGroupId ? tr('Qrupu redaktə et') : tr('Yeni qrup yarat')}
                      </h3>
                      {editingGroupId && (
                        <button
                          type="button"
                          onClick={startCreateGroup}
                          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          {tr('Yeni qrup rejiminə keç')}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-4">
                      <Avatar src={groupAvatar} name={groupName || tr('Qrup')} size="lg" />
                      <div className="space-y-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800">
                          <input
                            type="file"
                            accept="image/*"
                            disabled={groupAvatarUploading}
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              setGroupAvatarUploading(true);
                              setErrorMsg('');
                              try {
                                const up = await uploadMediaFile(file);
                                setGroupAvatar(up.url);
                                flashStatus(tr('Qrup şəkli seçildi — yadda saxlamaq üçün təsdiqləyin.'));
                              } catch (err: unknown) {
                                setErrorMsg(
                                  err instanceof Error
                                    ? localizeServerMessage(err.message, lang)
                                    : tr('Qrup şəkli yüklənmədi'),
                                );
                              } finally {
                                setGroupAvatarUploading(false);
                              }
                            }}
                          />
                          <ImageIcon className="h-3.5 w-3.5 text-blue-500" />
                          <span>
                            {groupAvatarUploading
                              ? tr('Şəkil yüklənir...')
                              : tr('Qrup profil şəkli seç')}
                          </span>
                        </label>
                        {groupAvatar !== ASSETS.defaultGroup && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setGroupAvatar(ASSETS.defaultGroup)}
                              className="text-[11px] font-semibold text-slate-500 hover:text-red-500"
                            >
                              {tr('Varsayılan şəklə qaytar')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tr('Qrupun adı')}
                      </label>
                      <input
                        type="text"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        placeholder="xxxxxxxx"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tr('Qrupda kimlər olacaq? (Adminlər hazır seçilidir, istəsəniz çıxara bilərsiniz)')}
                      </label>
                      <input
                        type="text"
                        value={groupMemberSearch}
                        onChange={(e) => setGroupMemberSearch(e.target.value)}
                        placeholder={tr('İstifadəçi axtar...')}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900"
                      />
                      <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                        {users
                          .filter((u) =>
                            !groupMemberSearch.trim()
                              ? true
                              : u.username
                                  .toLowerCase()
                                  .includes(groupMemberSearch.trim().toLowerCase()),
                          )
                          .map((u) => {
                            const checked = groupMembers.includes(u.id);
                            const editingGroupObj = editingGroupId
                              ? groups.find((gr) => gr.id === editingGroupId)
                              : null;
                            const creatorId = editingGroupObj?.createdBy || me.id;
                            const isCreator = u.id === creatorId;
                            return (
                              <label
                                key={u.id}
                                className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                              >
                                <div className="flex items-center gap-2.5">
                                  <Avatar
                                    src={u.avatarUrl}
                                    name={u.username}
                                    size="xs"
                                    borderId={u.activeAvatarBorder}
                                  />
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
                      disabled={groupAvatarUploading}
                      className="w-full rounded-xl bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {groupAvatarUploading
                        ? tr('Şəkil yüklənir...')
                        : editingGroupId
                          ? tr('Qrup dəyişikliklərini saxla')
                          : tr('Qrupu yarat')}
                    </button>
                  </form>

                  {/* Existing Groups List */}
                  <div className="space-y-3">
                    <h3 className="font-display text-sm font-bold">{tr('Mövcud qruplar')}</h3>
                    {groups.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-800">
                        {tr('Hələ heç bir qrup yaradılmayıb. Sol tərəfdən yeni qrup yarada bilərsiniz.')}
                      </div>
                    ) : (
                      groups.map((g) => {
                        const isCreator = g.createdBy === me.id;
                        const creatorName =
                          users.find((u) => u.id === g.createdBy)?.username || tr('İstifadəçi');
                        const isUpdatingImg = updatingGroupAvatarId === g.id;
                        return (
                          <div
                            key={g.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar src={g.avatarUrl} name={g.name} size="md" />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-bold">{g.name}</div>
                                <div className="text-xs text-slate-500">
                                  {tr('{count} üzv · Yaradıcı:', { count: g.memberIds.length })}{' '}
                                  {creatorName}
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={isUpdatingImg}
                                  className="sr-only"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!file) return;
                                    await handleQuickGroupAvatarUpload(g.id, file);
                                  }}
                                />
                                <ImageIcon className="h-3.5 w-3.5" />
                                <span>{isUpdatingImg ? tr('Yüklənir...') : tr('Şəkil qoy')}</span>
                              </label>
                              {isCreator ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditGroup(g)}
                                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                                  >
                                    {tr('Redaktə et')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteGroup(g.id)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </>
                              ) : (
                                <span className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                  {tr('Yaradıcı idarə edir')}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </motion.div>
              )}

              {tab === 'announcement' && (
                <motion.div
                  key="tab-announcement"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="mx-auto max-w-xl space-y-5"
                >
                  <form
                    onSubmit={handleSendAnnouncement}
                    className="space-y-4 rounded-2xl border border-amber-300/60 bg-amber-50/40 p-5 dark:border-amber-500/30 dark:bg-amber-950/15"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm">
                        <Megaphone className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                          {tr('{name} hesabından hamıya duyuru göndər', { name: me.username })}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {tr('Bu mesaj bütün WChat istifadəçilərinə canlı bildiriş və banner kimi dərhal çatacaq.')}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tr('Başlıq (istəyə bağlı)')}
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={announcementTitle}
                        onChange={(e) => setAnnouncementTitle(e.target.value)}
                        placeholder="xxxxxxxx"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {tr('Duyuru mətni')}
                      </label>
                      <textarea
                        rows={4}
                        maxLength={600}
                        required
                        value={announcementBody}
                        onChange={(e) => setAnnouncementBody(e.target.value)}
                        placeholder={tr('Hamıya göndərmək istədiyiniz duyuru mesajını yazın...')}
                        className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <div className="text-right text-[10px] font-mono-num text-slate-400">
                        {announcementBody.length}/600
                      </div>
                    </div>

                    {announcementBody.trim() && (
                      <div className="rounded-xl border border-amber-300/70 bg-white p-3.5 shadow-xs dark:border-amber-500/30 dark:bg-slate-900">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                          {tr('Önizləmə')}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                          <Avatar
                            src={me.avatarUrl}
                            name={me.username}
                            size="xs"
                            borderId={me.activeAvatarBorder}
                          />
                          <span>
                            📢 {me.username}
                            {announcementTitle.trim()
                              ? `: ${announcementTitle.trim()}`
                              : ` — ${tr('Duyuru')}`}
                          </span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
                          {announcementBody.trim()}
                        </p>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={announcementSending || !announcementBody.trim()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-xs font-bold text-slate-950 shadow-sm hover:bg-amber-400 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      <span>
                        {announcementSending
                          ? tr('Göndərilir...')
                          : tr('Hamıya göndər ({count} istifadəçi)', { count: users.length })}
                      </span>
                    </button>
                  </form>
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
                  {/* WChat Plus & UltraPlus Ödəniş Sorğuları */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <UltraPlusBadge sizeClass="h-4 w-4" />
                      <h3 className="font-display text-sm font-bold">
                        {tr('WChat Plus və UltraPlus Ödəniş Sorğuları')}
                      </h3>
                    </div>
                    {plusRequests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
                        {tr('Hələ abunəlik sifarişi yoxdur.')}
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
                                {tr('{month}-ci ay', { month: pr.monthNumber })} ·{' '}
                                {pr.paymentMethod === 'm10'
                                  ? 'm10 (+994 60 579 65 91)'
                                  : pr.paymentMethod === 'card'
                                    ? tr('Bank kartı (5243 ... 7290)')
                                    : tr('Ödəniş')}{' '}
                                {pr.last4 ? `· ${tr('Son 4 rəqəm:')} ${pr.last4}` : ''} ·{' '}
                                {new Date(pr.createdAt).toLocaleString(locale)}
                              </div>
                              {pr.note && (
                                <div className="mt-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] text-slate-700 dark:bg-slate-900/80 dark:text-slate-200">
                                  {tr('Qeyd:')} {pr.note}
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
                                  {tr('Rədd et')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => resolvePlusRequest(pr.id, 'approved')}
                                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  {tr('Ödənişi təsdiqlə və aktiv et')}
                                </button>
                              </div>
                            ) : (
                              <span
                                className={`text-xs font-semibold ${
                                  pr.status === 'approved' ? 'text-emerald-600' : 'text-red-500'
                                }`}
                              >
                                {pr.status === 'approved'
                                  ? tr('Təsdiqləndi ({plan} aktiv)', {
                                      plan: isUltra ? 'UltraPlus' : 'Plus',
                                    })
                                  : tr('Rədd edildi')}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* NOVA Paket Sifarişləri */}
                  <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <NovaIcon sizeClass="h-4 w-4" />
                      <h3 className="font-display text-sm font-bold">
                        {tr('NOVA Paket Ödəniş Sorğuları')}
                      </h3>
                    </div>
                    {novaRequests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
                        {tr('Hələ NOVA paketi sifarişi yoxdur.')}
                      </div>
                    ) : (
                      novaRequests.map((nr) => (
                        <div
                          key={nr.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/60 bg-amber-50/40 p-4 dark:border-amber-500/30 dark:bg-amber-950/15"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                              <NovaIcon sizeClass="h-4 w-4" />
                              <span>{nr.username}</span>
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold text-amber-700 dark:text-amber-300">
                                +{nr.novaAmount} NOVA
                              </span>
                              <span className="rounded bg-slate-900/10 px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-slate-800 dark:bg-white/10 dark:text-white">
                                {nr.priceAzn.toFixed(2)} ₼
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {nr.paymentMethod === 'm10'
                                ? 'm10 (+994 60 579 65 91)'
                                : tr('Bank kartı (5243 ... 7290)')}{' '}
                              · {tr('Son 4 rəqəm:')} <span className="font-mono-num font-bold">{nr.last4}</span> ·{' '}
                              {new Date(nr.createdAt).toLocaleString(locale)}
                            </div>
                          </div>
                          {nr.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => resolveNovaRequest(nr.id, 'rejected')}
                                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                              >
                                <X className="h-3.5 w-3.5" />
                                {tr('Rədd et')}
                              </button>
                              <button
                                type="button"
                                onClick={() => resolveNovaRequest(nr.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {tr('Ödənişi təsdiqlə (+{amount} NOVA)', { amount: nr.novaAmount })}
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                nr.status === 'approved' ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {nr.status === 'approved'
                                ? tr('Təsdiqləndi (+{amount} NOVA)', { amount: nr.novaAmount })
                                : tr('Rədd edildi')}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Mesaj Temaları Ödəniş Sorğuları */}
                  <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-indigo-500" />
                      <h3 className="font-display text-sm font-bold">
                        {tr('Mesaj Temaları Ödəniş Sorğuları')}
                      </h3>
                    </div>
                    {themeRequests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
                        {tr('Hələ mesaj teması sifarişi yoxdur.')}
                      </div>
                    ) : (
                      themeRequests.map((themeReq) => (
                        <div
                          key={themeReq.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-300/60 bg-indigo-50/40 p-4 dark:border-indigo-500/30 dark:bg-indigo-950/15"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                              <Sparkles className="h-4 w-4 text-indigo-500" />
                              <span>{themeReq.username}</span>
                              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-700 dark:text-indigo-300">
                                {tr(themeReq.themeLabel)}
                              </span>
                              <span className="rounded bg-slate-900/10 px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-slate-800 dark:bg-white/10 dark:text-white">
                                {themeReq.priceAzn.toFixed(2)} ₼
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {themeReq.paymentMethod === 'm10'
                                ? 'm10 (+994 60 579 65 91)'
                                : tr('Bank kartı (5243 ... 7290)')}{' '}
                              · {tr('Son 4 rəqəm:')} <span className="font-mono-num font-bold">{themeReq.last4}</span> ·{' '}
                              {new Date(themeReq.createdAt).toLocaleString(locale)}
                            </div>
                          </div>
                          {themeReq.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => resolveThemeRequest(themeReq.id, 'rejected')}
                                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                              >
                                <X className="h-3.5 w-3.5" />
                                {tr('Rədd et')}
                              </button>
                              <button
                                type="button"
                                onClick={() => resolveThemeRequest(themeReq.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {tr('Ödənişi təsdiqlə və aç')}
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                themeReq.status === 'approved' ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {themeReq.status === 'approved'
                                ? tr('Təsdiqləndi (Tema açıldı)')
                                : tr('Rədd edildi')}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Profil Kənarlıqları Ödəniş Sorğuları */}
                  <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-purple-500" />
                      <h3 className="font-display text-sm font-bold">
                        {tr('Profil Kənarlıqları Ödəniş Sorğuları')}
                      </h3>
                    </div>
                    {borderRequests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
                        {tr('Hələ profil kənarlığı sifarişi yoxdur.')}
                      </div>
                    ) : (
                      borderRequests.map((br) => (
                        <div
                          key={br.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-purple-300/60 bg-purple-50/40 p-4 dark:border-purple-500/30 dark:bg-purple-950/15"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                              <Sparkles className="h-4 w-4 text-purple-500" />
                              <span>{br.username}</span>
                              <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-purple-700 dark:text-purple-300">
                                {tr(br.borderLabel)}
                              </span>
                              <span className="rounded bg-slate-900/10 px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-slate-800 dark:bg-white/10 dark:text-white">
                                {br.priceAzn.toFixed(2)} ₼
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {br.paymentMethod === 'm10'
                                ? 'm10 (+994 60 579 65 91)'
                                : tr('Bank kartı (5243 ... 7290)')}{' '}
                              · {tr('Son 4 rəqəm:')} <span className="font-mono-num font-bold">{br.last4}</span> ·{' '}
                              {new Date(br.createdAt).toLocaleString(locale)}
                            </div>
                          </div>
                          {br.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => resolveBorderRequest(br.id, 'rejected')}
                                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                              >
                                <X className="h-3.5 w-3.5" />
                                {tr('Rədd et')}
                              </button>
                              <button
                                type="button"
                                onClick={() => resolveBorderRequest(br.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {tr('Ödənişi təsdiqlə və aç')}
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                br.status === 'approved' ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {br.status === 'approved'
                                ? tr('Təsdiqləndi (Kənarlıq aktiv edildi)')
                                : tr('Rədd edildi')}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Telefon nömrəsi dəyişdirmə icazə istəkləri */}
                  <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                    <h3 className="font-display text-sm font-bold">
                      {tr('Telefon nömrəsi dəyişdirmə icazə istəkləri')}
                    </h3>
                    {requests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-800">
                        {tr('Hələ telefon nömrəsi dəyişdirmə icazə istəyi yoxdur.')}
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
                              {tr('Hazırkı nömrə:')}{' '}
                              <span className="font-mono-num">{formatPhoneDisplay(r.phone)}</span> ·{' '}
                              {new Date(r.createdAt).toLocaleString(locale)}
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
                                {tr('Rədd et')}
                              </button>
                              <button
                                type="button"
                                onClick={() => resolveRequest(r.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {tr('Qəbul et')}
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                r.status === 'approved' ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {r.status === 'approved' ? tr('Qəbul edildi') : tr('Rədd edildi')}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}

              {tab === 'pricing' && (
                <motion.div
                  key="tab-pricing"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-5"
                >
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      {tr('Dinamik Qiymət və Kampaniya İdarəetməsi')}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr('Plus, UltraPlus, NOVA paketləri, Mesaj Temaları və Profil Kənarlıqlarının qiymətlərini daimi və ya müvəqqəti (saniyə/dəqiqə/saat/gün) endirimlə dəyişin.')}
                    </p>
                  </div>

                  {editingPriceKey && pricingMap[editingPriceKey] && (
                    <div className="rounded-2xl border border-emerald-300 bg-emerald-50/60 p-4 dark:border-emerald-700/60 dark:bg-emerald-950/25 space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-xs font-bold text-slate-900 dark:text-white">
                          {tr('Redaktə:')} {tr(pricingMap[editingPriceKey].label)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingPriceKey(null)}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                        >
                          {tr('Bağla')}
                        </button>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <form
                          onSubmit={handleSavePermanentPrice}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900 space-y-2.5"
                        >
                          <div className="text-xs font-bold">{tr('Daimi qiymət (AZN)')}</div>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={pricePermanentInput}
                            onChange={(e) => setPricePermanentInput(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-xs outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            type="submit"
                            disabled={priceSaving}
                            className="w-full rounded-xl bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
                          >
                            {tr('Daimi qiyməti saxla')}
                          </button>
                        </form>

                        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900 space-y-2.5">
                          <div className="text-xs font-bold text-rose-600 dark:text-rose-400">
                            {tr('Müvəqqəti AZN kampaniyası (Endirim)')}
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={pricePromoInput}
                              onChange={(e) => setPricePromoInput(e.target.value)}
                              placeholder={tr('Qiymət')}
                              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono-num text-xs outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-950"
                            />
                            <input
                              type="number"
                              min="1"
                              value={priceDurationValue}
                              onChange={(e) => setPriceDurationValue(e.target.value)}
                              placeholder={tr('Say')}
                              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono-num text-xs outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-950"
                            />
                            <select
                              value={priceDurationUnit}
                              onChange={(e) =>
                                setPriceDurationUnit(e.target.value as PromoDurationUnit)
                              }
                              className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-950"
                            >
                              <option value="second">{tr('Saniyə')}</option>
                              <option value="minute">{tr('Dəqiqə')}</option>
                              <option value="hour">{tr('Saat')}</option>
                              <option value="day">{tr('Gün')}</option>
                            </select>
                          </div>
                          <button
                            type="button"
                            disabled={priceSaving}
                            onClick={handleSavePromoPrice}
                            className="w-full rounded-xl bg-rose-600 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            {tr('Kampaniyanı başlat')}
                          </button>
                        </div>
                      </div>

                      {pricingMap[editingPriceKey].category !== 'nova' && (
                        <div className="grid gap-4 sm:grid-cols-2">
                          <form
                            onSubmit={handleSavePermanentNovaPrice}
                            className="rounded-xl border border-amber-300/60 bg-white p-3.5 dark:border-amber-600/40 dark:bg-slate-900 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                                <NovaIcon sizeClass="h-3.5 w-3.5" />
                                {tr('Daimi NOVA qiyməti')}
                              </span>
                              {pricingMap[editingPriceKey].permanentNovaPrice !== null && (
                                <button
                                  type="button"
                                  disabled={priceSaving}
                                  onClick={handleResetNovaAuto}
                                  className="rounded-lg border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  {tr('Avto (15x)')}
                                </button>
                              )}
                            </div>
                            <input
                              type="number"
                              step="1"
                              min="1"
                              required
                              value={pricePermanentNovaInput}
                              onChange={(e) => setPricePermanentNovaInput(e.target.value)}
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                            />
                            <button
                              type="submit"
                              disabled={priceSaving}
                              className="w-full rounded-xl bg-amber-600 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                            >
                              {tr('Daimi NOVA qiymətini saxla')}
                            </button>
                          </form>

                          <div className="rounded-xl border border-amber-300/60 bg-white p-3.5 dark:border-amber-600/40 dark:bg-slate-900 space-y-2.5">
                            <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                              {tr('Müvəqqəti NOVA kampaniyası (Endirim)')}
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <input
                                type="number"
                                step="1"
                                min="1"
                                value={pricePromoNovaInput}
                                onChange={(e) => setPricePromoNovaInput(e.target.value)}
                                placeholder="NOVA"
                                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono-num text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                              />
                              <input
                                type="number"
                                min="1"
                                value={priceNovaDurationValue}
                                onChange={(e) => setPriceNovaDurationValue(e.target.value)}
                                placeholder={tr('Say')}
                                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono-num text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                              />
                              <select
                                value={priceNovaDurationUnit}
                                onChange={(e) =>
                                  setPriceNovaDurationUnit(e.target.value as PromoDurationUnit)
                                }
                                className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-950"
                              >
                                <option value="second">{tr('Saniyə')}</option>
                                <option value="minute">{tr('Dəqiqə')}</option>
                                <option value="hour">{tr('Saat')}</option>
                                <option value="day">{tr('Gün')}</option>
                              </select>
                            </div>
                            <button
                              type="button"
                              disabled={priceSaving}
                              onClick={handleSavePromoNovaPrice}
                              className="w-full rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 py-2 text-xs font-bold text-white hover:brightness-105 disabled:opacity-50"
                            >
                              {tr('NOVA kampaniyasını başlat')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {(['plus', 'nova', 'theme', 'border'] as const).map((cat) => {
                    const items = Object.values(pricingMap).filter(
                      (p) => p.category === cat,
                    );
                    const catTitle =
                      cat === 'plus'
                        ? 'WChat Plus & UltraPlus'
                        : cat === 'nova'
                          ? tr('NOVA Paketləri')
                          : cat === 'theme'
                            ? tr('Mesaj Temaları')
                            : tr('Profil Kənarlıqları');
                    return (
                      <div key={cat} className="space-y-2.5">
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                          {catTitle}
                        </h4>
                        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          {items.map((item) => (
                            <div
                              key={item.itemKey}
                              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                  {tr(item.label)}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-xs">
                                  {item.isPromoActive && (
                                    <span className="text-[11px] line-through text-slate-400">
                                      {item.regularPriceAzn.toFixed(2)} ₼
                                    </span>
                                  )}
                                  <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                                    {item.priceAzn.toFixed(2)} ₼
                                  </span>
                                </div>
                                {item.category !== 'nova' && (
                                  <div className="mt-0.5 flex items-center gap-1 font-mono-num text-[11px]">
                                    <NovaIcon sizeClass="h-3 w-3" />
                                    {item.isNovaPromoActive && (
                                      <span className="text-[10px] line-through text-slate-400">
                                        {item.regularNovaPrice}
                                      </span>
                                    )}
                                    <span className="font-extrabold text-amber-600 dark:text-amber-300">
                                      {item.novaPrice} NOVA
                                    </span>
                                  </div>
                                )}
                                {item.isPromoActive && item.promoExpiresAt && (
                                  <div className="text-[10px] font-semibold text-rose-500">
                                    {tr('AZN bitir:')}{' '}
                                    {new Date(item.promoExpiresAt).toLocaleString(locale, {
                                      day: '2-digit',
                                      month: '2-digit',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit',
                                    })}
                                  </div>
                                )}
                                {item.isNovaPromoActive && item.promoNovaExpiresAt && (
                                  <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                    {tr('NOVA bitir:')}{' '}
                                    {new Date(item.promoNovaExpiresAt).toLocaleString(locale, {
                                      day: '2-digit',
                                      month: '2-digit',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit',
                                    })}
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => startEditPrice(item.itemKey)}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  {tr('Qiyməti dəyiş')}
                                </button>
                                {item.isPromoActive && (
                                  <button
                                    type="button"
                                    disabled={priceSaving}
                                    onClick={() => handleClearPromoPrice(item.itemKey)}
                                    className="text-[10px] font-bold text-rose-500 hover:underline"
                                  >
                                    {tr('AZN kampaniyasını bitir')}
                                  </button>
                                )}
                                {item.isNovaPromoActive && (
                                  <button
                                    type="button"
                                    disabled={priceSaving}
                                    onClick={() => handleClearPromoNovaPrice(item.itemKey)}
                                    className="text-[10px] font-bold text-amber-600 hover:underline dark:text-amber-400"
                                  >
                                    {tr('NOVA kampaniyasını bitir')}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              )}
              {tab === 'tasks' && (
                <motion.div
                  key="tab-tasks"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-sm font-bold">
                        {tr('Görevlər və Günlük Limit İdarəsi')}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {tr('İstifadəçilərin NOVA qazanması üçün görevləri redaktə edin, silin, yenisini yaradın və günlük limiti təyin edin.')}
                      </p>
                    </div>
                  </div>

                  {/* Daily Limit Settings */}
                  <form
                    onSubmit={handleSaveTaskDailyLimit}
                    className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <div className="min-w-[180px] flex-1">
                      <label
                        htmlFor="admin-tasks-daily-limit"
                        className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        {tr('Günlük görev limiti (saat 00:00-dan sonra yenilənir)')}
                      </label>
                      <input
                        id="admin-tasks-daily-limit"
                        type="number"
                        min={1}
                        max={50}
                        required
                        value={tasksDailyLimitInput}
                        onChange={(e) => setTasksDailyLimitInput(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs font-bold outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={taskBusy}
                      className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      {tr('Limiti saxla')}
                    </button>
                  </form>

                  {/* Create / Edit Task Form */}
                  <form
                    onSubmit={handleSaveTask}
                    className="space-y-4 rounded-2xl border border-amber-300/60 bg-amber-50/40 p-4 dark:border-amber-700/40 dark:bg-amber-950/15"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-extrabold text-slate-900 dark:text-white">
                        {editingTaskId ? tr('Görevi redaktə et') : tr('Yeni görev yarat')}
                      </span>
                      {editingTaskId && (
                        <button
                          type="button"
                          onClick={startCreateTask}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                        >
                          {tr('Ləğv et')}
                        </button>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {tr('Görev növü')} *
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setTaskTypeInput('user')}
                            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                              taskTypeInput === 'user'
                                ? 'border-blue-500 bg-blue-600 text-white shadow-sm'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                            }`}
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>{tr('İstifadəçi')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTaskTypeInput('community')}
                            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                              taskTypeInput === 'community'
                                ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                            }`}
                          >
                            <Users className="h-3.5 w-3.5" />
                            <span>{tr('Topluluq')}</span>
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {taskTypeInput === 'community'
                            ? tr('Roblox Topluluq ID-si')
                            : tr('Roblox İstifadəçi ID-si')}{' '}
                          *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          maxLength={20}
                          value={taskTargetIdInput}
                          onChange={(e) =>
                            setTaskTargetIdInput(e.target.value.replace(/\D/g, '').slice(0, 20))
                          }
                          placeholder={taskTypeInput === 'community' ? '98248069' : '9397068844'}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs font-bold outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                          {taskTypeInput === 'community'
                            ? tr('Qrup üzvlüyü Roblox ID üzrə canlı yoxlanılır.')
                            : tr('Təqib (followings) yoxlaması bu Roblox ID üzrə aparılır.')}
                        </p>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {tr('Görev başlığı / mətni')} *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={140}
                          value={taskTitleInput}
                          onChange={(e) => setTaskTitleInput(e.target.value)}
                          placeholder={tr('Məs: Roblox-da mv_tofiq istifadəçisini təqib et')}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {tr('Veriləcək NOVA')} *
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            required
                            value={taskRewardInput}
                            onChange={(e) => setTaskRewardInput(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs font-bold outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {tr('Təxmini vaxt')}
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={taskDurationInput}
                            onChange={(e) => setTaskDurationInput(e.target.value)}
                            placeholder="3-5 dəqiqə"
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {tr('Görev təsviri')}
                        </label>
                        <input
                          type="text"
                          maxLength={400}
                          value={taskDescInput}
                          onChange={(e) => setTaskDescInput(e.target.value)}
                          placeholder={tr('Qısa açıqlama yazın...')}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {tr('Görev linki (istəyə bağlı)')}
                        </label>
                        <input
                          type="url"
                          maxLength={500}
                          value={taskActionUrlInput}
                          onChange={(e) => setTaskActionUrlInput(e.target.value)}
                          placeholder="https://www.roblox.com/..."
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </div>

                    {/* Preset Ready Images Picker + Gallery Upload */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {tr('Görev şəkli (Hazır şəkillər və ya Qalereya)')}
                        </label>
                        <input
                          ref={taskImageFileRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleTaskImageUpload}
                        />
                        <button
                          type="button"
                          disabled={taskImageUploading}
                          onClick={() => taskImageFileRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-xs transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-amber-500" />
                          <span>
                            {taskImageUploading
                              ? tr('Şəkil yüklənir...')
                              : tr('Qalereyadan şəkil seç')}
                          </span>
                        </button>
                      </div>

                      {!TASK_PRESET_IMAGES.some((p) => p.url === taskImageInput) && taskImageInput && (
                        <div className="flex items-center gap-3 rounded-xl border border-amber-400/60 bg-amber-500/10 p-2">
                          <img
                            src={taskImageInput}
                            alt={tr('Qalereyadan seçilmiş şəkil')}
                            className="h-12 w-16 shrink-0 rounded-lg border border-amber-400/40 object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                              {tr('Qalereyadan seçilmiş şəkil')}
                            </div>
                            <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {taskImageInput}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {TASK_PRESET_IMAGES.map((preset) => {
                          const selected = taskImageInput === preset.url;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setTaskImageInput(preset.url)}
                              className={`flex items-center gap-2 rounded-xl border p-1.5 text-left transition ${
                                selected
                                  ? 'border-amber-500 bg-amber-500/15 ring-2 ring-amber-400/40'
                                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'
                              }`}
                            >
                              <img
                                src={preset.url}
                                alt={preset.label}
                                className="h-9 w-11 shrink-0 rounded-lg object-cover"
                              />
                              <span className="truncate text-[10px] font-bold text-slate-700 dark:text-slate-200">
                                {tr(preset.label)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={taskBusy || taskImageUploading}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:brightness-105 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {editingTaskId ? tr('Dəyişiklikləri saxla') : tr('Yeni görev əlavə et')}
                      </button>
                    </div>
                  </form>

                  {/* Existing Tasks List */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      {tr('Mövcud Görevlər')} ({tasksList.length})
                    </h4>
                    {tasksList.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-800">
                        {tr('Hələ görev yoxdur.')}
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {tasksList.map((tItem) => (
                          <div
                            key={tItem.id}
                            className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70"
                          >
                            <img
                              src={tItem.imageUrl}
                              alt={tItem.title}
                              className="h-16 w-20 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-800"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                                  {tr(tItem.title)}
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold text-amber-700 dark:text-amber-300">
                                  <NovaIcon sizeClass="h-3 w-3" />+{tItem.rewardNova}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                    tItem.taskType === 'community'
                                      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                                      : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                  }`}
                                >
                                  {tItem.taskType === 'community'
                                    ? tr('Topluluq')
                                    : tr('İstifadəçi')}
                                  {' · ID: '}
                                  <span className="font-mono-num">
                                    {tItem.robloxTargetId || '-'}
                                  </span>
                                </span>
                              </div>
                              {tItem.description && (
                                <p className="line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  {tr(tItem.description)}
                                </p>
                              )}
                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500">
                                  <Clock className="h-3 w-3 text-blue-500" />
                                  {tr(tItem.durationText)}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => startEditTask(tItem)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                    {tr('Dəyiş')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={taskBusy}
                                    onClick={() => handleDeleteTask(tItem.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-600 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    {tr('Sil')}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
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
                        {tr('Hazırda davam edən canlı zənglər')}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {tr('Admin olaraq istənilən oyunçunu zəngdən dərhal ata bilərsiniz.')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadOverview(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {tr('Yenilə')}
                    </button>
                  </div>

                  {activeCalls.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500 dark:border-slate-800">
                      {tr('Hazırda heç bir aktiv səsli və ya görüntülü zəng yoxdur.')}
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
                                · {call.kind === 'group' ? tr('Qrup zəngi') : tr('Şəxsi zəng')}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono-num text-slate-400">
                              {new Date(call.startedAt).toLocaleTimeString(locale, {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-2">
                            {call.participantIds.map((pid) => {
                              const participant = users.find((u) => u.id === pid);
                              const uname = participant?.username || tr('İstifadəçi');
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
                                        title={tr('Səsini bağla')}
                                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                                      >
                                        <MicOff className="h-3 w-3" />
                                        {tr('Səs bağla')}
                                      </button>
                                      {call.isVideo && (
                                        <button
                                          type="button"
                                          onClick={() => controlCallParticipant(pid, call, 'video-off')}
                                          title={tr('Kameranı bağla')}
                                          className="inline-flex items-center gap-1 rounded-lg border border-blue-400/50 bg-blue-500/15 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-500/25 dark:text-blue-300"
                                        >
                                          <VideoOff className="h-3 w-3" />
                                          {tr('Görüntü bağla')}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => kickFromCall(pid, call)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                                      >
                                        <PhoneOff className="h-3 w-3" />
                                        {tr('Zəngdən at')}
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
                        {tr('WScroll Takipçi, Baxış və Bəyənmə İdarəetməsi')}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {tr('İstənilən WScroll profilinə takipçi, seçilən videosuna isə baxış və ya bəyənmə göndərib silə bilərsiniz.')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={loadRoScrollOverview}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {tr('Yenilə')}
                    </button>
                  </div>

                  {roAccounts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500 dark:border-slate-800">
                      {tr('Hələ heç bir WScroll hesabı yaradılmayıb.')}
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
                                {tr('1. WScroll Profilini seçin')}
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
                                    {tr('@{handle} ({display}) — {count} takipçi', {
                                      handle: acc.handle,
                                      display: acc.displayName,
                                      count: acc.followersCount,
                                    })}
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
                                      {tr('Takipçi:')}{' '}
                                      <span className="font-mono-num font-bold">{selectedAcc.followersCount}</span> ·{' '}
                                      {tr('Video/Şəkil:')} {selectedAcc.postsCount}
                                    </div>
                                    {selectedAcc.linkedChatUsername && (
                                      <div className="text-[10px] text-blue-500">
                                        {tr('Bağlı hesab:')} {selectedAcc.linkedChatUsername}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyPassword(selectedAcc.id, selectedAcc.passwordPlain)
                                  }
                                  title={tr('WScroll şifrəsini kopyala')}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-200/70 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  {copiedUserId === selectedAcc.id ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                  {tr('Şifrə')}
                                </button>
                              </div>
                            )}

                            <div>
                              <label className="mb-1.5 block text-xs font-bold">
                                {tr('Takipçi sayı')}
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
                                {tr('Takipçi göndər')}
                              </button>
                              <button
                                type="button"
                                disabled={roBusy}
                                onClick={() => handleBoostFollowers('remove')}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                <Minus className="h-3.5 w-3.5" />
                                {tr('Takipçi sil')}
                              </button>
                            </div>
                          </div>

                          {/* Post Views & Likes Boost / Remove Card */}
                          <div className="rounded-2xl border border-slate-200 p-4 space-y-4 dark:border-slate-800">
                            <div>
                              <label className="mb-1.5 block text-xs font-bold">
                                {tr('2. @{handle} profilinin videosunu / şəklini seçin', {
                                  handle: selectedAcc?.handle || '',
                                })}
                              </label>
                              {accPosts.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                                  {tr('Bu profilin hələ paylaşdığı video və ya şəkil yoxdur.')}
                                </div>
                              ) : (
                                <select
                                  value={effectivePostId}
                                  onChange={(e) => setSelectedRoPostId(e.target.value)}
                                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-900"
                                >
                                  {accPosts.map((p, i) => (
                                    <option key={p.id} value={p.id}>
                                      {tr('#{num} [{type}] {caption} — {views} baxış · {likes} bəyənmə', {
                                        num: i + 1,
                                        type: p.mediaType === 'video' ? tr('Video') : tr('Şəkil'),
                                        caption: p.caption ? p.caption.slice(0, 36) : tr('Başlıqsız paylaşım'),
                                        views: p.viewsCount,
                                        likes: p.likesCount,
                                      })}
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
                                    {activePost.caption || tr('Başlıqsız paylaşım')}
                                  </div>
                                  <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                                    <span className="inline-flex items-center gap-1 font-mono-num">
                                      <Eye className="h-3.5 w-3.5 text-blue-500" />
                                      {tr('{count} baxış', { count: activePost.viewsCount })}
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-mono-num">
                                      <Heart className="h-3.5 w-3.5 text-rose-500" />
                                      {tr('{count} bəyənmə', { count: activePost.likesCount })}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}

                            <div>
                              <label className="mb-1.5 block text-xs font-bold">
                                {tr('Baxış / Bəyənmə sayı')}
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
                                {tr('Baxış göndər')}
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
                                {tr('Baxış sil')}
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
                                {tr('Bəyənmə göndər')}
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
                                {tr('Bəyənmə sil')}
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
