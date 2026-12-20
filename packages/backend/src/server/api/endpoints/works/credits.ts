/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { DI } from '@/di-symbols.js';
import { WorkSyncService } from '@/core/WorkSyncService.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { workDetails } from '@/misc/work-details.js';
import { creditSources } from '@/misc/work-relations.js';
import type { Credit } from '@/misc/work-relations.js';
import { loadWorkCredits } from '@/misc/work-full-credits.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const creditSchema = {
	type: 'object', optional: false, nullable: false,
	properties: { key: text, name: text, image: text, job: text, character: text },
} as const;
const creditGroupSchema = {
	type: 'array', optional: false, nullable: false, items: text,
} as const;
const creditGroups = ['creative', 'voice', 'production', 'music', 'other'] as const;
type CreditGroup = typeof creditGroups[number];

export const meta = {
	tags: ['works'],
	requireCredential: false,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			items: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						key: text, name: text, image: text,
						jobs: { type: 'array', optional: false, nullable: false, items: text },
						credits: { type: 'array', optional: false, nullable: false, items: creditSchema },
					},
				},
			},
			total: { type: 'integer', optional: false, nullable: false },
			jobs: { type: 'array', optional: false, nullable: false, items: text },
			jobGroups: {
				type: 'object', optional: false, nullable: false,
				properties: Object.fromEntries(creditGroups.map(group => [group, creditGroupSchema])),
			},
			refreshPending: { type: 'boolean', optional: false, nullable: false },
		},
	},
	errors: {
		noSuchWork: {
			message: 'No such work.',
			code: 'NO_SUCH_WORK',
			id: '398ffedc-6988-43a4-b5f6-b95c41fd12c9',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' },
		job: { type: 'string', maxLength: 40, pattern: '^[^\\u0000]+$' },
		group: { type: 'string', enum: creditGroups },
		query: { type: 'string', maxLength: 80, pattern: '^[^\\u0000]+$' },
		offset: { type: 'integer', minimum: 0, maximum: 5000, default: 0 },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 60 },
	},
	required: ['workId'],
} as const;

type PersonCredits = {
	key: string; name: string; image: string; jobs: string[]; credits: Credit[];
};

const stableJobs = new Map<string, Exclude<CreditGroup, 'other'>>([
	...['director', 'writer', 'original', 'characterDesign', 'seriesComposition', 'artDirector',
		'chiefAnimationDirector', 'animationDirector', 'storyboard', 'episodeDirector', 'keyAnimation',
		'author', 'art', 'illustrator', 'playwright', 'design'].map(job => [job, 'creative'] as const),
	...['voice', 'actor'].map(job => [job, 'voice'] as const),
	...['producer', 'soundDirector', 'colorDesign', 'photographyDirector', 'editing'].map(job => [job, 'production'] as const),
	...['music', 'themeSong'].map(job => [job, 'music'] as const),
]);

function creditGroup(job: string): Exclude<CreditGroup, 'other'> | undefined {
	const stable = stableJobs.get(job);
	if (stable) return stable;
	if (/(?:音乐|音楽|主题歌|主題歌|插入歌|插曲|片头曲|片尾曲|作词|作詞|作曲|编曲|編曲|演唱|演奏|歌唱)/u.test(job)) return 'music';
	if (/(?:配音|声优|聲優|演员|演員|出演者)/u.test(job)) return 'voice';
	if (/(?:导演|導演|監督|脚本|劇本|编剧|編劇|原作|原著|作者|著者|人物设定|人物設定|角色设计|角色設計|シリーズ構成|系列构成|系列構成|キャラクターデザイン|作画|作畫|总作画|總作畫|原画|原畫|分镜|分鏡|絵コンテ|演出|构图|構圖|设定|設定|概念艺术|概念藝術|背景美术|背景美術|视觉|視覺)/u.test(job)) return 'creative';
	if (/(?:制作|製作|制片|製片|プロデューサー|企画|規劃|摄影|攝影|撮影|色彩|上色|动画检查|動畫檢查|音效|录音|錄音|音响|音響|剪辑|剪輯|編集|背景|道具|CG|3DCG|2D|制作进行|製作進行|协力|協力)/u.test(job)) return 'production';
	return;
}

function buildJobGroups(jobs: string[]): Record<CreditGroup, string[]> {
	const groups: Record<CreditGroup, string[]> = { creative: [], voice: [], production: [], music: [], other: [] };
	for (const job of jobs) groups[creditGroup(job) ?? 'other'].push(job);
	return groups;
}

function belongsToGroup(job: string, group: CreditGroup) {
	return (creditGroup(job) ?? 'other') === group;
}

function normalize(value: string) {
	return value.normalize('NFKC').trim().toLowerCase();
}

function groupCredits(credits: Credit[]): PersonCredits[] {
	const people = new Map<string, PersonCredits>();
	for (const credit of credits) {
		let person = people.get(credit.key);
		if (!person) {
			person = { key: credit.key, name: credit.name, image: credit.image, jobs: [], credits: [] };
			people.set(credit.key, person);
		}
		if (!person.name) person.name = credit.name;
		if (!person.image) person.image = credit.image;
		if (!person.jobs.includes(credit.job)) person.jobs.push(credit.job);
		person.credits.push(credit);
	}
	return [...people.values()];
}

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
		private service: WorkSyncService,
	) {
		super(meta, paramDef, async (ps) => {
			const rows = await this.db.getRepository(MiCommunityWork).createQueryBuilder('s')
				.innerJoin(MiCommunityWork, 'w', "(s.id = w.id OR (s.matchState = 'linked' AND s.matchId = w.id))")
				.innerJoin(MiCommunityWork, 'entry', "w.id = CASE WHEN entry.matchState = 'linked' THEN entry.matchId ELSE entry.id END")
				.where("entry.id = :id AND entry.visible AND entry.matchState <> 'pending'", { id: ps.workId })
				.andWhere("w.visible AND w.matchState IN ('single', 'separate') AND s.visible")
				.addSelect(['s.matchState', 's.lockedFields', 's.staffData', 's.castData'])
				.orderBy('s.id', 'ASC').getMany();
			const work = rows.find(row => row.matchState !== 'linked');
			if (!work) throw new ApiError(meta.errors.noSuchWork);
			const linked = rows.filter(row => row !== work);
			const details = workDetails(work, linked);
			// Read after checking refresh state so a concurrent completion cannot strand an old page.
			const refreshPending = work.category === 'anime'
				&& await this.service.requestCreditsRefresh(work.id).catch(() => 'backoff') === 'pending';
			const credits = await loadWorkCredits(this.db.manager, creditSources(work, linked, details.linkedSources), details.cast);
			const jobs = [...new Set(credits.map(credit => credit.job))];
			const jobGroups = buildJobGroups(jobs);
			const selected = (ps.job || ps.group)
				? credits.filter(credit => (!ps.job || credit.job === ps.job) && (!ps.group || belongsToGroup(credit.job, ps.group)))
				: credits;
			const query = ps.query ? normalize(ps.query) : '';
			const people = groupCredits(selected)
				.filter(person => !query || normalize(person.name).includes(query));
			return {
				items: people.slice(ps.offset, ps.offset + ps.limit),
				total: people.length,
				jobs,
				jobGroups,
				refreshPending,
			};
		});
	}
}
