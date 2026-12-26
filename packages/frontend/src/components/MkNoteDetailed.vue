<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkContentHidden v-if="hidden && !isDeleted && !hideByPlugin" :rule="hidden" @reveal="reveal"/>
<div
	v-else-if="!muted && !hideByPlugin && !isDeleted"
	ref="rootEl"
	v-hotkey="keymap"
	:class="[$style.root, { [$style.reading]: standalone }]"
	tabindex="0"
>
	<div v-if="appearNote.reply && appearNote.reply.replyId">
		<div v-if="!conversationLoaded" style="padding: 16px">
			<MkButton style="margin: 0 auto;" primary rounded @click="loadConversation">{{ i18n.ts.loadConversation }}</MkButton>
		</div>
		<MkNoteSub v-for="note in conversation" :key="note.id" :class="$style.replyToMore" :note="note"/>
	</div>
	<div v-if="appearNote.replyId && appearNote.reply && !appearNote.reply.isHidden && !appearNote.reply.deletedAt" :class="$style.context">
		<span><i class="ti ti-arrow-back-up" aria-hidden="true"></i> {{ i18n.ts._communityContent.replyContext }}</span>
		<MkA class="_link" :to="replyLocation(appearNote.replyId, appearNote.id)">{{ i18n.ts._communityContent.viewParent }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	</div>
	<MkNoteSub v-if="appearNote.replyId" :note="appearNote?.reply ?? null" :class="$style.replyTo"/>
	<div v-if="isRenote" :class="$style.renote">
		<i class="ti ti-repeat" :class="$style.renoteIcon" aria-hidden="true"></i>
		<span :class="$style.renoteText">
			<I18n :src="i18n.ts.renotedBy" tag="span">
				<template #user>
					<MkA v-user-preview="note.userId" :class="$style.renoteName" :to="userPage(note.user)">
						<MkUserName :user="note.user"/>
					</MkA>
				</template>
			</I18n>
		</span>
		<div :class="$style.renoteInfo">
			<button ref="renoteTime" class="_button" :class="$style.renoteTime" :aria-label="i18n.ts.renoteDetails" @click.stop="showRenoteMenu()">
				<i v-if="isMyRenote" class="ti ti-dots" style="margin-right: 4px;"></i>
				<MkTime :time="note.createdAt" mode="post"/>
			</button>
			<span v-if="note.visibility !== 'public'" style="margin-left: 0.5em;" :title="audienceLabel(note.privateAudience ?? note.visibility)">
				<i class="ti" :class="audienceIcon[note.privateAudience ?? note.visibility]" :aria-label="audienceLabel(note.privateAudience ?? note.visibility)"></i>
			</span>
			<span v-if="!note.privateAudience && note.localOnly && instance.federation !== 'none'" style="margin-left: 0.5em;" :title="i18n.ts._visibility['disableFederation']"><i class="ti ti-rocket-off"></i></span>
		</div>
	</div>
	<div v-if="appearNote.deletedAt || appearNote.isHidden || (isRenote && note.renote == null)" :class="$style.deleted">
		<i class="ti ti-info-circle" aria-hidden="true"></i> {{ missingNoteLabel(appearNote) }}
	</div>
	<template v-else>
		<article :class="$style.note" @contextmenu.stop="onContextmenu">
			<header :class="$style.noteHeader">
				<MkAvatar :class="$style.noteHeaderAvatar" :user="appearNote.user" indicator link preview/>
				<div :class="$style.noteHeaderBody">
					<div>
						<MkA v-user-preview="appearNote.user.id" :class="$style.noteHeaderName" :to="userPage(appearNote.user)">
							<MkUserName :nowrap="false" :user="appearNote.user"/>
						</MkA>
						<span v-if="appearNote.user.isBot" :class="$style.isBot">bot</span>
						<div :class="$style.noteHeaderInfo">
							<span v-if="appearNote.visibility !== 'public'" style="margin-left: 0.5em;" :title="audienceLabel(appearNote.privateAudience ?? appearNote.visibility)">
								<i class="ti" :class="audienceIcon[appearNote.privateAudience ?? appearNote.visibility]" :aria-label="audienceLabel(appearNote.privateAudience ?? appearNote.visibility)"></i>
							</span>
							<span v-if="!appearNote.privateAudience && appearNote.localOnly && instance.federation !== 'none'" style="margin-left: 0.5em;" :title="i18n.ts._visibility['disableFederation']"><i class="ti ti-rocket-off"></i></span>
						</div>
					</div>
					<div :class="$style.noteHeaderAccount">
						<div :class="$style.noteHeaderUsername">
							<MkAcct :user="appearNote.user"/>
						</div>
					</div>
					<MkInstanceTicker v-if="showTicker" :host="appearNote.user.host" :instance="appearNote.user.instance"/>
				</div>
				<button v-if="standalone" ref="menuButton" class="_button" :class="$style.menu" :aria-label="i18n.ts.more" @click.stop="showMenu()">
					<i class="ti ti-dots"></i>
				</button>
			</header>
			<div :class="$style.noteContent" data-note-body :data-visitor-note-body="visitorPage ? note.id : undefined" :tabindex="visitorPage ? -1 : undefined">
				<div v-if="hasCw" :class="$style.cw">
					<span v-if="episodeWarning">{{ i18n.ts._watchlist.ahead }} </span>
					<Mfm
						v-else-if="appearNote.cw != ''"
						:text="appearNote.cw ?? ''"
						:author="appearNote.user"
						:nyaize="'respect'"
						:enableEmojiMenu="true"
						:enableEmojiMenuReaction="true"
					/>
					<MkCwButton v-model="showContent" :text="appearNote.text" :renote="appearNote.renote" :files="appearNote.files" :poll="appearNote.poll"/>
				</div>
				<div v-show="!hasCw || showContent" data-preview-scope data-reading-body>
					<span v-if="appearNote.isHidden" style="opacity: 0.5">({{ i18n.ts.private }})</span>
					<MkA v-if="appearNote.replyId && appearNote.reply && !appearNote.reply.isHidden && !appearNote.reply.deletedAt" :class="$style.noteReplyTarget" :to="`/notes/${appearNote.replyId}`"><i class="ti ti-arrow-back-up"></i></MkA>
					<Mfm
						v-if="appearNote.text && parsed?.length"
						:parsedNodes="parsed"
						:text="appearNote.text"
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
							<Mfm :text="translation.text" :author="appearNote.user" :nyaize="'respect'" :emojiUrls="appearNote.emojis" class="_selectable"/>
						</div>
					</div>
					<div v-if="editorialLinks.length && (!hasCw || showContent)" :class="$style.editorialSources" class="_selectable">
						<div v-for="source in editorialLinks" :key="source.url">{{ source.label }}：<MkLink :url="source.url" :class="$style.sourceLink">{{ source.host }}</MkLink></div>
					</div>
					<div v-if="(editorialTopics.length || workSearch) && (!hasCw || showContent)" :class="$style.editorialTopics">
						<Mfm v-if="editorialTopics.length" :text="appearNote.text ?? ''" :parsedNodes="editorialTopics" :author="appearNote.user"/>
						<MkA v-if="workSearch" class="_link" :class="$style.workSearch" :to="workSearch">
							<i class="ti ti-search" aria-hidden="true"></i> {{ i18n.ts._communityGuide.findWork }}
						</MkA>
					</div>
					<div v-if="(!hasCw || showContent) && appearNote.files && appearNote.files.length > 0">
						<MkMediaList ref="galleryEl" :prioritizeCover="standalone" :class="$style.gallery" :mediaList="appearNote.files" :user="appearNote.user"/>
					</div>
					<MkPoll
						v-if="appearNote.poll"
						:readOnly="archived || appearNote.canFederate"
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
							<MkWorkCard v-if="path" :path="path" :data-preview-url="link" @available="previewReady(link, $event)"/>
							<MkUrlPreview v-else :url="link" :leadImage="leadImage" compact detail style="margin-top: 8px;"/>
						</template>
					</div>
					<MkWorkCard v-if="relatedWork && publicNews" :key="relatedWork.id" :path="'/works/' + relatedWork.id" :match="relatedWork"/>
					<div v-if="appearNote.renoteId && (!hasCw || showContent)" :class="$style.quote"><MkNoteSimple :key="appearNote.renoteId" :note="appearNote.renote ?? null" quote/></div>
				</div>
				<span v-if="appearNote.channel && !inChannel" :class="$style.channel"><i class="ti ti-device-tv"></i> {{ appearNote.channel.name }}</span>
			</div>
			<footer>
				<div :class="$style.noteFooterInfo">
					<MkA :to="notePage(appearNote)">
						<MkTime :time="appearNote.createdAt" mode="postDetail"/>
					</MkA>
					<span v-if="appearNoteIsEdited" :class="$style.noteFooterEdited">· {{ i18n.ts.edited }}</span>
				</div>
				<MkReactionsViewer
					v-if="!archived && appearNote.reactionAcceptance !== 'likeOnly' && Object.keys(extraReactions).length > 0"
					:class="[$style.chips, { [$style.standard]: prefer.s.reactionsDisplaySize === 'medium' }]"
					:reactions="extraReactions"
					:reactionEmojis="$appearNote.reactionEmojis"
					:myReaction="$appearNote.myReaction"
					:noteId="appearNote.id"
				>
					<template v-if="standalone" #add>
						<button class="_button" :class="$style.addReaction" :aria-label="i18n.ts.reaction" @click="react()"><i class="ti ti-mood-plus" aria-hidden="true"></i></button>
					</template>
				</MkReactionsViewer>

				<div :class="$style.footer">
					<span v-if="archived" :class="$style.archive">{{ i18n.ts._communityViewing.archive }} · {{ i18n.ts._communityViewing.readOnly }}</span>
					<button v-if="!archived" class="_button" :class="$style.footerButton" :aria-label="i18n.ts._community.comment" @click="reply()">
						<i class="ti ti-message-circle"></i><span :class="$style.actionLabel">{{ i18n.ts._community.comment }}</span>
						<p v-if="!standalone && commentCount > 0" :class="$style.footerButtonCount">{{ commentCount > 999 ? '999+' : number(commentCount) }}</p>
					</button>
					<button
						v-if="!archived && canRenote"
						ref="renoteButton"
						class="_button"
						:class="$style.footerButton"
						:aria-label="i18n.ts._community.reposts" @click="renote()"
					>
						<i class="ti ti-repeat"></i><span :class="$style.actionLabel">{{ i18n.ts._community.reposts }}</span>
						<p v-if="!standalone && repostCount > 0" :class="$style.footerButtonCount">{{ repostCount > 999 ? '999+' : number(repostCount) }}</p>
					</button>
					<button
						v-if="!archived"
						ref="likeButton" class="_button" :class="[$style.footerButton, { [$style.liked]: liked, [$style.reacted]: selectedEmoji }]"
						:aria-label="reactionLabel" :title="reactionLabel" :aria-pressed="!!$appearNote.myReaction" :disabled="likePending"
						@pointerdown="startHold" @pointermove="moveHold" @pointerup="cancelHold" @pointercancel="cancelHold" @pointerleave="cancelHold"
						@touchend="endTouch" @contextmenu.stop.prevent @click="clickLike($event)"
					>
						<template v-if="selectedEmoji">
							<MkReactionIcon :class="$style.currentEmoji" :reaction="selectedEmoji"/>
							<span :class="$style.actionLabel">{{ i18n.ts._communityContent.changeReaction }}</span>
						</template>
						<template v-else>
							<i aria-hidden="true" class="ti" :class="liked ? 'ti-heart-filled' : 'ti-heart'"></i>
							<span :class="$style.actionLabel">{{ i18n.ts._community.like }}</span>
							<span v-if="likeCount > 0 && (!standalone || likeCount !== $appearNote.reactionCount)" :class="$style.footerButtonCount">{{ likeCount > 999 ? '999+' : number(likeCount) }}</span>
						</template>
					</button>
					<button
						v-if="$i"
						ref="bookmark" v-observe-favorite="appearNote.id" :class="[$style.footerButton, { [$style.saved]: saved }]" class="_button" type="button"
						:aria-label="saved == null ? i18n.ts._communityContent.favoriteUnknown : saved ? i18n.ts.unfavorite : i18n.ts._community.savePrivate" :aria-pressed="saved"
						:disabled="saving" :title="i18n.ts._communityContent.collectionHint" aria-keyshortcuts="Alt+ArrowDown"
						@pointerdown="startHold($event, true)" @pointermove="moveHold" @pointerup="cancelHold" @pointercancel="cancelHold" @pointerleave="cancelHold"
						@touchend="endTouch" @contextmenu.stop.prevent="bookmarkMenu" @keydown.alt.down.stop.prevent="clip()"
						@click.stop="clickBookmark($event, saveNote)"
					>
						<MkFavoriteIcon :saved="saved"/>
					</button>
					<button v-if="$i && prefer.s.showClipButtonInNoteFooter" ref="clipButton" class="_button" :class="[$style.footerButton, $style.clipShortcut]" :aria-label="i18n.ts.clip" @click.stop="clip()">
						<i class="ti ti-folder-heart"></i>
					</button>
					<button v-if="!standalone" ref="menuButton" class="_button" :class="$style.footerButton" :aria-label="i18n.ts.more" @click.stop="showMenu()">
						<i class="ti ti-dots"></i>
					</button>
				</div>
			</footer>
		</article>
		<p v-if="hasCw && !showContent && appearNote.tags?.some(tag => parseEpisode(tag))" class="_margin">{{ i18n.ts._communityEvent.episodeGuard }}</p>
		<template v-else>
			<div ref="interactionBar" :class="$style.tabs">
				<button class="_button" :aria-pressed="tab === 'replies'" :class="[$style.tab, { [$style.tabActive]: tab === 'replies' }]" @click="tab = 'replies'"><i class="ti ti-message-circle" aria-hidden="true"></i> {{ standalone ? i18n.ts._community.comment : i18n.ts._communityContent.allComments }}<span v-if="commentCount > 0" :class="$style.tabCount">{{ number(commentCount) }}</span></button>
				<button class="_button" :aria-pressed="tab === 'renotes'" :class="[$style.tab, { [$style.tabActive]: tab === 'renotes' }]" @click="tab = 'renotes'"><i class="ti ti-repeat"></i> {{ standalone ? i18n.ts._community.reposts : i18n.ts._communityContent.repostList }}<span v-if="repostCount > 0" :class="$style.tabCount">{{ number(repostCount) }}</span></button>
				<button class="_button" :aria-pressed="tab === 'reactions'" :class="[$style.tab, { [$style.tabActive]: tab === 'reactions' }]" @click="tab = 'reactions'"><i class="ti ti-icons"></i> {{ i18n.ts._community.likes }}<span v-if="$appearNote.reactionCount > 0" :class="$style.tabCount">{{ number($appearNote.reactionCount) }}</span></button>
				<div v-if="tab === 'replies' && showFilters" :class="$style.commentFilters">
					<label :class="$style.sort">
						<select v-model="commentOrder" :aria-label="i18n.ts.sort" @keydown.stop>
							<option v-for="order in commentOrders" :key="order" :value="order">{{ order === 'hot' ? i18n.ts._communityContent.hot : i18n.ts._community[order] }}</option>
						</select>
						<i class="ti ti-chevron-down" aria-hidden="true"></i>
					</label>
					<button class="_button" :aria-pressed="authorOnly" @click="authorOnly = !authorOnly"><i class="ti ti-user" aria-hidden="true"></i> {{ i18n.ts._community.authorOnly }}</button>
				</div>
			</div>
			<div>
				<div v-if="tab === 'replies'">
					<small v-if="commentOrder === 'hot'" :class="$style.hotHint">{{ i18n.ts._communityContent.hotHint }}</small>
					<section v-if="commentId && !authorOnly" ref="targetEl" :class="$style.located" :aria-label="i18n.ts._communityContent.locatedReply">
						<div :class="$style.context">
							<strong>{{ i18n.ts._communityContent.locatedReply }}</strong>
							<MkA v-if="located" class="_link" :to="resumeReplyId ? '/notes/' + resumeReplyId : notePage(located)">{{ i18n.ts._communityContent.viewComment }}</MkA>
						</div>
						<MkError v-if="targetError" @retry="loadTarget()"/>
						<MkLoading v-else-if="located === undefined"/>
						<MkCommentThread v-else-if="located" :key="located.id + ':' + commentOrder" :note="located" :resumeReplyId="resumeReplyId" :postAuthorId="appearNote.userId" :popular="commentOrder === 'hot'" :oldestFirst="commentOrder === 'oldest'"/>
						<div v-else :class="$style.context">{{ i18n.ts._communityContent.replyMissing }}</div>
					</section>
					<MkCommentThread v-if="authorOnly" :key="commentOrder" :excludedId="located === null ? commentId : undefined" :resumeReplyId="resumeReplyId" :popular="commentOrder === 'hot'" :note="appearNote" :postAuthorId="appearNote.userId" :oldestFirst="commentOrder === 'oldest'" authorOnly/>
					<MkPagination v-else-if="loadComments" :key="commentOrder" :paginator="repliesPaginator" :forceDisableInfiniteScroll="true">
						<template #empty>
							<span v-if="commentId" hidden></span>
							<div v-else-if="archived" :class="$style.deleted">{{ i18n.ts._communityViewing.archivedEmpty }}</div>
							<div v-else :class="$style.startDiscussion">
								<button type="button" class="_button" @click="reply()"><i class="ti ti-message-circle" aria-hidden="true"></i> {{ i18n.ts._communityContent.firstComment }}</button>
								<MkA v-if="relatedTopic" class="_link" :to="'/tags/' + encodeURIComponent(relatedTopic)">#{{ relatedTopic }} · {{ i18n.ts._communityContent.discussion }}</MkA>
							</div>
						</template>
						<template #default="{ items }">
							<MkCommentThread v-for="(comment, index) in orderComments(otherComments(items, commentId), commentOrder === 'hot')" :key="comment.id" :preview="index === 0 && !commentId" :popular="commentOrder === 'hot'" :note="comment" :postAuthorId="appearNote.userId" :oldestFirst="commentOrder === 'oldest'"/>
						</template>
					</MkPagination>
					<div v-if="!standalone && !archived" :class="$style.quickComment">
						<button class="_button" @click="reply()"><i class="ti ti-pencil" aria-hidden="true"></i> {{ i18n.ts._community.writeComment }}</button>
					</div>
				</div>
				<div v-else-if="tab === 'renotes'" :class="$style.tab_renotes">
					<MkPagination :paginator="renotesPaginator" :pullToRefresh="false" :forceDisableInfiniteScroll="true">
						<template #default="{ items }">
							<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(min(270px, 100%), 1fr)); grid-gap: 12px;">
								<MkA v-for="item in items" :key="item.id" :to="userPage(item.user)">
									<MkUserCardMini :user="item.user" :withChart="false">
										<template #trailing>
											<MkTime :class="$style.repostTime" :time="item.createdAt" mode="post"/>
										</template>
									</MkUserCardMini>
								</MkA>
							</div>
						</template>
					</MkPagination>
				</div>
				<div v-else-if="tab === 'reactions'" :class="$style.tab_reactions">
					<div v-if="reactionTypes.length > 1" :class="$style.reactionTabs">
						<button class="_button" :class="$style.reactionTab" :aria-pressed="reactionTabType === null" @click="reactionTabType = null">{{ i18n.ts.all }}</button>
						<button v-for="reaction in reactionTypes" :key="reaction" :class="$style.reactionTab" :aria-pressed="reactionTabType === reaction" class="_button" @click="reactionTabType = reaction">
							<MkReactionIcon :reaction="reaction"/>
							<span style="margin-left: 4px;">{{ $appearNote.reactions[reaction] }}</span>
						</button>
					</div>
					<MkPagination v-if="reactionTypes.length" :key="reactionTabType ?? 'all'" :paginator="reactionsPaginator" :pullToRefresh="false" :forceDisableInfiniteScroll="true">
						<template #default="{ items }">
							<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(min(270px, 100%), 1fr)); grid-gap: 12px;">
								<MkA v-for="item in items" :key="item.id" :to="userPage(item.user)">
									<MkUserCardMini :user="item.user" :withChart="false">
										<template #trailing><MkReactionIcon :reaction="item.type"/></template>
									</MkUserCardMini>
								</MkA>
							</div>
						</template>
					</MkPagination>
					<MkResult v-else type="empty" emptyIcon="ti-heart"/>
				</div>
			</div>
		</template>
	</template>
