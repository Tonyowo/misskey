/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { compatibleEdition, supplementMedia } from '../src/misc/work-details.ts';
import { readWork } from '../src/misc/work-source.ts';
import { connectCopy } from './work_copy.mjs';

const { values: args } = parseArgs({ options: {
	schema: { type: 'string' }, cache: { type: 'string' }, run: { type: 'string' },
	apply: { type: 'boolean' }, rollback: { type: 'boolean' },
	limit: { type: 'string', default: '20' }, interval: { type: 'string', default: '1000' },
} });
const limit = Number(args.limit);
const interval = Number(args.interval);
if (!args.run || !/^[a-zA-Z0-9_-]{1,60}$/.test(args.run) || (!args.rollback && !args.cache) ||
	(args.rollback && args.apply) || !Number.isInteger(limit) || limit < 1 || limit > 500 ||
	!Number.isInteger(interval) || interval < 350 || interval > 60000) {
	throw new Error('Use --schema kuping_copy_NAME --run ID --cache DIR [--apply | --rollback] [--limit 1..500] [--interval 350..60000]');
}

const columns = ['aliases', 'cover', 'description', 'year', 'releaseDate', 'total', 'mediaInfo', 'searchText'];
const eligible = `s.visible AND NOT s."adminHidden" AND NOT s."sourceBlocked" AND s."sourceUrl" IS NOT NULL
	AND (s."matchState" IN ('single','separate') OR (s."matchState" = 'linked' AND EXISTS (
		SELECT 1 FROM community_work w WHERE w.id = s."matchId" AND w.visible AND NOT w."adminHidden"
		AND NOT w."sourceBlocked" AND w."matchState" IN ('single','separate') AND w.category = s.category)))`;

async function cached(url) {
	const match = /^https:\/\/(?:bgm\.tv\/subject\/(\d+)|neodb\.social\/(?:movie|tv\/season|album|book|game)\/([a-zA-Z0-9]{22}))$/.exec(url);
	if (!match) return null;
	const provider = match[1] ? 'bangumi' : 'neodb';
	const file = join(args.cache, provider + '-' + (match[1] ?? match[2]) + '.json');
	const data = JSON.parse(await readFile(file, 'utf8'));
	if (!data || data.locked) return null;
	return readWork(provider, data);
}

function patchFor(row, item) {
	if (!item || item.sourceUrl !== row.sourceUrl || !compatibleEdition(row, item, 'refresh')) return null;
	const patch = {};
	for (const key of columns) {
		if (key === 'searchText' || row.lockedFields.includes(key === 'releaseDate' ? 'year' : key)) continue;
		if (key === 'mediaInfo') {
			const value = supplementMedia(row.mediaInfo, item.mediaInfo);
			if (value !== row.mediaInfo) patch.mediaInfo = value;
		} else if (!row[key] && item[key]) {
			if (key === 'total' && item.total < row.episodes) continue;
			if (key === 'releaseDate' && row.year && !item.releaseDate.startsWith(row.year + '-')) continue;
			if (key === 'year' && row.releaseDate && !row.releaseDate.startsWith(item.year + '-')) continue;
			patch[key] = item[key];
		}
	}
	if (patch.aliases || patch.mediaInfo) {
		patch.searchText = [row.tag, row.title, patch.aliases ?? row.aliases, patch.mediaInfo ?? row.mediaInfo, ...row.characters]
			.join(' ').normalize('NFKC').toLowerCase();
	}
	return patch;
}

// Freeze only records for which a local response was supplied. Missing files
// after initialization are retryable, just like a truncated cache entry.
const files = args.rollback ? [] : await readdir(args.cache);
const supplied = `(CASE WHEN s."sourceUrl" LIKE 'https://bgm.tv/subject/%' THEN 'bangumi-' ELSE 'neodb-' END
	|| regexp_replace(s."sourceUrl", '^.*/', '') || '.json') = ANY($2::text[])`;
const db = await connectCopy(args.schema);
const report = { interval, limit, run: args.run, mode: args.rollback ? 'rollback' : args.apply ? 'apply' : 'preview', attempted: 0, results: {}, fields: {} };

async function write(id, patch) {
	const keys = Object.keys(patch);
	if (!keys.length || keys.some(key => !columns.includes(key))) throw new Error('Invalid patch');
	const set = keys.map((key, i) => '"' + key + '" = $' + (i + 2)).join(', ');
	await db.query('UPDATE community_work SET ' + set + ' WHERE id = $1', [id, ...Object.values(patch)]);
}

