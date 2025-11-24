import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MonitoredSite, InsertMonitoredSite, ChangeLog, SiteRecipient, InsertSiteRecipient } from "@shared/schema";

// API Helper Functions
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
    mutationFn: ({ id, data }: { id: string; data: Partial<InsertMonitoredSite> }) =>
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
  return useMutation({
    mutationFn: (id: string) =>
      fetchAPI(`/api/sites/${id}/check`, {
        method: "POST",
      }),
  });
}

// Change Logs Hooks
export function useChangeLogs(siteId?: string) {
  return useQuery<ChangeLog[]>({
    queryKey: siteId ? ["changes", siteId] : ["changes"],
    queryFn: () => fetchAPI(`/api/changes${siteId ? `?siteId=${siteId}` : ""}`),
  });
}

// Recipients Hooks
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
