import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { Spinner } from "./components/ui.tsx";
import { I18nProvider } from "./i18n/index.tsx";
import { switchUser, useMe, whenSignedOut } from "./lib/api.ts";
import "./index.css";
import { AcceptInvite } from "./pages/AcceptInvite.tsx";
import { Activity } from "./pages/Activity.tsx";
import { ChampionDetail } from "./pages/ChampionDetail.tsx";
import { Champions } from "./pages/Champions.tsx";
import { Dashboard } from "./pages/Dashboard.tsx";
import { Feats } from "./pages/Feats.tsx";
import { Items } from "./pages/Items.tsx";
import { LiveScout } from "./pages/LiveScout.tsx";
import { Recap } from "./pages/Recap.tsx";
import { Runes } from "./pages/Runes.tsx";
import { MapPage } from "./pages/MapPage.tsx";
import { MatchDetail } from "./pages/match/MatchDetail.tsx";
import { Matches } from "./pages/Matches.tsx";
import { Ranked } from "./pages/Ranked.tsx";
import { Settings } from "./pages/settings/Settings.tsx";
import { SignIn } from "./pages/SignIn.tsx";
import { Teammates } from "./pages/Teammates.tsx";

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });
// A session that ends (expired, password changed elsewhere) sends back to the sign-in page, with nothing cached.
whenSignedOut(() => {
  if (queryClient.getQueryData<{ user: unknown }>(["me"])?.user) switchUser(queryClient, { user: null, setupRequired: false });
});

/** Nothing of the app, not even its requests, until someone is signed in. An invitation link opens its own page. */
function SignedIn({ children }: { children: ReactNode }) {
  const me = useMe();
  const link = window.location.pathname.match(/^\/invite\/([^/]+)$/);
  if (link) return <AcceptInvite token={decodeURIComponent(link[1])} />;
  if (me.isPending) return <Spinner />;
  if (!me.data?.user) return <SignIn setup={!!me.data?.setupRequired} />;
  return children;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <SignedIn>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Dashboard />} />
                <Route path="matches" element={<Matches />} />
                <Route path="matches/:matchId/:tab?" element={<MatchDetail />} />
                <Route path="champions" element={<Champions />} />
                <Route path="champions/:championId/:tab?" element={<ChampionDetail />} />
                <Route path="ranked" element={<Ranked />} />
                <Route path="activity" element={<Activity />} />
                <Route path="teammates" element={<Teammates />} />
                <Route path="items/:tab?" element={<Items />} />
                <Route path="runes" element={<Runes />} />
                <Route path="feats" element={<Feats />} />
                <Route path="recap" element={<Recap />} />
                <Route path="live/:puuid" element={<LiveScout />} />
                <Route path="map" element={<MapPage />} />
                <Route path="settings" element={<Settings />} />
                <Route path="settings/:tab" element={<Settings />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </SignedIn>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
