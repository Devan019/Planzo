export const PLANZO_ADMIN_DATA_CHANGED_EVENT =
  "planzo:admin-data-changed" as const;

export interface AdminDataChangedDetail {
  toolName: string;
  result?: unknown;
}

/**
 * Broadcasts an in-app notification when an Admin AI tool mutation succeeds
 * so open admin workspaces refresh their data without a browser reload.
 */
export function dispatchAdminDataChangedEvent(
  detail: AdminDataChangedDetail,
): void {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<AdminDataChangedDetail>(PLANZO_ADMIN_DATA_CHANGED_EVENT, {
      detail,
    }),
  );
}
