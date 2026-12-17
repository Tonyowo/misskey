/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, beforeAll, beforeEach, describe, test, expect } from 'vitest';
import { randomUUID, createHash } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type { MiMeta } from '@/models/Meta.js';
import { DI } from '@/di-symbols.js';
import { measureObjects } from '@/misc/media-storage.js';
import { Test } from '@nestjs/testing';
import {
	DeleteObjectCommand,
	DeleteObjectCommandOutput,
	InvalidObjectState,
	NoSuchKey,
	S3Client,
} from '@aws-sdk/client-s3';
import { mockClient } from 'aws-sdk-client-mock';
import { GlobalModule } from '@/GlobalModule.js';
import { imageBounds } from '@/misc/image-bounds.js';
import { DriveService } from '@/core/DriveService.js';
import { CoreModule } from '@/core/CoreModule.js';
import type { TestingModule } from '@nestjs/testing';

test('tall public images retain readable width without increasing the pixel budget', () => {
	expect(imageBounds(800, 1599)).toEqual([2048, 2048]);
	expect(imageBounds(800, 1200, true)).toEqual([498, 422]);
	for (const ratio of [2, 5, 10, 100]) {
		const [w, h] = imageBounds(800, 800 * ratio);
		expect(w * h).toBeLessThanOrEqual(2048 * 2048);
		expect(h).toBeLessThanOrEqual(8192);
		expect(Math.min(w, h / ratio)).toBeGreaterThan(2048 / ratio);
		const [tw, th] = imageBounds(800, 800 * ratio, true);
		expect(tw * th).toBeLessThanOrEqual(498 * 422);
		expect(th).toBeLessThanOrEqual(2048);
	}
});

test('rejects cyclic, incomplete and overflowing object inventories', async () => {
	await expect(measureObjects(async token => ({
		$metadata: {}, IsTruncated: true, NextContinuationToken: token === 'A' ? 'B' : 'A',
	}))).rejects.toThrow('Incomplete object inventory');
	await expect(measureObjects(async () => ({
		$metadata: {}, IsTruncated: false, KeyCount: 2, Contents: [{ Size: 1 }],
	}))).rejects.toThrow('Incomplete object page');
	await expect(measureObjects(async () => ({
		$metadata: {}, IsTruncated: false, Contents: [{ Size: Number.MAX_SAFE_INTEGER }, { Size: 1 }],
	}))).rejects.toThrow('safe integer');
});

describe('DriveService', () => {
	let app: TestingModule;
	let driveService: DriveService;
	const s3Mock = mockClient(S3Client);

	beforeAll(async () => {
		app = await Test.createTestingModule({
			imports: [GlobalModule, CoreModule],
			providers: [DriveService],
		}).compile();
		app.enableShutdownHooks();
		driveService = app.get<DriveService>(DriveService);
	});

	beforeEach(async () => {
		s3Mock.reset();
	});

	afterAll(async () => {
		await app.close();
	});

	describe('Object storage', () => {
		test('partial R2 cleanup stays queued, respects bucket changes and records success only once', async () => {
			const db = app.get<DataSource>(DI.db);
			const { MediaCleanup1797429908551 } = await import('../../migration/1797429908551-MediaCleanup.js');
			const { MediaHistory1797431622903 } = await import('../../migration/1797431622903-MediaHistory.js');
			await new MediaCleanup1797429908551().installTriggers(db);
			await new MediaHistory1797431622903().up(db);
			const { MediaScan1797501181098 } = await import('../../migration/1797501181098-MediaScan.js');
			await new MediaScan1797501181098().up(db);
			const meta = app.get<MiMeta>(DI.meta);
			const original = { ...meta };
			const endpoint = 'example.r2.cloudflarestorage.com';
			const storage = createHash('sha256').update(JSON.stringify([endpoint, 'test', 'auto', null, null])).digest('hex');
			const keys = ['posts/' + randomUUID() + '.jpg', 'posts/thumbnail-' + randomUUID() + '.webp'];
			const id = 'cleanup95';
			try {
				Object.assign(meta, { useObjectStorage: true, objectStorageEndpoint: endpoint, objectStorageBucket: 'test', objectStorageRegion: 'auto', objectStorageBaseUrl: null, objectStoragePort: null });
				await db.query('INSERT INTO media_cleanup_job(id, storage, keys) VALUES ($1, $2, $3)', [id, storage, keys]);
				s3Mock.on(DeleteObjectCommand).resolvesOnce({}).rejectsOnce(new Error('temporary outage')).resolves({});
				await driveService.cleanupPostMedia();
				expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(2);
				expect(await db.query('SELECT id FROM media_cleanup_history')).toEqual([]);
				expect(await db.query('SELECT id FROM media_cleanup_job')).toEqual([{ id }]);
				await db.query('UPDATE media_cleanup_job SET retry_at = now()');
				meta.objectStorageBucket = 'different';
				await driveService.cleanupPostMedia();
				expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(2);
				meta.objectStorageBucket = 'test';
				await driveService.cleanupPostMedia();
				await driveService.cleanupPostMedia();
				expect(s3Mock.commandCalls(DeleteObjectCommand).map(call => call.args[0].input.Key)).toEqual([...keys, ...keys]);
				expect(await db.query('SELECT id FROM media_cleanup_job')).toEqual([]);
				expect(await db.query('SELECT id, objects FROM media_cleanup_history')).toEqual([{ id, objects: 2 }]);
				const mixed = [keys[0], keys[1].replace('posts/', 'assets/')];
				await db.query('INSERT INTO media_cleanup_job(id, storage, keys) VALUES ($1, $2, $3)', [id, storage, mixed]);
				await driveService.cleanupPostMedia();
				expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(4);
				expect(await db.query('SELECT keys FROM media_cleanup_job')).toEqual([{ keys: mixed }]);
			} finally {
				Object.assign(meta, original);
			}
		});

		test('delete a file', async () => {
			s3Mock.on(DeleteObjectCommand)
				.resolves({} as DeleteObjectCommandOutput);

			await driveService.deleteObjectStorageFile('peace of the world');
		});

		test('delete a file then unexpected error', async () => {
			s3Mock.on(DeleteObjectCommand)
				.rejects(new InvalidObjectState({ $metadata: {}, message: '' }));

			await expect(driveService.deleteObjectStorageFile('unexpected')).rejects.toThrow(Error);
		});

		test('delete a file with no valid key', async () => {
			// Some S3 implementations returns 404 Not Found on deleting with a non-existent key
			s3Mock.on(DeleteObjectCommand)
				.rejects(new NoSuchKey({ $metadata: {}, message: 'allowed error.' }));

			await driveService.deleteObjectStorageFile('lol no way');
		});
	});
});
