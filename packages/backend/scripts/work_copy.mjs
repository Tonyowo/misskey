/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import pg from 'pg';
import { loadConfig } from '../built/config.js';

// A rehearsal must never fall back to the application's public schema.
export async function connectCopy(schema) {
	const { db } = loadConfig();
	if (!/^kuping_copy_[a-z0-9_]{1,40}$/.test(schema) || !['127.0.0.1', '::1'].includes(db.host)) {
		throw new Error('Expected loopback database and kuping_copy_* schema');
	}
	const client = new pg.Client({
		host: db.host, port: db.port, user: db.user, password: db.pass, database: db.db,
		connectionTimeoutMillis: 5000, options: '-c search_path=' + schema + ' -c lock_timeout=3000',
	});
	await client.connect();
	try {
		await client.query('SELECT id FROM community_work LIMIT 0');
		return client;
	} catch (error) {
		await client.end();
		throw error;
	}
}
