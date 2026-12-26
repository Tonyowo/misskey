<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker path="/settings/profile" :label="i18n.ts.profile" :keywords="['profile']" icon="ti ti-user">
	<div class="_gaps_m">
		<div class="_panel" :class="$style.editor">
			<button v-if="$i.bannerUrl" class="_button" :class="$style.banner" :aria-label="labels.cover" :style="{ backgroundImage: $i.bannerUrl ? `url(${ $i.bannerUrl })` : '' }" @click="changeBanner"></button>
			<div :class="[$style.avatarContainer, { [$style.withBanner]: $i.bannerUrl }]">
				<button class="_button" :aria-label="i18n.ts._profile.changeAvatar" @click="changeAvatar">
					<MkAvatar :class="$style.avatar" :user="$i" :link="false" forceShowDecoration/>
				</button>
				<SearchMarker :keywords="['avatar', 'icon', 'change']">
					<button class="_button" :class="$style.changeAvatar" @click="changeAvatar"><i class="ti ti-camera"></i> <SearchLabel>{{ i18n.ts._profile.changeAvatar }}</SearchLabel></button>
				</SearchMarker>
				<SearchMarker :keywords="['banner', 'change']">
					<button class="_button" :class="$style.changeBanner" @click="changeBanner"><i class="ti ti-photo" aria-hidden="true"></i> <SearchLabel>{{ i18n.ts._communityProfile.cover }}</SearchLabel></button>
				</SearchMarker>
			</div>
			<SearchMarker :keywords="['name']">
				<MkInput v-model="basic.name" :ariaLabel="i18n.ts._profile.name" :disabled="saving" :mfmAutocomplete="['emoji']">
					<template #label><SearchLabel>{{ i18n.ts._profile.name }}</SearchLabel></template>
				</MkInput>
			</SearchMarker>
			<SearchMarker :keywords="['description', 'bio']">
				<MkTextarea v-model="basic.description" :ariaLabel="i18n.ts._profile.description" :disabled="saving" mfmAutocomplete mfmPreview>
					<template #label><SearchLabel>{{ i18n.ts._profile.description }}</SearchLabel></template>
					<template #caption>{{ i18n.ts._profile.youCanIncludeHashtags }}</template>
				</MkTextarea>
			</SearchMarker>
			<div :class="$style.details">
				<SearchMarker :keywords="['location', 'locale']">
					<MkInput v-model="basic.location" :ariaLabel="labels.location" :disabled="saving">
						<template #label><SearchLabel>{{ i18n.ts._communityProfile.location }}</SearchLabel></template>
					</MkInput>
				</SearchMarker>
				<SearchMarker :keywords="['birthday', 'birthdate', 'age']">
					<MkInput v-model="basic.birthday" :ariaLabel="i18n.ts.birthday" :disabled="saving" type="date">
						<template #label><SearchLabel>{{ i18n.ts.birthday }}</SearchLabel></template>
					</MkInput>
				</SearchMarker>
			</div>
			<div :class="$style.editorActions">
				<MkA to="/settings/avatar-decoration" class="_link"><i class="ti ti-sparkles" aria-hidden="true"></i> {{ i18n.ts._communityPreferences.decorate }}</MkA>
				<button class="_button" :class="$style.save" :disabled="saving || !Object.keys(changes).length" @click="saveBasic">{{ labels.save }}</button>
			</div>
		</div>

		<SearchMarker :keywords="['language', 'locale']">
			<MkSelect v-model="profile.lang" :items="languages">
				<template #label><SearchLabel>{{ i18n.ts.language }}</SearchLabel></template>
			</MkSelect>
		</SearchMarker>

		<SearchMarker :keywords="['metadata']">
			<FormSlot>
				<MkFolder>
					<template #icon><i class="ti ti-list"></i></template>
					<template #label><SearchLabel>{{ i18n.ts._profile.metadataEdit }}</SearchLabel></template>
					<template #footer>
						<div class="_buttons">
							<MkButton primary @click="saveFields"><i class="ti ti-check"></i> {{ i18n.ts.save }}</MkButton>
							<MkButton :disabled="fields.length >= 16" @click="addField"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>
							<MkButton v-if="!fieldEditMode" :disabled="fields.length <= 1" danger @click="fieldEditMode = !fieldEditMode"><i class="ti ti-trash"></i> {{ i18n.ts.delete }}</MkButton>
							<MkButton v-else @click="fieldEditMode = !fieldEditMode"><i class="ti ti-arrows-sort"></i> {{ i18n.ts.rearrange }}</MkButton>
						</div>
					</template>

					<div :class="$style.metadataRoot" class="_gaps_s">
						<MkInfo>{{ i18n.ts._profile.verifiedLinkDescription }}</MkInfo>

						<MkDraggable
							v-model="fields"
							direction="vertical"
							withGaps
							manualDragStart
						>
							<template #default="{ item, dragStart }">
								<div v-panel :class="$style.fieldDragItem">
									<button v-if="!fieldEditMode" class="_button" :class="$style.dragItemHandle" tabindex="-1" :draggable="true" @dragstart.stop="dragStart"><i class="ti ti-menu"></i></button>
									<button v-if="fieldEditMode" :disabled="fields.length <= 1" class="_button" :class="$style.dragItemRemove" @click="deleteField(item.id)"><i class="ti ti-x"></i></button>
									<div :class="$style.dragItemForm">
										<FormSplit :minWidth="200">
											<MkInput v-model="item.name" small :placeholder="i18n.ts._profile.metadataLabel">
											</MkInput>
											<MkInput v-model="item.value" small :placeholder="i18n.ts._profile.metadataContent">
											</MkInput>
										</FormSplit>
									</div>
								</div>
							</template>
						</MkDraggable>
					</div>
				</MkFolder>
				<template #caption>{{ i18n.ts._profile.metadataDescription }}</template>
			</FormSlot>
		</SearchMarker>

		<SearchMarker :keywords="['follow', 'message']">
			<MkInput v-model="profile.followedMessage" :max="200" manualSave :mfmPreview="false">
				<template #label><SearchLabel>{{ i18n.ts._profile.followedMessage }}</SearchLabel></template>
				<template #caption>
					<div><SearchText>{{ i18n.ts._profile.followedMessageDescription }}</SearchText></div>
					<div>{{ i18n.ts._profile.followedMessageDescriptionForLockedAccount }}</div>
				</template>
			</MkInput>
		</SearchMarker>

		<SearchMarker :keywords="['reaction']">
			<MkSelect
				v-model="reactionAcceptance"
				:items="[
					{ label: i18n.ts.all, value: null },
					...(instance.federation === 'none' ? [] : [{ label: i18n.ts.likeOnlyForRemote, value: 'likeOnlyForRemote' as const }]),
					{ label: i18n.ts.nonSensitiveOnly, value: 'nonSensitiveOnly' },
					...(instance.federation === 'none' ? [] : [{ label: i18n.ts.nonSensitiveOnlyForLocalLikeOnlyForRemote, value: 'nonSensitiveOnlyForLocalLikeOnlyForRemote' as const }]),
					{ label: i18n.ts.likeOnly, value: 'likeOnly' },
				]"
			>
				<template #label><SearchLabel>{{ i18n.ts.reactionAcceptance }}</SearchLabel></template>
			</MkSelect>
		</SearchMarker>

		<SearchMarker v-slot="advanced">
			<MkFolder :canPage="!advanced.isParentOfTarget" :defaultOpen="advanced.isParentOfTarget">
				<template #label><SearchLabel>{{ i18n.ts.advancedSettings }}</SearchLabel></template>

				<div class="_gaps_m">
					<SearchMarker :keywords="['cat']">
						<MkSwitch v-model="profile.isCat">
							<template #label><SearchLabel>{{ i18n.ts.flagAsCat }}</SearchLabel></template>
							<template #caption>{{ i18n.ts.flagAsCatDescription }}</template>
						</MkSwitch>
					</SearchMarker>

					<SearchMarker :keywords="['bot']">
						<MkSwitch v-model="profile.isBot">
							<template #label><SearchLabel>{{ i18n.ts.flagAsBot }}</SearchLabel></template>
							<template #caption>{{ i18n.ts.flagAsBotDescription }}</template>
						</MkSwitch>
					</SearchMarker>
				</div>
			</MkFolder>
		</SearchMarker>

		<hr>

		<SearchMarker :keywords="['qrcode']">
			<FormLink to="/qr">
				<template #icon><i class="ti ti-qrcode"></i></template>
				<SearchLabel>{{ i18n.ts.qr }}</SearchLabel>
			</FormLink>
		</SearchMarker>
	</div>
