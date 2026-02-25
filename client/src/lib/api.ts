import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MonitoredSite, InsertMonitoredSite, UpdateMonitoredSite, ChangeLog, GlobalRecipient, InsertGlobalRecipient, SiteRecipient, InsertSiteRecipient, User, UpdateUser, UrlMapping, InsertUrlMapping, ErrorLog } from "@shared/schema";

async function fetchAPI(url: string, options?: RequestInit) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: "Request failed" }));
    throw new Error(error.error || `HTTP error! status: ${response.status}`);
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

// Stats Hook
interface DashboardStats {
  totalSites: number;
  totalPages: number;
  snapshotsSize: number;
  totalMappings: number;
  mappedUrls: number;
  mappingsSize: number;
}

export function useStats() {
  return useQuery<DashboardStats>({
    queryKey: ["stats"],
    queryFn: () => fetchAPI("/api/stats"),
  });
}

// User Profile Hooks
export function useProfile() {
  return useQuery<Omit<User, 'password'>>({
    queryKey: ["profile"],
    queryFn: () => fetchAPI("/api/profile"),
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateUser }) =>
      fetchAPI(`/api/profile/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}

// Sites Hooks
export function useSites() {
  return useQuery<MonitoredSite[]>({
    queryKey: ["sites"],
    queryFn: () => fetchAPI("/api/sites"),
  });
}

export function useSite(id: string | undefined) {
  return useQuery<MonitoredSite>({
    queryKey: ["sites", id],
    queryFn: () => fetchAPI(`/api/sites/${id}`),
    enabled: !!id,
  });
}

export function useCreateSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (site: InsertMonitoredSite) =>
      fetchAPI("/api/sites", {
        method: "POST",
        body: JSON.stringify(site),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sites"] });
    },
  });
}

export function useUpdateSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateMonitoredSite }) =>
      fetchAPI(`/api/sites/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["sites"] });
      queryClient.invalidateQueries({ queryKey: ["sites", variables.id] });
    },
  });
}

export function useDeleteSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      fetchAPI(`/api/sites/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sites"] });
    },
  });
}

export function useCheckSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      fetchAPI(`/api/sites/${id}/check`, {
        method: "POST",
      }),
    onSuccess: (data, siteId) => {
      if (data.site) {
        queryClient.setQueryData(["sites", siteId], data.site);
      }
      queryClient.invalidateQueries({ queryKey: ["sites"] });
      queryClient.invalidateQueries({ queryKey: ["changes"] });
      queryClient.invalidateQueries({ queryKey: ["changes", siteId] });
    },
  });
}

export function useRefreshBaseline() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      fetchAPI(`/api/sites/${id}/refresh-baseline`, {
        method: "POST",
      }),
    onSuccess: (data, siteId) => {
      if (data.site) {
        queryClient.setQueryData(["sites", siteId], data.site);
      }
      queryClient.invalidateQueries({ queryKey: ["sites"] });
      queryClient.invalidateQueries({ queryKey: ["snapshot-info"] });
    },
  });
}

interface SnapshotInfo {
  latestSnapshotDate: string | null;
  snapshotCount: number;
}

export function useSnapshotInfo(siteId: string) {
  return useQuery<SnapshotInfo>({
    queryKey: ["snapshot-info", siteId],
    queryFn: () => fetchAPI(`/api/sites/${siteId}/snapshot-info`),
  });
}

// Change Logs Hooks
export function useChangeLogs(siteId?: string) {
  return useQuery<ChangeLog[]>({
    queryKey: siteId ? ["changes", siteId] : ["changes"],
    queryFn: () => fetchAPI(`/api/changes${siteId ? `?siteId=${siteId}` : ""}`),
  });
}

// Global Recipients Hooks
export function useGlobalRecipients() {
  return useQuery<GlobalRecipient[]>({
    queryKey: ["globalRecipients"],
    queryFn: () => fetchAPI("/api/global-recipients"),
  });
}

export function useCreateGlobalRecipient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: InsertGlobalRecipient) =>
      fetchAPI("/api/global-recipients", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["globalRecipients"] });
    },
  });
}

export function useUpdateGlobalRecipient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<InsertGlobalRecipient> }) =>
      fetchAPI(`/api/global-recipients/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["globalRecipients"] });
    },
  });
}

export function useDeleteGlobalRecipient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      fetchAPI(`/api/global-recipients/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["globalRecipients"] });
    },
  });
}

// Site Recipients Hooks
export function useRecipients(siteId: string | undefined) {
  return useQuery<SiteRecipient[]>({
    queryKey: ["recipients", siteId],
    queryFn: () => fetchAPI(`/api/sites/${siteId}/recipients`),
    enabled: !!siteId,
  });
}

export function useCreateRecipient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ siteId, data }: { siteId: string; data: Omit<InsertSiteRecipient, "siteId"> }) =>
      fetchAPI(`/api/sites/${siteId}/recipients`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["recipients", variables.siteId] });
    },
  });
}

export function useUpdateRecipient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, siteId, data }: { id: string; siteId: string; data: Partial<InsertSiteRecipient> }) =>
      fetchAPI(`/api/recipients/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["recipients", variables.siteId] });
    },
  });
}

export function useDeleteRecipient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, siteId }: { id: string; siteId: string }) =>
      fetchAPI(`/api/recipients/${id}`, {
        method: "DELETE",
      }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["recipients", variables.siteId] });
    },
  });
}

// URL Mappings Hooks
export function useUrlMappings(siteId?: string) {
  return useQuery<UrlMapping[]>({
    queryKey: siteId ? ["urlMappings", siteId] : ["urlMappings"],
    queryFn: () => fetchAPI(`/api/url-mappings${siteId ? `?siteId=${siteId}` : ""}`),
  });
}

export function useUpdateUrlMapping() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<InsertUrlMapping> }) =>
      fetchAPI(`/api/url-mappings/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urlMappings"] });
    },
  });
}

export function useDeleteUrlMapping() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      fetchAPI(`/api/url-mappings/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urlMappings"] });
    },
  });
}

export function useImportUrlMappings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/url-mappings/import/excel", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({ error: "Import failed" }));
        throw new Error(error.error || "Import failed");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urlMappings"] });
    },
  });
}

export function useErrorLogs() {
  return useQuery<ErrorLog[]>({
    queryKey: ["/api/error-logs"],
    queryFn: () => fetchAPI("/api/error-logs"),
  });
}

export function useClearErrorLogs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      fetchAPI("/api/error-logs", {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/error-logs"] });
    },
  });
}
