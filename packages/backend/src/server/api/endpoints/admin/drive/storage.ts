/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import type { DriveFilesRepository, MiMeta } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { S3Service } from '@/core/S3Service.js';
import { measureObjects } from '@/misc/media-storage.js';
import { ApiError } from '@/server/api/error.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

const text = { type: 'string', nullable: false, optional: false } as const;
const count = { type: 'number', nullable: false, optional: false } as const;
const records = {
	type: 'array', nullable: false, optional: false,
	items: { type: 'object', properties: { id: text, time: text, amount: count }, required: ['id', 'time', 'amount'] },
} as const;

export const meta = {
	tags: ['admin', 'drive'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'write:admin:drive',
	errors: {
		notPending: { code: 'NOT_PENDING', message: 'This file is no longer pending cleanup.', id: 'ccccef54-3dda-4aa2-89fd-6678e94d0c53' },
	},
	limit: { duration: 60000, max: 25 },
	res: {
		type: 'object', nullable: false, optional: false,
		properties: {
			mode: text, failed: { type: 'boolean', nullable: false, optional: false },
			snapshot: { type: 'object', nullable: true, optional: false, properties: { bytes: count, objects: count, measured: text }, required: ['bytes', 'objects', 'measured'] },
			logical: count, retained: count, pendingCount: count, pending: records, queued: records, history: records,
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { refresh: { type: 'boolean', default: false }, keepId: { type: 'string', format: 'misskey:id' } },
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.driveFilesRepository) files: DriveFilesRepository,
		@Inject(DI.meta) settings: MiMeta,
		s3: S3Service,
	) {
		let snapshot: Awaited<ReturnType<typeof measureObjects>> | null = null;
		let identity = '';
		let measuring: ReturnType<typeof measureObjects> | null = null;
		super(meta, paramDef, async ps => {
			const db = files.manager;
			if (ps.keepId) {
				const kept = await db.query(`WITH kept AS (UPDATE drive_file SET "mediaCleanupAt" = NULL, "mediaStorage" = NULL
					WHERE id = $1 AND "mediaCleanupAt" < '9999-01-01Z' RETURNING id) SELECT id FROM kept`, [ps.keepId]);
				if (!kept.length) throw new ApiError(meta.errors.notPending);
			}
			const mode = !settings.useObjectStorage ? 'local' : settings.objectStorageEndpoint?.endsWith('.r2.cloudflarestorage.com') ? 'R2' : 'S3';
			const key = JSON.stringify([mode, settings.objectStorageEndpoint, settings.objectStorageBucket, settings.objectStorageRegion]);
			if (identity !== key) {
				identity = key;
				snapshot = null;
				measuring = null;
			}
			let failed = false;
			if (mode !== 'local' && (ps.refresh || !snapshot || Date.now() - Date.parse(snapshot.measured) > 900000)) {
				try {
					measuring ??= (async () => {
						const Bucket = settings.objectStorageBucket;
						if (!Bucket) throw new Error('Missing bucket');
						const client = s3.getS3Client(settings);
						const abortSignal = AbortSignal.timeout(20000);
						// The S3 client uses the shared HTTP agent.
						return measureObjects(ContinuationToken => client.send(new ListObjectsV2Command({ Bucket, ContinuationToken, MaxKeys: 1000 }), { abortSignal }));
					})();
					const result = await measuring;
					if (key === identity) snapshot = result;
				} catch {
					failed = true;
				} finally {
					if (key === identity) measuring = null;
				}
			}
			const [totals] = await db.query(`SELECT coalesce(sum(size),0)::float8 AS logical,
				count(*) FILTER (WHERE "mediaCleanupAt" IS NULL)::int AS retained,
				count(*) FILTER (WHERE "mediaCleanupAt" < '9999-01-01Z')::int AS "pendingCount"
				FROM drive_file WHERE NOT "isLink"`);
			type Row = { id: string; time: Date; amount: number };
			const rows = async (query: string) => (await db.query(query) as Row[]).map(row => ({ ...row, time: row.time.toISOString() }));
			const pending = await rows(`SELECT id, "mediaCleanupAt" AS time, size AS amount FROM drive_file WHERE "mediaCleanupAt" < '9999-01-01Z' ORDER BY time LIMIT 50`);
			const queued = await rows('SELECT id, retry_at AS time, cardinality(keys) AS amount FROM media_cleanup_job ORDER BY time LIMIT 50');
			const history = await rows('SELECT id, completed AS time, objects AS amount FROM media_cleanup_history ORDER BY time DESC LIMIT 50');
			return { ...totals, pending, queued, history, mode, failed, snapshot };
		});
	}
}
