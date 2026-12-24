/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EventEmitter } from 'eventemitter3';
import * as Misskey from 'misskey-js';
import { onBeforeUnmount } from 'vue';

export const chatCollectionScopes = [
	'members',
	'requests',
	'invitations',
	'bans',
	'counts',
	'joiningRooms',
	'ownedRooms',
	'myRequests',
	'myInvitations',
] as const;

export type ChatCollectionScope = typeof chatCollectionScopes[number];

export type ChatRoomUpdatedPayload = {
	roomId: string;
	patch: Partial<Misskey.entities.ChatRoom>;
};

export type ChatRoomCollectionsInvalidatedPayload = {
	roomId?: string;
	scopes: ChatCollectionScope[];
};

export type ChatHomeInvalidationPayload = {
	reason: string;
	roomId?: string;
	scopes?: ChatCollectionScope[];
};

type Events = {
	authorExcluded: (id: string) => void;
	communityTopicsChanged: (tags: string[]) => void;
	followConfirmed: (userId: string) => void;
	chatJoinRequestResolved: (payload: { roomId: string; accepted: boolean }) => void;
	abuseReportSubmitted: () => void;
	abuseReportCount: (count: number) => void;
	clientNotification: (notification: Misskey.entities.Notification) => void;
	galleryDeleted: (userId: string) => void;
	galleryUpdated: (post: Misskey.entities.GalleryPost) => void;
	galleryBookmarkChanged: (id: string, saved: boolean) => void;
	gallerySeriesSaved: (key: string, saved: boolean) => void;
	notePosted: (note: Misskey.entities.Note) => void;
	noteUpdated: (note: Misskey.entities.Note) => void;
	myReactionChanged: (noteId: string, reaction: string | null) => void;
	favoriteChanged: (noteId: string, saved: boolean) => void;
	workCalendarChanged: (origin: symbol) => void;
	discussionRead: (noteId: string, commentId: string) => void;
	noteDeleted: (noteId: Misskey.entities.Note['id']) => void;
	noteRemovedFromClip: (clipId: string, noteId: string) => void;
	noteRemovedFromAntenna: (antennaId: Misskey.entities.Antenna['id'], noteId: Misskey.entities.Note['id']) => void;
	driveFileCreated: (file: Misskey.entities.DriveFile) => void;
	driveFilesUpdated: (files: Misskey.entities.DriveFile[]) => void;
	driveFilesDeleted: (files: Misskey.entities.DriveFile[]) => void;
	driveFoldersUpdated: (folders: Misskey.entities.DriveFolder[]) => void;
	driveFoldersDeleted: (folders: Misskey.entities.DriveFolder[]) => void;
	chatRoomUpdated: (payload: ChatRoomUpdatedPayload) => void;
	chatRoomCollectionsInvalidated: (payload: ChatRoomCollectionsInvalidatedPayload) => void;
	chatHomeInvalidated: (payload: ChatHomeInvalidationPayload) => void;
};

export const globalEvents = new EventEmitter<Events>();

export function useGlobalEvent<T extends keyof Events>(
	event: T,
	callback: EventEmitter.EventListener<Events, T>,
): void {
	globalEvents.on(event, callback);
	onBeforeUnmount(() => {
		globalEvents.off(event, callback);
	});
}
