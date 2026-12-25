<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	:class="[$style.root, { [$style.dialog]: dialogMode, [$style.quick]: quick }]"
	:role="dialogMode ? 'dialog' : undefined"
	:aria-label="dialogMode ? dialogTitle : undefined"
	@dragover.stop="onDragover"
	@dragenter="onDragenter"
	@dragleave="onDragleave"
	@drop.stop="onDrop"
>
	<header :class="$style.header">
		<button v-if="showUploads" class="_button" :class="$style.closeButton" :aria-label="i18n.ts.goBack" @click="uploadsCollapsed = true"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
		<button v-else-if="!fixed && dialogMode" v-tooltip="i18n.ts.close" :aria-label="i18n.ts.close" :class="[$style.headerRightItem, $style.closeButton]" class="_button" @click="cancel"><i class="ti ti-x"></i></button>
		<strong v-if="dialogMode" :class="$style.heading">{{ dialogTitle }}</strong>
		<div v-if="!dialogMode" :class="$style.headerLeft">
			<button ref="accountMenuEl" v-click-anime v-tooltip="i18n.ts.account" :aria-label="i18n.ts.account" class="_button" :disabled="submitting || restoringDraft" @click="openAccountMenu">
				<img :class="$style.avatar" :src="(postAccount ?? $i).avatarUrl" style="border-radius: 100%;"/>
			</button>
		</div>
		<div v-show="!showUploads" :class="$style.headerRight">
			<button v-if="!dialogMode" ref="otherSettingsButton" v-tooltip="i18n.ts.other" :aria-label="i18n.ts.other" class="_button" :class="$style.headerRightItem" :disabled="submitting || restoringDraft" @click="showOtherSettings"><i class="ti ti-dots"></i></button>
			<button ref="submitButtonEl" v-click-anime class="_button" :class="$style.submit" :disabled="offline || !canPost" :aria-label="submitText" :aria-busy="submitting" data-testid="post-form-submit" @click="post">
				<div :class="$style.submitInner">
					<template v-if="posted"></template>
					<template v-else-if="posting"><MkEllipsis/></template>
					<template v-else>{{ submitText }}</template>
					<i v-if="!dialogMode || posted" aria-hidden="true" style="margin-left: 6px;" :class="submitIcon"></i>
				</div>
			</button>
			<button v-if="!fixed && !dialogMode" v-tooltip="i18n.ts.close" :aria-label="i18n.ts.close" :class="[$style.headerRightItem, $style.closeButton]" class="_button" @click="cancel"><i class="ti ti-x"></i></button>
		</div>
	</header>
	<section v-if="showUploads" data-uploads :class="$style.uploadList" :aria-label="i18n.ts.upload">
		<div v-for="file in files" :key="file.id">
			<MkDriveFileThumbnail v-if="!file.isSensitive" :file="file" fit="cover" :class="$style.uploadThumb"/>
			<i v-else class="ti ti-eye-off" aria-hidden="true"></i>
			<span class="_nowrap">{{ file.name }}<small>{{ i18n.ts.done }}</small></span>
			<i class="ti ti-check" aria-hidden="true"></i>
		</div>
		<div v-for="item in uploader.items.value" :key="item.id">
			<img v-if="item.thumbnail && !item.isSensitive" :src="item.thumbnail" alt="" :class="$style.uploadThumb"/>
			<i v-else class="ti ti-file" aria-hidden="true"></i>
			<span class="_nowrap">
				{{ getUploadName(item) }}
				<small v-if="item.uploadFailed">{{ i18n.ts.failedToUpload }}</small>
				<small v-else-if="item.uploading">{{ i18n.ts.uploading }}</small>
				<small v-else>{{ i18n.ts._communityViewing.queuedUpload }}</small>
				<progress v-if="item.uploading" :value="item.progress?.value" :max="item.progress?.max || 1" :aria-label="item.name"></progress>
			</span>
			<button v-if="item.uploading" class="_button" :aria-label="i18n.ts.abort" @click="item.abort?.()"><i class="ti ti-x" aria-hidden="true"></i></button>
			<button v-else-if="item.uploadFailed" class="_button" :disabled="submitting || !uploader.readyForUpload.value" @click="retryUpload">{{ i18n.ts._communityViewing.uploadRetry }}</button>
		</div>
		<button class="_button" :class="$style.backToEditor" @click="uploadsCollapsed = true">{{ i18n.ts._communityViewing.backToEditor }}</button>
	</section>
	<div v-show="!showUploads" ref="editorBody" :inert="submitting" :class="$style.editorBody" @focusin="emojiOpen = false; revealCaret()">
		<div v-if="dialogMode" :class="$style.identity">
			<div :class="$style.headerLeft">
				<button ref="accountMenuEl" v-click-anime v-tooltip="i18n.ts.account" :aria-label="i18n.ts.account" class="_button" :disabled="submitting || restoringDraft" @click="openAccountMenu">
					<img :class="$style.avatar" :src="(postAccount ?? $i).avatarUrl" alt="" style="border-radius: 100%;"/>
					<span>
						<strong class="_nowrap"><MkUserName :user="postAccount ?? $i"/></strong>
						<MkAcct class="_nowrap" :user="postAccount ?? $i"/>
					</span>
				</button>
			</div>
		</div>
		<div :class="$style.audience">
			<button v-if="targetChannel == null" ref="visibilityButton" class="_button" :aria-label="i18n.ts._community.audience + ' · ' + visibilityLabel" :disabled="isEditing || audienceLimit === 'specified' || !!specified" @click="setVisibility">
				<i v-if="dialogMode" class="ti" :class="audienceIcon[audience]" aria-hidden="true"></i>
				<span v-else>{{ i18n.ts._community.audience }}</span>
				<strong>{{ visibilityLabel }}</strong>
				<i v-if="!isEditing && audienceLimit !== 'specified' && !specified" class="ti ti-chevron-down" aria-hidden="true"></i>
			</button>
			<span v-else class="_nowrap"><i class="ti ti-device-tv" aria-hidden="true"></i> {{ targetChannel.name }}</span>
			<span v-if="!privateAudience && (effectiveLocalOnly || replyTargetNote?.canFederate) && (instance.federation !== 'none' || replyTargetNote?.canFederate)" v-tooltip.top="disableFederationTooltip">{{ effectiveLocalOnly ? i18n.ts._community.localOnly : i18n.ts._community.federated }}</span>
		</div>
		<MkInfo v-if="restoreFailed" warn>{{ i18n.ts._community.draftUnavailable }} <MkButton small @click="initializeDraft">{{ i18n.ts.retry }}</MkButton></MkInfo>
		<div v-if="replyTargetNote || renoteTargetNote" :class="$style.targetNote">
			<MkNoteSimple v-if="replyTargetNote" :key="replyTargetNote.id" :note="replyTargetNote" replyPreview/>
			<MkNoteSimple v-if="renoteTargetNote" :key="renoteTargetNote.id" :note="renoteTargetNote" :replyPreview="dialogMode" :quote="!dialogMode"/>
		</div>
		<div v-if="quoteId && (!renoteTargetNote || !isEditing)" :class="$style.withQuote"><i class="ti ti-quote"></i> {{ i18n.ts.quoteAttached }}<button v-if="!isEditing" class="_button" :aria-label="i18n.ts.remove" @click="quoteId = null; renoteTargetNote = null;"><i class="ti ti-x"></i></button></div>
		<div v-if="visibility === 'specified' && !privateAudience" :class="$style.toSpecified">
			<span>{{ i18n.ts.recipient }}</span>
			<div :class="$style.visibleUsers">
				<span v-for="u in visibleUsers" :key="u.id" :class="$style.visibleUser">
					<MkAcct dir="ltr" :user="u"/>
					<button class="_button" :aria-label="i18n.ts.remove + ' @' + Misskey.acct.toString(u)" :disabled="isEditing" @click="removeVisibleUser(u.id)"><i class="ti ti-x"></i></button>
				</span>
				<button class="_buttonPrimary" :aria-label="i18n.ts.addUser" :disabled="isEditing" @click="addVisibleUser"><i class="ti ti-plus ti-fw"></i></button>
			</div>
		</div>
		<MkInfo v-if="!dialogMode && !quick && !store.r.tips.value.postForm" :class="$style.showHowToUse" closable @close="closeTip('postForm')">
			<button class="_textButton" @click="showTour">{{ i18n.ts._postForm.showHowToUse }}</button>
		</MkInfo>
		<MkInfo v-if="replyTargetNote && privateAudience !== replyTargetNote.privateAudience" warn>{{ i18n.ts._community.chooseReplyAudience }}</MkInfo>
		<MkInfo v-else-if="replyTargetNote?.privateAudience === 'friends'">{{ i18n.ts._community.friendsReply }}</MkInfo>
		<MkInfo v-else-if="replyTargetNote?.visibility === 'followers' && !replyTargetNote.user.host && visibility === 'followers'">{{ i18n.ts._community.followersReply }}</MkInfo>
		<MkInfo v-if="retiredDestination">{{ i18n.ts._community.retiredDestination }}</MkInfo>
		<MkInfo v-if="scheduledAt != null" :class="$style.scheduledAt">
			<I18n :src="i18n.ts.scheduleToPostOnX" tag="span">
				<template #x>
					<MkTime :time="scheduledAt" :mode="'detail'" style="font-weight: bold;"/>
				</template>
			</I18n> - <button class="_textButton" @click="cancelSchedule()">{{ i18n.ts.cancel }}</button>
		</MkInfo>
		<MkInfo v-if="hasNotSpecifiedMentions" warn :class="$style.hasNotSpecifiedMentions">{{ i18n.ts.notSpecifiedMentionWarning }} - <button class="_textButton" @click="addMissingMention()">{{ i18n.ts.add }}</button></MkInfo>
		<div v-if="workEssay" :class="$style.essay">
			<strong><i class="ti ti-file-description" aria-hidden="true"></i> {{ workEssay.title }}</strong>
			<button class="_button" :aria-pressed="useCw" @click="toggleEssaySpoiler"><i class="ti ti-eye-off" aria-hidden="true"></i> {{ i18n.ts._kuping.spoiler }}</button>
			<small>{{ visibility === 'public' ? i18n.ts._kuping.essayPublic : i18n.ts._kuping.essayPrivate }}</small>
			<small v-if="useCw">{{ i18n.ts._kuping.spoilerHint }}</small>
			<input v-model="essayTitle" :disabled="submitting || restoringDraft || restoreFailed" :placeholder="i18n.ts._kuping.essayTitle" :aria-label="i18n.ts._kuping.essayTitle" @keydown.enter="onEssayEnter" @keyup="onKeyup" @compositionend="onCompositionEnd"/>
		</div>
		<div v-if="useCw" :class="$style.cwOuter">
			<input ref="cwInputEl" v-model="cw" :class="$style.cw" :placeholder="cwInputPlaceholder" @keydown="onKeydown" @keyup="onKeyup" @compositionend="onCompositionEnd">
			<div v-if="maxCwTextLength - cwTextLength < 20" :class="['_acrylic', $style.cwTextCount, { [$style.cwTextOver]: cwTextLength > maxCwTextLength }]">{{ maxCwTextLength - cwTextLength }}</div>
		</div>
		<div :class="[$style.textOuter, { [$style.withCw]: useCw }]">
			<div v-if="targetChannel" :class="$style.colorBar" :style="{ background: targetChannel.color }"></div>
			<MkPostFormTextEditor ref="textEditorEl" v-model="text" :class="$style.text" :disabled="posting || posted" :readonly="restoringDraft || restoreFailed" :placeholder="placeholder" :aria-label="placeholder" data-testid="post-form-text" @keydown="onKeydown" @keyup="onKeyup" @paste="onPaste" @compositionupdate="onCompositionUpdate" @compositionend="onCompositionEnd" @replyVisibleEdit="editReplyVisible"/>
			<div v-if="!dialogMode && maxTextLength - textLength < 100" :class="['_acrylic', $style.textCount, { [$style.textOver]: textLength > maxTextLength }]">{{ maxTextLength - textLength }}</div>
		</div>
		<div v-if="dialogMode && withHashtags && !editingTopics && canShowChips" :class="$style.topicChips">
			<button v-for="tag in selectedTopics" :key="tag" class="_button" :aria-label="i18n.ts.remove + ' #' + discussionLabel(tag)" @click="removeTopic(tag)"># {{ discussionLabel(tag) }} <i class="ti ti-x" aria-hidden="true"></i></button>
		</div>
		<div @focusout="onTopicBlur">
			<input v-show="withHashtags && (!dialogMode || editingTopics || !canShowChips)" ref="hashtagsInputEl" v-model="hashtags" :aria-label="i18n.ts.hashtags" :class="$style.hashtags" :placeholder="i18n.ts.hashtags" list="hashtags" @keydown.enter="!$event.isComposing && hashtagsInputEl?.blur()">
			<div v-if="withHashtags && (!dialogMode || editingTopics || !canShowChips) && suggestions.length" :class="$style.trends">
				<span><i class="ti ti-hash" aria-hidden="true"></i> {{ i18n.ts._communityViewing.suggestTopics }}</span>
				<button v-for="tag in suggestions" :key="tag" class="_button" @pointerdown.prevent @click="addTopic(tag)">#{{ discussionLabel(tag) }}</button>
			</div>
		</div>
		<XPostFormAttaches
			v-model="files"
			:composer="dialogMode"
			:locked="submitting"
			:maxFiles="MAX_NOTE_FILES"
			:showAddButton="uploader.items.value.length === 0 && files.length > 0 && files.length < MAX_NOTE_FILES"
			@add="chooseFileFromPc"
			@detach="detachFile"
			@changeSensitive="updateFileSensitive"
			@changeName="updateFileName"
		/>
		<div v-if="uploader.items.value.length > 0" :class="$style.pending">
			<MkTip v-if="!dialogMode" k="postFormUploader">
				{{ i18n.ts._postForm.uploaderTip }}
			</MkTip>
			<MkUploaderItems
				:items="uploader.items.value"
				:composer="dialogMode"
				:locked="submitting"
				:offset="files.length"
				:showAddButton="files.length + uploader.items.value.length < MAX_NOTE_FILES"
				@update:items="updateQueuedFiles"
				@remove="uploader.removeItem"
				@selectMore="chooseFileFromPc"
				@showMenu="(item, ev) => showPerUploadItemMenu(item, ev)"
				@showMenuViaContextmenu="(item, ev) => showPerUploadItemMenuViaContextmenu(item, ev)"
			/>
		</div>
		<MkPollEditor v-if="poll" v-model="poll" :readonly="isEditing" @destroyed="poll = null"/>
		<MkInfo v-if="limitedRecipient || replyTargetNote?.canFederate">{{ effectiveLocalOnly ? i18n.ts._community.localOnly : i18n.ts._communityViewing.limited }}</MkInfo>
		<MkInfo v-if="hasReplyVisibleContentInText">{{ !canAddReplyVisible ? i18n.ts._reviewUi.editLimit : instance.federation === 'none' ? i18n.ts._reviewUi.replyHint : i18n.ts.replyVisibleLocalOnly }}</MkInfo>
		<MkInfo v-if="publishUnknown" warn :class="$style.unknown">
			{{ i18n.ts._community.publishUnknown }}
			<div :class="$style.checkPost">
				<button v-if="scheduledAt != null" type="button" class="_textButton" @click="showDraftsDialog(true)">{{ i18n.ts._drafts.listScheduledNotes }}</button>
				<a v-else class="_link" target="_blank" rel="noopener" :href="`/@${(postAccount ?? $i).username}`">{{ i18n.ts._community.myPage }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
				<button class="_textButton" @click="confirmPublishChecked">{{ i18n.ts.retry }}</button>
			</div>
		</MkInfo>
	</div>
	<footer v-show="!showUploads" ref="footerEl" :class="$style.footer">
		<div :class="[$style.footerLeft, { [$style.conversationTools]: isConversation }]" :inert="submitting">
			<button class="_button" :class="$style.footerButton" :aria-label="i18n.ts._community.media" @click="chooseFileFromPc"><i class="ti ti-photo-plus" aria-hidden="true"></i><span class="_nowrap">{{ i18n.ts._community.media }}</span></button>
			<button class="_button" :class="$style.footerButton" data-emoji-toggle :disabled="emojiDisabled" :aria-expanded="emojiOpen" :aria-label="emojiOpen ? i18n.ts.text : i18n.ts.emoji" @pointerdown.prevent="preserveTextSelection" @click="toggleEmoji"><i :class="emojiOpen ? 'ti ti-keyboard' : 'ti ti-mood-happy'" aria-hidden="true"></i><span class="_nowrap">{{ emojiOpen ? i18n.ts.text : i18n.ts.emoji }}</span></button>
			<button v-if="!isConversation || withHashtags" class="_button" :class="[$style.footerButton, { [$style.footerButtonActive]: withHashtags }]" :aria-label="i18n.ts._community.topic" :aria-pressed="withHashtags" @click="toggleTopics"><i class="ti ti-hash" aria-hidden="true"></i><span class="_nowrap">{{ i18n.ts._community.topic }}</span></button>
			<button v-if="!isConversation" v-tooltip="i18n.ts._kuping.insertWork" class="_button" :class="$style.footerButton" :aria-label="i18n.ts._kuping.insertWork" @pointerdown.prevent="preserveTextSelection" @click="insertWork"><i class="ti ti-star" aria-hidden="true"></i><span class="_nowrap">{{ i18n.ts._kuping.name }}</span></button>
			<button class="_button" :class="$style.footerButton" :aria-label="i18n.ts.mention" @pointerdown.prevent="preserveTextSelection" @click="insertMention"><i class="ti ti-at" aria-hidden="true"></i><span class="_nowrap">{{ i18n.ts.mention }}</span></button>
			<button v-if="quick" class="_button" :class="[$style.footerButton, { [$style.footerButtonActive]: poll }]" :aria-label="i18n.ts.poll" :aria-pressed="!!poll" @click="togglePoll"><i class="ti ti-chart-bar" aria-hidden="true"></i><span class="_nowrap">{{ i18n.ts.poll }}</span></button>
			<button v-if="dialogMode" ref="otherSettingsButton" v-tooltip="i18n.ts.more" :aria-label="i18n.ts.more" class="_button" :class="$style.footerButton" :disabled="submitting || restoringDraft" @pointerdown.prevent="preserveTextSelection" @click="showOtherSettings"><i class="ti ti-dots" aria-hidden="true"></i><span class="_nowrap">{{ i18n.ts.more }}</span></button>
			<button v-else class="_button" :class="[$style.footerButton, { [$style.footerButtonActive]: showingOptions }]" :aria-expanded="showingOptions" @pointerdown.prevent="preserveTextSelection" @click="showingOptions = !showingOptions"><i class="ti ti-adjustments" aria-hidden="true"></i><span class="_nowrap">{{ i18n.ts.more }}</span></button>
		</div>
		<div v-if="showingOptions" :class="$style.options" role="group" :aria-label="i18n.ts._community.advanced">
			<button class="_button" @click="chooseFileFromDrive"><i class="ti ti-cloud-download" aria-hidden="true"></i> {{ i18n.ts.fromDrive }}</button>
			<button v-if="!quick" class="_button" :aria-pressed="poll != null" :disabled="isEditing" @click="togglePoll"><i class="ti ti-chart-arrows" aria-hidden="true"></i> {{ i18n.ts.poll }}</button>
			<button v-if="!isEditing && !retiredDestination && $i.policies.scheduledNoteLimit > 0" class="_button" @click="schedule"><i class="ti ti-calendar-time" aria-hidden="true"></i> {{ i18n.ts.schedulePost }}</button>
			<button v-if="!workEssay" class="_button" :aria-pressed="useCw" @click="useCw = !useCw"><i class="ti ti-eye-off" aria-hidden="true"></i> {{ i18n.ts.useCw }}</button>
			<button v-if="canAddReplyVisible" class="_button" @pointerdown.prevent="preserveTextSelection" @click="insertReplyVisible"><i class="ti ti-lock" aria-hidden="true"></i> {{ i18n.ts.replyVisible }}</button>
			<button v-if="showAddMfmFunction" class="_button" @pointerdown.prevent="preserveTextSelection" @click="insertMfmFunction"><i class="ti ti-palette" aria-hidden="true"></i> {{ i18n.ts.addMfmFunction }}</button>
			<button v-if="postFormActions.length > 0" class="_button" @click="showActions"><i class="ti ti-plug" aria-hidden="true"></i> {{ i18n.ts.plugins }}</button>
		</div>
		<ComposerEmojiPicker v-if="emojiOpen && !emojiDisabled" embedded :class="$style.emojiPanel" :pinnedEmojis="pinnedEmojis" @chosen="chooseEmoji" @esc="dismissEmoji"/>
		<div :class="$style.feedback">
			<span role="status">
				<button v-if="dialogMode && uploader.uploading.value" class="_button" @click="uploadsCollapsed = false">{{ i18n.ts.uploading }} {{ uploadProgress }}% <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
				<button v-else-if="draftStatus === 'failed'" class="_button" :disabled="submitting" @click="saveDraft">{{ labels.failed }} · {{ i18n.ts.retry }}</button>
				<template v-else-if="offline"><i class="ti ti-wifi-off" aria-hidden="true"></i> {{ i18n.ts._communityRecovery.offline }}<template v-if="draftStatus === 'saved' && hasDraftContent"> · {{ labels.saved }}</template></template>
				<span v-else-if="canOpenCreator" :class="$style.creatorLinks">
					<button class="_button" @click="openCreator('/gallery/new')"><i class="ti ti-photo" aria-hidden="true"></i> {{ i18n.ts._creator.publish }}</button>
					<button class="_button" @click="openCreator('/pages/new')"><i class="ti ti-writing" aria-hidden="true"></i> {{ i18n.ts._creator.write }}</button>
				</span>
				<template v-else-if="uploader.uploading.value">{{ i18n.ts.uploading }} {{ uploadProgress }}%</template>
				<button v-else-if="uploadDetails" class="_button" @click="uploadsCollapsed = false">{{ i18n.ts.failedToUpload }} · {{ i18n.ts._communityViewing.uploadRetry }}</button>
				<template v-else-if="uploader.items.value.some(item => item.preprocessing)">{{ i18n.ts.processing }}<MkEllipsis/></template>
				<button v-else-if="uploader.items.value.length" class="_button" :class="$style.uploadAction" :disabled="mock || submitting || restoringDraft || restoreFailed || !uploader.readyForUpload.value" @click="retryUpload"><i class="ti ti-cloud-upload" aria-hidden="true"></i> {{ instant ? i18n.tsx.uploadNFiles({ n: uploader.items.value.length }) : i18n.tsx._communityContent.uploadPending({ count: uploader.items.value.length }) }}</button>
				<template v-else-if="draftStatus === 'saved' && (composedText.trim() || files.length || poll || cw || quoteId)"><i class="ti ti-device-floppy" aria-hidden="true"></i> {{ labels.saved }}</template>
			</span>
			<small v-if="dialogMode && (textLength >= 100 || maxTextLength - textLength < 100)" :class="[$style.length, { [$style.textOver]: textLength > maxTextLength }]">{{ textLength }} / {{ maxTextLength }}</small>
			<button v-if="canOpenCreator" class="_button" @click="openDraftBox"><i class="ti ti-file-pencil" aria-hidden="true"></i> {{ i18n.ts._communityViewing.draftBox }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
		</div>
	</footer>
	<datalist id="hashtags">
		<option v-for="hashtag in recentHashtags" :key="hashtag" :value="hashtag"></option>
	</datalist>
</div>
</template>

<script lang="ts" setup>
import { host } from '@@/js/config.js';
import { watch, nextTick, onMounted, defineAsyncComponent, provide, shallowRef, ref, computed, useTemplateRef, onUnmounted, onBeforeUnmount } from 'vue';
import * as mfm from 'mfm-js';
import * as Misskey from 'misskey-js';
import { toASCII } from 'punycode.js';
import { url } from '@@/js/config.js';
import MkUploaderItems from './MkUploaderItems.vue';
import type { ShallowRef } from 'vue';
import type { PostFormProps } from '@/types/post-form.js';
import type { MenuItem } from '@/types/menu.js';
import type { PollEditorModelValue } from '@/components/MkPollEditor.vue';
import type { UploaderItem } from '@/composables/use-uploader.js';
import XPostFormAttaches from '@/components/MkPostFormAttaches.vue';
import XTextCounter from '@/components/MkPostForm.TextCounter.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import MkPollEditor from '@/components/MkPollEditor.vue';
import MkNoteSimple from '@/components/MkNoteSimple.vue';
import { erase } from '@/utility/array.js';
import { extractMentions } from '@/utility/extract-mentions.js';
import { formatTimeString } from '@/utility/format-time-string.js';
import { Autocomplete } from '@/utility/autocomplete.js';
import * as os from '@/os.js';
import { essayText, restoreEssay, withEssayFooter } from '@/utility/work-essay.js';
import { appendTopics, recentTopics } from '@/utility/community-content.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { discussionLabel, pastedNoteId } from '@/utility/discussion-post.js';
import { topicNames, topicBoards } from '@/utility/community-topics.js';
import { caretScrollDelta } from '@/pages/chat/mobile-layout.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { chooseDriveFile } from '@/utility/drive.js';
import { store } from '@/store.js';
import MkPostFormTextEditor from '@/components/MkPostFormTextEditor.vue';
import MkPostFormReplyVisibleDialog from '@/components/MkPostFormReplyVisibleDialog.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { ensureSignin, notesCount, incNotesCount } from '@/i.js';
import { getAccounts, getAccountMenu } from '@/accounts.js';
import { deepClone } from '@/utility/clone.js';
import MkRippleEffect from '@/components/MkRippleEffect.vue';
import { useRouter } from '@/router.js';
import { audienceIcon, audienceLabel } from '@/utility/audience-label.js';
import { localReactionAcceptance, restrictAudience, splitAudience } from '@/utility/post-audience.js';
import { cleanPublishedDraft } from '@/utility/published-drafts.js';
import type { StoredDrafts } from '@/utility/community-drafts.js';
import { genId } from '@/utility/id.js';
import { readDrafts, isRestorableDraft } from '@/utility/community-drafts.js';
import { useComposerOffline } from '@/composables/use-composer-offline.js';
import { matchesSession } from '@/utility/account-session.js';
import { miLocalStorage } from '@/local-storage.js';
import { claimAchievement } from '@/utility/achievements.js';
import { ComposerEmojiPicker, useComposerEmoji } from '@/composables/use-composer-emoji.js';
import { mfmFunctionPicker } from '@/utility/mfm-function-picker.js';
import { prefer } from '@/preferences.js';
import { getPluginHandlers } from '@/plugin.js';
import { DI } from '@/di.js';
import { globalEvents } from '@/events.js';
import { checkDragDataType, getDragData } from '@/drag-and-drop.js';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import { getUploadName, useUploader } from '@/composables/use-uploader.js';
import { startTour } from '@/utility/tour.js';
import { closeTip } from '@/tips.js';

const $i = ensureSignin();
const MAX_NOTE_FILES = 18;

const props = withDefaults(defineProps<PostFormProps & {
	dialogMode?: boolean;
	fixed?: boolean;
	quick?: boolean;
	autofocus?: boolean;
	freezeAfterPosted?: boolean;
	mock?: boolean;
}>(), {
	initialVisibleUsers: () => [],
	autofocus: true,
	mock: false,
	initialLocalOnly: undefined,
});

provide(DI.mock, props.mock);

const emit = defineEmits<{
	(ev: 'posted'): void;
	(ev: 'draftBox'): void;
	(ev: 'cancel'): void;
	(ev: 'esc'): void;

	// Mock用
	(ev: 'fileChangeSensitive', fileId: string, to: boolean): void;
}>();

const textEditorEl = useTemplateRef<InstanceType<typeof MkPostFormTextEditor>>('textEditorEl');
const cwInputEl = useTemplateRef('cwInputEl');
const hashtagsInputEl = useTemplateRef('hashtagsInputEl');
const visibilityButton = useTemplateRef('visibilityButton');
const otherSettingsButton = useTemplateRef('otherSettingsButton');
const accountMenuEl = useTemplateRef('accountMenuEl');
const footerEl = useTemplateRef('footerEl');
const submitButtonEl = useTemplateRef('submitButtonEl');

const posting = ref(false);
const submitting = ref(false);
const savingCloudDraft = ref(false);
const publishUnknown = ref(false);
const posted = ref(false);
const essayTitle = ref('');
const text = ref(props.initialText ?? '');
const authoredText = computed(() => essayText(essayTitle.value, text.value));
const files = ref(props.initialFiles ?? []);
const poll = ref<PollEditorModelValue | null>(null);
const useCw = ref<boolean>(!!props.initialCw);
const showAddMfmFunction = ref(prefer.s.enableQuickAddMfmFunction);
watch(showAddMfmFunction, () => prefer.commit('enableQuickAddMfmFunction', showAddMfmFunction.value));
const cw = ref<string | null>(props.initialCw ?? null);
const localOnly = ref(props.initialLocalOnly ?? (prefer.s.rememberNoteVisibility ? store.s.localOnly : prefer.s.defaultNoteLocalOnly));
const initialAudience = splitAudience(props.initialVisibility ?? (prefer.s.rememberNoteVisibility ? store.s.visibility : prefer.s.defaultNoteVisibility));
const visibility = ref(initialAudience.visibility);
const privateAudience = ref(props.specified || props.initialVisibleUsers?.length || props.channel ? undefined : props.reply?.visibility === 'specified' ? props.reply.privateAudience : initialAudience.privateAudience);
const audience = computed(() => privateAudience.value ?? visibility.value);
const visibilityLabel = computed(() => audienceLabel(audience.value));
const visibleUsers = ref<Misskey.entities.UserLite[]>([]);
if (props.initialVisibleUsers) {
	props.initialVisibleUsers.forEach(u => pushVisibleUser(u));
}
const reactionAcceptance = ref(store.s.reactionAcceptance);
const displayedAcceptance = computed(() => localReactionAcceptance(reactionAcceptance.value, instance.federation === 'none'));
const scheduledAt = ref<number | null>(null);
const draghover = ref(false);
const quoteId = ref<string | null>(null);
const hasNotSpecifiedMentions = ref(false);
const recentHashtags = ref(recentTopics($i.id));
const imeText = ref('');
const showingOptions = ref(false);
const offline = useComposerOffline();
const { emojiOpen, pinnedEmojis, toggleEmoji, chooseEmoji, dismissEmoji } = useComposerEmoji(textEditorEl, text);
const justEndedComposition = ref(false);
const renoteTargetNote: ShallowRef<PostFormProps['renote'] | null> = shallowRef(props.renote);
const replyTargetNote: ShallowRef<PostFormProps['reply'] | null> = shallowRef(props.reply);
const targetChannel = shallowRef(props.channel);
const canAddReplyVisible = computed(() => !props.editNote || props.editNote.localOnly);
const hasReplyVisibleContentInText = computed(() => authoredText.value.includes('$[replyVisible'));
const isLocalOnlyForcedByReplyVisible = computed(() => hasReplyVisibleContentInText.value && !isEditing.value);
const inheritedLocalOnly = computed(() => replyTargetNote.value?.localOnly || renoteTargetNote.value?.localOnly || (replyTargetNote.value?.visibility === 'followers' && !replyTargetNote.value.user.host && visibility.value === 'followers'));
const audienceLimit = computed(() => restrictAudience($i.isSilenced ? 'home' : 'public',
	replyTargetNote.value?.visibility, renoteTargetNote.value?.visibility));
const effectiveLocalOnly = computed(() => {
	if (props.editNote) return props.editNote.localOnly ?? false;
	if (privateAudience.value || inheritedLocalOnly.value) return true;
	if (targetChannel.value != null) return true;
	if (isLocalOnlyForcedByReplyVisible.value) return true;
	if (visibility.value === 'specified') return false;
	return localOnly.value;
});
const disableFederationTooltip = computed(() => isLocalOnlyForcedByReplyVisible.value
	? String(i18n.ts.replyVisibleLocalOnly)
	: String(i18n.ts._visibility.disableFederation));

const serverRevision = ref<number>();
const serverDraftId = ref<string | null>(props.cloudDraftId ?? null);
const restoringDraft = ref(true);
const restoreFailed = ref(false);
const postFormActions = getPluginHandlers('post_form_action');

let textAutocomplete: Autocomplete | null = null;
let cwAutocomplete: Autocomplete | null = null;
let hashtagAutocomplete: Autocomplete | null = null;

watch(cwInputEl, (el, oldEl) => {
	if (oldEl && cwAutocomplete) {
		cwAutocomplete.detach();
		cwAutocomplete = null;
	}

	if (el) {
		cwAutocomplete = new Autocomplete(el, cw);
	}
}, { immediate: true });

const uploader = useUploader({
	postMedia: true,
	multiple: true,
});

onUnmounted(() => {
	uploader.dispose();
});

uploader.events.on('itemUploaded', ctx => {
	files.value.push(ctx.item.uploaded!);
	uploader.removeItem(ctx.item);
});

const isEditing = computed(() => props.editNote != null);
// The live note may change while the editor is open.
const editRevision = props.editNote?.revision ?? 0;

const limitedRecipient = computed(() => props.specified && 'canFederate' in props.specified && props.specified.canFederate === true ? props.specified : null);
const draftKey = computed((): string => {
	if (serverDraftId.value) return `cloud:${serverDraftId.value}:${$i.id}`;
	if (props.localDraftKey) return props.localDraftKey;
	if (limitedRecipient.value) return 'contact:' + $i.id + ':' + limitedRecipient.value.id;
	if (props.editNote) {
		return `edit:${props.editNote.id}`;
	}

	let key = targetChannel.value ? `channel:${targetChannel.value.id}` : '';

	if (renoteTargetNote.value) {
		key += `renote:${renoteTargetNote.value.id}:${$i.id}`;
	} else if (replyTargetNote.value) {
		key += `reply:${replyTargetNote.value.id}:${$i.id}`;
	} else {
		key += `note:${$i.id}`;
	}

	return key;
});

function onEssayEnter(ev: KeyboardEvent) {
	if (ev.isComposing || justEndedComposition.value) return;
	ev.preventDefault();
	textEditorEl.value?.focus();
}

function toggleEssaySpoiler() {
	useCw.value = !useCw.value;
	if (useCw.value && !cw.value?.trim()) cw.value = i18n.ts._kuping.spoiler;
}

const placeholder = computed((): string => {
	if (props.workEssay) return i18n.ts._kuping.essayHint;
	if (renoteTargetNote.value) {
		return i18n.ts._postForm.quotePlaceholder;
	} else if (replyTargetNote.value) {
		const context = props.commentContext;
		const target = replyTargetNote.value;
		if (context && context.targetId === target.id && !target.isHidden && !target.deletedAt) {
			if (context.topLevel) return i18n.ts._community.writeComment;
			const name = target.user.name?.trim() || target.user.username;
			const domain = target.user.host ? '@' + target.user.host : '';
			return i18n.ts.reply + ' ' + name + domain + '…';
		}
		return i18n.ts._postForm.replyPlaceholder;
	} else if (targetChannel.value) {
		return i18n.ts._postForm.channelPlaceholder;
	} else {
		const xs = [
			i18n.ts._postForm._placeholders.a,
			i18n.ts._postForm._placeholders.b,
			i18n.ts._postForm._placeholders.c,
			i18n.ts._postForm._placeholders.d,
			i18n.ts._postForm._placeholders.e,
			i18n.ts._postForm._placeholders.f,
		];
		return xs[Math.floor(Math.random() * xs.length)];
	}
});

const cwInputPlaceholder = computed(() => i18n.ts.annotation);

const isComment = computed(() => props.commentContext?.topLevel && props.commentContext.targetId === replyTargetNote.value?.id);
const isConversation = computed(() => props.dialogMode && !!(replyTargetNote.value || renoteTargetNote.value));

const submitText = computed((): string => {
	return scheduledAt.value != null
		? i18n.ts.schedule
		: isEditing.value
			? i18n.ts.edit
			: renoteTargetNote.value
				? i18n.ts.renote
				: replyTargetNote.value
					? i18n.ts.send
					: i18n.ts._community.publish;
});

const dialogTitle = computed(() => {
	if (showUploads.value) return i18n.ts._communityViewing.uploadStatus;
	if (props.workEssay) return i18n.ts._kuping.writeEssay;
	if (isEditing.value) return submitText.value;
	if (replyTargetNote.value) return isComment.value ? i18n.ts._community.comment : i18n.ts.reply;
	if (renoteTargetNote.value) return i18n.ts._communityViewing.quoteRepost;
	return i18n.ts._communityViewing.composerTitle;
});

const submitIcon = computed((): string => {
	return posted.value ? 'ti ti-check' : scheduledAt.value != null ? 'ti ti-calendar-time' : isEditing.value ? 'ti ti-edit' : replyTargetNote.value ? 'ti ti-send' : renoteTargetNote.value ? 'ti ti-quote' : 'ti ti-send';
});

const labels = i18n.ts._communityContent;
const draftStatus = ref<'saved' | 'failed' | null>(null);
const draftText = computed(() => withEssayFooter(authoredText.value, props.workEssay?.footer));
const composedText = computed(() => appendTopics(draftText.value, withHashtags.value ? hashtags.value : ''));
const uploadDetails = computed(() => props.dialogMode && uploader.items.value.some(item => item.uploading || item.uploadFailed));
const uploadsCollapsed = ref(false);
const showUploads = computed(() => uploadDetails.value && !uploadsCollapsed.value);
const emojiDisabled = computed(() => showUploads.value || submitting.value || restoringDraft.value || restoreFailed.value);
watch(emojiOpen, open => {
	if (open) showingOptions.value = false;
});
watch(showingOptions, open => {
	if (open) emojiOpen.value = false;
});
watch(emojiDisabled, disabled => {
	if (disabled) emojiOpen.value = false;
});
const uploadCount = ref(0);
const uploadProgress = computed(() => {
	const pending = uploader.items.value;
	const fraction = pending.reduce((n, item) => n + (item.progress?.max ? item.progress.value / item.progress.max : 0), 0);
	return Math.max(0, Math.min(100, Math.floor(100 * (uploadCount.value - pending.length + fraction) / Math.max(1, uploadCount.value))));
});

const textLength = computed((): number => {
	return (composedText.value + imeText.value).length;
});

const maxTextLength = computed((): number => {
	return instance ? instance.maxNoteTextLength : 1000;
});

const cwTextLength = computed((): number => {
	return cw.value?.length ?? 0;
});

const maxCwTextLength = 100;

// Preserve the original audience when reopening old drafts. Never silently publish them to the square.
const retiredDestination = computed(() => targetChannel.value != null && !isEditing.value && !replyTargetNote.value);
const canPost = computed((): boolean => {
	if (retiredDestination.value || (replyTargetNote.value && privateAudience.value !== replyTargetNote.value.privateAudience)) return false;
	if (visibility.value === 'specified' && !privateAudience.value && !visibleUsers.value.length && !replyTargetNote.value) return false;
	if (props.workEssay && !text.value.trim()) return false;
	return !restoringDraft.value && !restoreFailed.value && !props.mock && !submitting.value && !publishUnknown.value && !posting.value && !posted.value && !uploader.uploading.value && (uploader.items.value.length === 0 || uploader.readyForUpload.value) &&
		(
			1 <= text.value.trim().length ||
			1 <= files.value.length ||
			1 <= uploader.items.value.length ||
			poll.value != null ||
			// A blank quote would bypass the separate direct repost action.
			(!props.dialogMode && (renoteTargetNote.value != null || quoteId.value != null))
		) &&
		(textLength.value <= maxTextLength.value) &&
		(
			useCw.value
				? cw.value != null && cw.value.trim() !== '' && cwTextLength.value <= maxCwTextLength
				: true
		) &&
		(files.value.length <= MAX_NOTE_FILES) &&
		(!poll.value || poll.value.choices.length >= 2);
});

const hasDraftContent = computed(() => textLength.value > 0 || files.value.length > 0 || poll.value != null);

// cannot save pure renote as draft
const canSaveAsServerDraft = computed((): boolean => {
	return !postAccount.value && !isEditing.value && canPost.value && (hasDraftContent.value || uploader.items.value.length > 0);
});

// Topic fields belong to this draft. A background composer must not overwrite another form.
const withHashtags = ref(!!props.initialHashtags);
const hashtags = ref(props.initialHashtags ?? '');
const trends = ref<string[]>([]);
const editingTopics = ref(false);
const selectedTopics = computed(() => topicNames(hashtags.value.split(/\s+/u)));
const canShowChips = computed(() => selectedTopics.value.length > 0 && selectedTopics.value.length === hashtags.value.trim().split(/\s+/u).length);
const usedTopics = computed(() => {
	const used = new Set(selectedTopics.value);
	if (authoredText.value.includes('#')) {
		for (const node of mfm.parse(authoredText.value)) {
			if (node.type === 'hashtag') used.add(node.props.hashtag.normalize('NFKC').toLowerCase());
		}
	}
	return used;
});
const suggestions = computed(() => trends.value.filter(tag => !usedTopics.value.has(tag) && !parseEpisode(tag)).slice(0, 4));

async function toggleTopics() {
	if (!props.dialogMode || (withHashtags.value && !hashtags.value.trim())) {
		withHashtags.value = !withHashtags.value;
		return;
	}
	withHashtags.value = true;
	editingTopics.value = true;
	await nextTick();
	hashtagsInputEl.value?.focus();
}

function onTopicBlur(event: FocusEvent) {
	if (event.currentTarget instanceof HTMLElement && event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
	editingTopics.value = false;
}

function removeTopic(tag: string) {
	hashtags.value = hashtags.value.split(/\s+/u).filter(value => !topicNames([value]).includes(tag)).join(' ');
	if (!hashtags.value.trim()) withHashtags.value = false;
}

watch(withHashtags, async visible => {
	if (!visible || trends.value.length || props.mock) return;
	try {
		trends.value = topicNames(topicBoards(await misskeyApi('hashtags/discover', {}), []).hot.map(item => item.tag)).slice(0, 8);
	} catch {
		// Suggestions are optional; manual topic entry still works.
	}
}, { immediate: true });

function addTopic(tag: string) {
	withHashtags.value = true;
	editingTopics.value = false;
	if (!usedTopics.value.has(tag)) hashtags.value = appendTopics(hashtags.value, tag);
}

watch(authoredText, () => {
	checkMissingMention();
}, { immediate: true });

watch([visibility, privateAudience], () => {
	checkMissingMention();
}, { immediate: true });

watch(visibleUsers, () => {
	checkMissingMention();
}, {
	deep: true,
});

if (props.mention) {
	text.value = props.mention.host ? `@${props.mention.username}@${toASCII(props.mention.host)}` : `@${props.mention.username}`;
	text.value += ' ';
}

if ($i.isSilenced && visibility.value === 'public') {
	visibility.value = 'home';
}

if (targetChannel.value) {
	visibility.value = 'public';
	localOnly.value = true; // TODO: チャンネルが連合するようになった折には消す
}

// Keep restored drafts and the picker consistent with server-side reply/quote restrictions.
watch([audienceLimit, visibility, targetChannel], () => {
	if (props.editNote || targetChannel.value) return;
	visibility.value = restrictAudience(visibility.value, audienceLimit.value);
}, { immediate: true });

if (props.specified) {
	visibility.value = 'specified';
	pushVisibleUser(props.specified);
}

// keep cw when reply
if (prefer.s.keepCw && replyTargetNote.value && replyTargetNote.value.cw) {
	useCw.value = true;
	cw.value = replyTargetNote.value.cw;
}

function watchForDraft() {
	watch([hashtags, withHashtags], () => saveDraft());
	watch([text, essayTitle], () => saveDraft());
	watch(useCw, () => saveDraft());
	watch(cw, () => saveDraft());
	watch(poll, () => saveDraft(), { deep: true });
	watch(visibleUsers, () => saveDraft(), { deep: true });
	watch(files, () => saveDraft(), { deep: true });
	watch([visibility, privateAudience], () => saveDraft());
	watch(localOnly, () => saveDraft());
	watch(quoteId, () => saveDraft());
	watch(reactionAcceptance, () => saveDraft());
	watch(scheduledAt, () => saveDraft());
}

function checkMissingMention() {
	if (visibility.value === 'specified' && !privateAudience.value) {
		const ast = mfm.parse(authoredText.value);

		for (const x of extractMentions(ast)) {
			if (!visibleUsers.value.some(u => (u.username === x.username) && ((u.host === x.host) || (x.host === host && u.host == null)))) {
				hasNotSpecifiedMentions.value = true;
				return;
			}
		}
	}
	hasNotSpecifiedMentions.value = false;
}

function addMissingMention() {
	const ast = mfm.parse(authoredText.value);

	for (const x of extractMentions(ast)) {
		if (!visibleUsers.value.some(u => (u.username === x.username) && (u.host === x.host))) {
			misskeyApi('users/show', { username: x.username, host: x.host }).then(user => {
				pushVisibleUser(user);
			});
		}
	}
}

const editorBody = useTemplateRef('editorBody');

let caretFrame = 0;

function revealCaret() {
	if (!props.dialogMode || !window.matchMedia('(max-width: 600px), (max-height: 500px) and (pointer: coarse)').matches) return;
	window.cancelAnimationFrame(caretFrame);
	caretFrame = window.requestAnimationFrame(() => {
		const body = editorBody.value;
		const active = window.document.activeElement;
		if (!body || !active || !body.contains(active) || window.visualViewport?.scale !== 1) return;
		const selection = window.getSelection();
		const caret = selection?.rangeCount && selection.isCollapsed && active.contains(selection.anchorNode)
			? selection.getRangeAt(0).getBoundingClientRect()
			: active.getBoundingClientRect();
		body.scrollTop += caretScrollDelta(body.getBoundingClientRect(), caret);
	});
}

watch(text, revealCaret, { flush: 'post' });

function revealEnd() {
	nextTick(() => {
		if (props.dialogMode && editorBody.value) editorBody.value.scrollTop = editorBody.value.scrollHeight;
	});
}

function togglePoll() {
	if (!poll.value) revealEnd();
	if (poll.value) {
		poll.value = null;
	} else {
		poll.value = {
			choices: ['', ''],
			multiple: false,
			expiresAt: null,
			expiredAfter: null,
		};
	}
}

function getTextSelectionRange() {
	return textEditorEl.value?.getSelectionRange() ?? {
		start: text.value.length,
		end: text.value.length,
	};
}

function preserveTextSelection() {
	textEditorEl.value?.rememberSelection?.();
}

function addTag(tag: string) {
	textEditorEl.value?.replaceSelection(` #${tag} `);
}

function focus() {
	if (textEditorEl.value) {
		textEditorEl.value.focus();
		textEditorEl.value.setSelectionRange(text.value.length, text.value.length);
	}
}

let showingFileLimitWarning = false;

function getFileLimitWarningCopy() {
	return {
		title: i18n.ts._groupChat.imageLimit,
		text: i18n.tsx._groupChat.images({ n: MAX_NOTE_FILES }),
	};
}

async function notifyFileLimit() {
	if (showingFileLimitWarning) return;

	showingFileLimitWarning = true;

	try {
		const copy = getFileLimitWarningCopy();
		await os.alert({
			type: 'warning',
			title: copy.title,
			text: copy.text,
		});
	} finally {
		showingFileLimitWarning = false;
	}
}

function limitAdditionalAttachments<T>(items: T[]): T[] {
	const currentCount = files.value.length + uploader.items.value.length;
	const remaining = Math.max(0, MAX_NOTE_FILES - currentCount);
	if (items.length <= remaining) {
		return items;
	}

	const accepted = items.slice(0, remaining);
	notifyFileLimit();
	return accepted;
}

function enqueueLocalFiles(newFiles: File[]) {
	if (submitting.value) return;
	const media = $i.isAdmin ? newFiles : newFiles.filter(file => !file.type || /^(image|video)\//.test(file.type) || file.type === 'application/octet-stream');
	if (media.length !== newFiles.length) void os.alert({ type: 'warning', text: i18n.ts._mediaManager.only });
	const accepted = limitAdditionalAttachments(media);
	if (accepted.length === 0) return;
	uploader.addFiles(accepted);
}

function attachDriveFiles(driveFiles: Misskey.entities.DriveFile[]) {
	if (submitting.value) return;
	const existing = new Set(files.value.map(file => file.id));
	const unique = new Map(driveFiles.map(file => [file.id, file]));
	const accepted = limitAdditionalAttachments([...unique.values()].filter(file => !existing.has(file.id)));
	if (accepted.length === 0) return;
	files.value.push(...accepted);
}

function chooseFileFromPc() {
	if (props.mock) return;

	os.chooseFileFromPc({ multiple: true, accept: $i.isAdmin ? undefined : 'image/*,video/*' }).then(files => {
		if (files.length === 0) return;
		enqueueLocalFiles(files);
	});
}

function chooseFileFromDrive() {
	if (props.mock) return;

	chooseDriveFile({ multiple: true }).then(driveFiles => {
		attachDriveFiles(driveFiles);
	});
}

function detachFile(id: Misskey.entities.DriveFile['id']) {
	files.value = files.value.filter(x => x.id !== id);
}

function updateFileSensitive(file: Misskey.entities.DriveFile, isSensitive: boolean) {
	if (props.mock) {
		emit('fileChangeSensitive', file.id, isSensitive);
	}
	files.value[files.value.findIndex(x => x.id === file.id)].isSensitive = isSensitive;
}

function updateFileName(file: Misskey.entities.DriveFile, name: Misskey.entities.DriveFile['name']) {
	files.value[files.value.findIndex(x => x.id === file.id)].name = name;
}

function updateQueuedFiles(items: UploaderItem[]) {
	if (submitting.value) return;
	uploader.items.value = items;
}

function setVisibility() {
	if (targetChannel.value) {
		visibility.value = 'public';
		localOnly.value = true; // TODO: チャンネルが連合するようになった折には消す
		return;
	}

	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkVisibilityPicker.vue')), {
		currentVisibility: audience.value,
		anchorElement: visibilityButton.value,
		audienceLimit: audienceLimit.value,
		reply: !!replyTargetNote.value,
	}, {
		changeVisibility: v => {
			const selected = splitAudience(v);
			privateAudience.value = selected.privateAudience;
			visibility.value = selected.visibility;
			if (!props.mock && prefer.s.rememberNoteVisibility) {
				store.set('visibility', v);
			}
		},
		closed: () => dispose(),
	});
}

async function toggleLocalOnly() {
	if (targetChannel.value) {
		visibility.value = 'public';
		localOnly.value = true; // TODO: チャンネルが連合するようになった折には消す
		return;
	}

	const neverShowInfo = miLocalStorage.getItem('neverShowLocalOnlyInfo');

	if (!localOnly.value && neverShowInfo !== 'true') {
		const confirm = await os.actions({
			type: 'question',
			title: i18n.ts.disableFederationConfirm,
			text: i18n.ts.disableFederationConfirmWarn,
			actions: [
				{
					value: 'yes' as const,
					text: i18n.ts.disableFederationOk,
					primary: true,
				},
				{
					value: 'neverShow' as const,
					text: `${i18n.ts.disableFederationOk} (${i18n.ts.neverShow})`,
					danger: true,
				},
				{
					value: 'no' as const,
					text: i18n.ts.cancel,
				},
			],
		});
		if (confirm.canceled) return;
		if (confirm.result === 'no') return;

		if (!props.mock && confirm.result === 'neverShow') {
			miLocalStorage.setItem('neverShowLocalOnlyInfo', 'true');
		}
	}

	localOnly.value = !localOnly.value;
	if (!props.mock && prefer.s.rememberNoteVisibility) {
		store.set('localOnly', localOnly.value);
	}
}

async function toggleReactionAcceptance() {
	const select = await os.select({
		title: i18n.ts.reactionAcceptance,
		items: [
			{ value: null, label: i18n.ts.all },
			...(instance.federation === 'none' ? [] : [{ value: 'likeOnlyForRemote' as const, label: i18n.ts.likeOnlyForRemote }]),
			{ value: 'nonSensitiveOnly' as const, label: i18n.ts.nonSensitiveOnly },
			...(instance.federation === 'none' ? [] : [{ value: 'nonSensitiveOnlyForLocalLikeOnlyForRemote' as const, label: i18n.ts.nonSensitiveOnlyForLocalLikeOnlyForRemote }]),
			{ value: 'likeOnly' as const, label: i18n.ts.likeOnly },
		],
		default: displayedAcceptance.value,
	});
	if (select.canceled) return;
	reactionAcceptance.value = select.result;
}

//#region その他の設定メニューpopup
function showOtherSettings() {
	let reactionAcceptanceIcon = 'ti ti-icons';
	let reactionAcceptanceCaption = '';

	switch (displayedAcceptance.value) {
		case 'likeOnly':
			reactionAcceptanceIcon = 'ti ti-heart _love';
			reactionAcceptanceCaption = i18n.ts.likeOnly;
			break;

		case 'likeOnlyForRemote':
			reactionAcceptanceIcon = 'ti ti-heart-plus';
			reactionAcceptanceCaption = i18n.ts.likeOnlyForRemote;
			break;

		case 'nonSensitiveOnly':
			reactionAcceptanceCaption = i18n.ts.nonSensitiveOnly;
			break;

		case 'nonSensitiveOnlyForLocalLikeOnlyForRemote':
			reactionAcceptanceCaption = i18n.ts.nonSensitiveOnlyForLocalLikeOnlyForRemote;
			break;

		default:
			reactionAcceptanceCaption = i18n.ts.all;
			break;
	}

	const advanced: MenuItem[] = [{
		type: 'component',
		component: XTextCounter,
		props: {
			textLength: textLength,
		},
	}, { type: 'divider' }, {
		icon: reactionAcceptanceIcon,
		text: i18n.ts.reactionAcceptance,
		caption: reactionAcceptanceCaption,
		action: () => {
			toggleReactionAcceptance();
		},
	}];

	const menuItems: MenuItem[] = props.dialogMode ? [] : advanced;
	if (!props.mock && !isEditing.value) {
		if (!props.dialogMode) menuItems.push({ type: 'divider' });
		if (!props.dialogMode || canSaveAsServerDraft.value) menuItems.push({
			type: 'button',
			text: i18n.ts._communityViewing.saveCloud,
			icon: 'ti ti-cloud-upload',
			action: async () => {
				if (postAccount.value) return os.alert({ type: 'warning', text: labels.switchDraftAccount });
				if (!canSaveAsServerDraft.value) {
					return os.alert({
						type: 'error',
						text: i18n.ts._drafts.cannotCreateDraft,
					});
				}
				const key = draftKey.value;
				let upload = false;
				if (uploader.items.value.length > 0) {
					const choice = await os.select({
						title: i18n.tsx._communityContent.pendingCount({ count: uploader.items.value.length }),
						items: [
							{ value: 'upload', label: labels.uploadDraft },
							...(hasDraftContent.value ? [{ value: 'skip', label: labels.skipPending }] : []),
						],
						default: 'upload',
					});
					if (choice.canceled || key !== draftKey.value || !canSaveAsServerDraft.value) return;
					upload = choice.result === 'upload';
				}
				submitting.value = true;
				savingCloudDraft.value = true;
				try {
					if (upload) {
						try {
							await uploadFiles();
						} catch {
							// uploadFile already displays the specific error.
							return;
						}
						if (uploader.items.value.length > 0) return;
					}
					if (!hasDraftContent.value || key !== draftKey.value) return;
					const result = await saveServerDraft().catch(() => null); // apiWithDialog shows the error.
					if (result && key === draftKey.value) {
						serverRevision.value = 'createdDraft' in result ? result.createdDraft.revision : result.updatedDraft.revision;
					}
					if (result && 'createdDraft' in result && key === draftKey.value) {
						serverDraftId.value = result.createdDraft.id;
						try {
							const drafts = readDrafts();
							if (drafts[key]?.ownerId === $i.id) {
								drafts[key].data.cloudRevision = serverRevision.value;
								drafts[draftKey.value] = drafts[key];
								delete drafts[key];
								miLocalStorage.setItemAsJson('drafts', drafts);
							}
						} catch {
							draftStatus.value = 'failed';
						}
					}
					if (result) saveDraft();
				} finally {
					savingCloudDraft.value = false;
					submitting.value = false;
				}
			},
		});

		if (!retiredDestination.value && $i.policies.scheduledNoteLimit > 0) {
			menuItems.push({
				icon: 'ti ti-calendar-time',
				text: i18n.ts.schedulePost + '...',
				action: () => {
					schedule();
				},
			});
		}
	}

	if (!isEditing.value && !targetChannel.value && audienceLimit.value !== 'specified' && !props.specified) {
		advanced.push({
			icon: 'ti ti-mail',
			text: i18n.ts._visibility.specified,
			action: () => {
				privateAudience.value = undefined;
				visibility.value = 'specified';
				addVisibleUser();
			},
		});
		if (instance.federation !== 'none' && visibility.value !== 'specified' && !inheritedLocalOnly.value && !isLocalOnlyForcedByReplyVisible.value) {
			advanced.push({
				icon: 'ti ti-rocket-off',
				text: i18n.ts._community.localOnly,
				caption: effectiveLocalOnly.value ? i18n.ts.enabled : i18n.ts.disabled,
				action: toggleLocalOnly,
			});
		}
	}
	advanced.push({ type: 'divider' }, {
		icon: 'ti ti-trash',
		text: i18n.ts.reset,
		danger: true,
		action: async () => {
			if (props.mock) return;
			const { canceled } = await os.confirm({
				type: 'warning',
				danger: true,
				okText: i18n.ts.reset,
				text: i18n.ts.resetAreYouSure,
			});
			if (canceled) return;
			clear({ resetHashtags: true });
		},
	});

	if (props.dialogMode) {
		if (canAddReplyVisible.value) advanced.unshift({ icon: 'ti ti-lock', text: i18n.ts.replyVisible, action: insertReplyVisible });
		advanced.unshift({ icon: 'ti ti-cloud-download', text: i18n.ts.fromDrive, action: chooseFileFromDrive });
		if (showAddMfmFunction.value) advanced.push({ icon: 'ti ti-palette', text: i18n.ts.addMfmFunction, action: insertMfmFunction });
		if (postFormActions.length) advanced.push({ icon: 'ti ti-plug', text: i18n.ts.plugins, action: showActions });
		if (!targetChannel.value) advanced.push({ icon: 'ti ti-help-circle', text: i18n.ts._postForm.showHowToUse, action: showTour });
		if (!isEditing.value && (!isConversation.value || poll.value)) menuItems.unshift({ icon: 'ti ti-chart-bar', text: poll.value ? i18n.ts.remove + ' · ' + i18n.ts.poll : i18n.ts.poll, action: togglePoll });
		if (!props.workEssay) menuItems.unshift({ icon: 'ti ti-eye-off', text: useCw.value ? i18n.ts.remove + ' · ' + i18n.ts.useCw : i18n.ts.useCw, action: () => { useCw.value = !useCw.value; } });
		if (isConversation.value) {
			if (!isEditing.value && !poll.value) advanced.unshift({ icon: 'ti ti-chart-bar', text: i18n.ts.poll, action: togglePoll });
			menuItems.unshift({ icon: 'ti ti-star', text: i18n.ts._kuping.insertWork, action: insertWork });
			if (!withHashtags.value) menuItems.unshift({ icon: 'ti ti-hash', text: i18n.ts._community.topic, action: toggleTopics });
		}
		if (!canOpenCreator.value && !props.instant && !props.mock && !restoreFailed.value) menuItems.push({ icon: 'ti ti-file-pencil', text: i18n.ts._communityViewing.draftBox, action: openDraftBox });
		menuItems.push({ type: 'parent', icon: 'ti ti-adjustments', text: i18n.ts._community.advanced, children: advanced });
	}
	os.popupMenu(menuItems, otherSettingsButton.value, props.dialogMode ? { menuTitle: i18n.ts._communityViewing.moreTools } : undefined);
}
//#endregion

function pushVisibleUser(user: Misskey.entities.UserLite) {
	if (!visibleUsers.value.some(u => u.username === user.username && u.host === user.host)) {
		visibleUsers.value.push(user);
	}
}

function addVisibleUser() {
	os.selectUser().then(user => {
		pushVisibleUser(user);

		if (!authoredText.value.toLowerCase().includes(`@${user.username.toLowerCase()}`)) {
			text.value = `@${Misskey.acct.toString(user)} ${text.value}`;
		}
	});
}

function removeVisibleUser(id: string) {
	visibleUsers.value = visibleUsers.value.filter(u => u.id !== id);
}

function clear(options: { resetHashtags?: boolean } = {}) {
	emojiOpen.value = false;
	essayTitle.value = '';
	text.value = '';
	cw.value = null;
	files.value = [];
	poll.value = null;
	quoteId.value = null;
	scheduledAt.value = null;
	if (options.resetHashtags) {
		hashtags.value = '';
		withHashtags.value = false;
	}
	uploader.reset();
}

function onKeydown(ev: KeyboardEvent) {
	// justEndedComposition.value is for Safari, which keyDown occurs after compositionend.
	// ev.isComposing is for another browsers.
	if (justEndedComposition.value || ev.isComposing) return;
	if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && canPost.value) post();
	if (ev.key === 'Escape') emit('esc');
}

function onKeyup(ev: KeyboardEvent) {
	justEndedComposition.value = false;
}

function onCompositionUpdate(ev: CompositionEvent) {
	imeText.value = ev.data;
}

function onCompositionEnd(ev: CompositionEvent) {
	imeText.value = '';
	justEndedComposition.value = true;
}

const pastedFileName = 'yyyy-MM-dd HH-mm-ss [{{number}}]';

async function onPaste(ev: ClipboardEvent) {
	if (props.mock) return;
	if (ev.clipboardData == null) return;

	let pastedFiles: File[] = [];
	for (const { item, i } of Array.from(ev.clipboardData.items, (data, x) => ({ item: data, i: x }))) {
		if (item.kind === 'file') {
			const file = item.getAsFile();
			if (!file) continue;
			const lio = file.name.lastIndexOf('.');
			const ext = lio >= 0 ? file.name.slice(lio) : '';
			const formattedName = `${formatTimeString(new Date(file.lastModified), pastedFileName).replace(/{{number}}/g, `${i + 1}`)}${ext}`;
			const renamedFile = new File([file], formattedName, { type: file.type });
			pastedFiles.push(renamedFile);
		}
	}
	if (pastedFiles.length > 0) {
		ev.preventDefault();
		enqueueLocalFiles(pastedFiles);
		return;
	}

	const paste = ev.clipboardData.getData('text');

	const pastedId = pastedNoteId(paste, url);
	if (!renoteTargetNote.value && !quoteId.value && pastedId) {
		ev.preventDefault();

		const { canceled } = await os.confirm({
			type: 'info',
			text: i18n.ts.quoteQuestion,
		});

		if (canceled) {
			textEditorEl.value?.replaceSelection(paste);
			return;
		}

		quoteId.value = pastedId;
		return;
	}

	if ($i.isAdmin && paste.length > 1000) {
		ev.preventDefault();

		const { canceled } = await os.confirm({
			type: 'info',
			text: i18n.ts.attachAsFileQuestion,
		});

		if (canceled) {
			textEditorEl.value?.replaceSelection(paste);
			return;
		}

		const fileName = formatTimeString(new Date(), pastedFileName).replace(/{{number}}/g, '0');
		const file = new File([paste], `${fileName}.txt`, { type: 'text/plain' });
		enqueueLocalFiles([file]);
	}
}

function onDragover(ev: DragEvent) {
	if (ev.dataTransfer == null) return;
	if (ev.dataTransfer.items[0] == null) return;

	const isFile = ev.dataTransfer.items[0].kind === 'file';
	if (isFile || checkDragDataType(ev, ['driveFiles'])) {
		ev.preventDefault();
		draghover.value = true;
		switch (ev.dataTransfer.effectAllowed) {
			case 'all':
			case 'uninitialized':
			case 'copy':
			case 'copyLink':
			case 'copyMove':
				ev.dataTransfer.dropEffect = 'copy';
				break;
			case 'linkMove':
			case 'move':
				ev.dataTransfer.dropEffect = 'move';
				break;
			default:
				ev.dataTransfer.dropEffect = 'none';
				break;
		}
	}
}

function onDragenter() {
	draghover.value = true;
}

function onDragleave() {
	draghover.value = false;
}

function onDrop(ev: DragEvent): void {
	draghover.value = false;
	if (submitting.value) {
		ev.preventDefault();
		return;
	}

	// ファイルだったら
	if (ev.dataTransfer && ev.dataTransfer.files.length > 0) {
		ev.preventDefault();
		enqueueLocalFiles(Array.from(ev.dataTransfer.files));
		return;
	}

	//#region ドライブのファイル
	{
		const droppedData = getDragData(ev, 'driveFiles');
		if (droppedData != null) {
			attachDriveFiles(droppedData);
			ev.preventDefault();
		}
	}
	//#endregion
}

// Persist uncertainty before sending. A reload must not silently enable a second send.
let publication: { key: string; id: string } | undefined;

function beginPublication() {
	if (props.instant || props.mock) return true;
	publication = { key: draftKey.value, id: genId() };
	try {
		writeDraft(publication.id);
		draftStatus.value = 'saved';
		return true;
	} catch {
		publication = undefined;
		draftStatus.value = 'failed';
		void os.alert({ type: 'warning', text: labels.failed });
		return false;
	}
}

function finishPublication(success: boolean) {
	const sent = publication;
	publication = undefined;
	if (!sent) return;
	try {
		const drafts = readDrafts();
		const current = drafts[sent.key];
		// Another tab may have continued writing while this request was pending.
		if (current?.data.publicationId !== sent.id) return;
		if (success) {
			delete drafts[sent.key];
			draftStatus.value = null;
		} else {
			delete current.data.publicationId;
			current.data.publishUnknown = publishUnknown.value;
		}
		miLocalStorage.setItemAsJson('drafts', drafts);
	} catch {
		draftStatus.value = 'failed';
		if (success) void os.alert({ type: 'warning', text: i18n.ts._communitySearch.storageError });
	}
}

function saveDraft() {
	if (publication || props.instant || props.mock || restoringDraft.value || restoreFailed.value) return;

	try {
		writeDraft();
		draftStatus.value = 'saved';
	} catch {
		draftStatus.value = 'failed';
	}
}

function writeDraft(publicationId?: string) {
	const draftsData = readDrafts();

	if (!publicationId && !isEditing.value && !serverDraftId.value && !draftText.value.trim() && !cw.value && !files.value.length && !poll.value && !quoteId.value && !publishUnknown.value && !(withHashtags.value && hashtags.value)) {
		if (draftsData[draftKey.value]) {
			delete draftsData[draftKey.value];
			miLocalStorage.setItem('drafts', JSON.stringify(draftsData));
		}
		return;
	}

	draftsData[draftKey.value] = {
		updatedAt: new Date().toISOString(),
		ownerId: $i.id,
		channelId: targetChannel.value?.id,
		replyId: replyTargetNote.value?.id,
		renoteId: renoteTargetNote.value?.id,
		data: {
			cloudRevision: serverRevision.value,
			hashtags: withHashtags.value ? hashtags.value : '',
			text: draftText.value,
			essayTitle: essayTitle.value || undefined,
			useCw: useCw.value,
			cw: cw.value,
			visibility: visibility.value,
			privateAudience: privateAudience.value,
			localOnly: effectiveLocalOnly.value,
			files: files.value,
			poll: poll.value,
			...(!privateAudience.value && visibleUsers.value.length > 0 ? { visibleUserIds: visibleUsers.value.map(x => x.id) } : {}),
			quoteId: quoteId.value,
			reactionAcceptance: reactionAcceptance.value,
			scheduledAt: scheduledAt.value,
			publicationId,
			publishUnknown: publicationId != null || publishUnknown.value,
			editRevision: isEditing.value ? editRevision : undefined,
		},
	};

	miLocalStorage.setItem('drafts', JSON.stringify(draftsData));
}

async function saveServerDraft(options: {
	isActuallyScheduled?: boolean;
} = {}) {
	// A legacy local copy has no proof of the current cloud revision.
	const update = serverDraftId.value != null && serverRevision.value != null;
	const payload = {
		text: options.isActuallyScheduled ? composedText.value : draftText.value,
		cw: useCw.value ? cw.value || null : null,
		visibility: visibility.value,
		privateAudience: privateAudience.value,
		localOnly: effectiveLocalOnly.value,
		hashtag: !options.isActuallyScheduled && withHashtags.value ? hashtags.value : '',
		fileIds: files.value.map(f => f.id),
		poll: poll.value,
		visibleUserIds: privateAudience.value ? [] : visibleUsers.value.map(x => x.id),
		renoteId: renoteTargetNote.value ? renoteTargetNote.value.id : quoteId.value ? quoteId.value : null,
		replyId: replyTargetNote.value ? replyTargetNote.value.id : null,
		channelId: targetChannel.value ? targetChannel.value.id : null,
		reactionAcceptance: reactionAcceptance.value,
		scheduledAt: scheduledAt.value,
		isActuallyScheduled: options.isActuallyScheduled ?? false,
	};
	return update
		? os.apiWithDialog('notes/drafts/update', { ...payload, privateAudience: payload.privateAudience ?? null, draftId: serverDraftId.value!, ifRevision: serverRevision.value })
		: os.apiWithDialog('notes/drafts/create', payload);
}

function isAnnoying(text: string): boolean {
	return text.includes('$[x2') ||
		text.includes('$[x3') ||
		text.includes('$[x4') ||
		text.includes('$[scale') ||
		text.includes('$[position');
}

async function uploadFiles() {
	uploadsCollapsed.value = false;
	uploadCount.value = uploader.items.value.length;
	try {
		await uploader.upload();
	} catch (err) {
		// The uploader displays the error. Keep failed files in the queue and stop before publishing.
		if (!uploader.items.value.some(item => item.uploadFailed)) throw err;
		return;
	}

	for (const uploadedItem of uploader.items.value.filter(x => x.uploaded != null)) {
		files.value.push(uploadedItem.uploaded!);
		uploader.removeItem(uploadedItem);
	}
}

function readyToPublish() {
	if (!matchesSession($i, () => miLocalStorage.getItemAsJson('account'))) {
		window.location.reload();
		return false;
	}
	return !offline.value && window.navigator.onLine !== false;
}

async function post(ev?: PointerEvent) {
	if (!canPost.value || !readyToPublish()) return;
	saveDraft();
	if (postAccount.value && (scheduledAt.value != null || serverDraftId.value != null)) {
		await os.alert({ type: 'warning', text: labels.switchDraftAccount });
		return;
	}
	submitting.value = true;
	try {
		if (ev != null) {
			const el = (ev.currentTarget ?? ev.target) as HTMLElement | null;

			if (el && prefer.s.animation) {
				const rect = el.getBoundingClientRect();
				const x = rect.left + (el.offsetWidth / 2);
				const y = rect.top + (el.offsetHeight / 2);
				const { dispose } = os.popup(MkRippleEffect, { x, y }, {
					end: () => dispose(),
				});
			}
		}

		if (scheduledAt.value != null) {
			if (uploader.items.value.some(x => x.uploaded == null)) {
				await uploadFiles();

				// アップロード失敗したものがあったら中止
				if (uploader.items.value.some(x => x.uploaded == null)) {
					return;
				}
			}

			if (!readyToPublish()) return;
			if (!beginPublication()) return;
			try {
				await saveServerDraft({ isActuallyScheduled: true });
			} catch (err) {
				const code = (err as { code?: string } | null)?.code;
				publishUnknown.value = typeof code !== 'string' || code === 'INTERNAL_ERROR';
				finishPublication(false);
				return;
			}
			clear();
			await nextTick();
			finishPublication(true);
			serverDraftId.value = null;
			emit('posted');
			return;
		}

		if (props.mock) return;

		if (hasReplyVisibleContentInText.value && !canAddReplyVisible.value) {
			os.alert({
				type: 'error',
				text: i18n.ts._reviewUi.editLimit,
			});
			return;
		}

		if (visibility.value === 'public' && (
			(useCw.value && cw.value != null && cw.value.trim() !== '' && isAnnoying(cw.value)) || // CWが迷惑になる場合
		((!useCw.value || cw.value == null || cw.value.trim() === '') && authoredText.value.trim() !== '' && isAnnoying(authoredText.value)) // CWが無い かつ 本文が迷惑になる場合
		)) {
			const { canceled, result } = await os.actions({
				type: 'warning',
				text: i18n.ts.thisPostMayBeAnnoying,
				actions: [{
					value: 'home',
					text: i18n.ts.thisPostMayBeAnnoyingHome,
					primary: true,
				}, {
					value: 'cancel',
					text: i18n.ts.thisPostMayBeAnnoyingCancel,
				}, {
					value: 'ignore',
					text: i18n.ts.thisPostMayBeAnnoyingIgnore,
				}],
			});

			if (canceled) return;
			if (result === 'cancel') return;
			if (result === 'home') {
				visibility.value = 'home';
			}
		}

		if (uploader.items.value.some(x => x.uploaded == null)) {
			await uploadFiles();

			// アップロード失敗したものがあったら中止
			if (uploader.items.value.some(x => x.uploaded == null)) {
				return;
			}
		}

		let postData = {
			text: composedText.value || null,
			fileIds: files.value.length > 0 || isEditing.value ? files.value.map(f => f.id) : undefined,
			replyId: replyTargetNote.value ? replyTargetNote.value.id : undefined,
			renoteId: renoteTargetNote.value ? renoteTargetNote.value.id : quoteId.value ? quoteId.value : undefined,
			channelId: targetChannel.value ? targetChannel.value.id : undefined,
			poll: poll.value,
			cw: useCw.value ? cw.value || null : null,
			localOnly: effectiveLocalOnly.value,
			visibility: visibility.value,
			privateAudience: privateAudience.value,
			visibleUserIds: visibility.value === 'specified' && !privateAudience.value ? visibleUsers.value.map(u => u.id) : undefined,
			reactionAcceptance: reactionAcceptance.value,
		};

		// plugin
		const notePostInterruptors = getPluginHandlers('note_post_interruptor');
		if (notePostInterruptors.length > 0) {
			for (const interruptor of notePostInterruptors) {
				try {
					postData = await interruptor.handler(deepClone(postData)) as typeof postData;
				} catch (err) {
					console.error(err);
				}
			}
		}

		let token: string | undefined = undefined;

		if (postAccount.value) {
			const storedAccounts = await getAccounts();
			const storedAccount = storedAccounts.find(x => x.id === postAccount.value?.id);
			if (storedAccount && storedAccount.token != null) {
				token = storedAccount.token;
			} else {
				await os.alert({
					type: 'error',
					text: 'cannot find the token of the selected account.',
				});
				return;
			}
		}

		if (!readyToPublish()) return;
		if (!beginPublication()) return;
		posting.value = true;
		const handleSuccess = (updatedNote?: Misskey.entities.Note, createdNote?: Misskey.entities.Note) => {
			if (props.freezeAfterPosted) {
				posted.value = true;
			} else if (!isEditing.value) {
				clear();
			}

			nextTick(() => {
				finishPublication(true);
				posting.value = false;
				postAccount.value = null;

				if (updatedNote) {
					globalEvents.emit('noteUpdated', updatedNote);
					emit('posted');
					return;
				}

				globalEvents.emit('notePosted', createdNote!);
				if (createdNote?.visibility === 'public' && !createdNote.renoteId && !createdNote.channelId) props.workEssay?.onPublished(createdNote.text ?? '');
				emit('posted');

				if (postData.text && postData.visibility === 'public' && !postData.cw && !postData.text.includes('$[replyVisible') && createdNote?.userId === $i.id) {
					const hashtags_ = mfm.parse(postData.text).map(x => x.type === 'hashtag' && x.props.hashtag).filter(x => x) as string[];
					recentHashtags.value = recentTopics($i.id, hashtags_);
				}

				incNotesCount();
				if (notesCount === 1) {
					claimAchievement('notes1');
				}

				const text = postData.text ?? '';
				const lowerCase = text.toLowerCase();
				if ((lowerCase.includes('love') || lowerCase.includes('❤')) && lowerCase.includes('misskey')) {
					claimAchievement('iLoveMisskey');
				}
				if ([
					'https://youtu.be/Efrlqw8ytg4',
					'https://www.youtube.com/watch?v=Efrlqw8ytg4',
					'https://m.youtube.com/watch?v=Efrlqw8ytg4',

					'https://youtu.be/XVCwzwxdHuA',
					'https://www.youtube.com/watch?v=XVCwzwxdHuA',
					'https://m.youtube.com/watch?v=XVCwzwxdHuA',

					'https://open.spotify.com/track/3Cuj0mZrlLoXx9nydNi7RB',
					'https://open.spotify.com/track/7anfcaNPQWlWCwyCHmZqNy',
					'https://open.spotify.com/track/5Odr16TvEN4my22K9nbH7l',
					'https://open.spotify.com/album/5bOlxyl4igOrp2DwVQxBco',
				].some(url => text.includes(url))) {
					claimAchievement('brainDiver');
				}

				if (renoteTargetNote.value && (renoteTargetNote.value.userId === $i.id) && text.length > 0) {
					claimAchievement('selfQuote');
				}

				const date = new Date();
				const h = date.getHours();
				const m = date.getMinutes();
				const s = date.getSeconds();
				if (h >= 0 && h <= 3) {
					claimAchievement('postedAtLateNight');
				}
				if (m === 0 && s === 0) {
					claimAchievement('postedAt0min0sec');
				}

				if (serverDraftId.value != null) {
					if (serverRevision.value != null && createdNote?.userId === $i.id) {
						void cleanPublishedDraft($i.id, serverDraftId.value, serverRevision.value);
					}
					serverRevision.value = undefined;
					serverDraftId.value = null;
				}
			});
		};

		const handleError = (err: { message?: string; id?: string; code?: string }) => {
			posting.value = false;
			publishUnknown.value = typeof err?.code !== 'string' || err.code === 'INTERNAL_ERROR' || sendController.signal.aborted;
			finishPublication(false);
			os.alert({
				type: publishUnknown.value ? 'warning' : 'error',
				text: err?.code === 'TEMPORARILY_RESTRICTED' ? i18n.ts._discipline.restricted : err?.code === 'NOTE_VERSION_CONFLICT' ? i18n.ts._community.versionConflict : publishUnknown.value ? i18n.ts._community.publishUnknown : err.message ?? i18n.ts.somethingHappened,
			});
		};

		const sendController = new AbortController();
		const sendTimeout = window.setTimeout(() => sendController.abort(), 30000);
		if (isEditing.value) {
			await misskeyApi('notes/update', {
				noteId: props.editNote!.id,
				updateMode: 'patch',
				...postData,
				expectedRevision: editRevision,
			}, token, sendController.signal).then((res) => {
				if (!res?.updatedNote?.id || res.updatedNote.id !== props.editNote?.id) throw new Error('Invalid update response');
				handleSuccess(res.updatedNote, undefined);
			}).catch(handleError).finally(() => window.clearTimeout(sendTimeout));
		} else {
			await misskeyApi('notes/create', postData, token, sendController.signal).then((res) => {
				if (!res?.createdNote?.id) throw new Error('Invalid create response');
				handleSuccess(undefined, res.createdNote);
			}).catch(handleError).finally(() => window.clearTimeout(sendTimeout));
		}
	} finally { submitting.value = false; }
}

async function confirmPublishChecked() {
	const confirmation = await os.confirm({ type: 'question', text: i18n.ts._community.publishUnknown });
	if (!confirmation.canceled) {
		publishUnknown.value = false;
		saveDraft();
	}
}

const creatorRouter = useRouter();
const canOpenCreator = computed(() => props.dialogMode && !props.instant && !props.mock && !isEditing.value &&
	!props.workEssay && !serverDraftId.value && !scheduledAt.value && audience.value === 'public' && !replyTargetNote.value && !renoteTargetNote.value && !targetChannel.value && !postAccount.value &&
	!restoringDraft.value && !restoreFailed.value && !submitting.value && !composedText.value && !files.value.length &&
	!poll.value && !useCw.value && !quoteId.value && !uploader.items.value.length);

function openCreator(path: '/gallery/new' | '/pages/new') {
	if (!canOpenCreator.value) return;
	cancel();
	creatorRouter.push(path);
}

function cancel() {
	emit('cancel');
}

function insertMention() {
	os.selectUser({ localOnly: effectiveLocalOnly.value, includeSelf: true }).then(user => {
		textEditorEl.value?.replaceSelection('@' + Misskey.acct.toString(user) + ' ');
	});
}

function sanitizeReplyVisibleContent(value: string) {
	return value.trim().replaceAll(']', '］');
}

function openReplyVisibleDialog(defaultValue: string): Promise<{ canceled: true } | { canceled: false; result: string }> {
	return new Promise(resolve => {
		const { dispose } = os.popup(MkPostFormReplyVisibleDialog, {
			defaultValue,
		}, {
			done: result => {
				resolve(result);
			},
			closed: () => dispose(),
		});
	});
}

function insertWork() {
	if (!textEditorEl.value || submitting.value || posted.value || restoringDraft.value || restoreFailed.value) return;
	const { end } = getTextSelectionRange();
	const before = text.value;
	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkPostWorkPicker.vue')), {}, {
		selected: async work => {
			if (before !== text.value || submitting.value || posted.value) return;
			const link = url + '/works/' + work.id;
			const tag = topicNames([work.tag])[0];
			if (tag && !usedTopics.value.has(tag)) addTopic(tag);
			if (before.includes(link)) return;
			const title = work.title.replace(/[\[\]\r\n]/g, '') || i18n.ts._kuping.name;
			const insert = (end && before[end - 1] !== '\n' ? '\n' : '') + '[' + title + '](' + link + ')\n';
			text.value = before.slice(0, end) + insert + before.slice(end);
			await nextTick();
			textEditorEl.value?.setSelectionRange(end + insert.length, end + insert.length);
		},
		closed: () => dispose(),
	});
}

