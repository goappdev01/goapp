import React, { useEffect, useMemo } from "react";
import { AppState } from "react-native";
import { onSessionChanged } from "@/lib/sessionEvents";
import {
  BookingAssistantScreen,
  type BookingAssistantProps,
} from "./booking-assistant/BookingAssistantScreen";
import { GOChatLegacyScreen } from "./GOChatLegacyScreen";
import {useAdminAccess} from "@/contexts/GoAdminAccessContext";
import {CentralAssistant,type CentralDemoBookingContext,type CentralDeviceActions} from "./booking-assistant/CentralAssistant";

// Preserve the previous assistant for future reactivation; V1 exposes reservations and existing personal actions.
export const GO_BOOKING_ASSISTANT_V1 = true;
type ScopedDeviceActions = CentralDeviceActions & { reset?: () => void };
export function GOChatScreen({spaceIncidentId,spaceWorkspace,boardId,onOpenBoard,demoBookings,deviceActions,organizerActions,onOpenCatalogueGeneration,preventiveDraftRequest,...props}: BookingAssistantProps & {spaceIncidentId?:string|null;spaceWorkspace?:boolean;boardId?:string|null;onOpenBoard?:(id:string)=>void;demoBookings?:CentralDemoBookingContext;deviceActions?:ScopedDeviceActions;organizerActions?:ScopedDeviceActions;onOpenCatalogueGeneration?:()=>void;preventiveDraftRequest?:number}) {
  const admin=useAdminAccess();
  const authorized = admin.allowed && !!admin.userId && !admin.checking && !admin.unavailable && !props.consultation;
  useEffect(() => {
    if (!organizerActions || !authorized || !props.visible || spaceIncidentId || spaceWorkspace || boardId) return;
    const reset = () => organizerActions.reset?.();
    const app = AppState.addEventListener("change", state => { if (state !== "active") reset(); });
    const off = onSessionChanged(reset);
    return () => { app.remove(); off(); reset(); };
  }, [organizerActions, authorized, props.visible, spaceIncidentId, spaceWorkspace, boardId]);
  const localActions = useMemo(() => {
    if (!organizerActions) return deviceActions;
    return {
      key: organizerActions.key,
      run: async (text: string, signal?: AbortSignal) => {
        const answer = await organizerActions.run(text, signal);
        if (answer !== null) {
          deviceActions?.reset?.();
          return answer;
        }
        return await deviceActions?.run(text, signal) ?? null;
      },
    };
  }, [organizerActions, deviceActions]);
  if(authorized&&admin.userId)
    return <CentralAssistant key={admin.userId} {...props} userId={admin.userId} spaceIncidentId={spaceIncidentId} spaceWorkspace={spaceWorkspace} boardId={boardId} onOpenBoard={onOpenBoard} demoBookings={demoBookings} deviceActions={localActions} onOpenCatalogueGeneration={onOpenCatalogueGeneration} preventiveDraftRequest={preventiveDraftRequest}/>;
  return GO_BOOKING_ASSISTANT_V1 ? (
    <BookingAssistantScreen {...props} />
  ) : (
    <GOChatLegacyScreen {...props} />
  );
}
