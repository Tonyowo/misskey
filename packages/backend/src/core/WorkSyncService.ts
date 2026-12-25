/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import sharp from 'sharp';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import type { EntityManager } from 'typeorm';
import { DataSource, In, LessThanOrEqual, Like } from 'typeorm';
import { IdService } from '@/core/IdService.js';
import { StatusError } from '@/misc/status-error.js';
import { alreadyKnown, approvedNewsDetail, newsKey, newsNameKeys, newsTitle, uniqueNewsHit } from '@/misc/editorial-discovery.js';
import type { NewsTitle } from '@/misc/editorial-discovery.js';
import { DI } from '@/di-symbols.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { MiCommunityWorkCredit } from '@/models/CommunityWorkCredit.js';
import { MiCommunityPerson } from '@/models/CommunityPerson.js';
import { MiMeta } from '@/models/Meta.js';
import type { Provider, WorkRetry } from '@/models/WorkSync.js';
import { MiWorkSync } from '@/models/WorkSync.js';
import { workSearchText } from '@/misc/community-works.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { compatibleEdition, supplementMedia, workDetails } from '@/misc/work-details.js';
import { creditSources, readRelatedSubjects, readStaff, readStaffFull, readVolumes, readVolumeDetail } from '@/misc/work-relations.js';
import type { Credit } from '@/misc/work-relations.js';
import { replaceWorkCredits } from '@/misc/work-full-credits.js';
import { indexPeople, personSearchText, profileFromRow, readPerson } from '@/misc/work-people.js';
import { catalogueIds, inCatalogue } from '@/misc/work-catalogue.js';
import { bangumiSchedule } from '@/misc/work-schedule.js';
import { admissionIssue, editionTags, promotionalTitle, repairFields } from '@/misc/work-quality.js';
import { workQuery } from '@/misc/work-query.js';
import { classifySeason, discoveryFeed, editorialGames, feedCandidates, gameSuggestions, matchesWorkTerm, readWork, record, reviewedGame, trendingSeasons, trendingShows } from '@/misc/work-source.js';
import { HttpRequestService } from './HttpRequestService.js';

const minute = 60000;
const creditRefreshInterval = 600;
const creditRefreshLock = 30000;
const creditRefreshAttempts = 40;
export type CreditRefreshState = 'ready' | 'pending' | 'backoff' | 'disabled';
type Item = NonNullable<ReturnType<typeof readWork>> & Partial<Pick<MiCommunityWork, 'staffData' | 'volumeData' | 'relatedData'>>;

function creditRefreshKey(kind: 'lock' | 'failure' | 'attempts', workId: string) {
	return `wowcool:work-credits:${kind}:${workId}`;
}

export function publicCategory(meta: MiMeta, id: string) {
	const rows = meta.interestCategories ?? [];
	return rows.find(c => c.id === id && !c.hidden && (!c.parent || rows.some(root => root.id === c.parent && !root.hidden)));
}

function reservedTopic(meta: MiMeta, tag: string) {
	const episode = /^(.+)_ep[1-9][0-9]{0,3}$/.exec(tag);
	return meta.interestCategories?.some(row => row.works?.some(work =>
		(work.episodes && episode?.[1] === normalizeTag(work.tag)) ||
		work.characters.some(name => normalizeTag(work.tag + '_' + name) === tag)));
}

function newWork(item: Item, category: { name: string; parent: string }) {
	return {
		...item, categoryName: category.name, parent: category.parent, id: randomUUID(),
		searchText: workSearchText({ ...item, characters: [] }),
		syncedAt: new Date(), visible: true, featured: false, episodes: 0, characters: [], position: 100000,
	};
}

// Serialize the short database-only section across providers. No network calls under this lock.
export async function lockWorkLinks(manager: EntityManager) {
	await manager.query("SELECT pg_advisory_xact_lock(hashtext('community_work_links'))");
}

export function verifiedPair(item: Item | MiCommunityWork, other: MiCommunityWork) {
	const explicit = item.bangumiRef != null && item.bangumiRef === other.sourceUrl ||
		other.bangumiRef != null && other.bangumiRef === item.sourceUrl;
	return explicit && item.category === 'anime' && item.year > 0 && item.total > 0 &&
		item.year === other.year && item.total === other.total &&
		compatibleEdition(item, other);
}

async function storeCandidate(manager: EntityManager, item: Item, category: { name: string; parent: string }) {
	const works = manager.getRepository(MiCommunityWork);
	const query = works.createQueryBuilder('work').addSelect(['work.visible', 'work.matchId', 'work.matchState', 'work.bangumiRef'])
		.where('work.sourceUrl = :url OR work.tag = :tag OR work.bangumiRef = :url', { url: item.sourceUrl, tag: item.tag });
	const variants = editionTags(item.category, item.tag);
	if (variants.length > 1) query.orWhere('(work.category = :category AND work.tag IN (:...variants))', {
		category: item.category, variants,
	});
	if (item.bangumiRef) query.orWhere('work.sourceUrl = :ref', { ref: item.bangumiRef });
	const matches = await query.orderBy('work.id', 'ASC').getMany();
	const existing = matches.find(row => row.sourceUrl === item.sourceUrl);
	if (existing) {
		if (!existing.visible) return null;
		if (existing.matchState === 'pending') return 'pending';
		if (existing.matchState !== 'linked') return existing.id;
		return existing.matchId && await works.existsBy({ id: existing.matchId, visible: true, matchState: In(['single', 'separate']) }) ? existing.matchId : null;
	}
	if (matches.some(row => !row.visible)) return null;
	const target = matches.find(row => (item.bangumiRef != null && row.sourceUrl === item.bangumiRef) || row.bangumiRef === item.sourceUrl)
		?? matches.find(row => row.category === item.category && row.tag === item.tag)
		?? matches.find(row => row.category === item.category) ?? matches[0];
	const entry = newWork(item, category);
	if (!target) {
		await works.insert(entry);
		return entry.id;
	}
	if (target.matchState === 'linked' || target.matchState === 'pending') return null;
	const verified = matches.length === 1 && verifiedPair(item, target) && !await works.existsBy({ matchId: target.id, matchState: 'linked' });
	// Keep distinct topic keys even if two editions have an identical normalized name.
	if (matches.some(row => row.tag === entry.tag)) entry.tag += '_' + entry.id.replaceAll('-', '').slice(0, 12);
	await works.insert({ ...entry, matchId: target.id, autoLinked: verified, matchState: verified ? 'linked' : 'pending' });
	return verified ? target.id : 'pending';
}