async function insertReplyVisible() {
	if (textEditorEl.value == null) return;

	const selection = getTextSelectionRange();
	const pos = Math.min(selection.start, selection.end);
	const posEnd = Math.max(selection.start, selection.end);
	const selectedText = text.value.substring(pos, posEnd);
	const dialogResult = await openReplyVisibleDialog(selectedText);

	if (dialogResult.canceled) return;

	const content = sanitizeReplyVisibleContent(dialogResult.result);
	if (content === '') {
		return;
	}

	const insert = `$[replyVisible ${content}]`;
	text.value = `${text.value.substring(0, pos)}${insert}${text.value.substring(posEnd)}`;
	nextTick(() => {
		textEditorEl.value?.focus();
		textEditorEl.value?.setSelectionRange(pos + insert.length, pos + insert.length);
	});
}

async function editReplyVisible(payload: { start: number; end: number; content: string }) {
	if (textEditorEl.value == null) return;

	const dialogResult = await openReplyVisibleDialog(payload.content);
	if (dialogResult.canceled) return;

	const content = sanitizeReplyVisibleContent(dialogResult.result);
	if (content === '') {
		return;
	}

	const insert = `$[replyVisible ${content}]`;
	text.value = `${text.value.substring(0, payload.start)}${insert}${text.value.substring(payload.end)}`;
	nextTick(() => {
		textEditorEl.value?.focus();
		textEditorEl.value?.setSelectionRange(payload.start + insert.length, payload.start + insert.length);
	});
}

