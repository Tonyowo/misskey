/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import { loadConfig } from '../built/config.js';

test('local backfill resumes, backs off and rolls back only untouched rows', async t => {
	assert.equal(process.env.MISSKEY_CONFIG_YML, 'test.yml');
	const { db } = loadConfig();
	assert.equal(db.host, '127.0.0.1');
	const client = new pg.Client({ host: db.host, port: db.port, database: db.db, user: db.user, password: db.pass });
	await client.connect();
	const schema = 'kuping_copy_' + randomUUID().replaceAll('-', '');
	const cache = await mkdtemp(join(tmpdir(), 'kuping-test-'));
	t.after(async () => {
		await client.end();
		await rm(cache, { recursive: true });
	});
	await client.query('CREATE SCHEMA ' + schema);
	try {
		await client.query('SET search_path = ' + schema);
		await client.query('CREATE TABLE community_work (LIKE public.community_work INCLUDING DEFAULTS INCLUDING INDEXES)');
		for (let i = 1; i <= 6; i++) {
			await client.query(`INSERT INTO community_work (id,"sourceUrl",tag,title,category,parent,"categoryName",aliases,
				cover,description,year,total,episodes,characters,featured,visible,"searchText",position,"lockedFields")
				VALUES ($1,$2,$3,'星月','anime','','动画','','','',0,0,0,'{}',false,$4,'original',1,$5)`,
			['00000000-0000-4000-8000-00000000000' + i, 'https://bgm.tv/subject/' + i, 'test' + i, i !== 4, i === 3 ? ['year'] : []]);
			await writeFile(join(cache, 'bangumi-' + i + '.json'), i === 6 ? '{' : JSON.stringify({
				id: i === 5 ? 77 : i, type: 2, nsfw: false, name: '星月', date: '2025-01-01',
			}));
		}

		function run(options, code = 0) {
			const proc = spawnSync(process.execPath, ['scripts/backfill_work_details.mjs', '--schema', schema, '--run', 'test',
				'--cache', cache, '--interval', '350', ...options], { encoding: 'utf8' });
			assert.equal(proc.status, code, proc.stderr);
			return JSON.parse(proc.stdout);
		}

		const years = async () => (await client.query('SELECT year FROM community_work ORDER BY id')).rows.map(w => w.year);
		assert.equal(run([]).attempted, 5);
		assert.deepEqual(await years(), [0, 0, 0, 0, 0, 0]);
		const start = Date.now();
		assert.equal(run(['--apply', '--limit', '2']).results.changed, 2);
		assert.ok(Date.now() - start >= 700);
		assert.deepEqual(run(['--apply']).results, { unchanged: 1, skipped: 1, retry: 1 });
		assert.deepEqual(await years(), [2025, 2025, 0, 0, 0, 0]);
		for (const delay of [5, 10, 20]) {
			assert.equal(run(['--apply']).attempted, 0);
			const { rows: [row] } = await client.query("SELECT extract(epoch FROM due-now())::float8 AS remaining FROM work_backfill WHERE status='retry'");
			assert.ok(row.remaining > delay / 2 && row.remaining <= delay);
			await client.query("UPDATE work_backfill SET due=now() WHERE status='retry'");
			run(['--apply'], delay === 20 ? 2 : 0);
		}
		assert.equal(run(['--apply'], 2).attempted, 0);
		await client.query("UPDATE community_work SET year=2026 WHERE tag='test2'");
		assert.deepEqual(run(['--rollback'], 2).results, { restored: 1, conflict: 1 });
		assert.deepEqual(await years(), [0, 2026, 0, 0, 0, 0]);
		assert.equal(run(['--rollback'], 2).attempted, 0);
	} finally {
		await client.query('DROP SCHEMA ' + schema + ' CASCADE');
	}
});
