/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class NoteDraftRevision1797476558325 {
	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "note_draft" ADD "revision" integer NOT NULL DEFAULT 1');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "note_draft" DROP COLUMN "revision"');
	}
}
