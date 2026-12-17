/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkRating1797408147190 {
	name = 'WorkRating1797408147190';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "work_rating" (
			"userId" varchar(32) NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
			"workId" uuid NOT NULL REFERENCES "community_work"("id") ON DELETE CASCADE,
			"version" uuid NOT NULL, "updatedAt" timestamptz NOT NULL,
			"status" varchar NOT NULL, "score" smallint NOT NULL, "review" varchar(500) NOT NULL, "spoiler" boolean NOT NULL,
			PRIMARY KEY ("userId", "workId")
		)`);
		await queryRunner.query('CREATE INDEX "IDX_rating_work" ON "work_rating" ("workId")');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "work_rating"');
	}
}
