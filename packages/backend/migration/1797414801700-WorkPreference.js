/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkPreference1797414801700 {
	name = 'WorkPreference1797414801700';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE work_preference (
			"userId" varchar(32) NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
			key varchar(64) NOT NULL, value varchar NOT NULL, "updatedAt" timestamptz NOT NULL,
			PRIMARY KEY ("userId", key)
		)`);
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE work_preference');
	}
}
