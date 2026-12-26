<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkContentHidden v-if="!replyPreview && hidden && !isDeleted && !hideByPlugin && !hardMuted" :rule="hidden" @reveal="reveal"/>
<template v-else-if="replyPreview">
	<button
		v-if="!hidden && !isDeleted && !hardMuted && !hideByPlugin && muted === false && appearNote.text && canPreviewReply"
		type="button" class="_button" :class="$style.miniReply" aria-expanded="false" :aria-description="previewReplyLabel"
		@click.stop="emit('expandReply', $event.detail === 0)"
	>
		<span>
			<b><MkUserName :user="appearNote.user"/></b>
			<small v-if="appearNote.userId === postAuthorId">{{ i18n.ts._community.author }}</small>
			<Mfm :text="previewText" :plain="true" :author="appearNote.user" :emojiUrls="appearNote.emojis"/>
		</span>
	</button>
</template>
<div
	v-else-if="!isDeleted && !hardMuted && !hideByPlugin && muted === false"
	ref="rootEl"
	v-hotkey="visitorPreview ? {} : keymap"
	:class="[$style.root, { [$style.preview]: styledCard, [$style.visitor]: visitorPreview, [$style.homeCard]: homeCard, [$style.channelCard]: homeCard && inChannel, [$style.compact]: compact, [$style.showActionsOnlyHover]: !visitorPreview && !compact && prefer.s.showNoteActionsOnlyHover, [$style.skipRender]: prefer.s.skipNoteRender && !windowed }]"
	:tabindex="visitorPreview ? -1 : 0"
	@click.capture="onPreviewClick"
	@keydown.enter.self.prevent.stop="openNote"
