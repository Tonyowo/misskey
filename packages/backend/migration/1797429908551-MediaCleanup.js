/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const attachments = ['note', 'note_draft', 'gallery_post', 'chat_message'];

export class MediaCleanup1797429908551 {
	name = 'MediaCleanup1797429908551';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE drive_file ADD "mediaCleanupAt" timestamptz, ADD "mediaStorage" varchar(64)');
		await queryRunner.query('CREATE INDEX "IDX_drive_media_cleanup" ON drive_file ("mediaCleanupAt") WHERE "mediaCleanupAt" IS NOT NULL');
		await this.installTriggers(queryRunner);
	}

	async installTriggers(queryRunner) {
		await queryRunner.query('CREATE TABLE media_cleanup_job (id varchar PRIMARY KEY, storage varchar(64) NOT NULL, keys text[] NOT NULL, retry_at timestamptz NOT NULL DEFAULT now())');
		// Run in the writer transaction, including cascaded deletes and scheduled drafts.
		await queryRunner.query(`CREATE OR REPLACE FUNCTION schedule_media_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
		DECLARE
			previous_ids varchar[];
			current_ids varchar[];
		BEGIN
			IF TG_TABLE_NAME = 'chat_message' THEN
				previous_ids := ARRAY[OLD."fileId"];
				current_ids := ARRAY[NEW."fileId"];
			ELSE
				previous_ids := OLD."fileIds";
				current_ids := NEW."fileIds";
			END IF;
			IF previous_ids IS NOT DISTINCT FROM current_ids THEN RETURN NULL; END IF;
			UPDATE drive_file SET "mediaCleanupAt" = CASE WHEN id = ANY(current_ids)
				THEN '9999-01-01 00:00:00+00'::timestamptz ELSE clock_timestamp() + interval '72 hours' END
			WHERE "mediaCleanupAt" IS NOT NULL AND (id = ANY(previous_ids) OR id = ANY(current_ids));
			RETURN NULL;
		END $$`);
		for (const table of attachments) {
			const field = table === 'chat_message' ? 'fileId' : 'fileIds';
			await queryRunner.query(`CREATE TRIGGER schedule_media_cleanup AFTER INSERT OR DELETE OR UPDATE OF "${field}" ON "${table}" FOR EACH ROW EXECUTE FUNCTION schedule_media_cleanup()`);
		}
	}

	async down(queryRunner) {
		for (const table of attachments) {
			await queryRunner.query(`DROP TRIGGER schedule_media_cleanup ON "${table}"`);
		}
		await queryRunner.query('DROP FUNCTION schedule_media_cleanup()');
		await queryRunner.query('DROP TABLE media_cleanup_job');
		await queryRunner.query('ALTER TABLE drive_file DROP COLUMN "mediaStorage", DROP COLUMN "mediaCleanupAt"');
	}
}
