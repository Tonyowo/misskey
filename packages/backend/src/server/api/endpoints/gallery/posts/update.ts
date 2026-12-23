/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { DriveFilesRepository, GalleryPostsRepository } from '@/models/_.js';
import type { MiDriveFile } from '@/models/DriveFile.js';
import { GalleryPostEntityService } from '@/core/entities/GalleryPostEntityService.js';
import { ApiError } from '@/server/api/error.js';
import { creationSchema, invalidCreation } from '../creation.js';
import { DI } from '@/di-symbols.js';

export const meta = {
	tags: ['gallery'],

	requireCredential: true,

	prohibitMoved: true,

	kind: 'write:gallery',

	limit: {
		duration: ms('1hour'),
		max: 300,
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		ref: 'GalleryPost',
	},

	errors: {
		invalidCreation,
		noSuchPost: {
			message: 'No such gallery post.',
			code: 'NO_SUCH_POST',
			id: '6177552a-783b-4293-9ba6-a16db667c746',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		postId: { type: 'string', format: 'misskey:id' },
		title: { type: 'string', minLength: 1, maxLength: 256, pattern: '\\S' },
		creation: creationSchema,
		description: { type: 'string', nullable: true, maxLength: 2048 },
		fileIds: { type: 'array', uniqueItems: true, minItems: 1, maxItems: 32, items: {
			type: 'string', format: 'misskey:id',
		} },
		isSensitive: { type: 'boolean' },
	},
	required: ['postId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.galleryPostsRepository)
		private galleryPostsRepository: GalleryPostsRepository,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		private galleryPostEntityService: GalleryPostEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if (ps.creation && ((ps.creation.rights === 'repost' && !ps.creation.credit.trim()) ||
				(ps.creation.seriesOrder && !ps.creation.series.trim()) ||
				(ps.creation.character && !ps.creation.work.trim()))) throw new ApiError(meta.errors.invalidCreation);

			let files: Array<MiDriveFile> | undefined;

			if (ps.fileIds) {
				files = (await Promise.all(ps.fileIds.map(fileId =>
					this.driveFilesRepository.findOneBy({
						id: fileId,
						userId: me.id,
					}),
				))).filter(x => x != null);

				if (files.length !== ps.fileIds.length) {
					throw new ApiError(meta.errors.invalidCreation);
				}
			}

			const post = await this.galleryPostsRepository.manager.transaction(async manager => {
				const repository = manager.getRepository(this.galleryPostsRepository.target);
				const where = { id: ps.postId, userId: me.id };
				const current = await repository.findOne({ where, lock: { mode: 'pessimistic_write' } });
				if (!current) throw new ApiError(meta.errors.noSuchPost);
				if (ps.creation?.coverId && !(ps.fileIds ?? current.fileIds).includes(ps.creation.coverId)) throw new ApiError(meta.errors.invalidCreation);

				const creation = ps.creation ?? current.creation;
				if (creation?.coverId && ps.fileIds && !ps.fileIds.includes(creation.coverId)) delete creation.coverId;
				await repository.update(where, {
					updatedAt: new Date(),
					title: ps.title,
					creation,
					description: ps.description,
					isSensitive: ps.isSensitive,
					fileIds: files?.map(file => file.id),
				});
				return repository.findOneByOrFail(where);
			});

			return await this.galleryPostEntityService.pack(post, me);
		});
	}
}