>
	<button v-if="visitorPreview" type="button" class="_button" :class="$style.visitPost" aria-haspopup="dialog" :aria-label="i18n.ts._communityLayout.signinForDiscussion" :aria-description="appearNote.user.name ?? appearNote.user.username"></button>
	<div v-if="groupReplies && appearNote.replyId && appearNote.reply?.userId === appearNote.userId" :class="$style.tip">{{ i18n.ts._communityContent.continuation }}</div>
	<MkNoteSub v-if="!compact && appearNote.replyId && !renoteCollapsed" :note="appearNote?.reply ?? null" :class="$style.replyTo"/>
	<div v-if="pinned" :class="$style.tip"><i class="ti ti-pin"></i> {{ i18n.ts.pinnedNote }}</div>
	<div v-if="isRenote" :class="$style.renote">
		<div v-if="note.channel" :class="$style.colorBar" :style="{ background: note.channel.color }"></div>
		<i class="ti ti-repeat" :class="$style.renoteIcon" aria-hidden="true"></i>
		<I18n :src="i18n.ts.renotedBy" tag="span" :class="$style.renoteText">
			<template #user>
				<MkA v-user-preview="note.userId" :class="$style.renoteUserName" :to="userPage(note.user)">
					<MkUserName :user="note.user"/>
				</MkA>
			</template>
		</I18n>
		<div :class="$style.renoteInfo">
			<button ref="renoteTime" :class="$style.renoteTime" class="_button" :aria-label="i18n.ts.renoteDetails" @click.stop="showRenoteMenu()">
				<i class="ti ti-dots" :class="$style.renoteMenu"></i>
				<MkTime :time="note.createdAt" mode="post"/>
			</button>
			<span v-if="note.visibility !== 'public'" style="margin-left: 0.5em;" :title="audienceLabel(note.privateAudience ?? note.visibility)">
				<i class="ti" :class="audienceIcon[note.privateAudience ?? note.visibility]" :aria-label="audienceLabel(note.privateAudience ?? note.visibility)"></i>
			</span>
			<span v-if="!note.privateAudience && note.localOnly && instance.federation !== 'none'" style="margin-left: 0.5em;" :title="i18n.ts._visibility['disableFederation']"><i class="ti ti-rocket-off"></i></span>
			<span v-if="note.channel" style="margin-left: 0.5em;" :title="note.channel.name"><i class="ti ti-device-tv"></i></span>
		</div>
	</div>
	<div v-if="appearNote.deletedAt || appearNote.isHidden || (isRenote && note.renote == null)" :class="$style.deleted">
		<i class="ti ti-info-circle" aria-hidden="true"></i> {{ missingNoteLabel(appearNote) }}
	</div>
	<div v-else-if="renoteCollapsed" :class="$style.collapsedRenoteTarget">
		<MkAvatar :class="$style.collapsedRenoteTargetAvatar" :user="appearNote.user" link preview/>
		<Mfm :text="episodeWarning ? i18n.ts._watchlist.ahead : getNoteSummary(appearNote)" :plain="true" :nowrap="true" :author="appearNote.user" :nyaize="'respect'" :class="$style.collapsedRenoteTargetText" @click="renoteCollapsed = false"/>
	</div>
	<article v-else :class="[$style.article, { [$style.visitorPreview]: visitorPreview }]" :role="visitorPreview ? 'article' : 'link'" :tabindex="visitorPreview ? undefined : 0" :aria-label="i18n.ts.note" @click="onNoteClick" @auxclick="onNoteClick" @keydown.enter.self.prevent.stop="openNote" @contextmenu.stop="onContextmenu">
		<div v-if="appearNote.channel && !(homeCard && inChannel)" :class="$style.colorBar" :style="{ background: appearNote.channel.color }"></div>
		<MkAvatar :class="[$style.avatar, !compact && prefer.s.useStickyIcons ? $style.useSticky : null]" :user="appearNote.user" :link="!mock && !visitorPreview" :preview="!mock && !visitorPreview"/>
		<div :class="$style.main">
			<MkNoteHeader :class="$style.cardHeader" :note="appearNote" :noteUrl="replyUrl" :comment="compact" :isPostAuthor="postAuthorId != null && appearNote.userId === postAuthorId">
				<template #replyTarget>
					<span v-if="fresh" :class="$style.fresh">{{ i18n.ts._communityLayout.freshPost }}</span>
					<MkA v-if="interactionLabel" :class="$style.interactionLabel" :to="replyUrl ?? '/notes/' + appearNote.id">{{ interactionLabel }}</MkA>
					<button v-if="returnToChild" type="button" class="_button _link" :class="$style.replyTarget" @click.stop="emit('returnToReply')">{{ i18n.ts._messageCenter.returnToReply }}</button>

				</template>
				<template v-if="styledCard && !visitorPreview" #actions>
					<button ref="menuButton" data-timeline-menu type="button" :class="$style.previewMenu" class="_button" :aria-label="i18n.ts.more" @click.stop="showMenu()"><i class="ti ti-dots" aria-hidden="true"></i></button>
				</template>
			</MkNoteHeader>
			<MkInstanceTicker v-if="showTicker" :host="appearNote.user.host" :instance="appearNote.user.instance"/>
			<div style="container-type: inline-size;
	overflow-x: clip;">
				<p v-if="hasCw" :class="$style.cw">
					<span v-if="episodeWarning">{{ i18n.ts._watchlist.ahead }} </span>
					<Mfm
						v-else-if="appearNote.cw != ''"
						:text="appearNote.cw ?? ''"
						:author="appearNote.user"
						:nyaize="'respect'"
						:enableEmojiMenu="true"
						:enableEmojiMenuReaction="true"
					/>
					<MkCwButton v-model="showContent" :text="appearNote.text" :renote="appearNote.renote" :files="appearNote.files" :poll="appearNote.poll" style="margin: 4px 0;"/>
				</p>
				<div v-show="!hasCw || showContent" data-preview-scope :data-expanded-note="isLong && !collapsed ? true : undefined" :data-comment-body="compact ? appearNote.id : undefined">
					<div :class="[$style.text, { [$style.folded]: isLong && collapsed }]" :style="isLong && collapsed ? foldStyle : undefined">
						<div :class="{ [$style.contentCollapsed]: isLong && collapsed }">
							<div ref="bodyText" @focusin="revealFocusedLink">
								<span v-if="appearNote.isHidden" style="opacity: 0.5">({{ i18n.ts.private }})</span>
								<MkA v-if="!compact && appearNote.replyId" :class="$style.replyIcon" :to="replyUrl ?? `/notes/${appearNote.replyId}`"><i class="ti ti-arrow-back-up"></i></MkA>
								<button v-if="replyTarget && appearNote.replyId" type="button" class="_button _nowrap" :class="$style.inlineTarget" :title="trackConversation ? i18n.ts.loadConversation : undefined" @click.stop="trackConversation ? emit('track') : emit('locateParent', appearNote.replyId)">
									{{ i18n.ts.reply }} <MkUserName :user="replyTarget" :nowrap="true"/><template v-if="bodyNodes?.length">：</template>
								</button>
								<Mfm
									v-if="displayText && bodyNodes?.length"
									:parsedNodes="bodyNodes"
									:commentMention="compact ? commentName : undefined"
									:text="displayText"
									:author="appearNote.user"
									:nyaize="'respect'"
									:emojiUrls="appearNote.emojis"
									:enableEmojiMenu="true"
									:enableEmojiMenuReaction="true"
									class="_selectable"
								/>
								<div v-if="translating || translation" :class="$style.translation">
									<MkLoading v-if="translating" mini/>
									<div v-else-if="translation">
										<b>{{ i18n.tsx.translatedFrom({ x: translation.sourceLang }) }}: </b>
										<Mfm :text="translation.text" :commentMention="compact ? commentName : undefined" :author="appearNote.user" :nyaize="'respect'" :emojiUrls="appearNote.emojis" class="_selectable"/>
									</div>
								</div>
							</div>
						</div>
						<button v-if="isLong" ref="foldButton" type="button" class="_button" :class="$style.fold" :aria-expanded="!collapsed" @click.stop="toggleBody">
							{{ collapsed ? i18n.ts._communityContent.expandText : i18n.ts._kuping.collapseDetails }}
						</button>
					</div>
					<div v-if="editorialLinks.length && (!hasCw || showContent)" :class="$style.editorialSources" class="_selectable">
						<div v-for="source in editorialLinks" :key="source.url">{{ source.label }}：<MkLink :url="source.url" :class="$style.sourceLink">{{ source.host }}</MkLink></div>
					</div>
					<div v-if="editorialTopics.length && (!hasCw || showContent)" :class="$style.editorialTopics">
						<Mfm :text="appearNote.text ?? ''" :parsedNodes="editorialTopics" :author="appearNote.user"/>
					</div>
					<div v-if="(!hasCw || showContent) && appearNote.files && appearNote.files.length > 0" data-note-click-ignore :class="$style.media">
						<MkMediaList ref="galleryEl" :mediaList="appearNote.files" :user="appearNote.user"/>
					</div>
					<MkPoll
						v-if="appearNote.poll"
						:readOnly="archived || appearNote.canFederate"
						data-note-click-ignore
						:noteId="appearNote.id"
						:multiple="appearNote.poll.multiple"
						:expiresAt="appearNote.poll.expiresAt"
						:choices="$appearNote.pollChoices"
						:author="appearNote.user"
						:emojiUrls="appearNote.emojis"
						:class="$style.poll"
					/>
					<div v-if="previews.length && (!hasCw || showContent)" data-inline-previews>
						<template v-for="{ link, path, leadImage } in previews" :key="link">
							<MkWorkCard v-if="path && !visitorPreview" :path="path" :data-preview-url="link" @available="previewReady(link, $event)"/>
							<MkUrlPreview v-else-if="!path" :url="link" :leadImage="leadImage" compact :class="$style.urlPreview"/>
						</template>
					</div>
					<div v-if="appearNote.renoteId && (!hasCw || showContent)" :class="$style.quote" data-note-click-ignore><MkNoteSimple :key="appearNote.renoteId" :note="appearNote.renote ?? null" quote/></div>
				</div>
				<span v-if="appearNote.channel && !inChannel" :class="$style.channel"><i class="ti ti-device-tv"></i> {{ appearNote.channel.name }}</span>
			</div>
			<MkReactionsViewer
				v-if="!archived && appearNote.reactionAcceptance !== 'likeOnly' && Object.keys(extraReactions).length > 0"
				:class="[$style.reactions, { [$style.standard]: visitorPreview || prefer.s.reactionsDisplaySize === 'medium' }]"
				:reactions="extraReactions"
				:reactionEmojis="$appearNote.reactionEmojis"
				:myReaction="$appearNote.myReaction"
				:noteId="appearNote.id"
				:maxNumber="styledCard ? 3 : 16"
				@mockUpdateMyReaction="emitUpdReaction"
			>
				<template v-if="!visitorPreview" #more>
					<MkA :to="`/notes/${appearNote.id}/reactions`" :class="[$style.reactionOmitted]">{{ i18n.ts.more }}</MkA>
				</template>
				<template v-if="styledCard && !visitorPreview" #add>
					<button type="button" class="_button" :class="$style.addReaction" :aria-label="i18n.ts.reaction" @click.stop="react()"><i class="ti ti-mood-plus" aria-hidden="true"></i></button>
				</template>
			</MkReactionsViewer>
			<slot name="replyPreview"/>
			<MkA v-if="discussionLink" :class="$style.newReplies" :to="discussionLink" @click.stop>
				<i class="ti ti-messages" aria-hidden="true"></i> {{ i18n.ts._communityLayout.openReplies }} <i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
			<footer :class="$style.footer" :inert="visitorPreview">

				<span v-if="appearNote.canFederate" :title="i18n.ts._communityViewing.limited" :aria-label="i18n.ts._communityViewing.limited" role="img"><i class="ti ti-world" aria-hidden="true"></i></span>
				<span v-if="archived" :class="$style.archive">{{ i18n.ts._communityViewing.archive }} · {{ i18n.ts._communityViewing.readOnly }}</span>
				<MkA v-if="visitorPreview || archived" :to="discussion ? replyLocation(appearNote.id, discussion.latest) : '/notes/' + appearNote.id + '/replies'" :class="$style.footerButton" :aria-label="i18n.ts._community.comment" @click.stop>
					<i class="ti ti-message-circle" aria-hidden="true"></i>
					<span v-if="appearNote.repliesCount > 0" :class="$style.footerButtonCount">{{ appearNote.repliesCount > 999 ? '999+' : number(appearNote.repliesCount) }}</span>
				</MkA>
				<button v-else :class="$style.footerButton" class="_button" :aria-label="compact ? i18n.ts.reply : i18n.ts._community.comment" @click="reply()">
					<i class="ti ti-message-circle" aria-hidden="true"></i><span v-if="!compact" :class="$style.actionLabel">{{ i18n.ts._community.comment }}</span>
					<p v-if="!compact && !discussion && appearNote.repliesCount > 0" :class="$style.footerButtonCount">{{ appearNote.repliesCount > 999 ? '999+' : number(appearNote.repliesCount) }}</p>
				</button>
				<button
					v-if="!archived && canRenote"
					ref="renoteButton"
					:class="$style.footerButton"
					class="_button"
					:aria-label="i18n.ts._community.reposts" @click="renote()"
				>
					<i class="ti ti-repeat"></i><span v-if="!compact" :class="$style.actionLabel">{{ i18n.ts._community.reposts }}</span>
					<p v-if="appearNote.renoteCount > 0" :class="$style.footerButtonCount">{{ appearNote.renoteCount > 999 ? '999+' : number(appearNote.renoteCount) }}</p>
				</button>
				<button
					v-if="!archived"
					ref="likeButton" class="_button" :class="[$style.footerButton, { [$style.liked]: liked, [$style.reacted]: selectedEmoji }]"
					:aria-label="reactionLabel" :title="reactionLabel" :aria-pressed="!!$appearNote.myReaction" :disabled="likePending"
					@pointerdown="startHold" @pointermove="moveHold" @pointerup="cancelHold" @pointercancel="cancelHold" @pointerleave="cancelHold"
					@touchend="endTouch" @contextmenu.stop.prevent @click="clickLike($event, onMockReaction)"
				>
					<template v-if="selectedEmoji">
						<MkReactionIcon :class="$style.currentEmoji" :reaction="selectedEmoji"/>
						<span :class="$style.actionLabel">{{ i18n.ts._communityContent.changeReaction }}</span>
					</template>
					<template v-else>
						<i aria-hidden="true" class="ti" :class="liked ? 'ti-heart-filled' : 'ti-heart'"></i>
						<span v-if="!compact" :class="$style.actionLabel">{{ i18n.ts._community.like }}</span>
						<span v-if="likeCount > 0" :class="$style.footerButtonCount">{{ likeCount > 999 ? '999+' : number(likeCount) }}</span>
					</template>
				</button>
				<button
					v-if="$i && !mock && !compact"
					ref="bookmark" v-observe-favorite="appearNote.id" :class="[$style.footerButton, { [$style.saved]: saved }]" class="_button" type="button"
					:aria-label="saved == null ? i18n.ts._communityContent.favoriteUnknown : saved ? i18n.ts.unfavorite : i18n.ts._community.savePrivate" :aria-pressed="saved"
					:disabled="saving" :title="i18n.ts._communityContent.collectionHint" aria-keyshortcuts="Alt+ArrowDown"
					@pointerdown="startHold($event, true)" @pointermove="moveHold" @pointerup="cancelHold" @pointercancel="cancelHold" @pointerleave="cancelHold"
					@touchend="endTouch" @contextmenu.stop.prevent="bookmarkMenu" @keydown.alt.down.stop.prevent="clip()"
					@click.stop="clickBookmark($event, saveNote)"
				>
					<MkFavoriteIcon :saved="saved"/>
				</button>
				<button v-if="$i && !compact && prefer.s.showClipButtonInNoteFooter" ref="clipButton" :class="[$style.footerButton, $style.clipShortcut]" class="_button" :aria-label="i18n.ts.clip" @click.stop="clip()">
					<i class="ti ti-folder-heart"></i>
				</button>
				<button v-if="visitorPreview && !$i" type="button" class="_button" :class="$style.footerButton" :aria-label="i18n.ts._community.savePrivate" @click.stop="pleaseLogin({ noteId: appearNote.id, action: 'favorite' })">
					<MkFavoriteIcon :saved="false"/>
				</button>
				<button v-if="!styledCard" ref="menuButton" data-timeline-menu :class="$style.footerButton" class="_button" :aria-label="i18n.ts.more" @click.stop="showMenu()">
					<i class="ti ti-dots"></i>
				</button>
			</footer>
			<MkA v-if="groupReplies && !visitorPreview && discussion && !discussionLink" :class="$style.discussion" :to="replyLocation(appearNote.id, discussion.latest)" @click.stop>
				{{ i18n.tsx._communityContent.newReplies({ count: discussion.count }) }}
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</div>
	</article>
