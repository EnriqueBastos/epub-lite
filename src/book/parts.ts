import type { DisplayOptions } from "../displayoptions";
import type { Navigation } from "../navigation";
import type { PageList } from "../pagelist";
import type { Resources } from "../resources";
import type { Spine } from "../spine";
import type { PackagingManifestObject, PackagingMetadataObject } from "../types";
import { defer, type Deferred } from "../utils/core";

export interface BookParts {
  manifest: PackagingManifestObject;
  spine: Spine;
  metadata: PackagingMetadataObject;
  cover: string | undefined;
  navigation: Navigation;
  resources: Resources;
  displayOptions: DisplayOptions;
  pageList: PageList;
}

export type LoadingParts = { [K in keyof BookParts]: Deferred<BookParts[K]> };
export type LoadedParts = { [K in keyof BookParts]: Promise<BookParts[K]> };

const PARTS = [
  "manifest", "spine", "metadata", "cover", "navigation", "resources", "displayOptions", "pageList",
] as const satisfies (keyof BookParts)[];

/** A deferred for each part of the book, and its promise. */
export function deferParts(): { loading: LoadingParts; loaded: LoadedParts } {
  const deferred = PARTS.map((part) => [part, defer<any>()] as const);
  return {
    loading: Object.fromEntries(deferred) as unknown as LoadingParts,
    loaded: Object.fromEntries(deferred.map(([part, { promise }]) => [part, promise])) as unknown as LoadedParts,
  };
}
