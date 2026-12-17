/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkInteraction1797410727945 {
	name = 'WorkInteraction1797410727945';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE work_rating ADD "reviewId" uuid NOT NULL DEFAULT gen_random_uuid(), ADD showcase boolean NOT NULL DEFAULT false`);
		await queryRunner.query('ALTER TABLE work_rating ALTER COLUMN "reviewId" DROP DEFAULT');
		await queryRunner.query('CREATE UNIQUE INDEX "IDX_work_review" ON work_rating ("reviewId")');
		await queryRunner.query(`CREATE TABLE work_interaction (
			id uuid PRIMARY KEY, "reviewId" uuid NOT NULL REFERENCES work_rating("reviewId") ON DELETE CASCADE,
			"userId" varchar(32) NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
			"createdAt" timestamptz NOT NULL, kind varchar NOT NULL, body varchar(500) NOT NULL,
			spoiler boolean NOT NULL, active boolean NOT NULL
		)`);
		await queryRunner.query('CREATE INDEX "IDX_work_thread" ON work_interaction ("reviewId", "createdAt")');
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_work_like" ON work_interaction ("reviewId", "userId") WHERE kind = 'like'`);
		await queryRunner.query('CREATE INDEX "IDX_work_interactor" ON work_interaction ("userId")');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE work_interaction');
		await queryRunner.query('ALTER TABLE work_rating DROP COLUMN "reviewId", DROP COLUMN showcase');
	}
}
