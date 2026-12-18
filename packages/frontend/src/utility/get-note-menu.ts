/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'misskey-js';
import { url } from '@@/js/config.js';
import { getHideMenu, hideTemporarily } from '@/utility/hide-actions.js';
import { changeFavorite } from '@/composables/use-note-favorite.js';
import { claimAchievement } from './achievements.js';
import type { Ref, ShallowRef } from 'vue';
import type { MenuItem } from '@/types/menu.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { store } from '@/store.js';
import { miLocalStorage } from '@/local-storage.js';
import { clipsCache } from '@/cache.js';
import MkRippleEffect from '@/components/MkRippleEffect.vue';
import { shareNote } from '@/utility/share-url.js';
import { isSupportShare } from '@/utility/navigator.js';
import { getNoteSummary } from '@/utility/get-note-summary.js';
import { getAppearNote } from '@/utility/get-appear-note.js';
import { genEmbedCode } from '@/utility/get-embed-code.js';
import { prefer } from '@/preferences.js';
import { getPluginHandlers } from '@/plugin.js';
import { globalEvents } from '@/events.js';
import { fetchSelectableChannels } from '@/utility/selectable-channels.js';

const isInBrowserTranslationAvailable = (
	'LanguageDetector' in window &&
	'Translator' in window
);

export async function getNoteClipMenu(props: {
	note: Misskey.entities.Note;
	currentClip?: Misskey.entities.Clip | null;
}) {
	function getClipName(clip: Misskey.entities.Clip) {
		if ($i && clip.userId === $i.id && clip.notesCount != null) {
			return `${clip.name} (${clip.notesCount}/${$i.policies.noteEachClipsLimit})`;
		} else {
			return clip.name;
		}
	}

	const appearNote = getAppearNote(props.note) ?? props.note;

	const clips = await clipsCache.fetch();

	async function addToClip(clip: Misskey.entities.Clip, allowPublic: boolean) {
		try {
			await os.promiseDialog(
				misskeyApi('clips/add-note', { clipId: clip.id, noteId: appearNote.id, allowPublic }),
				null,
				async err => {
					if (err.code === 'PUBLIC_CLIP_CONFIRMATION_REQUIRED') {
						clipsCache.delete();
						os.alert({ type: 'warning', text: i18n.ts._communityContent.clipChanged });
					} else if (err.id === '734806c4-542c-463a-9311-15c512803965') {
						const confirm = await os.confirm({
							type: 'warning',
							text: i18n.tsx.confirmToUnclipAlreadyClippedNote({ name: clip.name }),
						});
						if (!confirm.canceled) {
							os.apiWithDialog('clips/remove-note', { clipId: clip.id, noteId: appearNote.id })
								.then(() => {
									clipsCache.delete();
									globalEvents.emit('noteRemovedFromClip', clip.id, appearNote.id);
								}, () => { /* handled by apiWithDialog */ });
						}
					} else {
						os.alert({
							type: 'error',
							text: err.id === 'f0dba960-ff73-4615-8df4-d6ac5d9dc118' ? i18n.ts.clipNoteLimitExceeded : err.message ?? i18n.ts.somethingHappened,
						});
					}
				},
			);
		} catch {
			// The dialog handles API errors, including duplicate membership.
			return;
		}
		clipsCache.delete();
		claimAchievement('noteClipped1');
	}

	const menu: MenuItem[] = [...clips.map(clip => ({
		text: getClipName(clip),
		icon: clip.isPublic ? 'ti ti-world' : 'ti ti-lock',
		caption: clip.isPublic ? i18n.ts.public : i18n.ts.private,
		action: async () => {
			const allowPublic = clip.isPublic;
			if (allowPublic && (await os.confirm({
				type: 'question', text: i18n.tsx._communityContent.publicCollection({ name: clip.name }),
			})).canceled) return;
			await addToClip(clip, allowPublic);
		},
	})), { type: 'divider' }, {
		icon: 'ti ti-plus',
		text: i18n.ts.createNew,
		action: async () => {
			const { canceled, result } = await os.form(i18n.ts.createNewClip, {
				name: {
					type: 'string',
					default: null as string | null,
					label: i18n.ts.name,
				},
				description: {
					type: 'string',
					required: false,
					default: null,
					multiline: true,
					label: i18n.ts.description,
				},
				isPublic: {
					type: 'boolean',
					label: i18n.ts.public,
					default: false,
				},
			});
			if (canceled) return;

			if (result.isPublic && (await os.confirm({
				type: 'question', text: i18n.tsx._communityContent.publicCollection({ name: result.name ?? '' }),
			})).canceled) return;

			const clip = await os.apiWithDialog('clips/create', result).catch(() => null);
			if (!clip) return;
			clipsCache.delete();
			await addToClip(clip, result.isPublic);
		},
	}];

	return menu;
}

