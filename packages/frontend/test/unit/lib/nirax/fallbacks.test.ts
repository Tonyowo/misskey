/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { assert, describe, test } from 'vitest';
import { Nirax } from '@/lib/nirax.js';
import { createRouter, loginFallbackComponent, privateComponent, notFoundRouteComponent } from './fixture.js';

describe('[NIRAX] フォールバック', () => {
	test('pushの際、ページが見つからなかったらforcePushを発火する', () => {
		const router = createRouter('/');
		const forcePushes: string[] = [];

		router.addListener('forcePush', ctx => {
			forcePushes.push(ctx.fullPath);
			assert.strictEqual(ctx.onInit, false);
		});

		router.init();

		router.pushByPath('/missing');

		assert.deepStrictEqual(forcePushes, ['/missing']);
		assert.strictEqual(router.getCurrentFullPath(), '/');
		assert.strictEqual(router.current.route.path, '/');
	});

	test('replaceの際、ページが見つからなかったらforceReplaceを発火する', () => {
		const router = createRouter('/');
		const forceReplacements: string[] = [];

		router.addListener('forceReplace', ctx => {
			forceReplacements.push(ctx.fullPath);
			assert.strictEqual(ctx.onInit, false);
		});

		router.init();

		router.replaceByPath('/also-missing');

		assert.deepStrictEqual(forceReplacements, ['/also-missing']);
		assert.strictEqual(router.getCurrentFullPath(), '/');
		assert.strictEqual(router.current.route.path, '/');
	});

	test('初期ページが見つからない場合でも初回はforceReplaceを発火しない', () => {
		const router = createRouter('/missing');
		const forceReplacements: string[] = [];

		router.addListener('forceReplace', ctx => {
			forceReplacements.push(ctx.fullPath);
			assert.strictEqual(ctx.onInit, true);
		});

		router.init();

		assert.deepStrictEqual(forceReplacements, []); // 初回はforceReplaceを発火しない
		assert.strictEqual(router.getCurrentFullPath(), '/missing');
		assert.strictEqual(router.current.route.path, '/:(*)');
	});

	test('初期ページが見つからない場合でも、initで明示した場合はforceReplaceを発火する', () => {
		const router = createRouter('/missing');
		const forceReplacements: string[] = [];

		router.addListener('forceReplace', ctx => {
			forceReplacements.push(ctx.fullPath);
			assert.strictEqual(ctx.onInit, true);
		});

		router.init(true); // forceReplaceを強制的に発火させる

		assert.deepStrictEqual(forceReplacements, ['/missing']);
		assert.strictEqual(router.getCurrentFullPath(), '/missing');
		assert.strictEqual(router.current.route.path, '/:(*)');
	});

	test('loginRequired uses the sign-in page without mutating shared routes', () => {
		const router = createRouter('/', false);

		router.init();

		router.pushByPath('/private');

		assert.strictEqual(router.current.route.path, '/private');
		assert.ok('component' in router.current.route);
		assert.strictEqual(router.current.route.component, loginFallbackComponent);
		assert.strictEqual(router.current.props.get('loginRoute'), '/private');

		const member = createRouter('/private');
		member.init();
		assert.ok('component' in member.current.route);
		assert.strictEqual(member.current.route.component, privateComponent);
		assert.strictEqual(member.current.props.has('loginRoute'), false);
	});

	test('initial guest render and replace keep the destination and separate genuine 404s', () => {
		const url = '/private?tab=alerts#today';
		const router = createRouter(url, false);
		assert.ok('component' in router.current.route);
		assert.strictEqual(router.current.route.component, loginFallbackComponent);
		router.init();
		assert.strictEqual(router.getCurrentFullPath(), url);
		router.replaceByPath('/');
		router.replaceByPath(url);
		assert.strictEqual(router.current.props.get('loginRoute'), '/private');
		assert.strictEqual(router.getCurrentFullPath(), url);

		const missing = createRouter('/missing', false);
		missing.init();
		assert.ok('component' in missing.current.route);
		assert.strictEqual(missing.current.route.component, notFoundRouteComponent);
		assert.strictEqual(missing.current.props.has('loginRoute'), false);
	});

	test('protected child routes do not mount their parent or expose route parameters to the login page', () => {
		const router = new Nirax([{
			path: '/nested',
			component: privateComponent,
			children: [{
				path: '/:room',
				loginRequired: true,
				query: { invite: 'invite' },
				component: privateComponent,
			}],
		}], '/nested/abc?invite=example', false, loginFallbackComponent);
		router.init();
		assert.ok('component' in router.current.route);
		assert.strictEqual(router.current.route.component, loginFallbackComponent);
		assert.isUndefined(router.current.child);
		assert.deepStrictEqual([...router.current.props], [['loginRoute', '/nested']]);
		assert.strictEqual(router.getCurrentFullPath(), '/nested/abc?invite=example');
	});
});

test('entrance policy hides public routes and nested props while retaining the login destination', () => {
	const defs = [{ path: '/', component: privateComponent }, { path: '/notes/:id', component: privateComponent }];
	const path = '/notes/abc?comment=xyz';
	const router = new Nirax(defs, path, false, loginFallbackComponent, new Set(['/']));
	router.init();
	assert.equal('component' in router.current.route && router.current.route.component, loginFallbackComponent);
	assert.equal(router.current.props.size, 0);
	assert.equal(router.getCurrentFullPath(), path);
	router.replaceByPath('/');
	assert.equal('component' in router.current.route && router.current.route.component, privateComponent);
	router.pushByPath(path);
	assert.equal('component' in router.current.route && router.current.route.component, loginFallbackComponent);
	const member = new Nirax(defs, path, true, loginFallbackComponent, new Set(['/']));
	assert.equal(member.current.props.get('id'), 'abc');
});
