/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { RoleService } from '@/core/RoleService.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { inspectLegacyMedia } from '@/misc/media-cleanup.js';
import type { DriveFilesRepository } from '@/models/_.js';

export const meta = {
	tags: ['admin', 'drive'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'read:admin:drive',
	limit: { duration: 60000, max: 12 },
	res: {
		type: 'object', nullable: false, optional: false,
		properties: {
			next: { type: 'string', nullable: true, optional: false },
			rows: {
				type: 'array', nullable: false, optional: false,
				items: {
					type: 'object',
					properties: {
						id: { type: 'string' }, size: { type: 'number' }, type: { type: 'string' }, referenced: { type: 'boolean' },
					},
					required: ['id', 'size', 'type', 'referenced'],
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { untilId: { type: 'string', format: 'misskey:id' } },
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.driveFilesRepository) files: DriveFilesRepository, roles: RoleService) {
		super(meta, paramDef, async ps => inspectLegacyMedia(files.manager, ps.untilId, id => roles.isModerator({ id })));
	}
}
