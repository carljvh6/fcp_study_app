"use client";

import { deleteDoc, onSnapshot, query, setDoc, where } from "firebase/firestore";
import { userCollection, userDoc } from "@/lib/firebase/firestore";
import { useLive } from "@/lib/firebase/useLive";
import { episodeKey } from "@/lib/playlist/client";
import type { EpisodeRef } from "@/lib/playlist/types";
import type { UploadTopic } from "@/lib/uploads/types";

/**
 * Syllabus topics you add to podcast episodes yourself, on top of the automatic title matches.
 *
 *   users/{uid}/podcastTopics/{episodeKey}   { episode: EpisodeRef, topics: UploadTopic[],
 *                                             topicIds: number[], updatedAt }
 *
 * One doc per episode you've tagged; removing its last topic deletes the doc. topicIds lets a
 * topic box find its episodes with one array-contains query.
 */

export type TaggedEpisode = { episode: EpisodeRef; topics: UploadTopic[] };
type Stored = TaggedEpisode & { topicIds: number[]; updatedAt: string };

const cleanTopics = (topics: UploadTopic[]) => [
  ...new Map(topics.map((t) => [t.id, { id: t.id, name: t.name, chapter: t.chapter, category: t.category }])).values(),
];

const cleanEpisode = ({ id, show, showName, title, link, date }: EpisodeRef): EpisodeRef => ({
  id,
  show,
  showName,
  title,
  link,
  date,
});

/** Save the topics you've given an episode (all of them, replacing what was there). */
export async function setEpisodeTopics(episode: EpisodeRef, topics: UploadTopic[]) {
  const ref = userDoc("podcastTopics", episodeKey(episode.id));
  const clean = cleanTopics(topics);
  if (clean.length === 0) return deleteDoc(ref);
  const stored: Stored = {
    episode: cleanEpisode(episode),
    topics: clean,
    topicIds: clean.map((t) => t.id),
    updatedAt: new Date().toISOString(),
  };
  return setDoc(ref, stored);
}

/** Every episode you've tagged, by episode id, kept up to date. */
export function useEpisodeTopicTags() {
  return useLive<Map<string, UploadTopic[]>>(
    (next, fail) =>
      onSnapshot(
        userCollection("podcastTopics"),
        (snap) => next(new Map(snap.docs.map((d) => [(d.data() as Stored).episode.id, (d.data() as Stored).topics]))),
        fail,
      ),
    [],
  );
}

/** The episodes you've tagged with one topic, newest first. */
export function useTaggedEpisodes(topicId: number) {
  return useLive<EpisodeRef[]>(
    (next, fail) =>
      onSnapshot(
        query(userCollection("podcastTopics"), where("topicIds", "array-contains", topicId)),
        (snap) =>
          next(
            snap.docs
              .map((d) => (d.data() as Stored).episode)
              .sort((a, b) => b.date.localeCompare(a.date)),
          ),
        fail,
      ),
    [topicId],
  );
}
