/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, shallowRef, triggerRef } from 'vue';
import * as Misskey from 'misskey-js';
import type { ComputedRef, Ref, ShallowRef, UnwrapRef } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';

const MAX_ITEMS = 30;
const MAX_QUEUE_ITEMS = 100;
const FIRST_FETCH_LIMIT = 15;
const SECOND_FETCH_LIMIT = 30;

export type MisskeyEntity = {
	id: string;
	createdAt: string;
	_shouldInsertAd_?: boolean;
};

type AbsEndpointType = {
	req: unknown;
	res: unknown;
};

type FilterByEpRes<E extends Record<string, AbsEndpointType>> = {
	[K in keyof E]: E[K]['res'] extends Array<{ id: string }> ? K : never
}[keyof E];
export type PaginatorCompatibleEndpointPaths = FilterByEpRes<Misskey.Endpoints>;
export type PaginatorCompatibleEndpoints = {
	[K in PaginatorCompatibleEndpointPaths]: Misskey.Endpoints[K];
};

export type ExtractorFunction<P extends IPaginator, T> = (item: UnwrapRef<P['items']>[number]) => T;

export interface IPaginator<T = unknown, _T = T & MisskeyEntity> {
	/**
	 * 外部から直接操作しないでください
	 */
	items: Ref<_T[]> | ShallowRef<_T[]>;
	queuedAheadItemsCount: Ref<number>;
	countQueued?(matches: (item: _T) => boolean): number;
	fetching: Ref<boolean>;
	fetchingOlder: Ref<boolean>;
	fetchingNewer: Ref<boolean>;
	canFetchOlder: Ref<boolean>;
	canFetchNewer: Ref<boolean>;
	canSearch: boolean;
	error: Ref<boolean>;
	fetchOlderFailed: Ref<boolean>;
	fetchNewerFailed: Ref<boolean>;
	computedParams: ComputedRef<Misskey.Endpoints[PaginatorCompatibleEndpointPaths]['req'] | null | undefined> | null;
	initialId: MisskeyEntity['id'] | null;
	initialDate: number | null;
	initialDirection: 'newer' | 'older';
	noPaging: boolean;
	searchQuery: Ref<null | string>;
	order: Ref<'newest' | 'oldest'>;

	init(options?: { allowPartial?: boolean; keepUntilSuccess?: boolean }): Promise<void>;
	reload(): Promise<void>;
	fetchOlder(): Promise<void>;
	fetchOlderBatch(limit: number): Promise<void>;
	fetchNewer(options?: { toQueue?: boolean; timeline?: boolean }): Promise<void>;
	trim(trigger?: boolean): void;
	unshiftItems(newItems: (_T)[]): void;
	pushItems(oldItems: (_T)[]): void;
	prepend(item: _T): void;
	enqueue(item: _T): boolean;
	releaseQueue(ordered?: boolean): void;
	removeItem(id: string): void;
	updateItem(id: string, updater: (item: _T) => _T): void;
}

export class Paginator<
	Endpoint extends PaginatorCompatibleEndpointPaths,
	E extends PaginatorCompatibleEndpoints[Endpoint] = PaginatorCompatibleEndpoints[Endpoint],
	T extends E['res'][number] & MisskeyEntity = E['res'][number] & MisskeyEntity,
	SRef extends boolean = false,
