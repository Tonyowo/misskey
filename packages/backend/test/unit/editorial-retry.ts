/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { Queue, Worker } from 'bullmq';
import { expect, test, vi } from 'vitest';
import { baseQueueOptions, baseWorkerOptions, QUEUE } from '@/queue/const.js';
import { loadConfig } from '@/config.js';
import { PublishingCooldown } from '@/core/NoteCreateService.js';
import { PostScheduledNoteProcessorService } from '@/queue/processors/PostScheduledNoteProcessorService.js';

function setup() {
	const draft = { id: 'one', revision: 1, user: { isSuspended: false }, scheduledAt: new Date(), isActuallyScheduled: true, text: 'original' };
	const query = { where: vi.fn().mockReturnThis(), andWhere: vi.fn().mockReturnThis(), getExists: async () => false };
	const remove = vi.fn().mockResolvedValue({});
	const publish = vi.fn().mockResolvedValue({ id: 'published' });
	const notify = vi.fn();
	const processor = new PostScheduledNoteProcessorService(
		{ findOne: async () => draft, delete: remove, manager: { createQueryBuilder: () => query } } as never,
		{ fetchAndCreate: publish } as never,
		{ createNotification: notify } as never,
		{ logger: { createSubLogger: () => ({}) } } as never,
	);
	return { draft, processor, publish, notify, remove };
}

test('a scheduled post survives two cooldowns and worker restart with one completion', async () => {
	const { processor, publish, notify, remove } = setup();
	const name = randomUUID();
	const config = loadConfig();
	const queue = new Queue(name, baseQueueOptions(config, QUEUE.POST_SCHEDULED_NOTE));
	const start = () => new Worker(name, job => processor.process(job), baseWorkerOptions(config, QUEUE.POST_SCHEDULED_NOTE));
	let worker = start();
	try {
		publish.mockRejectedValueOnce(new PublishingCooldown(Date.now())).mockRejectedValueOnce(new PublishingCooldown(Date.now()));
		const job = await queue.add('post', { noteDraftId: 'one' });
		await vi.waitFor(async () => expect(await job.getState()).toBe('delayed'), { timeout: 3000 });
		await worker.close();
		expect(notify).not.toHaveBeenCalled();
		expect(remove).not.toHaveBeenCalled();
		expect((await queue.getJob(job.id!))?.data.revision).toBe(1);
		worker = start();
		await vi.waitFor(async () => expect(await job.getState()).toBe('completed'), { timeout: 6000 });
		expect(publish).toHaveBeenCalledTimes(3);
		for (const args of publish.mock.calls) expect(args[1].text).toBe('original');
		expect(notify).toHaveBeenCalledTimes(1);
		expect(notify.mock.calls[0][1]).toBe('scheduledNotePosted');
		expect(remove).toHaveBeenCalledTimes(1);
	} finally {
		await worker.close();
		await queue.obliterate({ force: true });
		await queue.close();
	}
}, 12000);

test('a delayed job respects edits, cancellation and suspension', async () => {
	const { processor, draft, publish, notify } = setup();
	const run = () => processor.process({ data: { noteDraftId: draft.id, revision: 1 } } as never);
	draft.isActuallyScheduled = false;
	await run();
	draft.isActuallyScheduled = true;
	draft.revision++;
	await run();
	expect(notify).not.toHaveBeenCalled();
	draft.revision--;
	draft.user.isSuspended = true;
	await run();
	expect(notify.mock.calls[0][1]).toBe('scheduledNotePostFailed');
	expect(publish).not.toHaveBeenCalled();
});
