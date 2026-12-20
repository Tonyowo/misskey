/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import type { TestingModule } from '@nestjs/testing';
import { RateLimiterService } from '@/server/api/RateLimiterService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { meta as reportMeta } from '@/server/api/endpoints/users/report-abuse.js';
import { meta as changeMeta } from '@/server/api/endpoints/i/change-password.js';
import { CoreModule } from '@/core/CoreModule.js';
import { GlobalModule } from '@/GlobalModule.js';
import { DI } from '@/di-symbols.js';
import { IdService } from '@/core/IdService.js';
import { NoteDeleteService } from '@/core/NoteDeleteService.js';
import { NoteCreateService } from '@/core/NoteCreateService.js';
import { HashtagService } from '@/core/HashtagService.js';
import { FeaturedService } from '@/core/FeaturedService.js';
import { ChatService } from '@/core/ChatService.js';
import { RegistryApiService } from '@/core/RegistryApiService.js';
import { EmailService } from '@/core/EmailService.js';
import { SignupService } from '@/core/SignupService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { PushNotificationService } from '@/core/PushNotificationService.js';
import { allSettled } from '@/misc/promise-tracker.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { findVerifiedLocalEmailProfile } from '@/misc/account-email.js';
import VerifyEmailEndpoint from '@/server/api/endpoints/verify-email.js';
import ResetPasswordEndpoint from '@/server/api/endpoints/request-reset-password.js';
import AdminResetEndpoint from '@/server/api/endpoints/admin/reset-password.js';
import ChangePasswordEndpoint from '@/server/api/endpoints/i/change-password.js';
import CompleteResetEndpoint from '@/server/api/endpoints/reset-password.js';
import UpdateEmailEndpoint from '@/server/api/endpoints/i/update-email.js';
import type { MiLocalUser } from '@/models/User.js';
import type { ChatRoomMembershipsRepository, ChatRoomsRepository, NotesRepository, PasswordResetRequestsRepository, UserProfilesRepository, UsersRepository } from '@/models/_.js';

