/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { record } from './work-source.js';
import { voiceVerificationsFor, type VoiceReviews, type VoiceVerification } from './work-voice-verifications.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const numberId = { type: 'integer', optional: false, nullable: false } as const;

export type WorkRoleActor = {
	id: number;
	name: string;
	image?: string;
	creditType?: string;
	creditConflicts?: string[];
	creditSource?: string;
	creditFetchedAt?: string;
	voiceVerifications?: VoiceVerification[];
};

export const roleSchema = {
	type: 'object', optional: false, nullable: false,
	properties: {
		id: numberId, name: text, original: text, image: text, summary: text,
		main: { type: 'boolean', optional: false, nullable: false },
		actors: {
			type: 'array', optional: false, nullable: false,
			items: {
				type: 'object', optional: false, nullable: false,
				properties: {
					id: numberId, name: text,
					image: { ...text, optional: true },
					creditType: { ...text, optional: true },
					creditSource: { ...text, optional: true },
					creditFetchedAt: { ...text, optional: true },
					voiceVerifications: {
						type: 'array', optional: true, nullable: false,
						items: {
							type: 'object', optional: false, nullable: false,
							properties: {
								edition: text,
								source: text,
								evidence: text,
								sourceUrl: text,
								checkedOn: text,
							},
						},
					},
				},
			},
		},
	},
} as const;

export type WorkRole = {
	id: number; name: string; original: string; image: string; summary: string; main: boolean;
	actors: WorkRoleActor[];
};

function clean(s: unknown, limit = 64) {
	return typeof s === 'string' ? Array.from(s.replaceAll(String.fromCharCode(0), '').trim()).slice(0, limit).join('') : '';
}

function validId(id: unknown): id is number {
	return typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 2147483647;
}

function cleanCreditType(value: unknown) {
	const type = clean(value, 16).normalize('NFKC');
	return /^(?:CV|[\p{Script=Latin}\p{Script=Han}]{1,4}配)$/u.test(type) ? type : undefined;
}

export type WorkCreditEvidence = {
	type: string;
	source?: string;
	fetchedAt?: string;
};

function actorCreditKey(roleId: number, actorId: number) {
	return `${roleId}:${actorId}`;
}

function cleanCreditSource(value: unknown) {
	if (typeof value !== 'string') return undefined;
	return /^https:\/\/bgm\.tv\/subject\/[1-9]\d*\/characters$/.test(value) ? value : undefined;
}

function cleanCreditFetchedAt(value: unknown) {
	if (typeof value !== 'string') return undefined;
	const timestamp = Date.parse(value);
	return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value ? value : undefined;
}

function withoutVoiceVerifications(role: WorkRole): WorkRole {
	return {
		...role,
		actors: role.actors.map(actor => {
			const base = { ...actor } as WorkRoleActor & { voiceVerification?: unknown };
			delete base.voiceVerifications;
			delete base.voiceVerification;
			return base;
		}),
	};
}

// Curated edition evidence is derived when a response uses the character list
// from an identified source. It is never written into castData, so a changed
// source link or an unrelated work using the same integer IDs cannot inherit it.
export function withVoiceVerifications(cast: WorkRole[], sourceUrl: string | null | undefined, reviews?: VoiceReviews | null): WorkRole[] {
	const subject = /^https:\/\/bgm\.tv\/subject\/([1-9]\d*)$/.exec(sourceUrl ?? '')?.[1];
	return cast.map(role => {
		const cleanRole = withoutVoiceVerifications(role);
		for (const actor of cleanRole.actors) delete actor.creditConflicts;
		if (!subject) return cleanRole;
		return {
			...cleanRole,
			actors: cleanRole.actors.map(actor => {
				const voiceVerifications = reviews?.[`${subject}:${cleanRole.id}:${actor.id}`] ?? voiceVerificationsFor(subject, cleanRole.id, actor.id);
				return voiceVerifications.length
					? { ...actor, voiceVerifications: voiceVerifications.map(item => ({ ...item })) }
					: actor;
			}),
		};
	});
}

function previousCreditTypes(previous: WorkRole[]) {
	const types = new Map<string, WorkCreditEvidence>();
	for (const role of previous) {
		for (const actor of role.actors) {
			const creditType = cleanCreditType(actor.creditType);
			if (!creditType) continue;
			const source = cleanCreditSource(actor.creditSource);
			const fetchedAt = source ? cleanCreditFetchedAt(actor.creditFetchedAt) : undefined;
			types.set(actorCreditKey(role.id, actor.id), {
				type: creditType,
				...(source ? { source } : {}),
				...(fetchedAt ? { fetchedAt } : {}),
			});
		}
	}
	return types;
}

/**
 * Bangumi's public character page preserves the contributor-entered credit type
 * for each character/actor relation (for example CV, 中配 or 台配). Its JSON API
 * currently omits that field. Keep the source label verbatim and never infer a
 * language or region when the page does not provide one.
 */
