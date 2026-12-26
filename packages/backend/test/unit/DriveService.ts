/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, beforeAll, beforeEach, describe, test, expect, vi } from 'vitest';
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

describe('Drive upload limits', () => {
	const mb = 1024 * 1024;

	function upload(host: string | null, size = mb, mime = 'image/jpeg', usage = 2 * mb) {
		const user = { id: 'u', host };
		const calcDriveUsageOf = vi.fn(async () => usage);
		const expireOldFile = vi.fn();
		const save = vi.fn(async (file: unknown) => file);
		const service: DriveService = Object.assign(Object.create(DriveService.prototype), {
			meta: { sensitiveMediaDetection: 'none' },
			registerLogger: { info: vi.fn(), debug: vi.fn(), succ: vi.fn() },
			roleService: {
				isModerator: async () => false,
				isAdministrator: async () => false,
				getUserPolicies: async () => ({ driveCapacityMb: 2, maxFileSizeMb: 1, uploadableFileTypes: ['image/*'] }),
			},
			fileInfoService: { getFileInfo: async () => ({ size, type: { mime, ext: 'jpg' } }) },
			driveFileEntityService: { calcDriveUsageOf, pack: vi.fn().mockResolvedValue({}) },
			userEntityService: { isLocalUser: () => host == null, isRemoteUser: () => host != null },
			usersRepository: { findOneByOrFail: async () => user },
			userProfilesRepository: { findOneBy: async () => ({ alwaysMarkNsfw: false }) },
			utilityService: { isMediaSilencedHost: () => false },
			idService: { gen: () => 'file' },
			globalEventService: { publishMainStream: vi.fn(), publishDriveStream: vi.fn() },
			driveChart: { update: vi.fn() },
			perUserDriveChart: { update: vi.fn() },
		});
		Object.defineProperties(service, { save: { value: save }, expireOldFile: { value: expireOldFile } });
		return { result: service.addFile({ user, path: 'fixture', force: true, mediaOnly: host == null }), user, calcDriveUsageOf, expireOldFile, save };
	}

	test('local uploads at the per-file limit never sum or evict existing files', async () => {
		const { result, calcDriveUsageOf, expireOldFile, save } = upload(null);
		await expect(result).resolves.toMatchObject({ userId: 'u', userHost: null });
		expect(save).toHaveBeenCalledOnce();
		expect(calcDriveUsageOf).not.toHaveBeenCalled();
		expect(expireOldFile).not.toHaveBeenCalled();
	});

	test.each([
		[mb + 1, 'image/jpeg', 'f9e4e5f3-4df4-40b5-b400-f236945f7073'],
		[mb, 'video/mp4', 'bd71c601-f9b0-4808-9137-a330647ced9b'],
		[mb, 'text/plain', 'bd71c601-f9b0-4808-9137-a330647ced9b'],
	] as const)('rejects a local upload of %i bytes with type %s', async (size, mime, id) => {
		const { result, save } = upload(null, size, mime);
		await expect(result).rejects.toMatchObject({ id });
		expect(save).not.toHaveBeenCalled();
	});

	test.each([mb, mb + 1])('federated uploads only expire cached files when over capacity with %i bytes used', async usage => {
		const { result, user, calcDriveUsageOf, expireOldFile } = upload('remote.example', mb, 'image/jpeg', usage);
		await expect(result).resolves.toMatchObject({ userHost: user.host });
		expect(calcDriveUsageOf).toHaveBeenCalledExactlyOnceWith(user);
		if (usage > mb) expect(expireOldFile).toHaveBeenCalledExactlyOnceWith(user, mb);
		else expect(expireOldFile).not.toHaveBeenCalled();
	});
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