> implements IPaginator {
	/**
	 * 外部から直接操作しないでください
	 */
	public items: SRef extends true ? ShallowRef<T[]> : Ref<T[]>;

	public queuedAheadItemsCount = ref(0);
	public fetching = ref(true);
	public fetchingOlder = ref(false);
	public fetchingNewer = ref(false);
	public canFetchOlder = ref(false);
	public canFetchNewer = ref(false);
	public canSearch = false;
	public error = ref(false);
	public fetchOlderFailed = ref(false);
	public fetchNewerFailed = ref(false);
	private endpoint: Endpoint;
	private limit: number;
	private params: E['req'] | (() => E['req']);
	public computedParams: ComputedRef<E['req'] | null | undefined> | null;
	public initialId: MisskeyEntity['id'] | null = null;
	public initialDate: number | null = null;

	// 初回読み込み時、initialIdを基準にそれより新しいものを取得するか古いものを取得するか
	// newer: initialIdより新しいものを取得する
	// older: initialIdより古いものを取得する (default)
	public initialDirection: 'newer' | 'older';

	private readonly ranked: boolean;
	private offsetMode: boolean;
	public noPaging: boolean;
	public searchQuery = ref<null | string>('');
	private searchParamName: keyof E['req'] | 'search';
	private canFetchDetection: 'safe' | 'limit' | null = null;
	private aheadQueue: T[] = [];
	public countQueued(matches: (item: T) => boolean): number {
		return this.queuedAheadItemsCount.value ? this.aheadQueue.filter(matches).length : 0;
	}

	private useShallowRef: SRef;
	private generation = 0;
	private readonly requests = new Set<AbortController>();

	// Only an HTTP response can confirm that there is no gap before this ID.
	private timelineCursor?: string;
	private removedDuringFetch = new Set<string>();

	// 配列内の要素をどのような順序で並べるか
	// newest: 新しいものが先頭 (default)
	// oldest: 古いものが先頭
	// NOTE: このようなプロパティを用意してこっち側で並びを管理せずに、Setで持っておき参照者側が好きに並び変えるような設計の方がすっきりしそうなものの、Vueのレンダリングのたびに並び替え処理が発生することになったりしそうでパフォーマンス上の懸念がある
	public order: Ref<'newest' | 'oldest'>;

	constructor(endpoint: Endpoint, props: {
		limit?: number;
		params?: E['req'] | (() => E['req']);
		computedParams?: ComputedRef<E['req'] | null | undefined>;

		/**
		 * 検索APIのような、ページング不可なエンドポイントを利用する場合
		 * (そのようなAPIをこの関数で使うのは若干矛盾してるけど)
		 */
		noPaging?: boolean;

		offsetMode?: boolean;
		ranked?: boolean;

		initialId?: MisskeyEntity['id'];
		initialDate?: number | null;
		initialDirection?: 'newer' | 'older';

		order?: 'newest' | 'oldest';

		// 一部のAPIはさらに遡れる場合でもパフォーマンス上の理由でlimit以下の結果を返す場合があり、その場合はsafe、それ以外はlimitにすることを推奨
		canFetchDetection?: 'safe' | 'limit';

		useShallowRef?: SRef;

		canSearch?: boolean;
		searchParamName?: keyof E['req'];
	}) {
		this.endpoint = endpoint;
		this.ranked = props.ranked ?? false;
		this.useShallowRef = (props.useShallowRef ?? false) as SRef;
		if (this.useShallowRef) {
			this.items = shallowRef<T[]>([]);
		} else {
			this.items = ref<T[]>([]) as Ref<T[]>;
		}

		this.limit = props.limit ?? FIRST_FETCH_LIMIT;
		this.params = props.params ?? {};
		this.computedParams = props.computedParams ?? null;
		this.order = ref(props.order ?? 'newest');
		this.initialId = props.initialId ?? null;
		this.initialDate = props.initialDate ?? null;
		this.initialDirection = props.initialDirection ?? 'older';
		this.canFetchDetection = props.canFetchDetection ?? null;
		this.noPaging = props.noPaging ?? false;
		this.offsetMode = props.offsetMode ?? false;
		this.canSearch = props.canSearch ?? false;
		this.searchParamName = props.searchParamName ?? 'search';

		this.getNewestId = this.getNewestId.bind(this);
		this.getOldestId = this.getOldestId.bind(this);
		this.init = this.init.bind(this);
		this.reload = this.reload.bind(this);
		this.fetchOlder = this.fetchOlder.bind(this);
		this.fetchNewer = this.fetchNewer.bind(this);
		this.unshiftItems = this.unshiftItems.bind(this);
		this.pushItems = this.pushItems.bind(this);
		this.prepend = this.prepend.bind(this);
		this.enqueue = this.enqueue.bind(this);
		this.releaseQueue = this.releaseQueue.bind(this);
		this.removeItem = this.removeItem.bind(this);
		this.updateItem = this.updateItem.bind(this);
	}

	private async requestPage(data: E['req']): Promise<T[] | null> {
		const controller = new AbortController();
		this.requests.add(controller);
		const timeout = window.setTimeout(() => controller.abort(), 20000);
		try {
			const rows = await misskeyApi<T[]>(this.endpoint, data, undefined, controller.signal);
			if (controller.signal.aborted || !Array.isArray(rows) || !rows.every(row => typeof row?.id === 'string')) return null;
			return rows;
		} catch {
			return null;
		} finally {
			window.clearTimeout(timeout);
			this.requests.delete(controller);
		}
	}

	private getNewestId(): string | null | undefined {
		if (this.ranked) return this.items.value.at(this.order.value === 'oldest' ? -1 : 0)?.id;
		// 様々な要因により並び順は保証されないのでソートが必要
		if (this.aheadQueue.length > 0) {
			return this.aheadQueue.map(x => x.id).sort().at(-1);
		}
		return this.items.value.map(x => x.id).sort().at(-1);
	}

	private getOldestId(): string | null | undefined {
		if (this.ranked) return this.items.value.at(this.order.value === 'oldest' ? 0 : -1)?.id;
		// 様々な要因により並び順は保証されないのでソートが必要
		return this.items.value.map(x => x.id).sort().at(0);
	}

	public async init(options?: { allowPartial?: boolean; keepUntilSuccess?: boolean }): Promise<void> {
		const generation = ++this.generation;
		for (const request of this.requests) request.abort();
		const keep = options?.keepUntilSuccess && this.items.value.length > 0;
		const previousQueue = keep ? new Set(this.aheadQueue) : null;
		this.removedDuringFetch.clear();
		if (!keep) {
			this.timelineCursor = undefined;
			this.items.value = [];
			this.aheadQueue = [];
			this.queuedAheadItemsCount.value = 0;
		}
		this.fetching.value = true;
		this.fetchingOlder.value = false;
		this.fetchingNewer.value = false;
		this.fetchNewerFailed.value = false;
		this.fetchOlderFailed.value = false;

		const data: E['req'] = {
			...(typeof this.params === 'function' ? this.params() : this.params),
			...(this.computedParams ? this.computedParams.value : {}),
			...(this.searchQuery.value != null && this.searchQuery.value.trim() !== '' ? { [this.searchParamName]: this.searchQuery.value } : {}),
			limit: this.limit ?? FIRST_FETCH_LIMIT,
			allowPartial: options?.allowPartial ?? true,
			...((this.initialId == null && this.initialDate == null) && this.initialDirection === 'newer' ? {
				sinceId: '0',
			} : this.initialDirection === 'newer' ? {
				sinceId: this.initialId ?? undefined,
				sinceDate: this.initialDate ?? undefined,
			} : (this.initialId || this.initialDate) && this.initialDirection === 'older' ? {
				untilId: this.initialId ?? undefined,
				untilDate: this.initialDate ?? undefined,
			} : {}),
		};

		const apiRes = await this.requestPage(data);
		if (generation !== this.generation) return;

		if (apiRes == null) {
			this.error.value = !keep;
			this.fetchNewerFailed.value = !!keep;
			this.fetching.value = false;
			return;
		}

		// 逆順で返ってくるので
		if ((this.initialId || this.initialDate) && this.initialDirection === 'newer') {
			apiRes.reverse();
		}

		for (let i = 0; i < apiRes.length; i++) {
			const item = apiRes[i];
			if (i === 3) item._shouldInsertAd_ = true;
		}

		this.timelineCursor = apiRes[0]?.id;
		if (previousQueue) {
			this.items.value = apiRes.filter(row => !this.removedDuringFetch.has(row.id));
			this.aheadQueue = this.aheadQueue.filter(row => !previousQueue.has(row));
			this.queuedAheadItemsCount.value = this.aheadQueue.length;
		} else {
			this.pushItems(apiRes);
		}
		if (this.aheadQueue.length) {
			this.aheadQueue = this.aheadQueue.filter(item => !apiRes.some(row => row.id === item.id));
			this.queuedAheadItemsCount.value = this.aheadQueue.length;
		}

		if (this.canFetchDetection === 'limit') {
			if (apiRes.length < this.limit) {
				(this.initialDirection === 'older' ? this.canFetchOlder : this.canFetchNewer).value = false;
			} else {
				(this.initialDirection === 'older' ? this.canFetchOlder : this.canFetchNewer).value = true;
			}
		} else if (this.canFetchDetection === 'safe' || this.canFetchDetection == null) {
			if (apiRes.length === 0 || this.noPaging) {
				(this.initialDirection === 'older' ? this.canFetchOlder : this.canFetchNewer).value = false;
			} else {
				(this.initialDirection === 'older' ? this.canFetchOlder : this.canFetchNewer).value = true;
			}
		}

		this.error.value = false;
		this.fetching.value = false;
	}

	public reload(): Promise<void> {
		return this.init();
	}

	public fetchOlder(): Promise<void> {
		return this.fetchOlderBatch(SECOND_FETCH_LIMIT);
	}

	public async fetchOlderBatch(limit: number): Promise<void> {
		if (!this.canFetchOlder.value || this.fetching.value || this.fetchingOlder.value || this.items.value.length === 0) return;
		const generation = this.generation;
		this.fetchingOlder.value = true;
		const untilId = this.getOldestId();

		const data: E['req'] = {
			...(typeof this.params === 'function' ? this.params() : this.params),
			...(this.computedParams ? this.computedParams.value : {}),
			...(this.searchQuery.value != null && this.searchQuery.value.trim() !== '' ? { [this.searchParamName]: this.searchQuery.value } : {}),
			limit,
			...(this.offsetMode ? {
				offset: this.items.value.length,
			} : {
				untilId,
			}),
		};

		const apiRes = await this.requestPage(data);
		if (generation !== this.generation) return;

		this.fetchingOlder.value = false;
		// A live prepend may have trimmed the page this response would follow.
		if (!this.offsetMode && untilId !== this.getOldestId()) return;

		if (apiRes == null) {
			this.fetchOlderFailed.value = true;
			return;
		}

		this.fetchOlderFailed.value = false;

		for (let i = 0; i < apiRes.length; i++) {
			const item = apiRes[i];
			if (i === 10) item._shouldInsertAd_ = true;
		}

		if (this.order.value === 'oldest') {
			this.unshiftItems(apiRes.toReversed(), false);
		} else {
			this.pushItems(apiRes);
		}

		if (this.canFetchDetection === 'limit') {
			if (apiRes.length < FIRST_FETCH_LIMIT) {
				this.canFetchOlder.value = false;
			} else {
				this.canFetchOlder.value = true;
			}
		} else if (this.canFetchDetection === 'safe' || this.canFetchDetection == null) {
			if (apiRes.length === 0) {
				this.canFetchOlder.value = false;
			} else {
				this.canFetchOlder.value = true;
			}
		}
	}

	public async fetchNewer(options: {
		toQueue?: boolean;
		timeline?: boolean;
	} = {}): Promise<void> {
		if (this.fetching.value || this.fetchingNewer.value) return;
		const generation = this.generation;
		this.fetchingNewer.value = true;
		this.removedDuringFetch.clear();

		const data: E['req'] = {
			...(typeof this.params === 'function' ? this.params() : this.params),
			...(this.computedParams ? this.computedParams.value : {}),
			...(this.searchQuery.value != null && this.searchQuery.value.trim() !== '' ? { [this.searchParamName]: this.searchQuery.value } : {}),
			limit: options.timeline ? MAX_QUEUE_ITEMS : SECOND_FETCH_LIMIT,
			...(this.offsetMode ? {
				offset: this.items.value.length,
			} : {
				sinceId: options.timeline ? this.timelineCursor : this.getNewestId(),
			}),
		};

		let apiRes = await this.requestPage(data);
		if (generation !== this.generation) return;

		if (options.timeline && apiRes && apiRes.length >= MAX_QUEUE_ITEMS && this.timelineCursor) {
			// sinceId returns the oldest missing posts first. After a long absence,
			// rebase on the latest window; older posts stay accessible by scrolling.
			apiRes = await this.requestPage({ ...data, sinceId: undefined });
			if (generation !== this.generation) return;
		}

		this.fetchingNewer.value = false;

		this.fetchNewerFailed.value = apiRes == null;
		if (apiRes == null) return;
		if (apiRes.length === 0) {
			this.canFetchNewer.value = false;
			// 余計なre-renderを防止するためここで終了
			return;
		}

		if (options.timeline) {
			for (const row of apiRes) {
				if (!this.timelineCursor || row.id > this.timelineCursor) this.timelineCursor = row.id;
				if (!this.removedDuringFetch.has(row.id)) this.enqueue(row);
			}
			return;
		}

		if (options.toQueue) {
			this.aheadQueue.unshift(...apiRes.toReversed());
			if (this.aheadQueue.length > MAX_QUEUE_ITEMS) {
				this.aheadQueue = this.aheadQueue.slice(0, MAX_QUEUE_ITEMS);
			}
			this.queuedAheadItemsCount.value = this.aheadQueue.length;
		} else {
			if (this.order.value === 'oldest') {
				this.pushItems(apiRes);
			} else {
				this.unshiftItems(apiRes.toReversed(), false);
			}
		}

		if (this.canFetchDetection === 'limit') {
			if (apiRes.length < FIRST_FETCH_LIMIT) {
				this.canFetchNewer.value = false;
			} else {
				this.canFetchNewer.value = true;
			}
		}
		// canFetchDetectionが'safe'の場合・apiRes.length === 0 の場合は apiRes.length === 0 の場合に canFetchNewer.value = false になるが、
		// 余計な re-render を防ぐために上部で処理している。そのため、ここでは何もしない
	}

	public trim(trigger = true): void {
		if (this.items.value.length >= MAX_ITEMS) this.canFetchOlder.value = true;
		this.items.value = this.items.value.slice(0, MAX_ITEMS);
		if (this.useShallowRef && trigger) triggerRef(this.items);
	}

	public unshiftItems(newItems: T[], trim = true): void {
		if (newItems.length === 0) return; // これやらないと余計なre-renderが走る
		this.items.value.unshift(...newItems.filter(x => !this.items.value.some(y => y.id === x.id))); // ストリーミングやポーリングのタイミングによっては重複することがあるため
		if (trim) this.trim(true);
		if (this.useShallowRef) triggerRef(this.items);
	}

	public pushItems(oldItems: T[]): void {
		if (oldItems.length === 0) return; // これやらないと余計なre-renderが走る
		this.items.value.push(...oldItems);
		if (this.useShallowRef) triggerRef(this.items);
	}

	public prepend(item: T): void {
		if (this.items.value.some(x => x.id === item.id)) return;
		this.items.value.unshift(item);
		this.trim(false);
		if (this.useShallowRef) triggerRef(this.items);
	}

	public enqueue(item: T): boolean {
		if (this.items.value.some(row => row.id === item.id) || this.aheadQueue.some(row => row.id === item.id)) return false;
		this.aheadQueue.unshift(item);
		if (this.endpoint === 'notes/timeline' || this.endpoint === 'notes/local-timeline') {
			this.aheadQueue.sort((a, b) => a.id === b.id ? 0 : a.id > b.id ? -1 : 1);
		}
		if (this.aheadQueue.length > MAX_QUEUE_ITEMS) {
			this.aheadQueue.pop();
			triggerRef(this.queuedAheadItemsCount);
		}
		this.queuedAheadItemsCount.value = this.aheadQueue.length;
		return true;
	}

	public releaseQueue(ordered = false): void {
		if (this.aheadQueue.length === 0) return; // これやらないと余計なre-renderが走る
		if (ordered) {
			const rows = new Map([...this.aheadQueue, ...this.items.value].map(row => [row.id, row]));
			this.items.value = Array.from(rows.values()).sort((a, b) => a.id === b.id ? 0 : a.id > b.id ? -1 : 1);
			this.trim();
		} else {
			this.unshiftItems(this.aheadQueue);
		}
		this.aheadQueue = [];
		this.queuedAheadItemsCount.value = 0;
	}

	public removeItem(id: string): void {
		if (this.fetching.value || this.fetchingNewer.value) this.removedDuringFetch.add(id);
		this.aheadQueue = this.aheadQueue.filter(item => item.id !== id);
		this.queuedAheadItemsCount.value = this.aheadQueue.length;

		const index = this.items.value.findIndex(x => x.id === id);
		if (index !== -1) {
			this.items.value.splice(index, 1);
			if (this.useShallowRef) triggerRef(this.items);
		}
	}

	public updateItem(id: string, updater: (item: T) => T): void {
		// TODO: queueのも更新

		const index = this.items.value.findIndex(x => x.id === id);
		if (index !== -1) {
			const item = this.items.value[index]!;
			this.items.value[index] = updater(item);
			if (this.useShallowRef) triggerRef(this.items);
		}
	}
}