export function readCastCreditTypes(html: unknown) {
	return readCastCreditPage(html).types;
}

function readCastCreditPage(html: unknown) {
	const types = new Map<string, string>();
	const conflicts = new Map<string, string[]>();
	let relations = 0;
	if (typeof html !== 'string') return { types, relations, conflicts };
	const roles = /<a\s+name="id_(\d+)"><\/a>([\s\S]*?)(?=<a\s+name="id_\d+"><\/a>|$)/gi;
	for (const role of html.matchAll(roles)) {
		const roleId = Number(role[1]);
		if (!validId(roleId)) continue;
		const block = role[2];
		const badges = [...block.matchAll(/<div\b[^>]*\bclass="[^"]*\bactorBadge\b[^"]*"[^>]*>/gi)];
		for (let index = 0; index < badges.length; index++) {
			const badge = badges[index];
			const start = (badge.index ?? 0) + badge[0].length;
			const end = badges[index + 1]?.index ?? block.length;
			const label = /(?:att|attr)-rlt-type-name=(?:"([^"]+)"|'([^']+)')/i.exec(badge[0]);
			const actor = /<a\b[^>]*\bhref=(?:"\/person\/(\d+)"|'\/person\/(\d+)')[^>]*>/i.exec(block.slice(start, end));
			if (!actor) continue;
			const actorId = Number(actor[1] ?? actor[2]);
			if (!validId(actorId)) continue;
			relations++;
			const creditType = cleanCreditType(label?.[1] ?? label?.[2]);
			if (!creditType) continue;
			const key = actorCreditKey(roleId, actorId);
			const first = types.get(key);
			if (first && first !== creditType) {
				const labels = conflicts.get(key) ?? [first];
				if (!labels.includes(creditType) && labels.length < 8) labels.push(creditType);
				conflicts.set(key, labels);
			} else types.set(key, creditType);
		}
	}
	for (const key of conflicts.keys()) types.delete(key);
	return { types, relations, conflicts };
}

export function portrait(images: unknown) {
	const image = clean(record(images).medium, 250);
	return /^https:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/crt\/[a-z]\/\w+\/\w+\/[\w-]+\.(?:jpg|jpeg|png|webp)(?:\?r=\d{1,16})?$/i.test(image) ? image : '';
}

export function castFields(castData: WorkRole[]) {
	return {
		castData, castIds: castData.map(role => role.id),
		castSearch: castData.flatMap(r => [r.name, r.original, ...r.actors.map(a => a.name)]).join(' ').normalize('NFKC').toLowerCase(),
	};
}

// Credits belong to this subject only. Never copy voice actors across adaptations.
export function readCast(
	input: unknown,
	profiles: Map<number, unknown>,
	creditTypes: Map<string, string | WorkCreditEvidence> = new Map(),
): WorkRole[] {
	if (!Array.isArray(input)) throw new Error('Invalid credits');
	const roles = new Map<number, WorkRole>();
	for (const value of input) {
		const row = record(value);
		if (!validId(row.id) || roles.has(row.id) || row.type !== 1 || row.nsfw || row.locked) continue;
		const person = record(profiles.get(row.id));
		if (person.id !== row.id || person.nsfw !== false || person.locked || person.type !== 1) continue;
		const original = clean(person.name);
		if (!original) continue;
		const box = Array.isArray(person.infobox) ? person.infobox.map(record) : [];
		const name = clean(box.find(x => x.key === '简体中文名')?.value) || original;
		const actors = new Map<number, WorkRole['actors'][number]>();
		for (const a of Array.isArray(row.actors) ? row.actors.map(record) : []) {
			if (!validId(a.id) || a.locked || a.nsfw || a.sensitive || !clean(a.name)) continue;
			const image = portrait(a.images);
			const evidence = creditTypes.get(actorCreditKey(row.id, a.id));
			const value = typeof evidence === 'string' ? { type: evidence } : evidence;
			const creditType = cleanCreditType(value?.type);
			const creditSource = creditType ? cleanCreditSource(value?.source) : undefined;
			const creditFetchedAt = creditSource ? cleanCreditFetchedAt(value?.fetchedAt) : undefined;
			actors.set(a.id, {
				id: a.id, name: clean(a.name),
				...(image ? { image } : {}),
				...(creditType ? { creditType } : {}),
				...(creditSource ? { creditSource } : {}),
				...(creditFetchedAt ? { creditFetchedAt } : {}),
			});
			if (actors.size >= 6) break;
		}
		roles.set(row.id, {
			id: row.id, name, original, main: row.relation === '主角',
			image: portrait(person.images),
			summary: clean(person.summary, 420),
			actors: [...actors.values()],
		});
		if (roles.size >= 16) break;
	}
	return [...roles.values()].sort((a, b) => Number(b.main) - Number(a.main));
}

