import { Placeholder } from "@/components/frame/Placeholder";
import { Screen } from "@/components/frame/Screen";

export default function HomePage() {
  return (
    <Screen
      stop={{ kind: "home", title: "Home" }}
      facts={["set by the browser", "shown whenever the address bar is empty"]}
    >
      <Placeholder name="The Small Web" note="One-page sites, written by a handful of people." />
    </Screen>
  );
}
