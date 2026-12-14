/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class AbuseReportReview1797181870328 {
	name = 'AbuseReportReview1797181870328';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "abuse_user_report"
			ADD COLUMN "resolvedAt" timestamp with time zone,
			ADD COLUMN "resolutionSeconds" integer,
			ADD COLUMN "resolutionReason" varchar(1024),
			ADD COLUMN "initialResolvedAs" varchar(128),
			ADD COLUMN "reviewedAt" timestamp with time zone,
			ADD COLUMN "reviewerId" varchar(32),
			ADD COLUMN "reviewReason" varchar(1024)`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "abuse_user_report"
			DROP COLUMN "reviewReason",
			DROP COLUMN "reviewerId",
			DROP COLUMN "reviewedAt",
			DROP COLUMN "initialResolvedAs",
			DROP COLUMN "resolutionReason",
			DROP COLUMN "resolutionSeconds",
			DROP COLUMN "resolvedAt"`);
	}
}
