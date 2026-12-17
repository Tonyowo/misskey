/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class MediaHistory1797431622903 {
	name = 'MediaHistory1797431622903';

	async up(queryRunner) {
		await queryRunner.query('CREATE TABLE media_cleanup_history (id varchar PRIMARY KEY, completed timestamptz NOT NULL DEFAULT now(), objects int NOT NULL)');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE media_cleanup_history');
	}
}
