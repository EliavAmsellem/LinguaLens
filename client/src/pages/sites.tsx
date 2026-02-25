
import { useState } from "react";
import { Layout } from "@/components/layout/Layout";
import { useSites, useDeleteSite, useCheckSite, useUpdateSite, useSnapshotInfo, useRefreshBaseline } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  Search, 
  MoreVertical, 
  Play, 
  Pause, 
  Clock, 
  Globe, 
  Trash2,
  ExternalLink,
  Loader2,
  AlertTriangle,
  RefreshCw
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import { AddSiteDialog } from "@/components/sites/AddSiteDialog";
import type { MonitoredSite } from "@shared/schema";

const TWO_MONTHS_MS = 2 * 30 * 24 * 60 * 60 * 1000;

function BaselineAlert({ site }: { site: MonitoredSite }) {
  const { data: snapshotInfo } = useSnapshotInfo(site.id);
  const refreshBaseline = useRefreshBaseline();
  const { toast } = useToast();
  const storageKey = `baseline-postponed-${site.id}`;
  const [dismissed, setDismissed] = useState(() => {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return false;
    const expiry = parseInt(stored, 10);
    if (Date.now() > expiry) {
      localStorage.removeItem(storageKey);
      return false;
    }
    return true;
  });

  if (dismissed || !snapshotInfo || !snapshotInfo.latestSnapshotDate) return null;

  const snapshotAge = Date.now() - new Date(snapshotInfo.latestSnapshotDate).getTime();
  if (snapshotAge < TWO_MONTHS_MS) return null;

  const handleRefresh = async () => {
    try {
      await refreshBaseline.mutateAsync(site.id);
      toast({
        title: "Baseline refreshed",
        description: `${site.name} baseline has been updated. No notifications were sent.`,
      });
    } catch {
      toast({
        title: "Error",
        description: "Failed to refresh baseline. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="mt-3 flex items-center gap-3 rounded-md bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-sm" data-testid={`alert-baseline-old-${site.id}`}>
      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
      <span className="text-amber-700 dark:text-amber-400 flex-1">
        Baseline is over 2 months old ({formatDistanceToNow(new Date(snapshotInfo.latestSnapshotDate), { addSuffix: true })})
      </span>
      <Button
        size="sm"
        variant="outline"
        className="border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 h-7 text-xs"
        onClick={handleRefresh}
        disabled={refreshBaseline.isPending}
        data-testid={`button-refresh-baseline-${site.id}`}
      >
        {refreshBaseline.isPending ? (
          <Loader2 className="h-3 w-3 animate-spin mr-1" />
        ) : (
          <RefreshCw className="h-3 w-3 mr-1" />
        )}
        Refresh Baseline
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-muted-foreground h-7 text-xs"
        onClick={() => {
          const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
          localStorage.setItem(storageKey, String(Date.now() + sevenDaysMs));
          setDismissed(true);
        }}
        data-testid={`button-postpone-baseline-${site.id}`}
      >
        Postpone
      </Button>
    </div>
  );
}

export default function Sites() {
  const { data: sites, isLoading, error } = useSites();
  const deleteSite = useDeleteSite();
  const checkSite = useCheckSite();
  const updateSite = useUpdateSite();
  const { toast } = useToast();
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [checkingAll, setCheckingAll] = useState(false);
  const [checkAllProgress, setCheckAllProgress] = useState({ done: 0, total: 0 });

  const handleCheckAll = async () => {
    if (!sites || sites.length === 0) return;
    const activeSites = sites.filter(s => s.status === 'active');
    if (activeSites.length === 0) {
      toast({ title: "No active sites", description: "All sites are paused.", variant: "destructive" });
      return;
    }
    setCheckingAll(true);
    setCheckAllProgress({ done: 0, total: activeSites.length });
    let successes = 0;
    let failures = 0;
    for (const site of activeSites) {
      try {
        await checkSite.mutateAsync(site.id);
        successes++;
      } catch {
        failures++;
      }
      setCheckAllProgress(prev => ({ ...prev, done: prev.done + 1 }));
    }
    setCheckingAll(false);
    toast({
      title: "Check All Complete",
      description: `${successes} checked successfully${failures > 0 ? `, ${failures} failed` : ''}.`,
    });
  };

  const handleDelete = async (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete "${name}"?`)) {
      try {
        await deleteSite.mutateAsync(id);
        toast({
          title: "Site deleted",
          description: `${name} has been removed from monitoring.`,
        });
      } catch (error) {
        toast({
          title: "Error",
          description: "Failed to delete site. Please try again.",
          variant: "destructive",
        });
      }
    }
  };

  const handleCheckNow = async (id: string, name: string) => {
    try {
      await checkSite.mutateAsync(id);
      toast({
        title: "Check scheduled",
        description: `${name} will be checked shortly.`,
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to schedule check. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleToggleStatus = async (id: string, name: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'paused' : 'active';
    try {
      await updateSite.mutateAsync({ 
        id, 
        data: { status: newStatus } 
      });
      toast({
        title: newStatus === 'active' ? "Monitoring resumed" : "Monitoring paused",
        description: `${name} is now ${newStatus}.`,
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update status. Please try again.",
        variant: "destructive",
      });
    }
  };

  const getFormattedLastChecked = (lastChecked: Date | null) => {
    if (!lastChecked) return "Never";
    try {
      return formatDistanceToNow(new Date(lastChecked), { addSuffix: true });
    } catch {
      return "Unknown";
    }
  };

  return (
    <Layout>
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground">Monitored Sites</h1>
          <p className="text-muted-foreground mt-1">Manage your change detection targets.</p>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search sites..." 
              className="pl-9 bg-card border-border/50 focus:bg-background transition-colors"
            />
          </div>
          <Button onClick={() => setShowAddDialog(true)} data-testid="button-add-site">Add Site</Button>
        </div>
      </div>

      <AddSiteDialog open={showAddDialog} onOpenChange={setShowAddDialog} />

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      )}

      {error && (
        <Card className="bg-destructive/10 border-destructive/20">
          <CardContent className="p-6">
            <p className="text-destructive">Failed to load sites. Please try again.</p>
          </CardContent>
        </Card>
      )}

      {sites && sites.length === 0 && (
        <Card className="bg-card border-border/50">
          <CardContent className="p-12 text-center">
            <Globe className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-medium mb-2">No monitored sites yet</h3>
            <p className="text-muted-foreground mb-4">
              Get started by adding your first website to monitor
            </p>
            <Button onClick={() => setShowAddDialog(true)} data-testid="button-add-first-site">Add Your First Site</Button>
          </CardContent>
        </Card>
      )}

      {sites && sites.length > 0 && (
        <div className="grid grid-cols-1 gap-4">
          <div className="flex justify-end mb-1">
            <Button
              variant="outline"
              onClick={handleCheckAll}
              disabled={checkingAll}
              data-testid="button-check-all"
            >
              {checkingAll ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Checking {checkAllProgress.done}/{checkAllProgress.total}...
                </>
              ) : (
                "Check All Now"
              )}
            </Button>
          </div>
          {sites.map((site) => (
            <Card key={site.id} className="bg-card border-border/50 hover:border-primary/20 transition-all duration-200 group">
              <CardContent className="p-6">
                <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
                <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-primary">
                  <Globe className="h-6 w-6" />
                </div>
                
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-1">
                    <h3 className="text-lg font-medium text-foreground truncate">{site.name}</h3>
                    <Badge variant={site.status === 'active' ? 'default' : 'secondary'} className="capitalize">
                      {site.status}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <a href={site.url} target="_blank" rel="noopener noreferrer" className="flex items-center hover:text-primary transition-colors truncate max-w-[200px]">
                      {site.url} <ExternalLink className="h-3 w-3 ml-1 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </a>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {site.frequency}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-6 w-full md:w-auto mt-4 md:mt-0 justify-between md:justify-end">
                  <div className="text-right hidden md:block">
                    <div className="text-sm font-medium text-foreground">Last Check</div>
                    <div className="text-xs text-muted-foreground">{getFormattedLastChecked(site.lastChecked)}</div>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <Button 
                      variant="outline" 
                      size="sm" 
                      className="hidden md:flex"
                      onClick={() => handleCheckNow(site.id, site.name)}
                      disabled={checkSite.isPending}
                      data-testid={`button-check-now-${site.id}`}
                    >
                      {checkSite.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        "Check Now"
                      )}
                    </Button>
                    
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <Link href={`/sites/${site.id}/settings`}>
                          <DropdownMenuItem className="cursor-pointer">
                            Edit Configuration
                          </DropdownMenuItem>
                        </Link>
                        <DropdownMenuItem>View History</DropdownMenuItem>
                        <DropdownMenuItem 
                          className="cursor-pointer"
                          onSelect={(e) => {
                            e.preventDefault();
                            handleToggleStatus(site.id, site.name, site.status);
                          }}
                          data-testid={`button-toggle-status-${site.id}`}
                        >
                          {site.status === 'active' ? (
                            <span className="flex items-center"><Pause className="mr-2 h-4 w-4" /> Pause Monitoring</span>
                          ) : (
                            <span className="flex items-center"><Play className="mr-2 h-4 w-4" /> Resume Monitoring</span>
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuItem 
                          className="text-destructive focus:text-destructive cursor-pointer"
                          onSelect={(e) => {
                            e.preventDefault();
                            handleDelete(site.id, site.name);
                          }}
                        >
                          <Trash2 className="mr-2 h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                </div>
                <BaselineAlert site={site} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </Layout>
  );
}