export async function collectCast(
	subject: string,
	request: (url: string) => Promise<unknown>,
	previous: WorkRole[],
	limit: number,
	requestCreditTypes?: (url: string) => Promise<unknown>,
) {
	if (!/^[1-9]\d*$/.test(subject)) throw new Error('Invalid subject');
	const credits = await request('https://api.bgm.tv/v0/subjects/' + subject + '/characters');
	if (!Array.isArray(credits) || !credits.length) return null;
	let creditTypes = previousCreditTypes(previous);
	let conflicts = new Map<string, string[]>();
	for (const role of previous) {
		for (const actor of role.actors) {
			if (actor.creditConflicts) conflicts.set(actorCreditKey(role.id, actor.id), actor.creditConflicts);
		}
	}
	const creditSource = 'https://bgm.tv/subject/' + subject + '/characters';
	if (requestCreditTypes && credits.some(value => {
		const actors = record(value).actors;
		return Array.isArray(actors) && actors.length > 0;
	})) {
		try {
			const page = readCastCreditPage(await requestCreditTypes(creditSource));
			// An unexpected markup change must not erase labels learned earlier.
			if (page.relations) {
				conflicts = page.conflicts;
				const fetchedAt = new Date().toISOString();
				creditTypes = new Map([...page.types].map(([key, type]) => [key, { type, source: creditSource, fetchedAt }]));
			}
		} catch {
			// Relation labels are supplementary; keep the existing cast on an outage.
		}
	}
	const profiles = new Map<number, unknown>();
	const old = new Map(previous.map(role => [role.id, withoutVoiceVerifications(role)]));
	const rows = credits.map(record).filter(r => r.type === 1 && validId(r.id)).slice(0, 16);
	if (!rows.length) return null;
	const eligible = rows.filter(r => !r.locked && !r.nsfw);
	const cached = eligible.filter(r => old.has(Number(r.id)));
	const fresh = eligible.filter(r => !old.has(Number(r.id)));
	// Recheck previously published profiles too. Rotate independently of the subject FIFO.
	const start = Math.floor(Date.now() / 86400000) % Math.max(1, cached.length);
	const ordered = [...cached.slice(start), ...cached.slice(0, start)];
	const queue = [...ordered.slice(0, 1), ...fresh, ...ordered.slice(1)];
	for (const item of queue.slice(0, limit)) {
		const detail = record(await request('https://api.bgm.tv/v0/characters/' + String(item.id)));
		if (!validId(detail.id) || detail.id !== item.id || typeof detail.nsfw !== 'boolean' || detail.type !== 1) throw new Error('Invalid character');
		profiles.set(detail.id, detail);
	}
	const updated = new Map(readCast(rows, profiles, creditTypes).map(r => [r.id, r]));
	for (const role of updated.values()) {
		for (const actor of role.actors) {
			const labels = conflicts.get(actorCreditKey(role.id, actor.id));
			if (labels) actor.creditConflicts = labels;
		}
	}
	const cast: WorkRole[] = [];
	for (const row of eligible) {
		const id = Number(row.id);
		const role = profiles.has(id) ? updated.get(id) : old.get(id);
		if (role && !cast.some(r => r.id === id)) cast.push(role);
	}
	return castFields(cast);
}

export const voiceIssueKinds = ['conflict', 'missing', 'ambiguous'] as const;

export function voiceIssues(cast: WorkRole[], url: string | null, reviews: VoiceReviews | null) {
	const subject = url?.split('/').at(-1);
	const issues: { key: string; role: string; actor: string; labels: string[]; kind: typeof voiceIssueKinds[number] }[] = [];
	const effective = withVoiceVerifications(cast, url, reviews);
	for (const [i, role] of cast.entries()) {
		for (const [j, actor] of role.actors.entries()) {
			const key = `${subject}:${role.id}:${actor.id}`;
			const records = effective[i].actors[j].voiceVerifications ?? [];
			const manual = reviews?.[key];
			if (manual?.length === 0) continue;
			const labels = actor.creditConflicts ?? (actor.creditType ? [actor.creditType] : []);
			const pair = { key, role: role.name, actor: actor.name, labels };
			if (!manual && labels.length > 1) {
				issues.push({ ...pair, kind: 'conflict' });
			} else if (records.some(item => item.evidence === 'source-needed' &&
				!records.some(other => other.edition === item.edition && other.evidence !== 'source-needed'))) {
				issues.push({ ...pair, kind: 'missing' });
			} else if (!records.length && (!actor.creditType || /^(CV|中配|台配|国配|國配|臺配)$/i.test(actor.creditType))) {
				issues.push({ ...pair, kind: 'ambiguous' });
			}
		}
	}
	return issues;
}
