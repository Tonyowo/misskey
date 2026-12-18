/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import type { EntityManager } from 'typeorm';
import { DataSource, In, LessThanOrEqual, Like } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { MiMeta } from '@/models/Meta.js';
import type { Provider } from '@/models/WorkSync.js';
import { MiWorkSync } from '@/models/WorkSync.js';
import { workSearchText } from '@/misc/community-works.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { collectCast } from '@/misc/work-cast.js';
import { bangumiSchedule } from '@/misc/work-schedule.js';
import { discoveryFeed, feedCandidates, matchesWorkTerm, readWork, record, trendingSeasons, trendingShows } from '@/misc/work-source.js';
import { HttpRequestService } from './HttpRequestService.js';

const minute = 60000;
type Item = NonNullable<ReturnType<typeof readWork>>;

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

function season(title: string) {
	const normalized = title.normalize('NFKC').toLowerCase();
	return normalized.match(/第\s*([一二三四五六七八九十0-9]+)\s*[季期部]|(?:season|s)\s*(\d+)\b/)?.[0] ?? '';
}

export function verifiedPair(item: Item | MiCommunityWork, other: MiCommunityWork) {
	const explicit = item.bangumiRef != null && item.bangumiRef === other.sourceUrl ||
		other.bangumiRef != null && other.bangumiRef === item.sourceUrl;
	return explicit && season(item.title) === season(other.title) && item.category === 'anime' && other.category === 'anime' &&
		item.year > 0 && item.year === other.year && item.total > 0 && item.total === other.total;
}

