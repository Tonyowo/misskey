/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { generateKeyPair } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import * as mfm from 'mfm-js';
import bcrypt from 'bcryptjs';
import { DataSource, IsNull } from 'typeorm';
import { MAX_USER_EMOJIS } from '@/const.js';
import { extractCustomEmojisFromMfm } from '@/misc/extract-custom-emojis-from-mfm.js';
import { DI } from '@/di-symbols.js';
import type { MiMeta, UsedUsernamesRepository, UsersRepository } from '@/models/_.js';
import { MiUser } from '@/models/User.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import { IdService } from '@/core/IdService.js';
import { MiUserKeypair } from '@/models/UserKeypair.js';
import { MiUsedUsername } from '@/models/UsedUsername.js';
import { generateNativeUserToken } from '@/misc/token.js';
import { isAccountEmailUsed, lockAccountEmail, normalizeAccountEmail } from '@/misc/account-email.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { bindThis } from '@/decorators.js';
import UsersChart from '@/core/chart/charts/users.js';
import { UtilityService } from '@/core/UtilityService.js';
import { UserService } from '@/core/UserService.js';
import { SystemAccountService } from '@/core/SystemAccountService.js';
import { MetaService } from '@/core/MetaService.js';

@Injectable()
export class SignupService {
	constructor(
		@Inject(DI.db)
		private db: DataSource,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.usedUsernamesRepository)
		private usedUsernamesRepository: UsedUsernamesRepository,

		private utilityService: UtilityService,
		private userService: UserService,
		private userEntityService: UserEntityService,
		private idService: IdService,
		private systemAccountService: SystemAccountService,
		private metaService: MetaService,
		private usersChart: UsersChart,
	) {
	}

	public signupName(input: unknown): string | null {
		if (input == null) return null;
		if (typeof input !== 'string') throw new Error('INVALID_NAME');
		const name = input.trim();
		if (!name) return null;
		if (!this.userEntityService.validateName(name) || name.includes(String.fromCharCode(0)) || /[\r\n]/u.test(name) ||
			this.utilityService.isKeyWordIncluded(name, this.meta.prohibitedWordsForNameOfUser)) {
			throw new Error('INVALID_NAME');
		}
		return name;
	}

	@bindThis
	public async signup(opts: {
		username: MiUser['username'];
		name?: string | null;
		password?: string | null;
		passwordHash?: MiUserProfile['password'] | null;
		host?: string | null;
		ignorePreservedUsernames?: boolean;
		/** Email ownership has already been verified by the pending signup code. */
		verifiedEmail?: string;
	}) {
		const { username, password, passwordHash, host } = opts;
		const name = this.signupName(opts.name);
		let hash = passwordHash;

		// Validate username
		if (!this.userEntityService.validateLocalUsername(username)) {
			throw new Error('INVALID_USERNAME');
		}

		if (password != null && passwordHash == null) {
			// Validate password
			if (!this.userEntityService.validatePassword(password)) {
				throw new Error('INVALID_PASSWORD');
			}

			// Generate hash of password
			const salt = await bcrypt.genSalt(8);
			hash = await bcrypt.hash(password, salt);
		}

		// Generate secret
		const secret = generateNativeUserToken();

		// Check username duplication
		if (await this.usersRepository.exists({ where: { usernameLower: username.toLowerCase(), host: IsNull() } })) {
			throw new Error('DUPLICATED_USERNAME');
		}

		// Check deleted username duplication
		if (await this.usedUsernamesRepository.exists({ where: { username: username.toLowerCase() } })) {
			throw new Error('USED_USERNAME');
		}

		if (!opts.ignorePreservedUsernames && this.meta.rootUserId != null) {
			const isPreserved = this.meta.preservedUsernames.map(x => x.toLowerCase()).includes(username.toLowerCase());
			if (isPreserved) {
				throw new Error('USED_USERNAME');
			}

			const hasProhibitedWords = this.utilityService.isKeyWordIncluded(username.toLowerCase(), this.meta.prohibitedWordsForNameOfUser);
			if (hasProhibitedWords) {
				throw new Error('USED_USERNAME');
			}
		}

		const keyPair = await new Promise<string[]>((res, rej) =>
			generateKeyPair('rsa', {
				modulusLength: 2048,
				publicKeyEncoding: {
					type: 'spki',
					format: 'pem',
				},
				privateKeyEncoding: {
					type: 'pkcs8',
					format: 'pem',
					cipher: undefined,
					passphrase: undefined,
				},
			}, (err, publicKey, privateKey) =>
				err ? rej(err) : res([publicKey, privateKey]),
			));

		let account!: MiUser;

		// Start transaction
		await this.db.transaction(async transactionalEntityManager => {
			const email = opts.verifiedEmail == null ? null : normalizeAccountEmail(opts.verifiedEmail);
			if (email != null) {
				await lockAccountEmail(transactionalEntityManager, email);
				if (await isAccountEmailUsed(transactionalEntityManager.getRepository(MiUserProfile), email)) {
					throw new Error('EMAIL_ALREADY_USED');
				}
			}
			// ローカルユーザーのユーザー名は host が NULL のため、(usernameLower, host) の
			// 複合ユニークインデックスでは重複を防げない（NULLは互いにdistinct扱い）。
			// 同一ユーザー名の並行サインアップをトランザクション単位のadvisory lockで直列化し、
			// チェック→挿入のTOCTOU競合を排除する。
			await transactionalEntityManager.query(
				'SELECT pg_advisory_xact_lock(hashtext($1))',
				[`signup:username:${username.toLowerCase()}`],
			);

			const exist = await transactionalEntityManager.findOneBy(MiUser, {
				usernameLower: username.toLowerCase(),
				host: IsNull(),
			});

			if (exist) throw new Error(' the username is already used');

			account = await transactionalEntityManager.save(new MiUser({
				id: this.idService.gen(),
				username: username,
				name,
				emojis: name ? [...new Set(extractCustomEmojisFromMfm(mfm.parseSimple(name)))].slice(0, MAX_USER_EMOJIS) : [],
				usernameLower: username.toLowerCase(),
				host: this.utilityService.toPunyNullable(host),
				token: secret,
			}));

			await transactionalEntityManager.save(new MiUserKeypair({
				publicKey: keyPair[0],
				privateKey: keyPair[1],
				userId: account.id,
			}));

			await transactionalEntityManager.save(new MiUserProfile({
				userId: account.id,
				autoAcceptFollowed: true,
				password: hash,
				email,
				emailVerified: email != null,
			}));

			await transactionalEntityManager.save(new MiUsedUsername({
				createdAt: new Date(),
				username: username.toLowerCase(),
			}));
		});

		this.usersChart.update(account, true);
		this.userService.notifySystemWebhook(account, 'userCreated');

		if (this.meta.rootUserId == null) {
			await this.metaService.update({ rootUserId: account.id });
		}

		return { account, secret };
	}
}
