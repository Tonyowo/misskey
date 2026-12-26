/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pickMenu } from '@/utility/recommendation-feedback.js';
import { inject, ref, reactive, computed, watch, onScopeDispose } from 'vue';
import * as mfm from 'mfm-js';
import * as Misskey from 'misskey-js';
import { isLink } from '@@/js/is-link.js';
import { shouldCollapsed } from '@@/js/collapsed.js';
import { host } from '@@/js/config.js';
import type { Ref } from 'vue';
import type { OpenOnRemoteOptions } from '@/utility/please-login.js';
import type { MenuItem } from '@/types/menu.js';
import type { WordMuteResult } from '@/utility/check-word-mute.js';
import { pleaseLogin } from '@/utility/please-login.js';
import { checkWordMute } from '@/utility/check-word-mute.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useNoteReaction } from '@/composables/use-note-reaction.js';
import * as os from '@/os.js';
import { authorFilter } from '@/utility/author-filter.js';
import { reactionPicker } from '@/utility/reaction-picker.js';
import { essayBody } from '@/utility/work-essay.js';
import { notePreviewCards, workPath } from '@/utility/work-path.js';
import { isEnabledUrlPreview } from '@/utility/url-preview.js';
import { editorialFooter, editorialSources, extractUrlFromMfm, withoutPreviewLines } from '@/utility/extract-url-from-mfm.js';
import { getNoteClipMenu, getNoteMenu, getRenoteMenu, getAbuseNoteMenu, getCopyNoteLinkMenu } from '@/utility/get-note-menu.js';
import { useNoteCapture } from '@/composables/use-note-capture.js';
import { deepClone } from '@/utility/clone.js';
import { useTooltip } from '@/composables/use-tooltip.js';
import { claimAchievement } from '@/utility/achievements.js';
import { showMovedDialog } from '@/utility/show-moved-dialog.js';
import { getAppearNote } from '@/utility/get-appear-note.js';
import { prefer } from '@/preferences.js';
import { getPluginHandlers } from '@/plugin.js';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import { isArchived } from '@/utility/archived-content.js';
import { i18n } from '@/i18n.js';
import { globalEvents, useGlobalEvent } from '@/events.js';
import MkUsersTooltip from '@/components/MkUsersTooltip.vue';
import MkReactionsViewerDetails from '@/components/MkReactionsViewer.details.vue';
import { isLikeReaction, countLikes, getEmojiReactions } from '@/utility/like-reaction.js';
import { notePage } from '@@/js/note.js';

export interface UseNoteProps {
	compact?: boolean;
	homeCard?: boolean;
	workEssayFooter?: string;
	visitorPreview?: boolean;
	standalone?: boolean;
	note: Misskey.entities.Note;
	pinned?: boolean;
	mock?: boolean;
	withHardMute?: boolean;
}

export interface UseNoteElements {
	rootEl?: Ref<HTMLElement | null>;
	menuButton?: Ref<HTMLElement | null>;
	renoteButton?: Ref<HTMLElement | null>;
	renoteTime?: Ref<HTMLElement | null>;
	reactButton?: Ref<HTMLElement | null>;
	bookmark?: Ref<HTMLElement | null>;
	clipButton?: Ref<HTMLElement | null>;
}

export interface UseNoteOptions {
	inTimeline?: boolean;
	tl_withSensitive?: Ref<boolean>;
	currentClip?: Ref<Misskey.entities.Clip | null> | null;
	currentAntenna?: Ref<Misskey.entities.Antenna | null> | null;
	forceCapture?: boolean;
	commentOnPost?: boolean;
}

export function checkNoteWordMute(
	noteToCheck: Misskey.entities.Note,
	user: typeof $i,
	mutedWords: Array<string | string[]> | null,
): WordMuteResult {
	if (mutedWords != null) {
		const result = checkWordMute(noteToCheck, user, mutedWords);
		if (Array.isArray(result)) return result;

		const replyResult = noteToCheck.reply && checkWordMute(noteToCheck.reply, user, mutedWords);
		if (Array.isArray(replyResult)) return replyResult;

		const renoteResult = noteToCheck.renote && checkWordMute(noteToCheck.renote, user, mutedWords);
		if (Array.isArray(renoteResult)) return renoteResult;
	}

	return false;
}

export function checkBuiltinSoftMute(
	noteToCheck: Misskey.entities.Note,
	checkForSensitiveMedia: boolean,
): 'sensitiveMute' | false {
	if (checkForSensitiveMedia && noteToCheck.files?.some((v) => v.isSensitive)) {
		return 'sensitiveMute' as never;
	}

	return false;
}

