/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkVoiceReviews1797627545196 {
	name = 'WorkVoiceReviews1797627545196'

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" ADD "voiceReviews" jsonb')
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" DROP COLUMN "voiceReviews"')
	}
}
