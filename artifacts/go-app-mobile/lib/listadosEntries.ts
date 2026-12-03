import type { GoEntry } from "@/components/AgendaOperativa";
import type { GoView } from "@/data/goViewPolicy";
import { entryIsReservation } from "@/data/goEntryPresentation";
import { mergeCustomerBookingEntries, type CustomerBookingEntry } from "@/data/customerBookingProjection";
import { mergeBusinessBookingEntries } from "@/hooks/useBusinessBookings";
import { completionKey, completionSchedule, mergeCompletionEntries, ownedCompletionEntry, type CompletionScope } from "./goActionCompletion";

type ListEntriesInput = {
  personal: readonly GoEntry[];
  customer?: readonly CustomerBookingEntry[];
  business?: readonly GoEntry[];
  demo?: readonly GoEntry[];
  scope: CompletionScope | null;
  view: GoView;
  businessId?: string;
};

/** Combines existing authorized read projections. This is not a permission source
 * and never stores, fabricates, retags or changes a reservation. */
export function collectListEntries({ personal, customer = [], business = [], demo = [], scope, view, businessId }: ListEntriesInput): GoEntry[] {
  if (!scope) return [];
  const live = scope.context === "live:" + view;
  const localUser = view === "USER" && scope.context === "demo:USER";
  const localBusiness = view === "BUSINESS" && !!businessId && scope.context === "demo:BUSINESS:" + businessId;
  if (!live && !localUser && !localBusiness) return [];

  const valid = (entry: GoEntry) => entryIsReservation(entry) && ownedCompletionEntry(entry, scope);
  if (view === "USER") {
    const canonical = customer.filter(valid);
    return mergeCompletionEntries(mergeCustomerBookingEntries([...personal], canonical, true), []);
  }
  if (view === "BUSINESS") {
    const canonical = (localBusiness ? demo : business).filter(entry => valid(entry) && entry.businessId === businessId);
    const keys = new Set(canonical.map(completionKey));
    // A matching current projection wins even when a legacy cached copy has no
    // participant metadata. No identity is borrowed from that old copy.
    const base = personal.filter(entry => !entryIsReservation(entry) || !keys.has(completionKey(entry)));
    return mergeCompletionEntries(mergeBusinessBookingEntries([...base], canonical), []);
  }
  // ADMIN does not acquire another participant's calendar by changing its label.
  return mergeCompletionEntries(personal, []);
}

/** Revalidate against the latest unfiltered collection, supplied by the caller's
 * ref. A stale UI item cannot grant a write after changing account or schedule. */
export function currentListEntry(entries: readonly GoEntry[], rendered: GoEntry): GoEntry | undefined {
  const context = (entry: GoEntry) => entry.actionContext || entry.taskContext || "";
  const matches = entries.filter(entry => completionKey(entry) === completionKey(rendered)
    && entry.ownerUserId === rendered.ownerUserId
    && context(entry) === context(rendered)
    && entry.bookingPerspective === rendered.bookingPerspective
    && completionSchedule(entry) === completionSchedule(rendered));
  return matches.length === 1 ? matches[0] : undefined;
}
