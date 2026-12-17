/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineAsyncComponent, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { apiUrl, host } from '@@/js/config.js';
import type { MenuItem } from '@/types/menu.js';
import { showSuspendedDialog } from '@/utility/show-suspended-dialog.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { popup, popupMenu, success, alert } from '@/os.js';
import { unisonReload, reloadChannel } from '@/utility/unison-reload.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { $i } from '@/i.js';
import { rememberNoteReturn } from '@/utility/note-return.js';
import { signout } from '@/signout.js';

type AccountWithToken = Misskey.entities.MeDetailed & { token: string };

const sessionKeys = ['accountTokens', 'accountInfos'] as const;

// A restored profile can contain names without sessions. Conversely an older
// profile snapshot can omit locally authenticated accounts. Retain both.
function accountIndex() {
	const entries = new Map<string, typeof prefer.s.accounts[number]>();
	for (const entry of prefer.r.accounts.value) entries.set(entry[0] + '/' + entry[1].id, entry);
	for (const key of Object.keys(store.r.accountTokens.value)) {
		const user = store.r.accountInfos.value[key];
		if (!user || !key.endsWith('/' + user.id)) continue;
		entries.set(key, [key.slice(0, key.lastIndexOf('/')), { id: user.id, username: user.username }]);
	}
	return Array.from(entries.values());
}

export function accountList() {
	return accountIndex().map(([host, user]) => ({
		host,
		id: user.id,
		username: user.username,
		user: store.r.accountInfos.value[host + '/' + user.id],
		token: store.r.accountTokens.value[host + '/' + user.id] ?? null,
	}));
}

export async function getAccounts() {
	await store.refreshDevice([...sessionKeys]);
	return accountList();
}

async function addAccount(host: string, user: Misskey.entities.MeDetailed, token: string) {
	const key = host + '/' + user.id;
	await store.updateDevice(state => ({
		accountTokens: { ...state.accountTokens, [key]: token },
		accountInfos: { ...state.accountInfos, [key]: user },
	}));
	prefer.commit('accounts', accountIndex());
}

export async function removeAccount(host: string, id: AccountWithToken['id'], expectedToken?: string) {
	let removed = false;
	const key = host + '/' + id;
	await store.updateDevice(({ accountTokens = {}, accountInfos = {} }) => {
		if (expectedToken && accountTokens[key] && accountTokens[key] !== expectedToken) return {};
		removed = true;
		delete accountTokens[key];
		delete accountInfos[key];
		return { accountTokens, accountInfos };
	});
	if (!removed) return false;
	prefer.commit('accounts', accountIndex().filter(x => x[0] !== host || x[1].id !== id));
	return true;
}

function saveFailed() {
	return alert({ type: 'error', text: i18n.ts.accountSaveFailed });
}

const isAccountDeleted = Symbol('isAccountDeleted');

function fetchAccount(token: string, id?: string, forceShowDialog?: boolean, signal?: AbortSignal): Promise<Misskey.entities.MeDetailed> {
	return new Promise((done, fail) => {
		window.fetch(`${apiUrl}/i`, {
			signal,
			method: 'POST',
			body: JSON.stringify({
				i: token,
			}),
			headers: {
				'Content-Type': 'application/json',
			},
		})
			.then(res => new Promise<Misskey.entities.MeDetailed | { error: Record<string, any> }>((done2, fail2) => {
				if (res.status >= 500 && res.status < 600) {
					// サーバーエラー(5xx)の場合をrejectとする
					// （認証エラーなど4xxはresolve）
					return fail2(res);
				}
				res.json().then(done2, fail2);
			}))
			.then(async res => {
				if ('error' in res) {
					if (res.error.id === 'a8c724b3-6e9c-4b46-b1a8-bc3ed6258370') {
						// SUSPENDED
						if (forceShowDialog || $i && (token === $i.token || id === $i.id)) {
							await showSuspendedDialog();
						}
					} else if (res.error.id === 'e5b3b9f0-2b8f-4b9f-9c1f-8c5c1b2e1b1a') {
						// USER_IS_DELETED
						// アカウントが削除されている
						if (forceShowDialog || $i && (token === $i.token || id === $i.id)) {
							await alert({
								type: 'error',
								title: i18n.ts.accountDeleted,
								text: i18n.ts.accountDeletedDescription,
							});
						}
					} else if (res.error.id === 'b0a7f5f8-dc2f-4171-b91f-de88ad238e14') {
						// AUTHENTICATION_FAILED
						// トークンが無効化されていたりアカウントが削除されたりしている
						if (forceShowDialog || $i && (token === $i.token || id === $i.id)) {
							await alert({
								type: 'error',
								title: i18n.ts.tokenRevoked,
								text: i18n.ts.tokenRevokedDescription,
							});
						}
					} else {
						await alert({
							type: 'error',
							title: i18n.ts.failedToFetchAccountInformation,
						});
						fail(new Error('Account lookup failed'));
						return;
					}

					fail(isAccountDeleted);
				} else {
					done(res);
				}
			})
			.catch(fail);
	});
}

