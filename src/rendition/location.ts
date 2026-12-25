import type Book from "../book";
import type { ViewLocation } from "../managers/helpers/location";
import type { DisplayedLocation, Location } from "./types";

/** Turns what the manager says of each view into the location that is reported. */
export function toLocation(book: Book, views: ViewLocation[]): Location {
  if (!views.length) return {} as Location;
  const first = views[0];
  const last = views[views.length - 1];
  const location = {
    start: displayedLocation(book, first, { cfi: first.mapping.start, page: first.pages[0] }),
    end: displayedLocation(book, last, { cfi: last.mapping.end, page: last.pages[last.pages.length - 1] }),
  } as Location;
  if (isAtEnd(book, location, last)) location.atEnd = true;
  if (isAtStart(book, location)) location.atStart = true;
  return location;
}

function displayedLocation(book: Book, { index, href, totalPages }: ViewLocation, { cfi, page = 1 }: { cfi: string; page?: number }): DisplayedLocation {
  const { locations, pageList } = book;
  const result = { index, href, cfi, displayed: { page, total: totalPages } } as DisplayedLocation;
  const location = locations.locationFromCfi(cfi);
  if (location != null) Object.assign(result, { location, percentage: locations.percentageFromLocation(location) });
  const printedPage = pageList?.pageFromCfi(cfi) ?? -1;
  if (printedPage !== -1) result.page = printedPage;
  return result;
}

function isAtEnd({ spine }: Book, { end }: Location, { ended }: ViewLocation): boolean {
  return end.index === spine.last()?.index && end.displayed.page >= end.displayed.total && ended !== false;
}

function isAtStart({ spine }: Book, { start }: Location): boolean {
  return start.index === spine.first()?.index && start.displayed.page === 1;
}
