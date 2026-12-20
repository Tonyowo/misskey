/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type PersonCredit = {
	key: string;
	name: string;
	image: string;
	job: string;
	character: string;
};

export function groupPeople(credits: PersonCredit[]) {
	const people = new Map<string, Pick<PersonCredit, 'key' | 'name' | 'image'> & { jobs: string[]; credits: PersonCredit[] }>();
	for (const credit of credits) {
		const { key, name, image, job } = credit;
		if (!people.has(key)) people.set(key, { key, name, image, jobs: [], credits: [] });
		const person = people.get(key)!;
		person.image ||= image;
		if (!person.jobs.includes(job)) person.jobs.push(job);
		person.credits.push(credit);
	}
	return [...people.values()];
}
