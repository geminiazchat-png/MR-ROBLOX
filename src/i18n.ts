import { createElement, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { PhoneCountryCode, SITE_LANGUAGES, SiteLanguage } from './types';
import { CountryFlag } from './components/CountryFlag';

export const LANG_STORAGE_KEY = 'hichat_lang_v1';
const LANG_CHANGE_EVENT = 'hichat-lang-change';

const VALID_LANGS = new Set<SiteLanguage>(SITE_LANGUAGES.map((l) => l.code));

export function getStoredLanguage(): SiteLanguage {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY) as SiteLanguage | null;
    if (raw && VALID_LANGS.has(raw)) return raw;
  } catch {
    // Ignore storage issues
  }
  return 'az';
}

export function setStoredLanguage(lang: SiteLanguage): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  } catch {
    // Ignore storage issues
  }
  window.dispatchEvent(new CustomEvent(LANG_CHANGE_EVENT, { detail: lang }));
}

export function useLanguage(): [SiteLanguage, (next: SiteLanguage) => void] {
  const [lang, setLangState] = useState<SiteLanguage>(() => getStoredLanguage());

  useEffect(() => {
    document.documentElement.lang = lang;
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<SiteLanguage>;
      if (custom.detail && VALID_LANGS.has(custom.detail)) {
        setLangState(custom.detail);
      } else {
        setLangState(getStoredLanguage());
      }
    };
    const storageHandler = (e: StorageEvent) => {
      if (e.key === LANG_STORAGE_KEY) {
        setLangState(getStoredLanguage());
      }
    };
    window.addEventListener(LANG_CHANGE_EVENT, handler);
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener(LANG_CHANGE_EVENT, handler);
      window.removeEventListener('storage', storageHandler);
    };
  }, [lang]);

  return [lang, setStoredLanguage];
}

export interface UiStrings {
  heroTitle: string;
  heroSub: string;
  signInTab: string;
  registerTab: string;
  signInTitle: string;
  signInSub: string;
  registerTitle: string;
  registerSub: string;
  byUsername: string;
  byPhone: string;
  byGmail: string;
  usernameLabel: string;
  passwordLabel: string;
  phoneLabel: string;
  gmailLabel: string;
  keepSignedInTitle: string;
  keepSignedInSub: string;
  signInBtn: string;
  signingInBtn: string;
  registerBtn: string;
  registeringBtn: string;
  pickGoogleBtn: string;
  pickingGoogleBtn: string;
  googleSelectedBadge: string;
  registerHint: string;
  languageLabel: string;
  chatsTab: string;
  scrollTab: string;
  profileBtn: string;
  logoutBtn: string;
  lightMode: string;
  darkMode: string;
  notificationsTitle: string;
  closeLabel: string;
  tourStep1Title: string;
  tourStep1Body: string;
  tourStep2Title: string;
  tourStep2Body: string;
  tourStep3Title: string;
  tourStep3Body: string;
  tourNextBtn: string;
  tourSkipNote: string;
  profileTitle: string;
  profileSub: string;
  saveBtn: string;
  savingBtn: string;
  optionalTag: string;
  requiredTag: string;
  skipLabel: string;
  tempPasswordTitle: string;
  novaActiveHint: string;
  guestTab: string;
  guestTitle: string;
  guestSub: string;
  guestOpenBtn: string;
}