export async function recheckLinks(manager: EntityManager, id: string) {
	const repo = manager.getRepository(MiCommunityWork);
	const links = await repo.createQueryBuilder('w')
		.innerJoinAndMapOne('w.target', MiCommunityWork, 't', 't.id = w.matchId')
		.addSelect(['w.autoLinked', 'w.bangumiRef', 't.bangumiRef'])
		.where("w.matchState = 'linked' AND (w.id = :id OR w.matchId = :id)", { id }).getMany();
	for (const entry of links) {
		const target = (entry as MiCommunityWork & { target: MiCommunityWork }).target;
		if (entry.category !== target.category || (entry.autoLinked && !verifiedPair(entry, target))) {
			await repo.update(entry.id, { matchState: 'pending', autoLinked: false });
		}
	}
}

@Injectable()
export class WorkSyncService {
	private readonly personRequests = new Map<string, Promise<void>>();

	// Keep historical credits readable while new imports focus on works.
	protected readonly collectPeople: boolean = false;

	constructor(
		@Inject(DI.db) private db: DataSource,
		private http: HttpRequestService,
		@Inject(DI.redis) private redis: Redis.Redis,
		@Inject(IdService) private idService?: IdService,
	) {}

	private async json(url: string, body?: string): Promise<unknown> {
		const response = await this.http.send(url, {
			timeout: 6000, size: 3000000, method: body ? 'POST' : 'GET', body,
			headers: { 'Accept-Language': 'zh-CN', ...(body ? { 'Content-Type': 'application/json' } : {}) },
		});
		if (response.ok === false) throw new Error('Catalogue request failed');
		return response.json();
	}

	private async detail(provider: Provider, source: string) {
		const bgm = provider === 'bangumi';
		const match = bgm ? /^https:\/\/bgm\.tv\/subject\/(\d+)$/.exec(source) : /^https:\/\/neodb\.social\/((?:movie|game|book|album|tv\/season)\/[A-Za-z0-9]{22})$/.exec(source);
		if (!match) return null;
		const data = await this.json((bgm ? 'https://api.bgm.tv/v0/subjects/' : 'https://neodb.social/api/') + match[1]);
		const item = record(data);
		const identity = bgm ? item.id : item.uuid;
		if (identity == null || String(identity) !== source.split('/').pop()) throw new Error('Mismatched catalogue item');
		return data;
	}

	private async resolveSeason(item: Item, data: unknown, shows: Map<string, unknown>, retry = false) {
		const id = record(data).parent_uuid;
		if (item.category !== 'tv' || typeof id !== 'string' || !/^[A-Za-z0-9]{22}$/.test(id)) return item;
		if (!shows.has(id)) {
			if (shows.size >= 4) return null;
			await setTimeout(350);
			shows.set(id, await this.json('https://neodb.social/api/tv/' + id).catch(() => null));
		}
		const show = shows.get(id);
		if (retry && !show) throw new Error('Series metadata unavailable');
		return classifySeason(item, data, show);
	}

	public async canRestore(sourceUrl: string) {
		const provider = sourceUrl.startsWith('https://bgm.tv/') ? 'bangumi' : 'neodb';
		const item = readWork(provider, await this.detail(provider, sourceUrl));
		return item?.sourceUrl === sourceUrl;
	}

	public async lookup(userId: string, provider: Provider, query: string, filter?: string) {
		if ((filter && !inCatalogue(filter)) || !query || !await this.db.manager.existsBy(MiWorkSync, { provider, onDemand: true })) return null;
		const { title, year, words } = workQuery(query);
		if (!title || !/[\p{L}\p{N}]/u.test(title)) return [];
		const result = record(provider === 'bangumi'
			? await this.json('https://api.bgm.tv/v0/search/subjects?limit=12', JSON.stringify({ keyword: title, sort: 'match', filter: { type: [2], nsfw: false } }))
			: await this.json('https://neodb.social/api/catalog/search?query=' + encodeURIComponent(title) +
				(filter === 'game' ? '&category=' + filter : '')));
		if (!Array.isArray(result.data)) throw new Error('Invalid catalogue');
		const meta = await this.db.manager.findOneOrFail(MiMeta, { where: {}, order: { id: 'DESC' } });
		const candidates = new Map<string, Item>();
		const shows = new Map<string, unknown>();
		for (const value of result.data.slice(0, 12)) {
			const item = readWork(provider, value);
			if (!item || !inCatalogue(item.category) || promotionalTitle(item.title)) continue;
			if (!matchesWorkTerm(title, item) && !words.every(word => matchesWorkTerm(word, item))) continue;
			if (year && item.year !== year && !item.title.includes(String(year)) && !item.aliases.includes(String(year))) continue;
			const resolved = await this.resolveSeason(item, value, shows);
			if (!resolved || !publicCategory(meta, resolved.category) || reservedTopic(meta, resolved.tag) || (filter && resolved.category !== filter)) continue;
			candidates.set(resolved.sourceUrl, resolved);
		}
		const items = [...candidates.values()];
		if (!items.length) return [];
		const known = await this.db.getRepository(MiCommunityWork).createQueryBuilder('w')
			.addSelect(['w.visible', 'w.matchState', 'w.matchId'])
			.where('w.tag IN (:...tags) OR w.sourceUrl IN (:...urls)', {
				tags: items.map(item => item.tag), urls: items.map(item => item.sourceUrl),
			}).getMany();
		const rows = [];
		const displayed = new Set<string>();
		for (const item of items) {
			const local = known.find(work => work.sourceUrl === item.sourceUrl);
			// Never redirect an ambiguous title to a different edition or revive a withdrawn entry.
			if (local && (!local.visible || local.matchState === 'pending')) continue;
			if (!local && known.some(work => work.tag === item.tag && (!work.visible || !work.sourceUrl))) continue;
			const primary = local?.matchState === 'linked' && local.matchId
				? await this.db.manager.findOneBy(MiCommunityWork, {
					id: local.matchId, visible: true, matchState: In(['single', 'separate']),
				}) : local;
			if (local && !primary) continue;
			if (primary && displayed.has(primary.id)) continue;
			const display = primary ?? item;
			if (!inCatalogue(display.category) || (filter && display.category !== filter)) continue;
			if (primary) displayed.add(primary.id);
			const ticket = randomUUID();
			if (!local) {
				const { sourceUrl, category, tag, year } = item;
				await this.redis.set('work-lookup:' + userId + ':' + ticket, JSON.stringify({ provider, sourceUrl, category, tag, year }), 'EX', 600);
			}
			rows.push({
				ticket, workId: primary?.id ?? null, title: display.title, aliases: display.aliases, category: display.category, mediaInfo: display.mediaInfo,
				year: display.year, cover: display.cover, categoryName: primary?.categoryName ?? publicCategory(meta, item.category)!.name,
			});
		}
		return rows;
	}