async function insertMfmFunction(ev: PointerEvent) {
	if (textEditorEl.value == null) return;
	const selection = getTextSelectionRange();
	let pos = selection.start;
	let posEnd = selection.end;
	mfmFunctionPicker(
		ev.currentTarget ?? ev.target,
		(tag) => {
			if (pos === posEnd) {
				text.value = `${text.value.substring(0, pos)}$[${tag} ]${text.value.substring(pos)}`;
				pos += tag.length + 3;
				posEnd = pos;
			} else {
				text.value = `${text.value.substring(0, pos)}$[${tag} ${text.value.substring(pos, posEnd)}]${text.value.substring(posEnd)}`;
				pos += tag.length + 3;
				posEnd = pos;
			}
		},
		() => {
			nextTick(() => {
				if (textEditorEl.value) {
					textEditorEl.value.focus();
					textEditorEl.value.setSelectionRange(pos, posEnd);
				}
			});
		},
	);
}

function showActions(ev: PointerEvent) {
	os.popupMenu(postFormActions.map(action => ({
		text: action.title,
		action: () => {
			action.handler({
				text: text.value,
				cw: cw.value,
			}, (key, value) => {
				if (typeof key !== 'string' || typeof value !== 'string') return;
				if (key === 'text') { text.value = value; }
				if (key === 'cw') { useCw.value = value !== null; cw.value = value; }
			});
		},
	})), ev.currentTarget ?? ev.target);
}

