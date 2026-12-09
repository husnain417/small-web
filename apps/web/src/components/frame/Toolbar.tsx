"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useTrail } from "@/lib/trail";
import { Icon, type IconName } from "./Icon";
import { NavigationProgress } from "./NavigationProgress";
import { Omnibox } from "./Omnibox";
import { restValue } from "./omnibox-model";
import { PersonPicker } from "./PersonPicker";
import {
  toolButton,
  toolButtonDisabled,
  toolDivider,
  toolLink,
  toolLinkOff,
  toolLinkOn,
} from "./styles";
import { useTrailPanel } from "./trail-panel-state";

/** Back or Forward. Disabled at the ends of this tab's trail, not of the whole tab history. */
function StepButton({
  icon,
  name,
  enabled,
  target,
  onClick,
}: {
  icon: IconName;
  name: "Back" | "Forward";
  enabled: boolean;
  /** The title of the stop it leads to, when known. Author text: printed as text only. */
  target: string | undefined;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={!enabled}
      aria-label={enabled && target ? `${name} to ${target}` : name}
      onClick={onClick}
      className={enabled ? toolButton : toolButtonDisabled}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}

function PageLink({ href, icon, children }: { href: string; icon: IconName; children: string }) {
  const here = usePathname() === href;
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={here ? "page" : undefined}
      className={`${toolLink} ${here ? toolLinkOn : toolLinkOff}`}
    >
      <Icon name={icon} />
      {children}
    </Link>
  );
}

function TrailToggle() {
  const panel = useTrailPanel();
  return (
    <button
      type="button"
      aria-pressed={panel.open}
      aria-disabled={!panel.available}
      title={
        panel.available
          ? panel.open
            ? "Hide your trail"
            : "Show your trail"
          : "Your trail shows beside pages and search results"
      }
      onClick={() => {
        if (panel.available) panel.toggle();
      }}
      className={`${toolLink} ${panel.open ? toolLinkOn : toolLinkOff}`}
    >
      <Icon name="trail" />
      Trail
    </button>
  );
}

const fieldPlace = "min-w-0 flex-1";

/** The one field, showing the address of the page on screen or the words searched. */
function FieldForRoute() {
  const pathname = usePathname();
  const q = useSearchParams().get("q");
  return <Omnibox size="toolbar" rest={restValue(pathname, q)} className={fieldPlace} />;
}

/** Until the query string can be read, the field goes by the path alone. */
function FieldForPath() {
  return <Omnibox size="toolbar" rest={restValue(usePathname(), null)} className={fieldPlace} />;
}

/** The browser's toolbar: the same controls, in the same place, on every route. */
export function Toolbar() {
  const pathname = usePathname();
  const trail = useTrail();

  return (
    <header className="relative flex h-[52px] flex-none items-center gap-2 border-b border-rule bg-bar px-4 text-[14px] text-ink">
      <StepButton
        icon="back"
        name="Back"
        enabled={trail.canGoBack}
        target={trail.backStop?.title}
        onClick={trail.back}
      />
      <StepButton
        icon="forward"
        name="Forward"
        enabled={trail.canGoForward}
        target={trail.forwardStop?.title}
        onClick={trail.forward}
      />
      <Link
        href="/"
        prefetch={false}
        aria-label="Home"
        title="Home"
        aria-current={pathname === "/" ? "page" : undefined}
        className={toolButton}
      >
        <Icon name="home" size={18} />
      </Link>
      <Suspense fallback={<FieldForPath />}>
        <FieldForRoute />
      </Suspense>
      <PageLink href="/history" icon="history">
        History
      </PageLink>
      <PageLink href="/publish" icon="publish">
        Publish
      </PageLink>
      <TrailToggle />
      <span aria-hidden="true" className={toolDivider} />
      <PersonPicker />
      <NavigationProgress />
    </header>
  );
}
