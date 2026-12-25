/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from './fixtures.js';
import {
	// const
	ADMIN_SETUP_PASSWORD, BASE_URL,
	// locator helper
	locateMkInput, locateMkSwitch, locateMkTextarea,
	// utils
	registerUser, resetState, visitHome, closeUserSetupDialog, postNote,
	// page utils
	waitApiResponse, signIn,
} from './utils.js';
import type { RegisteredUser } from './utils.js';

test.describe('Before setup instance', () => {
	test.beforeEach(async ({ request }) => {
		await resetState();
	});

	test('successfully loads', async ({ page }) => {
		await visitHome(page);
	});

	test('setup instance', async ({ page }) => {
		await visitHome(page);

		await locateMkInput(page, 'admin-initial-password').fill(ADMIN_SETUP_PASSWORD);
		await locateMkInput(page, 'admin-username').fill('admin');
		await locateMkInput(page, 'admin-password').fill('admin1234');

		const signupResponse = waitApiResponse(page, '/api/admin/accounts/create');
		await page.getByTestId('admin-ok').click();
		await signupResponse;

		await page.getByTestId('next').click();
		await locateMkInput(page, 'server-setup-server-name').fill('Testskey');
		const updateMetaResponse = waitApiResponse(page, '/api/admin/update-meta');
		await page.getByTestId('server-setup-wizard-apply').click();
		await updateMetaResponse;
	});
});

test.describe('After setup instance', () => {
	test.beforeEach(async ({ request }) => {
		await resetState();
		const admin = await registerUser('admin', 'pass', true);
		// The custom registration flow requires consent to configured community rules.
		const response = await request.post(`${BASE_URL}/api/admin/update-meta`, { data: { i: admin.token, serverRules: ['Respect other community members.'] } });
		test.expect(response.ok()).toBeTruthy();
	});

	test('successfully loads', async ({ page }) => {
		await visitHome(page);
	});

	test('visitor dialogs keep the entrance and restore sign-in after recovery', async ({ page }) => {
		await visitHome(page);
		await page.getByTestId('signup').click();
		await page.getByTestId('signup-to-signin').click();
		const identity = locateMkInput(page, 'signin-username');
		await identity.fill('alice');
		const recover = page.getByTestId('signin-recover');
		await recover.click();
		await test.expect(page.getByTestId('password-recovery')).toBeVisible();
		await test.expect(identity).toBeHidden();
		await test.expect(page.locator('[data-auth-window]')).toHaveCount(1);
		await test.expect(page.locator('._modalBg img, img[src="/client-assets/misskey.svg"]')).toHaveCount(0);
		await page.getByTestId('recover-back').click();
		await test.expect(recover).toBeFocused();
		await test.expect(identity).toHaveValue('alice');
	});

	test('visitor auth keeps Tab inside each step and restores the original trigger', async ({ page }) => {
		await visitHome(page);
		for (const [trigger, step, last] of [
			['signin', '', 'signin-to-signup'],
			['signup', '', 'signup-to-signin'],
			['signin', 'signin-recover', 'recover-back'],
			['signup', 'signup-to-signin', 'signin-to-signup'],
		]) {
			const opener = page.getByTestId(trigger);
			await opener.click();
			if (step) await page.getByTestId(step).click();
			const dialog = page.locator('[data-auth-window]');
			const close = dialog.getByTestId('modal-window-close');
			await test.expect(dialog.getByTestId(last)).toBeVisible();
			await close.focus();
			await page.keyboard.press('Shift+Tab');
			await test.expect(dialog.getByTestId(last)).toBeFocused();
			await page.keyboard.press('Tab');
			await test.expect(close).toBeFocused();
			if (trigger === 'signin') await page.keyboard.press('Escape');
			else await close.click();
			await test.expect(dialog).toHaveCount(0);
			await test.expect(opener).toBeFocused();
		}
	});

	test('signup', async ({ page }) => {
		await visitHome(page);

		await page.getByTestId('signup').click();
		await page.getByTestId('signup-rules-continue').waitFor({ state: 'visible' });
		test.expect(await page.getByTestId('signup-rules-continue').isDisabled()).toBeTruthy();

		await locateMkSwitch(page, 'signup-rules-server-agree').click();
		await test.expect(page.getByTestId('modal-dialog-ok')).toHaveCount(0);
		await page.getByTestId('signup-rules-continue').click();

		test.expect(await page.getByTestId('signup-submit').isDisabled()).toBeTruthy();
		await locateMkInput(page, 'signup-username').fill('alice');
		test.expect(await page.getByTestId('signup-submit').isDisabled()).toBeTruthy();
		await locateMkInput(page, 'signup-password').fill('alice1234');
		test.expect(await page.getByTestId('signup-submit').isDisabled()).toBeTruthy();
		await locateMkInput(page, 'signup-password-retype').fill('alice1234');
		test.expect(await page.getByTestId('signup-submit').isDisabled()).toBeTruthy();
		await locateMkInput(page, 'signup-invitation-code').fill('test-invitation-code');
		test.expect(await page.getByTestId('signup-submit').isDisabled()).toBeFalsy();

		await locateMkInput(page, 'signup-password').fill('alice12345');
		await test.expect(page.getByTestId('signup-submit')).toBeDisabled();
		await locateMkInput(page, 'signup-password').fill('alice1234');
		await test.expect(page.getByTestId('signup-submit')).toBeEnabled();

		const signupResponse = waitApiResponse(page, '/api/signup');
		await page.getByTestId('signup-submit').click();
		await signupResponse;
	});

	test('signup with duplicated username', async ({ page }) => {
		await registerUser('alice', 'alice1234');
		await visitHome(page);

		await page.getByTestId('signup').click();
		await page.getByTestId('signup-rules-continue').waitFor({ state: 'visible' });
		test.expect(await page.getByTestId('signup-rules-continue').isDisabled()).toBeTruthy();

		await locateMkSwitch(page, 'signup-rules-server-agree').click();
		await test.expect(page.getByTestId('modal-dialog-ok')).toHaveCount(0);
		test.expect(await page.getByTestId('signup-rules-continue').isDisabled()).toBeFalsy();
		await page.getByTestId('signup-rules-continue').click();

		await locateMkInput(page, 'signup-username').fill('alice');
		await locateMkInput(page, 'signup-password').fill('alice1234');
		await locateMkInput(page, 'signup-password-retype').fill('alice1234');
		test.expect(await page.getByTestId('signup-submit').isDisabled()).toBeTruthy();
	});
});

