
import { Check, Globe, Clock, AlertTriangle, Plus, Trash2, RefreshCw, Search, BarChart3, Settings, FileText, LayoutDashboard, Mail } from "lucide-react";

export interface Site {
  id: string;
  name: string;
  url: string;
  status: "active" | "error" | "paused";
  lastChecked: string;
  frequency: "Hourly" | "Daily" | "Weekly";
  changes: number;
  thumbnail?: string;
}

export interface ChangeLog {
  id: string;
  siteId: string;
  siteName: string;
  timestamp: string;
  type: "New Page" | "Content Update" | "Deletion";
  description: string;
  severity: "low" | "medium" | "high";
}

export const mockSites: Site[] = [
  {
    id: "1",
    name: "Competitor Pricing",
    url: "https://example-competitor.com/pricing",
    status: "active",
    lastChecked: "10 mins ago",
    frequency: "Hourly",
    changes: 12,
  },
  {
    id: "2",
    name: "Regulatory News",
    url: "https://gov-agency.com/news",
    status: "active",
    lastChecked: "2 hours ago",
    frequency: "Daily",
    changes: 5,
  },
  {
    id: "3",
    name: "Product Documentation",
    url: "https://docs.platform.io",
    status: "paused",
    lastChecked: "1 day ago",
    frequency: "Daily",
    changes: 0,
  },
  {
    id: "4",
    name: "Partner Blog",
    url: "https://partners.com/blog",
    status: "error",
    lastChecked: "Failed",
    frequency: "Weekly",
    changes: 0,
  }
];

export const mockChanges: ChangeLog[] = [
  {
    id: "101",
    siteId: "1",
    siteName: "Competitor Pricing",
    timestamp: "Today, 10:42 AM",
    type: "Content Update",
    description: "Price increased from $29 to $39 on Pro Plan",
    severity: "high",
  },
  {
    id: "102",
    siteId: "1",
    siteName: "Competitor Pricing",
    timestamp: "Today, 09:15 AM",
    type: "New Page",
    description: "New 'Enterprise' section detected",
    severity: "medium",
  },
  {
    id: "103",
    siteId: "2",
    siteName: "Regulatory News",
    timestamp: "Yesterday, 4:00 PM",
    type: "New Page",
    description: "Added article: '2025 Compliance Guidelines'",
    severity: "medium",
  },
  {
    id: "104",
    siteId: "2",
    siteName: "Regulatory News",
    timestamp: "Yesterday, 2:30 PM",
    type: "Deletion",
    description: "Removed 'Draft Policy' page",
    severity: "low",
  },
  {
    id: "105",
    siteId: "1",
    siteName: "Competitor Pricing",
    timestamp: "2 days ago",
    type: "Content Update",
    description: "Footer copyright year updated",
    severity: "low",
  }
];

export const chartData = [
  { name: "Mon", changes: 4 },
  { name: "Tue", changes: 12 },
  { name: "Wed", changes: 8 },
  { name: "Thu", changes: 15 },
  { name: "Fri", changes: 22 },
  { name: "Sat", changes: 5 },
  { name: "Sun", changes: 9 },
];
