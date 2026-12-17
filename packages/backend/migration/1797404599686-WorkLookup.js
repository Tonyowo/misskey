/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkLookup1797404599686 {
	name = 'WorkLookup1797404599686';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "work_sync" ADD "onDemand" boolean NOT NULL DEFAULT false');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "work_sync" DROP COLUMN "onDemand"');
	}
}
