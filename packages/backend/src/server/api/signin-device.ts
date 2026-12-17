/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash, randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type { MiSignin } from '@/models/Signin.js';
import type { FastifyReply } from 'fastify';

export const deviceLifetime = 90 * 24 * 60 * 60;

// This identifier is only for email alerts. Never use it for authentication.
export function getSigninDevice(headers: IncomingHttpHeaders, reply: FastifyReply, secure: boolean): string {
	const name = secure ? '__Host-wc-device' : 'wc-device';
	const existing = headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='))?.slice(name.length + 1);
	if (existing && /^[a-f0-9]{64}$/.test(existing)) return existing;
	const device = randomBytes(32).toString('hex');
	reply.header('Set-Cookie', `${name}=${device}; Path=/; Max-Age=${deviceLifetime}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
	return device;
}

export function deviceKey(device: string, userId: string, email: string, passwordHash: string | null, agent: string): string {
	// Keep ordinary browser upgrades and IP changes quiet.
	const browser = /Edg(?:A|iOS)?|Firefox|FxiOS|OPR|MicroMessenger|SamsungBrowser/i.exec(agent)?.[0] ??
		/Chrome|CriOS|Safari/i.exec(agent)?.[0] ?? 'other';
	const platform = /Android|iPhone|iPad|Windows|Macintosh|Linux/i.exec(agent)?.[0] ?? 'other';
	const hash = createHash('sha256').update(JSON.stringify([device, userId, email, passwordHash, browser, platform])).digest('hex');
	return 'signinDevice:' + hash;
}

export function signinHeaders(headers: IncomingHttpHeaders): MiSignin['headers'] {
	// Keep only the device description, including when serializing legacy records.
	const agent = headers['user-agent'];
	return typeof agent === 'string' ? { 'user-agent': agent.slice(0, 512) } : {};
}