</div>
<div v-else-if="!isDeleted && !hardMuted && !hideByPlugin" :class="$style.muted" @click="muted = false">
	<I18n v-if="muted === 'sensitiveMute'" :src="i18n.ts.userSaysSomethingSensitive" tag="small">
		<template #name>
			<MkA v-user-preview="appearNote.userId" :to="userPage(appearNote.user)">
				<MkUserName :user="appearNote.user"/>
			</MkA>
		</template>
	</I18n>
	<I18n v-else-if="showSoftWordMutedWord !== true" :src="i18n.ts.userSaysSomething" tag="small">
		<template #name>
			<MkA v-user-preview="appearNote.userId" :to="userPage(appearNote.user)">
				<MkUserName :user="appearNote.user"/>
			</MkA>
		</template>
	</I18n>
	<I18n v-else :src="i18n.ts.userSaysSomethingAbout" tag="small">
		<template #name>
			<MkA v-user-preview="appearNote.userId" :to="userPage(appearNote.user)">
				<MkUserName :user="appearNote.user"/>
			</MkA>
		</template>
		<template #word>
			{{ Array.isArray(muted) ? muted.map(words => Array.isArray(words) ? words.join() : words).slice(0, 3).join(' ') : muted }}
		</template>
	</I18n>
</div>
<div v-else>
	<!--
		MkDateSeparatedList uses TransitionGroup which requires single element in the child elements
		so MkNote create empty div instead of no elements
	-->
</div>
</template>

