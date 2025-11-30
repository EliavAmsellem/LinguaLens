import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { ExternalLink, Calendar, AlertTriangle, Plus, Minus, FileEdit, FilePlus, FileX, Trash2 } from "lucide-react";
import type { ChangeLog } from "@shared/schema";
import { format } from "date-fns";

interface DiffViewerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  change: ChangeLog | null;
}

interface ParsedContent {
  title: string;
  description: string;
  textContent: string;
  links: Array<{ title: string; url: string }>;
}

function parseContent(content: string): ParsedContent {
  const lines = content.split("\n");
  const titleLine = lines.find(l => l.startsWith("TITLE:")) || "TITLE:";
  const descLine = lines.find(l => l.startsWith("DESCRIPTION:")) || "DESCRIPTION:";
  const contentLine = lines.find(l => l.startsWith("CONTENT:")) || "CONTENT:";
  
  const linksStartIndex = lines.findIndex(l => l === "LINKS:");
  const linkLines = linksStartIndex >= 0 ? lines.slice(linksStartIndex + 1) : [];
  
  const links = linkLines
    .filter(l => l.startsWith("LINK:"))
    .map(l => {
      const parts = l.replace("LINK:", "").split("|");
      return { title: parts[0] || "", url: parts[1] || "" };
    });

  return {
    title: titleLine.replace("TITLE:", ""),
    description: descLine.replace("DESCRIPTION:", ""),
    textContent: contentLine.replace("CONTENT:", ""),
    links
  };
}

interface DetectedChangeItem {
  type: 'new_page' | 'new_paragraph' | 'word_modified' | 'page_deleted' | 'text_deleted';
  title?: string;
  url?: string;
  newContent?: string;
  oldContent?: string;
}

function detectChanges(oldContent: ParsedContent, newContent: ParsedContent, siteUrl: string): DetectedChangeItem[] {
  const changes: DetectedChangeItem[] = [];

  const oldUrls = new Set(oldContent.links.map(l => l.url));
  const newUrls = new Set(newContent.links.map(l => l.url));

  const newPages = newContent.links.filter(l => !oldUrls.has(l.url));
  for (const page of newPages) {
    changes.push({
      type: 'new_page',
      title: page.title,
      url: page.url
    });
  }

  const deletedPages = oldContent.links.filter(l => !newUrls.has(l.url));
  for (const page of deletedPages) {
    changes.push({
      type: 'page_deleted',
      title: page.title,
      url: page.url
    });
  }

  const oldSentences = oldContent.textContent.split(/[.!?،。]/g).map(s => s.trim()).filter(s => s.length > 5);
  const newSentences = newContent.textContent.split(/[.!?،。]/g).map(s => s.trim()).filter(s => s.length > 5);

  const oldSet = new Set(oldSentences);
  const newSet = new Set(newSentences);

  const newParagraphs = newSentences.filter(s => !oldSet.has(s));
  const deletedText = oldSentences.filter(s => !newSet.has(s));

  if (newParagraphs.length > 0 && deletedText.length > 0 && 
      newParagraphs.length === deletedText.length) {
    for (let i = 0; i < newParagraphs.length; i++) {
      const oldWords = deletedText[i].split(/\s+/);
      const newWords = newParagraphs[i].split(/\s+/);
      
      if (Math.abs(oldWords.length - newWords.length) <= 3) {
        let diffCount = 0;
        let oldDiff = "";
        let newDiff = "";
        
        const maxLen = Math.max(oldWords.length, newWords.length);
        for (let j = 0; j < maxLen; j++) {
          if (oldWords[j] !== newWords[j]) {
            diffCount++;
            if (oldWords[j]) oldDiff += (oldDiff ? " " : "") + oldWords[j];
            if (newWords[j]) newDiff += (newDiff ? " " : "") + newWords[j];
          }
        }
        
        if (diffCount <= 5 && diffCount > 0) {
          changes.push({
            type: 'word_modified',
            oldContent: oldDiff || deletedText[i],
            newContent: newDiff || newParagraphs[i],
            url: siteUrl
          });
        }
      }
    }
  } else {
    for (const para of newParagraphs) {
      changes.push({
        type: 'new_paragraph',
        newContent: para,
        url: siteUrl
      });
    }

    for (const text of deletedText) {
      changes.push({
        type: 'text_deleted',
        oldContent: text,
        url: siteUrl
      });
    }
  }

  return changes;
}

