/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { test } from './fixtures.js';
import { registerUser, resetState } from './shared.js';

test.use({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block', trace: 'off' });

test('desktop guest can skip the timeline and tab through the shared note and replies', async ({ page, request, baseURL }) => {
	if (!baseURL || !/^http:\/\/localhost:\d+$/.test(baseURL)) throw new Error('Local test server required');
	await resetState(baseURL);
	const author = await registerUser(baseURL, 'admin', randomUUID(), true);
	async function post(text: string, replyId?: string) {
		const response = await request.post('/api/notes/create', { data: { i: author.token, text, replyId, localOnly: true } });
		test.expect(response.ok()).toBe(true);
		return (await response.json()).createdNote.id as string;
	}
	const parent = await post('上文 #parent');
	const id = await post('分享正文 #first #second', parent);
	await post('评论 #discussion', id);
	await page.addInitScript(() => localStorage.setItem('lang', 'zh-CN'));
	await page.goto('/notes/' + id);
	await page.getByTestId('signin').waitFor();
	await page.locator('[data-visitor-note-body] a[href="/tags/first"]').waitFor();
	await page.keyboard.press('Tab');
	const skip = page.getByRole('button', { name: '跳到正文' });
	await test.expect(skip).toBeFocused();
	await test.expect(skip).toBeInViewport();
	await page.keyboard.press('Enter');
	const body = page.locator('[data-visitor-note-body]:focus');
	await test.expect(body).toHaveAttribute('data-visitor-note-body', id);
	await test.expect(body).toContainText('分享正文');
	await test.expect(body).not.toContainText('上文');
	await test.expect(body).toBeInViewport();
	await page.keyboard.press('Tab');
	await test.expect(page.locator(':focus')).toHaveAttribute('href', '/notes/' + parent);
	for (const tag of ['first', 'second']) {
		await page.keyboard.press('Tab');
		await test.expect(page.locator(':focus')).toHaveAttribute('href', '/tags/' + tag);
	}
	const reply = page.locator('article:has(> [data-visitor-note-body]) ~ div a[href="/tags/discussion"]');
	await reply.waitFor();
	for (let i = 0; i < 32; i++) {
		await page.keyboard.press('Tab');
		if (await reply.evaluate(link => link.matches(':focus'))) break;
	}
	await test.expect(reply).toBeFocused();
	await test.expect(page).toHaveURL(baseURL + '/notes/' + id);
	await page.keyboard.press('Shift+Tab');
	await test.expect(page.locator('a[href="/tags/discussion"]:focus')).toHaveCount(0);

	// Serve the guest shell without server-rendered note data and hold the API response.
	await page.route('**/notes/' + id, async route => {
		await route.fulfill({ response: await route.fetch({ url: baseURL + '/explore' }) });
	});
	let release!: () => void;
	const loading = new Promise<void>(resolve => { release = resolve; });
	await page.route('**/api/notes/show', async route => {
		await loading;
		await route.continue();
	});
	await Promise.all([page.waitForRequest('**/api/notes/show'), page.reload()]);
	await skip.waitFor();
	await page.keyboard.press('Tab');
	await test.expect(skip).toBeFocused();
	await page.keyboard.press('Enter');
	await test.expect(page.locator('[data-visitor-note-body]')).toHaveCount(0);
	release();
	await test.expect(body).toHaveAttribute('data-visitor-note-body', id);

	await page.setViewportSize({ width: 390, height: 844 });
	await test.expect(skip).toHaveCount(0);
});
