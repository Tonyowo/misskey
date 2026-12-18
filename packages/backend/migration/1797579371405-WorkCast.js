/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkCast1797579371405 {
	name = 'WorkCast1797579371405'

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_work" ADD "castData" jsonb, ADD "castSearch" text, ADD "castIds" integer[]`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_work" DROP "castIds", DROP "castSearch", DROP "castData"`);
	}
}