test.describe('After user signup', () => {
	let admin: RegisteredUser;
	let alice: RegisteredUser;

	test.beforeEach(async () => {
		await resetState();
		admin = await registerUser('admin', 'pass', true);
		alice = await registerUser('alice', 'alice1234');
	});

	test('successfully loads', async ({ page }) => {
		await visitHome(page);
	});

	test('signin', async ({ page }) => {
		await visitHome(page);

		await page.getByTestId('signin').click();

		await page.getByTestId('signin-page-input').waitFor({ state: 'visible', timeout: 10000 });
		await locateMkInput(page, 'signin-username').fill('alice');
		await test.expect(page.getByTestId('signin-password')).toBeVisible();
		await locateMkInput(page, 'signin-password').fill('alice1234');

		const signinResponse = waitApiResponse(page, '/api/signin-flow');
		// Enterキーで続行できるかどうかの確認も兼ねる
		await page.keyboard.press('Enter');
		await signinResponse;
	});

	test('suspend', async ({ page }) => {
		await page.request.post(`${BASE_URL}/api/admin/suspend-user`, {
			data: {
				i: admin.token,
				userId: alice.id,
			},
		});

		await visitHome(page);

		await page.getByTestId('signin').click();

		await page.getByTestId('signin-page-input').waitFor({ state: 'visible', timeout: 10000 });
		await locateMkInput(page, 'signin-username').fill('alice');
		await locateMkInput(page, 'signin-password').fill('alice1234');
		await page.keyboard.press('Enter');

		await page.getByText('This account has been suspended due to').waitFor({ timeout: 10000 });
	});
});

test.describe('After user signed in', () => {
	test.beforeEach(async ({ page }) => {
		await resetState();
		await registerUser('admin', 'pass', true);
		await registerUser('alice', 'alice1234');
		await signIn(page, 'alice', 'alice1234');
	});

	test('successfully loads', async ({ page }) => {
		// 表示に時間がかかるのでデフォルト秒数だとタイムアウトする
		await page.getByTestId('user-setup-continue').waitFor({ state: 'visible', timeout: 30000 });
	});

	test('account setup wizard', async ({ page }) => {
		// 表示に時間がかかるのでデフォルト秒数だとタイムアウトする
		await page.getByTestId('user-setup-continue').click({ timeout: 30000 });

		await page.getByTestId('user-setup-profile').click();
		await locateMkInput(page, 'user-setup-user-name').fill('ありす');
		await locateMkTextarea(page, 'user-setup-user-description').fill('ほげ');
		// TODO: アイコン設定のテスト
		await page.getByTestId('user-setup-continue').click();

		// おすすめユーザーから興味の選択に戻っても、保存済みのプロフィールは残る
		await page.getByTestId('user-setup-back').click();
		await test.expect(page.getByTestId('user-setup-browse')).toBeVisible();
		await page.getByTestId('user-setup-continue').click();
		await page.getByTestId('user-setup-profile').click();
		await test.expect(locateMkInput(page, 'user-setup-user-name')).toHaveValue('ありす');
		await test.expect(locateMkTextarea(page, 'user-setup-user-description')).toHaveValue('ほげ');
		await page.getByTestId('user-setup-skip').click();
		await test.expect(page.getByTestId('user-setup-back')).toBeVisible();
		await page.getByTestId('user-setup-continue').click();

		await page.getByTestId('user-setup-dialog').getByTestId('modal-window-close').waitFor({ state: 'hidden' });
	});
});

test.describe('After user setup', () => {
	test.beforeEach(async ({ page }) => {
		await resetState();
		await registerUser('admin', 'pass', true);
		await registerUser('alice', 'alice1234');
		await signIn(page, 'alice', 'alice1234');

		await closeUserSetupDialog(page);
	});

	test('note', async ({ page }) => {
		await postNote(page, 'Hello, Misskey!');
	});

	test('open note form with hotkey', async ({ page }) => {
		await page.getByTestId('open-post-form').waitFor({ state: 'visible' });
		await page.keyboard.press('KeyN');
		await page.getByTestId('post-form-text').waitFor({ state: 'visible' });
		await page.keyboard.press('Escape');
		await page.getByTestId('post-form-text').waitFor({ state: 'hidden' });
	});
});

// TODO: 投稿フォームの公開範囲指定のテスト
// TODO: 投稿フォームのファイル添付のテスト
// TODO: 投稿フォームのハッシュタグ保持フィールドのテスト
