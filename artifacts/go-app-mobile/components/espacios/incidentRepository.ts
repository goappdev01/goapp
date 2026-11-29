import AsyncStorage from "@react-native-async-storage/async-storage";
import { createSpaceIncidentRepository } from "./incidentRepositoryCore";

/** Account-scoped, local-only repository for synthetic GO Espacios DEMO data. */
export const localSpaceIncidentRepository = createSpaceIncidentRepository(AsyncStorage);
export { nextIncidentNumber } from "./incidentRepositoryCore";
export type { SpaceIncidentRepository } from "./incidentRepositoryCore";
