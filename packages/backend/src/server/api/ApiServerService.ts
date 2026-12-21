/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import { ModuleRef } from '@nestjs/core';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { Config } from '@/config.js';
import type { AccessTokensRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { bindThis } from '@/decorators.js';
import endpoints from './endpoints.js';
import { ApiCallService } from './ApiCallService.js';
import { SignupApiService } from './SignupApiService.js';
import { SigninApiService } from './SigninApiService.js';
import { SigninWithPasskeyApiService } from './SigninWithPasskeyApiService.js';
import type { FastifyInstance, FastifyPluginOptions } from 'fastify';

const MULTIPART_MAX_FIELDS = 16;
const MULTIPART_MAX_FIELD_SIZE = 16 * 1024;

@Injectable()
export class ApiServerService {
	constructor(
		private moduleRef: ModuleRef,

		@Inject(DI.config)
		private config: Config,

		@Inject(DI.accessTokensRepository)
		private accessTokensRepository: AccessTokensRepository,

		private userEntityService: UserEntityService,
		private apiCallService: ApiCallService,
		private signupApiService: SignupApiService,
		private signinApiService: SigninApiService,
		private signinWithPasskeyApiService: SigninWithPasskeyApiService,
	) {
		//this.createServer = this.createServer.bind(this);
	}

	@bindThis
	public createServer(fastify: FastifyInstance, options: FastifyPluginOptions, done: (err?: Error) => void) {
		fastify.register(cors, {
			origin: '*',
		});

		fastify.register(multipart, {
			limits: {
				fileSize: this.config.maxFileSize,
				files: 1,
				fields: MULTIPART_MAX_FIELDS,
				fieldSize: MULTIPART_MAX_FIELD_SIZE,
				parts: MULTIPART_MAX_FIELDS + 1,
			},
		});

		// Prevent cache
		fastify.addHook('onRequest', (request, reply, done) => {
			reply.header('Cache-Control', 'private, no-store');
			done();
		});

		for (const endpoint of endpoints) {
			const ep = {
				name: endpoint.name,
				meta: endpoint.meta,
				params: endpoint.params,
				exec: this.moduleRef.get('ep:' + endpoint.name, { strict: false }).exec,
			};

			if (endpoint.meta.requireFile) {
				fastify.route<{
					Params: { endpoint: string; },
					Body: Record<string, unknown>,
					Querystring: Record<string, unknown>,
				}>({
					method: ['GET', 'POST'],
					url: '/' + endpoint.name,
					handler: async (request, reply) => {
						if (request.method === 'GET' && !endpoint.meta.allowGet) {
							reply.code(405);
							reply.send();
							return;
						}

						// Await so that any error can automatically be translated to HTTP 500
						await this.apiCallService.handleMultipartRequest(ep, request, reply);
						return reply;
					},
				});
			} else {
				fastify.route<{
					Params: { endpoint: string; },
					Body: Record<string, unknown>,
					Querystring: Record<string, unknown>,
				}>({
					method: ['GET', 'POST'],
					url: '/' + endpoint.name,
					bodyLimit: 1024 * 1024,
					handler: async (request, reply) => {
						if (request.method === 'GET' && !endpoint.meta.allowGet) {
							reply.code(405);
							reply.send();
							return;
						}

						// Await so that any error can automatically be translated to HTTP 500
						await this.apiCallService.handleRequest(ep, request, reply);
						return reply;
					},
				});
			}
		}

		fastify.post<{
			Body: {
				username: string;
				name?: string;
				password: string;
				host?: string;
				invitationCode?: string;
				emailAddress?: string;
				'hcaptcha-response'?: string;
				'g-recaptcha-response'?: string;
				'turnstile-response'?: string;
				'm-captcha-response'?: string;
				'testcaptcha-response'?: string;
			}
		}>('/signup', (request, reply) => this.signupApiService.signup(request, reply));

		fastify.post<{
			Body: {
				username: string;
				password?: string;
				token?: string;
				credential?: AuthenticationResponseJSON;
				'hcaptcha-response'?: string;
				'g-recaptcha-response'?: string;
				'turnstile-response'?: string;
				'm-captcha-response'?: string;
				'testcaptcha-response'?: string;
			};
		}>('/signin-flow', (request, reply) => this.signinApiService.signin(request, reply));

		fastify.post<{
			Body: {
				credential?: AuthenticationResponseJSON;
				context?: string;
			};
		}>('/signin-with-passkey', (request, reply) => this.signinWithPasskeyApiService.signin(request, reply));

		fastify.post<{ Body: { code: string; } }>('/signup-pending', (request, reply) => this.signupApiService.signupPending(request, reply));

		// Keep the compatibility route without publishing the federation directory.
		fastify.get('/v1/instance/peers', async () => []);

		fastify.post<{ Params: { session: string; } }>('/miauth/:session/check', async (request, reply) => {
			const tokens = await this.accessTokensRepository.find({
				where: { session: request.params.session }, take: 2,
			});
			const [token] = tokens;
			if (tokens.length !== 1 || token.fetched) return { ok: false };

			const user = await this.userEntityService.pack(token.userId, null, { schema: 'UserDetailedNotMe' });
			const claimed = await this.accessTokensRepository.update({
				id: token.id, session: request.params.session, fetched: false,
			}, { fetched: true });
			if (claimed.affected !== 1) return { ok: false };
			return { ok: true, token: token.token, user };
		});

		fastify.route({
			method: ['GET', 'POST'],
			url: '/clear-browser-cache',
			handler: (request, reply) => {
				if (['GET', 'POST'].includes(request.method)) {
					reply.header('Clear-Site-Data', '"cache", "prefetchCache", "prerenderCache", "executionContexts"');
					reply.code(204);
					reply.send();
				} else {
					reply.code(405);
					reply.send();
				}
			},
		});

		// Make sure any unknown path under /api returns HTTP 404 Not Found,
		// because otherwise ClientServerService will return the base client HTML
		// page with HTTP 200.
		fastify.get('/*', (request, reply) => {
			reply.code(404);
			// Mock ApiCallService.send's error handling
			reply.send({
				error: {
					message: 'Unknown API endpoint.',
					code: 'UNKNOWN_API_ENDPOINT',
					id: '2ca3b769-540a-4f08-9dd5-b5a825b6d0f1',
					kind: 'client',
				},
			});
		});

		done();
	}
}
