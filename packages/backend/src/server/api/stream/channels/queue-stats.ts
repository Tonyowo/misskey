/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { RoleService } from '@/core/RoleService.js';
import Xev from 'xev';
import { Inject, Injectable, Scope } from '@nestjs/common';
import { bindThis } from '@/decorators.js';
import { isJsonObject } from '@/misc/json-value.js';
import type { JsonObject, JsonValue } from '@/misc/json-value.js';
import Channel, { type ChannelRequest } from '../channel.js';
import { REQUEST } from '@nestjs/core';

const ev = new Xev();

@Injectable({ scope: Scope.TRANSIENT })
export class QueueStatsChannel extends Channel {
	private disposed = false;
	public readonly chName = 'queueStats';
	public static shouldShare = true;
	public static requireCredential = true as const;
	public static kind = 'read:admin:queue';

	constructor(
		@Inject(REQUEST)
		request: ChannelRequest,
		private roles: RoleService,
	) {
		super(request);
		//this.onStats = this.onStats.bind(this);
		//this.onMessage = this.onMessage.bind(this);
	}

	@bindThis
	public async init(params: JsonObject) {
		if (!this.user || !await this.roles.isAdministrator(this.user) || this.disposed) return false;
		ev.addListener('queueStats', this.onStats);
		return true;
	}

	@bindThis
	private async onStats(stats: JsonObject) {
		if (!this.user || !await this.roles.isAdministrator(this.user).catch(() => false)) {
			if (!this.disposed) this.connection.disconnectChannel(this.id);
			return;
		}
		if (this.disposed) return;
		this.send('stats', stats);
	}

	@bindThis
	public async onMessage(type: string, body: JsonValue) {
		if (!this.user || !await this.roles.isAdministrator(this.user) || this.disposed) return;
		switch (type) {
			case 'requestLog':
				if (!isJsonObject(body)) return;
				if (typeof body.id !== 'string') return;
				if (typeof body.length !== 'number') return;
				ev.once(`queueStatsLog:${body.id}`, async statsLog => {
					if (!this.user || !await this.roles.isAdministrator(this.user).catch(() => false) || this.disposed) return;
					this.send('statsLog', statsLog);
				});
				ev.emit('requestQueueStatsLog', {
					id: body.id,
					length: body.length,
				});
				break;
		}
	}

	@bindThis
	public dispose() {
		this.disposed = true;
		ev.removeListener('queueStats', this.onStats);
	}
}
