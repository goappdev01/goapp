import AsyncStorage from "@react-native-async-storage/async-storage";
import { createSectorTemplateStore } from "./sectorTemplateStoreCore";

const store = createSectorTemplateStore(AsyncStorage);
export const loadSectorTemplates = store.load;
export const updateSectorTemplates = store.update;
