/**
 * PART 2: stands in for a screen that is not built yet. Replace the
 * `<Placeholder>` in the page with the real screen; keep the `<Screen>` around it.
 */
export function Placeholder({ name, note }: { name: string; note: string }) {
  return (
    <div className="flex h-full flex-col items-center overflow-auto bg-paper px-10 pt-[60px]">
      <h1 className="font-serif text-[46px] leading-[54px] font-medium tracking-[-0.015em]">{name}</h1>
      <p className="mt-1 font-serif text-[17px] leading-[22px] text-muted italic">{note}</p>
    </div>
  );
}