function getChangeTypeInfo(type: string) {
  switch (type) {
    case 'new_page':
      return { icon: FilePlus, label: 'New Page Added', color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-50 dark:bg-blue-900/20' };
    case 'new_paragraph':
      return { icon: Plus, label: 'New Content Added', color: 'text-green-600 dark:text-green-400', bg: 'bg-green-50 dark:bg-green-900/20' };
    case 'word_modified':
      return { icon: FileEdit, label: 'Content Modified', color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-900/20' };
    case 'page_deleted':
      return { icon: FileX, label: 'Page Deleted', color: 'text-red-600 dark:text-red-400', bg: 'bg-red-50 dark:bg-red-900/20' };
    case 'text_deleted':
      return { icon: Trash2, label: 'Content Deleted', color: 'text-red-600 dark:text-red-400', bg: 'bg-red-50 dark:bg-red-900/20' };
    default:
      return { icon: FileEdit, label: 'Content Update', color: 'text-gray-600 dark:text-gray-400', bg: 'bg-gray-50 dark:bg-gray-900/20' };
  }
}

export function DiffViewerDialog({ open, onOpenChange, change }: DiffViewerDialogProps) {
  if (!change) {
    return null;
  }

  const hasContent = change.oldContent && change.newContent;
  
  let detectedChanges: DetectedChangeItem[] = [];
  if (hasContent) {
    try {
      const oldParsed = parseContent(change.oldContent!);
      const newParsed = parseContent(change.newContent!);
      detectedChanges = detectChanges(oldParsed, newParsed, change.url || '');
    } catch (e) {
      console.error('Failed to parse content:', e);
    }
  }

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

          {hasContent && detectedChanges.length > 0 && (
            <ScrollArea className="h-[400px] rounded-lg border border-border">
              <div className="p-6 space-y-4">
                {detectedChanges.map((item, index) => {
                  const typeInfo = getChangeTypeInfo(item.type);
                  const Icon = typeInfo.icon;

                  return (
                    <div key={index} className={`${typeInfo.bg} border rounded-lg p-4`}>
                      <div className="flex items-center gap-2 mb-3">
                        <Icon className={`h-4 w-4 ${typeInfo.color}`} />
                        <span className={`font-semibold text-sm ${typeInfo.color}`}>
                          {typeInfo.label}
                        </span>
                      </div>

                      {item.type === 'new_page' && (
                        <div className="space-y-2">
                          <div className="text-sm">
                            <span className="font-medium">Title: </span>
                            <span className="text-foreground">{item.title}</span>
                          </div>
                          <div className="text-sm">
                            <span className="font-medium">URL: </span>
                            <a 
                              href={item.url} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-blue-600 dark:text-blue-400 hover:underline break-all"
                            >
                              {item.url}
                            </a>
                          </div>
                        </div>
                      )}

                      {item.type === 'new_paragraph' && (
                        <div className="bg-green-100 dark:bg-green-900/30 rounded p-3 text-sm leading-relaxed" dir="auto">
                          <span className="text-green-800 dark:text-green-200">{item.newContent}</span>
                        </div>
                      )}

                      {item.type === 'word_modified' && (
                        <div className="space-y-3">
                          <div>
                            <span className="text-xs font-medium text-red-600 dark:text-red-400 uppercase">Removed:</span>
                            <div className="bg-red-100 dark:bg-red-900/30 rounded p-3 mt-1 text-sm line-through text-red-800 dark:text-red-200" dir="auto">
                              {item.oldContent}
                            </div>
                          </div>
                          <div>
                            <span className="text-xs font-medium text-green-600 dark:text-green-400 uppercase">Added:</span>
                            <div className="bg-green-100 dark:bg-green-900/30 rounded p-3 mt-1 text-sm text-green-800 dark:text-green-200" dir="auto">
                              {item.newContent}
                            </div>
                          </div>
                        </div>
                      )}

                      {item.type === 'page_deleted' && (
                        <div className="space-y-2">
                          <div className="text-sm">
                            <span className="font-medium">Title: </span>
                            <span className="text-red-700 dark:text-red-300 line-through">{item.title}</span>
                          </div>
                          <div className="text-sm">
                            <span className="font-medium">URL: </span>
                            <span className="text-red-600 dark:text-red-400 line-through break-all">{item.url}</span>
                          </div>
                        </div>
                      )}

                      {item.type === 'text_deleted' && (
                        <div className="bg-red-100 dark:bg-red-900/30 rounded p-3 text-sm leading-relaxed line-through" dir="auto">
                          <span className="text-red-800 dark:text-red-200">{item.oldContent}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )}

          {hasContent && detectedChanges.length === 0 && (
            <div className="bg-muted/30 border rounded-lg p-4 text-center">
              <p className="text-sm text-muted-foreground">
                Minor changes detected that don't fit into specific categories.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
