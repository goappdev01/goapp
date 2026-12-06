import {GoScreenCloseSurface} from "@/components/ui/GoScreenCloseSurface";
import React from "react";
import { Text, View } from "react-native";
import { SectorButton, ui } from "./SectorUI";
/** Missing lazy code is recoverable; never replace it with a fake successful screen. */
export class SpaceAsyncBoundary extends React.Component<
  { children: React.ReactNode; onRetry: () => void; onBack: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.warn("GO_SPACE_VIEW_LOAD_FAILED", error.name);
  }
  render() {
    if (!this.state.failed) return <GoScreenCloseSurface automatic onClose={this.props.onBack} style={{flex:1}}>{this.props.children}</GoScreenCloseSurface>;
    return (
      <GoScreenCloseSurface automatic onClose={this.props.onBack}
        style={[ui.screen, { justifyContent: "center", padding: 24, gap: 12 }]}
      >
        <Text style={ui.title}>No se pudo abrir esta vista.</Text>
        <Text style={ui.muted}>Tus datos siguen guardados.</Text>
        <SectorButton label="Reintentar" onPress={this.props.onRetry} />
        <SectorButton label="Volver" onPress={this.props.onBack} />
      </GoScreenCloseSurface>
    );
  }
}