export function getAbuseNoteMenu(note: Misskey.entities.Note, text: string): MenuItem {
	return {
		icon: 'ti ti-exclamation-circle',
		text,
		action: async (): Promise<void> => {
			const { checkNoteWordMute } = await import('@/composables/use-note.js');
			const { hideList, matchHiddenNote } = await import('@/utility/temporary-hide.js');
			const { shouldHideFileByDefault } = await import('@/utility/sensitive-file.js');
			const preview = $i && !note.isHidden && !note.deletedAt && note.cw == null && !note.hasReplyVisibleContent
				&& !note.channel?.isSensitive && !note.files?.some(file => file.isSensitive)
				&& !checkNoteWordMute(note, $i, $i.mutedWords) && !checkNoteWordMute(note, $i, $i.hardMutedWords)
				&& !matchHiddenNote(note, $i.id, hideList()?.rules.value ?? []);
			const file = note.files?.[0];
			const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkAbuseReportWindow.vue').then(x => x.default), {
				user: note.user,
				commentTarget: !!note.replyId,
				preview: preview ? {
					text: note.text?.slice(0, 120),
					image: file && !shouldHideFileByDefault(file) ? file.thumbnailUrl : null,
				} : undefined,
				evidence: { kind: 'note', id: note.id, remote: note.url ?? note.uri ?? undefined },
			}, {
				closed: () => dispose(),
			});
		},
	};
}

export function getCopyNoteLinkMenu(note: Misskey.entities.Note, text: string): MenuItem {
	return {
		icon: 'ti ti-link',
		text,
		action: (): void => {
			copyToClipboard(`${url}/notes/${note.id}`);
		},
	};
}

function getNoteEmbedCodeMenu(note: Misskey.entities.Note, text: string): MenuItem | undefined {
	if (!prefer.s.devMode || note.url != null || note.uri != null) return undefined;
	if (['specified', 'followers'].includes(note.visibility)) return undefined;

	return {
		icon: 'ti ti-code',
		text,
		action: (): void => {
			genEmbedCode('notes', note.id);
		},
	};
}