	private async relations(item: Item, data: unknown): Promise<Credit[] | undefined> {
		if (item.sourceUrl.startsWith('https://neodb.social/')) {
			const credits = record(data).credits;
			const summary = readStaff(credits, false);
			if (summary?.length) item.staffData = summary;
			return readStaffFull(credits, false);
		}
		const id = Number(item.sourceUrl.split('/').pop());
		const read = async (path: string) => {
			await setTimeout(500);
			return this.json('https://api.bgm.tv/v0/subjects/' + id + '/' + path).catch(() => null);
		};
		const persons = await read('persons');
		const summary = readStaff(persons, true);
		if (summary?.length) item.staffData = summary;
		if (['anime', 'film', 'tv', 'manga', 'novel', 'game'].includes(item.category)) {
			const related = await read('subjects');
			if (['manga', 'novel'].includes(item.category)) item.volumeData = readVolumes(related, id);
			item.relatedData = readRelatedSubjects(related, id);
		}
		return readStaffFull(persons, true);
	}

	private async canReadProvider(provider: Provider, manager: EntityManager = this.db.manager) {
		return manager.getRepository(MiWorkSync).findOneBy([
			{ provider, enabled: true },
			{ provider, onDemand: true },
		]);
	}

	private async creditRefreshTarget(workId: string, manager: EntityManager = this.db.manager) {
		const rows = await manager.getRepository(MiCommunityWork).createQueryBuilder('s')
			.innerJoin(MiCommunityWork, 'w', "(s.id = w.id OR (s.matchState = 'linked' AND s.matchId = w.id))")
			.innerJoin(MiCommunityWork, 'entry', "w.id = CASE WHEN entry.matchState = 'linked' THEN entry.matchId ELSE entry.id END")
			.where("entry.id = :id AND entry.visible AND entry.matchState <> 'pending'", { id: workId })
			.andWhere("w.visible AND w.matchState IN ('single', 'separate') AND s.visible")
			.addSelect(['s.matchState', 's.matchId', 's.lockedFields', 's.visible', 's.sourceBlocked'])
			.orderBy('s.id', 'ASC')
			.getMany();
		const work = rows.find(row => row.matchState !== 'linked');
		if (!work || work.category !== 'anime') return { state: 'disabled' as const };
		const linked = rows.filter(row => row !== work);
		const details = workDetails(work, linked);
		const candidates = creditSources(work, linked, details.linkedSources).filter(row =>
			row.category === 'anime' && !row.sourceBlocked && /^https:\/\/bgm\.tv\/subject\/[1-9][0-9]{0,9}$/.test(row.sourceUrl ?? ''));
		if (!candidates.length) return { state: 'disabled' as const };
		const credits = manager.getRepository(MiCommunityWorkCredit);
		for (const source of candidates) {
			if (!await credits.existsBy({ workId: source.id })) {
				return { state: 'target' as const, id: source.id, sourceUrl: source.sourceUrl! };
			}
		}
		return { state: 'ready' as const };
	}

	private async releaseCreditRefreshLock(workId: string, token: string) {
		const lockKey = creditRefreshKey('lock', workId);
		await this.redis.eval(
			"if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0",
			1, lockKey, token,
		).catch(() => {});
	}

	private async recordCreditRefreshFailure(workId: string, fixedSeconds?: number) {
		const failureKey = creditRefreshKey('failure', workId);
		if (fixedSeconds) {
			await this.redis.set(failureKey, '1', 'EX', fixedSeconds).catch(() => {});
			return;
		}
		// Keep consecutive failures beyond the cooldown so retries actually back off.
		await this.redis.eval(`
			local attempts = redis.call('incr', KEYS[1])
			redis.call('expire', KEYS[1], 86400)
			local seconds = math.min(300 * 2 ^ math.min(attempts - 1, 7), 21600)
			return redis.call('set', KEYS[2], attempts, 'EX', seconds)
		`, 2, creditRefreshKey('attempts', workId), failureKey).catch(() => {});
	}

	private async waitForCreditRefreshSlot() {
		const key = 'wowcool:work-credits:rate:bangumi';
		for (let attempt = 0; attempt < creditRefreshAttempts; attempt++) {
			if (await this.redis.set(key, '1', 'PX', creditRefreshInterval, 'NX') === 'OK') return true;
			await setTimeout(250);
		}
		return false;
	}

