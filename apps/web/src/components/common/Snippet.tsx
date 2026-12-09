import { matchMark } from "@/components/frame/styles";
import type { SnippetSegment } from "@/lib/api";

/**
 * The API cuts a snippet at a word boundary and adds an ellipsis, so a cut after
 * the end of a sentence reads "handkerchiefs.…". Here the punctuation before a
 * closing ellipsis is dropped. Only how it is shown: the API's text is not changed.
 */
export function tidySnippet(segments: SnippetSegment[]): SnippetSegment[] {
  const last = segments.at(-1);
  if (!last) return segments;
  const text = last.text.replace(/[.,;:!?]+\s*…$/u, "…");
  return text === last.text ? segments : [...segments.slice(0, -1), { ...last, text }];
}

/**
 * A search snippet. The API sends it as plain text segments; each is printed as
 * React text, the matching ones inside `<mark>`. Nothing is parsed as HTML.
 */
export function Snippet({ segments }: { segments: SnippetSegment[] }) {
  return (
    <>
      {tidySnippet(segments).map((segment, at) =>
        segment.match ? (
          <mark key={at} className={`${matchMark} px-0.5 font-semibold`}>
            {segment.text}
          </mark>
        ) : (
          <span key={at}>{segment.text}</span>
        ),
      )}
    </>
  );
}
