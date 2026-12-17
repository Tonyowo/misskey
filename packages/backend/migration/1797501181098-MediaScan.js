/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const sources = [
	'note', 'note_revision', 'note_draft', 'gallery_post', 'chat_message', 'chat_room',
	'user', 'user_profile', 'channel', 'page', 'flash', 'emoji', 'avatar_decoration',
	'meta', 'role', 'announcement', 'ad', 'community_work', 'registry_item', 'access_token',
	'instance', 'work_rating', 'work_interaction', 'clip', 'poll', 'abuse_user_report', 'app',
	'drive_file',
];

export class MediaScan1797501181098 {
	name = 'MediaScan1797501181098';

	async tables(queryRunner) {
		const [row] = await queryRunner.query("SELECT to_regclass('messaging_message') AS legacy");
		return row.legacy ? [...sources, 'messaging_message'] : sources;
	}

	async up(queryRunner) {
		// Physical tuple locations only. No user content, per-row history or persistent reference cache.
		await queryRunner.query('CREATE UNLOGGED TABLE media_scan_delta (source text NOT NULL, location tid NOT NULL)');
		await queryRunner.query(`CREATE OR REPLACE FUNCTION capture_media_change() RETURNS trigger LANGUAGE plpgsql AS $$
			BEGIN
				IF NOT pg_try_advisory_xact_lock_shared(1797501181098) THEN
					INSERT INTO media_scan_delta VALUES (TG_TABLE_NAME, NEW.ctid);
				END IF;
				RETURN NULL;
			END $$`);
		for (const table of await this.tables(queryRunner)) {
			await queryRunner.query(`CREATE TRIGGER capture_media_change AFTER INSERT OR UPDATE ON "${table}" FOR EACH ROW EXECUTE FUNCTION capture_media_change()`);
		}
	}

	async down(queryRunner) {
		for (const table of await this.tables(queryRunner)) {
			await queryRunner.query(`DROP TRIGGER capture_media_change ON "${table}"`);
		}
		await queryRunner.query('DROP FUNCTION capture_media_change()');
		await queryRunner.query('DROP TABLE media_scan_delta');
	}
}
