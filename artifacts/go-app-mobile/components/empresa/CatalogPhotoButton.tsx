import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import { useBusinessActivityPresentation } from "@/theme/businessActivityTheme";
import { GoPressable } from "@/components/ui/GoPressable";
import * as ImageManipulator from "expo-image-manipulator";
import type { CatalogOwnerScope } from "@/data/catalogImport";
import React, { useState } from "react";
import {Alert, FlatList, ScrollView, Text, TextInput, TouchableOpacity, View} from "react-native";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { demoCatalogExampleReference, demoCatalogExampleSource, demoCatalogPhotoCategories, filterDemoCatalogPhotoExamples, type DemoCatalogPhotoGroup } from "@/data/demoCatalogPhotos";
import { uploadCatalogPhoto } from "@/data/booking";
import { useCatalogPhotoSource } from "@/components/booking/CatalogPhotoView";

const activityStyleBase = {};

type Props = { id: string; businessId: string; title: string; type: string; photoUri?: string; photoUris?:string[]; ownerScope?:CatalogOwnerScope; demo: boolean; onChange: (value: string,photos?:string[]) => void | Promise<unknown> };

export function CatalogExampleGallery({ visible, onSelect, onClose, initialGroup = "Todas" }: {
  visible: boolean; onSelect: (reference: string) => void; onClose: () => void; initialGroup?: DemoCatalogPhotoGroup;
}) {
  const {color:activityColor} = useBusinessActivityPresentation(activityStyleBase);
  const [group, setGroup] = useState<DemoCatalogPhotoGroup>(initialGroup);
  const [category, setCategory] = useState("Todas");
  const [query, setQuery] = useState("");
  const examples = filterDemoCatalogPhotoExamples(group, category, query);
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} accessibilityViewIsModal>
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: "#0009", paddingHorizontal: 16 }}>
      <View style={{ height: "82%", borderRadius: 16, backgroundColor: "#FFFFFF", padding: 16 }}>
        <Text accessibilityRole="header" style={{ color: "#172B4D", fontSize: 19, fontWeight: "700", marginBottom: 8 }}>Imágenes de ejemplo</Text>
        <View style={{ flexDirection: "row", gap: 6, marginBottom: 8 }}>
          {(["Todas", "Peluquerías", "Restaurantes"] as const).map(value => <TouchableOpacity key={value} accessibilityRole="button"
            accessibilityState={{ selected: group === value }} onPress={() => { setGroup(value); setCategory("Todas"); }}
            style={{ flex: 1, minHeight: 42, borderRadius: 9, justifyContent: "center", backgroundColor: group === value ? activityColor("#CDE4FB", "25") : activityColor("#EDF3FA", "08") }}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: "#172B4D", textAlign: "center", fontWeight: "700", fontSize: 12 }}>{value}</Text>
          </TouchableOpacity>)}
        </View>
        <TextInput testID="catalog-examples-search" accessibilityLabel="Buscar imágenes de ejemplo" placeholder="Buscar plato o servicio"
          value={query} onChangeText={setQuery} autoCorrect={false}
          style={{ minHeight: 44, borderWidth: 1, borderColor: "#BCC8D8", borderRadius: 9, paddingHorizontal: 12, color: "#172B4D", marginBottom: 7 }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 8 }}>
          {["Todas", ...demoCatalogPhotoCategories(group)].map(value => <TouchableOpacity key={value} accessibilityRole="button"
            accessibilityState={{ selected: category === value }} onPress={() => setCategory(value)}
            style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 11, marginRight: 6, borderRadius: 9, backgroundColor: category === value ? activityColor("#D7EAFE", "25") : "#F0F3F6" }}>
            <Text style={{ color: "#172B4D", fontWeight: "600" }}>{value}</Text>
          </TouchableOpacity>)}
        </ScrollView>
        <FlatList data={examples} numColumns={3} keyExtractor={example => example.id} initialNumToRender={12} maxToRenderPerBatch={9} windowSize={5}
          columnWrapperStyle={{ justifyContent: "space-between" }} contentContainerStyle={{ paddingBottom: 8 }}
          ListEmptyComponent={<Text style={{ color: "#172B4D", padding: 12 }}>No hay imágenes con ese filtro.</Text>}
          renderItem={({ item: example }) => <TouchableOpacity testID={`catalog-example-${example.id}`} accessibilityRole="button"
                  accessibilityLabel={`Usar imagen de ejemplo: ${example.title}`} onPress={() => onSelect(demoCatalogExampleReference(example.id))}
                  style={{ width: "31%", minHeight: 118, alignItems: "center", paddingVertical: 5 }}>
                  <Image source={demoCatalogExampleSource(example.id)} style={{ width: 76, height: 76, borderRadius: 9 }} contentFit="cover" />
                  <Text numberOfLines={2} style={{ color: "#172B4D", fontSize: 12, textAlign: "center", marginTop: 4 }}>{example.title}</Text>
                </TouchableOpacity>} />
        <TouchableOpacity testID="catalog-examples-close" accessibilityRole="button" onPress={onClose}
          style={{ minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: activityColor("#E7EEF7", "10"), marginTop: 8 }}>
          <Text style={{ color: "#172B4D", fontWeight: "700" }}>Cerrar</Text>
        </TouchableOpacity>
      </View>
    </View>
  </Modal>;
}

/** Example references and private company files use the same catalogue field. */

