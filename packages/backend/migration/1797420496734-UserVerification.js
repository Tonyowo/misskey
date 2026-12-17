/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class UserVerification1797420496734 {
	name = 'UserVerification1797420496734';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "user" ADD COLUMN verification jsonb');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "user" DROP COLUMN verification');
	}
}
