/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkSubtitle1798133571989 {
	name = 'WorkSubtitle1798133571989';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE work_subtitle (
			id uuid PRIMARY KEY, "userId" varchar(32) NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
			"workId" uuid NOT NULL REFERENCES community_work(id) ON DELETE CASCADE,
			language varchar NOT NULL, format varchar NOT NULL, source varchar NOT NULL,
			state varchar NOT NULL, revision uuid NOT NULL, "updatedAt" timestamptz NOT NULL, entries jsonb NOT NULL
		)`);
		await queryRunner.query('CREATE UNIQUE INDEX "IDX_subtitle_edition" ON work_subtitle ("workId", "userId", language, format, source)');
		await queryRunner.query('CREATE INDEX "IDX_subtitle_owner" ON work_subtitle ("userId", "updatedAt")');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE work_subtitle');
	}
}
