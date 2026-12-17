/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { mockDeep } from 'vitest-mock-extended';
import { setImmediate } from 'node:timers/promises';
import { SigninService } from '@/server/api/SigninService.js';
import { deviceKey, deviceLifetime, getSigninDevice, signinHeaders } from '@/server/api/signin-device.js';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import type { Config } from '@/config.js';
import type { MiLocalUser } from '@/models/User.js';
import type { MiSignin, MiUserProfile, SigninsRepository, UserProfilesRepository } from '@/models/_.js';
import type { EmailService } from '@/core/EmailService.js';

test('device cookies cannot be read from login history or reused as account credentials', () => {
	const reply = mockDeep<FastifyReply>();
	const id = getSigninDevice({ cookie: '__Host-wc-device=bad' }, reply, true);
	expect(id).toMatch(/^[a-f0-9]{64}$/);
	expect(reply.header).toHaveBeenCalledWith('Set-Cookie', `__Host-wc-device=${id}; Path=/; Max-Age=${deviceLifetime}; HttpOnly; SameSite=Lax; Secure`);
	const headers = { cookie: 'a=b; __Host-wc-device=' + id, authorization: 'secret', 'user-agent': 'Chrome/140' };
	expect(getSigninDevice(headers, reply, true)).toBe(id);
	expect(reply.header).toHaveBeenCalledOnce();
	expect(signinHeaders({ ...headers, referer: 'https://example.test/', 'x-private': 'private' })).toEqual({ 'user-agent': 'Chrome/140' });
	const key = deviceKey(id, 'a', 'a@example.test', 'hash', 'Windows Chrome/139');
	expect(deviceKey(id, 'a', 'a@example.test', 'hash', 'Windows Chrome/140')).toBe(key);
	expect(deviceKey(id, 'b', 'a@example.test', 'hash', 'Windows Chrome/139')).not.toBe(key);
	expect(deviceKey(id, 'a', 'a@example.test', 'changed', 'Windows Chrome/139')).not.toBe(key);
	expect(deviceKey(id, 'a', 'a@example.test', 'hash', 'Android Chrome/139')).not.toBe(key);
});

test('registration, regular sign-ins and failed attempts do not generate repeated emails', async () => {
	const firstUse = vi.fn<() => Promise<'OK' | null>>();
	const redis = { set: firstUse } as unknown as Redis;
	const history = mockDeep<SigninsRepository>();
	const profiles = mockDeep<UserProfilesRepository>();
	const email = mockDeep<EmailService>();
	const service = new SigninService({ scheme: 'https' } as Config, redis, history, profiles, mockDeep(), email, mockDeep(), mockDeep(), mockDeep());
	const req = { headers: { cookie: '__Host-wc-device=' + 'f'.repeat(64) }, ip: '127.0.0.1' } as FastifyRequest;
	const user = { id: 'me', token: 'test' } as MiLocalUser;
	const signin = async (registration = false) => {
		service.signin(req, mockDeep(), user, registration);
		await setImmediate();
	};
	history.insertOne.mockResolvedValue({ id: '4' } as MiSignin);
	profiles.findOneBy.mockResolvedValue({ email: 'user@example.test', password: 'hash' } as MiUserProfile);
	firstUse.mockResolvedValueOnce('OK').mockResolvedValueOnce('OK').mockResolvedValue(null);
	await signin(true);
	expect(email.sendAccountEmail).not.toHaveBeenCalled();
	await signin();
	expect(email.sendAccountEmail).toHaveBeenCalledWith('user@example.test', expect.objectContaining({ subject: '新设备登录提醒' }));
	email.sendAccountEmail.mockClear();
	history.find.mockResolvedValueOnce([{ id: '4', success: true }, { id: '3', success: false }] as MiSignin[]);
	await signin();
	expect(email.sendAccountEmail).not.toHaveBeenCalled();
	history.find.mockResolvedValueOnce(['4', '3', '2', '1'].map(id => ({ id, success: id === '4' })) as MiSignin[]);
	await signin();
	expect(email.sendAccountEmail).toHaveBeenCalledWith('user@example.test', expect.objectContaining({ subject: '异常登录提醒' }));
	profiles.findOneBy.mockResolvedValue(null);
	await signin();
	expect(email.sendAccountEmail).toHaveBeenCalledOnce();
});
