import { useState, useEffect } from "react";
import { Layout } from "@/components/layout/Layout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useGlobalRecipients, useCreateGlobalRecipient, useDeleteGlobalRecipient, useProfile, useUpdateProfile } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Trash2, Plus, Save } from "lucide-react";
import type { UpdateUser } from "@shared/schema";

const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'he', name: 'Hebrew' },
  { code: 'ar', name: 'Arabic' },
  { code: 'ru', name: 'Russian' },
];

export default function SettingsPage() {
  const { data: profile, isLoading: profileLoading } = useProfile();
  const { data: globalRecipients = [], isLoading } = useGlobalRecipients();
  const createGlobalRecipient = useCreateGlobalRecipient();
  const deleteGlobalRecipient = useDeleteGlobalRecipient();
  const updateProfile = useUpdateProfile();
  const { toast } = useToast();

  const [newRecipientEmail, setNewRecipientEmail] = useState("");
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(["en"]);
  const [immediateAlerts, setImmediateAlerts] = useState(true);

  const [profileForm, setProfileForm] = useState({
    username: "",
    password: "",
    organizationName: "",
    contactEmail: "",
    contactPhone: "",
    address: "",
  });

  useEffect(() => {
    if (profile) {
      setProfileForm({
        username: profile.username || "",
        password: "",
        organizationName: profile.organizationName || "",
        contactEmail: profile.contactEmail || "",
        contactPhone: profile.contactPhone || "",
        address: profile.address || "",
      });
    }
  }, [profile]);

  const handleAddRecipient = async () => {
    if (!newRecipientEmail) return;

    try {
      await createGlobalRecipient.mutateAsync({
        email: newRecipientEmail,
        languages: selectedLanguages,
        immediateAlerts,
        dailyDigest: false,
      });
      toast({
        title: "Recipient added",
        description: `${newRecipientEmail} will receive notifications for all sites.`,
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
    if (window.confirm(`Remove ${email} from global recipients?`)) {
      try {
        await deleteGlobalRecipient.mutateAsync(recipientId);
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

  const handleSaveProfile = async () => {
    if (!profile?.id) return;

    try {
      const updateData: UpdateUser = {
        username: profileForm.username,
        organizationName: profileForm.organizationName || undefined,
        contactEmail: profileForm.contactEmail || undefined,
        contactPhone: profileForm.contactPhone || undefined,
        address: profileForm.address || undefined,
      };

      if (profileForm.password) {
        updateData.password = profileForm.password;
      }

      await updateProfile.mutateAsync({
        id: profile.id,
        data: updateData,
      });

      toast({
        title: "Profile updated",
        description: "Your account information has been saved.",
      });

      setProfileForm(prev => ({ ...prev, password: "" }));
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update profile. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <Layout>
      <div className="mb-8">
        <h1 className="text-3xl font-heading font-bold text-foreground">Account Settings</h1>
        <p className="text-muted-foreground mt-1">Manage global preferences and notification recipients.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          {/* Account Profile */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>Account Profile</CardTitle>
              <CardDescription>Manage your account information and credentials.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {profileLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : (
                <>
                  <div className="grid gap-4">
                    <div className="grid gap-2">
                      <Label htmlFor="username">Username</Label>
                      <Input
                        id="username"
                        value={profileForm.username}
                        onChange={(e) => setProfileForm(prev => ({ ...prev, username: e.target.value }))}
                        data-testid="input-username"
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="password">Password (leave blank to keep current)</Label>
                      <Input
                        id="password"
                        type="password"
                        placeholder="••••••••"
                        value={profileForm.password}
                        onChange={(e) => setProfileForm(prev => ({ ...prev, password: e.target.value }))}
                        data-testid="input-password"
                      />
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-4">
                    <h3 className="font-medium">Organization Details</h3>
                    <div className="grid gap-4">
                      <div className="grid gap-2">
                        <Label htmlFor="organizationName">Organization Name</Label>
                        <Input
                          id="organizationName"
                          value={profileForm.organizationName}
                          onChange={(e) => setProfileForm(prev => ({ ...prev, organizationName: e.target.value }))}
                          data-testid="input-organization-name"
                        />
                      </div>
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-4">
                    <h3 className="font-medium">Contact Information</h3>
                    <div className="grid gap-4">
                      <div className="grid gap-2">
                        <Label htmlFor="contactEmail">Contact Email</Label>
                        <Input
                          id="contactEmail"
                          type="email"
                          value={profileForm.contactEmail}
                          onChange={(e) => setProfileForm(prev => ({ ...prev, contactEmail: e.target.value }))}
                          data-testid="input-contact-email"
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="contactPhone">Contact Phone</Label>
                        <Input
                          id="contactPhone"
                          type="tel"
                          value={profileForm.contactPhone}
                          onChange={(e) => setProfileForm(prev => ({ ...prev, contactPhone: e.target.value }))}
                          data-testid="input-contact-phone"
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="address">Address</Label>
                        <Textarea
                          id="address"
                          value={profileForm.address}
                          onChange={(e) => setProfileForm(prev => ({ ...prev, address: e.target.value }))}
                          rows={3}
                          data-testid="input-address"
                        />
                      </div>
                    </div>
                  </div>

                  <Button 
                    onClick={handleSaveProfile} 
                    disabled={updateProfile.isPending}
                    data-testid="button-save-profile"
                  >
                    {updateProfile.isPending ? (
                      <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...</>
                    ) : (
                      <><Save className="mr-2 h-4 w-4" /> Save Profile</>
                    )}
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          {/* Global Email Recipients */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>Global Email Recipients</CardTitle>
              <CardDescription>
                These recipients will receive notifications for ALL monitored websites.
                You can add site-specific recipients in each site's settings.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : (
                <>
                  {globalRecipients.length > 0 && (
                    <div className="space-y-4">
                      {globalRecipients.map((recipient) => (
                        <div key={recipient.id} className="flex items-center justify-between p-3 border border-border/50 rounded-md bg-muted/20">
                          <div className="flex-1">
                            <div className="font-medium" data-testid={`text-global-recipient-${recipient.id}`}>
                              {recipient.email}
                            </div>
                            <div className="text-xs text-muted-foreground mt-1">
                              Languages: {recipient.languages.join(", ")} • 
                              {recipient.immediateAlerts ? " Immediate alerts" : " Daily digest only"}
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteRecipient(recipient.id, recipient.email)}
                            data-testid={`button-delete-global-recipient-${recipient.id}`}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  {globalRecipients.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      <p>No global recipients yet.</p>
                      <p className="text-sm">Add recipients below to receive notifications for all monitored sites.</p>
                    </div>
                  )}

                  <Separator />

                  <div className="space-y-4">
                    <Label>Add New Global Recipient</Label>
                    <div className="flex gap-2">
                      <Input
                        type="email"
                        placeholder="email@example.com"
                        value={newRecipientEmail}
                        onChange={(e) => setNewRecipientEmail(e.target.value)}
                        data-testid="input-global-recipient-email"
                      />
                      <Button
                        type="button"
                        onClick={handleAddRecipient}
                        disabled={!newRecipientEmail || createGlobalRecipient.isPending}
                        data-testid="button-add-global-recipient"
                      >
                        {createGlobalRecipient.isPending ? (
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
                            id={`global-lang-${lang.code}`}
                            checked={selectedLanguages.includes(lang.code)}
                            onCheckedChange={() => toggleLanguage(lang.code)}
                            data-testid={`switch-global-lang-${lang.code}`}
                          />
                          <Label htmlFor={`global-lang-${lang.code}`}>{lang.name}</Label>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center space-x-2">
                      <Switch
                        id="global-immediate-alerts"
                        checked={immediateAlerts}
                        onCheckedChange={setImmediateAlerts}
                        data-testid="switch-global-immediate-alerts"
                      />
                      <Label htmlFor="global-immediate-alerts">Send immediate alerts</Label>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {/* Info Sidebar */}
          <Card className="bg-card border-border/50">
            <CardHeader>
              <CardTitle>About Global Recipients</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <p>
                Global recipients receive change notifications for <strong>all monitored websites</strong>.
              </p>
              <Separator />
              <p>
                You can also add site-specific recipients in each website's settings page. 
                These will receive notifications only for that particular site.
              </p>
              <Separator />
              <p>
                Supported languages: English, Spanish, French, Hebrew, Arabic, and Russian.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
