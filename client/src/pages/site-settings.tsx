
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
import { ArrowLeft, Save, HelpCircle } from "lucide-react";
import { Link, useRoute } from "wouter";
import { mockSites } from "@/lib/mock-data";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export default function SiteSettings() {
  const [match, params] = useRoute("/sites/:id/settings");
  const siteId = params?.id;
  const site = mockSites.find(s => s.id === siteId);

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
          <Button variant="ghost" className="mb-4 pl-0 hover:bg-transparent hover:text-primary">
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
          <Button className="bg-primary text-primary-foreground shadow-lg shadow-primary/20">
            <Save className="mr-2 h-4 w-4" /> Save Changes
          </Button>
        </div>
      </div>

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
                <Label>Check Frequency</Label>
                <Select defaultValue={site.frequency}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select frequency" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Hourly">Hourly</SelectItem>
                    <SelectItem value="Daily">Daily</SelectItem>
                    <SelectItem value="Weekly">Weekly</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>Scope</Label>
                <RadioGroup defaultValue="exact" className="grid gap-2">
                  <div className="flex items-center space-x-2 border border-border/50 rounded-md p-3 hover:bg-muted/20 transition-colors cursor-pointer">
                    <RadioGroupItem value="exact" id="r1" />
                    <Label htmlFor="r1" className="flex-1 cursor-pointer">
                      <span className="font-medium">Exact URL only</span>
                      <p className="text-xs text-muted-foreground mt-0.5">Only monitor changes on this specific page</p>
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2 border border-border/50 rounded-md p-3 hover:bg-muted/20 transition-colors cursor-pointer">
                    <RadioGroupItem value="recursive" id="r2" />
                    <Label htmlFor="r2" className="flex-1 cursor-pointer">
                      <span className="font-medium">Recursive (Directory)</span>
                      <p className="text-xs text-muted-foreground mt-0.5">Monitor this page and all sub-pages within this path</p>
                    </Label>
                  </div>
                </RadioGroup>
              </div>
              
              <div className="grid gap-2">
                <div className="flex items-center gap-2">
                  <Label>Sensitivity Level</Label>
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
                <Select defaultValue="medium">
                  <SelectTrigger>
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

          {/* Notification Settings (Per Site) */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>Email Notifications</CardTitle>
              <CardDescription>Manage alerts specific to this site.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Immediate Alerts</Label>
                  <p className="text-sm text-muted-foreground">Receive emails immediately when changes are detected.</p>
                </div>
                <Switch defaultChecked />
              </div>
              <Separator />
              <div className="grid gap-2">
                <Label>Recipient Email Addresses</Label>
                <Input defaultValue="admin@acme.com" />
                <p className="text-xs text-muted-foreground">Override global recipients for this site.</p>
              </div>
            </CardContent>
          </Card>

          {/* Language Settings (Per Site) */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>Translation & Localization</CardTitle>
              <CardDescription>Configure languages for automated report translation.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-2">
                <Label>Default Report Language</Label>
                <Select defaultValue="en">
                  <SelectTrigger>
                    <SelectValue placeholder="Select language" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="es">Spanish</SelectItem>
                    <SelectItem value="fr">French</SelectItem>
                    <SelectItem value="he">Hebrew</SelectItem>
                    <SelectItem value="ar">Arabic</SelectItem>
                    <SelectItem value="ru">Russian</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-3">
                <Label>Additional Languages</Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {['English', 'Spanish', 'French', 'Hebrew', 'Arabic', 'Russian'].map((lang) => (
                    <div key={lang} className="flex items-center space-x-2">
                      <Switch id={`lang-${lang}`} />
                      <Label htmlFor={`lang-${lang}`}>{lang}</Label>
                    </div>
                  ))}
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
                      <ArrowLeft className="h-4 w-4 rotate-135" />
                    </a>
                  </Button>
                </div>
              </div>
              
              <Separator />
              
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Last Checked</Label>
                <div className="font-medium">{site.lastChecked}</div>
              </div>
              
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Total Changes Detected</Label>
                <div className="font-medium">{site.changes}</div>
              </div>
              
              <Separator />
              
              <Button variant="destructive" className="w-full mt-2">
                Delete Monitor
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
