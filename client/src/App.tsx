
import { useState, useEffect } from "react";
import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import Sites from "@/pages/sites";
import Reports from "@/pages/reports";
import Settings from "@/pages/settings";
import SiteSettings from "@/pages/site-settings";
import UrlMappings from "@/pages/url-mappings";
import LoginPage from "@/pages/login";
import ResetPasswordPage from "@/pages/reset-password";
import { Loader2 } from "lucide-react";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/sites" component={Sites} />
      <Route path="/sites/:id/settings" component={SiteSettings} />
      <Route path="/reports" component={Reports} />
      <Route path="/url-mappings" component={UrlMappings} />
      <Route path="/settings" component={Settings} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AuthGate() {
  const [authState, setAuthState] = useState<{ isSetup: boolean; isLoggedIn: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [location, setLocation] = useLocation();

  const checkAuth = async () => {
    try {
      const token = localStorage.getItem("ll_token");
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const res = await fetch("/api/auth/status", { headers });
      const data = await res.json();
      setAuthState(data);
      if (!data.isLoggedIn) {
        localStorage.removeItem("ll_token");
      }
    } catch {
      setAuthState({ isSetup: false, isLoggedIn: false });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (location.startsWith("/reset-password")) {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (token) {
      return (
        <ResetPasswordPage
          token={token}
          onReset={() => {
            setLocation("/");
            checkAuth();
          }}
        />
      );
    }
  }

  if (!authState?.isLoggedIn) {
    return (
      <LoginPage
        isSetup={authState?.isSetup ?? false}
        onAuthenticated={() => {
          setAuthState({ isSetup: true, isLoggedIn: true });
          setLocation("/");
        }}
      />
    );
  }

  return <Router />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <AuthGate />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
