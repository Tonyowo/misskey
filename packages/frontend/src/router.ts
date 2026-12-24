/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { inject } from 'vue';
import { page } from '@/router.definition.js';
import { $i } from '@/i.js';
import { Nirax } from '@/lib/nirax.js';
import { ROUTE_DEF } from '@/router.definition.js';
import { analytics } from '@/analytics.js';
import { fromConversationList } from '@/pages/chat/mobile-layout.js';
import { DI } from '@/di.js';

export type Router = Nirax<typeof ROUTE_DEF>;

export function createRouter(fullPath: string): Router {
	return new Nirax(ROUTE_DEF, fullPath, !!$i, page(() => import('@/pages/welcome.vue')), new Set([
		'/', '/reset-password/:token?', '/signup-complete/:code', '/verify-email/:code',
	]));
}

export const mainRouter = createRouter(window.location.pathname + window.location.search + window.location.hash);

window.addEventListener('popstate', (event) => {
	mainRouter.replaceByPath(window.location.pathname + window.location.search + window.location.hash);
});

mainRouter.addListener('push', ctx => {
	const state = {
		fromApp: true,
		...(fromConversationList(ctx.beforeFullPath, ctx.fullPath) ? { fromConversationList: true } : {}),
		...(ctx.fullPath.startsWith('/settings/') && (ctx.beforeFullPath === '/my' || ($i && ctx.beforeFullPath.split(/[/?#]/u)[1] === `@${$i.username}`) || ctx.beforeFullPath.startsWith('/settings')) ? { fromSettingsEntry: true } : {}),
	};
	window.history.pushState(state, '', ctx.fullPath);
});

mainRouter.addListener('replace', ctx => {
	// Initial navigation and popstate already point at the target history entry.
	const sameEntry = ctx.fullPath === window.location.pathname + window.location.search + window.location.hash;
	// A replacement keeps the previous browser entry. Retain page-specific state only for the same path.
	const samePage = window.location.pathname === ctx.fullPath.split(/[?#]/u)[0];
	const state = sameEntry || samePage ? window.history.state : window.history.state?.fromApp ? { fromApp: true } : {};
	window.history.replaceState(state, '', ctx.fullPath);
});

mainRouter.addListener('forceReplace', ctx => {
	window.location.replace(ctx.fullPath);
});

mainRouter.addListener('forcePush', ctx => {
	window.location.href = ctx.fullPath;
});

mainRouter.addListener('change', ctx => {
	if (_DEV_) console.log('mainRouter: change', ctx.fullPath);
	analytics.page({
		path: ctx.fullPath,
		title: ctx.fullPath,
	});
});

mainRouter.init();

export function useRouter(): Router {
	return inject(DI.router, null) ?? mainRouter;
}
