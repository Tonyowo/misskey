/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkJournal1797417937803 {
	name = 'WorkJournal1797417937803';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE work_rating
			ADD "startedOn" varchar(10) NOT NULL DEFAULT '',
			ADD "finishedOn" varchar(10) NOT NULL DEFAULT '',
			ADD memo varchar(1000) NOT NULL DEFAULT ''`);
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE work_rating DROP "startedOn", DROP "finishedOn", DROP memo');
	}
}
