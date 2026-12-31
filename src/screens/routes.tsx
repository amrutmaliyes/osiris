// Tabbed-shell routes, in mobile's (tabs) order. Paths keep mobile's route names.
import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import Dashboard from "./Dashboard";
import ContentTab from "./ContentTab";
import Assessments from "./Assessments";
import Progress from "./Progress";
import Support from "./Support";
import Settings from "./Settings";
import { LegalScreen, Subscriptions } from "./InfoScreens";

export const tabRoutes: { path: string; element: ReactNode }[] = [
  // Mobile's Home tab has no UI of its own: it always opens Explore at its root.
  { path: "/Home", element: <Navigate to="/explore" replace /> },
  { path: "/Dashboard", element: <Dashboard /> },
  { path: "/explore", element: <ContentTab key="content" folder="content" /> },
  { path: "/Skills", element: <ContentTab key="skills" folder="skills" /> },
  { path: "/Assessments", element: <Assessments /> },
  { path: "/progress", element: <Progress /> },
  { path: "/TableOfContents", element: <ContentTab key="overview" folder="overview" /> },
  { path: "/DigitalLibrary", element: <ContentTab key="DigitalLibrary" folder="DigitalLibrary" /> },
  { path: "/support", element: <Support /> },
  { path: "/Settings", element: <Settings /> },
  { path: "/Terms", element: <LegalScreen ns="terms" /> },
  { path: "/Privacy", element: <LegalScreen ns="privacy" /> },
  { path: "/Subscriptions", element: <Subscriptions /> },
];
