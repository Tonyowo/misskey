/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkAwardVote1797419540117 {
	name = 'WorkAwardVote1797419540117';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE work_award_vote (
			year smallint NOT NULL, category varchar NOT NULL,
			"userId" varchar(32) NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
			"workId" uuid NOT NULL REFERENCES community_work(id) ON DELETE CASCADE,
			PRIMARY KEY (year, category, "userId")
		)`);
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE work_award_vote');
	}
}
