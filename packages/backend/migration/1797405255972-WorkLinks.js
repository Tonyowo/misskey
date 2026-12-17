/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkLinks1797405255972 {
	name = 'WorkLinks1797405255972';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_work"
			ADD "bangumiRef" varchar,
			ADD "matchId" uuid,
			ADD "matchState" varchar NOT NULL DEFAULT 'single'`);
		await queryRunner.query('CREATE INDEX "IDX_work_match" ON "community_work" ("matchId")');
		await queryRunner.query('CREATE INDEX "IDX_work_bangumi" ON "community_work" ("bangumiRef")');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" DROP COLUMN "bangumiRef", DROP COLUMN "matchId", DROP COLUMN "matchState"');
	}
}
