/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkCuration1797406665534 {
	name = 'WorkCuration1797406665534';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_work"
			ADD "adminHidden" boolean NOT NULL DEFAULT false,
			ADD "lockedFields" text[] NOT NULL DEFAULT '{}'`);
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" DROP COLUMN "adminHidden", DROP COLUMN "lockedFields"');
	}
}
