import AsyncStorage from "@react-native-async-storage/async-storage";
import { createOperationRepository } from "./operationRepository";
export const spaceOperationRepository = createOperationRepository(AsyncStorage);