	private async performCreditsRefresh(workId: string, target: { id: string; sourceUrl: string }): Promise<CreditRefreshState> {
		try {
			if (!await this.waitForCreditRefreshSlot()) {
				await this.recordCreditRefreshFailure(workId, 60);
				return 'backoff';
			}
			const id = Number(target.sourceUrl.split('/').pop());
			const credits = readStaffFull(await this.json('https://api.bgm.tv/v0/subjects/' + id + '/persons'), true);
			if (credits === undefined || credits.length === 0) throw new Error('Invalid or empty complete credit response');
			const state = await this.db.transaction(async manager => {
				// Recheck after acquiring the locks, including changes committed while we waited.
				await manager.getRepository(MiCommunityWork).find({
					where: { id: In([workId, target.id]) }, select: { id: true }, order: { id: 'ASC' },
					lock: { mode: 'pessimistic_write' },
				});
				if (!await this.canReadProvider('bangumi', manager)) return 'disabled' as const;
				const current = await this.creditRefreshTarget(workId, manager);
				if (current.state === 'ready') return 'ready' as const;
				if (current.state !== 'target' || current.id !== target.id || current.sourceUrl !== target.sourceUrl) return 'disabled' as const;
				await indexPeople(manager, credits);
				await replaceWorkCredits(manager, target.sourceUrl, credits);
				return 'ready' as const;
			});
			if (state === 'ready') {
				await this.redis.del(creditRefreshKey('failure', workId), creditRefreshKey('attempts', workId)).catch(() => {});
			}
			return state;
		} catch {
			await this.recordCreditRefreshFailure(workId);
			return 'backoff';
		}
	}

	/**
	 * Starts one controlled background refresh when an existing public anime has no normalized complete list.
	 * The caller keeps serving its legacy summary and can poll the normal read endpoint for the result.
	 */
	public async requestCreditsRefresh(workId: string): Promise<CreditRefreshState> {
		if (!this.collectPeople) return 'disabled';
		try {
			const lockKey = creditRefreshKey('lock', workId);
			const failureKey = creditRefreshKey('failure', workId);
			const target = await this.creditRefreshTarget(workId);
			if (target.state === 'ready') return 'ready';
			if (target.state === 'disabled' || !await this.canReadProvider('bangumi')) return 'disabled';
			if (await this.redis.exists(failureKey)) return 'backoff';
			const token = randomUUID();
			if (await this.redis.set(lockKey, token, 'PX', creditRefreshLock, 'NX') !== 'OK') return 'pending';
			let scheduled = false;
			try {
				const current = await this.creditRefreshTarget(workId);
				if (current.state === 'ready') return 'ready';
				if (current.state === 'disabled' || !await this.canReadProvider('bangumi')) return 'disabled';
				if (await this.redis.exists(failureKey)) return 'backoff';
				scheduled = true;
				const request = this.performCreditsRefresh(workId, current)
					.finally(() => this.releaseCreditRefreshLock(workId, token));
				void request.catch(() => {});
				return 'pending';
			} finally {
				if (!scheduled) await this.releaseCreditRefreshLock(workId, token);
			}
		} catch {
			return 'backoff';
		}
	}

	public async person(key: string, fallback?: { name: string; image: string }): Promise<MiCommunityPerson | null> {
		const repo = this.db.getRepository(MiCommunityPerson);
		let row = await repo.findOneBy({ key });
		if (!this.collectPeople || !key.startsWith('bgm-')) return row;
		const age = row?.fetchedAt ? Date.now() - row.fetchedAt.getTime() : Infinity;
		const stale = row?.sourceAvailable ? 7 * 24 * 3600000 : 3600000;
		if (age < stale || !await this.canReadProvider('bangumi')) return row;
		const pending = this.personRequests.get(key);
		if (pending) {
			await pending;
			return repo.findOneBy({ key });
		}
		const request = (async () => {
			const checkedAt = new Date();
			const create = () => repo.create({
				key, name: fallback?.name ?? '', localizedName: '', originalName: '', aliases: [], birthDate: '',
				image: fallback?.image ?? '', summary: '', sourceUrl: 'https://bgm.tv/person/' + key.slice(4),
				searchText: '', fetchedAt: null, sourceAvailable: false,
			});
			try {
				const parsed = readPerson(key, await this.json('https://api.bgm.tv/v0/persons/' + key.slice(4)));
				row ??= create();
				row.fetchedAt = checkedAt;
				if (!parsed) {
					row.localizedName = '';
					row.originalName = '';
					row.aliases = [];
					row.birthDate = '';
					row.summary = '';
					row.sourceAvailable = false;
				} else {
					row.name = parsed.name || row.name;
					row.localizedName = parsed.localizedName;
					row.originalName = parsed.originalName;
					row.aliases = parsed.aliases;
					row.birthDate = parsed.birthDate;
					row.summary = parsed.summary;
					row.image = parsed.image || row.image;
					row.sourceUrl = parsed.sourceUrl;
					row.sourceAvailable = true;
				}
				row.searchText = personSearchText(profileFromRow(row));
				await repo.save(row);
			} catch {
				row ??= create();
				row.fetchedAt = checkedAt;
				row.sourceAvailable = false;
				row.searchText = personSearchText(profileFromRow(row));
				await repo.save(row);
			}
		})().finally(() => this.personRequests.delete(key));
		this.personRequests.set(key, request);
		await request;
		return repo.findOneBy({ key });
	}

