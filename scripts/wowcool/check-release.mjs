/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import './check-community-languages.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename } from 'node:path';

const read = file => readFileSync(file, 'utf8');
const timeline = read('packages/frontend/src/pages/timeline.vue');
const tabs = timeline.split('const communityTabs = computed(() => {')[1].split('return tabs;')[0];
assert.deepEqual([...tabs.matchAll(/key: '([^']+)'/g)].map(m => m[1]), ['local', 'home']);
assert.equal(tabs.match(/tabs\.push/g)?.length, 2);
assert(timeline.includes("if (communityHome.value) return isAvailableBasicTimeline('local') ? 'local' : 'home'"));
assert(timeline.includes('if (communityHome.value) return sidebarSearch.value ? [] : [search];'));
assert(!timeline.includes('ti-adjustments-horizontal'));
assert(!read('packages/frontend/src/ui/_common_/navbar.vue').includes('communitySidebarSearch'));
const row = read('packages/frontend/src/pages/user/relation-row.vue');
for (const part of ['@{{ user.username }}', 'v-if="user.host"><wbr/>@{{ user.host }}', 'userPage(user)', 'overflow-wrap: anywhere']) assert(row.includes(part), part);

assert(!read('packages/frontend/src/router.definition.ts').includes("import('@/pages/kuping-awards.vue')"));
for (const page of ['kuping', 'kuping-sidebar', 'kuping-ranking']) {
	assert(!read('packages/frontend/src/pages/' + page + '.vue').includes('/works/awards'), page);
}

const vite = 'built/_frontend_vite_';
const manifest = JSON.parse(read(vite + '/manifest.json'));
const chunks = [...new Set(Object.values(manifest).map(m => m.file).filter(f => /^scripts\/.*\.js$/.test(f)))];
assert(chunks.length > 0);
const labels = { 'zh-CN': ['广场', '关注'], 'zh-TW': ['廣場', '追蹤'], 'en-US': ['Local', 'Following'], 'ja-JP': ['ローカル', 'フォロー中'] };
for (const [lang, [local, home]] of Object.entries(labels)) {
	const js = chunks.map(name => read(vite + '/' + lang + '/' + basename(name))).join('\n');
	const marker = 'key:`local`,title:"' + local + '"';
	const pos = js.indexOf(marker);
	assert(pos > 0, lang);
	const group = js.slice(js.lastIndexOf('=[]', pos), pos + 260).match(/^=\[\].*?,[\w$]+\}\),/)?.[0] ?? '';
	assert(group.length > 0 && group.length < 260 && group.includes('key:`home`,title:"' + home + '"'), lang);
	assert.deepEqual([...group.matchAll(/key:`([^`]+)`/g)].map(m => m[1]), ['local', 'home']);
	if (lang === 'zh-CN') for (const label of ['公开测试中，功能未完善', '新用户注册', '社区新帖']) assert(js.includes(label), label);
}
const backend = 'packages/backend/built/';
assert(readdirSync(backend).some(f => f.endsWith('.js') && read(backend + f).includes('WOWCOOL_LIMITED_FEDERATION')));
if (process.argv[2] === '--production') {
	assert.match(process.argv[3] ?? '', /^[a-f0-9]{40}$/);
	assert.equal(read('RELEASE_SHA').trim(), process.argv[3]);
	assert(existsSync('.config/wowcool-limited-federation'));
}
console.log('WowCool release checks passed');
