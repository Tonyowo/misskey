/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import cluster from 'node:cluster';
import { NestFactory } from '@nestjs/core';
import { init } from 'slacc';
import { NestLogger } from '@/NestLogger.js';
import { envOption } from '@/env.js';
import type { Config } from '@/config.js';
import { isShutdownInProgress } from './shutdown-handler.js';
import { readyRef } from './ready.js';

const drains: (() => Promise<void>)[] = [];

export async function drainServices() {
	readyRef.value = false;
	const tasks = drains.map(drain => drain());
	for (const worker of Object.values(cluster.workers ?? {})) {
		if (!worker || worker.isDead()) continue;
		tasks.push(new Promise<void>(resolve => {
			worker.once('exit', () => resolve());
			worker.process.kill('SIGTERM');
		}));
	}
	const results = await Promise.allSettled(tasks);
	if (results.some(result => result.status === 'rejected')) throw new Error('Service drain failed');
}

let slaccInitialized = false;

export function initExtraThreadPool(config: Config) {
	if (slaccInitialized) return;

	const threadPoolSize = Math.max(config.threadPoolSize ?? 1, 1);

	init(threadPoolSize);

	slaccInitialized = true;
}

export async function server() {
	const { MainModule } = await import('../MainModule.js');
	const { ServerService } = await import('../server/ServerService.js');

	const app = await NestFactory.createApplicationContext(MainModule, {
		logger: new NestLogger(),
	});

	const serverService = app.get(ServerService);
	await serverService.launch();
	drains.push(() => serverService.dispose());

	if (process.env.NODE_ENV !== 'test' && !envOption.noDaemons) {
		const { ChartManagementService } = await import('../core/chart/ChartManagementService.js');
		const { QueueStatsService } = await import('../daemons/QueueStatsService.js');
		const { ServerStatsService } = await import('../daemons/ServerStatsService.js');

		app.get(ChartManagementService).start();
		app.get(QueueStatsService).start();
		app.get(ServerStatsService).start();
	}

	return app;
}

export async function jobQueue() {
	const { QueueProcessorModule } = await import('../queue/QueueProcessorModule.js');
	const { QueueProcessorService } = await import('../queue/QueueProcessorService.js');
	const { ChartManagementService } = await import('../core/chart/ChartManagementService.js');

	const jobQueue = await NestFactory.createApplicationContext(QueueProcessorModule, {
		logger: new NestLogger(),
	});

	const processor = jobQueue.get(QueueProcessorService);
	drains.push(() => processor.stop());
	void processor.start().catch(() => {
		if (!isShutdownInProgress()) {
			console.error('Queue processor stopped unexpectedly. Restarting process.');
			process.exit(1);
		}
	});
	await processor.waitUntilReady();
	if (!envOption.noDaemons) {
		jobQueue.get(ChartManagementService).start();
	}

	return jobQueue;
}