export function getNoteMenu(props: {
	footer?: { share: boolean; clip: boolean; compact: boolean };
	note: Misskey.entities.Note;
	translation: Ref<Misskey.entities.NotesTranslateResponse | null>;
	translating: Ref<boolean>;
	currentClip?: Misskey.entities.Clip | null;
	currentAntenna?: Misskey.entities.Antenna | null;
}) {
	const appearNote = getAppearNote(props.note) ?? props.note;
	const link = appearNote.url ?? appearNote.uri;

	async function del() {
		const { canceled } = await os.confirm({
			type: 'warning',
			danger: true,
			okText: i18n.ts.delete,
			title: '@' + appearNote.user.username,
			text: appearNote.replyId ? i18n.ts._postTools.deleteComment : i18n.ts.noteDeleteConfirm,
		});
		if (canceled || !$i) return;

		try {
			await os.apiWithDialog('notes/delete', { noteId: appearNote.id });
		} catch {
			return; // Keep the post visible when deletion failed.
		}
		globalEvents.emit('noteDeleted', appearNote.id);
		if (Date.now() - new Date(appearNote.createdAt).getTime() < 1000 * 60 && appearNote.userId === $i.id) {
			claimAchievement('noteDeletedWithin1min');
		}
	}

	function edit(): void {
		os.post({
			initialNote: appearNote,
			editNote: appearNote,
			renote: appearNote.renote,
			reply: appearNote.reply,
			channel: appearNote.channel,
		});
	}

	function toggleThreadMute(mute: boolean): void {
		os.apiWithDialog(mute ? 'notes/thread-muting/create' : 'notes/thread-muting/delete', {
			noteId: appearNote.id,
		});
	}

	function copyContent(): void {
		copyToClipboard(appearNote.text);
	}

	function togglePin(pin: boolean): void {
		os.apiWithDialog(pin ? 'i/pin' : 'i/unpin', {
			noteId: appearNote.id,
		}, undefined, {
			'72dab508-c64d-498f-8740-a8eec1ba385a': {
				text: i18n.ts.pinLimitExceeded,
			},
		});
	}

	async function unclip(): Promise<void> {
		if (!props.currentClip) return;
		const clipId = props.currentClip.id;
		await os.apiWithDialog('clips/remove-note', { clipId, noteId: appearNote.id });
		clipsCache.delete();
		globalEvents.emit('noteRemovedFromClip', clipId, appearNote.id);
	}

	async function removeFromAntenna(): Promise<void> {
		if (!props.currentAntenna) return;

		const { canceled } = await os.confirm({
			type: 'warning',
			text: i18n.tsx.removeNoteFromAntennaConfirm({ name: props.currentAntenna.name }),
		});
		if (canceled) return;

		await os.apiWithDialog('antennas/remove-note', { antennaId: props.currentAntenna.id, noteId: appearNote.id });
		globalEvents.emit('noteRemovedFromAntenna', props.currentAntenna.id, appearNote.id);
	}

	async function _promote(): Promise<void> {
		const { canceled, result: days } = await os.inputNumber({
			title: i18n.ts.numberOfDays,
		});

		if (canceled || days == null) return;

		os.apiWithDialog('admin/promo/create', {
			noteId: appearNote.id,
			expiresAt: Date.now() + (86400000 * days),
		});
	}

	function share(): void {
		void shareNote(appearNote.id);
	}

	function addCopyActions(): void {
		if (props.footer?.compact) {
			const menuTitle = i18n.ts._postTools.copyShare;
			menuItems.push({
				icon: 'ti ti-share',
				text: menuTitle,
				action: () => os.popupMenu([
					appearNote.text ? { icon: 'ti ti-copy', text: i18n.ts.copyContent, action: copyContent } : null,
					getCopyNoteLinkMenu(appearNote, i18n.ts.copyLink),
					isSupportShare() ? { icon: 'ti ti-share', text: i18n.ts.share, action: share } : null,
				], null, { menuTitle }),
			});
			return;
		}
		if (!props.footer) menuItems.push({
			icon: 'ti ti-info-circle',
			text: i18n.ts.details,
			action: openDetail,
		});
		if (appearNote.text) menuItems.push({
			icon: 'ti ti-copy',
			text: i18n.ts.copyContent,
			action: copyContent,
		});
		menuItems.push(getCopyNoteLinkMenu(appearNote, i18n.ts.copyLink));
	}

	function openDetail(): void {
		os.pageWindow(`/notes/${appearNote.id}`);
	}

	async function translate(): Promise<void> {
		if (props.translation.value != null) return;

		let text = appearNote.text ?? '';
		if (appearNote.cw != null) {
			text = `${appearNote.cw}\n-----\n${text}`;
		}

		if (prefer.s['experimental.enableWebTranslatorApi'] && isInBrowserTranslationAvailable && text.trim() !== '') {
			props.translating.value = true;
			try {
				// @ts-expect-error 実験的なAPIなので型定義がない
				const detector = await LanguageDetector.create();
				const langResult = await detector.detect(text);
				let localStorageLang = miLocalStorage.getItem('lang');
				if (localStorageLang != null) {
					localStorageLang = localStorageLang.split('-')[0];
				}

				// 翻訳元と翻訳先の言語が同じ場合はTranslatorがthrowするのでそのまま返す
				if (langResult[0]?.detectedLanguage === localStorageLang || langResult[0]?.detectedLanguage === navigator.language) {
					props.translation.value = {
						sourceLang: langResult[0]?.detectedLanguage ?? 'unknown',
						text: text,
					};
					return;
				}

				// @ts-expect-error 実験的なAPIなので型定義がない
				const translator = await Translator.create({
					sourceLanguage: langResult[0]?.detectedLanguage,
					targetLanguage: localStorageLang ?? navigator.language,
				});
				const translated = await translator.translate(text);
				props.translation.value = {
					sourceLang: langResult[0]?.detectedLanguage ?? 'unknown',
					text: translated,
				};
			} finally {
				props.translating.value = false;
			}
		} else if ($i?.policies.canUseTranslator && instance.translatorAvailable) {
			props.translating.value = true;
			const res = await misskeyApi('notes/translate', {
				noteId: appearNote.id,
				targetLang: miLocalStorage.getItem('lang') ?? navigator.language,
			});
			props.translating.value = false;
			props.translation.value = res;
		}
	}

	const menuItems: MenuItem[] = [];

	if ($i) {
		if (appearNote.userId === $i.id) {
			menuItems.push({ icon: 'ti ti-edit', text: i18n.ts.edit, action: edit });
		}
		const statePromise = misskeyApi('notes/state', {
			noteId: appearNote.id,
		});

		if (props.currentClip?.userId === $i.id) {
			menuItems.push({
				icon: 'ti ti-backspace',
				text: i18n.ts.unclip,
				danger: true,
				action: unclip,
			}, { type: 'divider' });
		}

		addCopyActions();

		if (link) {
			menuItems.push({
				icon: 'ti ti-link',
				text: i18n.ts.copyRemoteLink,
				action: () => {
					copyToClipboard(link);
				},
			}, {
				icon: 'ti ti-external-link',
				text: i18n.ts.showOnRemote,
				action: () => {
					window.open(link, '_blank', 'noopener');
				},
			});
		} else {
			const embedMenu = getNoteEmbedCodeMenu(appearNote, i18n.ts.embed);
			if (embedMenu != null) {
				menuItems.push(embedMenu);
			}
		}

		if (!props.footer?.share && !props.footer?.compact && isSupportShare()) {
			menuItems.push({
				icon: 'ti ti-share',
				text: i18n.ts.share,
				action: share,
			});
		}

		if ((prefer.s['experimental.enableWebTranslatorApi'] && isInBrowserTranslationAvailable) || ($i.policies.canUseTranslator && instance.translatorAvailable)) {
			menuItems.push({
				icon: 'ti ti-language-hiragana',
				text: i18n.ts.translate,
				action: translate,
			});
		}

		menuItems.push({ type: 'divider' });

		if (!props.footer || props.footer.compact) menuItems.push(statePromise.then(state => state.isFavorited ? {
			icon: 'ti ti-bookmark-off',
			text: i18n.ts.unfavorite,
			action: () => changeFavorite(appearNote.id, false),
		} : {
			icon: 'ti ti-bookmark',
			text: i18n.ts.favorite,
			action: () => changeFavorite(appearNote.id, true, async () => {
				try {
					await os.popupMenu(await getNoteClipMenu(props));
				} catch {
					os.alert({ type: 'error', text: i18n.ts.somethingHappened });
				}
			}),
		}).catch(() => ({ type: 'label' as const, text: i18n.ts._communityContent.favoriteUnknown })));

		if (!props.footer?.clip) menuItems.push({
			icon: 'ti ti-folder-heart',
			text: i18n.ts.clip,
			action: async () => {
				try {
					await os.popupMenu(await getNoteClipMenu(props), null, { menuTitle: i18n.ts.clip });
				} catch {
					os.toast(i18n.ts.somethingHappened);
				}
			},
		});

		if (appearNote.userId !== $i.id) {
			menuItems.push({
				icon: 'ti ti-eye-off',
				text: props.footer?.compact ? i18n.ts._postTools.hideComment : i18n.ts._communitySafety.post,
				action: () => hideTemporarily({ kind: 'post', value: appearNote.id }),
			}, getHideMenu(appearNote));
			menuItems.push(getAbuseNoteMenu(appearNote, i18n.ts.reportAbuse));
		}

		menuItems.push(statePromise.then(state => state.isMutedThread ? {
			icon: 'ti ti-message-off',
			text: i18n.ts._communitySafety.unthread,
			action: () => toggleThreadMute(false),
		} : {
			icon: 'ti ti-message-off',
			text: i18n.ts._communitySafety.thread,
			action: () => toggleThreadMute(true),
		}).catch(() => ({ type: 'label' as const, text: i18n.ts._communityContent.syncFailed })));

		if (appearNote.userId === $i.id) {
			if (($i.pinnedNoteIds ?? []).includes(appearNote.id)) {
				menuItems.push({
					icon: 'ti ti-pinned-off',
					text: i18n.ts.unpin,
					action: () => togglePin(false),
				});
			} else {
				menuItems.push({
					icon: 'ti ti-pin',
					text: i18n.ts.pin,
					action: () => togglePin(true),
				});
			}
		}

		if (appearNote.userId !== $i.id && ($i.isModerator || $i.isAdmin)) {
			menuItems.push({ type: 'link', icon: 'ti ti-user-exclamation', text: i18n.ts.moderation, to: '/admin/user/' + appearNote.userId });
		}

		if (appearNote.channel && (appearNote.channel.userId === $i.id || $i.isModerator || $i.isAdmin)) {
			menuItems.push({ type: 'divider' });
			menuItems.push({
				type: 'parent',
				icon: 'ti ti-device-tv',
				text: i18n.ts.channel,
				children: async () => {
					const channelChildMenu = [] as MenuItem[];

					const channel = await misskeyApi('channels/show', { channelId: appearNote.channel!.id });

					if (channel.pinnedNoteIds.includes(appearNote.id)) {
						channelChildMenu.push({
							icon: 'ti ti-pinned-off',
							text: i18n.ts.unpin,
							action: () => os.apiWithDialog('channels/update', {
								channelId: appearNote.channel!.id,
								pinnedNoteIds: channel.pinnedNoteIds.filter(id => id !== appearNote.id),
							}),
						});
					} else {
						channelChildMenu.push({
							icon: 'ti ti-pin',
							text: i18n.ts.pin,
							action: () => os.apiWithDialog('channels/update', {
								channelId: appearNote.channel!.id,
								pinnedNoteIds: [...channel.pinnedNoteIds, appearNote.id],
							}),
						});
					}
					return channelChildMenu;
				},
			});
		}

		if (appearNote.userId === $i.id || $i.isModerator || $i.isAdmin) {
			menuItems.push({ type: 'divider' });
			if (props.currentAntenna != null) {
				menuItems.push({
					icon: 'ti ti-trash',
					text: i18n.ts.removeFromAntenna,
					danger: true,
					action: removeFromAntenna,
				});
			}
			menuItems.push({
				icon: 'ti ti-trash',
				text: i18n.ts.delete,
				danger: true,
				action: del,
			});
		} else if (props.currentAntenna != null) {
			menuItems.push({ type: 'divider' });
			menuItems.push({
				icon: 'ti ti-trash',
				text: i18n.ts.removeFromAntenna,
				danger: true,
				action: removeFromAntenna,
			});
		}
	} else {
		addCopyActions();

		if (link != null) {
			menuItems.push({
				icon: 'ti ti-link',
				text: i18n.ts.copyRemoteLink,
				action: () => {
					copyToClipboard(link);
				},
			}, {
				icon: 'ti ti-external-link',
				text: i18n.ts.showOnRemote,
				action: () => {
					window.open(link, '_blank', 'noopener');
				},
			});
		} else {
			const embedMenu = getNoteEmbedCodeMenu(appearNote, i18n.ts.embed);
			if (embedMenu != null) {
				menuItems.push(embedMenu);
			}
		}
	}

	const noteActions = getPluginHandlers('note_action');
	if (noteActions.length > 0) {
		menuItems.push({ type: 'divider' });

		menuItems.push(...noteActions.map(action => ({
			icon: 'ti ti-plug',
			text: action.title,
			action: () => {
				action.handler(appearNote);
			},
		})));
	}

	if (prefer.s.devMode) {
		menuItems.push({ type: 'divider' }, {
			icon: 'ti ti-hash',
			text: i18n.ts.copyNoteId,
			action: () => {
				copyToClipboard(appearNote.id);
			},
		});
	}

	if (appearNote.updatedAt && appearNote.updatedAt !== appearNote.createdAt) menuItems.push({
		text: i18n.ts._community.history,
		icon: 'ti ti-history',
		action: async () => {
			const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkNoteHistory.vue').then(module => module.default), {
				noteId: appearNote.id,
			}, { closed: () => dispose() });
		},
	});

	return menuItems;
}