</div>
<div v-else-if="isDeleted && !hideByPlugin" :class="$style.deleted" role="status">{{ i18n.ts.deletedNote }}</div>
<div v-else-if="muted" class="_panel" :class="$style.muted" @click="muted = false">
	<I18n :src="i18n.ts.userSaysSomething" tag="small">
		<template #name>
			<MkA v-user-preview="appearNote.userId" :to="userPage(appearNote.user)">
				<MkUserName :user="appearNote.user"/>
			</MkA>
		</template>
	</I18n>
</div>
</template>

<script lang="ts" setup>
import { useEpisodeWarning } from '@/composables/use-watchlist.js';
import { inject, provide, ref, useTemplateRef, markRaw, computed, watch, onActivated, onDeactivated, onBeforeUnmount } from 'vue';
import * as Misskey from 'misskey-js';
import { useNote } from '@/composables/use-note.js';
import { prefer } from '@/preferences.js';
import { useStream } from '@/stream.js';
import { useGlobalEvent } from '@/events.js';
import MkContentHidden from '@/components/MkContentHidden.vue';
import { useTemporaryHide } from '@/utility/temporary-hide.js';
import { instance } from '@/instance.js';
import { missingNoteLabel } from '@/utility/archived-content.js';
import { audienceLabel, audienceIcon } from '@/utility/audience-label.js';
import { i18n } from '@/i18n.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { userPage } from '@@/js/user.js';
import { notePage } from '@@/js/note.js';
import { Paginator } from '@/utility/paginator.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import number from '@/filters/number.js';
import { $i } from '@/i.js';
import MkFavoriteIcon from '@/components/MkFavoriteIcon.vue';
import { useNoteFavorite, vObserveFavorite } from '@/composables/use-note-favorite.js';
import { DI } from '@/di.js';
import type { Keymap } from '@/utility/hotkey.js';