function persistCurrentAccount(me: AccountWithToken) {
	// A late /i response from another tab must not switch the active identity back.
	const current = miLocalStorage.getItemAsJson('account');
	if (current?.id !== me.id || current.token !== me.token) return;
	miLocalStorage.setItemAsJson('account', me);
	const { token, ...info } = JSON.parse(JSON.stringify(me)) as AccountWithToken;
	const key = host + '/' + me.id;
	void store.updateDevice(({ accountTokens, accountInfos }) => {
		if (accountTokens?.[key] !== token) return {};
		return { accountInfos: { ...accountInfos, [key]: info } };
	}).catch(saveFailed);
}

export function replaceCurrentAccountData(accountData: Misskey.entities.MeDetailed) {
	if (!$i) return;
	const token = $i.token;
	for (const key of Object.keys($i)) {
		delete $i[key as keyof typeof $i];
	}
	for (const [key, value] of Object.entries(accountData)) {
		($i[key as keyof typeof accountData] as any) = value;
	}
	$i.token = token;
	persistCurrentAccount($i);
}

export function updateCurrentAccount(accountData: Partial<Misskey.entities.MeDetailed>) {
	if (!$i) return;
	for (const [key, value] of Object.entries(accountData)) {
		($i[key as keyof typeof accountData] as any) = value;
	}

	persistCurrentAccount($i);
}

// A cached account identifies the session, but its role policies may have changed.
export const accountRefreshState = ref<'pending' | 'ready' | 'failed'>('pending');

export async function refreshCurrentAccount() {
	if (!$i) return;
	const me = $i;
	if (accountRefreshState.value === 'failed') accountRefreshState.value = 'pending';
	return fetchAccount($i.token, $i.id, false, AbortSignal.timeout?.(15000)).then(account => {
		replaceCurrentAccountData(account);
		accountRefreshState.value = 'ready';
	}).catch(async reason => {
		if (accountRefreshState.value === 'pending') accountRefreshState.value = 'failed';
		if (reason === isAccountDeleted) {
			const removed = await removeAccount(host, me.id, me.token);
			const current = miLocalStorage.getItemAsJson('account');
			if (current?.id !== me.id || current.token !== me.token) return;
			if (!removed) return switchAccount(host, me.id);
			if (Object.keys(store.s.accountTokens).length > 0) {
				const next = Object.keys(store.s.accountTokens)[0];
				await switchAccount(host, next.slice(next.lastIndexOf('/') + 1));
			} else {
				signout();
			}
		}
	});
}

export async function login(token: AccountWithToken['token'], redirect?: string, storedId?: string) {
	const showing = ref(true);
	const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkWaitingDialog.vue')), {
		success: false,
		showing: showing,
	}, {
		closed: () => dispose(),
	});

	const me = await fetchAccount(token, undefined, true).catch(reason => {
		showing.value = false;
		throw reason;
	});

	try {
		if (storedId != null) {
			// Switching must never replace a newer session with a cached token.
			await store.refreshDevice([...sessionKeys]);
			if (me.id !== storedId || store.s.accountTokens[host + '/' + storedId] !== token) {
				showing.value = false;
				await alert({ type: 'error', text: i18n.ts.failedToFetchAccountInformation });
				return;
			}
		} else {
			await addAccount(host, me, token);
		}
		miLocalStorage.setItemAsJson('account', { ...me, token });
	} catch {
		showing.value = false;
		await saveFailed();
		return;
	}

	if (!redirect && !$i) redirect = rememberNoteReturn(me.id);
	if (redirect) {
		// 他のタブは再読み込みするだけ
		reloadChannel.postMessage(null);
		// このページはredirectで指定された先に移動
		window.location.href = redirect;
		return;
	}

	unisonReload();
}

export async function switchAccount(host: string, id: string) {
	await store.refreshDevice([...sessionKeys]);
	const token = store.s.accountTokens[host + '/' + id];
	if (token) {
		await login(token, undefined, id);
	} else {
		const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkSigninDialog.vue')), {}, {
			done: async (res: Misskey.entities.SigninFlowResponse & { finished: true }) => {
				if (res.id === id) await login(res.i);
				else await alert({ type: 'error', text: i18n.ts.failedToFetchAccountInformation });
			},
			closed: () => {
				dispose();
			},
		});
	}
}

