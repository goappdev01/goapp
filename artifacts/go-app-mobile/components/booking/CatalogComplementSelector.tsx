import React, { useEffect, useState } from "react";
import { View, Text, ActivityIndicator } from "react-native";
import { GoPressable } from "@/components/ui/GoPressable";
import { quoteCatalog, toggleCatalogOption, type CatalogQuote } from "@/data/catalogAssociations";
import { useLanguage } from "@/contexts/LanguageContext";
import { onSessionChanged } from "@/lib/sessionEvents";
import { CatalogItemPhoto } from "./CatalogPhotoView";
import { getBookableItems, type BookableItem } from "@/data/booking";

export function CatalogQuoteBreakdown({ quote, showTotal = true, accentColor = "#65b883", individual = false }: { quote: CatalogQuote; showTotal?: boolean; accentColor?: string; individual?: boolean }) {
  const { lang } = useLanguage();
  const money = new Intl.NumberFormat(lang === "en" ? "en-GB" : "es-ES", { style: "currency", currency: quote.currency });
  const roots = new Set(quote.rootIds);
  if (individual) return <View testID="booking-review-service-lines" style={{ gap: 4 }}>
    {quote.lines.map(line => <View key={line.itemId} testID={`booking-review-line-${line.itemId}`}
      style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
      <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "600", flex: 1, minWidth: 0 }}>
        {roots.has(line.itemId) ? line.name : `↳ ${line.name}`}
      </Text>
      <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "700", flexShrink: 0 }}>
        {line.included ? (lang === "en" ? "Included" : "Incluido") : money.format(line.charge)}
      </Text>
    </View>)}
  </View>;
  const principal = quote.lines.filter(line => roots.has(line.itemId)).reduce((cents, line) => cents + Math.round(line.charge * 100), 0) / 100;
  const extras = quote.lines.filter(line => !roots.has(line.itemId));
  return <View style={{ gap: 3 }}>
    <Text style={{ color: "#FFFFFF" }}>{lang === "en" ? "Main services" : "Servicios principales"} · {money.format(principal)}</Text>
    {extras.map(line => <Text key={line.itemId} style={{ color: "#FFFFFF" }}>{line.name} · {line.included ? (lang === "en" ? "Included" : "Incluido") : money.format(line.charge)}</Text>)}
    {showTotal && <Text style={{ color: accentColor, fontWeight: "700" }}>{lang === "en" ? "Total before confirming" : "Total antes de confirmar"}: {money.format(quote.totalPrice)}</Text>}
  </View>;
}

