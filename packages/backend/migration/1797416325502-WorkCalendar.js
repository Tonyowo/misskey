/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkCalendar1797416325502 {
	name = 'WorkCalendar1797416325502';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE community_work
			ADD "releaseDate" varchar(10) NOT NULL DEFAULT '',
			ADD "episodeDay" varchar(10) NOT NULL DEFAULT '',
			ADD "nextEpisodeDate" varchar(10) NOT NULL DEFAULT ''`);
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE community_work DROP "releaseDate", DROP "episodeDay", DROP "nextEpisodeDate"');
	}
}