// コンポーネント外部の依存関係
import { discussionTopic, orderComments, otherComments, replyLocation } from '@/utility/community-content.js';
import { editorialTitle, editorialWorkSearch, exactEditorialWork } from '@/utility/work-path.js';
import MkCommentThread from '@/components/MkCommentThread.vue';
import MkNoteSub from '@/components/MkNoteSub.vue';
import MkNoteSimple from '@/components/MkNoteSimple.vue';
import MkReactionsViewer from '@/components/MkReactionsViewer.vue';
import MkMediaList from '@/components/MkMediaList.vue';
import MkCwButton from '@/components/MkCwButton.vue';
import MkPoll from '@/components/MkPoll.vue';
import MkWorkCard from '@/components/MkWorkCard.vue';
import MkLink from '@/components/MkLink.vue';
import MkUrlPreview from '@/components/MkUrlPreview.vue';
import MkInstanceTicker from '@/components/MkInstanceTicker.vue';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import MkPagination from '@/components/MkPagination.vue';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import MkButton from '@/components/MkButton.vue';

const props = withDefaults(defineProps<{
	note: Misskey.entities.Note;
	visitorPage?: boolean;
	standalone?: boolean;
	commentId?: string;
	resumeReplyId?: string;
	initialTab?: 'replies' | 'renotes' | 'reactions';
}>(), {
	initialTab: 'replies',
});

