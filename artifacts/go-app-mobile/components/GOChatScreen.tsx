import React from "react";
import {
  BookingAssistantScreen,
  type BookingAssistantProps,
} from "./booking-assistant/BookingAssistantScreen";
import { GOChatLegacyScreen } from "./GOChatLegacyScreen";
import {useAdminAccess} from "@/contexts/GoAdminAccessContext";
import {CentralAssistant,type CentralDemoBookingContext,type CentralDeviceActions} from "./booking-assistant/CentralAssistant";

// Preserve the previous assistant for future reactivation; V1 exposes reservations and existing personal actions.
export const GO_BOOKING_ASSISTANT_V1 = true;
export function GOChatScreen({spaceIncidentId,spaceWorkspace,boardId,onOpenBoard,demoBookings,deviceActions,onOpenCatalogueGeneration,...props}: BookingAssistantProps & {spaceIncidentId?:string|null;spaceWorkspace?:boolean;boardId?:string|null;onOpenBoard?:(id:string)=>void;demoBookings?:CentralDemoBookingContext;deviceActions?:CentralDeviceActions;onOpenCatalogueGeneration?:()=>void}) {
  const admin=useAdminAccess();
  if(admin.allowed&&!!admin.userId&&!admin.checking&&!admin.unavailable&&!props.consultation)
    return <CentralAssistant key={admin.userId} {...props} userId={admin.userId} spaceIncidentId={spaceIncidentId} spaceWorkspace={spaceWorkspace} boardId={boardId} onOpenBoard={onOpenBoard} demoBookings={demoBookings} deviceActions={deviceActions} onOpenCatalogueGeneration={onOpenCatalogueGeneration}/>;
  return GO_BOOKING_ASSISTANT_V1 ? (
    <BookingAssistantScreen {...props} />
  ) : (
    <GOChatLegacyScreen {...props} />
  );
}
