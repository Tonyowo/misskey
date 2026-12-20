/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Run against a catalogue copy. No provider requests, writes, titles or IDs in the report.
import pg from 'pg';
import { connectCopy } from './work_copy.mjs';
import { loadConfig } from '../built/config.js';
import { workDetails } from '../src/misc/work-details.ts';

const { db } = loadConfig();
const schema = process.argv[2];
const client = schema ? await connectCopy(schema) : new pg.Client({
	host: db.host, port: db.port, user: db.user, password: db.pass, database: db.db,
	...db.extra, connectionTimeoutMillis: 5000,
});

const groups = new Map();

function count(primary, linked) {
	const fields = ['year', 'cover', 'description', 'mediaInfo'];
	if (['anime', 'tv'].includes(primary.category)) fields.push('total');
	if (['anime', 'game', 'manga', 'novel'].includes(primary.category)) fields.push('cast');
	const group = groups.get(primary.category) ?? {
		primary: 0, linked: 0, lockedPrimary: 0, lockedLinked: 0, supplemented: 0, missing: {},
	};
	groups.set(primary.category, group);
	group.primary++;
	group.linked += linked.length;
	if (primary.lockedFields.length) group.lockedPrimary++;
	group.lockedLinked += linked.filter(row => row.lockedFields.length).length;
	const details = workDetails(primary, linked);
	if (details.fieldSources.length) group.supplemented++;
	for (const field of fields) {
		const missing = group.missing[field] ??= { raw: 0, effective: 0, lockedBlank: 0 };
		if (field === 'cast' ? !primary.castData?.length : !primary[field]) missing.raw++;
		if (field === 'cast' ? !details.cast.length : !details[field]) {
			missing.effective++;
			if (primary.lockedFields.includes(field)) missing.lockedBlank++;
		}
	}
}

try {
	if (!schema) await client.connect();
	await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
	await client.query(`DECLARE works NO SCROLL CURSOR FOR
		SELECT w.id AS main, s.id, s.title, s.category, s.year, s.total, s.episodes, s."mediaInfo",
			s."lockedFields", s."sourceUrl", s.cover, s.description, s.aliases, s."releaseDate",
			CASE WHEN jsonb_array_length(s."castData") > 0 THEN '[1]'::jsonb END AS "castData"
		FROM community_work w JOIN community_work s
			ON s.id = w.id OR (s."matchId" = w.id AND s."matchState" = 'linked')
		WHERE w.visible AND w."matchState" IN ('single', 'separate') AND s.visible
		ORDER BY w.id, (s.id = w.id) DESC, s.id`);
	let primary;
	let linked = [];
	while (true) {
		const { rows } = await client.query('FETCH 250 FROM works');
		if (!rows.length) break;
		for (const row of rows) {
			if (row.id === row.main) {
				if (primary) count(primary, linked);
				primary = row;
				linked = [];
			} else {
				linked.push(row);
			}
		}
	}
	if (primary) count(primary, linked);
	await client.query('COMMIT');
	for (const group of groups.values()) {
		for (const field of Object.values(group.missing)) {
			field.rawRate = field.raw / group.primary;
			field.effectiveRate = field.effective / group.primary;
		}
	}
	console.log(JSON.stringify(Object.fromEntries(groups), null, 2));
} finally {
	await client.end();
}