const postAccount = ref<Misskey.entities.UserDetailed | null>(null);

async function resolveRecipients(ids: string[] = []) {
	const users = ids.length ? await misskeyApi('users/show', { userIds: ids }) : [];
	if (ids.some(id => !users.some(user => user.id === id))) throw new Error('Missing draft recipient');
	return users;
}

async function restoreDeviceDraft({ data }: StoredDrafts[string]) {
	const users = await resolveRecipients(data.visibleUserIds);
	serverRevision.value = data.cloudRevision;
	visibleUsers.value = users;
	publishUnknown.value = data.publishUnknown ?? false;
	const restored = restoreEssay(data.text, props.workEssay?.footer, data.essayTitle);
	essayTitle.value = restored.title ?? '';
	text.value = restored.body;
	hashtags.value = data.hashtags ?? '';
	withHashtags.value = !!data.hashtags;
	useCw.value = data.useCw;
	cw.value = data.cw;
	visibility.value = data.visibility;
	privateAudience.value = data.privateAudience;
	localOnly.value = data.localOnly;
	files.value = (data.files ?? []).filter(Boolean);
	poll.value = data.poll ?? null;
	quoteId.value = data.quoteId;
	reactionAcceptance.value = data.reactionAcceptance;
	scheduledAt.value = data.scheduledAt ?? null;
}