export function CatalogComplementSelector({ businessId, rootIds, onChange, repository,accentColor="#65b883", showTotal = true, initialSelected, initialOfferSelected, showPhotos = false, quoteRequest, individualBreakdown = false }: { businessId: string; rootIds: string[]; accentColor?:string; showTotal?: boolean; initialSelected?:string[]; initialOfferSelected?:string[]; showPhotos?: boolean; individualBreakdown?:boolean; quoteRequest?:(businessId:string,rootIds:string[],selectedIds:string[],offerIds:string[])=>Promise<CatalogQuote>; onChange: (quote: CatalogQuote | null) => void; repository?: import("@/data/demoBookingRepository").DemoBookingRepository }) {
  const { lang } = useLanguage(); const label = (es: string, en: string) => lang === "en" ? en : es;
  const [selected, setSelected] = useState<string[]>(initialSelected ?? []), [selectedOffers,setSelectedOffers]=useState<string[]>(initialOfferSelected ?? []), [quote, setQuote] = useState<CatalogQuote | null>(null), [error, setError] = useState("");
  const [photoItems, setPhotoItems] = useState<BookableItem[]>([]);
  useEffect(() => {
    let current = true; setPhotoItems([]);
    if (showPhotos) void (repository ? repository.getCatalogItems(businessId) : getBookableItems(businessId, true))
      .then(items => { if (current) setPhotoItems(items); }).catch(() => {});
    return () => { current = false; };
  }, [repository, businessId, showPhotos]);
  const [sessionRevision, setSessionRevision] = useState(0);
  const [retryRevision,setRetryRevision]=useState(0);
  useEffect(() => onSessionChanged(() => setSessionRevision(value => value + 1)), []);
  const scope = businessId + "|" + rootIds.join(",") + "|" + sessionRevision;
  const [selectionScope, setSelectionScope] = useState(scope);
  const initialSelection = sessionRevision===0 ? initialSelected ?? [] : [];
  const selection = selectionScope === scope ? selected : initialSelection;
  const offerSelection = selectionScope === scope ? selectedOffers : sessionRevision===0 ? initialOfferSelected ?? [] : [];
  const currentQuote = selectionScope === scope && quote?.businessId === businessId && JSON.stringify(quote.rootIds) === JSON.stringify(rootIds) ? quote : null;
  useEffect(() => { setSelected(initialSelection); setSelectedOffers(sessionRevision===0 ? initialOfferSelected ?? [] : []); setSelectionScope(scope); }, [scope, initialSelected?.join(","), initialOfferSelected?.join(",")]);
  useEffect(() => {
    let current = true; onChange(null); setQuote(null); setError("");
    if (!rootIds.length) return () => { current = false; };
    void (quoteRequest ? quoteRequest(businessId,rootIds,selection,offerSelection) : repository ? repository.quoteCatalog(businessId, rootIds, selection) : quoteCatalog(businessId, rootIds, selection,undefined,offerSelection)).then(value => { if (current) { setQuote(value); onChange(value); } }).catch(error => { if (current) setError(error.message); });
    return () => { current = false; };
  }, [scope, selection.join(","), offerSelection.join(","), onChange, repository, quoteRequest, retryRevision]);
  if (!rootIds.length) return null;
  return <View accessibilityLabel={label("Complementos del catálogo", "Catalogue extras")} style={{ gap: 8, paddingVertical: 8 }}>
    {!currentQuote && !error && <ActivityIndicator color="white" />}
    {!!error && <Text accessibilityRole="alert" style={{ color: "#ff9c80" }}>{error}</Text>}
    {!!error && <GoPressable accessibilityRole="button" onPress={()=>setRetryRevision(value=>value+1)} style={{minHeight:44,justifyContent:"center"}}>
      <Text style={{color:"white"}}>{label("Reintentar","Retry")}</Text>
    </GoPressable>}
    {currentQuote?.options.map(option => <GoPressable key={option.associationId} accessibilityRole="checkbox" accessibilityState={{ checked: option.selected, disabled: option.mode === "included" }}
      disabled={option.mode === "included"} onPress={() => {setSelected(toggleCatalogOption(currentQuote, option.associationId));setSelectedOffers([]);}}
      style={{ minHeight: 44, borderWidth: 1, borderRadius: 10, borderColor:option.mode==="included"?"#666666":option.selected?accentColor:accentColor+"90",backgroundColor:option.selected&&option.mode!=="included"?accentColor+"18":"transparent", padding: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {photoItems.find(item => item.id === option.itemId) && <CatalogItemPhoto item={photoItems.find(item => item.id === option.itemId)!} enabled={showPhotos} />}
        <Text style={{ color: "white", flex: 1 }}>{option.selected ? "✓ " : "□ "}{option.name}{option.mode !== "included"&&<Text style={{color:accentColor}}>{` · ${option.price.toFixed(2)} ${option.currency}`}</Text>}</Text>
      </View>
      {option.mode !== "optional" && <Text style={{ color: "#ccc" }}>{option.mode === "included" ? label("Incluido · sin cargo adicional", "Included · no extra charge") : label("Recomendado · puedes continuar sin añadirlo", "Recommended · you can continue without it")}</Text>}
    </GoPressable>)}
    {currentQuote?.offerChoices&&(()=>{
      const byItem=new Map<string,NonNullable<CatalogQuote["offerChoices"]>>();
      for(const choice of currentQuote.offerChoices){const values=byItem.get(choice.itemId)??[];values.push(choice);byItem.set(choice.itemId,values);}
      return [...byItem.entries()].filter(([,choices])=>choices.length>1).map(([itemId,choices])=><View key={itemId} accessibilityLabel={label("Ofertas para ","Offers for ")+(currentQuote.lines.find(line=>line.itemId===itemId)?.name??"")} style={{gap:5,padding:8,borderWidth:1,borderColor:accentColor,borderRadius:10}}>
        <Text style={{color:"#FFFFFF",fontWeight:"700"}}>{label("Elige la categoría de ","Choose a category for ")}{currentQuote.lines.find(line=>line.itemId===itemId)?.name}</Text>
        {choices.map(choice=><GoPressable key={choice.membershipId} accessibilityRole="radio" accessibilityState={{selected:choice.selected}} onPress={()=>{
          const chosen=new Set(currentQuote.editorOfferMembershipIds??[]);
          for(const row of choices)chosen.delete(row.membershipId);
          chosen.add(choice.membershipId);setSelectedOffers([...chosen]);
        }} style={{minHeight:44,padding:10,borderWidth:1,borderColor:choice.selected?accentColor:accentColor+"90",borderRadius:9,backgroundColor:choice.selected?accentColor+"20":"transparent"}}>
          <Text style={{color:"#FFFFFF"}}>{choice.selected?"✓ ":"○ "}{choice.groupName} · {choice.subgroupName} · {choice.price.toFixed(2)} {choice.currency}</Text>
        </GoPressable>)}
      </View>);
    })()}
    {currentQuote && <CatalogQuoteBreakdown quote={currentQuote} showTotal={showTotal} accentColor={accentColor} individual={individualBreakdown} />}
  </View>;
}
