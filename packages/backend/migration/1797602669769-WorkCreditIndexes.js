/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isConcurrentIndexMigrationEnabled } from './js/migration-config.js';

export class WorkCreditIndexes1797602669769 {
	name = 'WorkCreditIndexes1797602669769'
	transaction = isConcurrentIndexMigrationEnabled() ? false : undefined

	async up(queryRunner) {
		const concurrently = isConcurrentIndexMigrationEnabled() ? 'CONCURRENTLY ' : '';
		await queryRunner.query(`CREATE INDEX ${concurrently}"IDX_work_staff_credit" ON "community_work" USING gin ("staffData" jsonb_path_ops)`);
		await queryRunner.query(`CREATE INDEX ${concurrently}"IDX_work_cast_credit" ON "community_work" USING gin ("castData" jsonb_path_ops)`);
	}

	async down(queryRunner) {
		await queryRunner.query('DROP INDEX "IDX_work_cast_credit"');
		await queryRunner.query('DROP INDEX "IDX_work_staff_credit"');
	}
}