async function restoreCloudDraft(draft: Misskey.entities.NoteDraft) {
	if (!isRestorableDraft(draft, $i.id) || isEditing.value || draft.fileIds.some((id, index) => draft.files?.[index]?.id !== id)) throw new Error('Unavailable draft');
	const copy = readDrafts()[`cloud:${draft.id}:${$i.id}`];
	const useCopy = copy != null && copy.ownerId === $i.id && !(await os.confirm({ type: 'question', text: i18n.ts._community.draftConflict })).canceled;
	if (useCopy) {
		await restoreDeviceDraft(copy);
	} else {
		visibleUsers.value = await resolveRecipients(draft.visibleUserIds);
		publishUnknown.value = false;
		essayTitle.value = '';
		text.value = draft.text ?? '';
		useCw.value = draft.cw != null;
		cw.value = draft.cw ?? null;
		visibility.value = draft.visibility;
		privateAudience.value = draft.privateAudience;
		localOnly.value = draft.localOnly;
		files.value = draft.files ?? [];
		hashtags.value = draft.hashtag ?? '';
		withHashtags.value = !!draft.hashtag;
		quoteId.value = draft.renoteId;
		reactionAcceptance.value = draft.reactionAcceptance;
		scheduledAt.value = draft.scheduledAt;
		poll.value = null;
		if (draft.poll) {
			await nextTick();
			poll.value = {
				choices: draft.poll.choices,
				multiple: draft.poll.multiple,
				expiresAt: draft.poll.expiresAt ? new Date(draft.poll.expiresAt).getTime() : null,
				expiredAfter: draft.poll.expiredAfter ?? null,
			};
		}
	}
	uploader.reset();
	postAccount.value = null;
	serverDraftId.value = draft.id;
	if (!useCopy) serverRevision.value = draft.revision;
	renoteTargetNote.value = draft.renote ?? null;
	replyTargetNote.value = draft.reply ?? null;
	targetChannel.value = draft.channel ?? null;
}

