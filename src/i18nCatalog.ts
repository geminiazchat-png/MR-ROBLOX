import type { SiteLanguage } from './types';
import type { CatalogTranslations } from './i18nData/helpers';
import { PART1_CORE_AUTH } from './i18nData/part1CoreAuth';
import { PART2_DEVICE_CALL } from './i18nData/part2DeviceCall';
import { PART3_ROSCROLL } from './i18nData/part3RoScroll';
import { PART4_PROFILE } from './i18nData/part4Profile';
import { PART5_WORKSPACE } from './i18nData/part5Workspace';
import { PART6_ADMIN_SERVER } from './i18nData/part6AdminServer';

export const PHRASE_CATALOG: Record<string, CatalogTranslations> = Object.assign(
  {},
  PART1_CORE_AUTH,
  PART2_DEVICE_CALL,
  PART3_ROSCROLL,
  PART4_PROFILE,
  PART5_WORKSPACE,
  PART6_ADMIN_SERVER,
);

function applyVars(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, key) => {
    return key in vars ? String(vars[key]) : full;
  });
}

export function translatePhrase(
  azText: string,
  lang: SiteLanguage,
  vars?: Record<string, string | number>,
): string {
  if (lang === 'az') return applyVars(azText, vars);
  const entry = PHRASE_CATALOG[azText];
  if (entry) {
    const val = entry[lang];
    if (val) return applyVars(val, vars);
  }
  return applyVars(azText, vars);
}

function tMap(
  lang: SiteLanguage,
  map: Record<Exclude<SiteLanguage, 'az'>, string>,
  fallbackAz: string,
): string {
  if (lang === 'az') return fallbackAz;
  return map[lang] || fallbackAz;
}