</SearchMarker>
</template>

<script lang="ts">
type ProfileFields = Record<'name' | 'description' | 'location' | 'birthday', string | null>;

// Never persist unpublished profile information to disk or share it between accounts.
const drafts = new WeakMap<object, Partial<ProfileFields>>();
</script>

<script lang="ts" setup>
import { computed, onUnmounted, reactive, ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkSelect from '@/components/MkSelect.vue';
import FormSplit from '@/components/form/split.vue';
import MkFolder from '@/components/MkFolder.vue';
import FormSlot from '@/components/form/slot.vue';
import FormLink from '@/components/form/link.vue';
import MkDraggable from '@/components/MkDraggable.vue';
import { chooseDriveFile } from '@/utility/drive.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { ensureSignin } from '@/i.js';
import { langmap } from '@/utility/langmap.js';
import { definePage } from '@/page.js';
import { claimAchievement } from '@/utility/achievements.js';
import { instance } from '@/instance.js';
import { localReactionAcceptance } from '@/utility/post-audience.js';
import { store } from '@/store.js';
import MkInfo from '@/components/MkInfo.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import { genId } from '@/utility/id.js';
import { replaceCurrentAccountData, updateCurrentAccount } from '@/accounts.js';

const $i = ensureSignin();

const savedAcceptance = store.model('reactionAcceptance');
const reactionAcceptance = computed({
	get: () => localReactionAcceptance(savedAcceptance.value, instance.federation === 'none'),
	set: value => { savedAcceptance.value = value; },
});

function assertVaildLang(lang: string | null): lang is keyof typeof langmap {
	return lang != null && lang in langmap;
}

const labels = i18n.ts._communityProfile;
const saving = ref(false);
const original = reactive<ProfileFields>({
	name: $i.name,
	description: $i.description,
	location: $i.location,
	birthday: $i.birthday,
});
const basic = reactive({ ...original, ...drafts.get($i) });
const changes = computed(() => {
	const patch: Partial<ProfileFields> = {};
	for (const key of Object.keys(original) as (keyof ProfileFields)[]) {
		const value = basic[key] === '' ? null : basic[key];
		if (value !== original[key]) patch[key] = value;
	}
	return patch;
});

function beforeUnload(event: BeforeUnloadEvent) {
	if (Object.keys(changes.value).length === 0) return;
	event.preventDefault();
	event.returnValue = '';
}

watch(changes, patch => drafts.set($i, patch));
window.addEventListener('beforeunload', beforeUnload);
onUnmounted(() => window.removeEventListener('beforeunload', beforeUnload));

const languages = [
	{ label: i18n.ts.notSet, value: null },
	...Object.entries(langmap).map(([code, def]) => ({ label: def.nativeName, value: code })),
];

const profile = reactive({
	followedMessage: $i.followedMessage,
	lang: assertVaildLang($i.lang) ? $i.lang : null,
	isBot: $i.isBot ?? false,
	isCat: $i.isCat ?? false,
});

watch(() => profile, () => {
	save();
}, {
	deep: true,
});

const fields = ref($i.fields.map(field => ({ id: genId(), name: field.name, value: field.value })) ?? []);
const fieldEditMode = ref(false);

function addField() {
	fields.value.push({
		id: genId(),
		name: '',
		value: '',
	});
}

while (fields.value.length < 4) {
	addField();
}

function deleteField(itemId: string) {
	fields.value = fields.value.filter(f => f.id !== itemId);
}

function saveFields() {
	os.apiWithDialog('i/update', {
		fields: fields.value.filter(field => field.name !== '' && field.value !== '').map(field => ({ name: field.name, value: field.value })),
	});
}

function save() {
	os.apiWithDialog('i/update', {
		followedMessage: profile.followedMessage === '' ? null : profile.followedMessage,
		// eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
		lang: profile.lang || null,
		isBot: !!profile.isBot,
		isCat: !!profile.isCat,

	}).then(replaceCurrentAccountData).catch(() => {
		// apiWithDialog displays errors.
	});
	if (profile.isCat) claimAchievement('markedAsCat');
}

async function saveBasic() {
	if (saving.value) return;
	for (const [value, max, label] of [
		[basic.name, 50, i18n.ts._profile.name],
		[basic.description, 1500, i18n.ts._profile.description],
		[basic.location, 50, labels.location],
	] as const) {
		if (value && Array.from(value).length > max) {
			await os.alert({ type: 'error', title: i18n.ts.tooLong, text: `${label} (${Array.from(value).length}/${max})` });
			return;
		}
	}
	if (Object.keys(changes.value).length === 0) return;
	saving.value = true;
	try {
		const account = await os.apiWithDialog('i/update', changes.value, undefined, {
			'0b3f9f6a-2f4d-4b1f-9fb4-49d3a2fd7191': {
				title: i18n.ts.yourNameContainsProhibitedWords,
				text: i18n.ts.yourNameContainsProhibitedWordsDescription,
			},
		});
		Object.assign(original, changes.value);
		drafts.delete($i);
		replaceCurrentAccountData(account);
		claimAchievement('profileFilled');
		if (basic.name === 'syuilo' || basic.name === 'しゅいろ') claimAchievement('setNameToSyuilo');
	} catch {
		// Keep the draft on failure. apiWithDialog displays errors.
	} finally {
		saving.value = false;
	}
}

function changeAvatar(ev: PointerEvent) {
	async function done(driveFile: Misskey.entities.DriveFile) {
		const i = await os.apiWithDialog('i/update', {
			avatarId: driveFile.id,
		}, undefined, {
			'71bb5e53-4742-4609-b465-36081e131208': {
				title: i18n.ts.cannotSelectSensitiveMedia,
				text: i18n.ts.cannotSelectSensitiveMediaDescription,
			},
		}).catch(() => null); // エラーダイアログは apiWithDialog 側で表示済み
		if (i == null) return;

		updateCurrentAccount({
			avatarId: i.avatarId,
			avatarUrl: i.avatarUrl,
			avatarBlurhash: i.avatarBlurhash,
		});
		claimAchievement('profileFilled');
	}

	os.popupMenu([{
		text: i18n.ts.avatar,
		type: 'label',
	}, {
		text: i18n.ts.upload,
		icon: 'ti ti-upload',
		action: async () => {
			const files = await os.chooseFileFromPc({ multiple: false });
			const file = files[0];

			let originalOrCropped = file;

			const { canceled } = await os.confirm({
				type: 'question',
				text: i18n.ts.cropImageAsk,
				okText: i18n.ts.cropYes,
				cancelText: i18n.ts.cropNo,
			});

			if (!canceled) {
				const cropped = await os.cropImageFile(file, {
					aspectRatio: 1,
				});
				if (!cropped) return;
				originalOrCropped = cropped;
			}

			const driveFile = (await os.launchUploader([originalOrCropped], { multiple: false }))[0];
			done(driveFile);
		},
	}, {
		text: i18n.ts.fromDrive,
		icon: 'ti ti-cloud',
		action: () => {
			chooseDriveFile({ multiple: false, excludeSensitive: true }).then(files => {
				done(files[0]);
			});
		},
	}, ...($i.avatarId != null ? [
			{ type: 'divider' as const },
			{
				type: 'button' as const,
				text: i18n.ts.detach,
				icon: 'ti ti-circle-x',
				action: () => {
					os.apiWithDialog('i/update', {
						avatarId: null,
					}).then((res) => {
						updateCurrentAccount({
							avatarId: res.avatarId,
							avatarUrl: res.avatarUrl,
							avatarBlurhash: res.avatarBlurhash,
						});
					}).catch(() => {
						// エラーダイアログは apiWithDialog 側で表示済み
					});
				},
			},
		] : [])], ev.currentTarget ?? ev.target);
}

function changeBanner(ev: PointerEvent) {
	async function done(driveFile: Misskey.entities.DriveFile) {
		const i = await os.apiWithDialog('i/update', {
			bannerId: driveFile.id,
		}, undefined, {
			'e148b34c-9f33-4300-93e0-7817008fb366': {
				title: i18n.ts.cannotSelectSensitiveMedia,
				text: i18n.ts.cannotSelectSensitiveMediaDescription,
			},
		}).catch(() => null); // エラーダイアログは apiWithDialog 側で表示済み
		if (i == null) return;
		updateCurrentAccount({
			bannerId: i.bannerId,
			bannerUrl: i.bannerUrl,
		});
	}

	os.popupMenu([{
		text: i18n.ts.banner,
		type: 'label',
	}, {
		text: i18n.ts.upload,
		icon: 'ti ti-upload',
		action: async () => {
			const files = await os.chooseFileFromPc({ multiple: false });
			const file = files[0];

			let originalOrCropped = file;

			const { canceled } = await os.confirm({
				type: 'question',
				text: i18n.ts.cropImageAsk,
				okText: i18n.ts.cropYes,
				cancelText: i18n.ts.cropNo,
			});

			if (!canceled) {
				const cropped = await os.cropImageFile(file, {
					aspectRatio: 2,
				});
				if (!cropped) return;
				originalOrCropped = cropped;
			}

			const driveFile = (await os.launchUploader([originalOrCropped], { multiple: false }))[0];
			done(driveFile);
		},
	}, {
		text: i18n.ts.fromDrive,
		icon: 'ti ti-cloud',
		action: () => {
			chooseDriveFile({ multiple: false, excludeSensitive: true }).then(files => {
				done(files[0]);
			});
		},
	}, ...($i.bannerId ? [
			{ type: 'divider' as const },
			{
				type: 'button' as const,
				text: i18n.ts.detach,
				icon: 'ti ti-circle-x',
				action: () => {
					os.apiWithDialog('i/update', {
						bannerId: null,
					}).then((res) => {
						updateCurrentAccount({
							bannerId: res.bannerId,
							bannerUrl: res.bannerUrl,
						});
					}).catch(() => {
						// エラーダイアログは apiWithDialog 側で表示済み
					});
				},
			},
		] : [])], ev.currentTarget ?? ev.target);
}

definePage(() => ({
	title: i18n.ts.profile,
	icon: 'ti ti-user',
}));
</script>

<style lang="scss" module>
.editor {
	border-start-start-radius: 0;
	border-start-end-radius: 0;
	display: flex;
	flex-direction: column;
	gap: 18px;
	padding: 22px;
	box-shadow: var(--home-shadow);
	color: var(--home-ink, var(--MI_THEME-fg));
	--MI-formHeight: 50px;
	--MI-controlRadius: 11px;
	--MI-formBorder: var(--MI_THEME-divider);

	:global(._selectable) > :first-child { font-size: 1rem; margin-bottom: 1px; }
	textarea {
		min-height: 118px;
		border-radius: 11px;
		border-color: var(--MI_THEME-divider) !important;
		&:focus { border-color: var(--MI_THEME-accent) !important; }
	}
}

.banner {
	display: block;
	width: 100%;
	aspect-ratio: 4.45;
	background: var(--MI_THEME-accentedBg) center / cover;
	border-radius: 11px;
}

.avatarContainer {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	> button:first-child { margin-inline-end: auto; }
}

.avatar {
	display: block;
	width: 66px;
	height: 66px;
}

.changeAvatar, .changeBanner {
	border-radius: 99px;
	padding: 10px 18px;
	background: var(--MI_THEME-bg);
	font-weight: 600;
}

.changeBanner { margin-inline-start: 8px; }

.details {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 18px;
}

.editorActions {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;

	> a { padding-block: 12px; }
}

.save {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	padding: 0 24px;
	min-height: 38px;
	border-radius: 99px;
	align-self: flex-end;
	font-weight: bold;

	&:disabled { opacity: .5; }
	&:not(:disabled):hover { background: var(--MI_THEME-accentDarken); }
}

@container (max-width: 540px) {
	.editor {
		--MI-formFieldBg: var(--MI_THEME-bg);
		padding: 0 17px 20px;
		border-radius: 0;
		@media (min-width: 961px) { border-radius: 0 0 var(--MI-radius) var(--MI-radius); overflow: clip; }
		gap: 13px;
		input, textarea { font-size: 16px; }
		textarea { min-height: 100px; background: var(--MI_THEME-bg); }
	}

	.editor .banner {
		max-width: none;
		aspect-ratio: 2.1;
		width: calc(100% + 34px);
		margin-inline: -17px;
		border-radius: 0;
	}

	.avatarContainer {
		position: relative;
		padding-top: 16px;
		&.withBanner {
			padding-top: 0;
			margin-top: -58px;
			align-items: flex-end;
		}
	}

	.avatar {
		width: 74px;
		height: 74px;
		border: 4px solid var(--MI_THEME-panel);
		border-radius: 50%;
	}

	.changeAvatar, .changeBanner {
		padding: 10px 8px;
		font-size: .93rem;
	}
	.changeBanner { margin-inline-start: 4px; }
	.avatarContainer { flex-wrap: wrap; gap: 4px; }
	.details { grid-template-columns: minmax(0, 1fr); }
	.save { flex: 1; min-height: 44px; }
}

.metadataRoot {
	container-type: inline-size;
}

.fieldDragItem {
	display: flex;
	padding: 10px;
	align-items: flex-end;
	border-radius: 6px;

	/* (drag button) 32px + (drag button margin) 8px + (input width) 200px * 2 + (input gap) 12px = 452px */
	@container (max-width: 452px) {
		align-items: center;
	}
}

.dragItemHandle {
	cursor: grab;
	width: 32px;
	height: 32px;
	margin: 0 8px 0 0;
	opacity: 0.5;
	flex-shrink: 0;

	&:active {
		cursor: grabbing;
	}
}

.dragItemRemove {
	@extend .dragItemHandle;

	color: var(--MI_THEME-error);
	opacity: 1;
	cursor: pointer;

	&:hover, &:focus {
		opacity: .7;
	}

	&:active {
		cursor: pointer;
	}
}

.dragItemForm {
	flex-grow: 1;
}
</style>
