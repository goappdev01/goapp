import type { GoEntry } from "@/components/AgendaOperativa";
import { reservationCardPolicy } from "./reservationCardPolicy";

/** Use the same activity lifecycle that controls the existing quick actions. */
export function canCancelLandingVisit(entry: GoEntry) {
  const booking = reservationCardPolicy(entry);
  if (booking.canonical) return booking.canCancel;
  const proposalPending = !!entry.changeProposal && ["propuesto", "propuesta_pendiente"].includes(entry.estado);
  return !entry.deleted && entry.estado !== "rechazado"
    && (proposalPending || entry.localResolutionStatus !== "done");
}