<script lang="ts" setup>
import { useEpisodeWarning } from '@/composables/use-watchlist.js';
import { getScrollContainer, getStickyTop } from '@@/js/scroll.js';
import * as mfm from 'mfm-js';
import { inject, shallowRef, unref, watch, ref, useTemplateRef, provide, computed } from 'vue';
import type { Ref } from 'vue';
import * as Misskey from 'misskey-js';
import { useNote } from '@/composables/use-note.js';
import { prefer } from '@/preferences.js';
import MkContentHidden from '@/components/MkContentHidden.vue';
import { observeDiscovery } from '@/composables/use-discovery-exposure.js';
import { useTemporaryHide } from '@/utility/temporary-hide.js';
import { pleaseLogin } from '@/utility/please-login.js';
import { missingNoteLabel } from '@/utility/archived-content.js';
import { audienceLabel, audienceIcon } from '@/utility/audience-label.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { userPage } from '@@/js/user.js';
import { useRouter } from '@/router.js';
import * as os from '@/os.js';
import { noteClickTarget } from '@/utility/note-click.js';
import { getNoteSummary } from '@/utility/get-note-summary.js';
import { focusPrev, focusNext } from '@/utility/focus.js';
import number from '@/filters/number.js';
import { accountKey, lookupMention, withoutReplyMention } from '@/utility/comment-mentions.js';
import { host as localHost } from '@@/js/config.js';
import { $i } from '@/i.js';
import MkFavoriteIcon from '@/components/MkFavoriteIcon.vue';
import { replyLocation } from '@/utility/community-content.js';
import { useNoteFavorite, vObserveFavorite } from '@/composables/use-note-favorite.js';
import { DI } from '@/di.js';
import type { Keymap } from '@/utility/hotkey.js';

// コンポーネント外部の依存関係
import MkNoteSub from '@/components/MkNoteSub.vue';
import MkNoteHeader from '@/components/MkNoteHeader.vue';
import MkNoteSimple from '@/components/MkNoteSimple.vue';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import MkReactionsViewer from '@/components/MkReactionsViewer.vue';
import MkMediaList from '@/components/MkMediaList.vue';
import MkCwButton from '@/components/MkCwButton.vue';
import MkPoll from '@/components/MkPoll.vue';
import MkWorkCard from '@/components/MkWorkCard.vue';
import MkLink from '@/components/MkLink.vue';
import MkUrlPreview from '@/components/MkUrlPreview.vue';
import MkInstanceTicker from '@/components/MkInstanceTicker.vue';

const props = withDefaults(defineProps<{
	note: Misskey.entities.Note;
	windowed?: boolean;
	pinned?: boolean;
	initiallySaved?: boolean;
	locateReply?: boolean;
	fresh?: boolean;
	discussionLink?: string;
	interactionLabel?: string;
	groupReplies?: boolean;
	visitorPreview?: boolean;
	homeCard?: boolean;
	workEssayFooter?: string;
	discussion?: { count: number; latest: string };
	mock?: boolean;
	withHardMute?: boolean;
	compact?: boolean;
	replyPreview?: boolean;
	previewReplyLabel?: string;
	postAuthorId?: string;
	showReplyTarget?: boolean;
	returnToChild?: boolean;
	trackConversation?: boolean;
}>(), {
	mock: false,
});

const styledCard = computed(() => props.visitorPreview || props.homeCard);

const emit = defineEmits<{
	(ev: 'expandReply', keyboard: boolean): void;
	(ev: 'locateParent', id: string): void;
	(ev: 'returnToReply'): void;
	(ev: 'track'): void;
	(ev: 'reaction', emoji: string): void;
	(ev: 'removeReaction', emoji: string): void;
}>();

provide(DI.mock, props.mock);

const router = useRouter();

// 周辺コンテキストのインジェクト
const inTimeline = inject<boolean>('inTimeline', false);
const tl_withSensitive = inject<Ref<boolean>>('tl_withSensitive', ref(true));
const inChannel = inject(DI.inChannel, null);
const currentClip = inject<Ref<Misskey.entities.Clip> | null>('currentClip', null);
const currentAntenna = inject<Ref<Misskey.entities.Antenna | null> | null>('currentAntenna', null);

// Template Refsの定義
const rootEl = useTemplateRef('rootEl');
const menuButton = useTemplateRef('menuButton');
const renoteButton = useTemplateRef('renoteButton');
const renoteTime = useTemplateRef('renoteTime');
const likeButton = useTemplateRef('likeButton');
const bookmark = useTemplateRef('bookmark');
const clipButton = useTemplateRef('clipButton');
const galleryEl = useTemplateRef('galleryEl');

// コンポーサブルの呼び出し
const {
	note,
	appearNote,
	$appearNote,
	hideByPlugin,
	isRenote,
	showContent,
	archived,
	isDeleted,
	menuOpen,
	translating,
	translation,
	muted,
	hardMuted,
	collapsed,
	renoteCollapsed,
	displayText,
	parsed,
	previews, previewReady, editorialTopics, editorialLinks,
	isLong: longCandidate,
	showTicker,
	canRenote,

	renote,
	reply,
	react,
	reactViaMfmEmoji,
	liked, likePending, likeCount, extraReactions, startHold, moveHold, cancelHold, endTouch, clickLike, clickBookmark, bookmarkMenu,
	onContextmenu,
	showMenu,
	clip,
	showRenoteMenu,
	blur,
} = useNote(props, {
	rootEl,
	menuButton,
	renoteButton,
	renoteTime,
	reactButton: likeButton,
	bookmark,
	clipButton,
}, {
	inTimeline,
	tl_withSensitive,
	currentClip,
	currentAntenna,
	forceCapture: props.compact,
});
const { hidden, reveal } = useTemporaryHide(() => note);

function timelineSnapshot() {
	const { reactions, reactionCount, reactionEmojis, myReaction, pollChoices } = $appearNote;
	const current = { ...appearNote, reactions, reactionCount, reactionEmojis, myReaction };
	if (current.poll) current.poll = { ...current.poll, choices: pollChoices };
	return isRenote ? { ...note, renote: current } : current;
}

const keepMenuState = computed(() => menuOpen.value || translating.value || !!translation.value);
defineExpose({ rootEl, timelineSnapshot, keepMenuState });

if (!props.replyPreview) observeDiscovery(rootEl, note, hidden);

const selectedEmoji = computed(() => !liked.value ? $appearNote.myReaction : null);
const reactionLabel = computed(() => selectedEmoji.value
	? i18n.ts._communityContent.changeReaction + ' ' + selectedEmoji.value
	: liked.value ? i18n.ts._community.unlike : i18n.ts._community.like);
const { saved, saving, saveNote } = useNoteFavorite(appearNote.id, props.initiallySaved, clip);
const episodeWarning = useEpisodeWarning(() => appearNote.tags, showContent);
const hasCw = computed(() => episodeWarning.value || appearNote.cw != null);

