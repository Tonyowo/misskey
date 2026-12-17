<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker v-slot="{ isParentOfTarget }" path="/settings/navbar" :label="i18n.ts.navbar" icon="ti ti-list" :keywords="['navbar', 'menu', 'sidebar']">
	<label :class="ui.field">{{ labels.desktop }}
		<select v-model="menuDisplay">
			<option value="sideFull">{{ labels.full }}</option>
			<option value="sideIcon">{{ labels.icons }}</option>
		</select>
	</label>
	<label :class="ui.field">{{ labels.sidebar }}
		<select v-model="communitySidebar">
			<option :value="true">{{ i18n.ts.auto }}</option>
			<option :value="false">{{ i18n.ts.widgets }}</option>
		</select>
	</label>
	<label :class="ui.field">{{ labels.mobile }}
		<select v-model="communityMobileNavigation">
			<option :value="true">{{ labels.five }}</option>
			<option :value="false">{{ labels.classic }}</option>
		</select>
	</label>
	<label :class="ui.toggle">{{ i18n.ts._communityLayout.compact }}<input v-model="communityDesktopNavigation" type="checkbox" role="switch"/></label>
	<p :class="ui.hint">{{ labels.instant }}</p>
	<details :class="ui.details" :open="isParentOfTarget">
		<summary>{{ i18n.ts.advancedSettings }}</summary>
		<div class="_gaps_m">
			<MkPreferenceContainer k="communityDesktopNavigation">
				<MkSwitch v-model="communityDesktopNavigation">
					<template #label>{{ i18n.ts._communityLayout.compact }}</template>
					<template #caption>{{ i18n.ts._communityLayout.compactHint }}</template>
				</MkSwitch>
			</MkPreferenceContainer>
			<MkPreferenceContainer k="communitySidebar">
				<MkSwitch v-model="communitySidebar">
					<template #label>{{ i18n.ts._communityLayout.sidebar }}</template>
					<template #caption>{{ i18n.ts._communityLayout.sidebarHint }}</template>
				</MkSwitch>
			</MkPreferenceContainer>
			<MkPreferenceContainer k="communityMobileNavigation">
				<MkSwitch v-model="communityMobileNavigation">
					<template #label>{{ i18n.ts._community.mobileNavigation }}</template>
				</MkSwitch>
			</MkPreferenceContainer>
			<FormSlot>
				<template #label>{{ i18n.ts.navbar }}</template>
				<MkContainer :showHeader="false">
					<MkDraggable
						v-model="items"
						direction="vertical"
						manualDragStart
					>
						<template #default="{ item, dragStart }">
							<div
								v-if="item.type === '-' || navbarItemDef[item.type]"
								:class="$style.item"
							>
								<button class="_button" :class="$style.itemHandle" :aria-label="i18n.ts.sort" :draggable="true" @dragstart.stop="dragStart"><i class="ti ti-menu"></i></button>
								<i class="ti-fw" :class="[$style.itemIcon, navbarItemDef[item.type]?.icon]"></i><span :class="$style.itemText">{{ navbarItemDef[item.type]?.title ?? i18n.ts.divider }}</span>
								<button class="_button" :class="$style.itemRemove" :aria-label="i18n.ts.remove" @click="removeItem(item.id)"><i class="ti ti-x"></i></button>
							</div>
						</template>
					</MkDraggable>
				</MkContainer>
			</FormSlot>
			<div class="_buttons">
				<MkButton @click="addItem"><i class="ti ti-plus"></i> {{ i18n.ts.addItem }}</MkButton>
				<MkButton danger @click="reset"><i class="ti ti-reload"></i> {{ i18n.ts.default }}</MkButton>
				<MkButton primary class="save" @click="save"><i class="ti ti-device-floppy"></i> {{ i18n.ts.save }}</MkButton>
			</div>

			<MkRadios
				v-model="menuDisplay"
				:options="[
					{ value: 'sideFull', label: labels.full },
					{ value: 'sideIcon', label: labels.icons },
				]"
			>
				<template #label>{{ i18n.ts.display }}</template>
			</MkRadios>

			<SearchMarker :keywords="['navbar', 'sidebar', 'toggle', 'button', 'sub']">
				<MkPreferenceContainer k="showNavbarSubButtons">
					<MkSwitch v-model="showNavbarSubButtons">
						<template #label><SearchLabel>{{ i18n.ts._settings.showNavbarSubButtons }}</SearchLabel></template>
					</MkSwitch>
				</MkPreferenceContainer>
			</SearchMarker>
		</div>
	</details>
</SearchMarker>
</template>

<script lang="ts" setup>
import ui from './account.module.scss';
import { computed, ref } from 'vue';
import MkRadios from '@/components/MkRadios.vue';
import MkButton from '@/components/MkButton.vue';
import FormSlot from '@/components/form/slot.vue';
import MkContainer from '@/components/MkContainer.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkPreferenceContainer from '@/components/MkPreferenceContainer.vue';
import MkDraggable from '@/components/MkDraggable.vue';
import * as os from '@/os.js';
import { navbarItemDef } from '@/navbar.js';
import { store } from '@/store.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { getInitialPrefValue } from '@/preferences/manager.js';
import { genId } from '@/utility/id.js';

const labels = i18n.ts._communityPreferences;

const items = ref(prefer.s.menu.map(x => ({
	id: genId(),
	type: x,
})));
const itemTypeValues = computed(() => items.value.map(x => x.type));

const communityDesktopNavigation = prefer.model('communityDesktopNavigation');
const communitySidebar = prefer.model('communitySidebar');
const communityMobileNavigation = prefer.model('communityMobileNavigation');
const menuDisplay = store.model('menuDisplay');
const showNavbarSubButtons = prefer.model('showNavbarSubButtons');

async function addItem() {
	const menu = Object.keys(navbarItemDef).filter(k => !itemTypeValues.value.includes(k));
	const { canceled, result: item } = await os.select({
		title: i18n.ts.addItem,
		items: [...menu.map(k => ({
			value: k, label: navbarItemDef[k].title,
		})), {
			value: '-', label: i18n.ts.divider,
		}],
	});
	if (canceled || item == null) return;
	items.value = [...items.value, {
		id: genId(),
		type: item,
	}];
}

function removeItem(itemId: string) {
	items.value = items.value.filter(i => i.id !== itemId);
}

function save() {
	prefer.commit('menu', itemTypeValues.value);
	os.success();
}

function reset() {
	items.value = getInitialPrefValue('menu').map(x => ({
		id: genId(),
		type: x,
	}));
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts.navbar,
	icon: 'ti ti-list',
}));
</script>

<style lang="scss" module>
.item {
	position: relative;
	display: block;
	line-height: 2.85rem;
	text-overflow: ellipsis;
	overflow: hidden;
	white-space: nowrap;
	color: var(--MI_THEME-navFg);
}

.itemIcon {
	position: relative;
	width: 32px;
	margin-right: 8px;
}

.itemText {
	position: relative;
	font-size: 0.9em;
}

.itemRemove {
	position: absolute;
	z-index: 10000;
	width: 32px;
	height: 32px;
	color: var(--MI_THEME-error);
	right: 8px;
	opacity: 0.8;
}

.itemHandle {
	cursor: move;
	width: 32px;
	height: 32px;
	margin: 0 8px;
	opacity: 0.5;
}
</style>