// 周辺コンテキストのインジェクト
const inChannel = inject(DI.inChannel, null);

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
	translating,
	translation,
	muted,
	canRenote,
	isMyRenote,
	parsed,
	previews, previewReady, editorialTopics, editorialLinks,
	showTicker,

	// 関数群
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
	forceCapture: true,
	commentOnPost: true,
});
const { hidden, reveal } = useTemporaryHide(() => note);

const visible = computed(() => !hidden.value && !muted.value && !hideByPlugin && !isDeleted.value && !appearNote.deletedAt && !appearNote.isHidden && !(isRenote && !note.renote));

const episodeWarning = useEpisodeWarning(() => appearNote.tags, showContent);
const hasCw = computed(() => episodeWarning.value || appearNote.cw != null);
const publicNews = computed(() => $i && visible.value && !appearNote.user.host && appearNote.user.verification?.kind === 'official' &&
	appearNote.visibility === 'public' && !appearNote.replyId && !appearNote.renoteId && !appearNote.channelId &&
	!appearNote.hasReplyVisibleContent && !hasCw.value && !appearNote.tags?.some(tag => /_ep\d+$/iu.test(tag)));
const relatedTopic = computed(() => publicNews.value ? discussionTopic(appearNote.tags ?? []) : null);
const candidate = computed(() => {
	if (!publicNews.value || prefer.r.dataSaver.value.disableUrlPreview || !props.standalone || !appearNote.text || appearNote.text.includes('/works/') || previews.value.length >= 3) return null;
	return editorialTitle(appearNote.user.username, appearNote.text);
});
const relatedWork = ref<Misskey.entities.WorksSearchResponse[number]>();
watch(candidate, async (query, _, cleanup) => {
	relatedWork.value = undefined;
	if (!query) return;
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), 8000);
	cleanup(() => {
		window.clearTimeout(timer);
		controller.abort();
	});
	try {
		const rows = await misskeyApi('works/search', { ...query, limit: 2 }, undefined, controller.signal);
		if (!controller.signal.aborted) relatedWork.value = exactEditorialWork(query, rows, appearNote.text ?? '');
	} catch {
		// Preserve the article and its search link when the catalogue is unavailable.
	} finally {
		window.clearTimeout(timer);
	}
}, { immediate: true });
const workSearch = computed(() => relatedWork.value ? null : editorialWorkSearch(candidate.value?.query ?? relatedTopic.value, appearNote.text ?? ''));
const appearNoteIsEdited = computed(() => appearNote.updatedAt != null);
const selectedEmoji = computed(() => !liked.value ? $appearNote.myReaction : null);
const reactionLabel = computed(() => selectedEmoji.value
	? i18n.ts._communityContent.changeReaction + ' ' + selectedEmoji.value
	: liked.value ? i18n.ts._community.unlike : i18n.ts._community.like);
