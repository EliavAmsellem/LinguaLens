
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useChangeLogs } from "@/lib/api";
import { ArrowRight, FilePlus, FilePenLine, Trash2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { Link } from "wouter";

const getIcon = (type: string) => {
  if (type.toLowerCase().includes('new')) return FilePlus;
  if (type.toLowerCase().includes('delet')) return Trash2;
  return FilePenLine;
};

const getColor = (type: string) => {
  if (type.toLowerCase().includes('new')) return "text-emerald-500 bg-emerald-500/10 border-emerald-500/20";
  if (type.toLowerCase().includes('delet')) return "text-rose-500 bg-rose-500/10 border-rose-500/20";
  return "text-amber-500 bg-amber-500/10 border-amber-500/20";
};

export function RecentActivity() {
  const { data: changes, isLoading, error } = useChangeLogs();

  const recentChanges = changes?.slice(0, 5) || [];

  const getFormattedTime = (timestamp: Date) => {
    try {
      return formatDistanceToNow(new Date(timestamp), { addSuffix: true });
    } catch {
      return "Recently";
    }
  };

  return (
    <Card className="col-span-1 lg:col-span-3 bg-card border-border/50 h-full">
      <CardHeader className="flex flex-row items-center justify-between pb-6">
        <CardTitle className="font-heading text-lg">Recent Detections</CardTitle>
        <Link href="/reports">
          <Button variant="outline" size="sm" className="text-xs h-8">
            View All <ArrowRight className="ml-2 h-3 w-3" />
          </Button>
        </Link>
      </CardHeader>
      <CardContent className="px-0">
        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        )}

        {error && (
          <div className="px-6 py-8 text-center text-muted-foreground">
            Failed to load recent activity
          </div>
        )}

        {!isLoading && !error && recentChanges.length === 0 && (
          <div className="px-6 py-12 text-center">
            <p className="text-muted-foreground mb-2">No changes detected yet</p>
            <p className="text-sm text-muted-foreground">
              Recent detections will appear here once monitoring begins
            </p>
          </div>
        )}

        {!isLoading && !error && recentChanges.length > 0 && (
          <div className="space-y-0">
            {recentChanges.map((change, i) => {
              const Icon = getIcon(change.type);
              return (
                <div 
                  key={change.id} 
                  className={cn(
                    "flex items-start gap-4 px-6 py-4 hover:bg-muted/30 transition-colors border-b border-border/40 last:border-0",
                    i === 0 && "bg-muted/10"
                  )}
                >
                  <div className={cn("p-2 rounded-lg border shrink-0 mt-1", getColor(change.type))}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="text-sm font-medium text-foreground truncate pr-2">
                        {change.siteName}
                      </h4>
                      <span className="text-xs text-muted-foreground whitespace-nowrap">
                        {getFormattedTime(change.timestamp)}
                      </span>
                    </div>
                    <p className="text-sm text-foreground/80 mb-1">
                      {change.type}
                    </p>
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {change.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