function showDraftsDialog(scheduled: boolean) {
	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkNoteDraftsDialog.vue')), {
		scheduled,
	}, {
		restore: async draft => {
			if (submitting.value || restoringDraft.value) return;
			if (draftText.value || cw.value || files.value.length || poll.value || quoteId.value || hashtags.value || uploader.items.value.length) {
				if ((await os.confirm({ type: 'warning', text: i18n.ts.overwriteContentConfirm })).canceled) return;
			}
			restoringDraft.value = true;
			try {
				await restoreCloudDraft(draft);
				restoreFailed.value = false;
			} catch {
				await os.alert({ type: 'warning', text: i18n.ts._community.draftUnavailable });
			} finally {
				await nextTick();
				restoringDraft.value = false;
			}
		},
		cancel: () => {

		},
		closed: () => {
			dispose();
		},
	});
}

async function openAccountMenu(ev: PointerEvent) {
	if (props.mock) return;

	const items = await getAccountMenu({
		withExtraOperation: false,
		includeCurrentAccount: true,
		active: postAccount.value != null ? postAccount.value.id : $i.id,
		onChoose: (account) => {
			if (submitting.value || restoringDraft.value) return;
			if (account.id === $i.id) {
				postAccount.value = null;
			} else {
				postAccount.value = account;
			}
		},
	});

	os.popupMenu([{
		type: 'button',
		text: i18n.ts._drafts.listDrafts,
		icon: 'ti ti-cloud-download',
		action: () => {
			showDraftsDialog(false);
		},
	}, {
		type: 'button',
		text: i18n.ts._drafts.listScheduledNotes,
		icon: 'ti ti-clock-down',
		action: () => {
			showDraftsDialog(true);
		},
	}, { type: 'divider' }, ...items], (ev.currentTarget ?? ev.target ?? undefined) as HTMLElement | undefined);
}

