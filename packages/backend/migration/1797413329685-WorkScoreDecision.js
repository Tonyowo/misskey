/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkScoreDecision1797413329685 {
	name = 'WorkScoreDecision1797413329685';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE work_score_decision (
			id serial PRIMARY KEY,
			"eventId" uuid NOT NULL REFERENCES work_score_event(id) ON DELETE CASCADE,
			"adminId" varchar(32) NOT NULL, "createdAt" timestamptz NOT NULL,
			excluded boolean NOT NULL, reason varchar(300) NOT NULL
		)`);
		await queryRunner.query('CREATE INDEX "IDX_work_decision_event" ON work_score_decision ("eventId", id)');
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE work_score_decision');
	}
}