describe('community consistency with PostgreSQL transactions', () => {
	let app: TestingModule;
	let users: UsersRepository;
	let profiles: UserProfilesRepository;
	let notes: NotesRepository;
	let rooms: ChatRoomsRepository;
	let members: ChatRoomMembershipsRepository;
	let resets: PasswordResetRequestsRepository;
	let ids: IdService;
	let chat: ChatService;
	let email: EmailService;
	let verify: VerifyEmailEndpoint;
	let reset: ResetPasswordEndpoint;

	beforeAll(async () => {
		app = await Test.createTestingModule({
			imports: [GlobalModule, CoreModule],
			providers: [VerifyEmailEndpoint, ResetPasswordEndpoint, UpdateEmailEndpoint, ChangePasswordEndpoint, CompleteResetEndpoint, AdminResetEndpoint],
		}).compile();
		await app.init();
		users = app.get(DI.usersRepository);
		profiles = app.get(DI.userProfilesRepository);
		notes = app.get(DI.notesRepository);
		rooms = app.get(DI.chatRoomsRepository);
		members = app.get(DI.chatRoomMembershipsRepository);
		resets = app.get(DI.passwordResetRequestsRepository);
		ids = app.get(IdService);
		chat = app.get(ChatService);
		email = app.get(EmailService);
		verify = app.get(VerifyEmailEndpoint);
		reset = app.get(ResetPasswordEndpoint);
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		await users.createQueryBuilder().delete().execute();
	});
	afterAll(async () => { await app.close(); });

	async function createUser(emailAddress?: string, verified = true) {
		const id = ids.gen();
		const user = await users.save({ id, username: `u${id}`, usernameLower: `u${id}`, host: null, notesCount: 10 });
		await profiles.save({ userId: id, email: emailAddress ?? null, emailVerified: verified });
		return user;
	}

	async function createRoom() {
		const [owner, b, c] = await Promise.all([createUser(), createUser(), createUser()]);
		const room = await rooms.save({ id: ids.gen(), name: 'consistency', ownerId: owner.id });
		await members.save([b, c].map(user => ({ id: ids.gen(), roomId: room.id, userId: user.id, role: 'member' as const })));
		return { owner, b, c, room };
	}

	test('counts independent ten-minute buckets and distinct participants across midnight', async () => {
		const service = app.get(HashtagService);
		const ranking = vi.spyOn(app.get(FeaturedService), 'updateHashtagsRanking').mockResolvedValue(undefined);
		const tag = 'spring' + ids.gen();
		const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-31T23:59:59Z'));
		await service.updateHashtagsRanking(tag, 'alice');
		now.mockReturnValue(Date.parse('2027-01-01T00:01:00Z'));
		await service.updateHashtagsRanking(tag, 'alice');
		await service.updateHashtagsRanking(tag, 'bob');
		now.mockReturnValue(Date.parse('2027-01-01T00:19:59Z'));
		await service.updateHashtagsRanking(tag, 'carol');
		expect(ranking).toHaveBeenCalledTimes(3);
		expect(await service.getChart(tag, 4)).toEqual([1, 2, 1, 0]);
		expect(await service.getTrends([tag, tag + 'other'], 4)).toEqual([
			{ tag, chart: [1, 2, 1, 0], usersCount: 3 },
			{ tag: tag + 'other', chart: [0, 0, 0, 0], usersCount: 0 },
		]);
	});

	test('a delayed group read receipt cannot clear a newer unread message', async () => {
		const { owner, b, c, room } = await createRoom();
		const first = await chat.createMessageToRoom(owner, room, { text: 'first' });
		const latest = await chat.createMessageToRoom(owner, room, { text: 'second' });
		await chat.readRoomChatMessage(b.id, room.id, first.id);
		expect(await chat.getUnreadMarker(b.id, 'room', room.id)).toBe(latest.id);
		await chat.readRoomChatMessage(b.id, room.id, latest.id);
		expect(await chat.hasUnreadMessages(b.id)).toBe(false);
		await chat.readAllChatMessages(c.id);
	});

	test('commits discussion counts immediately and repairs stale repost counts on undo', async () => {
		const owner = await createUser();
		const reader = await createUser();
		const creator = app.get(NoteCreateService);
		const remove = app.get(NoteDeleteService);
		const parent = await notes.save({ id: ids.gen(), userId: owner.id, text: 'photo', visibility: 'public', localOnly: true });
		const opts = { visibility: 'public', localOnly: true, renote: parent } as const;
		const repost = await creator['insertNote'](reader, opts, [], [], []);
		await creator['insertNote'](owner, opts, [], [], []);
		await creator['insertNote'](reader, { ...opts, visibility: 'specified', privateAudience: 'self' }, [], [], []);
		const quote = await creator['insertNote'](reader, { ...opts, text: 'reply', reply: parent }, [], [], []);
		expect(await notes.findOneByOrFail({ id: parent.id })).toMatchObject({ repliesCount: 1, renoteCount: 2 });
		await notes.update(parent.id, { renoteCount: 8 });
		await Promise.all([remove.delete(reader, repost, true), remove.delete(reader, repost, true)]);
		expect((await notes.findOneByOrFail({ id: parent.id })).renoteCount).toBe(1);
		await remove.delete(reader, quote, true);
		expect(await notes.findOneByOrFail({ id: parent.id })).toMatchObject({ repliesCount: 0, renoteCount: 0 });
	});

	test('concurrent deletion decrements author and parent counts once and emits one event', async () => {
		const author = await createUser();
		const parent = await notes.save({ id: ids.gen(), userId: author.id, text: 'parent', visibility: 'public', repliesCount: 1, localOnly: true });
		const reply = await notes.save({ id: ids.gen(), userId: author.id, text: 'reply', visibility: 'public', replyId: parent.id, localOnly: true });
		const events = vi.spyOn(app.get(GlobalEventService), 'publishNoteStream');
		const service = app.get(NoteDeleteService);
		await Promise.all([service.delete(author, reply), service.delete(author, reply)]);
		expect(await notes.existsBy({ id: reply.id })).toBe(false);
		expect((await users.findOneByOrFail({ id: author.id })).notesCount).toBe(9);
		expect((await notes.findOneByOrFail({ id: parent.id })).repliesCount).toBe(0);
		expect(events.mock.calls.filter(call => call[1] === 'deleted')).toHaveLength(1);
		await service.delete(author, reply, true);
		expect((await users.findOneByOrFail({ id: author.id })).notesCount).toBe(9);
	});

	test('a failed counter update rolls deletion back', async () => {
		const author = await createUser();
		const note = await notes.save({ id: ids.gen(), userId: author.id, text: 'rollback', visibility: 'public', localOnly: true });
		await users.query('ALTER TABLE "user" ADD CONSTRAINT test_note_count CHECK ("notesCount" >= 10) NOT VALID');
		try {
			await expect(app.get(NoteDeleteService).delete(author, note, true)).rejects.toThrow();
			expect(await notes.existsBy({ id: note.id })).toBe(true);
			expect((await users.findOneByOrFail({ id: author.id })).notesCount).toBe(10);
		} finally {
			await users.query('ALTER TABLE "user" DROP CONSTRAINT test_note_count');
		}
	});

	test.each([false, true])('commits a new note and its counter together (poll: %s)', async withPoll => {
		const author = await createUser();
		const note = await app.get(NoteCreateService)['insertNote'](author, {
			text: 'counted before deferred side effects', visibility: 'public', localOnly: true,
			...(withPoll ? { poll: { choices: ['a', 'b'], multiple: false, expiresAt: null } } : {}),
		}, [], [], []);
		expect(await notes.existsBy({ id: note.id })).toBe(true);
		expect((await users.findOneByOrFail({ id: author.id })).notesCount).toBe(11);
		if (withPoll) expect(await users.query('SELECT "noteId" FROM poll WHERE "noteId" = $1', [note.id])).toHaveLength(1);
	});

	test.each([false, true])('rolls a new note and poll back if the counter cannot be updated (poll: %s)', async withPoll => {
		const author = await createUser();
		await users.query('ALTER TABLE "user" ADD CONSTRAINT test_create_count CHECK ("notesCount" <= 10) NOT VALID');
		try {
			await expect(app.get(NoteCreateService)['insertNote'](author, {
				text: 'must roll back', visibility: 'public', localOnly: true,
				...(withPoll ? { poll: { choices: ['a', 'b'], multiple: false, expiresAt: null } } : {}),
			}, [], [], [])).rejects.toThrow();
			expect(await notes.countBy({ userId: author.id })).toBe(0);
			expect(await users.query('SELECT "noteId" FROM poll WHERE "userId" = $1', [author.id])).toHaveLength(0);
			expect((await users.findOneByOrFail({ id: author.id })).notesCount).toBe(10);
		} finally {
			await users.query('ALTER TABLE "user" DROP CONSTRAINT test_create_count');
		}
	});

	test('does not lose concurrent increments or increment again when insertion fails', async () => {
		const author = await createUser();
		const service = app.get(NoteCreateService);
		await Promise.all(Array.from({ length: 8 }, () => service['insertNote'](author, {
			text: 'concurrent', visibility: 'public', localOnly: true,
		}, [], [], [])));
		expect(await notes.countBy({ userId: author.id })).toBe(8);
		expect((await users.findOneByOrFail({ id: author.id })).notesCount).toBe(18);
		const existing = await notes.findOneByOrFail({ userId: author.id });
		vi.spyOn(ids, 'gen').mockReturnValueOnce(existing.id);
		await expect(service['insertNote'](author, { text: 'duplicate', visibility: 'public' }, [], [], [])).rejects.toThrow('Duplicated note');
		expect((await users.findOneByOrFail({ id: author.id })).notesCount).toBe(18);
		await app.get(NoteDeleteService).delete(author, existing, true);
		expect((await users.findOneByOrFail({ id: author.id })).notesCount).toBe(17);
	});

	test('only one concurrent ownership transfer succeeds and all users retain membership', async () => {
		const { owner, b, c, room } = await createRoom();
		const results = await Promise.allSettled([
			chat.transferRoomOwner(owner.id, room.id, b.id),
			chat.transferRoomOwner(owner.id, room.id, c.id),
		]);
		expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		const updated = await rooms.findOneByOrFail({ id: room.id });
		const memberships = await members.findBy({ roomId: room.id });
		expect(new Set([updated.ownerId, ...memberships.map(member => member.userId)])).toEqual(new Set([owner.id, b.id, c.id]));
		expect(memberships.find(member => member.userId === owner.id)?.role).toBe('admin');
		expect(memberships.some(member => member.userId === updated.ownerId)).toBe(false);
		await expect(chat.transferRoomOwner(owner.id, room.id, owner.id)).rejects.toThrow('forbidden');
	});

	test.each(['leave', 'kick', 'ban'] as const)('transfer and %s cannot remove the newly appointed owner', async operation => {
		const { owner, b, room } = await createRoom();
		const remove = () => operation === 'leave' ? chat.leaveRoom(b.id, room.id)
			: operation === 'kick' ? chat.kickRoomMember(owner.id, room.id, b.id)
				: chat.banRoomMember(owner.id, room.id, b.id);
		const results = await Promise.allSettled([chat.transferRoomOwner(owner.id, room.id, b.id), remove()]);
		expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		const updated = await rooms.findOneByOrFail({ id: room.id });
		expect([owner.id, b.id]).toContain(updated.ownerId);
		expect(await members.existsBy({ roomId: room.id, userId: b.id })).toBe(false);
		if (updated.ownerId === b.id) {
			expect(await members.existsBy({ roomId: room.id, userId: owner.id })).toBe(true);
		}
	});

	test('legacy mixed-case email resolves and blocks duplicate registration', async () => {
		const user = await createUser(' Alice@Example.COM ');
		expect((await findVerifiedLocalEmailProfile(profiles, 'alice@example.com'))?.userId).toBe(user.id);
		expect(await email.validateEmailForAccount(' ALICE@example.com ')).toEqual({ available: false, reason: 'used' });
	});

	test.each(['kick', 'ban'] as const)('concurrent administrator %s operations use the transaction connection', async operation => {
		const { b: admin, room } = await createRoom();
		await members.update({ roomId: room.id, userId: admin.id }, { role: 'admin' });
		const targets = await Promise.all(Array.from({ length: 12 }, () => createUser()));
		await members.save(targets.map(user => ({ id: ids.gen(), roomId: room.id, userId: user.id, role: 'member' as const })));
		await Promise.all(targets.map(user => operation === 'kick'
			? chat.kickRoomMember(admin.id, room.id, user.id)
			: chat.banRoomMember(admin.id, room.id, user.id)));
		expect(await members.countBy({ roomId: room.id })).toBe(2);
	});

	test('production limits separate reporters and enforce the password change quota', async () => {
		const limiter = (() => {
			vi.stubEnv('NODE_ENV', 'production');
			try {
				return new RateLimiterService(app.get(DI.redis), app.get(LoggerService));
			} finally {
				vi.unstubAllEnvs();
			}
		})();
		const actor = ids.gen();
		const report = { key: 'users/report-abuse', ...reportMeta.limit };
		expect(await limiter.limit(report, actor)).toBeNull();
		expect(await limiter.limit(report, actor)).toMatchObject({ code: 'BRIEF_REQUEST_INTERVAL' });
		expect(await limiter.limit(report, ids.gen())).toBeNull();
		const change = { key: 'i/change-password', ...changeMeta.limit };
		for (let i = 0; i < change.max; i++) expect(await limiter.limit(change, actor)).toBeNull();
		expect(await limiter.limit(change, actor)).toMatchObject({ code: 'RATE_LIMIT_EXCEEDED' });
	});

	test('password recovery accepts mixed case and sends only to the stored address', async () => {
		const user = await createUser('Alice@Example.COM');
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		await reset.exec({ email: ' ALICE@example.com ' }, null, null);
		expect(await resets.countBy({ userId: user.id })).toBe(1);
		expect(send).toHaveBeenCalledOnce();
		expect(send.mock.calls[0][0]).toBe('Alice@Example.COM');
	});

	test('simultaneous recovery requests send one message per account and preserve outstanding links', async () => {
		const user = await createUser('cooldown@example.com');
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		await Promise.all(['cooldown@example.com', ' COOLDOWN@example.com '].map(address => reset.exec({ email: address }, null, null)));
		expect(send).toHaveBeenCalledOnce();
		expect(await resets.countBy({ userId: user.id })).toBe(1);
		await createUser('another@example.com');
		await reset.exec({ email: 'another@example.com' }, null, null);
		expect(send).toHaveBeenCalledTimes(2);
	});

	test('legacy reset links expire and account changes never consume another account’s request', async () => {
		const first = await createUser('first@example.com');
		const second = await createUser('second@example.com');
		vi.spyOn(email, 'sendEmail').mockResolvedValue();
		const active = 'a'.repeat(64);
		const expired = 'b'.repeat(64);
		await resets.insert([
			{ id: ids.gen(), userId: first.id, token: active },
			{ id: ids.gen(Date.now() - 31 * 60000), userId: second.id, token: expired },
		]);
		const endpoint = app.get(CompleteResetEndpoint);
		await expect(endpoint.exec({ token: expired, password: 'after' }, null, null)).rejects.toMatchObject({ code: 'INVALID_RESET_REQUEST' });
		await endpoint.exec({ token: active, password: 'after' }, null, null);
		expect(await resets.countBy({ userId: second.id })).toBe(1);
	});

	test('legacy collisions resolve to no account and create no reset requests', async () => {
		await createUser('Alice@Example.COM');
		await createUser('alice@example.com');
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		expect(await findVerifiedLocalEmailProfile(profiles, 'Alice@Example.COM')).toBeNull();
		await reset.exec({ email: 'alice@example.com' }, null, null);
		expect(await resets.count()).toBe(0);
		expect(send).not.toHaveBeenCalled();
	});

	test('concurrent verification claims normalize the address and allow one owner', async () => {
		const a = await createUser('Claim@Example.COM', false);
		const b = await createUser('claim@example.com', false);
		await profiles.update(a.id, { emailVerifyCode: 'claim-a' });
		await profiles.update(b.id, { emailVerifyCode: 'claim-b' });
		const results = await Promise.allSettled([
			verify.exec({ code: 'claim-a' }, null, null),
			verify.exec({ code: 'claim-b' }, null, null),
		]);
		expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		const failure = results.find(result => result.status === 'rejected');
		expect(failure?.status === 'rejected' && failure.reason.code).toBe('EMAIL_ALREADY_USED');
		const verified = await profiles.findBy({ emailVerified: true });
		expect(verified).toHaveLength(1);
		expect(verified[0].email).toBe('claim@example.com');
	});

	test('pending signup claims email in the account creation transaction', async () => {
		const service = app.get(SignupService);
		const results = await Promise.allSettled([
			service.signup({ username: 'claimsignupfirst', verifiedEmail: 'Signup@Example.COM' }),
			service.signup({ username: 'claimsignupsecond', verifiedEmail: 'signup@example.com' }),
		]);
		expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		expect(await profiles.countBy({ email: 'signup@example.com', emailVerified: true })).toBe(1);
		expect(await users.count()).toBe(1);
	});

	test('concurrent email changes keep the saved address paired with its own verification code', async () => {
		const user = await createUser();
		await profiles.update(user.id, { password: await bcrypt.hash('change-email', 8) });
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		const update = app.get(UpdateEmailEndpoint);
		await Promise.all([
			update.exec({ email: ' First@Example.COM ', password: 'change-email' }, user as MiLocalUser, null),
			update.exec({ email: ' Second@Example.COM ', password: 'change-email' }, user as MiLocalUser, null),
		]);
		const profile = await profiles.findOneByOrFail({ userId: user.id });
		expect(profile.emailVerified).toBe(false);
		expect(send).toHaveBeenCalledTimes(2);
		const matchingMessage = send.mock.calls.find(call => call[2].includes(`/verify-email/${profile.emailVerifyCode}`));
		expect(matchingMessage?.[0]).toBe(profile.email);
		const staleMessage = send.mock.calls.find(call => call[0] !== profile.email)!;
		const staleCode = staleMessage[2].match(/\/verify-email\/([a-zA-Z0-9]+)/)![1];
		await expect(verify.exec({ code: staleCode }, null, null)).rejects.toMatchObject({ code: 'NO_SUCH_CODE' });
	});

	test('only a verified previous address receives a removal notice, then the new address confirms', async () => {
		const user = await createUser('old@example.com');
		await profiles.update(user.id, { password: await bcrypt.hash('change-email', 8) });
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		await resets.insert({ id: ids.gen(), userId: user.id, token: 'x'.repeat(64) });
		await app.get(UpdateEmailEndpoint).exec({ email: 'next@example.com', password: 'change-email' }, user as MiLocalUser, null);
		expect(await resets.countBy({ userId: user.id })).toBe(0);
		const { emailVerifyCode } = await profiles.findOneByOrFail({ userId: user.id });
		expect(send.mock.calls.map(([to, subject]) => [to, subject])).toEqual([
			['old@example.com', '邮箱已解绑'], ['next@example.com', '验证邮箱'],
		]);
		expect(send.mock.calls[0].join(' ')).not.toContain('next@example.com');
		expect(send.mock.calls[0].join(' ')).not.toContain(emailVerifyCode);
		await verify.exec({ code: emailVerifyCode! }, null, null);
		expect(send.mock.calls[2].slice(0, 2)).toEqual(['next@example.com', '邮箱已验证']);
	});

	test('one reset link commits only one change and notification even under concurrent submission', async () => {
		const user = await createUser('reset@example.com');
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		await reset.exec({ email: 'reset@example.com' }, null, null);
		const token = send.mock.calls[0][2].match(/\/reset-password\/([a-z0-9]{64})/)![1];
		expect((await resets.findOneByOrFail({ userId: user.id })).token).not.toBe(token);
		await resets.insert({ id: ids.gen(), userId: user.id, token: 'z'.repeat(64) });
		send.mockClear();
		const endpoint = app.get(CompleteResetEndpoint);
		const results = await Promise.allSettled(['one', 'two'].map(password => endpoint.exec({ token, password }, null, null)));
		expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
		expect(await resets.countBy({ userId: user.id })).toBe(0);
		expect(send).toHaveBeenCalledOnce();
		expect(send.mock.calls[0].slice(0, 2)).toEqual(['reset@example.com', '密码已修改']);
		expect(send.mock.calls[0].join(' ')).not.toContain(token);
	});

	test.each([true, false])('password change survives failed delivery, verified=%s', async verified => {
		const user = await createUser('change@example.com', verified);
		await profiles.update(user.id, { password: await bcrypt.hash('before', 8) });
		const send = vi.spyOn(email, 'sendEmail').mockRejectedValue(new Error('mail offline'));
		const change = app.get(ChangePasswordEndpoint);
		await expect(change.exec({ currentPassword: 'wrong', newPassword: 'after' }, user as MiLocalUser, null)).rejects.toThrow();
		expect(send).not.toHaveBeenCalled();
		await resets.insert({ id: ids.gen(), userId: user.id, token: 'x'.repeat(64) });
		await change.exec({ currentPassword: 'before', newPassword: 'after' }, user as MiLocalUser, null);
		expect(await resets.countBy({ userId: user.id })).toBe(0);
		expect(send).toHaveBeenCalledTimes(verified ? 1 : 0);
		expect(await bcrypt.compare('after', (await profiles.findOneByOrFail({ userId: user.id })).password!)).toBe(true);
	});

	test('account security mail respects private language without changing the public profile', async () => {
		const user = await createUser('private@example.com');
		await profiles.update(user.id, { lang: 'ja-JP' });
		await app.get(RegistryApiService).set(user.id, null, ['wowcool'], 'emailLanguage', 'zh-TW');
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		await app.get(AdminResetEndpoint).exec({ userId: user.id }, await createUser() as MiLocalUser, null);
		expect(send.mock.calls[0][4]).toBe('zh-TW');
		expect((await profiles.findOneByOrFail({ userId: user.id })).lang).toBe('ja-JP');
	});

	test('admin reset notifies the owner without including the temporary password', async () => {
		const admin = await createUser();
		const user = await createUser('owner@example.com');
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		await resets.insert({ id: ids.gen(), userId: user.id, token: 'x'.repeat(64) });
		const result = await app.get(AdminResetEndpoint).exec({ userId: user.id }, admin as MiLocalUser, null);
		expect(await resets.countBy({ userId: user.id })).toBe(0);
		expect(send).toHaveBeenCalledOnce();
		expect(send.mock.calls[0].slice(0, 2)).toEqual(['owner@example.com', '管理员已重置你的密码']);
		expect(send.mock.calls[0].join(' ')).not.toContain(result.password);
	});

	test('an unread follow stays in the inbox, while security notifications can still push', async () => {
		const recipient = await createUser('inbox@example.com');
		const follower = await createUser();
		const send = vi.spyOn(email, 'sendEmail').mockResolvedValue();
		const push = vi.spyOn(app.get(PushNotificationService), 'pushNotification').mockResolvedValue(undefined);
		const stream = vi.spyOn(app.get(GlobalEventService), 'publishMainStream');
		const notifications = app.get(NotificationService);
		notifications.createNotification(recipient.id, 'follow', {}, follower.id);
		notifications.createNotification(recipient.id, 'login', {});
		await allSettled();
		await allSettled();
		expect(stream).toHaveBeenCalledWith(recipient.id, 'notification', expect.objectContaining({ type: 'follow' }));
		expect(stream).toHaveBeenCalledWith(recipient.id, 'unreadNotification', expect.objectContaining({ type: 'follow' }));
		expect(push).toHaveBeenCalledOnce();
		expect(push).toHaveBeenCalledWith(recipient.id, 'notification', expect.objectContaining({ type: 'login' }));
		expect(send).not.toHaveBeenCalled();
	});
});
