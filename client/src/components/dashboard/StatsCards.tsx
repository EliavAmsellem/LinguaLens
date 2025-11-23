
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowUpRight, ArrowDownRight, Activity, Globe, AlertTriangle, CheckCircle2 } from "lucide-react";

export function StatsCards() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
      <Card className="bg-card border-border/50 shadow-sm hover:shadow-md transition-all duration-300 group">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Total Changes
          </CardTitle>
          <Activity className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground">1,284</div>
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
            <span className="text-emerald-500 flex items-center font-medium">
              <ArrowUpRight className="h-3 w-3 mr-0.5" /> +12%
            </span>
            from last month
          </p>
        </CardContent>
      </Card>

      <Card className="bg-card border-border/50 shadow-sm hover:shadow-md transition-all duration-300 group">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Monitored Sites
          </CardTitle>
          <Globe className="h-4 w-4 text-blue-400 group-hover:scale-110 transition-transform" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground">8</div>
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
            <span className="text-emerald-500 flex items-center font-medium">
              <ArrowUpRight className="h-3 w-3 mr-0.5" /> +2
            </span>
            new this week
          </p>
        </CardContent>
      </Card>

      <Card className="bg-card border-border/50 shadow-sm hover:shadow-md transition-all duration-300 group">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Critical Alerts
          </CardTitle>
          <AlertTriangle className="h-4 w-4 text-amber-500 group-hover:scale-110 transition-transform" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground">3</div>
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
            <span className="text-amber-500 flex items-center font-medium">
              Requires attention
            </span>
          </p>
        </CardContent>
      </Card>

      <Card className="bg-card border-border/50 shadow-sm hover:shadow-md transition-all duration-300 group">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Uptime
          </CardTitle>
          <CheckCircle2 className="h-4 w-4 text-emerald-500 group-hover:scale-110 transition-transform" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground">99.9%</div>
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
            <span className="text-emerald-500 flex items-center font-medium">
              Stable
            </span>
            last 30 days
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