export function localizeServerMessage(rawText: string, lang: SiteLanguage): string {
  if (!rawText || lang === 'az') return rawText;
  const trimmed = rawText.trim();
  const exact = PHRASE_CATALOG[trimmed];
  if (exact && exact[lang]) return exact[lang];

  // Dynamic: Kifayət qədər NOVA yoxdur (X NOVA lazımdır, balansınız: Y NOVA)
  {
    const m = trimmed.match(
      /^Kifayət qədər NOVA yoxdur \((\d+) NOVA lazımdır, balansınız: (-?\d+) NOVA\)$/,
    );
    if (m) {
      const [, need, bal] = m;
      return tMap(
        lang,
        {
          tr: `Yeterli NOVA yok (${need} NOVA gerekli, bakiyeniz: ${bal} NOVA)`,
          en: `Not enough NOVA (${need} NOVA required, your balance: ${bal} NOVA)`,
          de: `Nicht genug NOVA (${need} NOVA benötigt, Guthaben: ${bal} NOVA)`,
          ru: `Недостаточно NOVA (нужно ${need} NOVA, ваш баланс: ${bal} NOVA)`,
          fr: `Pas assez de NOVA (${need} NOVA requis, votre solde : ${bal} NOVA)`,
          zh: `NOVA 不足（需要 ${need} NOVA，当前余额：${bal} NOVA）`,
          ja: `NOVA が不足しています（必要: ${need} NOVA、残高: ${bal} NOVA）`,
          ar: `رصيد NOVA غير كافٍ (مطلوب ${need} NOVA، رصيدك: ${bal} NOVA)`,
        },
        trimmed,
      );
    }
  }

  // Dynamic: ${user} sizə ${amount} NOVA göndərdi.
  {
    const m = trimmed.match(/^(.+?) sizə (\d+) NOVA göndərdi\.$/);
    if (m) {
      const [, user, amount] = m;
      return tMap(
        lang,
        {
          tr: `${user} size ${amount} NOVA gönderdi.`,
          en: `${user} sent you ${amount} NOVA.`,
          de: `${user} hat Ihnen ${amount} NOVA gesendet.`,
          ru: `${user} отправил(а) вам ${amount} NOVA.`,
          fr: `${user} vous a envoyé ${amount} NOVA.`,
          zh: `${user} 向您发送了 ${amount} NOVA。`,
          ja: `${user} があなたに ${amount} NOVA を送りました。`,
          ar: `أرسل لك ${user} مقدار ${amount} NOVA.`,
        },
        trimmed,
      );
    }
  }

  // Dynamic: 📢 ${sender} — Duyuru
  {
    const m = trimmed.match(/^📢 (.+?) — Duyuru$/);
    if (m) {
      const [, sender] = m;
      return tMap(
        lang,
        {
          tr: `📢 ${sender} — Duyuru`,
          en: `📢 ${sender} — Announcement`,
          de: `📢 ${sender} — Ankündigung`,
          ru: `📢 ${sender} — Объявление`,
          fr: `📢 ${sender} — Annonce`,
          zh: `📢 ${sender} — 公告`,
          ja: `📢 ${sender} — お知らせ`,
          ar: `📢 ${sender} — إعلان`,
        },
        trimmed,
      );
    }
  }

  // Dynamic: "${name}" saytda qeydiyyatdan keçmək üçün müraciət etdi.
  {
    const m = trimmed.match(/^"(.+?)" saytda qeydiyyatdan keçmək üçün müraciət etdi\.$/);
    if (m) {
      const [, name] = m;
      return tMap(
        lang,
        {
          tr: `"${name}" siteye kayıt olmak için başvurdu.`,
          en: `"${name}" applied to register on the site.`,
          de: `„${name}“ hat eine Registrierung angefragt.`,
          ru: `«${name}» подал(а) заявку на регистрацию.`,
          fr: `« ${name} » a demandé à s’inscrire sur le site.`,
          zh: `“${name}” 提交了网站注册申请。`,
          ja: `「${name}」が登録を申請しました。`,
          ar: `تقدم "${name}" بطلب للتسجيل في الموقع.`,
        },
        trimmed,
      );
    }
  }

  // Dynamic: ${user} əlaqə nömrəsini dəyişdirmək üçün icazə istəyir.
  {
    const m = trimmed.match(/^(.+?) əlaqə nömrəsini dəyişdirmək üçün icazə istəyir\.$/);
    if (m) {
      const [, user] = m;
      return tMap(
        lang,
        {
          tr: `${user} telefon numarasını değiştirmek için izin istiyor.`,
          en: `${user} is requesting permission to change their phone number.`,
          de: `${user} bittet um Erlaubnis zur Änderung der Telefonnummer.`,
          ru: `${user} запрашивает разрешение на смену номера телефона.`,
          fr: `${user} demande l’autorisation de changer de numéro.`,
          zh: `${user} 请求更改手机号码的权限。`,
          ja: `${user} が電話番号変更の許可を求めています。`,
          ar: `يطلب ${user} إذناً لتغيير رقم هاتفه.`,
        },
        trimmed,
      );
    }
  }

  // Dynamic: WChat ${plan} Ödəniş Sorğusu / Aktiv Edildi! / Sorğusu Təsdiqlənmədi
  {
    const m = trimmed.match(/^WChat (Plus|UltraPlus) Ödəniş Sorğusu$/);
    if (m) {
      const [, plan] = m;
      return tMap(
        lang,
        {
          tr: `WChat ${plan} Ödeme Talebi`,
          en: `WChat ${plan} Payment Request`,
          de: `WChat ${plan} Zahlungsanfrage`,
          ru: `Запрос оплаты WChat ${plan}`,
          fr: `Demande de paiement WChat ${plan}`,
          zh: `WChat ${plan} 付款请求`,
          ja: `WChat ${plan} 決済リクエスト`,
          ar: `طلب دفع WChat ${plan}`,
        },
        trimmed,
      );
    }
  }
  {
    const m = trimmed.match(/^WChat (Plus|UltraPlus) Aktiv Edildi!$/);
    if (m) {
      const [, plan] = m;
      return tMap(
        lang,
        {
          tr: `WChat ${plan} Aktifleştirildi!`,
          en: `WChat ${plan} Activated!`,
          de: `WChat ${plan} aktiviert!`,
          ru: `WChat ${plan} активирован!`,
          fr: `WChat ${plan} activé !`,
          zh: `WChat ${plan} 已激活！`,
          ja: `WChat ${plan} が有効になりました！`,
          ar: `تم تفعيل WChat ${plan}!`,
        },
        trimmed,
      );
    }
  }
  {
    const m = trimmed.match(/^WChat (Plus|UltraPlus) Sorğusu Təsdiqlənmədi$/);
    if (m) {
      const [, plan] = m;
      return tMap(
        lang,
        {
          tr: `WChat ${plan} Talebi Onaylanmadı`,
          en: `WChat ${plan} Request Declined`,
          de: `WChat ${plan} Anfrage abgelehnt`,
          ru: `Запрос WChat ${plan} отклонён`,
          fr: `Demande WChat ${plan} refusée`,
          zh: `WChat ${plan} 请求未获批准`,
          ja: `WChat ${plan} リクエストが却下されました`,
          ar: `لم تتم الموافقة على طلب WChat ${plan}`,
        },
        trimmed,
      );
    }
  }

  // Dynamic: Təbriklər! Yoxlama tamamlandı — WChat (UltraPlus|Plus)...
  {
    const m = trimmed.match(
      /^Təbriklər! Yoxlama tamamlandı — WChat (UltraPlus|Plus) (abunəliyiniz və bütün mesaj rəngləri|abunəliyiniz və hər növdən 2 özəl element \(2 mesaj rəngi, 2 mesaj teması, 2 canlı kənarlıq\)|abunəliyiniz və 2 özəl mesaj rəngi) aktiv edildi\.(?: \(\+(\d+) NOVA qazandınız!\))?$/,
    );
    if (m) {
      const isUltra = m[1] === 'UltraPlus';
      const bonus = m[3];
      const suffix = bonus
        ? tMap(
            lang,
            {
              tr: ` (+${bonus} NOVA kazandınız!)`,
              en: ` (+${bonus} NOVA earned!)`,
              de: ` (+${bonus} NOVA erhalten!)`,
              ru: ` (+${bonus} NOVA начислено!)`,
              fr: ` (+${bonus} NOVA gagnés !)`,
              zh: `（获得 +${bonus} NOVA！）`,
              ja: `（+${bonus} NOVA 獲得！）`,
              ar: ` (+${bonus} NOVA مكتسبة!)`,
            },
            ` (+${bonus} NOVA qazandınız!)`,
          )
        : '';
      const base = isUltra
        ? tMap(
            lang,
            {
              tr: 'Tebrikler! İnceleme tamamlandı — WChat UltraPlus aboneliğiniz ve her türden 2 özel öğe (2 mesaj rengi, 2 mesaj teması, 2 canlı çerçeve) aktifleştirildi.',
              en: 'Congratulations! Verification complete — your WChat UltraPlus subscription and 2 exclusive items from each category (2 message colors, 2 themes, 2 live borders) are now active.',
              de: 'Glückwunsch! Prüfung abgeschlossen — WChat UltraPlus und je 2 exklusive Extras pro Kategorie (2 Farben, 2 Themes, 2 Live-Rahmen) sind aktiv.',
              ru: 'Поздравляем! Проверка завершена — подписка WChat UltraPlus и по 2 особых элемента каждой категории (2 цвета, 2 темы, 2 живые рамки) активированы.',
              fr: 'Félicitations ! Votre abonnement WChat UltraPlus et 2 éléments exclusifs de chaque catégorie (2 couleurs, 2 thèmes, 2 bordures animées) sont activés.',
              zh: '恭喜！审核完成 — 您的 WChat UltraPlus 订阅及每类 2 项专属内容（2 种消息颜色、2 款消息主题、2 款动态边框）已激活。',
              ja: 'おめでとうございます！確認が完了し、WChat UltraPlus と各カテゴリ2種の限定アイテム（カラー2種・テーマ2種・ライブ枠2種）が有効になりました。',
              ar: 'تهانينا! اكتمل التحقق — تم تفعيل اشتراك WChat UltraPlus وعنصرين حصريين من كل فئة (لونان للرسائل، سمتان، وإطاران حيان).',
            },
            trimmed,
          )
        : tMap(
            lang,
            {
              tr: 'Tebrikler! İnceleme tamamlandı — WChat Plus aboneliğiniz ve 2 özel mesaj rengi aktifleştirildi.',
              en: 'Congratulations! Verification complete — your WChat Plus subscription and 2 exclusive message colors are now active.',
              de: 'Glückwunsch! Prüfung abgeschlossen — WChat Plus und 2 exklusive Farben sind aktiv.',
              ru: 'Поздравляем! Проверка завершена — подписка WChat Plus и 2 особых цвета сообщений активированы.',
              fr: 'Félicitations ! Votre abonnement WChat Plus et 2 couleurs exclusives sont activés.',
              zh: '恭喜！审核完成 — 您的 WChat Plus 订阅和 2 种专属颜色已启用。',
              ja: 'おめでとうございます！確認が完了し、WChat Plus と専用カラー2色が有効になりました。',
              ar: 'تهانينا! اكتمل التحقق — تم تفعيل اشتراك WChat Plus ولونين حصريين للرسائل.',
            },
            trimmed,
          );
      return `${base}${suffix}`;
    }
  }

  // Dynamic: Mesaj Teması / Profil Kənarlığı / NOVA Paketi admin notifications
  {
    const m = trimmed.match(/^(Mesaj Teması Sifarişi|Profil Kənarlığı Sifarişi|NOVA Paketi Sifarişi): (.+)$/);
    if (m) {
      const [, kind, label] = m;
      const localizedLabel = translatePhrase(label, lang);
      if (kind === 'Mesaj Teması Sifarişi') {
        return tMap(
          lang,
          {
            tr: `Mesaj Teması Siparişi: ${localizedLabel}`,
            en: `Message Theme Order: ${localizedLabel}`,
            de: `Nachrichtenthema-Bestellung: ${localizedLabel}`,
            ru: `Заказ темы сообщений: ${localizedLabel}`,
            fr: `Commande de thème : ${localizedLabel}`,
            zh: `消息主题订单：${localizedLabel}`,
            ja: `メッセージテーマ注文: ${localizedLabel}`,
            ar: `طلب ثيم الرسائل: ${localizedLabel}`,
          },
          trimmed,
        );
      }
      if (kind === 'Profil Kənarlığı Sifarişi') {
        return tMap(
          lang,
          {
            tr: `Profil Çerçevesi Siparişi: ${localizedLabel}`,
            en: `Profile Border Order: ${localizedLabel}`,
            de: `Profilrahmen-Bestellung: ${localizedLabel}`,
            ru: `Заказ рамки профиля: ${localizedLabel}`,
            fr: `Commande de bordure : ${localizedLabel}`,
            zh: `头像框订单：${localizedLabel}`,
            ja: `プロフィール枠注文: ${localizedLabel}`,
            ar: `طلب إطار الملف: ${localizedLabel}`,
          },
          trimmed,
        );
      }
      return tMap(
        lang,
        {
          tr: `NOVA Paketi Siparişi: ${localizedLabel}`,
          en: `NOVA Pack Order: ${localizedLabel}`,
          de: `NOVA-Paket-Bestellung: ${localizedLabel}`,
          ru: `Заказ пакета NOVA: ${localizedLabel}`,
          fr: `Commande Pack NOVA : ${localizedLabel}`,
          zh: `NOVA 礼包订单：${localizedLabel}`,
          ja: `NOVA パック注文: ${localizedLabel}`,
          ar: `طلب باقة NOVA: ${localizedLabel}`,
        },
        trimmed,
      );
    }
  }

  // Dynamic: Approval/rejection notifications for theme, border, NOVA pack
  {
    const m = trimmed.match(/^(.+?) (Teması|Kənarlığı) Aktiv Edildi!$/);
    if (m) {
      const [, rawLabel, kind] = m;
      const lbl = translatePhrase(rawLabel, lang);
      return kind === 'Teması'
        ? tMap(
            lang,
            {
              tr: `${lbl} Teması Aktifleştirildi!`,
              en: `${lbl} Theme Activated!`,
              de: `Thema „${lbl}“ aktiviert!`,
              ru: `Тема «${lbl}» активирована!`,
              fr: `Thème « ${lbl} » activé !`,
              zh: `${lbl} 主题已激活！`,
              ja: `${lbl} テーマが有効になりました！`,
              ar: `تم تفعيل ثيم ${lbl}!`,
            },
            trimmed,
          )
        : tMap(
            lang,
            {
              tr: `${lbl} Çerçevesi Aktifleştirildi!`,
              en: `${lbl} Border Activated!`,
              de: `Rahmen „${lbl}“ aktiviert!`,
              ru: `Рамка «${lbl}» активирована!`,
              fr: `Bordure « ${lbl} » activée !`,
              zh: `${lbl} 头像框已激活！`,
              ja: `${lbl} フレームが有効になりました！`,
              ar: `تم تفعيل إطار ${lbl}!`,
            },
            trimmed,
          );
    }
  }

  {
    const m = trimmed.match(/^\+(\d+) NOVA Balansınıza Əlavə Edildi!$/);
    if (m) {
      const [, amt] = m;
      return tMap(
        lang,
        {
          tr: `+${amt} NOVA Bakiyenize Eklendi!`,
          en: `+${amt} NOVA Added to Your Balance!`,
          de: `+${amt} NOVA Ihrem Guthaben gutgeschrieben!`,
          ru: `+${amt} NOVA зачислено на ваш баланс!`,
          fr: `+${amt} NOVA ajoutés à votre solde !`,
          zh: `+${amt} NOVA 已到账！`,
          ja: `+${amt} NOVA が残高に追加されました！`,
          ar: `تمت إضافة +${amt} NOVA إلى رصيدك!`,
        },
        trimmed,
      );
    }
  }

  {
    const m = trimmed.match(/^(.+?) Sifarişi Təsdiqlənmədi$/);
    if (m) {
      const lbl = translatePhrase(m[1], lang);
      return tMap(
        lang,
        {
          tr: `${lbl} Siparişi Onaylanmadı`,
          en: `${lbl} Order Declined`,
          de: `Bestellung „${lbl}“ abgelehnt`,
          ru: `Заказ «${lbl}» отклонён`,
          fr: `Commande « ${lbl} » refusée`,
          zh: `${lbl} 订单未获批准`,
          ja: `${lbl} の注文は承認されませんでした`,
          ar: `لم تتم الموافقة على طلب ${lbl}`,
        },
        trimmed,
      );
    }
  }

  {
    const m = trimmed.match(
      /^Təbriklər! Yoxlama tamamlandı — "(.+?)" (mesaj teması|profil kənarlığı) aktivləşdirildi\.(?: \(\+(\d+) NOVA qazandınız!\))?$/,
    );
    if (m) {
      const lbl = translatePhrase(m[1], lang);
      const isTheme = m[2] === 'mesaj teması';
      const bonus = m[3];
      const suffix = bonus
        ? tMap(
            lang,
            {
              tr: ` (+${bonus} NOVA kazandınız!)`,
              en: ` (+${bonus} NOVA earned!)`,
              de: ` (+${bonus} NOVA erhalten!)`,
              ru: ` (+${bonus} NOVA начислено!)`,
              fr: ` (+${bonus} NOVA gagnés !)`,
              zh: `（获得 +${bonus} NOVA！）`,
              ja: `（+${bonus} NOVA 獲得！）`,
              ar: ` (+${bonus} NOVA مكتسبة!)`,
            },
            ` (+${bonus} NOVA qazandınız!)`,
          )
        : '';
      const base = isTheme
        ? tMap(
            lang,
            {
              tr: `Tebrikler! İnceleme tamamlandı — "${lbl}" mesaj teması aktifleştirildi.`,
              en: `Congratulations! Verification complete — "${lbl}" message theme is now unlocked.`,
              de: `Glückwunsch! Prüfung abgeschlossen — Nachrichtenthema „${lbl}“ freigeschaltet.`,
              ru: `Поздравляем! Проверка завершена — тема сообщений «${lbl}» активирована.`,
              fr: `Félicitations ! Le thème de message « ${lbl} » est activé.`,
              zh: `恭喜！审核完成 — “${lbl}”消息主题已解锁。`,
              ja: `おめでとうございます！確認が完了し、「${lbl}」テーマが有効になりました。`,
              ar: `تهانينا! اكتمل التحقق — تم تفعيل ثيم الرسائل "${lbl}".`,
            },
            trimmed,
          )
        : tMap(
            lang,
            {
              tr: `Tebrikler! İnceleme tamamlandı — "${lbl}" profil çerçevesi aktifleştirildi.`,
              en: `Congratulations! Verification complete — "${lbl}" profile border is now unlocked.`,
              de: `Glückwunsch! Prüfung abgeschlossen — Profilrahmen „${lbl}“ freigeschaltet.`,
              ru: `Поздравляем! Проверка завершена — рамка профиля «${lbl}» активирована.`,
              fr: `Félicitations ! La bordure de profil « ${lbl} » est activée.`,
              zh: `恭喜！审核完成 — “${lbl}”头像框已解锁。`,
              ja: `おめでとうございます！確認が完了し、「${lbl}」フレームが有効になりました。`,
              ar: `تهانينا! اكتمل التحقق — تم تفعيل إطار الملف "${lbl}".`,
            },
            trimmed,
          );
      return `${base}${suffix}`;
    }
  }

  {
    const m = trimmed.match(/^Təbriklər! Yoxlama tamamlandı — (\d+) NOVA hesabınıza köçürüldü\.$/);
    if (m) {
      const [, amt] = m;
      return tMap(
        lang,
        {
          tr: `Tebrikler! İnceleme tamamlandı — ${amt} NOVA hesabınıza aktarıldı.`,
          en: `Congratulations! Verification complete — ${amt} NOVA credited to your account.`,
          de: `Glückwunsch! Prüfung abgeschlossen — ${amt} NOVA gutgeschrieben.`,
          ru: `Поздравляем! Проверка завершена — ${amt} NOVA зачислено на ваш счёт.`,
          fr: `Félicitations ! ${amt} NOVA ont été crédités sur votre compte.`,
          zh: `恭喜！审核完成 — ${amt} NOVA 已转入您的账户。`,
          ja: `おめでとうございます！確認が完了し、${amt} NOVA がアカウントに付与されました。`,
          ar: `تهانينا! اكتمل التحقق — تم تحويل ${amt} NOVA إلى حسابك.`,
        },
        trimmed,
      );
    }
  }

  // Dynamic: Admin payment request notification bodies
  {
    const m = trimmed.match(
      /^(.+?) (Plus|UltraPlus) \(([\d.]+) ₼, (m10|Bank kartı) · son 4: (\d{4})\) sorğusu göndərdi\.$/,
    );
    if (m) {
      const [, user, plan, price, method, last4] = m;
      const mLabel = translatePhrase(method, lang);
      return tMap(
        lang,
        {
          tr: `${user}, ${plan} (${price} ₼, ${mLabel} · son 4: ${last4}) talebi gönderdi.`,
          en: `${user} sent a ${plan} request (${price} ₼, ${mLabel} · last 4: ${last4}).`,
          de: `${user} hat eine ${plan}-Anfrage gesendet (${price} ₼, ${mLabel} · letzte 4: ${last4}).`,
          ru: `${user} отправил(а) запрос ${plan} (${price} ₼, ${mLabel} · посл. 4: ${last4}).`,
          fr: `${user} a envoyé une demande ${plan} (${price} ₼, ${mLabel} · 4 derniers : ${last4}).`,
          zh: `${user} 提交了 ${plan} 请求（${price} ₼，${mLabel} · 后 4 位：${last4}）。`,
          ja: `${user} が ${plan} リクエストを送信しました（${price} ₼、${mLabel} · 下4桁: ${last4}）。`,
          ar: `أرسل ${user} طلب ${plan} (${price} ₼، ${mLabel} · آخر 4: ${last4}).`,
        },
        trimmed,
      );
    }
  }
  {
    const m = trimmed.match(
      /^(.+?) "(.+?)" \(([\d.]+) ₼, (m10|Bank kartı) · son 4: (\d{4})\) (teması|kənarlığı) üçün sorğu göndərdi\.$/,
    );
    if (m) {
      const [, user, rawLabel, price, method, last4, kind] = m;
      const lbl = translatePhrase(rawLabel, lang);
      const mLabel = translatePhrase(method, lang);
      return kind === 'teması'
        ? tMap(
            lang,
            {
              tr: `${user}, "${lbl}" teması için talep gönderdi (${price} ₼, ${mLabel} · son 4: ${last4}).`,
              en: `${user} requested the "${lbl}" theme (${price} ₼, ${mLabel} · last 4: ${last4}).`,
              de: `${user} hat das Thema „${lbl}“ angefragt (${price} ₼, ${mLabel} · letzte 4: ${last4}).`,
              ru: `${user} запросил(а) тему «${lbl}» (${price} ₼, ${mLabel} · посл. 4: ${last4}).`,
              fr: `${user} a demandé le thème « ${lbl} » (${price} ₼, ${mLabel} · 4 derniers : ${last4}).`,
              zh: `${user} 请求解锁“${lbl}”主题（${price} ₼，${mLabel} · 后 4 位：${last4}）。`,
              ja: `${user} がテーマ「${lbl}」を申請しました（${price} ₼、${mLabel} · 下4桁: ${last4}）。`,
              ar: `طلب ${user} ثيم "${lbl}" (${price} ₼، ${mLabel} · آخر 4: ${last4}).`,
            },
            trimmed,
          )
        : tMap(
            lang,
            {
              tr: `${user}, "${lbl}" çerçevesi için talep gönderdi (${price} ₼, ${mLabel} · son 4: ${last4}).`,
              en: `${user} requested the "${lbl}" border (${price} ₼, ${mLabel} · last 4: ${last4}).`,
              de: `${user} hat den Rahmen „${lbl}“ angefragt (${price} ₼, ${mLabel} · letzte 4: ${last4}).`,
              ru: `${user} запросил(а) рамку «${lbl}» (${price} ₼, ${mLabel} · посл. 4: ${last4}).`,
              fr: `${user} a demandé la bordure « ${lbl} » (${price} ₼, ${mLabel} · 4 derniers : ${last4}).`,
              zh: `${user} 请求解锁“${lbl}”头像框（${price} ₼，${mLabel} · 后 4 位：${last4}）。`,
              ja: `${user} がフレーム「${lbl}」を申請しました（${price} ₼、${mLabel} · 下4桁: ${last4}）。`,
              ar: `طلب ${user} إطار "${lbl}" (${price} ₼، ${mLabel} · آخر 4: ${last4}).`,
            },
            trimmed,
          );
    }
  }
  {
    const m = trimmed.match(
      /^(.+?) (.+?) \(([\d.]+) ₼, (m10|Bank kartı) · son 4: (\d{4})\) almaq üçün sorğu göndərdi\.$/,
    );
    if (m) {
      const [, user, rawLabel, price, method, last4] = m;
      const lbl = translatePhrase(rawLabel, lang);
      const mLabel = translatePhrase(method, lang);
      return tMap(
        lang,
        {
          tr: `${user}, ${lbl} almak için talep gönderdi (${price} ₼, ${mLabel} · son 4: ${last4}).`,
          en: `${user} requested to buy ${lbl} (${price} ₼, ${mLabel} · last 4: ${last4}).`,
          de: `${user} möchte ${lbl} kaufen (${price} ₼, ${mLabel} · letzte 4: ${last4}).`,
          ru: `${user} отправил(а) заявку на покупку ${lbl} (${price} ₼, ${mLabel} · посл. 4: ${last4}).`,
          fr: `${user} a demandé l’achat de ${lbl} (${price} ₼, ${mLabel} · 4 derniers : ${last4}).`,
          zh: `${user} 请求购买 ${lbl}（${price} ₼，${mLabel} · 后 4 位：${last4}）。`,
          ja: `${user} が ${lbl} の購入を申請しました（${price} ₼、${mLabel} · 下4桁: ${last4}）。`,
          ar: `طلب ${user} شراء ${lbl} (${price} ₼، ${mLabel} · آخر 4: ${last4}).`,
        },
        trimmed,
      );
    }
  }

  return rawText;
}
