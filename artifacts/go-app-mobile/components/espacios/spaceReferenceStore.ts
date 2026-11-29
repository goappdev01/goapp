import AsyncStorage from "@react-native-async-storage/async-storage";
import { createSpaceReferenceStore } from "./spaceReferenceStoreCore";

/** Uncalibrated imported photos/plans are separate from anchored incident geometry. */
export const localSpaceReferenceStore = createSpaceReferenceStore(AsyncStorage);
