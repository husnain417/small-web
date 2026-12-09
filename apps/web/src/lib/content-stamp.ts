/**
 * A count of the changes this tab has made to what is published: a page
 * published, saved or deleted. A screen notes the count it was drawn at with
 * its history entry (`Screen`); when the person comes back to an entry drawn
 * at an older count, the screen asks the server again, so Back never shows a
 * page as it was before it was changed or a list with a deleted page in it.
 */
let stamp = 0;

export function noteContentChanged(): void {
  stamp += 1;
}

export function contentStamp(): number {
  return stamp;
}
