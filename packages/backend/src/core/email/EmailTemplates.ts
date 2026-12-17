/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { mailLocales } from 'i18n/community';
import { escapeHtml } from '@/misc/escape-html.js';

type Preference = string | null | undefined;

export function mailLanguage(preference: Preference) {
	const code = preference?.split(/[,;]/)[0].trim().replaceAll('_', '-').toLowerCase();
	if (!code) return 'zh-CN';
	if (/^zh-(tw|hk|mo|hant)\b/.test(code)) return 'zh-TW';
	if (/^zh\b/.test(code)) return 'zh-CN';
	if (/^ja\b/.test(code)) return 'ja-JP';
	return 'en-US';
}

export type RenderedEmail = {
	lang: ReturnType<typeof mailLanguage>;
	subject: string;
	html: string;
	text: string;
};

function copy(preference: Preference) {
	const lang = mailLanguage(preference);
	return { lang, t: mailLocales[lang] } as const;
}

function linkMail({ lang, t }: ReturnType<typeof copy>, subject: string, intro: string, label: string, link: string, hint: string): RenderedEmail {
	const url = escapeHtml(link);
	return {
		lang,
		subject,
		html: `<p>${escapeHtml(intro)}</p><a class="action" href="${url}">${escapeHtml(label)}</a>
			<p class="hint">${escapeHtml(hint)}</p>
			<small>${escapeHtml(t.fallback)}<a class="fallback" href="${url}">${url}</a></small>`,
		text: [intro, label, link, hint].join('\n\n'),
	};
}

function notice(lang: RenderedEmail['lang'], subject: string, message: string, hint?: string): RenderedEmail {
	return {
		lang,
		subject,
		html: `<p>${escapeHtml(message)}</p>` + (hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''),
		text: hint ? message + '\n\n' + hint : message,
	};
}

function securityNotice(lang: RenderedEmail['lang'], subject: string, message: string, hint: string): RenderedEmail {
	const time = new Intl.DateTimeFormat(lang, {
		dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Shanghai',
	}).format(new Date());
	const email = notice(lang, subject, message, hint);
	const stamp = `${mailLocales[lang].time} ${time}`;
	return { ...email, html: email.html + `<small>${escapeHtml(stamp)}</small>`, text: email.text + '\n\n' + stamp };
}

export function createSignupEmail(link: string, preference?: Preference): RenderedEmail {
	const strings = copy(preference);
	const { t } = strings;
	return linkMail(strings, t.signup, t.welcome, t.register, link, t.ignore);
}

export function createPasswordResetEmail(link: string, username?: string, preference?: Preference): RenderedEmail {
	const strings = copy(preference);
	const { t } = strings;
	return linkMail(strings, t.reset, username ? t.account.replace('{name}', () => username) : t.request, t.set, link, t.valid);
}

export function createEmailVerificationEmail(link: string, preference?: Preference): RenderedEmail {
	const strings = copy(preference);
	const { t } = strings;
	return linkMail(strings, t.verify, t.confirm, t.verify, link, t.noClick);
}

export function createNewLoginEmail(afterFailures = false, preference?: Preference): RenderedEmail {
	const { lang, t } = copy(preference);
	return afterFailures ? securityNotice(lang, t.unusual, t.failures, t.check) : securityNotice(lang, t.login, t.device, t.check);
}

export function createPasswordChangedEmail(byAdmin = false, preference?: Preference): RenderedEmail {
	const { lang, t } = copy(preference);
	return securityNotice(lang, byAdmin ? t.admin : t.changed, byAdmin ? t.contact : t.next, t.recover);
}

export function createEmailRemovedEmail(preference?: Preference): RenderedEmail {
	const { lang, t } = copy(preference);
	return securityNotice(lang, t.removed, t.removedBody, t.removedHint);
}

export function createEmailVerifiedEmail(preference?: Preference): RenderedEmail {
	const { lang, t } = copy(preference);
	return securityNotice(lang, t.verified, t.verifiedBody, t.check);
}

export function createAccountDeletedEmail(preference?: Preference): RenderedEmail {
	const { lang, t } = copy(preference);
	return notice(lang, t.deleted, t.deletedBody, t.deletedHint);
}

export function createAbuseReportEmail(commentHtml: string, commentText: string, preference?: Preference): RenderedEmail {
	const { lang, t } = copy(preference);
	const email = notice(lang, t.report, t.review);
	return {
		...email,
		html: email.html + `<blockquote>${commentHtml.trim() ? commentHtml.replace(/\n/g, '<br>') : '-'}</blockquote>`,
		text: email.text + '\n\n' + (commentText.trim() ? commentText : '-'),
	};
}

export function createModeratorInactivityWarningEmail(remaining: { asHours: number; asDays: number }, preference?: Preference): RenderedEmail {
	const { lang, t } = copy(preference);
	const time = remaining.asDays === 0 ? t.hours.replace('{n}', String(remaining.asHours)) : t.days.replace('{n}', String(remaining.asDays));
	return notice(lang, t.warning, t.warningBody.replace('{time}', time), t.warningHint);
}

export function createInvitationOnlyChangedEmail(days: number, preference?: Preference): RenderedEmail {
	const { lang, t } = copy(preference);
	return notice(lang, t.invite, t.inviteBody.replace('{days}', String(days)), t.inviteHint);
}
