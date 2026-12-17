/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkSync1797403599701 {
	name = 'WorkSync1797403599701';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" ADD "sourceUrl" varchar, ADD "syncedAt" timestamptz');
		await queryRunner.query('CREATE UNIQUE INDEX "IDX_community_work_source" ON "community_work" ("sourceUrl")');
		await queryRunner.query(`CREATE TABLE "work_sync" (
			"provider" varchar PRIMARY KEY, "enabled" boolean NOT NULL, "hours" integer NOT NULL,
			"keywords" varchar NOT NULL, "revision" uuid NOT NULL, "nextRun" timestamptz NOT NULL,
			"cursor" integer NOT NULL DEFAULT 0, "failures" integer NOT NULL DEFAULT 0,
			"history" jsonb NOT NULL DEFAULT '[]'
		)`);
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "work_sync"');
		await queryRunner.query('ALTER TABLE "community_work" DROP COLUMN "sourceUrl", DROP COLUMN "syncedAt"');
	}
}