export async function getAccountMenu(opts: {
	includeCurrentAccount?: boolean;
	withExtraOperation: boolean;
	active?: Misskey.entities.User['id'];
	onChoose?: (account: Misskey.entities.MeDetailed) => void;
}) {
	if ($i == null) throw new Error('No current account');
	const me = $i;

	const callback = opts.onChoose;

	function createItem(host: string, id: Misskey.entities.User['id'], username: Misskey.entities.User['username'], account: Misskey.entities.MeDetailed | null | undefined, token: string | null): MenuItem {
		if (account) {
			return {
				type: 'user' as const,
				user: account,
				active: opts.active != null ? opts.active === id : false,
				action: async () => {
					if (callback) {
						callback(account);
					} else {
						switchAccount(host, id);
					}
				},
			};
		} else if (token != null) {
			return {
				type: 'button' as const,
				text: username,
				active: opts.active != null ? opts.active === id : false,
				action: async () => {
					if (callback) {
						fetchAccount(token, id).then(account => {
							callback(account);
						});
					} else {
						switchAccount(host, id);
					}
				},
			};
		} else { // プロファイルを復元した場合などはアカウントのトークンや詳細情報はstoreにキャッシュされていない
			return {
				type: 'button' as const,
				text: username,
				active: opts.active != null ? opts.active === id : false,
				action: async () => {
					const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkSigninDialog.vue')), {
						initialUsername: username,
					}, {
						done: async (res: Misskey.entities.SigninFlowResponse & { finished: true }) => {
							if (res.id !== id) {
								await alert({ type: 'error', text: i18n.ts.failedToFetchAccountInformation });
								return;
							}
							if (callback) {
								const account = await saveSignin(res);
								if (account) callback(account);
							} else {
								await login(res.i);
							}
						},
						closed: () => {
							dispose();
						},
					});
				},
			};
		}
	}

	const menuItems: MenuItem[] = [];

	// TODO: $iのホストも比較したいけど通常null
	const accountItems = (await getAccounts().then(accounts => accounts.filter(x => x.id !== me.id))).map(a => createItem(a.host, a.id, a.username, a.user, a.token));

	if (opts.withExtraOperation) {
		menuItems.push({
			type: 'link',
			text: i18n.ts.profile,
			to: `/@${$i.username}`,
			avatar: $i,
		}, {
			type: 'divider',
		});

		if (opts.includeCurrentAccount) {
			menuItems.push(createItem(host, $i.id, $i.username, $i, $i.token));
		}

		menuItems.push(...accountItems);

		menuItems.push({
			type: 'parent',
			icon: 'ti ti-plus',
			text: i18n.ts.addAccount,
			children: [{
				text: i18n.ts.existingAccount,
				action: () => {
					getAccountWithSigninDialog().then(res => {
						if (res != null) {
							success();
						}
					});
				},
			}, {
				text: i18n.ts.createAccount,
				action: () => {
					getAccountWithSignupDialog().then(res => {
						if (res != null) {
							switchAccount(host, res.id);
						}
					});
				},
			}],
		}, {
			type: 'link',
			icon: 'ti ti-users',
			text: i18n.ts.manageAccounts,
			to: '/settings/accounts',
		});
	} else {
		if (opts.includeCurrentAccount) {
			menuItems.push(createItem(host, $i.id, $i.username, $i, $i.token));
		}

		menuItems.push(...accountItems);
	}

	return menuItems;
}

async function saveSignin(res: { id: string; i: string }) {
	try {
		const user = await fetchAccount(res.i, res.id, true);
		if (user.id !== res.id) throw new Error('Unexpected account');
		try {
			await addAccount(host, user, res.i);
			return user;
		} catch {
			await saveFailed();
			return null;
		}
	} catch (error) {
		if (error !== isAccountDeleted) await alert({ type: 'error', text: i18n.ts.failedToFetchAccountInformation });
		return null;
	}
}

export function getAccountWithSigninDialog(): Promise<{ id: string, token: string } | null> {
	return new Promise((resolve) => {
		const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkSigninDialog.vue')), {}, {
			done: async (res: Misskey.entities.SigninFlowResponse & { finished: true }) => {
				const user = await saveSignin(res);
				resolve(user ? { id: user.id, token: res.i } : null);
			},
			cancelled: () => {
				resolve(null);
			},
			closed: () => {
				dispose();
			},
		});
	});
}

export function getAccountWithSignupDialog(): Promise<{ id: string, token: string } | null> {
	return new Promise((resolve) => {
		const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkSignupDialog.vue')), {}, {
			done: async (res: Misskey.entities.SignupResponse) => {
				const user = JSON.parse(JSON.stringify(res));
				delete user.token;
				try {
					await addAccount(host, user, res.token);
					resolve({ id: res.id, token: res.token });
				} catch {
					await saveFailed();
					resolve(null);
				}
			},
			cancelled: () => {
				resolve(null);
			},
			closed: () => {
				dispose();
			},
		});
	});
}