const bodyText = useTemplateRef('bodyText');
const overflows = ref(true);
const foldButton = useTemplateRef('foldButton');
const foldStyle = shallowRef<Record<string, string>>({});
const isLong = computed(() => longCandidate.value && overflows.value);
watch([bodyText, longCandidate, collapsed, foldButton], ([body, candidate, folded, button], _, cleanup) => {
	if (!body || !candidate) return;
	let frame: number | undefined;
	const measure = () => {
		frame = undefined;
		if (!body.clientWidth) return;
		const line = Number.parseFloat(window.getComputedStyle(body).lineHeight);
		const limit = line * 8;
		overflows.value = body.scrollHeight > limit + 1;
		if (!overflows.value || !folded || !button) return;

		// A paragraph break can leave the last visible line empty. Anchor the
		// control to the last painted run, measuring the unclipped body only.
		const bounds = body.getBoundingClientRect();
		const range = window.document.createRange();
		range.selectNodeContents(body);
		let bottom = 0;
		let right = 0;
		for (const rect of range.getClientRects()) {
			if (rect.top >= bounds.top + limit || rect.width < 1 || rect.height > line * 1.5) continue;
			const row = Math.round((rect.bottom - bounds.top) / line);
			if (row < 1 || row > 8 || row < bottom) continue;
			right = Math.max(row === bottom ? right : 0, rect.right - bounds.left);
			bottom = row;
		}
		// Snap a full line to a glyph boundary before covering its remaining text.
		const width = button.getBoundingClientRect().width;
		const available = bounds.width - width;
		if (bottom && right > available && available > 0) {
			const x = bounds.left + available;
			const y = bounds.top + line * (bottom - .5);
			const walker = window.document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				range.selectNodeContents(node);
				if (![...range.getClientRects()].some(r => r.left <= x && r.right >= x && r.top <= y && r.bottom >= y)) continue;
				let lo = 0;
				let hi = node.textContent?.length ?? 0;
				while (lo < hi) {
					const mid = Math.floor((lo + hi) / 2);
					range.setStart(node, mid);
					range.setEnd(node, mid + 1);
					const r = range.getBoundingClientRect();
					if (r.bottom < y || (r.top <= y && r.right <= x)) lo = mid + 1;
					else hi = mid;
				}
				if (lo < (node.textContent?.length ?? 0)) {
					range.setStart(node, lo);
					range.setEnd(node, lo + 1);
					right = range.getBoundingClientRect().left - bounds.left;
				}
				break;
			}
		}
		foldStyle.value = bottom ? { '--fold-height': (line * bottom) + 'px', '--fold-end': right + 'px', '--fold-width': width + 'px' } : {};
	};
	// Folding changes the height of observed ancestors. Commit outside resize delivery.
	const observer = new ResizeObserver(() => {
		if (frame == null) frame = window.requestAnimationFrame(measure);
	});
	observer.observe(body);
	if (button && folded) observer.observe(button);
	cleanup(() => {
		observer.disconnect();
		if (frame != null) window.cancelAnimationFrame(frame);
	});
}, { flush: 'post' });

function revealFocusedLink(event: FocusEvent) {
	if (!collapsed.value || !bodyText.value || !(event.target instanceof HTMLElement)) return;
	const viewport = bodyText.value.parentElement;
	if (viewport && event.target.getBoundingClientRect().bottom > viewport.getBoundingClientRect().bottom - 32) collapsed.value = false;
}

function toggleBody() {
	const el = rootEl.value;
	if (!collapsed.value && el) {
		const pane = getScrollContainer(el);
		if (pane) {
			const delta = el.getBoundingClientRect().top - pane.getBoundingClientRect().top - getStickyTop(el, pane) - 8;
			if (delta < 0) pane.scrollTop += delta;
		}
	}
	collapsed.value = !collapsed.value;
}

const canPreviewReply = computed(() => !hasCw.value && !appearNote.isHidden && !appearNote.deletedAt
	&& !appearNote.hasReplyVisibleContent && !appearNote.channel?.isSensitive && !appearNote.files?.some(file => file.isSensitive));

const replyTarget = computed(() => props.showReplyTarget && appearNote.replyId && appearNote.reply && !appearNote.reply.isHidden && !appearNote.reply.deletedAt ? appearNote.reply.user : null);
const bodyNodes = computed(() => {
	const nodes = unref(parsed);
	return nodes && replyTarget.value ? withoutReplyMention(nodes, appearNote.user.host, replyTarget.value) : nodes;
});

const names = shallowRef(new Map<string, string>());
if (props.compact) {
	watch(() => !appearNote.isHidden && !appearNote.deletedAt && appearNote.text?.includes('@') ? appearNote.mentions : undefined, async (ids, _, onCleanup) => {
		let active = true;
		onCleanup(() => { active = false; });
		const accounts = new Map<string, string>();
		const missing = new Set(ids);
		for (const user of [appearNote.user, appearNote.reply?.user, $i]) {
			if (user && missing.delete(user.id) && user.name) accounts.set(accountKey(user.username, user.host), user.name);
		}
		names.value = accounts;
		if (!missing.size) return;
		const users = await Promise.all([...missing].map(lookupMention));
		if (!active) return;
		const resolved = new Map(accounts);
		for (const user of users) {
			if (user?.name) resolved.set(accountKey(user.username, user.host), user.name);
		}
		names.value = resolved;
	}, { immediate: true });
}

function commentName(username: string, domain: string) {
	return names.value.get(accountKey(username, domain)) ?? username;
}

const previewText = computed(() => {
	const text = appearNote.text ?? '';
	if (!text.includes('@')) return text;
	return mfm.toString(mfm.parse(text).map(node => {
		if (node.type !== 'mention') return node;
		const domain = node.props.host ?? appearNote.user.host ?? localHost;
		return mfm.TEXT('@' + commentName(node.props.username, domain) + (domain === localHost ? '' : '@' + domain));
	}));
});

const replyUrl = computed(() => props.locateReply && appearNote.replyId ? replyLocation(appearNote.replyId, appearNote.id) : undefined);

function openNote() {
	if (props.mock) return;
	if (props.visitorPreview) {
		void pleaseLogin({ noteId: appearNote.id, message: i18n.ts._communityLayout.signinForDiscussion });
		return;
	}
	if (props.locateReply && appearNote.replyId) {
		router.push('/notes/:noteId/:initialTab?', { params: { noteId: appearNote.replyId, initialTab: 'replies' }, query: { comment: appearNote.id } });
	} else {
		router.push('/notes/:noteId/:initialTab?', { params: { noteId: appearNote.id } });
	}
}

function onNoteClick(ev: MouseEvent) {
	const target = noteClickTarget(ev);
	if (!target || props.mock) return;
	if (target === 'page') return openNote();
	if (props.visitorPreview) return;
	ev.preventDefault();
	const path = replyUrl.value ?? '/notes/' + appearNote.id;
	if (target === 'window') {
		os.pageWindow(path);
	} else {
		window.open(path, '_blank', 'noopener');
	}
}

