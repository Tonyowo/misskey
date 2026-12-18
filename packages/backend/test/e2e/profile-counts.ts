/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { loadConfig } from '@/config.js';
import { reconcileProfileCounts } from '@/boot/user-note-count-repair.js';
import { api, post, signup } from '../utils.js';

const { db } = loadConfig();
const client = new pg.Client({ host: db.host, port: db.port, database: db.db, user: db.user, password: db.pass });
beforeAll(async () => {
	await client.connect();
	await signup({ username: 'root' });
});
afterAll(async () => { await client.end(); });

async function counts(id: string) {
	const { body } = await api('users/show', { userId: id });
	return [body.notesCount, body.followingCount, body.followersCount];
}

async function storedCounts(id: string) {
	const { rows: [row] } = await client.query('SELECT "notesCount", "followingCount", "followersCount" FROM "user" WHERE id=$1', [id]);
	return [row.notesCount, row.followingCount, row.followersCount];
}

test('upgrade the historical trigger before repairing local counters, including zero and private posts', async () => {
	const author = await signup();
	const empty = await signup();
	const remote = await signup();
	await client.query(`UPDATE "user" SET host='remote.example', "notesCount"=91, "followingCount"=92, "followersCount"=93 WHERE id=$1`, [remote.id]);
	await client.query(`
		CREATE OR REPLACE FUNCTION sync_user_notes_count() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN
			UPDATE "user" SET "notesCount"=(SELECT count(*) FROM note WHERE "userId"=NEW."userId") WHERE id=NEW."userId";
			RETURN NULL;
		END $$;
		CREATE TRIGGER notes_insert_delete AFTER INSERT OR DELETE ON note FOR EACH ROW EXECUTE FUNCTION sync_user_notes_count();
	`);
	const first = await post(author, { text: 'old' });
	// The legacy trigger double-counts writes, but local profiles count actual rows.
	expect(await storedCounts(author.id)).toEqual([2, 0, 0]);
	expect(await counts(author.id)).toEqual([1, 0, 0]);
	await api('notes/delete', { noteId: first.id }, author);
	expect(await storedCounts(author.id)).toEqual([1, 0, 0]);
	expect(await counts(author.id)).toEqual([0, 0, 0]);
	await expect(reconcileProfileCounts(client, true)).rejects.toThrow('legacy');
	const upgrade = await readFile('scripts/remove_legacy_notes_trigger.sql', 'utf8');
	await client.query(upgrade);
	await client.query(upgrade);
	await post(author, { text: 'hidden', visibility: 'followers' });
	await client.query('UPDATE "user" SET "followingCount"=7, "followersCount"=9, "notesCount"=8 WHERE id=$1', [empty.id]);
	const audit = await reconcileProfileCounts(client);
	expect(audit.differences).toEqual({ notesCount: 2, followingCount: 1, followersCount: 1 });
	expect(await storedCounts(empty.id)).toEqual([8, 7, 9]);
	expect(await counts(empty.id)).toEqual([0, 0, 0]);
	expect((await reconcileProfileCounts(client, true)).repaired).toBe(2);
	expect(await storedCounts(empty.id)).toEqual([0, 0, 0]);
	expect(await storedCounts(author.id)).toEqual([1, 0, 0]);
	expect(await counts(empty.id)).toEqual([0, 0, 0]);
	expect(await counts(author.id)).toEqual([1, 0, 0]);
	expect((await client.query('SELECT "notesCount", "followingCount", "followersCount" FROM "user" WHERE id=$1', [remote.id])).rows[0])
		.toEqual({ notesCount: 91, followingCount: 92, followersCount: 93 });
	expect((await reconcileProfileCounts(client)).differences).toEqual({ notesCount: 0, followingCount: 0, followersCount: 0 });
	expect((await reconcileProfileCounts(client, true)).repaired).toBe(0);
});

test('new local profile starts empty, five posts and one concurrent deletion', async () => {
	const user = await signup();
	expect(await counts(user.id)).toEqual([0, 0, 0]);
	const notes = await Promise.all(Array.from({ length: 5 }, (_, i) => post(user, { text: 'post ' + i })));
	expect(await counts(user.id)).toEqual([5, 0, 0]);
	await Promise.all([1, 2].map(() => api('notes/delete', { noteId: notes[0].id }, user)));
	expect(await counts(user.id)).toEqual([4, 0, 0]);
});

test('unique edges, concurrent unfollows and approvals, rollback, move and user cascade', async () => {
	const a = await signup();
	const b = await signup();
	const follow = () => api('following/create', { userId: b.id }, a);
	const unfollow = () => api('following/delete', { userId: b.id }, a);
	const check = async (n: number) => {
		expect(await counts(a.id)).toEqual([0, n, 0]);
		expect(await counts(b.id)).toEqual([0, 0, n]);
	};
	await Promise.all([follow(), follow()]);
	await check(1);
	await Promise.all([unfollow(), unfollow()]);
	await check(0);
	await api('i/update', { isLocked: true }, b);
	await follow();
	await check(0);
	const accept = () => api('following/requests/accept', { userId: a.id }, b);
	await Promise.all([accept(), accept()]);
	await accept();
	await check(1);
	await client.query('BEGIN');
	try {
		await client.query('DELETE FROM following WHERE "followerId"=$1', [a.id]);
		expect((await client.query('SELECT "followersCount" FROM "user" WHERE id=$1', [b.id])).rows[0].followersCount).toBe(0);
	} finally {
		await client.query('ROLLBACK');
	}
	await check(1);
	await client.query('UPDATE "user" SET "movedToUri"=$1 WHERE id=$2', ['https://remote.example/moved', b.id]);
	expect(await counts(a.id)).toEqual([0, 0, 0]);
	expect((await reconcileProfileCounts(client)).mismatched).toBe(0);
	await client.query('UPDATE "user" SET "movedToUri"=NULL WHERE id=$1', [b.id]);
	await check(1);
	await api('following/create', { userId: a.id }, b);
	expect(await counts(a.id)).toEqual([0, 1, 1]);
	await client.query('DELETE FROM "user" WHERE id=$1', [b.id]);
	expect(await counts(a.id)).toEqual([0, 0, 0]);
	expect((await reconcileProfileCounts(client)).mismatched).toBe(0);
});

test('a failed approval restores the pending request and both counters', async () => {
	const a = await signup();
	const b = await signup();
	await api('i/update', { isLocked: true }, b);
	await api('following/create', { userId: b.id }, a);
	await client.query(`CREATE FUNCTION fail_counter() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN RAISE EXCEPTION 'simulated write failure'; END $$;
		CREATE TRIGGER fail_counter BEFORE UPDATE OF "followersCount" ON "user"
		FOR EACH ROW EXECUTE FUNCTION fail_counter()`);
	try {
		expect((await api('following/requests/accept', { userId: a.id }, b)).status).not.toBe(204);
	} finally {
		await client.query('DROP TRIGGER fail_counter ON "user"; DROP FUNCTION fail_counter()');
	}
	expect(await counts(a.id)).toEqual([0, 0, 0]);
	expect(await counts(b.id)).toEqual([0, 0, 0]);
	expect((await api('following/requests/accept', { userId: a.id }, b)).status).toBe(204);
	expect(await counts(a.id)).toEqual([0, 1, 0]);
	expect(await counts(b.id)).toEqual([0, 0, 1]);
	expect((await reconcileProfileCounts(client)).mismatched).toBe(0);
});
