"use server";

import {
  readOptionalString,
  readString,
  runRecordAction,
} from "@/lib/record-actions";
import {
  archiveSite,
  createSite,
  deleteSite,
  restoreSite,
  updateSite,
} from "@/lib/records";
import type { ActionResult } from "@/lib/action-result";

export async function createSiteAction(formData: FormData): Promise<ActionResult> {
  return runRecordAction(
    "sites.write",
    async (actorUserId) =>
      createSite(actorUserId, {
        name: readString(formData, "name"),
        address: readOptionalString(formData, "address"),
      }),
    ["/sites"],
  );
}

export async function updateSiteAction(
  locationId: string,
  formData: FormData,
): Promise<ActionResult> {
  return runRecordAction(
    "sites.write",
    async (actorUserId) => {
      await updateSite(actorUserId, locationId, {
        name: readString(formData, "name"),
        address: readOptionalString(formData, "address"),
      });
    },
    [`/sites/${locationId}`],
  );
}

export async function archiveSiteAction(locationId: string): Promise<ActionResult> {
  return runRecordAction(
    "sites.write",
    async (actorUserId) => {
      await archiveSite(actorUserId, locationId);
    },
    [`/sites/${locationId}`],
  );
}

export async function restoreSiteAction(locationId: string): Promise<ActionResult> {
  return runRecordAction(
    "sites.write",
    async (actorUserId) => {
      await restoreSite(actorUserId, locationId);
    },
    [`/sites/${locationId}`],
  );
}

export async function deleteSiteAction(locationId: string): Promise<ActionResult> {
  return runRecordAction(
    "sites.write",
    async (actorUserId) => {
      await deleteSite(actorUserId, locationId);
    },
    ["/sites"],
  );
}
