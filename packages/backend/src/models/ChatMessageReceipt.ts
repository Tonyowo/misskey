/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PrimaryColumn, Entity, JoinColumn, Column, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

// Keep only identifiers. Removing a message must not let a delayed retry recreate it.
@Entity('chat_message_receipt')
export class MiChatMessageReceipt {
	@PrimaryColumn(id())
	public fromUserId: MiUser['id'];

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn()
	public fromUser: MiUser;

	@PrimaryColumn('uuid')
	public clientMessageId: string;

	@Column(id())
	public messageId: string;
}