function showPerUploadItemMenu(item: UploaderItem, ev: MouseEvent | PointerEvent | KeyboardEvent) {
	const menu = uploader.getMenu(item);
	os.popupMenu(menu, ev.currentTarget ?? ev.target);
}

function showPerUploadItemMenuViaContextmenu(item: UploaderItem, ev: PointerEvent) {
	const menu = uploader.getMenu(item);
	os.contextMenu(menu, ev);
}

async function schedule() {
	const { canceled, result } = await os.inputDatetime({
		title: i18n.ts.schedulePost,
	});
	if (canceled) return;
	if (result.getTime() <= Date.now()) return;

	scheduledAt.value = result.getTime();
}

function cancelSchedule() {
	scheduledAt.value = null;
}

function showTour() {
	const textEditorRoot = textEditorEl.value?.getRootEl?.() ?? textEditorEl.value?.rootEl ?? null;

	if (textEditorRoot == null ||
		footerEl.value == null ||
		accountMenuEl.value == null ||
		visibilityButton.value == null ||
		otherSettingsButton.value == null ||
		submitButtonEl.value == null) {
		return;
	}

	startTour([{
		element: textEditorRoot,
		title: i18n.ts._postForm._howToUse.content_title,
		description: i18n.ts._postForm._howToUse.content_description,
	}, {
		element: footerEl.value,
		title: i18n.ts._postForm._howToUse.toolbar_title,
		description: i18n.ts._postForm._howToUse.toolbar_description,
	}, {
		element: accountMenuEl.value,
		title: i18n.ts._postForm._howToUse.account_title,
		description: i18n.ts._postForm._howToUse.account_description,
	}, {
		element: visibilityButton.value,
		title: i18n.ts._postForm._howToUse.visibility_title,
		description: i18n.ts._postForm._howToUse.visibility_description,
	}, {
		element: otherSettingsButton.value,
		title: i18n.ts._postForm._howToUse.menu_title,
		description: i18n.ts._postForm._howToUse.menu_description,
	}, {
		element: submitButtonEl.value,
		title: i18n.ts._postForm._howToUse.submit_title,
		description: i18n.ts._postForm._howToUse.submit_description,
	}]).then(() => {
		closeTip('postForm');
	});
}

function preventDraftLoss(event: BeforeUnloadEvent) {
	event.preventDefault();
	event.returnValue = true;
}

watch(() => !props.mock && (submitting.value || posting.value || draftStatus.value === 'failed' || uploader.items.value.length > 0), (protect, _, cleanup) => {
	if (!protect) return;
	window.addEventListener('beforeunload', preventDraftLoss);
	cleanup(() => window.removeEventListener('beforeunload', preventDraftLoss));
}, { immediate: true });

watch(publishUnknown, unknown => { if (unknown) revealEnd(); });

onMounted(() => {
	if (props.dialogMode) window.visualViewport?.addEventListener('resize', revealCaret);
	if (textEditorEl.value) textAutocomplete = new Autocomplete(textEditorEl.value.getAutocompleteTarget(), text);
	if (hashtagsInputEl.value) hashtagAutocomplete = new Autocomplete(hashtagsInputEl.value, hashtags);

	void initializeDraft().then(async () => {
		await nextTick();
		if (restoreFailed.value || !textEditorEl.value) return;
		if (props.autofocus && props.initialAction !== 'emoji') focus();
		// Open the requested tool only after restoring the account's draft.
		if (props.initialAction === 'topic') {
			editingTopics.value = true;
			withHashtags.value = true;
			await nextTick();
			hashtagsInputEl.value?.focus();
		} else if (props.initialAction === 'emoji') {
			toggleEmoji();
		} else if (props.initialAction === 'media') {
			chooseFileFromPc();
		}
	});
});

watchForDraft();

async function initializeDraft() {
	restoringDraft.value = true;
	restoreFailed.value = false;
	try {
		if (props.initialDraft) {
			await restoreCloudDraft(props.initialDraft);
			return;
		}

		if (!props.instant && !props.mention && (!props.specified || limitedRecipient.value) && !props.mock) {
			const saved = readDrafts()[draftKey.value];
			if (saved && (!saved.ownerId || saved.ownerId === $i.id)) {
				const stale = isEditing.value && saved.data.editRevision !== editRevision;
				if (!stale || !(await os.confirm({
					type: 'warning',
					title: i18n.ts._drafts.restoreFromDraft,
					text: i18n.ts._community.restoreOlderDraft,
				})).canceled) {
					await restoreDeviceDraft(saved);
					draftStatus.value = 'saved';
					return;
				}
			}
		}

		const init = props.initialNote;
		if (init) {
			visibleUsers.value = await resolveRecipients(init.visibleUserIds);
			text.value = init.text ?? '';
			useCw.value = init.cw != null;
			cw.value = init.cw ?? null;
			visibility.value = init.visibility;
			privateAudience.value = init.privateAudience;
			localOnly.value = init.localOnly ?? false;
			files.value = init.files ?? [];
			if (init.poll) {
				poll.value = {
					choices: init.poll.choices.map(x => x.text),
					multiple: init.poll.multiple,
					expiresAt: init.poll.expiresAt ? new Date(init.poll.expiresAt).getTime() : null,
					expiredAfter: null,
				};
			}
			quoteId.value = renoteTargetNote.value?.id ?? null;
			reactionAcceptance.value = init.reactionAcceptance;
		} else if (replyTargetNote.value && visibility.value === 'specified' && !privateAudience.value) {
			const target = replyTargetNote.value;
			const recipients = await resolveRecipients(target.visibleUserIds?.filter(id => id !== $i.id && id !== target.userId));
			for (const user of recipients) pushVisibleUser(user);
			if (target.userId !== $i.id) pushVisibleUser(target.user);
		}
	} catch {
		restoreFailed.value = true;
	} finally {
		await nextTick();
		restoringDraft.value = false;
	}
}

onBeforeUnmount(() => {
	window.visualViewport?.removeEventListener('resize', revealCaret);
	window.cancelAnimationFrame(caretFrame);
	uploader.abortAll();
	if (textAutocomplete) {
		textAutocomplete.detach();
	}
	if (cwAutocomplete) {
		cwAutocomplete.detach();
	}
	if (hashtagAutocomplete) {
		hashtagAutocomplete.detach();
	}
});

async function openDraftBox() {
	if (props.mock || props.instant || submitting.value || restoringDraft.value || restoreFailed.value) return;
	if (draftStatus.value === 'failed') {
		await os.alert({ type: 'warning', text: labels.failed });
		return;
	}
	emit('draftBox');
}

async function retryUpload() {
	if (submitting.value || !uploader.readyForUpload.value) return;
	submitting.value = true;
	try {
		await uploadFiles();
	} finally {
		submitting.value = false;
	}
}

async function canClose() {
	if (submitting.value || posting.value || savingCloudDraft.value || (props.quick && restoringDraft.value)) return false;
	if (draftStatus.value === 'failed') {
		const { canceled } = await os.confirm({ type: 'warning', text: labels.failed, danger: true, okText: i18n.ts.discard });
		if (canceled) return false;
	}
	if (!uploader.allItemsUploaded.value) {
		const { canceled } = await os.confirm({
			type: 'warning',
			danger: true,
			text: i18n.ts._postForm.quitInspiteOfThereAreUnuploadedFilesConfirm,
			okText: i18n.ts._communityViewing.discardPendingFiles,
			cancelText: i18n.ts.cancel,
		});
		if (canceled) return false;
	}

	return true;
}

defineExpose({
	dismissEmoji,
	focus,
	clear,
	abortUploader: () => uploader.abortAll(),
	canClose,
});
</script>

<style lang="scss" module>
.unknown { margin: 12px var(--compose-pad, 0px); }
.checkPost {
	display: flex;
	flex-wrap: wrap;
	gap: 0 20px;
	align-items: center;
	> * { display: inline-flex; align-items: center; min-height: 44px; }
}
.uploadAction { color: var(--MI_THEME-accent); }

.root {
	position: relative;
	container-type: inline-size;
}

//#region header
.header {
	z-index: 1000;
	min-height: 50px;
	display: flex;
	flex-wrap: nowrap;
	gap: 4px;
}

.headerLeft {
	display: flex;
	flex: 1;
	flex-wrap: nowrap;
	align-items: center;
	gap: 6px;
	padding-left: 12px;
}

.avatar {
	display: block;
	width: 28px;
	height: 28px;
	margin: auto;
	object-fit: cover;
}

.headerRight {
	display: flex;
	min-height: 48px;
	font-size: 0.9em;
	flex-wrap: nowrap;
	align-items: center;
	margin-left: auto;
	gap: 4px;
	overflow: clip;
	padding-left: 4px;
}

.submit {
	margin: 12px 12px 12px 6px;
	vertical-align: bottom;

	&:focus-visible {
		outline: none;

		> .submitInner {
			outline: 2px solid var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
			outline-offset: -4px;
		}
	}

	&:disabled {
		opacity: 0.7;
	}

	&.posting {
		cursor: wait;
	}

	&:not(:disabled):is(:hover, :active) > .submitInner {
		background: var(--MI_THEME-primaryButtonHover, var(--MI_THEME-accent));
	}
}

