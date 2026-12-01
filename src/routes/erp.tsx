import { useEffect, useState } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/erp/app-sidebar";
import { AppTopNav } from "@/components/erp/app-top-nav";
import { TopBar } from "@/components/erp/top-bar";
import { LocationProvider } from "@/components/erp/location-context";
import { StaffGate } from "@/components/erp/staff-gate";
import { useErpRealtime } from "@/lib/erp-api";

type NavigationLayout = "sidebar" | "top";
const NAVIGATION_LAYOUT_KEY = "ier-erp-navigation-layout";

export const Route = createFileRoute("/erp")({
  component: ErpLayout,
});

function ErpLayout() {
  useErpRealtime();
  const [navigationLayout, setNavigationLayout] =
    useState<NavigationLayout>("sidebar");

  useEffect(() => {
    try {
      const savedLayout = window.localStorage.getItem(NAVIGATION_LAYOUT_KEY);
      if (savedLayout === "sidebar" || savedLayout === "top") {
        setNavigationLayout(savedLayout);
      }
    } catch {
      // Keep the default sidebar when browser storage is unavailable.
    }
  }, []);

  const toggleNavigationLayout = () => {
    const nextLayout = navigationLayout === "sidebar" ? "top" : "sidebar";
    setNavigationLayout(nextLayout);
    try {
      window.localStorage.setItem(NAVIGATION_LAYOUT_KEY, nextLayout);
    } catch {
      // The switch still works for this session when browser storage is unavailable.
    }
  };

  return (
    <StaffGate>
      <LocationProvider>
        <SidebarProvider>
          {navigationLayout === "sidebar" && <AppSidebar />}
          <SidebarInset className="min-w-0 bg-background">
            <TopBar
              navigationLayout={navigationLayout}
              onToggleNavigation={toggleNavigationLayout}
            />
            {navigationLayout === "top" && <AppTopNav />}
            <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
              <div className="mx-auto w-full max-w-7xl space-y-6">
                <Outlet />
              </div>
            </main>
          </SidebarInset>
        </SidebarProvider>
      </LocationProvider>
    </StaffGate>
  );
}
