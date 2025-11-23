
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

export default function SettingsPage() {
  return (
    <Layout>
      <div className="mb-8">
        <h1 className="text-3xl font-heading font-bold text-foreground">Settings</h1>
        <p className="text-muted-foreground mt-1">Configure notifications, language preferences, and API access.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          {/* Notification Settings */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>Email Notifications</CardTitle>
              <CardDescription>Manage how and when you receive change reports.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Immediate Alerts</Label>
                  <p className="text-sm text-muted-foreground">Receive emails immediately when critical changes are detected.</p>
                </div>
                <Switch defaultChecked />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Daily Digest</Label>
                  <p className="text-sm text-muted-foreground">Get a summary of all changes once a day.</p>
                </div>
                <Switch defaultChecked />
              </div>
              <Separator />
              <div className="grid gap-2">
                <Label>Recipient Email Addresses</Label>
                <Input defaultValue="admin@acme.com, team@acme.com" />
                <p className="text-xs text-muted-foreground">Separate multiple emails with commas.</p>
              </div>
            </CardContent>
          </Card>

          {/* Language Settings */}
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
          {/* API Access */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>API Access</CardTitle>
              <CardDescription>Manage your API keys.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>API Key</Label>
                <div className="relative">
                  <Input value="sk_live_51Mz...X9s2" readOnly className="font-mono text-xs pr-20" />
                  <Button size="sm" variant="ghost" className="absolute right-1 top-1 h-7">Copy</Button>
                </div>
              </div>
              <Button variant="outline" className="w-full">Regenerate Key</Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