.colorBar {
	position: absolute;
	top: 0px;
	left: 12px;
	width: 5px;
	height: 100% ;
	border-radius: 999px;
	pointer-events: none;
}

.submitInner {
	padding: 0 12px;
	line-height: 34px;
	font-weight: bold;
	border-radius: 6px;
	min-width: 90px;
	box-sizing: border-box;
	color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
	background: var(--MI_THEME-primaryButton, var(--MI_THEME-accent));
}

.headerRightItem {
	margin: 0;
	padding: 8px;
	border-radius: 6px;

	&:hover {
		background: light-dark(rgba(0, 0, 0, 0.05), rgba(255, 255, 255, 0.05));
	}

	&:disabled {
		background: none;
	}

	&.danger {
		color: var(--MI_THEME-error);
	}
}

.closeButton {
	margin-right: 12px;
}

.feedback, .trends {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 0 14px;
	font-size: .86em;

	button {
		flex: none;
		min-height: 40px;
		color: var(--MI_THEME-accent);
	}
}

.feedback {
	justify-content: space-between;

	button[aria-pressed=true] {
		font-weight: bold;
		background: var(--MI_THEME-accentedBg);
		border-radius: 16px;
		padding-inline: 10px;
	}
}

.trends {
	overflow-x: auto;
	white-space: nowrap;
}

.audience {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	padding: 8px 16px 12px;
	font-size: 0.88em;

	button {
		display: flex;
		gap: 5px;
		align-items: center;
		min-height: 36px;
		padding: 6px 10px;
		border-radius: 18px;
		background: var(--MI_THEME-buttonBg);

		&:disabled {
			opacity: 1;
		}

		&:enabled:hover {
			background: var(--MI_THEME-buttonHoverBg);
		}

		&.localOnly {
			color: var(--MI_THEME-accent);
			background: color-mix(in srgb, var(--MI_THEME-accent) 12%, transparent);
		}
	}
}
//#endregion

.targetNote {
	padding: 0 20px 16px 20px;
}

.withQuote {
	margin: 0 0 8px 0;
	color: var(--MI_THEME-accent);
}

.toSpecified, .visibleUsers, .visibleUser {
	display: flex;
	align-items: center;
	gap: 8px;
}

.toSpecified {
	padding: 6px 24px;
	margin-bottom: 8px;

	> span { flex: none; }

	button {
		flex: none;
		width: 36px;
		height: 36px;
		border-radius: 50%;
	}
}

.visibleUsers {
	min-width: 0;
	flex-wrap: wrap;
	font-size: .93rem;
}

.visibleUser {
	min-width: 0;
	padding-inline-start: 10px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-accentedBg);
	overflow-wrap: anywhere;
}

.hasNotSpecifiedMentions {
	margin: 0 20px 16px 20px;
}

.scheduledAt {
	margin: 0 20px 16px 20px;
}

.showHowToUse {
	margin: 0 20px 16px 20px;
}

.cw,
.hashtags,
.text {
	display: block;
	box-sizing: border-box;
	padding: 0 24px;
	margin: 0;
	width: 100%;
	font-size: 110%;
	border: none;
	border-radius: 0;
	background: transparent;
	color: var(--MI_THEME-fg);
	font-family: inherit;

	&:focus {
		outline: none;
	}

	&:disabled {
		opacity: 0.5;
	}
}

.cwOuter {
	width: 100%;
	position: relative;
}

.cw {
	z-index: 1;
	padding-bottom: 8px;
	border-bottom: solid 0.5px var(--MI_THEME-divider);
}

.cwTextCount {
	position: absolute;
	top: 0;
	right: 2px;
	padding: 2px 6px;
	font-size: .9em;
	color: var(--MI_THEME-warn);
	border-radius: 6px;
	max-width: 100%;
	min-width: 1.6em;
	text-align: center;

	&.cwTextOver {
		color: var(--MI_THEME-error);
	}
}

.hashtags {
	z-index: 1;
	padding-top: 8px;
	padding-bottom: 8px;
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.textOuter {
	width: 100%;
	position: relative;

	&.withCw {
		padding-top: 8px;
	}
}

.text {
	max-width: 100%;
	min-width: 100%;
	width: 100%;
	min-height: 90px;
	max-height: 500px;
	overflow: auto;
}

.textCount {
	position: absolute;
	top: 0;
	right: 2px;
	padding: 4px 6px;
	font-size: .9em;
	color: var(--MI_THEME-warn);
	border-radius: 6px;
	min-width: 1.6em;
	text-align: center;

	&.textOver {
		color: var(--MI_THEME-error);
	}
}

.footer {
	padding: 0 16px 12px;
}

.footerLeft {
	display: grid;
	grid-template-columns: repeat(6, minmax(0, 1fr));
	padding-top: 6px;
	border-top: 1px solid var(--MI_THEME-divider);
}

.footerButton[aria-expanded=true] { color: var(--MI_THEME-accent); }

.dialog .emojiPanel {
	height: clamp(120px, min(35dvh, var(--compose-viewport, 100dvh) - 270px), 288px);
}

.quick .footerLeft {
	grid-template-columns: repeat(7, minmax(0, 1fr));
}

.footerButton {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 4px;
	min-height: 52px;
	border-radius: 10px;

	i {
		font-size: 1.25em;
	}

	span {
		max-width: 100%;
		font-size: 12px;
	}

	&:hover {
		background: var(--MI_THEME-panelHighlight);
	}

	&.footerButtonActive {
		color: var(--MI_THEME-accent);
	}
}

.options {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	padding: 8px 0;

	button {
		min-height: 38px;
		font-size: 0.88em;
		padding: 6px 10px;
		border-radius: 10px;
		background: var(--MI_THEME-buttonBg);

		&:hover {
			background: var(--MI_THEME-buttonHoverBg);
		}

		&[aria-pressed="true"] {
			color: var(--MI_THEME-accent);
		}
	}
}

@container (max-width: 500px) {
	.headerRight {
		font-size: .9em;
	}

	.submit {
		margin: 8px 8px 8px 4px;
	}

	.closeButton {
		margin-right: 8px;
	}

	.toSpecified {
		padding: 6px 16px;
	}

	.cw,
	.hashtags,
	.text {
		padding: 0 16px;
	}

	.text {
		min-height: 80px;
	}

	.footer {
		padding: 0 8px 8px 8px;
	}
}

@container (max-width: 350px) {
	.footer {
		font-size: 0.9em;
	}

	.headerRight {
		gap: 0;
	}

}

.pending { padding: 12px; }
.dialog {
	--compose-pad: 26px;
	display: flex;
	flex-direction: column;
	max-height: calc(100dvh - 64px);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	overflow: clip;
	box-sizing: border-box;

	.header {
		flex: none;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		min-height: 64px;
		padding: 0 22px;
		border-bottom: 1px solid var(--MI_THEME-divider);
	}
	.heading { grid-column: 2; font-size: 16px; }
	.closeButton { margin-inline-start: -10px; width: 44px; height: 44px; font-size: 18px; }
	.headerRight { justify-self: end; align-items: center; }
	.submit {
		margin: 0;
		min-height: 44px;

		&:disabled[aria-busy=false] {
			opacity: 1;
			.submitInner {
				color: var(--MI_THEME-muted, var(--MI_THEME-fg));
				background: var(--MI_THEME-bg);
			}
		}
	}
	.submitInner {
		min-width: 82px;
		border-radius: 24px;
		font-size: 14px;
		line-height: 38px;
	}

	.editorBody {
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
		padding-block: 22px;
	}
	.identity {
		float: inline-start;
		max-width: 47%;
		margin-inline-start: var(--compose-pad);
	}
	.headerLeft {
		padding: 0;
		button { display: flex; align-items: center; min-width: 0; text-align: start; gap: 12px; }
		button > span { display: grid; min-width: 0; gap: 3px; font-size: 12px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
		strong { font-size: 14px; color: var(--MI_THEME-fg); }
	}
	.avatar { width: 42px; height: 42px; flex: none; }
	.audience {
		min-height: 42px;
		justify-content: end;
		padding: 0 var(--compose-pad) 18px 6px;
		button {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			min-height: var(--MI-actionHeight);
			padding: 4px 12px;
			font-size: 13px;
			strong { font-weight: 500; }
		}
	}
	.text, .cw, .hashtags { padding-inline: var(--compose-pad); font-size: 16px; line-height: 1.75; }
	.text { min-height: 130px; max-height: none; }
	.targetNote {
		margin: 0 var(--compose-pad) 14px;
		padding: 12px;
		border-radius: 12px;
		background: var(--MI_THEME-bg);
		overflow-wrap: anywhere;
		[data-media-layout] {
			max-width: min(100%, 240px);
			margin-inline: 0;
		}
		[data-media-layout="single"] {
			max-width: min(100%, var(--single-ratio, 1.5) * clamp(90px, 20dvh, 174px));
		}
	}
	.hashtags {
		width: calc(100% - 2 * var(--compose-pad));
		margin-inline: var(--compose-pad);
		border: 0;
		border-radius: 12px;
		background: var(--MI_THEME-bg);
		padding: 8px 14px;
		&::placeholder { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); opacity: 1; }
		&:focus { box-shadow: inset 0 0 0 2px var(--MI_THEME-accent); }
	}
	.pending { padding: 0 var(--compose-pad); }
	.topicChips, .trends {
		display: flex;
		gap: 7px;
		padding-inline: var(--compose-pad);
		font-size: 12px;
		button {
			padding-inline: 12px;
			background: var(--MI_THEME-bg);
			color: var(--MI_THEME-fg);
			border-radius: 20px;
			min-height: var(--MI-actionHeight);
			overflow-wrap: anywhere;
		}
	}
	.topicChips {
		flex-wrap: wrap;
		margin-block: 10px 12px;
		button {
			max-width: 100%;
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			min-height: 34px;
		}
	}
	.trends {
		margin-top: 14px;
		flex-wrap: wrap;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		button { max-width: 100%; white-space: normal; }
	}
	.footer { flex: none; padding: 0; }
	.footerLeft {
		padding: 0 12px;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		justify-content: space-between;
		align-items: center;
		min-height: 56px;
		button[aria-pressed=true] {
			color: var(--MI_THEME-accent);
			background: var(--MI_THEME-accentedBg);
			border-radius: 24px;
		}
	}
	.footerButton {
		min-height: 44px;
		font-size: 15px;
		span { display: none; }
		@container (min-width: 540px) {
			flex-direction: row;
			gap: 6px;
			span { display: block; min-width: 0; font-size: 13px; }
		}
	}
	@media (hover: none) {
		.footerButton:not([aria-pressed=true]):hover { background: transparent; }
	}
	.footerLeft.conversationTools {
		grid-template-columns: none;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
	}
	.creatorLinks { display: flex; gap: 14px; flex-wrap: wrap; }
	.length.textOver { color: var(--MI_THEME-error); }
	.length { margin-inline-start: auto; white-space: nowrap; font-size: 12px; font-variant-numeric: tabular-nums; }
	.feedback {
		flex-wrap: wrap;
		button { min-height: 44px; }
		border-top: 1px solid var(--MI_THEME-divider);
		background: var(--MI_THEME-bg);
		padding: 0 var(--compose-pad) env(safe-area-inset-bottom, 0px);
		min-height: 44px;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		font-size: 12px;
		span { overflow-wrap: anywhere; }
		&:has(> :only-child:empty) {
			min-height: 0;
			border-top: 0;
			background: transparent;
		}
	}

	@media (max-width: 600px), (max-height: 500px) and (pointer: coarse) {
		--compose-pad: 17px;
		max-height: 100dvh;
		padding-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px);
		.header {
			padding: env(safe-area-inset-top, 0px) 15px 0;
			min-height: 55px;
		}
		.submitInner { min-width: 68px; line-height: 35px; }
		.editorBody { padding-block: 18px; }
		.audience { padding-bottom: 12px; }
		.text { min-height: clamp(72px, var(--compose-viewport, 100dvh) - 346px, 142px); }
		.topicChips { margin-block: 13px 16px; }
		.closeButton { margin: 0 0 0 -11px; }
	}
	@media (max-height: 500px) and (pointer: coarse) {
		.header { min-height: 44px; }
		.editorBody { padding-block: 6px; }
		.footerLeft { min-height: 44px; }
		.footer { max-height: 45%; overflow-y: auto; }
	}
	@container (max-width: 480px) {
		.footerLeft {
			padding: 0 5px;
			grid-template-columns: repeat(6, minmax(0, 1fr));
			min-height: 52px;
		}
	}
}

.backToEditor {
	background: var(--MI_THEME-primaryButton, var(--MI_THEME-accent));
	color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
	display: block;
	width: 100%;
	min-height: 46px;
	margin-block: 28px;
	border-radius: 24px;
}
.uploadList {
	padding-block-start: 16px;
	overflow: auto;
	padding-inline: var(--compose-pad);
	margin-bottom: 12px;
	> div {
		display: flex;
		gap: 12px;
		align-items: center;
		padding-block: 12px;
		border-bottom: 1px solid var(--MI_THEME-divider);
	}
	span { flex: 1; min-width: 0; }
	small { display: block; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); margin-top: 6px; }
	progress { width: 100%; height: 6px; accent-color: var(--MI_THEME-accent); }
	> div > button { padding: 10px 14px; border-radius: 24px; color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); }
}
.uploadThumb {
	width: 60px;
	height: 60px;
	object-fit: cover;
	border-radius: 10px;
	overflow: clip;
}

.essay {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: center;
	padding: 0 16px 10px;
	gap: 4px 12px;
	overflow-wrap: anywhere;

	strong { color: var(--MI_THEME-accent); }
	button {
		min-height: 36px;
		padding: 0 12px;
		border-radius: 20px;
		background: var(--MI_THEME-bg);
		&[aria-pressed=true] {
			color: var(--MI_THEME-accent);
			background: var(--MI_THEME-accentedBg);
			font-weight: bold;
		}
	}
	input {
		grid-column: 1 / -1;
		min-width: 0;
		padding: 12px 0;
		border: 0;
		border-bottom: 1px solid var(--MI_THEME-divider);
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 17px;
		font-weight: bold;
		&:focus { border-color: var(--MI_THEME-accent); }
	}

	small {
		grid-column: 1 / -1;
		line-height: 1.5;
	}
}
</style>
