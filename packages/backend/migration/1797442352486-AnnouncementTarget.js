/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class AnnouncementTarget1797442352486 {
	name = 'AnnouncementTarget1797442352486';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "announcement" ADD "eventTarget" character varying(256)');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "announcement" DROP COLUMN "eventTarget"');
	}
}
