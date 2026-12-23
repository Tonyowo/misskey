/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class DisciplineReport1797987179159 {
	name = 'DisciplineReport1797987179159';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "discipline" ADD COLUMN "reportId" varchar(32)');
		await queryRunner.query('CREATE UNIQUE INDEX "IDX_discipline_report" ON "discipline" ("reportId")');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "discipline" DROP COLUMN "reportId"');
	}
}