const TRANSLATIONS: Record<SiteLanguage, UiStrings> = {
  az: {
    heroTitle: 'Dostlarınla canlı yazış, səsli zəng et və WScroll dünyasını paylaş.',
    heroSub: 'Qalereyadan və kameradan şəkil-video göndər, səsli mesajlar paylaş və qruplarda dostlarınla canlı danış.',
    signInTab: 'Giriş et',
    registerTab: 'Qeydiyyatdan keç',
    signInTitle: 'Giriş et',
    signInSub: 'İstifadəçi adı, telefon nömrəsi və ya Gmail ilə daxil olun.',
    registerTitle: 'Qeydiyyatdan keç',
    registerSub: 'İstifadəçi adı və Gmail ünvanınızı daxil edin — 8 rəqəmli təsdiq kodu göndəriləcək.',
    byUsername: 'İstifadəçi adı ilə',
    byPhone: 'Telefon nömrəsi ilə',
    byGmail: 'Gmail ilə',
    usernameLabel: 'İstifadəçi adı',
    passwordLabel: 'Şifrə',
    phoneLabel: 'Əlaqə nömrəsi',
    gmailLabel: 'Gmail ünvanı',
    keepSignedInTitle: 'Profili açıq tut',
    keepSignedInSub: 'İşarələsəniz bu cihazda saytdan çıxıb yenidən daxil olduqda hesabınız açıq qalacaq.',
    signInBtn: 'Daxil ol',
    signingInBtn: 'Yoxlanılır...',
    registerBtn: 'OTP Göndər',
    registeringBtn: 'Göndərilir...',
    pickGoogleBtn: 'Google ilə Gmail seç',
    pickingGoogleBtn: 'Google açılır...',
    googleSelectedBadge: 'Google ilə seçildi',
    registerHint: 'Gmail ünvanınıza 15 dəqiqəlik etibarlı 8 rəqəmli OTP təsdiq kodu göndəriləcək.',
    languageLabel: 'Sayt dili',
    chatsTab: 'Söhbət',
    scrollTab: 'WScroll',
    profileBtn: 'Profil',
    logoutBtn: 'Çıxış',
    lightMode: 'Açıq rejim',
    darkMode: 'Qaranlıq rejim',
    notificationsTitle: 'Bildirişlər',
    closeLabel: 'Bağla',
    tourStep1Title: 'Addım 1 / 3 — Profilə daxil olun',
    tourStep1Body: 'Şifrənizi dəyişmək və məcburi Gmail ünvanınızı təsdiqləmək üçün «Profil» düyməsinə basın.',
    tourStep2Title: 'Addım 2 / 3 — Şifrə və Gmail',
    tourStep2Body: 'Yeni şifrənizi yazın və Gmail ünvanınızı 8 rəqəmli OTP kodu ilə təsdiqləyin. Telefon istəyə bağlıdır.',
    tourStep3Title: 'Addım 3 / 3 — Yadda saxlayın',
    tourStep3Body: 'Məlumatları təsdiqləmək üçün işıqlanan «Yadda saxla» düyməsinə basın.',
    tourNextBtn: 'Növbəti addıma keç',
    tourSkipNote: 'Telefon istəyə bağlıdır, Gmail məcburidir',
    profileTitle: 'Profil və Ayarlar',
    profileSub: 'Hesab məlumatlarınızı və təhlükəsizlik ayarlarınızı yeniləyin',
    saveBtn: 'Yadda saxla',
    savingBtn: 'Yadda saxlanılır...',
    optionalTag: 'İstəyə bağlı',
    requiredTag: 'Məcburi',
    skipLabel: 'Atla',
    tempPasswordTitle: 'Müvəqqəti şifrəniz',
    novaActiveHint: 'Saytda ekranda hərəkət etdikcə (ən azı 20px sürüşdürmə/hərəkət) aktiv vaxt hesablanır və manatla alışlardan NOVA qazanırsınız',
    guestTab: 'Tək istifadəlik',
    guestTitle: 'Tək istifadəlik hesab',
    guestSub: 'Tək toxunuşla təsadüfi guestXXXXXX hesabı açılır. Çıxış etdikdən sonra hesab və bütün məlumatlar silinir.',
    guestOpenBtn: 'Hesabı aç',
  },
  tr: {
    heroTitle: 'Arkadaşlarınla canlı mesajlaş, sesli ara ve WScroll dünyasını paylaş.',
    heroSub: 'Galeriden ve kameradan fotoğraf-video gönder, sesli mesajlar paylaş ve gruplarda arkadaşlarınla canlı konuş.',
    signInTab: 'Giriş yap',
    registerTab: 'Kayıt ol',
    signInTitle: 'Giriş yap',
    signInSub: 'Kullanıcı adı, telefon numarası veya Gmail ile giriş yapın.',
    registerTitle: 'Kayıt ol',
    registerSub: 'Kullanıcı adı ve Gmail adresinizi girin — 8 haneli doğrulama kodu gönderilecektir.',
    byUsername: 'Kullanıcı adı ile',
    byPhone: 'Telefon ile',
    byGmail: 'Gmail ile',
    usernameLabel: 'Kullanıcı adı',
    passwordLabel: 'Şifre',
    phoneLabel: 'Telefon numarası',
    gmailLabel: 'Gmail adresi',
    keepSignedInTitle: 'Oturumu açık tut',
    keepSignedInSub: 'İşaretlerseniz bu cihazda siteye tekrar girdiğinizde hesabınız açık kalır.',
    signInBtn: 'Giriş yap',
    signingInBtn: 'Kontrol ediliyor...',
    registerBtn: 'OTP Gönder',
    registeringBtn: 'Gönderiliyor...',
    pickGoogleBtn: 'Google ile Gmail seç',
    pickingGoogleBtn: 'Google açılıyor...',
    googleSelectedBadge: 'Google ile seçildi',
    registerHint: 'Gmail adresinize 15 dakika geçerli 8 haneli tek kullanımlık OTP kodu gönderilecektir.',
    languageLabel: 'Site dili',
    chatsTab: 'Sohbet',
    scrollTab: 'WScroll',
    profileBtn: 'Profil',
    logoutBtn: 'Çıkış',
    lightMode: 'Açık tema',
    darkMode: 'Koyu tema',
    notificationsTitle: 'Bildirimler',
    closeLabel: 'Kapat',
    tourStep1Title: 'Adım 1 / 3 — Profile girin',
    tourStep1Body: 'Şifrenizi değiştirmek ve isteğe bağlı telefon/Gmail eklemek için «Profil» düğmesine tıklayın.',
    tourStep2Title: 'Adım 2 / 3 — Şifre belirleyin',
    tourStep2Body: 'Yeni şifrenizi yazın (zorunlu). Telefon ve Gmail isteğe bağlıdır — dilerseniz atlayabilirsiniz.',
    tourStep3Title: 'Adım 3 / 3 — Kaydedin',
    tourStep3Body: 'Değişiklikleri onaylamak için «Kaydet» düğmesine basın.',
    tourNextBtn: 'Sonraki adıma geç',
    tourSkipNote: 'Telefon ve Gmail isteğe bağlıdır',
    profileTitle: 'Profil ve Ayarlar',
    profileSub: 'Hesap bilgilerinizi ve güvenlik ayarlarınızı güncelleyin',
    saveBtn: 'Kaydet',
    savingBtn: 'Kaydediliyor...',
    optionalTag: 'İsteğe bağlı',
    requiredTag: 'Zorunlu',
    skipLabel: 'Atla',
    tempPasswordTitle: 'Geçici şifreniz',
    novaActiveHint: 'Sitede ekranda en az 20px kaydırma/hareket yaptıkça aktif süre sayılır ve alışverişlerden NOVA kazanırsınız',
    guestTab: 'Tek kullanımlık',
    guestTitle: 'Tek kullanımlık hesap',
    guestSub: 'Tek dokunuşla rastgele bir guestXXXXXX hesabı açılır. Çıkış yaptıktan sonra hesap ve tüm veriler silinir.',
    guestOpenBtn: 'Hesabı aç',
  },
  en: {
    heroTitle: 'Chat live with friends, make voice calls, and share your WScroll world.',
    heroSub: 'Send photos and videos from gallery or camera, share voice notes, and talk live in groups.',
    signInTab: 'Sign in',
    registerTab: 'Register',
    signInTitle: 'Sign in',
    signInSub: 'Sign in with username, phone number, or Gmail.',
    registerTitle: 'Create account',
    registerSub: 'Enter a username and Gmail address — an 8-digit verification code will be sent.',
    byUsername: 'Username',
    byPhone: 'Phone',
    byGmail: 'Gmail',
    usernameLabel: 'Username',
    passwordLabel: 'Password',
    phoneLabel: 'Phone number',
    gmailLabel: 'Gmail address',
    keepSignedInTitle: 'Keep me signed in',
    keepSignedInSub: 'Stay signed in when you reopen the site on this device.',
    signInBtn: 'Sign in',
    signingInBtn: 'Checking...',
    registerBtn: 'Send OTP',
    registeringBtn: 'Sending...',
    pickGoogleBtn: 'Choose Gmail with Google',
    pickingGoogleBtn: 'Opening Google...',
    googleSelectedBadge: 'Selected via Google',
    registerHint: 'An 8-digit OTP code valid for 15 minutes will be sent to your Gmail.',
    languageLabel: 'Language',
    chatsTab: 'Chats',
    scrollTab: 'WScroll',
    profileBtn: 'Profile',
    logoutBtn: 'Sign out',
    lightMode: 'Light mode',
    darkMode: 'Dark mode',
    notificationsTitle: 'Notifications',
    closeLabel: 'Close',
    tourStep1Title: 'Step 1 / 3 — Open Profile',
    tourStep1Body: 'Tap the highlighted «Profile» button to set your password and optional phone or Gmail.',
    tourStep2Title: 'Step 2 / 3 — Set your password',
    tourStep2Body: 'Enter a new password (required). Phone number and Gmail are optional — skip them if you prefer.',
    tourStep3Title: 'Step 3 / 3 — Save changes',
    tourStep3Body: 'Press the highlighted «Save» button to finish setup.',
    tourNextBtn: 'Next step',
    tourSkipNote: 'Phone and Gmail are optional',
    profileTitle: 'Profile & Settings',
    profileSub: 'Update your account details and preferences',
    saveBtn: 'Save',
    savingBtn: 'Saving...',
    optionalTag: 'Optional',
    requiredTag: 'Required',
    skipLabel: 'Skip',
    tempPasswordTitle: 'Temporary password',
    novaActiveHint: 'Active time counts while you move or scroll at least 20px on screen, plus cashback on purchases',
    guestTab: 'Disposable',
    guestTitle: 'One-time guest account',
    guestSub: 'Open an instant random guestXXXXXX account. All account data is deleted once you sign out.',
    guestOpenBtn: 'Open account',
  },
  de: {
    heroTitle: 'Chatte live mit Freunden, telefonier und teile deine WScroll-Welt.',
    heroSub: 'Sende Fotos und Videos, teile Sprachnachrichten und sprich live in Gruppen.',
    signInTab: 'Anmelden',
    registerTab: 'Registrieren',
    signInTitle: 'Anmelden',
    signInSub: 'Mit Benutzername, Telefonnummer oder Gmail anmelden.',
    registerTitle: 'Konto erstellen',
    registerSub: 'Gib nur einen Benutzernamen ein — das Passwort wird automatisch erstellt.',
    byUsername: 'Benutzername',
    byPhone: 'Telefon',
    byGmail: 'Gmail',
    usernameLabel: 'Benutzername',
    passwordLabel: 'Passwort',
    phoneLabel: 'Telefonnummer',
    gmailLabel: 'Gmail-Adresse',
    keepSignedInTitle: 'Angemeldet bleiben',
    keepSignedInSub: 'Auf diesem Gerät angemeldet bleiben.',
    signInBtn: 'Anmelden',
    signingInBtn: 'Wird geprüft...',
    registerBtn: 'Konto erstellen',
    registeringBtn: 'Wird erstellt...',
    pickGoogleBtn: 'Gmail mit Google wählen',
    pickingGoogleBtn: 'Google wird geöffnet...',
    googleSelectedBadge: 'Über Google gewählt',
    registerHint: 'Ein einmaliges Passwort (userXXXXXXXX) wird erzeugt und kann direkt danach geändert werden.',
    languageLabel: 'Sprache',
    chatsTab: 'Chats',
    scrollTab: 'WScroll',
    profileBtn: 'Profil',
    logoutBtn: 'Abmelden',
    lightMode: 'Hellmodus',
    darkMode: 'Dunkelmodus',
    notificationsTitle: 'Benachrichtigungen',
    closeLabel: 'Schließen',
    tourStep1Title: 'Schritt 1 / 3 — Profil öffnen',
    tourStep1Body: 'Tippe auf «Profil», um dein Passwort festzulegen.',
    tourStep2Title: 'Schritt 2 / 3 — Passwort festlegen',
    tourStep2Body: 'Neues Passwort eingeben (Pflicht). Telefon und Gmail sind optional.',
    tourStep3Title: 'Schritt 3 / 3 — Speichern',
    tourStep3Body: 'Tippe auf «Speichern», um abzuschließen.',
    tourNextBtn: 'Weiter',
    tourSkipNote: 'Telefon & Gmail optional',
    profileTitle: 'Profil & Einstellungen',
    profileSub: 'Kontodaten und Einstellungen aktualisieren',
    saveBtn: 'Speichern',
    savingBtn: 'Speichern...',
    optionalTag: 'Optional',
    requiredTag: 'Pflicht',
    skipLabel: 'Überspringen',
    tempPasswordTitle: 'Temporäres Passwort',
    novaActiveHint: 'Aktive Zeit zählt bei mindestens 20px Bewegung auf dem Bildschirm',
    guestTab: 'Einweg-Konto',
    guestTitle: 'Einmaliges Gastkonto',
    guestSub: 'Erstellt sofort ein zufälliges guestXXXXXX-Konto. Nach dem Abmelden werden alle Daten gelöscht.',
    guestOpenBtn: 'Konto öffnen',
  },
  ru: {
    heroTitle: 'Общайся с друзьями вживую, звони и делись миром WScroll.',
    heroSub: 'Отправляй фото и видео, голосовые сообщения и общайся в группах.',
    signInTab: 'Войти',
    registerTab: 'Регистрация',
    signInTitle: 'Войти',
    signInSub: 'Войдите по имени пользователя, номеру телефона или Gmail.',
    registerTitle: 'Регистрация',
    registerSub: 'Введите только имя пользователя — уникальный пароль создастся автоматически.',
    byUsername: 'По логину',
    byPhone: 'По телефону',
    byGmail: 'Через Gmail',
    usernameLabel: 'Имя пользователя',
    passwordLabel: 'Пароль',
    phoneLabel: 'Номер телефона',
    gmailLabel: 'Адрес Gmail',
    keepSignedInTitle: 'Оставаться в системе',
    keepSignedInSub: 'Сохранить вход на этом устройстве.',
    signInBtn: 'Войти',
    signingInBtn: 'Проверка...',
    registerBtn: 'Создать аккаунт',
    registeringBtn: 'Создание...',
    pickGoogleBtn: 'Выбрать Gmail через Google',
    pickingGoogleBtn: 'Открытие Google...',
    googleSelectedBadge: 'Выбрано через Google',
    registerHint: 'Будет создан уникальный пароль userXXXXXXXX; сразу после входа вы сможете сменить его.',
    languageLabel: 'Язык сайта',
    chatsTab: 'Чат',
    scrollTab: 'WScroll',
    profileBtn: 'Профиль',
    logoutBtn: 'Выход',
    lightMode: 'Светлая тема',
    darkMode: 'Тёмная тема',
    notificationsTitle: 'Уведомления',
    closeLabel: 'Закрыть',
    tourStep1Title: 'Шаг 1 / 3 — Откройте Профиль',
    tourStep1Body: 'Нажмите на кнопку «Профиль», чтобы установить пароль.',
    tourStep2Title: 'Шаг 2 / 3 — Смените пароль',
    tourStep2Body: 'Введите новый пароль (обязательно). Телефон и Gmail — по желанию.',
    tourStep3Title: 'Шаг 3 / 3 — Сохраните',
    tourStep3Body: 'Нажмите «Сохранить», чтобы завершить настройку.',
    tourNextBtn: 'Следующий шаг',
    tourSkipNote: 'Телефон и Gmail необязательны',
    profileTitle: 'Профиль и настройки',
    profileSub: 'Обновите данные аккаунта и настройки',
    saveBtn: 'Сохранить',
    savingBtn: 'Сохранение...',
    optionalTag: 'Необязательно',
    requiredTag: 'Обязательно',
    skipLabel: 'Пропустить',
    tempPasswordTitle: 'Временный пароль',
    novaActiveHint: 'Активное время засчитывается при движении или прокрутке минимум на 20px',
    guestTab: 'Одноразовый',
    guestTitle: 'Одноразовый гостевой аккаунт',
    guestSub: 'Мгновенно создаётся случайный аккаунт guestXXXXXX. После выхода все данные удаляются.',
    guestOpenBtn: 'Открыть аккаунт',
  },
  fr: {
    heroTitle: 'Discutez en direct, appelez et partagez votre univers WScroll.',
    heroSub: 'Envoyez photos, vidéos et messages vocaux dans vos discussions de groupe.',
    signInTab: 'Connexion',
    registerTab: 'Inscription',
    signInTitle: 'Connexion',
    signInSub: 'Connectez-vous par identifiant, téléphone ou Gmail.',
    registerTitle: 'Créer un compte',
    registerSub: 'Saisissez uniquement votre identifiant — un mot de passe unique sera généré.',
    byUsername: 'Identifiant',
    byPhone: 'Téléphone',
    byGmail: 'Gmail',
    usernameLabel: 'Identifiant',
    passwordLabel: 'Mot de passe',
    phoneLabel: 'Téléphone',
    gmailLabel: 'Adresse Gmail',
    keepSignedInTitle: 'Rester connecté',
    keepSignedInSub: 'Garder votre session ouverte sur cet appareil.',
    signInBtn: 'Se connecter',
    signingInBtn: 'Vérification...',
    registerBtn: 'Créer et entrer',
    registeringBtn: 'Création...',
    pickGoogleBtn: 'Choisir Gmail avec Google',
    pickingGoogleBtn: 'Ouverture de Google...',
    googleSelectedBadge: 'Sélectionné via Google',
    registerHint: 'Un mot de passe unique userXXXXXXXX est généré automatiquement.',
    languageLabel: 'Langue',
    chatsTab: 'Discussion',
    scrollTab: 'WScroll',
    profileBtn: 'Profil',
    logoutBtn: 'Déconnexion',
    lightMode: 'Mode clair',
    darkMode: 'Mode sombre',
    notificationsTitle: 'Notifications',
    closeLabel: 'Fermer',
    tourStep1Title: 'Étape 1 / 3 — Ouvrir Profil',
    tourStep1Body: 'Appuyez sur «Profil» pour configurer votre mot de passe.',
    tourStep2Title: 'Étape 2 / 3 — Mot de passe',
    tourStep2Body: 'Entrez un nouveau mot de passe (requis). Téléphone et Gmail sont facultatifs.',
    tourStep3Title: 'Étape 3 / 3 — Enregistrer',
    tourStep3Body: 'Appuyez sur «Enregistrer» pour terminer.',
    tourNextBtn: 'Étape suivante',
    tourSkipNote: 'Téléphone et Gmail facultatifs',
    profileTitle: 'Profil et paramètres',
    profileSub: 'Mettez à jour vos informations et préférences',
    saveBtn: 'Enregistrer',
    savingBtn: 'Enregistrement...',
    optionalTag: 'Facultatif',
    requiredTag: 'Requis',
    skipLabel: 'Ignorer',
    tempPasswordTitle: 'Mot de passe temporaire',
    novaActiveHint: 'Le temps actif compte lorsque vous bougez ou défilez d’au moins 20px',
    guestTab: 'Jetable',
    guestTitle: 'Compte invité unique',
    guestSub: 'Crée instantanément un compte guestXXXXXX aléatoire. Tout est supprimé après la déconnexion.',
    guestOpenBtn: 'Ouvrir le compte',
  },
  zh: {
    heroTitle: '与好友实时聊天、语音通话，分享你的 WScroll 世界。',
    heroSub: '发送照片和视频，分享语音消息，并在群组中实时交流。',
    signInTab: '登录',
    registerTab: '注册',
    signInTitle: '登录',
    signInSub: '使用用户名、手机号或 Gmail 登录。',
    registerTitle: '注册账号',
    registerSub: '只需输入用户名 — 系统将自动生成唯一密码。',
    byUsername: '用户名',
    byPhone: '手机号',
    byGmail: 'Gmail',
    usernameLabel: '用户名',
    passwordLabel: '密码',
    phoneLabel: '手机号码',
    gmailLabel: 'Gmail 邮箱',
    keepSignedInTitle: '保持登录状态',
    keepSignedInSub: '在此设备上保持登录状态。',
    signInBtn: '登录',
    signingInBtn: '验证中...',
    registerBtn: '创建并进入',
    registeringBtn: '创建中...',
    pickGoogleBtn: '通过 Google 选择 Gmail',
    pickingGoogleBtn: '正在打开 Google...',
    googleSelectedBadge: '已通过 Google 选择',
    registerHint: '系统会自动生成唯一的 userXXXXXXXX 密码，登录后可立即修改。',
    languageLabel: '语言',
    chatsTab: '聊天',
    scrollTab: 'WScroll',
    profileBtn: '个人资料',
    logoutBtn: '退出',
    lightMode: '浅色模式',
    darkMode: '深色模式',
    notificationsTitle: '通知',
    closeLabel: '关闭',
    tourStep1Title: '步骤 1 / 3 — 打开个人资料',
    tourStep1Body: '点击高亮的「个人资料」按钮以设置密码。',
    tourStep2Title: '步骤 2 / 3 — 设置密码',
    tourStep2Body: '输入新密码（必填）。手机号和 Gmail 为可选项，可跳过。',
    tourStep3Title: '步骤 3 / 3 — 保存',
    tourStep3Body: '点击「保存」完成设置。',
    tourNextBtn: '下一步',
    tourSkipNote: '手机号与 Gmail 可选',
    profileTitle: '个人资料与设置',
    profileSub: '更新您的账号信息和偏好设置',
    saveBtn: '保存',
    savingBtn: '保存中...',
    optionalTag: '可选',
    requiredTag: '必填',
    skipLabel: '跳过',
    tempPasswordTitle: '临时密码',
    novaActiveHint: '在屏幕中移动或滚动至少 20px 时计入活跃时间并获得 NOVA',
    guestTab: '一次性账号',
    guestTitle: '一次性访客账号',
    guestSub: '一键创建随机 guestXXXXXX 账号。退出登录后账号及所有数据将被删除。',
    guestOpenBtn: '打开账号',
  },
  ja: {
    heroTitle: '友達とライブでチャット・通話して、WScrollの世界を共有しよう。',
    heroSub: '写真や動画、ボイスメッセージを送信してグループで話そう。',
    signInTab: 'ログイン',
    registerTab: '新規登録',
    signInTitle: 'ログイン',
    signInSub: 'ユーザー名、電話番号、または Gmail でログインできます。',
    registerTitle: 'アカウント登録',
    registerSub: 'ユーザー名を入力するだけで、一意のパスワードが自動作成されます。',
    byUsername: 'ユーザー名',
    byPhone: '電話番号',
    byGmail: 'Gmail',
    usernameLabel: 'ユーザー名',
    passwordLabel: 'パスワード',
    phoneLabel: '電話番号',
    gmailLabel: 'Gmailアドレス',
    keepSignedInTitle: 'ログイン状態を維持',
    keepSignedInSub: 'このデバイスでログイン状態を保持します。',
    signInBtn: 'ログイン',
    signingInBtn: '確認中...',
    registerBtn: '作成して開始',
    registeringBtn: '作成中...',
    pickGoogleBtn: 'Google で Gmail を選択',
    pickingGoogleBtn: 'Google を開いています...',
    googleSelectedBadge: 'Google で選択済み',
    registerHint: '固有のパスワード (userXXXXXXXX) が自動生成され、ログイン後にすぐ変更できます。',
    languageLabel: '言語',
    chatsTab: 'チャット',
    scrollTab: 'WScroll',
    profileBtn: 'プロフィール',
    logoutBtn: 'ログアウト',
    lightMode: 'ライトモード',
    darkMode: 'ダークモード',
    notificationsTitle: '通知',
    closeLabel: '閉じる',
    tourStep1Title: 'ステップ 1 / 3 — プロフィールを開く',
    tourStep1Body: 'パスワードを設定するには「プロフィール」を押してください。',
    tourStep2Title: 'ステップ 2 / 3 — パスワード設定',
    tourStep2Body: '新しいパスワードを入力してください（必須）。電話番号と Gmail は任意です。',
    tourStep3Title: 'ステップ 3 / 3 — 保存',
    tourStep3Body: '「保存」を押して完了します。',
    tourNextBtn: '次へ進む',
    tourSkipNote: '電話と Gmail は任意',
    profileTitle: 'プロフィールと設定',
    profileSub: 'アカウント情報と設定を更新',
    saveBtn: '保存',
    savingBtn: '保存中...',
    optionalTag: '任意',
    requiredTag: '必須',
    skipLabel: 'スキップ',
    tempPasswordTitle: '仮パスワード',
    novaActiveHint: '画面上で20px以上の移動・スクロールを行うとアクティブ時間が計測されます',
    guestTab: '使い捨て',
    guestTitle: '1回限りのゲストアカウント',
    guestSub: 'ランダムな guestXXXXXX アカウントを即座に作成します。ログアウトするとすべて削除されます。',
    guestOpenBtn: 'アカウントを開く',
  },
  ar: {
    heroTitle: 'تحدث مع أصدقائك مباشرة، أجرِ مكالمات صوتية وشارك عالم WScroll.',
    heroSub: 'أرسل الصور والفيديو والرسائل الصوتية وتحدث مع أصدقائك في المجموعات.',
    signInTab: 'تسجيل الدخول',
    registerTab: 'إنشاء حساب',
    signInTitle: 'تسجيل الدخول',
    signInSub: 'سجّل الدخول باسم المستخدم أو رقم الهاتف أو Gmail.',
    registerTitle: 'إنشاء حساب جديد',
    registerSub: 'أدخل اسم المستخدم فقط — سيتم إنشاء كلمة مرور فريدة تلقائياً.',
    byUsername: 'اسم المستخدم',
    byPhone: 'رقم الهاتف',
    byGmail: 'Gmail',
    usernameLabel: 'اسم المستخدم',
    passwordLabel: 'كلمة المرور',
    phoneLabel: 'رقم الهاتف',
    gmailLabel: 'بريد Gmail',
    keepSignedInTitle: 'ابقَ متصلاً',
    keepSignedInSub: 'حفظ تسجيل الدخول على هذا الجهاز.',
    signInBtn: 'دخول',
    signingInBtn: 'جارٍ التحقق...',
    registerBtn: 'إنشاء والدخول',
    registeringBtn: 'جارٍ الإنشاء...',
    pickGoogleBtn: 'اختر Gmail عبر Google',
    pickingGoogleBtn: 'جارٍ فتح Google...',
    googleSelectedBadge: 'تم الاختيار عبر Google',
    registerHint: 'يتم إنشاء كلمة مرور فريدة بصيغة userXXXXXXXX ويمكنك تغييرها فوراً بعد الدخول.',
    languageLabel: 'اللغة',
    chatsTab: 'الدردشة',
    scrollTab: 'WScroll',
    profileBtn: 'الملف الشخصي',
    logoutBtn: 'خروج',
    lightMode: 'الوضع الفاتح',
    darkMode: 'الوضع الداكن',
    notificationsTitle: 'الإشعارات',
    closeLabel: 'إغلاق',
    tourStep1Title: 'الخطوة 1 / 3 — افتح الملف الشخصي',
    tourStep1Body: 'اضغط على زر «الملف الشخصي» المضيء لتعيين كلمة المرور.',
    tourStep2Title: 'الخطوة 2 / 3 — عيّن كلمة المرور',
    tourStep2Body: 'أدخل كلمة مرور جديدة (إلزامي). الهاتف و Gmail اختياريان.',
    tourStep3Title: 'الخطوة 3 / 3 — حفظ',
    tourStep3Body: 'اضغط على «حفظ» لإكمال الإعداد.',
    tourNextBtn: 'الخطوة التالية',
    tourSkipNote: 'الهاتف و Gmail اختياريان',
    profileTitle: 'الملف الشخصي والإعدادات',
    profileSub: 'تحديث معلومات حسابك وتفضيلاتك',
    saveBtn: 'حفظ',
    savingBtn: 'جارٍ الحفظ...',
    optionalTag: 'اختياري',
    requiredTag: 'إلزامي',
    skipLabel: 'تخطي',
    tempPasswordTitle: 'كلمة المرور المؤقتة',
    novaActiveHint: 'يُحتسب الوقت النشط عند التحرك أو التمرير بمقدار 20 بكسل على الأقل',
    guestTab: 'حساب مؤقت',
    guestTitle: 'حساب ضيف لمرة واحدة',
    guestSub: 'يتم إنشاء حساب guestXXXXXX عشوائي فوراً، ويُحذف بالكامل بعد تسجيل الخروج.',
    guestOpenBtn: 'فتح الحساب',
  },
};

