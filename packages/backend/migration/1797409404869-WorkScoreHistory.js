/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkScoreHistory1797409404869 {
	name = 'WorkScoreHistory1797409404869';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "work_score_event" (
			"id" uuid PRIMARY KEY,
			"userId" varchar(32) NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
			"workId" uuid NOT NULL REFERENCES "community_work"("id") ON DELETE CASCADE,
			"score" smallint NOT NULL, "createdAt" timestamptz NOT NULL, "baseline" boolean NOT NULL
		)`);
		await queryRunner.query('CREATE INDEX "IDX_work_score_member" ON "work_score_event" ("userId", "workId", "createdAt")');
		await queryRunner.query('CREATE INDEX "IDX_work_score_date" ON "work_score_event" ("createdAt")');
		// Existing votes are a starting balance, not new votes in the migration month.
		await queryRunner.query(`INSERT INTO "work_score_event" ("id", "userId", "workId", score, "createdAt", baseline)
			SELECT version, "userId", "workId", score, CURRENT_TIMESTAMP, true FROM work_rating WHERE score > 0`);
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "work_score_event"');
	}
}
