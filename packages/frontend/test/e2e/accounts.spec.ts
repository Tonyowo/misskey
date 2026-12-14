/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { closeUserSetupDialog, locateMkInput, registerUser, resetState, signIn } from './shared.js';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('added accounts survive new tabs, reload and account switches', async ({ page, context, baseURL }) => {
	if (!baseURL || !/^http:\/\/localhost:\d+$/.test(baseURL)) throw new Error('Local test server required');
	test.setTimeout(90000);
	const password = randomUUID();
	const names = ['admin', 'alice', 'bob', 'carol'];
	await resetState(baseURL);
	await registerUser(baseURL, 'admin', password, true);
	const alice = await registerUser(baseURL, 'alice', password);
	await registerUser(baseURL, 'bob', password);
	await registerUser(baseURL, 'carol', password);
	await signIn(page, baseURL, 'admin', password);
	await closeUserSetupDialog(page);
	await page.goto('/settings/accounts');

	async function add(tab: Page, name: string) {
		await tab.getByRole('button', { name: 'Add account' }).click();
		await tab.getByText('Existing account', { exact: true }).click();
		await locateMkInput(tab, 'signin-username').fill(name);
		await tab.keyboard.press('Enter');
		await locateMkInput(tab, 'signin-password').fill(password);
		const response = tab.waitForResponse(r => r.url().endsWith('/api/signin-flow') && r.request().method() === 'POST');
		await tab.keyboard.press('Enter');
		expect((await response).ok()).toBe(true);
		await tab.getByTestId('signin-page-password').waitFor({ state: 'hidden' });
	}
	// Simulate a suspended tab that has missed preference and device broadcasts.
	const stale = await context.newPage();
	await stale.addInitScript(() => {
		window.BroadcastChannel = class extends BroadcastChannel {
			constructor(name: string) {
				super(name);
				if (['native:preferences', 'native:pizzax::base'].includes(name)) {
					this.onmessage = event => event.stopImmediatePropagation();
				}
			}
		};
	});
	await stale.goto('/settings/accounts');
	await stale.getByRole('button', { name: 'Add account' }).waitFor();
	const current = (tab: Page, name: string) => tab.locator('button').filter({ hasText: '@' + name }).first();
	async function verify(tab: Page, active: string, expected = names) {
		await expect(current(tab, active)).toBeVisible();
		await expect(tab.locator('._monospace')).toHaveText(expected.map(name => '@' + name));
		await current(tab, active).click();
		for (const name of expected.filter(n => n !== active)) {
			await expect(tab.getByRole('menuitem').filter({ hasText: name })).toHaveCount(1);
		}
		await tab.keyboard.press('Escape');
		await expect(tab.getByRole('menu')).toHaveCount(0);
	}

	const live = await context.newPage();
	await live.goto('/settings/accounts');
	await live.getByRole('button', { name: 'Add account' }).waitFor();
	for (const name of names.slice(1)) {
		await add(page, name);
		const expected = names.slice(0, names.indexOf(name) + 1);
		await verify(page, 'admin', expected);
		await verify(live, 'admin', expected);
	}
	await live.close();
	const other = await context.newPage();
	await other.goto('/settings/accounts');
	await verify(other, 'admin');
	await other.close();

	await add(stale, 'carol');
	await verify(stale, 'admin');
	await stale.close();
	await page.reload();
	await verify(page, 'admin');

	// Invalidate only the disposable user's old session; a duplicate login must replace it.
	const rotated = await page.request.post('/api/i/regenerate-token', { data: { i: alice.token, password } });
	expect(rotated.ok()).toBe(true);
	await add(page, 'alice');
	await verify(page, 'admin');

	let active = 'admin';
	for (const target of ['carol', 'bob', 'alice', 'admin']) {
		await current(page, active).click();
		const loaded = page.waitForEvent('load');
		await page.getByRole('menuitem').filter({ hasText: target }).click();
		await loaded;
		if (target !== 'admin') await closeUserSetupDialog(page);
		await verify(page, target);
		const identity = await page.evaluate(async () => {
			const { token } = JSON.parse(localStorage.getItem('account')!);
			const response = await fetch('/api/i', {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ i: token }),
			});
			return (await response.json()).username;
		});
		expect(identity).toBe(target);
		active = target;
	}

	// An authenticated response alone is not a successful save.
	await page.evaluate(() => {
		const put = IDBObjectStore.prototype.put;
		IDBObjectStore.prototype.put = function (value, key) {
			if (key === 'pizzax::base' && value.accountTokens) {
				IDBObjectStore.prototype.put = put;
				throw new DOMException('Storage full', 'QuotaExceededError');
			}
			return put.call(this, value, key);
		};
	});
	await add(page, 'bob');
	await expect(page.getByText(/Could not save the account on this device/)).toBeVisible();
	await page.getByTestId('modal-dialog-ok').click();
	await page.reload();
	await verify(page, 'admin');
});
