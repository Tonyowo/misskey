/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkScoreRetirement1797413504289 {
	name = 'WorkScoreRetirement1797413504289';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE work_score_event ADD retired boolean NOT NULL DEFAULT false');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE work_score_event DROP COLUMN retired');
	}
}
