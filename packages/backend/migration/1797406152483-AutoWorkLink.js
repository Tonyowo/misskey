/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class AutoWorkLink1797406152483 {
	name = 'AutoWorkLink1797406152483';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" ADD "autoLinked" boolean NOT NULL DEFAULT false');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" DROP COLUMN "autoLinked"');
	}
}
