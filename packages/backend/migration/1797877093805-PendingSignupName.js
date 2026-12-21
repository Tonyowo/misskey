/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class PendingSignupName1797877093805 {
	name = 'PendingSignupName1797877093805';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "user_pending" ADD "name" varchar(50)');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "user_pending" DROP COLUMN "name"');
	}
}
