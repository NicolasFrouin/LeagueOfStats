import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { I18nProvider } from "./i18n/index.tsx";
import "./index.css";
import { Activity } from "./pages/Activity.tsx";
import { ChampionDetail } from "./pages/ChampionDetail.tsx";
import { Champions } from "./pages/Champions.tsx";
import { Dashboard } from "./pages/Dashboard.tsx";
import { MapPage } from "./pages/MapPage.tsx";
import { MatchDetail } from "./pages/MatchDetail.tsx";
import { Matches } from "./pages/Matches.tsx";
import { Ranked } from "./pages/Ranked.tsx";
import { Settings } from "./pages/Settings.tsx";
import { Teammates } from "./pages/Teammates.tsx";

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="matches" element={<Matches />} />
              <Route path="matches/:matchId" element={<MatchDetail />} />
              <Route path="champions" element={<Champions />} />
              <Route path="champions/:championId" element={<ChampionDetail />} />
              <Route path="ranked" element={<Ranked />} />
              <Route path="activity" element={<Activity />} />
              <Route path="teammates" element={<Teammates />} />
              <Route path="map" element={<MapPage />} />
              <Route path="settings" element={<Settings />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