// Handle activation of nested links and controls by keyboard or assistive technology too.
function onPreviewClick(ev: MouseEvent) {
	if (!props.visitorPreview || ev.button !== 0 || foldButton.value?.contains(ev.target as Node)) return;
	ev.preventDefault();
	ev.stopPropagation();
	openNote();
}

// provide
provide(DI.mfmEmojiReactCallback, reactViaMfmEmoji);

// MkNote固有
const showSoftWordMutedWord = computed(() => prefer.s.showSoftWordMutedWord);

function onMockReaction(reaction: string) {
	if ($appearNote.myReaction === reaction) {
		emit('removeReaction', reaction);
		$appearNote.reactions[reaction]--;
		$appearNote.reactionCount--;
		$appearNote.myReaction = null;
	} else {
		emit('reaction', reaction);
		$appearNote.reactions[reaction] = ($appearNote.reactions[reaction] ?? 0) + 1;
		$appearNote.reactionCount++;
		$appearNote.myReaction = reaction;
	}
}

function emitUpdReaction(emoji: string, delta: number) {
	if (delta < 0) {
		emit('removeReaction', emoji);
	} else if (delta > 0) {
		emit('reaction', emoji);
	}
}

// キーボードショートカットマップ
const keymap = {
	'r': () => {
		if (renoteCollapsed.value) return;
		reply();
	},
	'e|a|plus': () => {
		if (renoteCollapsed.value) return;
		react();
	},
	'q': () => {
		if (renoteCollapsed.value) return;
		renote();
	},
	'm': () => {
		if (renoteCollapsed.value) return;
		showMenu();
	},
	'c': () => {
		if (renoteCollapsed.value) return;
		if (!prefer.s.showClipButtonInNoteFooter) return;
		clip();
	},
	'o': () => {
		if (renoteCollapsed.value) return;
		galleryEl.value?.openGallery();
	},
	'v': () => {
		if (renoteCollapsed.value) {
			renoteCollapsed.value = false;
		} else if (hasCw.value) {
			showContent.value = !showContent.value;
		} else if (isLong.value) {
			toggleBody();
		}
	},
	'esc': {
		allowRepeat: true,
		callback: () => blur(),
	},
	// Guest timelines and comment threads wrap each note. Let Tab reach its links and leave the wrapper.
	[$i ? 'up|k|shift+tab' : 'up|k']: {
		allowRepeat: true,
		callback: () => focusPrev(rootEl.value),
	},
	[$i ? 'down|j|tab' : 'down|j']: {
		allowRepeat: true,
		callback: () => focusNext(rootEl.value),
	},
} as const satisfies Keymap;
</script>

<style lang="scss" module>
@use './note-actions.scss' as actions;

.sourceLink {
	display: inline-block;
	max-width: 100%;
	vertical-align: bottom;
}

.editorialSources,
.editorialTopics {
	margin-top: 8px;
	font-size: .94em;
	line-height: 1.6;
	overflow-wrap: anywhere;
}

.root {
	position: relative;
	font-size: 1.05em;
	overflow: clip;
	contain: content;

	&:focus-visible {
		outline: none;

		&::after {
			content: "";
			pointer-events: none;
			display: block;
			position: absolute;
			z-index: 10;
			top: 0;
			left: 0;
			right: 0;
			bottom: 0;
			margin: auto;
			width: calc(100% - 8px);
			height: calc(100% - 8px);
			border: dashed 2px var(--MI_THEME-focus);
			border-radius: var(--MI-radius);
			box-sizing: border-box;
		}
	}

	.footer {
		position: relative;
		z-index: 1;
	}

	&:hover > .article:not(.visitorPreview) > .main > .footer > .footerButton:not(.liked, .reacted, .saved) {
		color: var(--MI_THEME-fg);
	}

	@media (hover: hover) and (pointer: fine) {
		&.showActionsOnlyHover {
			.footer {
				visibility: hidden;
				width: min(94%, 380px);
				position: absolute;
				top: 12px;
				right: 12px;
				padding: 0 4px;
				margin-bottom: 0 !important;
				background: var(--MI_THEME-popup);
				border-radius: 8px;
				box-shadow: 0px 4px 32px var(--MI_THEME-shadow);
			}

			.footerButton {
				font-size: 90%;

				&:not(:last-child) {
					margin-right: 0;
				}
			}
		}

		&.showActionsOnlyHover:is(:hover, :focus-within) {
			.footer {
				visibility: visible;
			}
		}
	}
}

.skipRender {
	// TODO: これが有効だとTransitionGroupでnoteを追加するときに一瞬がくっとなってしまうのをどうにかしたい
	// Transitionが完了するのを待ってからskipRenderを付与すれば解決しそうだけどパフォーマンス的な影響が不明
	content-visibility: auto;
	contain-intrinsic-size: auto 0px auto 150px;
}

.tip {
	display: flex;
	align-items: center;
	padding: 16px 32px 8px 32px;
	line-height: 24px;
	font-size: 90%;
	white-space: pre;
	color: var(--MI_THEME-warn);
}

.tip + .article {
	padding-top: 8px;
}

.replyTo {
	opacity: 0.7;
	padding-bottom: 0;
}

.renote {
	position: relative;
	display: flex;
	align-items: center;
	padding: 10px 22px 0;
	font-size: .88em;
	line-height: 1.4;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));

	> .colorBar {
		height: calc(100% - 6px);
	}
}

.renoteIcon {
	flex: none;
	width: 36px;
	margin-inline-end: 10px;
	text-align: end;
	font-size: 1.3em;
	color: var(--MI_THEME-renote);
}

.renoteText {
	min-width: 0;
	overflow: hidden;
	white-space: nowrap;
	display: flex;
	align-items: baseline;
	gap: .3em;
}

.renoteUserName {
	overflow: hidden;
	text-overflow: ellipsis;
	font-weight: bold;
}

.renoteInfo {
	display: flex;
	align-items: center;
	flex: none;
	margin-inline-start: auto;
	font-size: 0.9em;
}

.renoteTime {
	display: inline-flex;
	align-items: center;
	min-height: 36px;
	padding-inline: 8px;
	border-radius: 18px;
	color: inherit;
	&:hover, &:focus-visible {
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
	}
}

.renoteMenu {
	margin-right: 4px;
}

.collapsedRenoteTarget {
	display: flex;
	align-items: center;
	line-height: 28px;
	white-space: pre;
	padding: 0 32px 18px;
}

.collapsedRenoteTargetAvatar {
	flex-shrink: 0;
	display: inline-block;
	width: 28px;
	height: 28px;
	margin: 0 8px 0 0;
}

.collapsedRenoteTargetText {
	overflow: hidden;
	flex-shrink: 1;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 90%;
	opacity: 0.7;
	cursor: pointer;

	&:hover {
		text-decoration: underline;
	}
}