async function processOne(job) {
	let item;
	let failed = false;
	if (!args.rollback) {
		try {
			item = await cached(job.url);
		} catch (error) {
			if (!(error instanceof SyntaxError) && !error.code) throw error;
			failed = true;
		}
	}
	await db.query(args.apply || args.rollback ? 'BEGIN' : 'BEGIN READ ONLY');
	try {
		const { rows: [row] } = await db.query(`SELECT s.*, (${eligible}) AS eligible FROM community_work s
			WHERE s.id = $1 ${args.apply || args.rollback ? 'FOR UPDATE' : ''}`, [job.id]);
		let status = 'skipped';
		let before = null;
		if (args.rollback) {
			status = 'conflict';
			// Compare in Postgres to retain sub-millisecond timestamps and JSON precision.
			const { rowCount } = await db.query(`SELECT 1 FROM community_work s JOIN work_backfill j ON j.id=s.id
				WHERE j.run=$1 AND s.id=$2 AND to_jsonb(s)=j.after_row`, [args.run, job.id]);
			if (rowCount) {
				await write(job.id, job.before_patch);
				status = 'restored';
			}
		} else if (row?.eligible && row.sourceUrl === job.url) {
			if (failed) {
				status = job.attempts >= 3 ? 'failed' : 'retry';
			} else {
				const patch = patchFor(row, item);
				if (patch && Object.keys(patch).length) {
					before = Object.fromEntries(Object.keys(patch).map(key => [key, row[key]]));
					for (const key of Object.keys(patch)) report.fields[key] = (report.fields[key] ?? 0) + 1;
					if (args.apply) await write(job.id, patch);
					status = 'changed';
				} else if (patch) status = 'unchanged';
			}
		}
		if (args.rollback) {
			await db.query('UPDATE work_backfill SET status=$3 WHERE run=$1 AND id=$2', [args.run, job.id, status]);
		} else if (args.apply) {
			await db.query(`UPDATE work_backfill SET status=$3, before_patch=$4, attempts=attempts+1,
				after_row=CASE WHEN $3='changed' THEN (SELECT to_jsonb(s) FROM community_work s WHERE s.id=$2) END,
				due=clock_timestamp()+make_interval(secs => 5 * power(2, attempts)) WHERE run=$1 AND id=$2`,
			[args.run, job.id, status, before]);
		}
		await db.query('COMMIT');
		report.results[status] = (report.results[status] ?? 0) + 1;
		report.attempted++;
	} catch (error) {
		await db.query('ROLLBACK');
		throw error;
	}
}

try {
	const { rows: [lock] } = await db.query('SELECT pg_try_advisory_lock(hashtext(current_schema())) AS acquired');
	if (!lock.acquired) throw new Error('Another rehearsal is active');
	let jobs;
	if (!args.apply && !args.rollback) {
		jobs = (await db.query(`SELECT s.id, s."sourceUrl" AS url, 0 AS attempts FROM community_work s
			WHERE ${eligible} AND ${supplied} ORDER BY s.id LIMIT $1`, [limit, files])).rows;
	} else {
		if (args.apply) {
			await db.query(`CREATE TABLE IF NOT EXISTS work_backfill (
				run text, id uuid, url text NOT NULL, status text DEFAULT 'pending', attempts int DEFAULT 0,
				due timestamptz DEFAULT now(), before_patch jsonb, after_row jsonb, PRIMARY KEY(run,id))`);
			await db.query(`INSERT INTO work_backfill(run,id,url) SELECT $1,s.id,s."sourceUrl" FROM community_work s
				WHERE ${eligible} AND ${supplied} AND NOT EXISTS (SELECT 1 FROM work_backfill WHERE run=$1)`, [args.run, files]);
		} else {
			await db.query("UPDATE work_backfill SET status='cancelled' WHERE run=$1 AND status IN ('pending','retry')", [args.run]);
		}
		const condition = args.rollback ? "status='changed'" : "status IN ('pending','retry') AND due <= now()";
		jobs = (await db.query(`SELECT id,url,attempts,before_patch FROM work_backfill WHERE run=$1 AND ${condition} ORDER BY due,id LIMIT $2`, [args.run, limit])).rows;
	}
	for (const job of jobs) {
		// Also pace the first attempt after a restart. Never sleep under a row lock.
		await sleep(interval);
		await processOne(job);
	}
	if (args.apply || args.rollback) {
		report.checkpoint = (await db.query(`SELECT status, count(*)::int AS count,
			min(due) FILTER (WHERE status='retry') AS retry_at FROM work_backfill WHERE run=$1 GROUP BY status ORDER BY status`, [args.run])).rows;
		if (report.checkpoint.some(row => ['failed', 'conflict'].includes(row.status))) process.exitCode = 2;
	}
	console.log(JSON.stringify(report, null, 2));
} finally {
	await db.end();
}