function PhotoThumbnail({item}:{item:{id:string;businessId:string;title:string;type:string;photoUri:string}}){
  const source=useCatalogPhotoSource(item);return source?<Image source={source} style={{width:64,height:64,borderRadius:8}} contentFit="cover"/>:<Feather name="image" size={32}/>;
}
export function CatalogPhotoButton({id,businessId,title,type,photoUri,photoUris,ownerScope,demo,onChange}:Props){
  const {color:activityColor}=useBusinessActivityPresentation(activityStyleBase);
  const [open,setOpen]=useState(false),[examplesOpen,setExamplesOpen]=useState(false);
  const source=useCatalogPhotoSource({id,businessId,title,type,photoUri});
  const photos=[...new Set(photoUris??(photoUri&&photoUri!=="none"?[photoUri]:[]))];
  const save=async(next:string[])=>{await onChange(next[0]??"none",next);};
  const pick=async(camera:boolean,replace?:number)=>{
    try{
      if(camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted){Alert.alert("Cámara","Permite el acceso a la cámara en los ajustes del dispositivo, o utiliza Galería.");return;}
      const options:ImagePicker.ImagePickerOptions={mediaTypes:["images"],quality:0.8};
      const picked=camera?await ImagePicker.launchCameraAsync(options):await ImagePicker.launchImageLibraryAsync(options);
      if(picked.canceled||!picked.assets?.[0])return;
      const image=await ImageManipulator.manipulateAsync(picked.assets[0].uri,[{resize:{width:Math.min(picked.assets[0].width,1200)}}],{compress:0.75,format:ImageManipulator.SaveFormat.JPEG,base64:true});
      if(!image.base64||image.base64.length>1398104)throw Error("La fotografía supera 1 MB. Selecciona una imagen más pequeña.");
      const ref=demo&&!ownerScope?'data:image/jpeg;base64,'+image.base64:await uploadCatalogPhoto(businessId,"image/jpeg",image.base64,ownerScope);
      const next=[...photos];if(replace!==undefined)next[replace]=ref;else next.push(ref);await save(next);
    }catch(error){Alert.alert("Fotografía",error instanceof Error?error.message:"No se pudo guardar la fotografía.");}
  };
  const mutate=async(work:()=>Promise<unknown>)=>{try{await work();}catch(error){Alert.alert("Fotografía",error instanceof Error?error.message:"No se confirmó el cambio.");}};
  return <View style={{width:48,height:48}}>
    <GoPressable testID={'catalog-photo-'+id} accessibilityLabel={source?"Gestionar fotografías":"Añadir fotografías"} onPress={()=>setOpen(true)} style={{width:48,height:48,borderRadius:9,borderWidth:1,borderColor:activityColor("#BCC8D8"),backgroundColor:activityColor("#EDF3FA","08"),alignItems:"center",justifyContent:"center",overflow:"hidden"}}>
      {source?<Image source={source} style={{width:46,height:46}} contentFit="cover"/>:<Feather name="camera" size={21} color={activityColor("#54789E")}/>}
    </GoPressable>
    <Modal visible={open&&!examplesOpen} transparent animationType="fade" onRequestClose={()=>setOpen(false)} accessibilityViewIsModal>
      <View style={{flex:1,justifyContent:"center",backgroundColor:"#0009",padding:18}}><View style={{backgroundColor:"#fff",borderRadius:18,padding:16,maxHeight:"85%",gap:10}}>
        <Text accessibilityRole="header" style={{fontWeight:"700",fontSize:18,color:"#172B4D"}}>{title||"Fotografías del catálogo"}</Text>
        <Text style={{color:"#4B5563"}}>La primera fotografía es la portada. Las fotografías se mantienen privadas hasta publicar el catálogo.</Text>
        <ScrollView>{photos.map((ref,index)=><View key={ref} style={{flexDirection:"row",alignItems:"center",gap:8,marginBottom:8,flexWrap:"wrap"}}>
          <PhotoThumbnail item={{id,businessId,title,type,photoUri:ref}}/>
          <GoPressable accessibilityLabel="Mover fotografía antes" disabled={index===0} onPress={()=>mutate(async()=>{const next=[...photos];[next[index-1],next[index]]=[next[index],next[index-1]];await save(next);})} style={{padding:10}}><Feather name="arrow-up" size={20}/></GoPressable>
          <GoPressable accessibilityLabel="Sustituir fotografía" onPress={()=>pick(false,index)} style={{padding:10}}><Feather name="edit-2" size={20}/></GoPressable>
          <GoPressable accessibilityLabel="Retirar fotografía del catálogo" onPress={()=>mutate(()=>save(photos.filter((_,i)=>i!==index)))} style={{padding:10}}><Feather name="trash-2" size={20} color="#B91C1C"/></GoPressable>
        </View>)}</ScrollView>
        <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>
          <GoPressable testID="catalog-photo-camera" disabled={photos.length>=12} onPress={()=>pick(true)} style={{minHeight:44,padding:10,backgroundColor:activityColor("#4A80BD"),borderRadius:12}}><Text style={{color:"white"}}>Cámara</Text></GoPressable>
          <GoPressable testID="catalog-photo-gallery" disabled={photos.length>=12} onPress={()=>pick(false)} style={{minHeight:44,padding:10,backgroundColor:activityColor("#4A80BD"),borderRadius:12}}><Text style={{color:"white"}}>Galería</Text></GoPressable>
          <GoPressable disabled={photos.length>=12} onPress={()=>setExamplesOpen(true)} style={{minHeight:44,padding:10}}><Text>Ejemplos GO</Text></GoPressable>
        </View>
        <GoPressable accessibilityLabel="Cerrar fotografías" onPress={()=>setOpen(false)} style={{minHeight:44,justifyContent:"center",alignItems:"center"}}><Text style={{color:"#172B4D",fontWeight:"700"}}>Listo</Text></GoPressable>
      </View></View>
    </Modal>
    {examplesOpen&&<CatalogExampleGallery visible onSelect={ref=>{setExamplesOpen(false);void mutate(()=>save([...photos,ref]));}} onClose={()=>setExamplesOpen(false)}/>}
  </View>;
}
