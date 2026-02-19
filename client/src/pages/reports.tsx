
import { useState } from "react";
import { Layout } from "@/components/layout/Layout";
import { useChangeLogs } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, Filter, Search, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { DiffViewerDialog } from "@/components/reports/DiffViewerDialog";
import type { ChangeLog } from "@shared/schema";

export default function Reports() {
  const { data: changes, isLoading, error } = useChangeLogs();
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

  return (
    <Layout>
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground">Change Reports</h1>
          <p className="text-muted-foreground mt-1">Detailed history of all detected changes.</p>
        </div>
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

      <DiffViewerDialog 
        open={showDiffDialog} 
        onOpenChange={setShowDiffDialog} 
        change={selectedChange}
      />
    </Layout>
  );
}
