/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as mfm from 'mfm-js';
import { workPath } from './work-path.js';
import { editorialParagraphs } from './editorial-paragraphs.js';

// unique without hash
// [ http://a/#1, http://a/#2, http://b/#3 ] => [ http://a/#1, http://b/#3 ]
const removeHash = (x: string) => x.replace(/#[^#]*$/, '');

// Match the same fragment grouping used when rendering inline cards.
export function hasInlinePreview(anchor: Element, url: string): boolean {
	const cards = anchor.closest('[data-preview-scope]')?.querySelectorAll(':scope > [data-inline-previews] > [data-preview-url]');
	if (!cards?.length) return false;
	const target = removeHash(url);
	return Array.from(cards).some(card => removeHash(card.getAttribute('data-preview-url') ?? '') === target);
}

export function extractUrlFromMfm(nodes: mfm.MfmNode[], respectSilentFlag = true): string[] {
	const urlNodes = mfm.extract(nodes, (node) => {
		return (node.type === 'url') || (node.type === 'link' && (!respectSilentFlag || !node.props.silent));
	}) as mfm.MfmUrl[];
	const seen = new Set<string>();
	const urls: string[] = [];
	for (const { props } of urlNodes) {
		const key = removeHash(props.url);
		if (seen.has(key)) continue;
		seen.add(key);
		urls.push(props.url);
	}
	return urls;
}

// Only an available local work card can replace an exact, bare URL line.
// External links remain part of the body regardless of preview loading or settings.
export function withoutPreviewLines(nodes: mfm.MfmNode[], readyWorks: ReadonlySet<string>): mfm.MfmNode[] {
	if (!readyWorks.size) return nodes;
	const result: mfm.MfmNode[] = [];
	let trimNext = false;
	for (const [i, node] of nodes.entries()) {
		const prev = nodes[i - 1];
		const next = nodes[i + 1];
		if (node.type === 'url' && readyWorks.has(node.props.url) && workPath(node.props.url) &&
			(!prev || (prev.type === 'text' && /(?:^|\n)[ \t]*$/u.test(prev.props.text) && (i === 1 || prev.props.text.includes('\n')))) &&
			(!next || (next.type === 'text' && /^[ \t]*(?:\r?\n|$)/u.test(next.props.text) && (i === nodes.length - 2 || next.props.text.includes('\n'))))) {
			trimNext = true;
			continue;
		}
		if (trimNext && node.type === 'text') {
			const tail = result.at(-1);
			const blankLine = tail?.type === 'text' && /\n[ \t]*\r?\n$/u.test(tail.props.text);
			const text = node.props.text.replace(blankLine || !tail ? /^(?:[ \t]*\r?\n){1,2}/u : /^[ \t]*(?:\r?\n)?/u, '');
			trimNext = false;
			if (text) result.push(mfm.TEXT(text));
		} else {
			result.push(node);
		}
	}
	if (result.length === nodes.length) return nodes;
	const tail = result.at(-1);
	if (tail?.type === 'text') {
		const text = tail.props.text.trimEnd();
		result.pop();
		if (text) result.push(mfm.TEXT(text));
	}
	return result;
}

// Only the local editorial template uses a short caption followed by a bare URL.
// Never abbreviate ambiguous or repeated sources.
export function editorialSources(nodes: mfm.MfmNode[]) {
	const captions = new Map<string, string>();
	const repeated = new Set<string>();
	for (const [i, node] of nodes.entries()) {
		if (node.type !== 'url') continue;
		const prev = nodes[i - 1];
		const next = nodes[i + 1];
		if (prev?.type !== 'text' || (i > 1 && !prev.props.text.includes('\n'))) continue;
		if (next && (next.type !== 'text' || !/^[ \t]*\r?\n/u.test(next.props.text))) continue;
		const label = /(?:^|\n)[ \t]*([\p{L}\p{N}·「」《》（）() +.-]{1,20})[：:][ \t]*$/u.exec(prev.props.text)?.[1].trim();
		if (!label) continue;
		if (captions.has(node.props.url)) repeated.add(node.props.url);
		captions.set(node.props.url, label);
	}
	for (const url of repeated) captions.delete(url);
	return captions;
}

// Keep labeled sources just above the topics even when a long article is folded.
// Do not change the original MFM, inline links or destinations used by preview cards.
export function editorialFooter(input: mfm.MfmNode[], readyWorks?: ReadonlySet<string>) {
	const { body, topics } = splitEditorialTopics(input, readyWorks);
	const sources: { label: string; url: string; host: string }[] = [];
	if (body.at(-1)?.type === 'url') {
		const labels = editorialSources(body);
		while (body.length >= 2) {
			const url = body.at(-1);
			const prev = body.at(-2);
			if (url?.type !== 'url' || prev?.type !== 'text') break;
			const label = labels.get(url.props.url);
			if (!label || !URL.canParse(url.props.url)) break;
			const target = new URL(url.props.url);
			if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || workPath(url.props.url)) break;
			sources.unshift({ label, url: url.props.url, host: target.host });
			body.splice(-2);
			const text = prev.props.text.slice(0, prev.props.text.lastIndexOf('\n') + 1).trimEnd();
			if (text) body.push(mfm.TEXT(text));
		}
	}
	return { body, topics, sources };
}

function splitEditorialTopics(input: mfm.MfmNode[], readyWorks?: ReadonlySet<string>) {
	const nodes = input.map(node => {
		if (node.type !== 'text') return node;
		const text = editorialParagraphs(node.props.text);
		return text === node.props.text ? node : mfm.TEXT(text);
	});
	// A loaded catalog card can replace a bare URL following a standalone topic row.
	const end = nodes.at(-1);
	const gap = nodes.at(-2);
	const hasWork = end?.type === 'url' && readyWorks?.has(end.props.url) &&
		gap?.type === 'text' && /^[ \t]+$/u.test(gap.props.text) && nodes.at(-3)?.type === 'hashtag';
	const stop = hasWork ? nodes.length - 2 : nodes.length;
	// Split only a trailing, standalone line of real MFM hashtags.
	let start = stop;
	for (let i = start - 1; i >= 0; i--) {
		const node = nodes[i];
		if (node.type === 'hashtag') start = i;
		else if (node.type !== 'text' || !/^[ \t]*$/u.test(node.props.text)) break;
	}
	const prev = nodes[start - 1];
	if (start === stop || prev?.type !== 'text' || !/\n[ \t]*$/u.test(prev.props.text)) return { body: nodes, topics: [] };
	const body = nodes.slice(0, start);
	while (body.length) {
		const last = body.at(-1);
		if (last?.type !== 'text') break;
		body.pop();
		const text = last.props.text.trimEnd();
		if (text) {
			body.push(mfm.TEXT(text));
			break;
		}
	}
	return { body, topics: nodes.slice(start, stop) };
}