.article {
	position: relative;
	display: flex;
	padding: 20px 24px 12px;
	cursor: pointer;
}

.visitPost {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	cursor: pointer;

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
		outline-offset: -3px;
	}
}

.visitor {
	> :not(.visitPost), .article * {
		pointer-events: none;
	}

	.article :is(a, button, [tabindex]):not(.fold) {
		interactivity: inert;
	}

	.article .fold {
		pointer-events: auto;
		cursor: pointer;

		&::before {
			pointer-events: none;
		}
	}

	@media (hover: hover) and (pointer: fine) {
		&:hover {
			background-color: color-mix(in srgb, var(--MI_THEME-accent) 4%, var(--MI_THEME-panel));
		}
	}
}

.colorBar {
	position: absolute;
	top: 8px;
	left: 8px;
	width: 5px;
	height: calc(100% - 16px);
	border-radius: 999px;
	pointer-events: none;
}

.avatar {
	flex-shrink: 0;
	display: block !important;
	margin: 0 14px 0 0;
	width: 48px;
	height: 48px;

	&.useSticky {
		position: sticky !important;
		top: calc(22px + var(--MI-stickyTop, 0px));
	}
}

.main {
	flex: 1;
	min-width: 0;
}

.cw {
	cursor: default;
	display: block;
	margin: 0;
	padding: 0;
	overflow-wrap: break-word;
}

.fold {
	display: block;
	color: var(--MI_THEME-accent);
	font-size: inherit;
	line-height: inherit;
	min-height: 32px;
	font-weight: 500;
	text-decoration: none;
	background: transparent;
}

.folded {
	position: relative;
	container-type: inline-size;
	overflow-x: clip;

	.fold {
		position: absolute;
		inset-inline-start: 0;
		bottom: 0;
		min-height: 1lh;
		width: max-content;
		padding-inline-start: .4em;
		cursor: pointer;
		translate: clamp(0px, var(--fold-end, 100cqi), calc(100cqi - 100%));

		&::after {
			content: '';
			position: absolute;
			inset: 0 0 -8px;
		}

		&:dir(rtl) { translate: calc(100% - 100cqi); }
	}
}

.contentCollapsed {
	// Clip only the last line so the transparent control follows every card state.
	--cut: min(var(--fold-end, 100%), calc(100% - var(--fold-width, 5em)));
	--last: calc(100% - 1lh);
	clip-path: polygon(0 0, 100% 0, 100% var(--last), var(--cut) var(--last), var(--cut) 100%, 0 100%);
	&:dir(rtl) {
		clip-path: polygon(0 0, 100% 0, 100% 100%, var(--fold-width, 5em) 100%, var(--fold-width, 5em) var(--last), 0 var(--last));
	}
	max-height: var(--fold-height, 8lh);
	overflow: clip;
}

.text {
	font-size: 1.143rem;
	line-height: 1.625;

	.compact & {
		font-size: 1rem;
		line-height: 1.6;
	}

	a {
		text-decoration: underline;
		text-underline-offset: .15em;
	}

	overflow-wrap: anywhere;
	cursor: text;
}

.replyIcon {
	color: var(--MI_THEME-accent);
	margin-right: 0.5em;
}

.translation {
	border: solid 0.5px var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	padding: 12px;
	margin-top: 8px;
}

.urlPreview {
	margin-top: 8px;
}

.poll {
	font-size: 80%;
}

.quote {
	margin: 10px 0 4px;
	min-width: 0;
}

.channel {
	opacity: 0.7;
	font-size: 80%;
}

.footer {
	margin-bottom: -8px;
}

@include actions.note-actions;

@container (max-width: 580px) {
	.root {
		font-size: 0.95em;
	}

	.renote {
		padding: 12px 26px 0 26px;
	}

	.article {
		padding: 18px 20px 12px;
	}

	.avatar {
		width: 48px;
		height: 48px;
	}
}

@container (max-width: 500px) {
	.root {
		font-size: 1em;
	}

	.renote {
		padding: 10px 22px 0 22px;
	}

	.article {
		padding: 16px 18px;
	}

	.footer {
		margin-bottom: -8px;
	}
}

@container (max-width: 500px) {
	.article {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
	}

	.avatar.useSticky {
		position: relative !important;
		top: auto;
	}

	.main {
		display: contents;

		> * {
			grid-column: 1 / -1;
			min-width: 0;
		}

		> .cardHeader {
			grid-column: 2;
			align-self: center;
		}
	}

	.article > .avatar, .main > .cardHeader {
		margin-bottom: 8px;
	}
}

@container (max-width: 480px) {
	.renote {
		padding: 8px 16px 0 16px;
	}

	.tip {
		padding: 8px 16px 0 16px;
	}

	.collapsedRenoteTarget {
		padding: 0 16px 9px;
		margin-top: 4px;
	}

	.article {
		padding: 14px 16px;
	}
}

@container (max-width: 450px) {
	.avatar {
		margin: 0 10px 0 0;
		width: 46px;
		height: 46px;
	}
}

@container (max-width: 350px) {

	.colorBar {
		top: 6px;
		left: 6px;
		width: 4px;
		height: calc(100% - 12px);
	}
}

@container (max-width: 300px) {
	.avatar {
		width: 44px;
		height: 44px;
	}

}

.inlineTarget {
	display: inline-block;
	vertical-align: bottom;
	max-width: 100%;
	color: var(--MI_THEME-accent);
	font-size: .94em;
	&:hover { text-decoration: underline; }
}

.replyTarget {
	display: block;
	flex-shrink: 0;
	max-width: 50%;
	font-size: 0.9em;
	min-width: 0;
	margin-inline-end: 6px;
}

.media {
	margin-top: 8px;
}

.reactions {
	margin-top: 6px;
}

.preview {
	--note-name-weight: 600;
	--MI_THEME-buttonBg: var(--MI_THEME-bg);
	--note-account-size: .86em;
	font-size: 1rem;

	.article {
		display: flex;
		padding: 22px 22px 12px;
	}

	.avatar {
		width: 44px;
		height: 44px;
		margin: 0 14px 0 0;
	}

	.main {
		display: block;
	}

	.main > .cardHeader {
		color: var(--MI_THEME-communityHeading, var(--MI_THEME-fg));
		line-height: 22px;
		margin: 0 0 6px;
	}

	.text {
		font-size: 1.07rem;
		line-height: 1.65;
		margin-top: 3px;
		color: color-mix(in srgb, var(--MI_THEME-fg) 86%, var(--MI_THEME-panel));

		a:not(:hover, :focus-visible) {
			text-decoration: none;
		}

		a[href^="/tags/"] {
			font-weight: 500;
			overflow-wrap: anywhere;
			margin-inline-end: .18em;
			display: inline-block;
			max-width: 100%;
			vertical-align: bottom;
		}
	}

	.media {
		margin-top: 17px;
	}

	.reactions {
		margin-top: 12px;
		gap: 6px;

		&.standard > button:not(.addReaction) {
			height: 32px;
			background: var(--chip-background, var(--MI_THEME-buttonBg));
			border-radius: 8px;
			font-size: 1.2rem;

			> span {
				line-height: 32px;
			}

			&:hover {
				background: var(--MI_THEME-buttonHoverBg);
			}
		}
	}

	.footer {
		margin: 4px -6px 0;
		justify-content: space-between;
	}

	.footerButton {
		flex: 0 1 auto;
		padding-inline: 6px;
		text-decoration: none;
		font-size: 1.14rem;

		&:not(.liked, .reacted, .saved) {
			color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		}
	}

	.footerButton .actionLabel {
		display: none;
	}

	@container (max-width: 500px) {
		.article {
			padding: 15px 13px 5px;
		}

		.avatar {
			width: 39px;
			height: 39px;
			margin-right: 10px;
		}

		.text, .footerButton {
			font-size: 1rem;
		}

		.media, .reactions {
			margin-top: 8px;
		}

		.footer {
			margin-top: 0;
		}
	}
}