/** MkNote, MkNoteDetailedの共通ロジック */
export function useNote(
	props: UseNoteProps,
	els: UseNoteElements = {},
	options: UseNoteOptions = {},
) {
	const feedback = inject(pickMenu, null);
	const inTimeline = options.inTimeline ?? false;
	const tl_withSensitive = options.tl_withSensitive ?? ref(true);
	const currentClip = options.currentClip ?? null;
	const currentAntenna = options.currentAntenna ?? null;

	// プラグインの割り込み処理
	let rawNote = deepClone(props.note);
	let hideByPlugin = false;
	const noteViewInterruptors = getPluginHandlers('note_view_interruptor');

	if (noteViewInterruptors.length > 0) {
		let result: Misskey.entities.Note | null = deepClone(rawNote);
		for (const interruptor of noteViewInterruptors) {
			try {
				result = interruptor.handler(result!) as Misskey.entities.Note | null;

				// nullになった場合（非表示）はこれ以上やることがないのでループを抜ける
				if (result == null) {
					break;
				}
			} catch (err) {
				console.error(err);
			}
		}
		if (result == null) {
			hideByPlugin = true;
		} else {
			rawNote = result;
		}
	}

	rawNote = reactive(rawNote);
	// 基本状態
	const isRenote = Misskey.note.isPureRenote(rawNote);
	const appearNote = getAppearNote(rawNote) ?? rawNote;
	const archived = computed(() => isArchived(appearNote.user.host, instance.federation, appearNote.canFederate));

	// キャプチャ（ストリーム購読）
	const { $note: $appearNote, subscribe: subscribeManuallyToNoteCapture } = useNoteCapture({
		note: appearNote,
		parentNote: rawNote,
		mock: props.mock,
		forceCapture: options.forceCapture,
	});

	if (options.forceCapture || appearNote.hasReplyVisibleContent) subscribeManuallyToNoteCapture();

	// 各種フラグ状態
	const showContent = ref(false);
	const isDeleted = ref(false);
	const translating = ref(false);
	const menuOpen = ref(false);
	const translation = ref<Misskey.entities.NotesTranslateResponse | null>(null);

	// ミュート判定
	const checkSoftMute = () => $i ? checkNoteWordMute(appearNote, $i, $i.mutedWords) || checkBuiltinSoftMute(appearNote, inTimeline && !tl_withSensitive.value) : false as const;
	const muted = ref(checkSoftMute());
	if ($i) watch(() => $i?.mutedWords, () => { muted.value = checkSoftMute(); });
	const excluded = computed(() => (inTimeline || props.compact || props.homeCard) &&
		(authorFilter.excludes(appearNote.userId) || authorFilter.excludes(rawNote.userId)));
	const hardMuted = computed(() => excluded.value || (props.withHardMute && $i ? checkNoteWordMute(appearNote, $i, $i.hardMutedWords) : false));

	// 導出値
	// 編集イベントで本文が変わるため導出値を再計算する
	const isMyRenote = $i != null && ($i.id === rawNote.userId);
	// Only the matching work page omits the generated footer. Keep the full note for moderation, editing and sharing.
	const displayText = computed(() => props.workEssayFooter && appearNote.text
		? essayBody(appearNote.text, props.workEssayFooter) || appearNote.text
		: appearNote.text);
	const originalNodes = computed(() => displayText.value ? mfm.parse(displayText.value) : null);
	const editorial = computed(() => !appearNote.user.host && appearNote.user.verification?.kind === 'official' &&
		!appearNote.replyId && !appearNote.renoteId && appearNote.visibility === 'public');
	const captions = computed(() => editorial.value && originalNodes.value ? editorialSources(originalNodes.value) : undefined);
	const previews = computed(() => {
		if (!originalNodes.value || prefer.r.dataSaver.value.disableUrlPreview) return [];
		const cards = extractUrlFromMfm(originalNodes.value)
			.filter(link => appearNote.renote?.url !== link && appearNote.renote?.uri !== link)
			.map((link, index) => ({
				link, path: workPath(link), caption: captions.value?.get(link),
				leadImage: editorial.value && index === 0 && !appearNote.files?.length && !appearNote.fileIds?.length && !appearNote.cw,
			}))
			.filter(card => card.path || isEnabledUrlPreview.value);
		return notePreviewCards(cards, editorial.value);
	});
	const ready = reactive(new Set<string>());

	function previewReady(link: string, available: boolean) {
		if (available) ready.add(link);
		else ready.delete(link);
	}

	const content = computed(() => {
		const nodes = originalNodes.value;
		if (!nodes) return { body: null, topics: [] };
		const body = withoutPreviewLines(nodes, ready, captions.value);
		if (!editorial.value) return { body, topics: [] };
		return editorialFooter(body, new Set(previews.value.filter(card => card.path && ready.has(card.link)).map(card => card.link)));
	});
	const parsed = computed(() => content.value.body);
	const editorialTopics = computed(() => content.value.topics);
	// A dense paragraph can fill a phone screen well before the default 500 characters.
	// MkNote measures these candidates and folds only overflowing text.
	const isLong = computed(() => appearNote.cw == null && ((displayText.value?.length ?? 0) > 200 || shouldCollapsed(appearNote, [], false)));
	const collapsed = ref(appearNote.cw == null && isLong.value);
	const canRenote = (!appearNote.channel || appearNote.channel.allowRenoteToExternal) && (['public', 'home'].includes(appearNote.visibility) || (appearNote.visibility === 'followers' && !appearNote.audienceOwnerId && appearNote.userId === $i?.id));
	const showTicker = (instance.federation !== 'none' && prefer.s.instanceTicker === 'always') || (prefer.s.instanceTicker === 'remote' && appearNote.user.instance);
	const renoteCollapsed = ref(prefer.s.collapseRenotes && isRenote && (($i && ($i.id === rawNote.userId || $i.id === appearNote.userId)) || ($appearNote.myReaction != null)));

	const pleaseLoginContext: OpenOnRemoteOptions = {
		type: 'lookup',
		url: `https://${host}/notes/${appearNote.id}`,
	};

	useGlobalEvent('noteUpdated', updatedNote => {
		for (const target of [rawNote, rawNote.reply, rawNote.renote]) {
			if (target?.id === updatedNote.id) {
				if (target.cw !== updatedNote.cw || target.text !== updatedNote.text) showContent.value = false;
				Object.assign(target, deepClone(updatedNote));
				muted.value = checkSoftMute();
				collapsed.value = appearNote.cw == null && isLong.value;
				translation.value = null;
			}
		}
	});

	// グローバルイベントの監視
	useGlobalEvent('noteDeleted', (noteId) => {
		if (noteId === rawNote.id || noteId === appearNote.id) {
			isDeleted.value = true;
		}
	});

	// ツールチップのセットアップ (Mockでない場合のみ)
	if (!props.mock) {
		if (els.renoteButton != null) {
			useTooltip(els.renoteButton, async (showing) => {
				const renotes = await misskeyApi('notes/renotes', {
					noteId: appearNote.id,
					limit: 11,
				});
				const users = renotes.map(x => x.user);
				if (users.length < 1 || els.renoteButton!.value == null) return;
				const { dispose } = os.popup(MkUsersTooltip, {
					showing,
					users,
					count: appearNote.renoteCount,
					anchorElement: els.renoteButton!.value,
				}, {
					closed: () => dispose(),
				});
			});
		}

		if (appearNote.reactionAcceptance === 'likeOnly' && els.reactButton != null) {
			useTooltip(els.reactButton, async (showing) => {
				const reactions = await misskeyApi('notes/reactions', {
					noteId: appearNote.id,
					limit: 10,
				});
				const users = reactions.map(x => x.user);
				if (users.length < 1 || els.reactButton!.value == null) return;
				const { dispose } = os.popup(MkReactionsViewerDetails, {
					showing,
					reaction: '❤️',
					users,
					count: $appearNote.reactionCount,
					anchorElement: els.reactButton!.value,
				}, {
					closed: () => dispose(),
				});
			});
		}
	}

	// 共通アクション関数群
	async function renote() {
		if (!canRenote || archived.value) return;
		if (props.mock) return;
		const isLoggedIn = await pleaseLogin({ noteId: appearNote.id, action: 'renote', openOnRemote: pleaseLoginContext });
		if (!isLoggedIn) return;
		showMovedDialog();
		if (els.renoteButton == null) return;
		const { menu } = getRenoteMenu({
			note: rawNote,
			renoteButton: els.renoteButton,
			mock: props.mock,
		});
		os.popupMenu(menu, els.renoteButton.value, { width: 232 });
		subscribeManuallyToNoteCapture();
	}

	async function reply(initialAction?: 'emoji') {
		if (archived.value) return;
		if (props.mock) return;
		const isLoggedIn = await pleaseLogin({ noteId: appearNote.id, action: 'reply', openOnRemote: pleaseLoginContext });
		if (!isLoggedIn) return;
		subscribeManuallyToNoteCapture();
		os.post({
			reply: appearNote,
			commentContext: props.compact || options.commentOnPost || !appearNote.replyId ? {
				targetId: appearNote.id,
				topLevel: !props.compact && (!!options.commentOnPost || !appearNote.replyId),
			} : undefined,
			initialAction,
			channel: appearNote.channel,
		}).then(() => {
			focus();
		});
	}

	const { likePending, submit } = useNoteReaction(appearNote.id, () => $appearNote.myReaction);
	const liked = computed(() => appearNote.reactionAcceptance === 'likeOnly' ? $appearNote.myReaction != null : isLikeReaction($appearNote.myReaction));
	const likeCount = computed(() => appearNote.reactionAcceptance === 'likeOnly' ? $appearNote.reactionCount : countLikes($appearNote.reactions));
	const extraReactions = computed(() => getEmojiReactions($appearNote.reactions));

	async function applyReaction(reaction: string | null, mockCallback?: (emoji: string) => void) {
		if (archived.value) return;
		if (props.mock && !mockCallback) return;
		const sent = await submit(reaction, props.mock ? mockCallback : undefined);
		if (sent && appearNote.text && appearNote.text.length > 100 && Date.now() - new Date(appearNote.createdAt).getTime() < 3000) {
			claimAchievement('reactWithoutRead');
		}
	}

	async function toggleLike(mockCallback?: (emoji: string) => void) {
		if (archived.value) return;
		if (!await pleaseLogin({ noteId: appearNote.id, action: 'like', openOnRemote: pleaseLoginContext })) return;
		showMovedDialog();
		await applyReaction(liked.value ? null : '❤', mockCallback);
	}

	async function react(mockCallback?: (reaction: string) => void) {
		if (archived.value) return;
		if (appearNote.reactionAcceptance === 'likeOnly') return toggleLike(mockCallback);
		if (!await pleaseLogin({ noteId: appearNote.id, action: 'reaction', openOnRemote: pleaseLoginContext })) return;
		showMovedDialog();
		blur();
		reactionPicker.show(els.reactButton?.value ?? null, appearNote, reaction => applyReaction(reaction, mockCallback), () => { focus(); });
	}

	// Preserve a normal click for keyboards and cancel the hold on scroll.
	let holdTimer: number | undefined;
	let held = false;
	let origin: { x: number; y: number } | null = null;

	function moveHold(ev: PointerEvent) {
		if (origin && Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) > 8) {
			held = true;
			cancelHold();
		}
	}

	function cancelHold() {
		window.clearTimeout(holdTimer);
		origin = null;
	}

	onScopeDispose(cancelHold);

	function startHold(ev: PointerEvent, collection = false) {
		if (!collection && archived.value) return;
		cancelHold();
		held = false;
		if (!ev.isPrimary || ev.button !== 0 || props.mock || (!collection && appearNote.reactionAcceptance === 'likeOnly')) return;
		origin = { x: ev.clientX, y: ev.clientY };
		holdTimer = window.setTimeout(() => {
			held = true;
			if (collection) void clip();
			else void react();
		}, 500);
	}

	// Without this, touch release synthesizes a click on the newly opened
	// picker backdrop and immediately dismisses it. Keep short taps native.
	function endTouch(ev: TouchEvent) {
		if (held && ev.cancelable) ev.preventDefault();
	}

	function clickBookmark(ev: MouseEvent, save: () => void) {
		cancelHold();
		if (!held || ev.detail === 0) save();
		held = false;
	}

	function bookmarkMenu(ev: MouseEvent) {
		if (held || ('pointerType' in ev && ev.pointerType === 'touch')) return;
		cancelHold();
		void clip();
	}

	function clickLike(ev: MouseEvent, mockCallback?: (reaction: string) => void) {
		cancelHold();
		if (!held || ev.detail === 0) {
			if ($appearNote.myReaction && !liked.value) void react(mockCallback);
			else void toggleLike(mockCallback);
		}
		held = false;
	}

	async function reactViaMfmEmoji(reaction: string) {
		if (archived.value) return;
		if (props.mock || !await pleaseLogin({ noteId: appearNote.id, action: 'reaction', openOnRemote: pleaseLoginContext })) return;
		showMovedDialog();
		await applyReaction(reaction);
	}

	function addReactionActions(menu: MenuItem[]) {
		if (archived.value) return;
		if (appearNote.reactionAcceptance === 'likeOnly') return;
		if ($appearNote.myReaction && !liked.value) {
			menu.unshift({ icon: 'ti ti-heart', text: i18n.ts._community.like, action: () => toggleLike() });
		}
		menu.unshift({
			icon: 'ti ti-mood-happy',
			text: $appearNote.myReaction && !liked.value ? i18n.ts._communityContent.changeReaction : i18n.ts._community.react,
			action: () => react(),
		});
	}

	function onContextmenu(ev: PointerEvent): void {
		if (props.mock) return;
		if (ev.target && isLink(ev.target as HTMLElement)) return;
		if (window.getSelection()?.toString() !== '') return;

		if (prefer.s.useReactionPickerForContextMenu) {
			ev.preventDefault();
			react();
		} else {
			const menu = getNoteMenu({
				note: rawNote,
				translating,
				translation,
				currentClip: currentClip?.value,
				currentAntenna: currentAntenna?.value ?? undefined,
			});
			if (feedback) menu.unshift(...feedback(rawNote));
			addReactionActions(menu);
			os.contextMenu(menu, ev).then(focus);
		}
	}

	function showMenu(): void {
		if (props.mock || els.menuButton == null) return;
		const menu = getNoteMenu({
			note: rawNote,
			footer: { compact: !!props.compact },
			translating,
			translation,
			currentClip: currentClip?.value,
			currentAntenna: currentAntenna?.value ?? undefined,
		});
		if (appearNote.userId !== $i?.id || props.compact) addReactionActions(menu);
		if (feedback) menu.unshift(...feedback(rawNote));
		menuOpen.value = true;
		os.popupMenu(menu, els.menuButton.value, { menuTitle: i18n.ts.more }).finally(() => {
			menuOpen.value = false;
		});
	}

	let choosingClip = false;

	async function clip(): Promise<void> {
		if (props.mock || !$i || choosingClip) return;
		choosingClip = true;
		try {
			const menu = await getNoteClipMenu({
				note: rawNote,
				currentClip: currentClip?.value,
			});
			const anchor = [els.bookmark?.value, els.clipButton?.value, els.menuButton?.value].find(el => el?.isConnected && el.getClientRects().length);
			await os.popupMenu(menu, anchor ?? null, { menuTitle: i18n.ts._communityContent.addCollection });
			focus();
		} catch {
			os.alert({ type: 'error', text: i18n.ts.somethingHappened });
		} finally {
			choosingClip = false;
		}
	}

	async function showRenoteMenu() {
		if (props.mock) return;
		const isLoggedIn = await pleaseLogin({ noteId: appearNote.id, action: 'renote', openOnRemote: pleaseLoginContext });
		if (!isLoggedIn) return;

		const getUnrenote = () => ({
			text: i18n.ts.unrenote,
			icon: 'ti ti-trash',
			danger: true,
			action: () => {
				misskeyApi('notes/delete', { noteId: rawNote.id }).then(() => { globalEvents.emit('noteDeleted', rawNote.id); });
			},
		});

		const menuItems: MenuItem[] = [{
			type: 'link',
			text: i18n.ts.renoteDetails,
			icon: 'ti ti-info-circle',
			to: notePage(rawNote),
		}];

		menuItems.push(getCopyNoteLinkMenu(rawNote, i18n.ts.copyLinkRenote));
		menuItems.push({ type: 'divider' });

		if (isMyRenote) {
			menuItems.push(getUnrenote());
			os.popupMenu(menuItems, els.renoteTime?.value);
		} else {
			menuItems.push(getAbuseNoteMenu(rawNote, i18n.ts.reportAbuseRenote));
			if ($i?.isModerator || $i?.isAdmin) {
				menuItems.push(getUnrenote());
			}

			os.popupMenu(menuItems, els.renoteTime?.value);
		}
	}

	// フォーカス制御
	function focus() { els.rootEl?.value?.focus(); }

	function blur() { els.rootEl?.value?.blur(); }

	return {
		// 状態・データ
		note: rawNote,
		appearNote,
		$appearNote,
		hideByPlugin,
		archived,
		isRenote,
		showContent,
		isDeleted,
		menuOpen,
		translating,
		translation,
		muted,
		hardMuted,
		collapsed,
		renoteCollapsed,

		liked, likePending, likeCount, extraReactions, toggleLike, startHold, moveHold, cancelHold, endTouch, clickLike, clickBookmark, bookmarkMenu,
		// 導出値
		isMyRenote,
		displayText,
		parsed,
		previews, previewReady, editorialTopics,
		isLong,
		showTicker,
		canRenote,

		// アクション関数
		renote,
		reply,
		react,
		reactViaMfmEmoji,
		onContextmenu,
		showMenu,
		clip,
		showRenoteMenu,
		focus,
		blur,
	};
}