const { saved, saving, saveNote } = useNoteFavorite(appearNote.id, false, clip);
const readable = computed(() => visible.value && !appearNote.isHidden && (!hasCw.value || showContent.value));
defineExpose({ archived, reply, visible, readable });

// provide
provide(DI.mfmEmojiReactCallback, reactViaMfmEmoji);

// MkNoteDetailed固有
const commentCount = ref(appearNote.repliesCount);
const repostCount = ref(appearNote.renoteCount);
let countVersion = 0;

async function refreshCounts() {
	const version = ++countVersion;
	const updated = await misskeyApi('notes/show', { noteId: appearNote.id }).catch(() => null);
	if (!updated || updated.isHidden || version !== countVersion) return;
	commentCount.value = updated.repliesCount;
	repostCount.value = updated.renoteCount;
}

const tab = ref(props.resumeReplyId ? 'replies' : props.initialTab);
const reactionTabType = ref<string | null>(null);
const reactionTypes = computed(() => Object.keys($appearNote.reactions).filter(key => $appearNote.reactions[key] > 0));
watch(reactionTypes, types => {
	if (types.length < 2 || (reactionTabType.value && !types.includes(reactionTabType.value))) reactionTabType.value = null;
});

const renotesPaginator = markRaw(new Paginator('notes/renotes', {
	limit: 15,
	canFetchDetection: 'limit',
	params: {
		noteId: appearNote.id,
	},
}));

