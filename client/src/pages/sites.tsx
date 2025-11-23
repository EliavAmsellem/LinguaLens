
import { Layout } from "@/components/layout/Layout";
import { mockSites } from "@/lib/mock-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  Search, 
  MoreVertical, 
  Play, 
  Pause, 
  Clock, 
  Globe, 
  Trash2,
  ExternalLink
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link } from "wouter";

export default function Sites() {
  return (
    <Layout>
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground">Monitored Sites</h1>
          <p className="text-muted-foreground mt-1">Manage your change detection targets.</p>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search sites..." 
              className="pl-9 bg-card border-border/50 focus:bg-background transition-colors"
            />
          </div>
          <Button>Add Site</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {mockSites.map((site) => (
          <Card key={site.id} className="bg-card border-border/50 hover:border-primary/20 transition-all duration-200 group">
            <CardContent className="p-6 flex flex-col md:flex-row items-start md:items-center gap-6">
              <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-primary">
                <Globe className="h-6 w-6" />
              </div>
              
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-1">
                  <h3 className="text-lg font-medium text-foreground truncate">{site.name}</h3>
                  <Badge variant={site.status === 'active' ? 'default' : 'secondary'} className="capitalize">
                    {site.status}
                  </Badge>
                </div>
                <div className="flex items-center gap-4 text-sm text-muted-foreground">
                  <a href={site.url} target="_blank" className="flex items-center hover:text-primary transition-colors truncate max-w-[200px]">
                    {site.url} <ExternalLink className="h-3 w-3 ml-1 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </a>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {site.frequency}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-6 w-full md:w-auto mt-4 md:mt-0 justify-between md:justify-end">
                <div className="text-right hidden md:block">
                  <div className="text-sm font-medium text-foreground">Last Check</div>
                  <div className="text-xs text-muted-foreground">{site.lastChecked}</div>
                </div>
                
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" className="hidden md:flex">
                    Check Now
                  </Button>
                  
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <Link href={`/sites/${site.id}/settings`}>
                        <DropdownMenuItem className="cursor-pointer">
                          Edit Configuration
                        </DropdownMenuItem>
                      </Link>
                      <DropdownMenuItem>View History</DropdownMenuItem>
                      <DropdownMenuItem>
                        {site.status === 'active' ? (
                          <span className="flex items-center"><Pause className="mr-2 h-4 w-4" /> Pause Monitoring</span>
                        ) : (
                          <span className="flex items-center"><Play className="mr-2 h-4 w-4" /> Resume Monitoring</span>
                        )}
                      </DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive focus:text-destructive">
                        <Trash2 className="mr-2 h-4 w-4" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </Layout>
  );
}
