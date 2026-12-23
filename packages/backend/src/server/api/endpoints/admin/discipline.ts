/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { MiAbuseUserReport } from '@/models/AbuseUserReport.js';
import { AbuseReportService } from '@/core/AbuseReportService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiDiscipline } from '@/models/Discipline.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { disciplineResponse, history } from '@/server/api/discipline.js';
import { restricted } from '@/misc/discipline.js';
import { MiUser } from '@/models/User.js';
import { RoleService } from '@/core/RoleService.js';
import type { Config } from '@/config.js';
import { EmailService } from '@/core/EmailService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { IdService } from '@/core/IdService.js';
import { moderationTarget, targetErrors } from '@/server/api/moderation-target.js';

export const meta = {
	tags: ['admin'],
	requireCredential: true,
	requireModerator: true,
	secure: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 60 },
	errors: {
		...targetErrors,
		conflict: {
			message: 'Action unavailable or record changed.',
			code: 'DISCIPLINE_CONFLICT',
			id: '3b60a508-65a5-4521-985f-3f5bbc406b78',
			httpStatusCode: 409,
		},
	},
	res: disciplineResponse,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		untilId: { type: 'string', format: 'misskey:id' },
		reportId: { type: 'string', format: 'misskey:id' },
		resolutionReason: { type: 'string', minLength: 1, maxLength: 1024, pattern: '^[^\\u0000]*$' },
		recordId: { type: 'string', format: 'misskey:id' },
		reason: { type: 'string', minLength: 1, maxLength: 500, pattern: '^[^\\u0000]*$' },
		action: { type: 'string', enum: ['list', 'pending', 'warn', 'mute', 'freeze', 'revoke', 'uphold', 'accept'] },
		userId: { type: 'string', format: 'misskey:id' },
		hours: { type: 'integer', minimum: 1, maximum: 168 },
		requestId: { type: 'string', pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' },
	},
	required: ['action'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) db: DataSource,
		@Inject(DI.config) config: Config,
		roles: RoleService,
		ids: IdService,
		notifications: NotificationService,
		email: EmailService,
		reports: AbuseReportService,
		logs: ModerationLogService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if (ps.action === 'pending') return history(db.manager, null, me.id, ps.untilId);
			const userId = ps.userId;
			const conflict = () => new ApiError(meta.errors.conflict);
			if (!userId || userId === me.id) throw conflict();
			if (ps.action === 'list') return history(db.manager, userId, me.id, ps.untilId, await roles.isAdministrator(me));
			const reason = ps.reason?.trim();
			if (!reason) throw conflict();

			if (ps.reportId && (!['warn', 'mute', 'freeze'].includes(ps.action) || !ps.resolutionReason?.trim())) throw conflict();
			let resolved: MiAbuseUserReport | null = null;
			let changed = false;
			const result = await db.transaction(async manager => {
				const user = await manager.findOne(MiUser, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
				if (!user || user.host || user.isDeleted) throw conflict();
				const now = new Date();
				if (ps.action === 'warn' || ps.action === 'mute' || ps.action === 'freeze') {
					await moderationTarget(user, me.id, roles);
					if (user.isSuspended || !ps.requestId || (ps.action !== 'warn' && ![1, 24, 72, 168].includes(ps.hours ?? 0))) throw conflict();
					const previous = await manager.findOneBy(MiDiscipline, { requestId: ps.requestId });
					if (previous) {
						if (ps.reportId && !await manager.existsBy(MiAbuseUserReport, {
							id: ps.reportId, assigneeId: me.id, resolutionReason: ps.resolutionReason!.trim(),
						})) throw conflict();
						if (previous.reportId !== (ps.reportId ?? null) || previous.userId !== userId || previous.actorId !== me.id || previous.kind !== ps.action || previous.reason !== reason || (previous.expiresAt && previous.expiresAt.getTime() - previous.createdAt.getTime() !== ps.hours! * 3600000)) throw conflict();
						return history(manager, userId, me.id, undefined, await roles.isAdministrator(me));
					}
					if (ps.action !== 'warn' && await restricted(manager, userId, 'publish')) throw conflict();
					if (ps.reportId) {
						const report = await manager.findOneBy(MiAbuseUserReport, { id: ps.reportId, targetUserId: userId, resolved: false });
						if (!report) throw conflict();
						resolved = await reports.resolveInTransaction(manager, report, { resolvedAs: 'accept', reason: ps.resolutionReason }, me);
						if (!resolved) throw conflict();
					}
					changed = true;
					const recordId = ids.gen();
					const expiresAt = ps.action === 'warn' ? null : new Date(now.getTime() + ps.hours! * 3600000);
					const reportId = ps.reportId ?? null;
					await manager.insert(MiDiscipline, {
						id: recordId, userId, actorId: me.id, kind: ps.action, reason, createdAt: now, requestId: ps.requestId,
						expiresAt, reportId,
					});
					await logs.log(me, 'discipline', {
						recordId, reportId, userId, action: 'issue', kind: ps.action, expiresAt: expiresAt?.toISOString() ?? null,
					}, manager);
				} else {
					if (!ps.recordId || ps.action === 'list' || ps.action === 'pending') throw conflict();
					const record = await manager.findOne(MiDiscipline, {
						where: { id: ps.recordId, userId }, lock: { mode: 'pessimistic_write' },
					});
					if (!record || record.revokedAt) throw conflict();
					if (ps.action === 'revoke') {
						if (record.actorId !== me.id && !await roles.isAdministrator(me)) throw conflict();
						record.withdrawal = reason;
					} else {
						if (record.actorId === me.id || !record.appealedAt || record.reviewedAt) throw conflict();
						record.decision = ps.action;
						record.reviewedAt = now;
						record.reviewerId = me.id;
						record.reply = reason;
					}
					if (ps.action !== 'uphold') {
						record.revokedAt = now;
						record.revokedBy = me.id;
					}
					changed = true;
					await manager.save(record);
					await logs.log(me, 'discipline', {
						recordId: record.id, reportId: record.reportId, userId, action: ps.action, kind: record.kind,
						expiresAt: record.expiresAt?.toISOString() ?? null,
					}, manager);
				}
				return history(manager, userId, me.id, undefined, await roles.isAdministrator(me));
			});
			if (changed) {
				const lang = await email.preferredLanguage(userId).catch(() => null);
				const title = lang?.startsWith('en') ? 'Account status and appeals' : lang?.startsWith('ja') ? 'アカウントの状態と異議申し立て'
					: lang === 'zh-TW' ? '帳號狀態與申訴' : '账号状态与申诉';
				notifications.createNotification(userId, 'app', {
					appAccessTokenId: null, customHeader: title, customBody: config.url + '/my/discipline', customIcon: null,
				});
			}
			if (resolved) await reports.notifyResolution(resolved);
			return result;
		});
	}
}
