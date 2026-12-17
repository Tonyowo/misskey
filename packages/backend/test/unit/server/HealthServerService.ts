/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import Fastify from 'fastify';
import { afterEach, expect, test, vi } from 'vitest';
import { readyRef } from '@/boot/ready.js';
import { HealthServerService } from '@/server/HealthServerService.js';

const app = Fastify();
const redis = { status: 'ready', ping: vi.fn().mockResolvedValue('PONG') };
const queue = { getWaitingCount: vi.fn().mockResolvedValue(0) };
const db = { query: vi.fn().mockResolvedValue([]) };
const service = new HealthServerService(...[redis, redis, redis, redis, redis, queue, db, null] as unknown as ConstructorParameters<typeof HealthServerService>);
app.register(service.createServer);
const probe = () => app.inject({ method: 'GET', url: '/' });

afterEach(() => {
	vi.useRealTimers();
	readyRef.value = false;
	redis.status = 'ready';
	vi.clearAllMocks();
});

test('rejects startup, disconnected, failed queue and database states, then recovers', async () => {
	expect((await probe()).statusCode).toBe(503);
	readyRef.value = true;
	redis.status = 'reconnecting';
	expect((await probe()).statusCode).toBe(503);
	expect(db.query).not.toHaveBeenCalled();
	redis.status = 'ready';
	queue.getWaitingCount.mockRejectedValueOnce(new Error('private details'));
	const result = await probe();
	expect(result.statusCode).toBe(503);
	expect(result.body).toBe('');
	db.query.mockRejectedValueOnce(new Error());
	expect((await probe()).statusCode).toBe(503);
	const healthy = await probe();
	expect(healthy.statusCode).toBe(200);
	expect(healthy.headers['cache-control']).toBe('no-store');
});

test('shares pending probes and responds before the container timeout', async () => {
	readyRef.value = true;
	await app.ready();
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const stalled = Promise.withResolvers<number>();
	queue.getWaitingCount.mockReturnValueOnce(stalled.promise);
	const requests = Promise.all([probe(), probe()]);
	await new Promise<void>(resolve => setImmediate(resolve));
	await vi.advanceTimersByTimeAsync(2501);
	expect((await requests).map(r => r.statusCode)).toEqual([503, 503]);
	expect(queue.getWaitingCount).toHaveBeenCalledTimes(1);
	stalled.resolve(0);
	await new Promise<void>(resolve => setImmediate(resolve));
	expect((await probe()).statusCode).toBe(200);
});
