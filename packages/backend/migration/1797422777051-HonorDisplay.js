/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class HonorDisplay1797422777051 {
	name = 'HonorDisplay1797422777051';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "user" ADD COLUMN "wornBadges" varchar(32)[]');
		await queryRunner.query('ALTER TABLE user_profile ADD COLUMN "honorSettings" jsonb');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE user_profile DROP COLUMN "honorSettings"');
		await queryRunner.query('ALTER TABLE "user" DROP COLUMN "wornBadges"');
	}
}