.previewMenu {
	flex: none;
	display: inline-grid;
	place-items: center;
	width: 34px;
	height: 34px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: 18px;
}

.previewMenu {
	align-self: center;
	margin: -6px -7px -6px 6px;

	@media (pointer: coarse), (max-width: 600px) {
		width: 44px;
		height: 44px;
		margin: -11px -12px -11px 1px;
	}
}

.miniReply {
	display: block;
	width: 100%;
	margin-top: 10px;
	padding: 11px 14px;
	border-radius: 10px;
	text-align: start;
	background: var(--MI_THEME-bg);
	line-height: 1.55;

	> span {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		overflow: hidden;
		overflow-wrap: anywhere;
	}

	b { margin-inline-end: 6px; }
	small { margin-inline-end: 12px; color: var(--MI_THEME-accent); }
	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}

.root.compact {
	.article {
		display: flex;
		padding: var(--comment-padding, 12px var(--inset, 16px));
	}
	.avatar {
		width: var(--comment-avatar, 36px);
		height: var(--comment-avatar, 36px);
		margin-inline-end: var(--comment-gap, 12px);
	}
	.main {
		display: block;
		container-type: inline-size;
		overflow-x: clip;
	}
	.main > .cardHeader { margin-bottom: 4px; }

	@container (max-width: 330px) {
		.cardHeader:has(.replyTarget) {
			flex-wrap: wrap;
			> :first-child { flex: 1 1 0; min-width: 0; }
		}
		.replyTarget {
			order: 1;
			flex-basis: 100%;
			max-width: 100%;
			margin: 4px 0 0;
			text-align: start;
		}
	}

	.footer {
		margin-block: 0 -8px;
		max-width: 220px;
		margin-inline-start: -8px;
		font-size: .94em;
	}

	.footerButton {
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		> i { font-size: 1.15rem; }
		&.liked { color: var(--MI_THEME-love); }
		&.reacted { color: var(--MI_THEME-accent); }
	}

	.footerButton:has(.footerButtonCount) {
		flex-direction: row;
		gap: 3px;
		padding-inline: 0;
	}

	@container (max-width: 200px) {
		.footer { margin-inline-start: calc(-1 * (var(--comment-avatar, 36px) + var(--comment-gap, 12px))); }
	}
}

.muted {
	padding: 8px;
	text-align: center;
	opacity: 0.7;
}

.reactionOmitted {
	display: inline-block;
	margin-left: 8px;
	opacity: .8;
	font-size: 95%;
}

.archive {
	font-size: 0.82em;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	align-self: center;
}

.deleted {
	padding: 14px;
	font-size: 0.9em;
	line-height: 1.6;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	background: var(--MI_THEME-bg);
	border-radius: 10px;
}
.discussion {
	display: flex;
	align-items: center;
	gap: 4px;
	grid-column: 1 / -1;
	min-height: 44px;
	width: fit-content;
	color: var(--MI_THEME-accent);
	font-size: .92em;
}

.homeCard {
	@media (min-width: 1680px) {
		.text {
			max-width: 44em;
		}
	}

	--note-account-size: .93rem;
	--chip-height: 30px;
	--chip-font: 17px;
	--chip-count: 13px;

	.article {
		padding: 22px 22px 12px;
	}

	.avatar {
		margin-right: 15px;
	}

	.main > .cardHeader {
		font-size: 1.07rem;
		line-height: 24px;
	}

	.text {
		margin-top: 1px;
		line-height: 1.7;
		color: var(--home-ink);
	}

	.media {
		margin-top: 13.5px;
	}

	.reactions {
		margin-top: 13px;
	}

	.reactions.standard > button:not(.addReaction) {
		height: var(--chip-height);
		border-radius: 7px;
		padding-inline: 9px;
		font-size: var(--chip-font);

		> span {
			line-height: var(--chip-height);
			font-size: var(--chip-count);
		}
	}

	.footer {
		margin-inline: -2px;
	}

	.footerButton {
		gap: 7px;
		font-size: 1.1rem;
	}

	.footerButtonCount {
		font-size: 1rem;
	}

	&.showActionsOnlyHover .footer {
		right: 54px;
		width: min(calc(100% - 80px), 380px);
	}

	@media (max-width: 600px) {
		--note-account-size: .86rem;
		--chip-height: 27px;
		--chip-font: 15px;
		--chip-count: 12px;

		.article {
			padding: 16px 16px 6px;
		}

		.avatar {
			width: 39px;
			height: 39px;
			margin-right: 10px;
		}

		.main > .cardHeader {
			font-size: 1rem;
			line-height: 22px;
		}

		.text {
			line-height: 1.62;
		}

		.media, .reactions {
			margin-top: 10px;
		}

		.reactions {
			gap: 5px;
		}

		.reactions.standard > button:not(.addReaction) {
			padding-inline: 6px;
		}

		.footer {
			margin: 2px -5px 0 2px;
		}

		.footerButton {
			gap: 4px;
			font-size: 1rem;
		}

		.footerButtonCount {
			font-size: .86rem;
		}
	}
}

.root .renote + .article {
	padding-top: 4px;
}

.homeCard.channelCard {
	.article { display: block; }
	.avatar { float: left; }
	.main > .cardHeader { min-height: 44px; }
	.main > .cardHeader + div { clear: both; }

	@media (max-width: 600px) {
		.main > .cardHeader { min-height: 39px; }
	}
}
.fresh {
	flex: none;
	font-size: .8em;
	color: var(--MI_THEME-accent);
	padding-inline-end: 6px;
}

.newReplies {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-top: 8px;
	padding: 10px 12px;
	font-size: .92em;
	border-radius: 10px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	i:last-child { margin-inline-start: auto; }
}

.interactionLabel {
	flex: none;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: .88em;
	margin-inline-end: .5em;
}
</style>
