<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.preview">
	<div>
		<MkInput v-model="text">
			<template #label>{{ i18n.ts.text }}</template>
		</MkInput>
		<MkSwitch v-model="flag" :class="$style.preview__content1__switch_button">
			<span>{{ flag ? i18n.ts.enabled : i18n.ts.disabled }}</span>
		</MkSwitch>
		<div :class="$style.preview__content1__button">
			<MkButton inline>{{ i18n.ts.sample }}</MkButton>
			<MkButton inline primary>{{ i18n.ts._communityPanel.buttons }}</MkButton>
		</div>
	</div>
	<div :class="$style.preview__content2" style="pointer-events: none;">
		<Mfm :text="mfm"/>
	</div>
	<div :class="$style.preview__content3">
		<MkButton inline primary @click="openMenu">{{ i18n.ts.menu }}</MkButton>
		<MkButton inline primary @click="openDialog">{{ i18n.ts.dialog }}</MkButton>
		<MkButton inline primary @click="openForm">{{ i18n.ts._communityPanel.form }}</MkButton>
		<MkButton v-if="$i" inline primary @click="openDrive">{{ i18n.ts.drive }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import * as config from '@@/js/config.js';
import { i18n } from '@/i18n.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import * as os from '@/os.js';
import { $i } from '@/i.js';
import { chooseDriveFile } from '@/utility/drive.js';

const text = ref('');
const flag = ref(true);
const mfm = ref(`@${$i ? $i.username : 'guest'} ${i18n.ts._toolbox.sampleText}\n[${i18n.ts.home}](${config.url}) #Misskey`);

const openDialog = async () => {
	await os.alert({
		type: 'warning',
		title: i18n.ts.sample,
		text: text.value || i18n.ts.preview,
	});
};

const openForm = async () => {
	await os.form(i18n.ts._communityPanel.form, {
		foo: {
			type: 'boolean',
			default: true,
			label: i18n.ts.enabled,
		},
		bar: {
			type: 'number',
			default: 300,
			label: i18n.ts.sample,
		},
		baz: {
			type: 'string',
			default: text.value,
			label: i18n.ts.text,
		},
	});
};

const openDrive = async () => {
	await chooseDriveFile({
		multiple: false,
	});
};

const selectUser = async () => {
	await os.selectUser();
};

const openMenu = async (ev: PointerEvent) => {
	os.popupMenu([{
		type: 'label',
		text: i18n.ts.sample,
	}, {
		text: i18n.ts.create,
		action: () => {},
	}, {
		text: i18n.ts.preview,
		action: () => {},
	}, {
		text: i18n.ts.update,
		action: () => {},
	}, {
		text: i18n.ts.delete,
		danger: true,
		action: () => {},
	}], ev.currentTarget ?? ev.target);
};
</script>

<style lang="scss" module>
.preview {
	padding: 16px;

	&__content1 {

		&__switch_button {
			padding: 16px 0 8px 0;
		}

		&__input {
			padding: 8px 0 8px 0;

			div {
				margin: 0 8px 8px 0;
			}
		}

		&__button {
			padding: 4px 0 8px 0;

			button {
				margin: 0 8px 8px 0;
			}
		}
	}

	&__content2 {
		padding: 8px 0 8px 0;
	}

	&__content3 {
		padding: 8px 0 8px 0;

		button {
			margin: 0 8px 8px 0;

		}
	}
}
</style>
