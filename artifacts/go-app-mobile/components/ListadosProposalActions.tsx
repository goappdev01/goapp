import React from "react";
import { TouchableOpacity, Text, View } from "react-native";
import { GO_ENTRY_COLORS as C } from "@/data/reservationCardPolicy";

export function ListadosProposalActions({ handedness, onAccept, onPropose, onReject, labels }: {
  handedness: "left" | "right"; onAccept: () => void; onPropose: () => void; onReject: () => void;
  labels: { accept: string; propose: string; reject: string };
}) {
  const actions = [
    { key: "reject", label: labels.reject, color: C.destructive, onPress: onReject },
    { key: "propose", label: labels.propose, color: C.change, onPress: onPropose },
    { key: "accept", label: labels.accept, color: C.accepted, onPress: onAccept },
  ];
  if (handedness === "left") actions.reverse();
  return <View testID="list-proposal-actions" style={{flexDirection:"row",gap:4,marginTop:6}}>
    {actions.map(action => <TouchableOpacity key={action.key} testID={"list-proposal-"+action.key}
      accessibilityRole="button" accessibilityLabel={action.label} onPress={event=>{event.stopPropagation();action.onPress();}}
      style={{flex:1,minWidth:0,minHeight:44,paddingHorizontal:3,paddingVertical:8,borderRadius:9,
        borderWidth:1,borderColor:action.color+"66",backgroundColor:action.color+"12",alignItems:"center",justifyContent:"center"}}>
      <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={{color:action.color,fontSize:11,fontWeight:"800",textAlign:"center"}}>{action.label.toUpperCase()}</Text>
    </TouchableOpacity>)}
  </View>;
}