export function useT(): UiStrings {
  const [lang] = useLanguage();
  return TRANSLATIONS[lang] || TRANSLATIONS.az;
}

const LANG_FLAG_CODE: Record<SiteLanguage, PhoneCountryCode> = {
  az: 'AZ',
  tr: 'TR',
  en: 'GB',
  de: 'DE',
  ru: 'RU',
  fr: 'FR',
  zh: 'CN',
  ja: 'JP',
  ar: 'AE',
};

export function LanguageSwitcher({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const [lang, setLang] = useLanguage();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const activeMeta = SITE_LANGUAGES.find((l) => l.code === lang) || SITE_LANGUAGES[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return createElement(
    'div',
    {
      ref: wrapperRef,
      className: `relative inline-block ${className}`,
    },
    createElement(
      'button',
      {
        type: 'button',
        'aria-label': 'Language',
        'aria-expanded': open,
        'aria-haspopup': 'listbox',
        onClick: () => setOpen((v) => !v),
        className: `inline-flex items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 outline-none transition hover:border-blue-400 focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 ${
          compact ? 'h-8 px-2.5 text-xs font-semibold' : 'w-full px-3 py-2 text-xs font-semibold'
        }`,
      },
      createElement(
        'span',
        { className: 'inline-flex items-center gap-2' },
        createElement(CountryFlag, { code: LANG_FLAG_CODE[activeMeta.code] }),
        createElement('span', null, compact ? activeMeta.code.toUpperCase() : activeMeta.label),
      ),
      createElement(ChevronDown, {
        className: `h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`,
      }),
    ),
    open
      ? createElement(
          'ul',
          {
            role: 'listbox',
            'aria-label': 'Languages',
            className:
              'absolute right-0 top-full z-50 mt-1.5 max-h-64 min-w-[165px] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900',
          },
          SITE_LANGUAGES.map((l) => {
            const isSelected = l.code === lang;
            return createElement(
              'li',
              { key: l.code, role: 'option', 'aria-selected': isSelected },
              createElement(
                'button',
                {
                  type: 'button',
                  onClick: () => {
                    setLang(l.code);
                    setOpen(false);
                  },
                  className: `flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800'
                  }`,
                },
                createElement(CountryFlag, { code: LANG_FLAG_CODE[l.code] }),
                createElement('span', null, l.label),
              ),
            );
          }),
        )
      : null,
  );
}
