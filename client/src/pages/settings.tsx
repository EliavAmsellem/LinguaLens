
import { Layout } from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SettingsPage() {
  return (
    <Layout>
      <div className="mb-8">
        <h1 className="text-3xl font-heading font-bold text-foreground">Account Settings</h1>
        <p className="text-muted-foreground mt-1">Manage your API access and billing.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          {/* Account Profile */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>Profile Information</CardTitle>
              <CardDescription>Update your account details.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2">
                <Label>Organization Name</Label>
                <Input defaultValue="Acme Corp" />
              </div>
              <div className="grid gap-2">
                <Label>Contact Email</Label>
                <Input defaultValue="admin@acme.com" />
              </div>
              <Button>Save Profile</Button>
            </CardContent>
          </Card>

          {/* API Access */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>API Access</CardTitle>
              <CardDescription>Manage your API keys for programmatic access.</CardDescription>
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

        <div className="space-y-6">
          {/* Usage & Plan */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>Current Plan</CardTitle>
              <CardDescription>You are on the Pro Plan</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
               <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Sites Monitored</span>
                  <span className="font-medium">8 / 10</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-primary w-[80%]" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Monthly Checks</span>
                  <span className="font-medium">1,240 / 5,000</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-primary w-[25%]" />
                </div>
              </div>
              <Button variant="outline" className="w-full mt-2">Upgrade Plan</Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
