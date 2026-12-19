"use client";

import { authFetch } from "@/lib/firebase/auth-fetch";
import { buildTopicIndex } from "@/lib/resources/match";
import type { TopicResources } from "@/lib/resources/types";
import type { GroupKind } from "@/lib/syllabus/types";
import { getCachedJson, putCachedJson } from "./files";

/** Every topic box's contents, kept on the device so the boxes open offline. */
const KEY = "/offline-data/topic-resources.json";

type Bundle = { savedAt: string; topics: TopicResources[] };

let finder: Promise<((section: string, name: string, kind?: GroupKind) => TopicResources | null) | null> | null = null;

/** Download every topic box and keep it on this device. Returns how many topics. */
export async function saveTopicResources(): Promise<number> {
  const res = await authFetch("/api/topics/resources/all");
  const body = (await res.json()) as { topics?: TopicResources[]; error?: string };
  if (!res.ok || !body.topics) throw new Error(body.error ?? `HTTP ${res.status}`);
  await putCachedJson(KEY, { savedAt: new Date().toISOString(), topics: body.topics } satisfies Bundle);
  finder = null;
  return body.topics.length;
}

export async function topicResourcesSavedAt(): Promise<string | null> {
  return (await getCachedJson<Bundle>(KEY).catch(() => null))?.savedAt ?? null;
}

/** One entry's resources from the copy on this device, or null if there's no copy or no match. */
export async function offlineTopicResources(section: string, name: string, kind?: GroupKind): Promise<TopicResources | null> {
  finder ??= getCachedJson<Bundle>(KEY)
    .then((b) => (b ? buildTopicIndex(b.topics) : null))
    .catch(() => null);
  const find = await finder;
  if (!find) finder = null; // look again next time: it may have been downloaded since
  return find ? find(section, name, kind) : null;
}
