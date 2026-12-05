import { Router, type IRouter } from "express";
import pickupRouter from "./pickup";
import healthRouter from "./health";
import bookingAssistantRouter from "./booking-assistant";
import centralAssistantRouter from "./central-assistant";
import supabaseRouter from "./supabase";
import bookingVerificationRouter from "./bookingVerification";
import bookingNegotiationRouter from "./bookingNegotiation";
import bookingTimelineRouter from "./bookingTimeline";
import bookingCalendarRouter from "./bookingCalendar";
import catalogAssociationsRouter from "./catalogAssociations";
import modulePublicationRouter from "./modulePublication";

import managementRouter from "./management";
import adminRouter from "./admin";
import adminAiUsageRouter from "./adminAiUsage";
import financialPlansRouter from "./financial-plans";
import boardsRouter from "./boards";
import supportRouter from "./support";
import sportsEventsRouter from "./sports-events";
import shoppingRouter from "./shopping";
import commercialQrRouter from "./commercialQr";
import goSpacesRouter from "./goSpaces";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/supabase/pickup", pickupRouter);
router.use("/supabase/admin/finance", financialPlansRouter);
router.use("/supabase/admin/spaces", goSpacesRouter);
router.use("/supabase/admin/ai-usage", adminAiUsageRouter);
router.use("/supabase/admin", adminRouter);
router.use("/supabase/boards", boardsRouter);
router.use("/supabase/shopping", shoppingRouter);
router.use("/commercial", commercialQrRouter);
router.use("/supabase/sports-events", sportsEventsRouter);
router.use("/supabase/support", supportRouter);
router.use("/booking-assistant", bookingAssistantRouter);
router.use("/central-assistant", centralAssistantRouter);
router.use("/supabase/manage", managementRouter);
router.use("/supabase", modulePublicationRouter);
router.use("/supabase", bookingVerificationRouter);
router.use("/supabase", bookingTimelineRouter);
router.use("/supabase", bookingCalendarRouter);
router.use("/supabase", catalogAssociationsRouter);
router.use("/supabase", bookingNegotiationRouter);
router.use("/supabase", supabaseRouter);

export default router;
