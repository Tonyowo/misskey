/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */


export class WorkMedia1797407259447 {
	name = 'WorkMedia1797407259447';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_work" ADD "mediaInfo" varchar NOT NULL DEFAULT ''`);
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" DROP COLUMN "mediaInfo"');
	}
}
