/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { EntityManager } from 'typeorm';
import { MiDiscipline } from '@/models/Discipline.js';

export const disciplineResponse = {
	type: 'array', optional: false, nullable: false,
	items: {
		type: 'object', optional: false, nullable: false,
		properties: {
			id: { type: 'string', optional: false, nullable: false },
			reportId: { type: 'string', optional: true, nullable: true },
			canRevoke: { type: 'boolean', optional: false, nullable: false },
			canReview: { type: 'boolean', optional: false, nullable: false },
			active: { type: 'boolean', optional: false, nullable: false },
			userId: { type: 'string', optional: false, nullable: false },
			kind: { type: 'string', optional: false, nullable: false },
			reason: { type: 'string', optional: false, nullable: false },
			createdAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
			expiresAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
			appeal: { type: 'string', optional: false, nullable: true },
			appealedAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
			decision: { type: 'string', optional: false, nullable: true },
			reply: { type: 'string', optional: false, nullable: true },
			reviewedAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
			revokedAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
			withdrawal: { type: 'string', optional: false, nullable: true },
		},
	},
} as const;

export async function history(manager: EntityManager, userId: string | null, actorId?: string, untilId?: string, admin = false) {
	const query = manager.createQueryBuilder(MiDiscipline, 'd');
	if (userId) {
		query.where('d.userId = :userId', { userId });
	} else {
		query.where('d.appealedAt IS NOT NULL AND d.reviewedAt IS NULL AND d.revokedAt IS NULL')
			.andWhere('d.userId <> :actorId AND d.actorId <> :actorId', { actorId });
	}
	if (untilId) query.andWhere('d.id < :untilId', { untilId });
	const rows = await query.orderBy('d.id', 'DESC').take(20).getMany();
	return rows.map(d => ({
		...(actorId ? { reportId: d.reportId } : {}),
		id: d.id, userId: d.userId, kind: d.kind, reason: d.reason, createdAt: d.createdAt.toISOString(),
		canRevoke: !!userId && (admin || actorId === d.actorId) && !d.revokedAt,
		canReview: !!actorId && actorId !== d.actorId && actorId !== d.userId && !!d.appealedAt && !d.reviewedAt && !d.revokedAt,
		active: !d.revokedAt && !!d.expiresAt && d.expiresAt.getTime() > Date.now(),
		expiresAt: d.expiresAt?.toISOString() ?? null, appeal: d.appeal, appealedAt: d.appealedAt?.toISOString() ?? null,
		decision: d.decision, reply: d.reply, reviewedAt: d.reviewedAt?.toISOString() ?? null,
		revokedAt: d.revokedAt?.toISOString() ?? null, withdrawal: d.withdrawal,
	}));
}
