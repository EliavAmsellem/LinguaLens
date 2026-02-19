
import { useState } from "react";
import { Layout } from "@/components/layout/Layout";
import { useChangeLogs, useErrorLogs, useClearErrorLogs } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download, Filter, Search, Loader2, AlertTriangle, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { DiffViewerDialog } from "@/components/reports/DiffViewerDialog";
import type { ChangeLog } from "@shared/schema";

export default function Reports() {
  const { data: changes, isLoading, error } = useChangeLogs();
  const { data: errorLogs, isLoading: errorLogsLoading, error: errorLogsError } = useErrorLogs();
  const clearErrorLogs = useClearErrorLogs();
  const [selectedChange, setSelectedChange] = useState<ChangeLog | null>(null);
  const [showDiffDialog, setShowDiffDialog] = useState(false);

  const handleExportCSV = () => {
    if (!changes || changes.length === 0) return;
    const headers = ["Timestamp", "Site", "Type", "Description", "Severity"];
    const escapeCSV = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
    const rows = changes.map(c => [
      new Date(c.timestamp).toISOString(),
      c.siteName,
      c.type,
      c.description,
      c.severity,
    ].map(escapeCSV).join(","));
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `change-reports-${format(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getFormattedTimestamp = (timestamp: Date) => {
    try {
      return format(new Date(timestamp), "MMM d, h:mm a");
    } catch {
      return "Unknown";
    }
  };

  const getErrorTypeBadge = (type: string) => {
    switch (type) {
      case 'crawl_error':
        return <Badge variant="outline" className="bg-red-500/10 text-red-500 border-red-500/30">{type}</Badge>;
      case 'email_error':
        return <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/30">{type}</Badge>;
      case 'translation_error':
        return <Badge variant="outline" className="bg-blue-500/10 text-blue-500 border-blue-500/30">{type}</Badge>;
      default:
        return <Badge variant="outline" className="bg-background">{type}</Badge>;
    }
  };

  return (
    <Layout>
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground">Reports</h1>
          <p className="text-muted-foreground mt-1">Change reports and error logs.</p>
        </div>
      </div>

      <Tabs defaultValue="changes" className="space-y-4">
        <TabsList>
          <TabsTrigger value="changes" data-testid="tab-change-reports">Change Reports</TabsTrigger>
          <TabsTrigger value="errors" data-testid="tab-error-logs">
            <AlertTriangle className="mr-1 h-4 w-4" />
            Error Logs
            {errorLogs && errorLogs.length > 0 && (
              <Badge variant="destructive" className="ml-2 h-5 min-w-[20px] px-1 text-xs">
                {errorLogs.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="changes">
          <div className="flex justify-end mb-4">
            <Button variant="outline" onClick={handleExportCSV} disabled={!changes || changes.length === 0} data-testid="button-export-csv">
              <Download className="mr-2 h-4 w-4" /> Export CSV
            </Button>
          </div>

          <Card className="bg-card border-border/50">
            <CardHeader className="px-6 py-4 border-b border-border/50">
              <div className="flex items-center gap-4">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input 
                    placeholder="Search logs..." 
                    className="pl-9 bg-background border-border"
                  />
                </div>
                <Button variant="outline" size="icon">
                  <Filter className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading && (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              )}

              {error && (
                <div className="p-6 text-center text-destructive">
                  Failed to load change logs. Please try again.
                </div>
              )}

              {changes && changes.length === 0 && (
                <div className="p-12 text-center">
                  <p className="text-muted-foreground mb-2">No changes detected yet</p>
                  <p className="text-sm text-muted-foreground">
                    Changes will appear here once monitoring begins
                  </p>
                </div>
              )}

              {changes && changes.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent border-border/50">
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Site</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Severity</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {changes.map((change) => (
                      <TableRow key={change.id} className="hover:bg-muted/20 border-border/50">
                        <TableCell className="whitespace-nowrap font-medium text-muted-foreground">
                          {getFormattedTimestamp(change.timestamp)}
                        </TableCell>
                        <TableCell className="font-medium">{change.siteName}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="bg-background">
                            {change.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-muted-foreground">
                          {change.description}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className={`h-2 w-2 rounded-full ${
                              change.severity === 'high' ? 'bg-red-500' : 
                              change.severity === 'medium' ? 'bg-amber-500' : 
                              'bg-emerald-500'
                            }`} />
                            <span className="capitalize text-sm">{change.severity}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button 
                            variant="ghost" 
                            size="sm"
                            onClick={() => {
                              setSelectedChange(change);
                              setShowDiffDialog(true);
                            }}
                            data-testid={`button-view-diff-${change.id}`}
                          >
                            View Diff
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="errors">
          <div className="flex justify-end mb-4">
            <Button
              variant="outline"
              onClick={() => clearErrorLogs.mutate()}
              disabled={!errorLogs || errorLogs.length === 0 || clearErrorLogs.isPending}
              data-testid="button-clear-error-logs"
            >
              {clearErrorLogs.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="mr-2 h-4 w-4" />
              )}
              Clear All
            </Button>
          </div>

          <Card className="bg-card border-border/50">
            <CardContent className="p-0">
              {errorLogsLoading && (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              )}

              {errorLogsError && (
                <div className="p-6 text-center text-destructive">
                  Failed to load error logs. Please try again.
                </div>
              )}

              {errorLogs && errorLogs.length === 0 && (
                <div className="p-12 text-center">
                  <AlertTriangle className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground mb-2">No error logs</p>
                  <p className="text-sm text-muted-foreground">
                    Errors from crawling, email sending, and translations will appear here
                  </p>
                </div>
              )}

              {errorLogs && errorLogs.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent border-border/50">
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Site</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Message</TableHead>
                      <TableHead>Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {errorLogs.map((log) => (
                      <TableRow key={log.id} className="hover:bg-muted/20 border-border/50" data-testid={`row-error-log-${log.id}`}>
                        <TableCell className="whitespace-nowrap font-medium text-muted-foreground">
                          {getFormattedTimestamp(log.timestamp)}
                        </TableCell>
                        <TableCell className="font-medium">{log.siteName || "-"}</TableCell>
                        <TableCell>
                          {getErrorTypeBadge(log.type)}
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-muted-foreground">
                          {log.message}
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-muted-foreground text-sm">
                          {log.details || "-"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <DiffViewerDialog 
        open={showDiffDialog} 
        onOpenChange={setShowDiffDialog} 
        change={selectedChange}
      />
    </Layout>
  );
}
