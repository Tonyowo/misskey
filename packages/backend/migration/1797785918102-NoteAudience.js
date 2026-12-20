/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class NoteAudience1797785918102 {
	name = 'NoteAudience1797785918102';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "note" ADD "privateAudience" varchar(16), ADD "audienceOwnerId" varchar(32)');
		await queryRunner.query('ALTER TABLE "note_draft" ADD "privateAudience" varchar(16)');
	}

	async down(queryRunner) {
		// Older servers would otherwise show thread replies to the commenter's own followers.
		await queryRunner.query(`UPDATE "note" SET "visibility" = 'specified', "visibleUserIds" = '{}'
			WHERE "visibility" = 'followers' AND "audienceOwnerId" IS NOT NULL`);
		await queryRunner.query('ALTER TABLE "note_draft" DROP COLUMN "privateAudience"');
		await queryRunner.query('ALTER TABLE "note" DROP COLUMN "audienceOwnerId", DROP COLUMN "privateAudience"');
	}
}
