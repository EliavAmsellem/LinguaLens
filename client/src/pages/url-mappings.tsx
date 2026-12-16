import { useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout/Layout";
import { useSites, useUrlMappings, useUpdateUrlMapping, useDeleteUrlMapping, useImportUrlMappings } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Download,
  Upload,
  Search,
  ExternalLink,
  Pencil,
  Check,
  X,
  Loader2,
  FileSpreadsheet,
  Globe,
  Link2,
  Radar,
} from "lucide-react";
import type { UrlMapping } from "@shared/schema";

const LANGUAGES = [
  { key: "englishUrl" as const, label: "English", flag: "🇬🇧" },
  { key: "frenchUrl" as const, label: "French", flag: "🇫🇷" },
  { key: "russianUrl" as const, label: "Russian", flag: "🇷🇺" },
  { key: "arabicUrl" as const, label: "Arabic", flag: "🇸🇦" },
];

function EditableUrlCell({
  mapping,
  langKey,
  onSave,
  isSaving,
}: {
  mapping: UrlMapping;
  langKey: "englishUrl" | "frenchUrl" | "russianUrl" | "arabicUrl";
  onSave: (id: string, key: string, value: string) => void;
  isSaving: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(mapping[langKey] || "");
  const currentValue = mapping[langKey] || "";

  const handleSave = () => {
    if (value !== currentValue) {
      onSave(mapping.id, langKey, value);
    }
    setEditing(false);
  };

  const handleCancel = () => {
    setValue(currentValue);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <Input
          data-testid={`input-url-${langKey}-${mapping.id}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-7 text-xs"
          placeholder="https://..."
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSave();
            if (e.key === "Escape") handleCancel();
          }}
          autoFocus
        />
        <Button
          data-testid={`button-save-${langKey}-${mapping.id}`}
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-green-600"
          onClick={handleSave}
          disabled={isSaving}
        >
          <Check className="h-3 w-3" />
        </Button>
        <Button
          data-testid={`button-cancel-${langKey}-${mapping.id}`}
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-red-600"
          onClick={handleCancel}
        >
          <X className="h-3 w-3" />
        </Button>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-1 group cursor-pointer min-h-[28px]"
      onClick={() => setEditing(true)}
    >
      {currentValue ? (
        <>
          <a
            href={currentValue}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-blue-600 hover:underline truncate max-w-[200px]"
            onClick={(e) => e.stopPropagation()}
            data-testid={`link-url-${langKey}-${mapping.id}`}
          >
            {currentValue}
          </a>
          <ExternalLink className="h-3 w-3 text-muted-foreground flex-shrink-0" />
        </>
      ) : (
        <span className="text-xs text-muted-foreground italic">Click to add URL</span>
      )}
      <Pencil className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 ml-auto" />
    </div>
  );
}

export default function UrlMappings() {
  const { data: sites } = useSites();
  const [selectedSiteId, setSelectedSiteId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const { data: mappings, isLoading } = useUrlMappings(
    selectedSiteId !== "all" ? selectedSiteId : undefined
  );
  const queryClient = useQueryClient();
  const updateMapping = useUpdateUrlMapping();
  const importMappings = useImportUrlMappings();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isScanning, setIsScanning] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const response = await fetch("/api/url-mappings/export/excel");
      if (!response.ok) throw new Error("Export failed");
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "url-mappings.xlsx";
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast({ title: "Export complete", description: "Excel file downloaded successfully." });
    } catch (error) {
      toast({ title: "Export failed", description: "Could not generate Excel file.", variant: "destructive" });
    } finally {
      setIsExporting(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const result = await importMappings.mutateAsync(file);
      toast({
        title: "Import complete",
        description: result.skipped
          ? `Imported ${result.count} URL mappings. Skipped ${result.skipped} rows with invalid URLs.`
          : `Imported ${result.count} URL mappings.`,
      });
    } catch (error) {
      toast({
        title: "Import failed",
        description: error instanceof Error ? error.message : "Could not import file.",
        variant: "destructive",
      });
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleScanUrls = async () => {
    setIsScanning(true);
    try {
      const body = selectedSiteId !== "all" ? { siteId: selectedSiteId } : {};
      const response = await fetch("/api/sites/scan-urls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error("Scan failed");
      const data = await response.json();
      const totalUrls = data.results?.reduce((sum: number, r: any) => sum + r.urlCount, 0) || 0;
      const siteName = data.results?.length === 1 ? data.results[0].name : `${data.results?.length || 0} sites`;
      queryClient.invalidateQueries({ queryKey: ["urlMappings"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast({
        title: "URL scan complete",
        description: `Discovered ${totalUrls} URLs for ${siteName}.`,
      });
    } catch (error) {
      toast({
        title: "Scan failed",
        description: "Could not scan websites for URLs.",
        variant: "destructive",
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleSaveUrl = (id: string, key: string, value: string) => {
    updateMapping.mutate(
      { id, data: { [key]: value } },
      {
        onSuccess: () => {
          toast({ title: "URL updated", description: "Translation URL saved successfully." });
        },
        onError: () => {
          toast({ title: "Update failed", description: "Could not save URL.", variant: "destructive" });
        },
      }
    );
  };

  const filteredMappings = mappings?.filter((m) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      m.title?.toLowerCase().includes(q) ||
      m.originalUrl.toLowerCase().includes(q) ||
      m.englishUrl?.toLowerCase().includes(q) ||
      m.frenchUrl?.toLowerCase().includes(q) ||
      m.russianUrl?.toLowerCase().includes(q) ||
      m.arabicUrl?.toLowerCase().includes(q)
    );
  });

  const getSiteName = (siteId: string) => {
    return sites?.find((s) => s.id === siteId)?.name || "Unknown Site";
  };

  const groupedBySite = filteredMappings?.reduce(
    (acc, mapping) => {
      const key = mapping.siteId;
      if (!acc[key]) acc[key] = [];
      acc[key].push(mapping);
      return acc;
    },
    {} as Record<string, UrlMapping[]>
  );

  const filledCount = mappings?.filter(
    (m) => m.englishUrl || m.frenchUrl || m.russianUrl || m.arabicUrl
  ).length || 0;

  const totalCount = mappings?.length || 0;

  return (
    <Layout>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground" data-testid="text-page-title">
            URL Mappings
          </h1>
          <p className="text-muted-foreground mt-1">
            Map scanned URLs to their equivalents in other languages.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={handleImport}
            data-testid="input-file-import"
          />
          <Button
            variant="outline"
            onClick={handleScanUrls}
            disabled={isScanning}
            data-testid="button-scan-urls"
          >
            {isScanning ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Radar className="mr-2 h-4 w-4" />
            )}
            {isScanning ? "Scanning..." : selectedSiteId !== "all" ? `Scan ${sites?.find(s => s.id === selectedSiteId)?.name || "Site"}` : "Scan All URLs"}
          </Button>
          <Button
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={importMappings.isPending}
            data-testid="button-import-excel"
          >
            {importMappings.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-2 h-4 w-4" />
            )}
            Import Excel
          </Button>
          <Button
            onClick={handleExport}
            disabled={isExporting}
            className="bg-primary text-primary-foreground hover:bg-primary/90 shadow-lg shadow-primary/20"
            data-testid="button-export-excel"
          >
            {isExporting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            Export Excel
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-500/10 rounded-lg">
                <Link2 className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="text-2xl font-bold" data-testid="text-total-urls">{totalCount}</p>
                <p className="text-xs text-muted-foreground">Total URLs</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-green-500/10 rounded-lg">
                <Globe className="h-5 w-5 text-green-500" />
              </div>
              <div>
                <p className="text-2xl font-bold" data-testid="text-mapped-urls">{filledCount}</p>
                <p className="text-xs text-muted-foreground">With Translations</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-orange-500/10 rounded-lg">
                <FileSpreadsheet className="h-5 w-5 text-orange-500" />
              </div>
              <div>
                <p className="text-2xl font-bold" data-testid="text-pending-urls">
                  {totalCount - filledCount}
                </p>
                <p className="text-xs text-muted-foreground">Pending Mapping</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search URLs or titles..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
            data-testid="input-search-urls"
          />
        </div>
        <Select value={selectedSiteId} onValueChange={setSelectedSiteId}>
          <SelectTrigger className="w-[250px]" data-testid="select-site-filter">
            <SelectValue placeholder="Filter by site" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sites</SelectItem>
            {sites?.map((site) => (
              <SelectItem key={site.id} value={site.id}>
                {site.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : !filteredMappings?.length ? (
        <Card>
          <CardContent className="py-12 text-center">
            <FileSpreadsheet className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">No URL Mappings Yet</h3>
            <p className="text-muted-foreground mb-4">
              Run a scan on your monitored sites first, then export the URLs to Excel or manage them here.
            </p>
            <Button onClick={handleExport} disabled={isExporting} data-testid="button-export-empty">
              <Download className="mr-2 h-4 w-4" />
              Export URLs to Excel
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {groupedBySite &&
            Object.entries(groupedBySite).map(([siteId, siteMappings]) => (
              <Card key={siteId}>
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg flex items-center gap-2" data-testid={`text-site-name-${siteId}`}>
                    <Globe className="h-5 w-5 text-primary" />
                    {getSiteName(siteId)}
                    <Badge variant="secondary" className="ml-2">
                      {siteMappings.length} URLs
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[250px]">Page Title</TableHead>
                          <TableHead className="w-[250px]">Original URL</TableHead>
                          {LANGUAGES.map((lang) => (
                            <TableHead key={lang.key} className="w-[250px]">
                              <span className="flex items-center gap-1">
                                <span>{lang.flag}</span>
                                {lang.label} URL
                              </span>
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {siteMappings.map((mapping) => (
                          <TableRow key={mapping.id} data-testid={`row-mapping-${mapping.id}`}>
                            <TableCell className="font-medium text-xs">
                              <span className="line-clamp-2" title={mapping.title || ""}>
                                {mapping.title || "—"}
                              </span>
                            </TableCell>
                            <TableCell>
                              <a
                                href={mapping.originalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-blue-600 hover:underline flex items-center gap-1 truncate max-w-[230px]"
                                data-testid={`link-original-${mapping.id}`}
                              >
                                {mapping.originalUrl}
                                <ExternalLink className="h-3 w-3 flex-shrink-0" />
                              </a>
                            </TableCell>
                            {LANGUAGES.map((lang) => (
                              <TableCell key={lang.key}>
                                <EditableUrlCell
                                  mapping={mapping}
                                  langKey={lang.key}
                                  onSave={handleSaveUrl}
                                  isSaving={updateMapping.isPending}
                                />
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            ))}
        </div>
      )}
    </Layout>
  );
}
