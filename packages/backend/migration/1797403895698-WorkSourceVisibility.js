/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkSourceVisibility1797403895698 {
	name = 'WorkSourceVisibility1797403895698';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" ADD "sourceBlocked" boolean NOT NULL DEFAULT false');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" DROP COLUMN "sourceBlocked"');
	}
}
