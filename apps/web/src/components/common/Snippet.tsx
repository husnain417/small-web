import { matchMark } from "@/components/frame/styles";
import type { SnippetSegment } from "@/lib/api";

/**
 * A search snippet. The API sends it as plain text segments; each is printed as
 * React text, the matching ones inside `<mark>`. Nothing is parsed as HTML.
 */
export function Snippet({ segments }: { segments: SnippetSegment[] }) {
  return (
    <>
      {segments.map((segment, at) =>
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