const reactionsPaginator = computed(() => markRaw(new Paginator('notes/reactions', {
	limit: 15,
	canFetchDetection: 'limit',
	params: { noteId: appearNote.id, type: reactionTabType.value },
})));

const interactionBar = useTemplateRef('interactionBar');
const loadComments = ref(!props.visitorPage || !!props.commentId || !!props.resumeReplyId || typeof IntersectionObserver === 'undefined');
watch(interactionBar, (element, _, cleanup) => {
	if (!element || loadComments.value) return;
	const observer = new IntersectionObserver(entries => {
		if (entries.some(entry => entry.isIntersecting)) {
			loadComments.value = true;
			observer.disconnect();
		}
	}, { rootMargin: '320px' });
	observer.observe(element);
	cleanup(() => observer.disconnect());
});

const commentOrders = ['newest', 'hot', 'oldest'] as const;
const commentOrder = ref<typeof commentOrders[number]>('newest');
// In the author's view the thread is rooted at the post itself.
const authorOnly = ref(!!props.resumeReplyId && !props.commentId);
const showFilters = computed(() => commentCount.value > 0 || authorOnly.value || commentOrder.value !== 'newest');
const targetEl = useTemplateRef('targetEl');
const located = ref<Misskey.entities.Note | null>();
const targetError = ref(false);
let targetVersion = 0;

async function loadTarget(background = false) {
	const version = ++targetVersion;
	const targetId = props.commentId;
	if (!background) located.value = undefined;
	targetError.value = false;
	if (!targetId) return;
	try {
		const [item] = await misskeyApi('notes/replies', { noteId: appearNote.id, targetId, limit: 1 });
		if (version !== targetVersion) return;
		located.value = item?.id === targetId && item.replyId === appearNote.id && !item.isHidden ? item : null;
		if (!located.value) repliesPaginator.value.removeItem(targetId);
	} catch {
		if (version === targetVersion && !located.value) targetError.value = true;
	}
}

watch(() => props.commentId, id => {
	if (id) {
		tab.value = 'replies';
		authorOnly.value = false;
	}
	void loadTarget();
}, { immediate: true });

// Scroll to the reserved slot once. A late API result must not drag the reader back.
watch([targetEl, () => props.commentId], ([el]) => {
	if (el?.isConnected) el.scrollIntoView({ block: 'nearest' });
}, { flush: 'post' });
// A reconnect can skip a deletion or a change in visibility. Only recheck
// the selected reply. Do not reload the thread or move the reader's position.
let inactive = false;

function recheckTarget() {
	if (inactive || window.document.hidden || !props.commentId) return;
	void loadTarget(true);
}

onDeactivated(() => { inactive = true; });
onActivated(() => {
	if (!inactive) return;
	inactive = false;
	recheckTarget();
});
watch(() => props.commentId, (id, _, cleanup) => {
	if (!id) return;
	const stream = $i ? useStream() : null;
	stream?.on('_connected_', recheckTarget);
	window.document.addEventListener('visibilitychange', recheckTarget);
	cleanup(() => {
		stream?.off('_connected_', recheckTarget);
		window.document.removeEventListener('visibilitychange', recheckTarget);
	});
}, { immediate: true });
onBeforeUnmount(() => { targetVersion++; });
useGlobalEvent('noteDeleted', id => {
	if (located.value?.id === id || repliesPaginator.value.items.value.some(item => item.id === id) ||
		renotesPaginator.items.value.some(item => item.id === id)) {
		void refreshCounts();
	}
	renotesPaginator.removeItem(id);
	repliesPaginator.value.removeItem(id);
	if (id === props.commentId) {
		targetVersion++;
		located.value = null;
		targetError.value = false;
	}
});
const repliesPaginator = computed(() => markRaw(new Paginator('notes/replies', {
	limit: 20,
	params: { noteId: appearNote.id },
	order: commentOrder.value === 'hot' ? 'newest' : commentOrder.value,
	canFetchDetection: 'limit',
	initialDirection: commentOrder.value === 'oldest' ? 'newer' : 'older',
})));
useGlobalEvent('notePosted', note => {
	if (note.replyId !== appearNote.id && note.renoteId !== appearNote.id) return;
	void refreshCounts();
	if (note.replyId === appearNote.id && !authorOnly.value) void repliesPaginator.value.reload();
	if (note.renoteId === appearNote.id && tab.value === 'renotes') void renotesPaginator.reload();
});