type Visibility = (typeof Misskey.noteVisibilities)[number];

function smallerVisibility(a: Visibility, b: Visibility): Visibility {
	if (a === 'specified' || b === 'specified') return 'specified';
	if (a === 'followers' || b === 'followers') return 'followers';
	if (a === 'home' || b === 'home') return 'home';
	// if (a === 'public' || b === 'public')
	return 'public';
}

export function getRenoteMenu(props: {
	note: Misskey.entities.Note;
	renoteButton: ShallowRef<HTMLElement | null | undefined>;
	mock?: boolean;
}) {
	const appearNote = getAppearNote(props.note) ?? props.note;

	const channelRenoteItems: MenuItem[] = [];
	const normalRenoteItems: MenuItem[] = [];
	const normalExternalChannelRenoteItems: MenuItem[] = [];

	if (appearNote.channel) {
		channelRenoteItems.push(...[{
			text: i18n.ts.inChannelRenote,
			icon: 'ti ti-repeat',
			action: () => {
				const el = props.renoteButton.value;
				if (el && prefer.s.animation) {
					const rect = el.getBoundingClientRect();
					const x = rect.left + (el.offsetWidth / 2);
					const y = rect.top + (el.offsetHeight / 2);
					const { dispose } = os.popup(MkRippleEffect, { x, y }, {
						end: () => dispose(),
					});
				}

				if (!props.mock) {
					misskeyApi('notes/create', {
						renoteId: appearNote.id,
						channelId: appearNote.channelId,
					}).then((res) => {
						os.toast(i18n.ts.renoted);
						globalEvents.emit('notePosted', res.createdNote);
					});
				}
			},
		}, {
			text: i18n.ts.inChannelQuote,
			icon: 'ti ti-quote',
			action: () => {
				if (!props.mock) {
					os.post({
						renote: appearNote,
						channel: appearNote.channel,
					});
				}
			},
		}]);
	}

	if (!appearNote.channel || appearNote.channel.allowRenoteToExternal) {
		const getVisibility = () => {
			const configured = prefer.s.rememberNoteVisibility ? store.s.visibility : prefer.s.defaultNoteVisibility;
			const visibility = smallerVisibility(appearNote.visibility, configured);
			return appearNote.channel?.isSensitive ? smallerVisibility(visibility, 'home') : visibility;
		};

		normalRenoteItems.push(...[{
			text: i18n.ts._communityViewing.directRepost,
			caption: i18n.ts._visibility[getVisibility()],
			icon: 'ti ti-repeat',
			action: () => {
				const el = props.renoteButton.value;
				if (el && prefer.s.animation) {
					const rect = el.getBoundingClientRect();
					const x = rect.left + (el.offsetWidth / 2);
					const y = rect.top + (el.offsetHeight / 2);
					const { dispose } = os.popup(MkRippleEffect, { x, y }, {
						end: () => dispose(),
					});
				}

				const localOnly = prefer.s.rememberNoteVisibility ? store.s.localOnly : prefer.s.defaultNoteLocalOnly;

				const visibility = getVisibility();

				if (!props.mock) {
					misskeyApi('notes/create', {
						localOnly,
						visibility,
						renoteId: appearNote.id,
					}).then((res) => {
						os.toast(i18n.ts.renoted);
						globalEvents.emit('notePosted', res.createdNote);
					});
				}
			},
		}, ...(props.mock ? [] : [{
			text: i18n.ts._communityViewing.quoteRepost,
			icon: 'ti ti-quote',
			action: () => {
				os.post({
					renote: appearNote,
				});
			},
		}])]);

		normalExternalChannelRenoteItems.push({
			type: 'parent',
			icon: 'ti ti-repeat',
			text: appearNote.channel ? i18n.ts.renoteToOtherChannel : i18n.ts.renoteToChannel,
			children: async () => {
				const channels = await fetchSelectableChannels();
				return channels.filter((channel) => {
					if (!appearNote.channelId) return true;
					return channel.id !== appearNote.channelId;
				}).map((channel) => ({
					text: channel.name,
					action: () => {
						const el = props.renoteButton.value;
						if (el && prefer.s.animation) {
							const rect = el.getBoundingClientRect();
							const x = rect.left + (el.offsetWidth / 2);
							const y = rect.top + (el.offsetHeight / 2);
							const { dispose } = os.popup(MkRippleEffect, { x, y }, {
								end: () => dispose(),
							});
						}

						if (!props.mock) {
							misskeyApi('notes/create', {
								renoteId: appearNote.id,
								channelId: channel.id,
							}).then((res) => {
								os.toast(i18n.tsx.renotedToX({ name: channel.name }));
								globalEvents.emit('notePosted', res.createdNote);
							});
						}
					},
				}));
			},
		});
	}

	const renoteItems: MenuItem[] = [{
		type: 'link',
		text: appearNote.user.name || appearNote.user.username,
		avatar: appearNote.user,
		caption: getNoteSummary(appearNote, { showReply: false, showRenote: false }).slice(0, 100),
		to: `/notes/${appearNote.id}`,
	}, ...normalRenoteItems,
		...(channelRenoteItems.length > 0 && normalRenoteItems.length > 0) ? [{ type: 'divider' }] as MenuItem[] : [],
		...channelRenoteItems,
		...(normalExternalChannelRenoteItems.length > 0 && (normalRenoteItems.length > 0 || channelRenoteItems.length > 0)) ? [{ type: 'divider' }] as MenuItem[] : [],
		...normalExternalChannelRenoteItems,
	];

	return {
		menu: renoteItems,
	};
}
