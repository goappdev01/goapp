import { GoKeyboardDismissControl } from '../ui/GoKeyboardDismissControl';
import React from "react";
import { View } from "react-native";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";

type Props = {
  screenKey: string;
  onBack: () => void;
  onExit: () => void;
  backLabel?: string;
  disabled?: boolean;
  protectedBottom?: number;
  keyboardDismiss?:boolean;
};

/** The same floating GO navigation pair used by the other modules. */
export function SpaceFloatingNavigation({ screenKey, onBack, onExit,
  backLabel = "Atrás", disabled = false,
  protectedBottom = 0, keyboardDismiss=true }: Props) {
  // A new shared key discards positions previously displaced by orbit avoidance.
  // Vertical placement remains movable; the side follows only GO's handedness.
  return <>{keyboardDismiss&&<GoKeyboardDismissControl screenKey={"space-"+screenKey}/>}<GoNavigationFloating screenKey="go-espacios-navigation-v5" buttonKey="navigation"
    width={64} height={138} vertical
    protectedBottom={protectedBottom} initialRight={8}
    initialBottom={0} keyboardResponsive lockToHandedSide>
    <View style={{ flexDirection: "column", gap: 10 }}>
      <GoCloseButton testID={`space-${screenKey}-back`} level="panel" appearance="light"
        accessibilityLabel={backLabel} onPress={onBack} disabled={disabled} />
      <GoCloseButton testID={`space-${screenKey}-close`} level="container" appearance="light"
        accessibilityLabel="Cerrar GO Espacios" onPress={onExit} disabled={disabled} />
    </View>
  </GoNavigationFloating></>;
}
