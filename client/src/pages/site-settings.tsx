import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { Layout } from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Save, HelpCircle, Loader2, Trash2, Plus, ExternalLink } from "lucide-react";
import { Link, useRoute, useLocation } from "wouter";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useSite, useUpdateSite, useDeleteSite, useGlobalRecipients, useRecipients, useCreateRecipient, useDeleteRecipient, useUpdateRecipient } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import type { InsertMonitoredSite } from "@shared/schema";
import { formatDistanceToNow } from "date-fns";

const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'he', name: 'Hebrew' },
  { code: 'ar', name: 'Arabic' },
  { code: 'ru', name: 'Russian' },
];

export default function SiteSettings() {
  const [match, params] = useRoute("/sites/:id/settings");
  const [, setLocation] = useLocation();
  const siteId = params?.id;
  const { toast } = useToast();
  
  const { data: site, isLoading } = useSite(siteId);
  const { data: globalRecipients = [] } = useGlobalRecipients();
  const { data: siteRecipients = [] } = useRecipients(siteId);
  const updateSite = useUpdateSite();
  const deleteSite = useDeleteSite();
  const createRecipient = useCreateRecipient();
  const deleteRecipient = useDeleteRecipient();
  const updateRecipient = useUpdateRecipient();
  
  const [newRecipientEmail, setNewRecipientEmail] = useState("");
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(["en"]);
  const [immediateAlerts, setImmediateAlerts] = useState(true);

  const { register, handleSubmit, setValue, watch, reset } = useForm<Partial<InsertMonitoredSite>>({
    defaultValues: {
      frequency: "Daily",
      scope: "exact",
      sensitivity: "medium",
    }
  });

  useEffect(() => {
    if (site) {
      reset({
        name: site.name,
        url: site.url,
        frequency: site.frequency,
        scope: site.scope,
        sensitivity: site.sensitivity,
        status: site.status,
      });
    }
  }, [site, reset]);

  const onSubmit = async (data: Partial<InsertMonitoredSite>) => {
    if (!siteId) return;
    
    try {
      await updateSite.mutateAsync({ id: siteId, data });
      toast({
        title: "Settings saved",
        description: "Site configuration has been updated successfully.",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to save settings. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleDelete = async () => {
    if (!siteId || !site) return;
    
    if (window.confirm(`Are you sure you want to delete "${site.name}"? This action cannot be undone.`)) {
      try {
        await deleteSite.mutateAsync(siteId);
        toast({
          title: "Site deleted",
          description: `${site.name} has been removed from monitoring.`,
        });
        setLocation("/sites");
      } catch (error) {
        toast({
          title: "Error",
          description: "Failed to delete site. Please try again.",
          variant: "destructive",
        });
      }
    }
  };

  const handleAddRecipient = async () => {
    if (!siteId || !newRecipientEmail) return;
    
    try {
      await createRecipient.mutateAsync({
        siteId,
        data: {
          email: newRecipientEmail,
          languages: selectedLanguages,
          immediateAlerts,
          dailyDigest: false,
        }
      });
      toast({
        title: "Recipient added",
        description: `${newRecipientEmail} will receive notifications.`,
      });
      setNewRecipientEmail("");
      setSelectedLanguages(["en"]);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to add recipient. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleDeleteRecipient = async (recipientId: string, email: string) => {
    if (!siteId) return;
    
    if (window.confirm(`Remove ${email} from receiving notifications?`)) {
      try {
        await deleteRecipient.mutateAsync({ id: recipientId, siteId });
        toast({
          title: "Recipient removed",
          description: `${email} will no longer receive notifications.`,
        });
      } catch (error) {
        toast({
          title: "Error",
          description: "Failed to remove recipient.",
          variant: "destructive",
        });
      }
    }
  };

  const toggleLanguage = (langCode: string) => {
    setSelectedLanguages(prev => 
      prev.includes(langCode) 
        ? prev.filter(l => l !== langCode)
        : [...prev, langCode]
    );
  };

  if (isLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-[50vh]">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </Layout>
    );
  }

  if (!site) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center h-[50vh]">
          <h2 className="text-xl font-bold mb-4">Site not found</h2>
          <Link href="/sites">
            <Button>Return to Sites</Button>
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="mb-8">
        <Link href="/sites">
          <Button variant="ghost" className="mb-4 pl-0 hover:bg-transparent hover:text-primary" data-testid="button-back">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Sites
          </Button>
        </Link>
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-3xl font-heading font-bold text-foreground">Configuration</h1>
              <Badge variant="outline" className="text-base px-3 py-0.5">{site.name}</Badge>
            </div>
            <p className="text-muted-foreground mt-1">Manage monitoring preferences for {site.url}</p>
          </div>
          <Button 
            className="bg-primary text-primary-foreground shadow-lg shadow-primary/20"
            onClick={handleSubmit(onSubmit)}
            disabled={updateSite.isPending}
            data-testid="button-save-settings"
          >
            {updateSite.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" /> Save Changes
              </>
            )}
          </Button>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            {/* Monitoring Configuration */}
            <Card className="bg-card border-border/50">
              <CardHeader>
                <CardTitle>Monitoring Rules</CardTitle>
                <CardDescription>Define how and when we check this site.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-2">
                  <Label htmlFor="frequency">Check Frequency</Label>
                  <Select value={watch("frequency")} onValueChange={(value) => setValue("frequency", value)}>
                    <SelectTrigger id="frequency" data-testid="select-frequency">
                      <SelectValue placeholder="Select frequency" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Daily">Daily</SelectItem>
                      <SelectItem value="Weekly">Weekly</SelectItem>
                      <SelectItem value="Monthly">Monthly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-2">
                  <Label>Scope</Label>
                  <RadioGroup value={watch("scope")} onValueChange={(value) => setValue("scope", value)} className="grid gap-2">
                    <div className="flex items-center space-x-2 border border-border/50 rounded-md p-3 hover:bg-muted/20 transition-colors cursor-pointer">
                      <RadioGroupItem value="exact" id="r1" data-testid="radio-scope-exact" />
                      <Label htmlFor="r1" className="flex-1 cursor-pointer">
                        <span className="font-medium">Exact URL only</span>
                        <p className="text-xs text-muted-foreground mt-0.5">Only monitor changes on this specific page</p>
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2 border border-border/50 rounded-md p-3 hover:bg-muted/20 transition-colors cursor-pointer">
                      <RadioGroupItem value="recursive" id="r2" data-testid="radio-scope-recursive" />
                      <Label htmlFor="r2" className="flex-1 cursor-pointer">
                        <span className="font-medium">Recursive (Directory)</span>
                        <p className="text-xs text-muted-foreground mt-0.5">Monitor this page and all sub-pages within this path</p>
                      </Label>
                    </div>
                  </RadioGroup>
                </div>
                
                <div className="grid gap-2">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="sensitivity">Sensitivity Level</Label>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <HelpCircle className="h-4 w-4 text-muted-foreground" />
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Controls how small changes are handled.</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <Select value={watch("sensitivity")} onValueChange={(value) => setValue("sensitivity", value)}>
                    <SelectTrigger id="sensitivity" data-testid="select-sensitivity">
                      <SelectValue placeholder="Select sensitivity" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="high">High (Detect minor text changes)</SelectItem>
                      <SelectItem value="medium">Medium (Ignore timestamps/ads)</SelectItem>
                      <SelectItem value="low">Low (Major structural changes only)</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Determines what counts as a significant change.</p>
                </div>
              </CardContent>
            </Card>

            {/* Email Recipients */}
            <Card className="bg-card border-border/50">
              <CardHeader>
                <CardTitle>Email Recipients</CardTitle>
                <CardDescription>Global recipients receive notifications for all sites. Add site-specific recipients below.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Global Recipients (Read-only) */}
                {globalRecipients.length > 0 && (
                  <>
                    <div className="space-y-2">
                      <Label className="text-sm text-muted-foreground">Global Recipients (All Sites)</Label>
                      <div className="space-y-2">
                        {globalRecipients.map((recipient) => (
                          <div key={recipient.id} className="flex items-center justify-between p-3 border border-border/50 rounded-md bg-muted/10">
                            <div className="flex-1">
                              <div className="font-medium text-sm">{recipient.email}</div>
                              <div className="text-xs text-muted-foreground mt-1">
                                Languages: {recipient.languages.join(", ")} • Configured in Account Settings
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Manage global recipients in <Link href="/settings" className="text-primary hover:underline">Account Settings</Link>
                      </p>
                    </div>
                    <Separator />
                  </>
                )}

                {/* Site-Specific Recipients */}
                {siteRecipients.length > 0 && (
                  <>
                    <div className="space-y-2">
                      <Label className="text-sm text-muted-foreground">Site-Specific Recipients</Label>
                      <div className="space-y-2">
                        {siteRecipients.map((recipient) => (
                          <div key={recipient.id} className="flex items-center justify-between p-3 border border-border/50 rounded-md">
                            <div className="flex-1">
                              <div className="font-medium" data-testid={`text-recipient-${recipient.id}`}>{recipient.email}</div>
                              <div className="text-xs text-muted-foreground mt-1">
                                Languages: {recipient.languages.join(", ")}
                              </div>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteRecipient(recipient.id, recipient.email)}
                              data-testid={`button-delete-recipient-${recipient.id}`}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                    <Separator />
                  </>
                )}

                <div className="space-y-4">
                  <Label>Add Site-Specific Recipient</Label>
                  <p className="text-xs text-muted-foreground">Add additional recipients for this site only.</p>
                  <div className="flex gap-2">
                    <Input
                      type="email"
                      placeholder="email@example.com"
                      value={newRecipientEmail}
                      onChange={(e) => setNewRecipientEmail(e.target.value)}
                      data-testid="input-recipient-email"
                    />
                    <Button
                      type="button"
                      onClick={handleAddRecipient}
                      disabled={!newRecipientEmail || createRecipient.isPending}
                      data-testid="button-add-recipient"
                    >
                      {createRecipient.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <><Plus className="mr-2 h-4 w-4" /> Add</>
                      )}
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <div key={lang.code} className="flex items-center space-x-2">
                        <Switch
                          id={`lang-${lang.code}`}
                          checked={selectedLanguages.includes(lang.code)}
                          onCheckedChange={() => toggleLanguage(lang.code)}
                          data-testid={`switch-lang-${lang.code}`}
                        />
                        <Label htmlFor={`lang-${lang.code}`}>{lang.name}</Label>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center space-x-2">
                    <Switch
                      id="immediate-alerts"
                      checked={immediateAlerts}
                      onCheckedChange={setImmediateAlerts}
                      data-testid="switch-immediate-alerts"
                    />
                    <Label htmlFor="immediate-alerts">Send immediate alerts</Label>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            {/* Site Info Sidebar */}
            <Card className="bg-card border-border/50">
              <CardHeader>
                <CardTitle>Target Info</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Target URL</Label>
                  <div className="flex gap-2">
                    <Input value={site.url} readOnly className="bg-muted/30" />
                    <Button size="icon" variant="outline" asChild>
                      <a href={site.url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </Button>
                  </div>
                </div>
                
                <Separator />
                
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Last Checked</Label>
                  <div className="font-medium">
                    {site.lastChecked 
                      ? (() => { try { return formatDistanceToNow(new Date(site.lastChecked), { addSuffix: true }); } catch { return "Unknown"; } })()
                      : "Never"
                    }
                  </div>
                </div>
                
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Status</Label>
                  <Badge variant={site.status === 'active' ? 'default' : 'secondary'} className="capitalize">
                    {site.status}
                  </Badge>
                </div>
                
                <Separator />
                
                <Button 
                  type="button"
                  variant="destructive" 
                  className="w-full mt-2"
                  onClick={handleDelete}
                  disabled={deleteSite.isPending}
                  data-testid="button-delete-site"
                >
                  {deleteSite.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Deleting...
                    </>
                  ) : (
                    "Delete Monitor"
                  )}
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </Layout>
  );
}