const conversation = ref<Misskey.entities.Note[]>([]);
const conversationLoaded = ref(false);

function loadConversation() {
	conversationLoaded.value = true;
	if (appearNote.replyId == null) return;
	misskeyApi('notes/conversation', {
		noteId: appearNote.replyId,
	}).then(res => {
		conversation.value = res.reverse();
	});
}

// キーボードショートカットマップ
const keymap = {
	'r': () => reply(),
	'e|a|plus': () => react(),
	'q': () => renote(),
	'm': () => showMenu(),
	'c': () => {
		if (!prefer.s.showClipButtonInNoteFooter) return;
		clip();
	},
	'o': () => {
		galleryEl.value?.openGallery();
	},
	'v|enter': () => {
		if (hasCw.value) {
			showContent.value = !showContent.value;
		}
	},
	'esc': {
		allowRepeat: true,
		callback: () => blur(),
	},
} as const satisfies Keymap;
</script>

<style lang="scss" module>
@use './note-actions.scss' as actions;

.editorialTopics {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px 14px;
}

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

.workSearch {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	min-height: 32px;
	font-size: .92em;
}

.root {
	position: relative;
	transition: box-shadow 0.1s ease;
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
}

.replyTo {
	opacity: 0.7;
	padding-bottom: 0;
}

.replyToMore {
	opacity: 0.7;
}

.renote {
	display: flex;
	align-items: center;
	padding: 10px 22px 0;
	font-size: .88em;
	line-height: 1.4;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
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
}

.renoteText > span {
	display: flex;
	align-items: baseline;
	gap: .3em;
}

.renoteName {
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

.renote + .note {
	padding-top: 8px;
}

.note {
	padding: 32px;
	font-size: 1.2em;

	&:hover > .main > .footer > .button {
		opacity: 1;
	}
}

.noteHeader {
	display: flex;
	position: relative;
	margin-bottom: 16px;
	align-items: center;
}

.noteHeaderAvatar {
	display: block;
	flex-shrink: 0;
	width: 58px;
	height: 58px;
}

.noteHeaderBody {
	min-width: 0;
	flex: 1;
	display: flex;
	flex-direction: column;
	justify-content: center;
	padding-left: 16px;
	font-size: 0.95em;
}

.noteHeaderName {
	font-weight: bold;
	line-height: 1.3;
}

.isBot {
	display: inline-block;
	margin: 0 0.5em;
	padding: 4px 6px;
	font-size: 80%;
	line-height: 1;
	border: solid 0.5px var(--MI_THEME-divider);
	border-radius: 4px;
}

.noteHeaderInfo {
	float: right;
}

.noteHeaderAccount {
	display: flex;
}

.noteHeaderUsername {
	font-size: .88em;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	margin-bottom: 2px;
	margin-right: 0.5em;
	line-height: 1.3;
	word-wrap: anywhere;
}

.noteContent {
	container-type: inline-size;
	overflow-wrap: break-word;

	&[data-visitor-note-body] {
		scroll-margin-block-start: calc(var(--MI-stickyTop, 0px) + 12px);
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-fg);
		outline-offset: 4px;
	}
}

.cw {
	cursor: default;
	display: block;
	margin: 0;
	padding: 0;
	overflow-wrap: break-word;
}

.noteReplyTarget {
	color: var(--MI_THEME-accent);
	margin-right: 0.5em;
}

.translation {
	border: solid 0.5px var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	padding: 12px;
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

.chips { margin-top: 6px; }

.noteFooterInfo {
	margin: 16px 0;
	opacity: 0.7;
	font-size: 0.9em;
}

.noteFooterEdited {
	margin-left: 0.5em;
}

@include actions.note-actions;

.reply:not(:first-child) {
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.hotHint {
	display: block;
	padding: 10px 16px 0;
	opacity: .8;
}

.context {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 4px;
	padding: 0 16px;
	min-height: 44px;
	font-size: .9em;

	a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}
}

.located {
	scroll-margin-block: 80px 180px;
	margin-top: 8px;
	border-bottom: 1px solid var(--MI_THEME-divider);

	> .context {
		padding-inline: var(--inset);
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	}
}

.startDiscussion {
	display: grid;
	justify-items: center;
	padding: 8px 16px;
	overflow-wrap: anywhere;

	> * { padding-block: 12px; }
	i { color: var(--MI_THEME-accent); margin-inline-end: 4px; }
}

.commentFilters {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-inline-start: auto;
	padding-inline: 8px;
	font-size: .9em;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));

	button, select {
		min-height: 44px;
		padding-inline: 10px;
		border-radius: 22px;
		white-space: nowrap;
	}

	button[aria-pressed="true"] {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-weight: 600;
	}
}

.sort {
	position: relative;
	select {
		appearance: none;
		border: 0;
		color: inherit;
		background: transparent;
		cursor: pointer;
		padding-inline-end: 26px;
		font: inherit;
	}
	option { background: var(--MI_THEME-panel); }
	i {
		position: absolute;
		inset-inline-end: 8px;
		top: 50%;
		transform: translateY(-50%);
		pointer-events: none;
	}
}

