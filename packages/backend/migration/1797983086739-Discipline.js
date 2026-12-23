/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class Discipline1797983086739 {
	name = 'Discipline1797983086739';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "discipline" (
			"id" varchar(32) PRIMARY KEY,
			"requestId" uuid NOT NULL,
			"userId" varchar(32) NOT NULL,
			"actorId" varchar(32) NOT NULL,
			"kind" varchar(16) NOT NULL,
			"reason" varchar(500) NOT NULL,
			"createdAt" timestamptz NOT NULL,
			"expiresAt" timestamptz,
			"appeal" varchar(500),
			"appealedAt" timestamptz,
			"decision" varchar(16),
			"reply" varchar(500),
			"reviewerId" varchar(32),
			"reviewedAt" timestamptz,
			"revokedAt" timestamptz,
			"revokedBy" varchar(32),
			"withdrawal" varchar(500)
		)`);
		await queryRunner.query('CREATE UNIQUE INDEX "IDX_discipline_request" ON "discipline" ("requestId")');
		await queryRunner.query('CREATE INDEX "IDX_discipline_user" ON "discipline" ("userId", "id")');
		await queryRunner.query('CREATE INDEX "IDX_discipline_appeals" ON "discipline" ("decision", "appealedAt")');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "discipline"');
	}
}
