/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkEpisodeSchedule1797417291493 {
	name = 'WorkEpisodeSchedule1797417291493';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE community_work ADD "episodeSchedule" jsonb');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE community_work DROP "episodeSchedule"');
	}
}
