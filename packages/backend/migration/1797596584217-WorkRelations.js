/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkRelations1797596584217 {
	name = 'WorkRelations1797596584217'

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_work" ADD "staffData" jsonb, ADD "volumeData" jsonb`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_work" DROP "volumeData", DROP "staffData"`);
	}
}
