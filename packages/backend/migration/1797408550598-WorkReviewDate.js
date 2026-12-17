/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkReviewDate1797408550598 {
	name = 'WorkReviewDate1797408550598';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "work_rating" ADD "reviewedAt" timestamptz');
		await queryRunner.query('UPDATE "work_rating" SET "reviewedAt" = "updatedAt"');
		await queryRunner.query('ALTER TABLE "work_rating" ALTER COLUMN "reviewedAt" SET NOT NULL');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "work_rating" DROP COLUMN "reviewedAt"');
	}
}