.quickComment {
	display: none;

	@media (max-width: 500px) {
		display: block;
		position: sticky;
		bottom: 0;
		z-index: 2;
		padding: 8px 12px;
		background: var(--MI_THEME-panel);
		border-top: 1px solid var(--MI_THEME-divider);

		button {
			width: 100%;
			min-height: 44px;
			text-align: start;
			padding: 10px 16px;
			background: var(--MI_THEME-bg);
			border-radius: 20px;
		}
	}
}

.tabs {
	flex-wrap: wrap;
	align-items: center;
	border-top: solid 0.5px var(--MI_THEME-divider);
	border-bottom: solid 0.5px var(--MI_THEME-divider);
	display: flex;
}

.tab {
	flex: 1;
	padding: 12px 8px;
	border-top: solid 2px transparent;
	border-bottom: solid 2px transparent;
}

.tabActive {
	border-bottom: solid 2px var(--MI_THEME-accent);
}

.tab_renotes {
	padding: 16px;
}

.repostTime {
	max-width: 45%;
	text-align: end;
	font-size: .88rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
}

.tab_reactions {
	padding: 16px;
}

.reactionTabs {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	margin-bottom: 8px;
}

.tabCount {
	margin-inline-start: .35em;
	font-size: .9em;
	font-variant-numeric: tabular-nums;
}

.reactionTab {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-height: 44px;
	padding-inline: 14px;
	background: var(--MI_THEME-bg);
	border-block: 5px solid var(--MI_THEME-panel);
	border-radius: 22px;

	&[aria-pressed=true] {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
}

@container (max-width: 500px) {
	.root {
		font-size: 0.9em;
	}
}

@container (max-width: 450px) {
	.renote {
		padding: 8px 16px 0 16px;
	}

	.note {
		padding: 16px;
	}

	.noteHeaderAvatar {
		width: 50px;
		height: 50px;
	}
}

@container (max-width: 300px) {
	.root {
		font-size: 0.825em;
	}

	.noteHeaderAvatar {
		width: 50px;
		height: 50px;
	}

}

.muted {
	padding: 8px;
	text-align: center;
	opacity: 0.7;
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

.reading {
	--inset: 22px;
	--avatar: 48px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-bg);
	box-shadow: var(--home-shadow);
	font-size: 1rem;

	.note {
		padding: var(--inset) var(--inset) 10px;
		font-size: 1.14rem;
	}
	.noteHeader { margin-bottom: 12px; }
	.noteHeaderAvatar { width: var(--avatar); height: var(--avatar); }
	.noteHeaderBody {
		gap: 2px;
		line-height: 1.35;
		padding-left: 12px;
		font-size: 1rem;
		overflow-wrap: anywhere;
		> * { min-width: 0; }
	}
	.noteHeaderUsername, .noteFooterInfo {
		margin: 0;
		font-size: .88rem;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		opacity: 1;
	}
	.noteFooterInfo { margin-block: 12px 4px; }
	.menu {
		flex: none;
		width: 44px;
		height: 44px;
		margin: -4px -12px -4px 0;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	}
	.noteContent {
		line-height: 1.7;
		color: var(--home-ink, var(--MI_THEME-fg));
		a[href^="/tags/"] {
			font-weight: 500;
			overflow-wrap: anywhere;
			margin-inline-end: .18em;
		}
	}
	.gallery {
		margin-top: 12px;
	}
	@container (min-width: 541px) {
		.chips { margin-top: 13px; }
	}
	.chips.standard > button:not(.addReaction) {
		height: 30px;
		border-radius: 7px;
		padding-inline: 7px;
		font-size: 17px;
		> span { font-size: 13px; line-height: 30px; }
	}
	.footer { margin: 6px -6px 0; justify-content: space-between; }
	.footerButton {
		flex: 0 1 auto;
		font-size: 1.1rem;
		padding-inline: 6px;
		.actionLabel { display: none; }
	}

	.tabs {
		margin-top: var(--home-gap, 16px);
		border-top: 0;
		padding-inline: 8px;
		overflow-x: auto;
		border-radius: var(--MI-radius) var(--MI-radius) 0 0;
	}
	.note, .tabs, .tabs + div {
		background: var(--MI_THEME-panel);
	}
	.note { border-radius: var(--MI-radius); }
	.tab {
		position: relative;
		flex: none;
		white-space: nowrap;
		padding-inline: 16px;
		min-height: 58px;
		border: 0;
		> i { display: none; }
	}
	.tabActive {
		color: var(--MI_THEME-accent);
		font-weight: 600;
		&::after {
			content: '';
			position: absolute;
			inset: auto 12px 0;
			height: 3px;
			border-radius: 3px;
			background: var(--MI_THEME-brand, var(--MI_THEME-accent));
		}
	}
	@container (max-width: 490px) {
		.commentFilters {
			flex-basis: 100%;
			justify-content: space-between;
			padding: 0;
		}
	}

	@container (max-width: 540px) {
		--inset: 16px;
		--avatar: 39px;
		.note { font-size: 1.06rem; padding-bottom: 6px; }
		.noteHeaderBody { padding-left: 10px; }
		.footer { margin-top: 2px; }
		.gallery { margin-top: 9px; }
		.tab { min-height: 54px; padding-inline: 12px; }
		.footerButton { font-size: 1rem; }
	}
}
</style>
