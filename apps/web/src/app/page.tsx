import { Screen } from "@/components/frame/Screen";
import { Home } from "@/components/home/Home";
import { getSites } from "@/lib/api";

export default async function HomePage() {
  const sites = await getSites();
  return (
    <Screen
      stop={{ kind: "home", title: "Home" }}
      facts={["set by the browser", "shown whenever the address bar is empty"]}
    >
      <Home sites={sites} />
    </Screen>
  );
}