async function storeCandidate(manager: EntityManager, item: Item, category: { name: string; parent: string }) {
	const works = manager.getRepository(MiCommunityWork);
	const query = works.createQueryBuilder('work').addSelect(['work.visible', 'work.matchId', 'work.matchState', 'work.bangumiRef'])
		.where('work.sourceUrl = :url OR work.tag = :tag OR work.bangumiRef = :url', { url: item.sourceUrl, tag: item.tag });
	// A provider may include a first-season suffix where the local title omits it.
	// Only suggest this match for review, never use a stripped title as an identity.
	if (item.category === 'anime') {
		const base = item.tag.replace(/(?:第一季|第1季|season1)$/, '');
		if (base) query.orWhere('(work.category = :category AND work.tag IN (:...variants))', {
			category: item.category, variants: [base, base + '第一季', base + '第1季', base + 'season1'],
		});
	}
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
		?? matches.find(row => row.tag === item.tag) ?? matches[0];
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
	constructor(
		@Inject(DI.db) private db: DataSource,
		private http: HttpRequestService,
		@Inject(DI.redis) private redis: Redis.Redis,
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

	public async canRestore(sourceUrl: string) {
		const provider = sourceUrl.startsWith('https://bgm.tv/') ? 'bangumi' : 'neodb';
		const item = readWork(provider, await this.detail(provider, sourceUrl));
		return item?.sourceUrl === sourceUrl;
	}

	public async lookup(userId: string, provider: Provider, query: string, filter?: string) {
		if (!query || !await this.db.manager.existsBy(MiWorkSync, { provider, onDemand: true })) return null;
		const result = record(provider === 'bangumi'
			? await this.json('https://api.bgm.tv/v0/search/subjects?limit=12', JSON.stringify({ keyword: query, sort: 'match', filter: { type: filter === 'anime' ? [2] : filter === 'music' ? [3] : filter === 'manga' || filter === 'novel' ? [1] : [1, 2, 3], nsfw: false } }))
			: await this.json('https://neodb.social/api/catalog/search?query=' + encodeURIComponent(query) +
				(filter === 'book' || filter === 'music' || filter === 'game' ? '&category=' + filter : '')));
		if (!Array.isArray(result.data)) throw new Error('Invalid catalogue');
		const meta = await this.db.manager.findOneOrFail(MiMeta, { where: {}, order: { id: 'DESC' } });
		const candidates = new Map<string, Item>();
		for (const value of result.data.slice(0, 12)) {
			const item = readWork(provider, value);
			if (!item || !matchesWorkTerm(query, item)) continue;
			const category = publicCategory(meta, item.category);
			if (!category || reservedTopic(meta, item.tag) || (filter && category.id !== filter && category.parent !== filter)) continue;
			candidates.set(item.sourceUrl, item);
		}
		const items = [...candidates.values()];
		if (!items.length) return [];
		const known = await this.db.getRepository(MiCommunityWork).createQueryBuilder('w')
			.addSelect(['w.visible', 'w.matchState', 'w.matchId'])
			.where('w.tag IN (:...tags) OR w.sourceUrl IN (:...urls)', {
				tags: items.map(item => item.tag), urls: items.map(item => item.sourceUrl),
			}).getMany();
		const rows = [];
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
			const display = primary ?? item;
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

	public async importWork(userId: string, ticket: string) {
		const raw = await this.redis.get('work-lookup:' + userId + ':' + ticket);
		if (!raw) return null;
		const candidate = JSON.parse(raw) as Pick<Item, 'sourceUrl' | 'category' | 'tag' | 'year'> & { provider: Provider };
		const { provider, sourceUrl } = candidate;
		if (!await this.db.manager.existsBy(MiWorkSync, { provider, onDemand: true })) return null;
		const item = readWork(provider, await this.detail(provider, sourceUrl));
		if (!item || item.sourceUrl !== sourceUrl || item.category !== candidate.category || item.tag !== candidate.tag ||
			(candidate.year && item.year && candidate.year !== item.year)) return null;
		return this.db.transaction(async manager => {
			const settings = await manager.findOne(MiWorkSync, { where: { provider, onDemand: true }, lock: { mode: 'pessimistic_read' } });
			if (!settings) return null;
			const meta = await manager.findOneOrFail(MiMeta, { where: {}, order: { id: 'DESC' }, lock: { mode: 'pessimistic_read' } });
			const category = publicCategory(meta, item.category);
			if (!category || reservedTopic(meta, item.tag)) return null;
			await lockWorkLinks(manager);
			return storeCandidate(manager, item, category);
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
			return item && matchesWorkTerm(term, item) ? [item.sourceUrl] : [];
		});
		const start = Math.floor(row.cursor / terms.length) * 4;
		return Array.from({ length: Math.min(matches.length, 100) }, (_, i) => matches[(start + i) % matches.length]);
	}

	private async batch(row: MiWorkSync) {
		const report = { at: new Date().toISOString(), added: 0, updated: 0, skipped: 0, failed: 0, schedules: 0, scheduleFailed: 0 };
		const items: Item[] = [];
		const schedules = new Map<string, NonNullable<MiCommunityWork['episodeSchedule']>>();
		const terms = row.keywords.split(',');
		const term = terms[row.cursor % terms.length];
		const attempts: string[] = [];
		const blocked: string[] = [];
		const bgm = row.provider === 'bangumi';
		const worksRepo = this.db.getRepository(MiCommunityWork);
		const scope = { visible: true, sourceUrl: Like(bgm ? 'https://bgm.tv/%' : 'https://neodb.social/%') };
		const existing = await worksRepo.find({
			where: scope, order: { syncedAt: 'ASC', id: 'ASC' }, take: 2,
		});
		// Keep one FIFO slot for visibility checks. Never repeatedly retry a
		// permanently incomplete entry or try to undo a moderator's blank field.
		if (row.enabled && existing.length === 2) {
			const repair = await worksRepo.createQueryBuilder('w').where(scope)
				.andWhere('w.syncedAt < :cutoff', { cutoff: new Date(Date.now() - 1440 * minute) })
				.andWhere(`((w.cover = '' AND NOT ('cover' = ANY(w.lockedFields))) OR
					(w.year = 0 AND NOT ('year' = ANY(w.lockedFields))))`)
				.orderBy('w.syncedAt', 'ASC').addOrderBy('w.id', 'ASC').getOne();
			if (repair && repair.id !== existing[0].id) existing[1] = repair;
		}
		let discoveryFailed = false;
		const primary: string[] = !row.enabled ? [] : await this.discover(row).catch(() => {
			discoveryFailed = true;
			report.failed++;
			return [];
		});
		const feed = discoveryFeed(row.provider, row.cursor);
		const parents = new Map<string, string>();
		const candidates: string[] = [];
		if (row.enabled) {
			const meta = await this.db.manager.findOneOrFail(MiMeta, { where: {}, select: { interestCategories: true } });
			if (publicCategory(meta, feed.category)) {
				await setTimeout(350);
				const data = await this.json(feed.url).catch(() => null);
				candidates.push(...feedCandidates(row.provider, row.cursor, data, feed));
				if (feed.category === 'tv') {
					for (const id of trendingShows(data, row.cursor)) {
						await setTimeout(350);
						const show = await this.json('https://neodb.social/api/tv/' + id).catch(() => null);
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
		const pool = [...new Set([...primary, ...candidates])];
		const known = pool.length ? await worksRepo.find({ where: { sourceUrl: In(pool) }, select: { sourceUrl: true, visible: true } }) : [];
		const seen = new Set(known.map(work => work.sourceUrl));
		const fresh = [...new Set(primary)].filter(url => !seen.has(url));
		const supplemental = new Set(candidates.filter(url => !seen.has(url)));
		const urls = [...new Set([...fresh.slice(0, 4), ...supplemental, ...fresh])].slice(0, bgm ? 8 : 10);
		// Keep a rotating slot for airing series even after the entire calendar is known.
		const airing = bgm && primary.find(url => known.some(work => work.sourceUrl === url && work.visible));
		if (airing) urls.push(airing);
		// A failed calendar/search must not disable independent rankings or stall their rotation.
		if (discoveryFailed && urls.length) discoveryFailed = false;
		for (const work of existing) if (work.sourceUrl) urls.push(work.sourceUrl);
		// Keep a bounded retry list in the same transaction as the lease history.
		// Two priority slots leave room for normal rotation even during an outage.
		const pending = new Set(bgm && row.enabled ? row.history[0]?.retry ?? [] : []);
		urls.unshift(...[...pending].slice(0, 2));
		for (const source of new Set(urls)) {
			attempts.push(source);
			await setTimeout(350);
			try {
				const data = await this.detail(row.provider, source);
				pending.delete(source);
				if (record(data).nsfw === true || record(data).sensitive === true) blocked.push(source);
				const item = readWork(row.provider, data);
				const parent = parents.get(source);
				if (parent && record(data).parent_uuid !== parent) {
					report.skipped++;
					continue;
				}
				if (item?.sourceUrl === source && (supplemental.has(source)
					? item.category === feed.category && item.year && item.cover && (!feed.year || item.year === feed.year)
					: bgm || existing.some(work => work.sourceUrl === source) || matchesWorkTerm(term, item))) items.push(item);
				else report.skipped++;
			} catch {
				if (bgm && row.enabled) {
					pending.delete(source);
					pending.add(source);
				}
				if (++report.failed >= 3) break;
			}
		}

		if (bgm && row.enabled) {
			for (const item of items) {
				if (item.category !== 'anime') continue;
				pending.add(item.sourceUrl);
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

		// Credit lookups have a separate budget and never hold a database lock.
		const casts = new Map<string, NonNullable<Awaited<ReturnType<typeof collectCast>>>>();
		if (bgm && row.enabled) {
			let budget = 8;
			for (const item of items) {
				if (budget < 2) break;
				if (item.category === 'music') continue;
				const previous = await worksRepo.findOne({
					where: { sourceUrl: item.sourceUrl }, select: { id: true, visible: true, castData: true },
				});
				if (previous && !previous.visible) continue;
				try {
					const credits = await collectCast(item.sourceUrl.split('/').pop()!, async url => {
						budget--;
						await setTimeout(600);
						return this.json(url);
					}, previous?.castData ?? [], Math.min(4, budget - 1));
					if (credits) casts.set(item.sourceUrl, credits);
				} catch {
					// A failed credit response must not replace a known cast or stall the catalogue.
					continue;
				}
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
				const tag = previous?.tag ?? item.tag;
				const aliases = item.aliases || previous?.aliases || '';
				const fields = {
					...item, tag, aliases, mediaInfo: item.mediaInfo || previous?.mediaInfo || '', categoryName: category.name, parent: category.parent,
					cover: item.cover || previous?.cover || '', description: item.description || previous?.description || '',
					releaseDate: item.releaseDate || previous?.releaseDate || '',
					year: item.year || previous?.year || 0, total: item.total || previous?.total || 0,
					syncedAt: new Date(),
				};
				if (previous) {
					for (const key of previous.lockedFields) Object.assign(fields, { [key]: previous[key] });
					const searchText = workSearchText({ ...fields, characters: previous.characters });
					const changed = await works.update({ id: previous.id, visible: true }, { ...fields, searchText });
					if (changed.affected) {
						await recheckLinks(manager, previous.id);
						report.updated++;
					} else {
						report.skipped++;
					}
				} else {
					const result = await storeCandidate(manager, item, category);
					if (result && result !== 'pending' && await works.existsBy({ id: result, sourceUrl: item.sourceUrl })) report.added++;
					else report.skipped++;
				}
			}
			for (const [sourceUrl, credits] of casts) {
				await works.update({ sourceUrl, visible: true }, credits);
			}
			for (const [sourceUrl, episodeSchedule] of schedules) {
				const update = await works.update({ sourceUrl, category: 'anime', visible: true }, { episodeSchedule });
				if (update.affected) report.schedules++;
			}
			const failures = report.failed || report.scheduleFailed ? row.failures + 1 : 0;
			const interval = failures ? Math.min(5 * 2 ** Math.min(failures - 1, 10), row.hours * 60) : row.hours * 60;
			await manager.update(MiWorkSync, { provider: row.provider }, {
				cursor: row.cursor + (discoveryFailed || (report.failed && !items.length) ? 0 : 1), failures, nextRun: new Date(Date.now() + interval * minute),
				history: [{ ...report, retry: [...pending].slice(0, 32) }, ...row.history.map(({ retry, ...entry }) => entry)].slice(0, 12),
			});
		});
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
		if (errors.length) throw new AggregateError(errors, 'Work synchronization failed');
	}
}
