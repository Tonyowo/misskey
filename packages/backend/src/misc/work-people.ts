/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { Credit, Volume } from './work-relations.js';
import type { WorkRole } from './work-cast.js';
import { portrait } from './work-cast.js';
import { record } from './work-source.js';
import { MiCommunityPerson } from '@/models/CommunityPerson.js';

export type PersonProfile = {
	key: string; name: string; localizedName: string; originalName: string;
	aliases: string[]; birthDate: string; summary: string; image: string; sourceUrl: string;
};

function clean(value: unknown, limit: number) {
	return typeof value === 'string' ? Array.from(value.replaceAll(String.fromCharCode(0), '').trim()).slice(0, limit).join('') : '';
}

function date(year: number, month?: number, day?: number) {
	if (!Number.isInteger(year) || year < 1000 || year > 9999) return '';
	if (month == null) return String(year);
	if (!Number.isInteger(month) || month < 1 || month > 12) return String(year);
	const mm = String(month).padStart(2, '0');
	if (day == null) return `${year}-${mm}`;
	if (!Number.isInteger(day) || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return `${year}-${mm}`;
	return `${year}-${mm}-${String(day).padStart(2, '0')}`;
}

export function validPersonKey(key: string) {
	return /^(?:bgm-[1-9][0-9]{0,9}|neo-[A-Za-z0-9]{22})$/.test(key);
}

export function normalizePersonTerm(value: string) {
	return value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ').slice(0, 120);
}

export function personSearchText(person: Pick<PersonProfile, 'name' | 'localizedName' | 'originalName' | 'aliases'>) {
	return [...new Set([person.name, person.localizedName, person.originalName, ...person.aliases].filter(Boolean))]
		.join(' ').normalize('NFKC').toLowerCase();
}

export function readPerson(key: string, input: unknown): PersonProfile | undefined {
	const id = /^bgm-([1-9][0-9]{0,9})$/.exec(key)?.[1];
	const row = record(input);
	if (!id || row.id !== Number(id) || row.type !== 1 || row.locked === true || row.nsfw === true || row.sensitive === true) return;
	const name = clean(row.name, 80);
	if (!name) return;
	const box = Array.isArray(row.infobox) ? row.infobox.map(record) : [];
	const field = (...keys: string[]) => box.find(entry => keys.includes(String(entry.key)))?.value;
	const aliases = new Set<string>();
	for (const keyName of ['别名', '別名']) {
		const value = box.find(entry => entry.key === keyName)?.value;
		if (Array.isArray(value)) {
			for (const item of value.slice(0, 12)) {
				const alias = clean(record(item).v ?? item, 80);
				if (alias) aliases.add(alias);
			}
		} else {
			for (const item of clean(value, 240).split(/[、,，/]/)) {
				if (item.trim()) aliases.add(item.trim());
			}
		}
	}
	const localizedName = clean(field('简体中文名', '簡體中文名'), 80);
	const originalName = clean(field('本名', '原名', '真名'), 80);
	for (const value of [name, localizedName, originalName]) {
		if (value) aliases.delete(value);
	}
	let birthDate = date(Number(row.birth_year), row.birth_mon == null ? undefined : Number(row.birth_mon), row.birth_day == null ? undefined : Number(row.birth_day));
	if (!birthDate) {
		const raw = clean(field('生日'), 24);
		// Keep a source year when the provider only knows the year. Never guess the missing fields.
		const match = /^([1-9]\d{3})(?:年(?:(\d{1,2})月(?:(\d{1,2})日)?)?|[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/.exec(raw);
		if (match) {
			const month = match[2] ?? match[4];
			const day = match[3] ?? match[5];
			birthDate = date(Number(match[1]), month ? Number(month) : undefined, day ? Number(day) : undefined);
		}
	}
	return {
		key, name, localizedName, originalName,
		aliases: [...aliases].slice(0, 8),
		birthDate,
		summary: clean(row.summary, 800),
		image: portrait(row.images),
		sourceUrl: 'https://bgm.tv/person/' + id,
	};
}

export function profileFromRow(row: MiCommunityPerson): PersonProfile {
	return {
		key: row.key, name: row.name, localizedName: row.localizedName, originalName: row.originalName,
		aliases: row.aliases ?? [], birthDate: row.birthDate, summary: row.summary, image: row.image, sourceUrl: row.sourceUrl,
	};
}

export function volumeFromRow(volume: Volume): Required<Volume> {
	return {
		...volume,
		releaseDate: volume.releaseDate ?? '',
		isbn: volume.isbn ?? '',
		pages: volume.pages ?? 0,
		summary: volume.summary ?? '',
	};
}

export async function indexPeople(manager: EntityManager, credits: Credit[] = [], cast: WorkRole[] = []) {
	const basic = new Map<string, { name: string; image: string }>();
	const add = (key: string, name: string, image = '') => {
		if (!validPersonKey(key) || !name) return;
		const current = basic.get(key);
		basic.set(key, { name: current?.name || name, image: current?.image || image });
	};
	for (const credit of credits) add(credit.key, credit.name, credit.image);
	for (const role of cast) {
		for (const actor of role.actors) add('bgm-' + actor.id, actor.name, actor.image);
	}
	if (!basic.size) return;
	const repo = manager.getRepository(MiCommunityPerson);
	const existing = new Map((await repo.findBy({ key: In([...basic.keys()]) })).map(row => [row.key, row]));
	const rows: MiCommunityPerson[] = [];
	for (const [key, value] of basic) {
		const row = existing.get(key) ?? repo.create({
			key, name: '', localizedName: '', originalName: '', aliases: [], birthDate: '',
			image: '', summary: '', sourceUrl: '', searchText: '', fetchedAt: null, sourceAvailable: false,
		});
		row.name = value.name;
		row.image = value.image || row.image;
		row.searchText = personSearchText(profileFromRow(row));
		rows.push(row);
	}
	await repo.save(rows);
}