	public async volumeDetail(id: number) {
		if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || !await this.canReadProvider('bangumi')) return null;
		const key = 'work-volume:' + id;
		const miss = 'work-volume-miss:' + id;
		const cached = await this.redis.get(key).catch(() => null);
		if (cached) {
			try {
				const value = JSON.parse(cached);
				if (value?.id === id) return value as { id: number; title: string; cover: string; releaseDate: string; isbn: string; pages: number; summary: string };
			} catch {
				// Ignore a malformed cache entry and fetch it again.
			}
		}
		if (await this.redis.get(miss).catch(() => null)) return null;
		let data: unknown;
		try {
			data = await this.json('https://api.bgm.tv/v0/subjects/' + id);
		} catch (error) {
			await this.redis.set(miss, '1', 'EX', 300).catch(() => {});
			throw error;
		}
		const value = readVolumeDetail(data, id);
		if (!value) {
			await this.redis.set(miss, '1', 'EX', 300).catch(() => {});
			return null;
		}
		await this.redis.set(key, JSON.stringify(value), 'EX', 7 * 24 * 3600).catch(() => {});
		return value;
	}

	public async importWork(userId: string, ticket: string) {
		const raw = await this.redis.get('work-lookup:' + userId + ':' + ticket);
		if (!raw) return null;
		const candidate = JSON.parse(raw) as Pick<Item, 'sourceUrl' | 'category' | 'tag' | 'year'> & { provider: Provider };
		const { provider, sourceUrl } = candidate;
		if (!inCatalogue(candidate.category)) return null;
		if (!await this.db.manager.existsBy(MiWorkSync, { provider, onDemand: true })) return null;
		const data = await this.detail(provider, sourceUrl);
		const parsed = readWork(provider, data);
		const item: Item | null = parsed && await this.resolveSeason(parsed, data, new Map());
		if (!item || admissionIssue(item) || item.sourceUrl !== sourceUrl || item.category !== candidate.category || item.tag !== candidate.tag ||
			(candidate.year && item.year && candidate.year !== item.year)) return null;
		const fullStaff = this.collectPeople ? await this.relations(item, data) : undefined;
		return this.db.transaction(async manager => {
			const settings = await manager.findOne(MiWorkSync, { where: { provider, onDemand: true }, lock: { mode: 'pessimistic_read' } });
			if (!settings) return null;
			const meta = await manager.findOneOrFail(MiMeta, { where: {}, order: { id: 'DESC' }, lock: { mode: 'pessimistic_read' } });
			const category = publicCategory(meta, item.category);
			if (!category || reservedTopic(meta, item.tag)) return null;
			await lockWorkLinks(manager);
			const result = await storeCandidate(manager, item, category);
			if (result) {
				await indexPeople(manager, fullStaff ?? item.staffData ?? []);
				if (fullStaff) await replaceWorkCredits(manager, item.sourceUrl, fullStaff);
			}
			return result;
		});
	}

	private async discover(row: MiWorkSync): Promise<string[]> {
		if (row.provider === 'bangumi') {
			const days = await this.json('https://api.bgm.tv/calendar');
			if (!Array.isArray(days)) throw new Error('Invalid calendar');
			const ids = days.flatMap(day => {
				const items = record(day).items;
				return Array.isArray(items) ? items.map(item => record(item).id) : [];
			}).filter(id => Number.isSafeInteger(id) && Number(id) > 0);
			if (!ids.length) throw new Error('No subjects');
			return Array.from({ length: Math.min(ids.length, 100) }, (_, i) => 'https://bgm.tv/subject/' + ids[(row.cursor * 4 + i) % ids.length]);
		}
		const terms = row.keywords.split(',');
		const term = terms[row.cursor % terms.length];
		const result = record(await this.json('https://neodb.social/api/catalog/search?query=' + encodeURIComponent(term)));
		if (!Array.isArray(result.data)) throw new Error('Invalid catalogue');
		const matches = result.data.flatMap(value => {
			const item = readWork('neodb', value);
			return item && inCatalogue(item.category) && !promotionalTitle(item.title) && matchesWorkTerm(term, item) ? [item.sourceUrl] : [];
		});
		const start = Math.floor(row.cursor / terms.length) * 4;
		return Array.from({ length: Math.min(matches.length, 100) }, (_, i) => matches[(start + i) % matches.length]);
	}

	private async batch(row: MiWorkSync) {
		const report = { at: new Date().toISOString(), added: 0, updated: 0, skipped: 0, failed: 0, schedules: 0, scheduleFailed: 0 };
		const items: Item[] = [];
		const responses = new Map<string, unknown>();
		const schedules = new Map<string, NonNullable<MiCommunityWork['episodeSchedule']>>();
		const fullStaff = new Map<string, Credit[]>();
		const terms = row.keywords.split(',');
		const term = terms[row.cursor % terms.length];
		const attempts: string[] = [];
		const blocked: string[] = [];
		const bgm = row.provider === 'bangumi';
		const worksRepo = this.db.getRepository(MiCommunityWork);
		const scope = { visible: true, category: In(catalogueIds), sourceUrl: Like(bgm ? 'https://bgm.tv/%' : 'https://neodb.social/%') };
		const existing = await worksRepo.find({
			where: scope, order: { syncedAt: 'ASC', id: 'ASC' }, take: 2,
		});
		// Keep one FIFO slot for visibility checks. Never repeatedly retry a
		// permanently incomplete entry or try to undo a moderator's blank field.
		if (row.enabled && existing.length === 2) {
			const repairs = await worksRepo.createQueryBuilder('w').addSelect('w.lockedFields').where(scope)
				.andWhere("w.matchState IN ('single', 'separate') AND w.id <> :oldest", { oldest: existing[0].id })
				.andWhere('w.syncedAt < :cutoff', { cutoff: new Date(Date.now() - 1440 * minute) })
				.andWhere(`((w.cover = '' AND NOT ('cover' = ANY(w.lockedFields))) OR
					((w.year = 0 OR w.releaseDate = '') AND NOT ('year' = ANY(w.lockedFields))) OR
					(trim(w.description) = '' AND NOT ('description' = ANY(w.lockedFields))) OR
					(w.category IN ('anime', 'tv') AND w.total = 0 AND NOT ('total' = ANY(w.lockedFields))))`)
				.orderBy('w.syncedAt', 'ASC').addOrderBy('w.id', 'ASC').take(16).getMany();
			const repair = repairs.find(work => !admissionIssue(work) && repairFields(work).length > 0);
			if (repair) existing[1] = repair;
		}
		let discoveryFailed = false;
		const primary: string[] = !row.enabled ? [] : await this.discover(row).catch(() => {
			discoveryFailed = true;
			report.failed++;
			return [];
		});
		const feed = discoveryFeed(row.provider, row.cursor);
		const parents = new Map<string, string>();
		const shows = new Map<string, unknown>();
		const candidates: string[] = [];
		if (row.enabled) {
			const meta = await this.db.manager.findOneOrFail(MiMeta, { where: {}, select: { interestCategories: true } });
			if (publicCategory(meta, feed.category)) {
				await setTimeout(350);
				const data = await this.json(feed.url).catch(() => null);
				if (!bgm && feed.category === 'game') candidates.push(...gameSuggestions(row.cursor));
				candidates.push(...feedCandidates(row.provider, row.cursor, data, feed));
				if (feed.category === 'tv') {
					for (const id of trendingShows(data, row.cursor)) {
						await setTimeout(350);
						const show = await this.json('https://neodb.social/api/tv/' + id).catch(() => null);
						shows.set(id, show);
						if (!show) break;
						for (const url of trendingSeasons(id, show)) {
							parents.set(url, id);
							candidates.push(url);
						}
					}
				}
			}
		}
		// Filter before taking slots. The FIFO refresh below remains independent of discovery.
		const pending = new Map<string, WorkRetry>();
		for (const entry of row.enabled ? row.history[0]?.retry ?? [] : []) {
			// Legacy URLs lack discovery constraints. Only refresh existing entries.
			const retry: WorkRetry = typeof entry === 'string' ? { source: entry, kind: 'refresh', attempts: 1 } : entry;
			if (retry.kind === 'keyword' && !terms.includes(retry.term)) continue;
			pending.set(retry.source, retry);
		}
		const pool = [...new Set([...primary, ...candidates, ...pending.keys()])];
		const known = pool.length ? await worksRepo.find({ where: { sourceUrl: In(pool) }, select: { sourceUrl: true, visible: true } }) : [];
		const visible = new Set(known.filter(work => work.visible).map(work => work.sourceUrl));
		const seen = new Set(known.map(work => work.sourceUrl));
		for (const [source, retry] of pending) {
			if (!visible.has(source) && (retry.kind === 'refresh' || seen.has(source))) pending.delete(source);
		}
		const fresh = [...new Set(primary)].filter(url => !seen.has(url));
		// Use at most one extra discovery slot within the existing batch limit.
		const reviewed = candidates.find(url => editorialGames.has(url) && !seen.has(url) && !pending.has(url));
		const supplemental = new Set(candidates.filter(url => !seen.has(url) && (!editorialGames.has(url) || url === reviewed)));
		const urls = [...new Set([...fresh.slice(0, 4), ...supplemental, ...fresh])].slice(0, bgm ? 8 : 10);
		// Keep a rotating slot for airing series even after the entire calendar is known.
		const airing = bgm && primary.find(url => visible.has(url));
		if (airing) urls.push(airing);
		// A failed calendar/search must not disable independent rankings or stall their rotation.
		if (discoveryFailed && urls.length) discoveryFailed = false;
		for (const work of existing) if (work.sourceUrl) urls.push(work.sourceUrl);
		// Keep a bounded retry list in the same transaction as the lease history.
		// Two priority slots leave room for normal rotation even during an outage.
		const retries = new Map(pending);
		const defer = (entry: WorkRetry) => {
			pending.delete(entry.source);
			if (entry.attempts < 3) pending.set(entry.source, { ...entry, attempts: entry.attempts + 1 });
		};
		urls.unshift(...[...pending.keys()].slice(0, 2));
		for (const source of new Set(urls)) {
			const prior = retries.get(source);
			const attemptsSoFar = prior?.attempts ?? 0;
			const context: WorkRetry = visible.has(source) || existing.some(work => work.sourceUrl === source)
				? { source, attempts: attemptsSoFar, kind: 'refresh' }
				: prior ?? (supplemental.has(source)
					? { source, attempts: 0, kind: 'ranking', category: feed.category, year: feed.year, parent: parents.get(source) }
					: bgm ? { source, attempts: 0, kind: 'calendar' } : { source, attempts: 0, kind: 'keyword', term });
			attempts.push(source);
			await setTimeout(350);
			try {
				const data = await this.detail(row.provider, source);
				pending.delete(source);
				if (record(data).nsfw === true || record(data).sensitive === true) blocked.push(source);
				let item = readWork(row.provider, data);
				responses.set(source, data);
				const parent = context.kind === 'ranking' ? context.parent ?? parents.get(source) : parents.get(source);
				if (item && row.enabled && (!parent || record(data).parent_uuid === parent)) {
					item = await this.resolveSeason(item, data, shows, true);
				}
				if (!item || item.sourceUrl !== source || !inCatalogue(item.category) ||
					(context.kind !== 'refresh' && !reviewedGame(item)) ||
					(context.kind === 'refresh' ? promotionalTitle(item.title) : admissionIssue(item)) ||
					(parent && record(data).parent_uuid !== parent) ||
					(context.kind === 'keyword' && !matchesWorkTerm(context.term, item)) ||
					(context.kind === 'ranking' && ((item.category !== context.category && !(context.category === 'tv' && item.category === 'anime' && parent)) || !item.year || !item.cover || (context.year && item.year !== context.year)))) {
					report.skipped++;
					continue;
				}
				items.push(item);
			} catch {
				if (row.enabled) defer(context);
				if (++report.failed >= 3) break;
			}
		}

		if (bgm && row.enabled) {
			for (const item of items) {
				if (item.category !== 'anime') continue;
				defer({ source: item.sourceUrl, kind: 'refresh', attempts: retries.get(item.sourceUrl)?.attempts ?? 0 });
				if (report.scheduleFailed >= 3) continue;
				try {
					const subject = item.sourceUrl.split('/').pop()!;
					const snapshot = await bangumiSchedule(subject, async url => {
						await setTimeout(350);
						return this.json(url);
					});
					schedules.set(item.sourceUrl, snapshot);
					pending.delete(item.sourceUrl);
				} catch {
					report.scheduleFailed++;
				}
			}
		}

		// Bound optional requests and rotate past the discovery feed to older titles.
		if (this.collectPeople && row.enabled && items.length) {
			const start = row.cursor % items.length;
			const selected = bgm ? [...items.slice(start), ...items.slice(0, start)].slice(0, 2) : items;
			for (const item of selected) {
				const credits = await this.relations(item, responses.get(item.sourceUrl));
				if (credits) fullStaff.set(item.sourceUrl, credits);
			}
		}

		await this.db.transaction(async manager => {
			// A pause, settings change or newer lease invalidates an in-flight batch.
			const current = await manager.findOne(MiWorkSync, { where: { provider: row.provider, revision: row.revision }, lock: { mode: 'pessimistic_write' } });
			if (!current || (!current.enabled && !current.onDemand)) return;
			const meta = await manager.findOneOrFail(MiMeta, { where: {}, order: { id: 'DESC' }, lock: { mode: 'pessimistic_read' } });
			const works = manager.getRepository(MiCommunityWork);
			await lockWorkLinks(manager);
			// Rotate past unavailable titles, including persistent failures.
			if (attempts.length) await works.update({ sourceUrl: In(attempts) }, { syncedAt: new Date() });
			if (blocked.length) await works.update({ sourceUrl: In(blocked) }, { sourceBlocked: true, visible: false });
			// With member lookup alone, only recheck visibility. Never add titles or refresh metadata.
			if (!row.enabled) {
				await manager.update(MiWorkSync, { provider: row.provider }, { nextRun: new Date(Date.now() + 60 * minute) });
				return;
			}
			for (const item of items) {
				const category = publicCategory(meta, item.category);
				if (!category || reservedTopic(meta, item.tag)) {
					report.skipped++;
					continue;
				}
				const previous = await works.createQueryBuilder('w').addSelect('w.lockedFields')
					.where({ sourceUrl: item.sourceUrl }).getOne();
				// A partial response may omit animation metadata. Never silently move an existing work.
				if (previous && previous.category !== item.category) {
					report.skipped++;
					continue;
				}
				const tag = previous?.tag ?? item.tag;
				const aliases = item.category === 'film' || item.category === 'game'
					? previous?.aliases || item.aliases || ''
					: item.aliases || previous?.aliases || '';
				// A partial refresh can omit individual credits. Retain only this provider's own fields.
				const mediaInfo = previous && compatibleEdition(item, previous, 'refresh')
					? supplementMedia(item.mediaInfo, previous.mediaInfo) : item.mediaInfo;
				const fields = {
					...item, tag, aliases, mediaInfo, categoryName: category.name, parent: category.parent,
					cover: item.cover || previous?.cover || '', description: item.description || previous?.description || '',
					releaseDate: item.releaseDate || previous?.releaseDate || '',
					year: item.year || previous?.year || 0, total: item.total || previous?.total || 0,
					syncedAt: new Date(),
				};
				if (previous) {
					for (const key of previous.lockedFields) Object.assign(fields, { [key]: previous[key] });
					if (previous.lockedFields.includes('year')) fields.releaseDate = previous.releaseDate;
					if (fields.total && fields.total < previous.episodes) fields.total = previous.total;
					const searchText = workSearchText({ ...fields, characters: previous.characters });
					const changed = await works.update({ id: previous.id, visible: true }, { ...fields, searchText });
					if (changed.affected) {
						await recheckLinks(manager, previous.id);
						const credits = fullStaff.get(item.sourceUrl);
						await indexPeople(manager, credits ?? item.staffData ?? []);
						if (credits) await replaceWorkCredits(manager, item.sourceUrl, credits);
						report.updated++;
					} else {
						report.skipped++;
					}
				} else {
					const result = await storeCandidate(manager, item, category);
					if (result) {
						const credits = fullStaff.get(item.sourceUrl);
						await indexPeople(manager, credits ?? item.staffData ?? []);
						if (credits) await replaceWorkCredits(manager, item.sourceUrl, credits);
						if (result !== 'pending' && await works.existsBy({ id: result, sourceUrl: item.sourceUrl })) report.added++;
						else report.skipped++;
					} else {
						report.skipped++;
					}
				}
			}
			for (const [sourceUrl, episodeSchedule] of schedules) {
				const update = await works.update({ sourceUrl, category: 'anime', visible: true }, { episodeSchedule });
				if (update.affected) report.schedules++;
			}
			const failures = report.failed || report.scheduleFailed ? row.failures + 1 : 0;
			const interval = failures ? Math.min(5 * 2 ** Math.min(failures - 1, 10), row.hours * 60) : pending.size ? 5 : row.hours * 60;
			await manager.update(MiWorkSync, { provider: row.provider }, {
				// Detail failures have their own queue, so rotate past a broken keyword result.
				cursor: row.cursor + (discoveryFailed ? 0 : 1), failures, nextRun: new Date(Date.now() + interval * minute),
				history: [{ ...report, retry: [...pending.values()].slice(0, 32) }, ...row.history.map(({ retry, ...entry }) => entry)].slice(0, 12),
			});
		});
	}

	private async newsNames(manager: EntityManager) {
		const works = await manager.find(MiCommunityWork, { select: { title: true, aliases: true, tag: true } });
		return new Set(works.flatMap(w => [w.title, w.aliases, w.tag]).filter(Boolean).flatMap(newsNameKeys));
	}

	private async discoverNews(since: string) {
		const prefix = 'wowcool:work-news:';
		if (!await this.redis.set(prefix + 'scan', '1', 'EX', 180, 'NX')) return;
		const sources = await this.db.getRepository(MiWorkSync).findBy({ enabled: true });
		if (!sources.length) return;
		const query = `SELECT n.id, n.text, u."usernameLower" AS desk FROM "user" u JOIN note n ON n."userId" = u.id
			WHERE u.host IS NULL AND u."usernameLower" IN ('game','movie','anime') AND u.verification->>'kind' = 'official'
			AND NOT u."isSuspended" AND NOT u."isDeleted" AND n."userHost" IS NULL AND n.visibility = 'public'
			AND n."replyId" IS NULL AND n."renoteId" IS NULL AND n."channelId" IS NULL AND n.cw IS NULL
			AND n.id > $1 AND n.text LIKE '%《%》%' AND n.text NOT LIKE '%/works/%'`;
		const posts: { id: string; text: string; desk: string }[] = await this.db.query(query + ' ORDER BY n.id DESC LIMIT 1000', [since]);
		if (!posts.length) return;
		const names = await this.newsNames(this.db.manager);
		const candidates = new Map<string, { post: typeof posts[number]; title: NewsTitle; source: MiWorkSync; count: number }>();
		const review: string[] = [];
		for (const post of posts) {
			const title = newsTitle(post.desk, post.text);
			if (!title || title.category === 'tv') {
				review.push(post.id);
				continue;
			}
			if (alreadyKnown(names, title)) continue;
			const source = sources.find(row => row.provider === (title.category === 'anime' ? 'bangumi' : 'neodb'));
			if (!source) continue;
			const key = prefix + createHash('sha256').update(title.category + ':' + newsKey(title.title)).digest('hex');
			const prior = candidates.get(key);
			if (prior) prior.count++;
			else candidates.set(key, { post, title, source, count: 1 });
		}
		await this.redis.set(prefix + 'review', JSON.stringify(review), 'EX', 86400);
		if (!candidates.size) return;
		const entries = [...candidates.entries()].sort((a, b) => b[1].count - a[1].count);
		const cooldown = await this.redis.mget(...entries.map(([key]) => key));
		const blocked = await this.redis.mget(prefix + 'bangumi', prefix + 'neodb');
		for (const [index, [key, { post, title, source }]] of entries.entries()) {
			const provider = source.provider;
			if (cooldown[index] || blocked[provider === 'bangumi' ? 0 : 1]) continue;
			if (!await this.redis.set(key, post.id + ':checking', 'EX', 900, 'NX')) continue;
			let result = 'retry';
			try {
				const search = provider === 'bangumi'
					? await this.json('https://api.bgm.tv/v0/search/subjects?limit=12', JSON.stringify({ keyword: title.title, sort: 'match', filter: { type: [2], nsfw: false } }))
					: await this.json('https://neodb.social/api/catalog/search?query=' + encodeURIComponent(title.title) + (title.category === 'game' ? '&category=game' : ''));
				const hit = uniqueNewsHit(provider, title, search);
				const data = hit && await this.detail(provider, hit.sourceUrl);
				const item = data ? readWork(provider, data) : null;
				result = 'review';
				if (hit && item && approvedNewsDetail(title, hit, item, data)) {
					const image = await this.http.send(item.cover, { timeout: 6000, redirect: 'error', size: 3000000 });
					const info = await sharp(Buffer.from(await image.arrayBuffer()), { limitInputPixels: 24000000 }).metadata();
					if (['jpeg', 'png', 'webp'].includes(info.format) && Math.min(info.width, info.height) >= 160 && info.width * info.height <= 24000000) {
						result = await this.db.transaction(async manager => {
							const settings = await manager.findOne(MiWorkSync, { where: { provider, enabled: true, revision: source.revision }, lock: { mode: 'pessimistic_read' } });
							if (!settings) return 'retry';
							const meta = await manager.findOneOrFail(MiMeta, { where: {}, order: { id: 'DESC' }, lock: { mode: 'pessimistic_read' } });
							const category = publicCategory(meta, item.category);
							if (!category || reservedTopic(meta, item.tag)) return 'review';
							await lockWorkLinks(manager);
							if (!(await manager.query(query + ' AND n.id = $2 AND n.text = $3', [since, post.id, post.text])).length) return 'withdrawn';
							if (alreadyKnown(await this.newsNames(manager), item) || await manager.existsBy(MiCommunityWork, { sourceUrl: item.sourceUrl })) return 'known';
							return await storeCandidate(manager, item, category) ?? 'review';
						});
					}
				}
			} catch (err) {
				if (err instanceof StatusError && err.statusCode === 429) await this.redis.set(prefix + provider, '429', 'EX', 3600);
				await this.redis.set(key, post.id + ':retry', 'EX', 900);
				throw err;
			}
			await this.redis.set(key, post.id + ':' + result, 'EX', result === 'retry' ? 900 : 86400);
			break;
		}
	}

	public async run() {
		const repo = this.db.getRepository(MiWorkSync);
		const nextRun = LessThanOrEqual(new Date());
		const due = await repo.findBy([{ enabled: true, nextRun }, { onDemand: true, nextRun }]);
		const errors: unknown[] = [];
		for (const row of due) {
			const revision = randomUUID();
			const claimed = await repo.update({ provider: row.provider, revision: row.revision, nextRun: LessThanOrEqual(new Date()) },
				{ revision, nextRun: new Date(Date.now() + 5 * minute) });
			if (!claimed.affected) continue;
			try {
				await this.batch({ ...row, revision });
			} catch (err) {
				// Preserve the lease for retry but still run the other provider.
				errors.push(err);
			}
		}
		if (this.idService) await this.discoverNews(this.idService.gen(Date.now() - 7 * 86400000)).catch(err => errors.push(err));
		if (errors.length) throw new AggregateError(errors, 'Work synchronization failed');
	}
}
