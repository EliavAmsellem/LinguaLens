import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { ExternalLink, Calendar, AlertTriangle } from "lucide-react";
import type { ChangeLog } from "@shared/schema";
import { format } from "date-fns";

interface DiffViewerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  change: ChangeLog | null;
}

function highlightDifferences(oldText: string, newText: string): { oldHtml: string; newHtml: string } {
  const oldWords = oldText.split(/\s+/);
  const newWords = newText.split(/\s+/);

  const addedWords = new Set(newWords.filter(w => !oldWords.includes(w)));
  const removedWords = new Set(oldWords.filter(w => !newWords.includes(w)));

  const oldHtml = oldWords
    .map(word => {
      if (removedWords.has(word)) {
        return `<span class="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 line-through px-0.5">${word}</span>`;
      }
      return word;
    })
    .join(' ');

  const newHtml = newWords
    .map(word => {
      if (addedWords.has(word)) {
        return `<span class="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 px-0.5">${word}</span>`;
      }
      return word;
    })
    .join(' ');

  return { oldHtml, newHtml };
}

export function DiffViewerDialog({ open, onOpenChange, change }: DiffViewerDialogProps) {
  if (!change) {
    return null;
  }

  const hasContent = change.oldContent && change.newContent;
  const diff = hasContent ? highlightDifferences(change.oldContent!, change.newContent!) : null;

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'high': return 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border-red-300 dark:border-red-700';
      case 'medium': return 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700';
      default: return 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh]">
        <DialogHeader>
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1">
              <DialogTitle className="text-xl mb-2">{change.siteName}</DialogTitle>
              <DialogDescription className="flex items-center gap-4 text-sm">
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  {format(new Date(change.timestamp), "MMM d, yyyy 'at' h:mm a")}
                </span>
                {change.url && (
                  <a 
                    href={change.url} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-primary hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Visit page
                  </a>
                )}
              </DialogDescription>
            </div>
            <Badge variant="outline" className={getSeverityColor(change.severity)}>
              <AlertTriangle className="h-3 w-3 mr-1" />
              {change.severity.toUpperCase()}
            </Badge>
          </div>
        </DialogHeader>

        <Separator className="my-4" />

        <div className="space-y-4">
          <div className="bg-muted/30 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="outline">{change.type}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{change.description}</p>
          </div>

          {!hasContent && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4 text-center">
              <p className="text-sm text-muted-foreground">
                Content comparison not available for this change entry.
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                This feature was recently added and only works for new changes.
              </p>
            </div>
          )}

          {hasContent && diff && (
            <ScrollArea className="h-[400px] rounded-lg border border-border">
              <div className="p-6 space-y-6">
                <div>
                  <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                    <span className="inline-block w-1 h-4 bg-red-500 rounded"></span>
                    Previous Content
                  </h3>
                  <div 
                    className="text-sm leading-relaxed bg-muted/30 p-4 rounded-lg"
                    dangerouslySetInnerHTML={{ __html: diff.oldHtml }}
                  />
                </div>

                <Separator />

                <div>
                  <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                    <span className="inline-block w-1 h-4 bg-green-500 rounded"></span>
                    New Content
                  </h3>
                  <div 
                    className="text-sm leading-relaxed bg-muted/30 p-4 rounded-lg"
                    dangerouslySetInnerHTML={{ __html: diff.newHtml }}
                  />
                </div>

                <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold">Legend:</span>{" "}
                    <span className="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 line-through px-1">Removed</span>
                    {" "}<span className="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 px-1">Added</span>
                  </p>
                </div>
              </div>
            </ScrollArea>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
