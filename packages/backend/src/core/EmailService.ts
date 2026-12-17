/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createTransport } from 'nodemailer';
import type { SendMailOptions } from 'nodemailer';
import { renderEmailLayout } from '@/core/email/EmailLayout.js';
import { createPasswordChangedEmail } from '@/core/email/EmailTemplates.js';
import type { RenderedEmail } from '@/core/email/EmailTemplates.js';
import { Inject, Injectable } from '@nestjs/common';
import { UtilityService } from '@/core/UtilityService.js';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import type Logger from '@/logger.js';
import type { MiMeta, UserProfilesRepository } from '@/models/_.js';
import { RegistryApiService } from '@/core/RegistryApiService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { bindThis } from '@/decorators.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import { isAccountEmailUsed, normalizeAccountEmail } from '@/misc/account-email.js';

@Injectable()
export class EmailService {
	private logger: Logger;
	private embeddedLogoCache: {
		url: string;
		expires: number;
		content: Buffer;
		contentType: string;
	} | null = null;

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private loggerService: LoggerService,
		private utilityService: UtilityService,
		private httpRequestService: HttpRequestService,
		private registry: RegistryApiService,
	) {
		this.logger = this.loggerService.getLogger('email');
	}

	// Public profile language and private UI preference are independent.
	public async preferredLanguage(userId: string, fallback?: string | null): Promise<string | null> {
		const item = await this.registry.getItem(userId, null, ['wowcool'], 'emailLanguage').catch(() => null);
		return typeof item?.value === 'string' && item.value.trim() ? item.value : fallback ?? null;
	}

	// An SMTP failure must not undo or obscure a completed account operation.
	public sendAccountEmail(to: string, email: RenderedEmail): void {
		void this.sendEmail(to, email.subject, email.html, email.text, email.lang).catch(() => {
			this.logger.warn('Account email delivery failed');
		});
	}

	public async notifyPasswordChanged(profile: { userId: string; email: string | null; emailVerified: boolean; lang: string | null } | undefined, byAdmin = false, fallbackLanguage?: string): Promise<void> {
		if (profile?.emailVerified && profile.email) {
			this.sendAccountEmail(profile.email.trim(), createPasswordChangedEmail(byAdmin, await this.preferredLanguage(profile.userId, profile.lang ?? fallbackLanguage)));
		}
	}

	@bindThis
	public async sendEmail(to: string, subject: string, html: string, text: string, lang?: string) {
		if (!this.meta.enableEmail) return;

		const iconUrl = `${this.config.url}/vite/wowcool.png`;
		const headerLogoUrl = this.meta.logoImageUrl ?? this.meta.iconUrl ?? iconUrl;
		const { src: headerLogoSrc, attachments } = await this.resolveHeaderLogo(headerLogoUrl);

		const enableAuth = this.meta.smtpUser != null && this.meta.smtpUser !== '';

		const transporter = createTransport({
			host: this.meta.smtpHost ?? undefined,
			port: this.meta.smtpPort ?? undefined,
			secure: this.meta.smtpSecure,
			connectionTimeout: 10000,
			greetingTimeout: 10000,
			socketTimeout: 30000,
			disableFileAccess: true,
			disableUrlAccess: true,
			proxy: this.config.proxySmtp,
			auth: enableAuth ? {
				user: this.meta.smtpUser!,
				pass: this.meta.smtpPass ?? undefined,
			} : undefined,
		});

		const inlinedHtml = renderEmailLayout({
			lang,
			name: this.meta.name ?? this.config.host,
			url: this.config.url,
			host: this.config.host,
			logo: headerLogoSrc,
			subject,
			html,
		});

		try {
			const info = await transporter.sendMail({
				from: this.meta.name ? {
					name: this.meta.name,
					address: this.meta.email!,
				} : this.meta.email!,
				to: to,
				subject: subject,
				text: text,
				html: inlinedHtml,
				attachments,
			});

			this.logger.info(`Message sent: ${info.messageId}`);
		} catch (err) {
			this.logger.error('SMTP delivery failed');
			throw err;
		}
	}

	@bindThis
	private async resolveHeaderLogo(logoUrl: string): Promise<{
		src: string;
		attachments: SendMailOptions['attachments'];
	}> {
		try {
			if (this.embeddedLogoCache?.url !== logoUrl || this.embeddedLogoCache.expires <= Date.now()) {
				const res = await this.httpRequestService.send(logoUrl, {
					method: 'GET',
					timeout: 3000,
					size: 1024 * 1024,
					isLocalAddressAllowed: true,
				});

				const contentType = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
				const content = Buffer.from(await res.arrayBuffer());
				if (!contentType || !/^image\/(png|jpeg|gif|webp|avif)$/.test(contentType) || !content.length || content.length > 1024 * 1024) {
					throw new Error('Unsupported mail logo');
				}
				this.embeddedLogoCache = { url: logoUrl, content, contentType, expires: Date.now() + 60 * 60 * 1000 };
			}

			const cache = this.embeddedLogoCache;
			if (cache == null) {
				throw new Error('embedded logo cache is empty');
			}

			return {
				src: 'cid:instance-logo',
				attachments: [{
					filename: 'instance-logo',
					content: cache.content,
					contentType: cache.contentType,
					cid: 'instance-logo',
					contentDisposition: 'inline',
				}],
			};
		} catch {
			this.logger.warn('Failed to embed email logo');
			return {
				src: logoUrl,
				attachments: [],
			};
		}
	}

	@bindThis
	public async validateEmailForAccount(emailAddress: string): Promise<{
		available: boolean;
		reason: null | 'used' | 'format' | 'disposable' | 'mx' | 'smtp' | 'banned' | 'network' | 'blacklist';
	}> {
		emailAddress = normalizeAccountEmail(emailAddress);
		if (!this.utilityService.validateEmailFormat(emailAddress)) {
			return {
				available: false,
				reason: 'format',
			};
		}

		if (await isAccountEmailUsed(this.userProfilesRepository, emailAddress)) {
			return {
				available: false,
				reason: 'used',
			};
		}

		let validated: {
			valid: boolean,
			reason?: string | null,
		} = { valid: true, reason: null };

		if (this.meta.enableActiveEmailValidation) {
			if (this.meta.enableVerifymailApi && this.meta.verifymailAuthKey != null) {
				validated = await this.verifyMail(emailAddress, this.meta.verifymailAuthKey);
			} else if (this.meta.enableTruemailApi && this.meta.truemailInstance && this.meta.truemailAuthKey != null) {
				validated = await this.trueMail(this.meta.truemailInstance, emailAddress, this.meta.truemailAuthKey);
			} else {
				const { validate: validateEmail } = await import('deep-email-validator');
				validated = await validateEmail({
					email: emailAddress,
					validateRegex: true,
					validateMx: true,
					validateTypo: false, // TLDを見ているみたいだけどclubとか弾かれるので
					validateDisposable: true, // 捨てアドかどうかチェック
					validateSMTP: false, // 日本だと25ポートが殆どのプロバイダーで塞がれていてタイムアウトになるので
				});
			}
		}

		if (!validated.valid) {
			const formatReason: Record<string, 'format' | 'disposable' | 'mx' | 'smtp' | 'network' | 'blacklist' | undefined> = {
				regex: 'format',
				disposable: 'disposable',
				mx: 'mx',
				smtp: 'smtp',
				network: 'network',
				blacklist: 'blacklist',
			};

			return {
				available: false,
				reason: validated.reason ? formatReason[validated.reason] ?? null : null,
			};
		}

		const emailDomain: string = emailAddress.split('@')[1];
		const isBanned = this.utilityService.isBlockedHost(this.meta.bannedEmailDomains, emailDomain);

		if (isBanned) {
			return {
				available: false,
				reason: 'banned',
			};
		}

		return {
			available: true,
			reason: null,
		};
	}

	private async verifyMail(emailAddress: string, verifymailAuthKey: string): Promise<{
		valid: boolean;
		reason: 'used' | 'format' | 'disposable' | 'mx' | 'smtp' | null;
	}> {
		const endpoint = 'https://verifymail.io/api/' + emailAddress + '?key=' + verifymailAuthKey;
		const res = await this.httpRequestService.send(endpoint, {
			method: 'GET',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded',
				Accept: 'application/json, */*',
			},
		});

		const json = (await res.json()) as Partial<{
			message: string;
			block: boolean;
			catch_all: boolean;
			deliverable_email: boolean;
			disposable: boolean;
			domain: string;
			email_address: string;
			email_provider: string;
			mx: boolean;
			mx_fallback: boolean;
			mx_host: string[];
			mx_ip: string[];
			mx_priority: { [key: string]: number };
			privacy: boolean;
			related_domains: string[];
		}>;

		/* api error: when there is only one `message` attribute in the returned result */
		if (Object.keys(json).length === 1 && Reflect.has(json, 'message')) {
			return {
				valid: false,
				reason: null,
			};
		}
		if (json.email_address === undefined) {
			return {
				valid: false,
				reason: 'format',
			};
		}
		if (json.deliverable_email !== undefined && !json.deliverable_email) {
			return {
				valid: false,
				reason: 'smtp',
			};
		}
		if (json.disposable) {
			return {
				valid: false,
				reason: 'disposable',
			};
		}
		if (json.mx !== undefined && !json.mx) {
			return {
				valid: false,
				reason: 'mx',
			};
		}

		return {
			valid: true,
			reason: null,
		};
	}

	private async trueMail<T>(truemailInstance: string, emailAddress: string, truemailAuthKey: string): Promise<{
		valid: boolean;
		reason: 'used' | 'format' | 'blacklist' | 'mx' | 'smtp' | 'network' | T | null;
	}> {
		const endpoint = truemailInstance + '?email=' + emailAddress;
		try {
			const res = await this.httpRequestService.send(endpoint, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Accept: 'application/json',
					Authorization: truemailAuthKey,
				},
				isLocalAddressAllowed: true,
			});

			const json = (await res.json()) as {
				email: string;
				success: boolean;
				error?: string;
				errors?: {
					list_match?: string;
					regex?: string;
					mx?: string;
					smtp?: string;
				} | null;
			};

			if (json.email === undefined || json.errors?.regex) {
				return {
					valid: false,
					reason: 'format',
				};
			}
			if (json.errors?.smtp) {
				return {
					valid: false,
					reason: 'smtp',
				};
			}
			if (json.errors?.mx) {
				return {
					valid: false,
					reason: 'mx',
				};
			}
			if (!json.success) {
				return {
					valid: false,
					reason: json.errors?.list_match as T || 'blacklist',
				};
			}

			return {
				valid: true,
				reason: null,
			};
		} catch (_) {
			return {
				valid: false,
				reason: 'network',
			};
		}
	}
}
