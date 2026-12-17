<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker path="/settings/accounts" :label="i18n.ts._communityAccount.accounts" :keywords="['accounts', i18n.ts.accounts]" icon="ti ti-users">
	<AccountPanel :title="labels.accounts">
		<button v-for="x in accounts" :key="x.host + '/' + x.id" type="button" class="_button" :class="[ui.row, $style.account]" @click="showMenu(x.host, x.id, $event)">
			<MkAvatar v-if="x.user" :user="x.user" :link="false" :preview="false" :class="$style.avatar"/>
			<i v-else class="ti ti-user" :class="$style.avatar" aria-hidden="true"></i>
			<span>
				<strong class="_nowrap"><MkUserName v-if="x.user" :user="x.user"/><template v-else>{{ x.username }}</template></strong>
				<small class="_nowrap _monospace">@{{ x.username }}<template v-if="x.host !== host">@{{ x.host }}</template></small>
			</span>
			<small v-if="x.host === host && x.id === $i.id" :class="$style.current">{{ labels.current }}</small>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</button>
		<button type="button" class="_button" :class="ui.row" :aria-label="i18n.ts.addAccount" @click="addAccount">
			<i class="ti ti-plus" aria-hidden="true"></i>{{ labels.add }}
		</button>
	</AccountPanel>
</SearchMarker>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import AccountPanel from './account-panel.vue';
import ui from './account.module.scss';
import { ensureSignin } from '@/i.js';
import { host } from '@@/js/config.js';
import type { MenuItem } from '@/types/menu.js';
import * as os from '@/os.js';
import { getAccountMenu, switchAccount, removeAccount, login, getAccountWithSigninDialog, getAccountWithSignupDialog, accountList } from '@/accounts.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';

const labels = i18n.ts._communityAccount;
const $i = ensureSignin();
const accounts = computed(() => {
	const entries = accountList();
	const current = entries.find(x => x.host === host && x.id === $i.id);
	return current ? entries : [{ host, id: $i.id, username: $i.username, user: $i }, ...entries];
});

async function showMenu(server: string, id: string, ev: PointerEvent) {
	if (server === host && id === $i.id) {
		const anchor = ev.currentTarget as HTMLElement;
		os.popupMenu(await getAccountMenu({ withExtraOperation: true }), anchor);
		return;
	}
	let menu: MenuItem[];

	menu = [{
		text: i18n.ts.switch,
		icon: 'ti ti-switch-horizontal',
		action: () => switchAccount(server, id),
	}, {
		text: i18n.ts.remove,
		icon: 'ti ti-trash',
		action: () => removeAccount(server, id),
	}];

	os.popupMenu(menu, ev.currentTarget ?? ev.target);
}

function addAccount(ev: PointerEvent) {
	os.popupMenu([{
		text: i18n.ts.existingAccount,
		action: () => { addExistingAccount(); },
	}, {
		text: i18n.ts.createAccount,
		action: () => { createAccount(); },
	}], ev.currentTarget ?? ev.target);
}

function addExistingAccount() {
	getAccountWithSigninDialog().then((res) => {
		if (res != null) {
			os.success();
		}
	});
}

function createAccount() {
	getAccountWithSignupDialog().then((res) => {
		if (res != null) {
			login(res.token);
		}
	});
}

definePage(() => ({ title: labels.accounts, icon: 'ti ti-users' }));
</script>

<style lang="scss" module>
button.account {
	min-height: 82px;
	padding-block: 12px;
	font-weight: 400;

	.avatar {
		flex: none;
		width: 53px;
		height: 53px;
		border-radius: 15px;
		overflow: hidden;
		background: var(--MI_THEME-bg);
		text-align: center;
		line-height: 53px;
		> :first-child { border-radius: inherit; }
	}

	strong, small { display: block; }
	span small { margin-top: 6px; color: var(--MI_THEME-muted); font-size: .92rem; line-height: 1.4; }
	.current {
		max-width: 32%;
		padding: 5px 9px;
		border-radius: 16px;
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
	}
}
</style>
