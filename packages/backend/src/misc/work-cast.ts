/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { record } from './work-source.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const numberId = { type: 'integer', optional: false, nullable: false } as const;

export const roleSchema = {
	type: 'object', optional: false, nullable: false,
	properties: {
		id: numberId, name: text, original: text, image: text, summary: text,
		main: { type: 'boolean', optional: false, nullable: false },
		actors: {
			type: 'array', optional: false, nullable: false,
			items: { type: 'object', optional: false, nullable: false, properties: { id: numberId, name: text } },
		},
	},
} as const;

export type WorkRole = {
	id: number; name: string; original: string; image: string; summary: string; main: boolean;
	actors: { id: number; name: string }[];
};

function clean(s: unknown, limit = 64) {
	return typeof s === 'string' ? Array.from(s.replaceAll(String.fromCharCode(0), '').trim()).slice(0, limit).join('') : '';
}

function validId(id: unknown): id is number {
	return typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 2147483647;
}

export function castFields(castData: WorkRole[]) {
	return {
		castData, castIds: castData.map(role => role.id),
		castSearch: castData.flatMap(r => [r.name, r.original, ...r.actors.map(a => a.name)]).join(' ').normalize('NFKC').toLowerCase(),
	};
}

// Credits belong to this subject only. Never copy voice actors across adaptations.
export function readCast(input: unknown, profiles: Map<number, unknown>): WorkRole[] {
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
		const image = clean(record(person.images).medium, 250);
		const actors = new Map<number, string>();
		for (const a of Array.isArray(row.actors) ? row.actors.map(record) : []) {
			if (validId(a.id) && !a.locked && !a.nsfw && clean(a.name)) actors.set(a.id, clean(a.name));
			if (actors.size >= 6) break;
		}
		roles.set(row.id, {
			id: row.id, name, original, main: row.relation === '主角',
			image: /^https:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/crt\/[a-z]\/\w+\/\w+\/[\w-]+\.(?:jpg|jpeg|png|webp)(?:\?r=\d{1,16})?$/i.test(image) ? image : '',
			summary: clean(person.summary, 420),
			actors: [...actors].map(([id, actor]) => ({ id, name: actor })),
		});
		if (roles.size >= 16) break;
	}
	return [...roles.values()].sort((a, b) => Number(b.main) - Number(a.main));
}

export async function collectCast(subject: string, request: (url: string) => Promise<unknown>, previous: WorkRole[], limit: number) {
	if (!/^[1-9]\d*$/.test(subject)) throw new Error('Invalid subject');
	const credits = await request('https://api.bgm.tv/v0/subjects/' + subject + '/characters');
	if (!Array.isArray(credits) || !credits.length) return null;
	const profiles = new Map<number, unknown>();
	const old = new Map(previous.map(role => [role.id, role]));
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
	const updated = new Map(readCast(rows, profiles).map(r => [r.id, r]));
	const cast: WorkRole[] = [];
	for (const row of eligible) {
		const id = Number(row.id);
		const role = profiles.has(id) ? updated.get(id) : old.get(id);
		if (role && !cast.some(r => r.id === id)) cast.push(role);
	}
	return castFields(cast);
}
