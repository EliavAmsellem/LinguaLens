
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Globe, Link2 } from "lucide-react";
import { useStats } from "@/lib/api";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function StatsCards() {
  const { data: stats } = useStats();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
      <Card className="bg-card border-border/50 shadow-sm hover:shadow-md transition-all duration-300 group" data-testid="card-monitored-sites">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Monitored Sites
          </CardTitle>
          <Globe className="h-4 w-4 text-blue-400 group-hover:scale-110 transition-transform" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground" data-testid="text-total-sites">{stats?.totalSites ?? 0}</div>
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-2">
            <span className="text-blue-400 font-medium" data-testid="text-total-pages">
              {(stats?.totalPages ?? 0).toLocaleString()} pages
            </span>
            <span className="text-muted-foreground/60">·</span>
            <span data-testid="text-snapshots-size">{formatSize(stats?.snapshotsSize ?? 0)}</span>
          </p>
        </CardContent>
      </Card>

      <Card className="bg-card border-border/50 shadow-sm hover:shadow-md transition-all duration-300 group" data-testid="card-mapped-urls">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Mapped URLs
          </CardTitle>
          <Link2 className="h-4 w-4 text-violet-400 group-hover:scale-110 transition-transform" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground" data-testid="text-total-mappings">{(stats?.totalMappings ?? 0).toLocaleString()}</div>
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-2">
            <span className="text-violet-400 font-medium" data-testid="text-mapping-urls">
              {(stats?.totalMappings ?? 0).toLocaleString()} URLs
            </span>
            <span className="text-muted-foreground/60">·</span>
            <span data-testid="text-mappings-size">{formatSize(stats?.mappingsSize ?? 0)}</span>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
