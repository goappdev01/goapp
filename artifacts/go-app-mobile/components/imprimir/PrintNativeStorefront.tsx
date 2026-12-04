import { uuid } from "expo";
import { fromByteArray } from "base64-js";
import React, { useEffect, useRef, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationRail } from "@/components/ui/GoNavigationRail";
import type { createPrintDemoApi, PrintDemoActivity, PrintDemoCatalog, PrintDemoCommercialCommand,
  PrintDemoProduct, PrintDemoStorefront } from "./printDemoApi";

type Api = ReturnType<typeof createPrintDemoApi>;
type ProductAction = Omit<Extract<PrintDemoCommercialCommand, { action: "cancel" }>, "request_id"> | { action: "inquire" | "reserve" };
export const printDemoMoney = (minor: number) => (minor / 100).toFixed(2).replace(".", ",") + " €";

function Button({ label, onPress }: { label: string; onPress: () => void | Promise<void> }) {
  return <GoPressable accessibilityRole="button" onPress={onPress} style={styles.button}><Text style={styles.text}>{label}</Text></GoPressable>;
}

export function printFeatured(store: PrintDemoStorefront) {
  return store.products.filter(item => item.fields.featured)
    .sort((a, b) => (a.fields.featured_order ?? Infinity) - (b.fields.featured_order ?? Infinity));
}

export function PrintNativeStorefront({ initialFeatured, catalog, api, onBack, onClose }: {
  initialFeatured: boolean; catalog: PrintDemoCatalog; api: Api; onBack: () => void; onClose: () => void;
}) {
  const [store, setStore] = useState<PrintDemoStorefront | null>(null);
  const [featured, setFeatured] = useState(initialFeatured);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<PrintDemoProduct | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [actor, setActor] = useState<string | null>(null);
  const [activity, setActivity] = useState<PrintDemoActivity | null>(null);
  const pending = useRef<{ key: string; request: string } | null>(null);
  const running = useRef(false);

  async function perform(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setNotice("");
    try { await task(); } catch { setNotice("No se pudo completar esta operación de catálogo. Reintenta."); }
    finally { running.current = false; }
  }

  useEffect(() => {
    let active = true;
    void api.storefront(catalog).then(value => {
      if (active) setStore(value);
    }).catch(() => { if (active) setNotice("El catálogo no está disponible."); });
    return () => { active = false; };
  }, [api, catalog]);

  async function open(product: PrintDemoProduct) {
    await perform(async () => {
      const image = await api.photo(product);
      const snapshot = actor ? await api.productActivity(catalog, product, actor) : null;
      setSelected(product);
      setPhoto(image ? `data:${image.content};base64,${fromByteArray(image.bytes)}` : null);
      setActivity(snapshot);
    });
  }

  function back() {
    if (running.current) return;
    if (selected) { setSelected(null); setPhoto(null); setActivity(null); setNotice(""); }
    else onBack();
  }

  const act = (operation: ProductAction) =>
    perform(async () => {
      if (!selected || !actor) return;
      const key = selected.id + "/" + JSON.stringify(operation);
      if (pending.current && pending.current.key !== key) throw Error("Hay una operación pendiente de confirmar.");
      const request_id = pending.current?.request ?? uuid.v4();
      pending.current = { key, request: request_id };
      const command: PrintDemoCommercialCommand = { ...operation, request_id };
      setActivity(await api.sendProductAction(catalog, selected, actor, command));
      pending.current = null;
    });

  const showActions = () => perform(async () => {
    if (!selected) return;
    const credential = await api.demoCustomer();
    setActivity(await api.productActivity(catalog, selected, credential));
    setActor(credential);
  });

  const visible = (store ? featured ? printFeatured(store) : store.products : [])
    .filter(product => (!category || product.fields.category_id === category) &&
      product.fields.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const title = selected?.fields.name ?? (featured ? "Productos estrella" : "Otros productos");

  return <GoNavigationRail controls={<>
    <GoCloseButton level="panel" accessibilityLabel="Volver una profundidad" onPress={back} />
    <GoCloseButton level="container" accessibilityLabel="Volver a Módulos" onPress={onClose} />
  </>}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      {!!notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
      {!selected ? <>
        <View style={styles.row}>
          <Button label="Productos estrella" onPress={() => setFeatured(true)} />
          <Button label="Otros productos" onPress={() => setFeatured(false)} />
        </View>
        <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Buscar producto" placeholder="Buscar producto"
          placeholderTextColor="#B7C0D0" style={styles.button} />
        {store?.categories.length ? <View style={styles.row}>
          <Button label="Todas las categorías" onPress={() => setCategory("")} />
          {store.categories.map(value => <Button key={value.id} label={value.name} onPress={() => setCategory(value.id)} />)}
        </View> : null}
        {visible.map(product => <Button key={product.id} label={product.fields.name} onPress={() => open(product)} />)}
        {store && visible.length === 0 && <Text style={styles.text}>No hay productos visibles para este filtro.</Text>}
        {!store && notice ? <Button label="Reintentar" onPress={() => perform(async () => { setStore(await api.storefront(catalog)); })} /> : null}
      </> : <>
        {photo && <Image source={{ uri: photo }} accessibilityLabel={selected.fields.name} resizeMode="contain" style={styles.image} />}
        <Text style={styles.text}>{selected.fields.description}</Text>
        <Text style={styles.text}>{selected.fields.available ? "Disponible" : "No disponible"}</Text>
        <Text style={styles.text}>{selected.fields.price_minor === null ? "Precio pendiente" : printDemoMoney(selected.fields.price_minor)}</Text>
        {selected.fields.offer_minor !== null && <Text style={styles.notice}>Oferta {printDemoMoney(selected.fields.offer_minor)}</Text>}
        {!!selected.fields.variants.length && <Text style={styles.text}>{selected.fields.variants.join(" · ")}</Text>}
        {!activity && <Button label="Acceder con cliente ficticio" onPress={showActions} />}
        {activity?.can_inquire && <Button label="Enviar consulta ficticia" onPress={() => act({ action: "inquire" })} />}
        {activity?.can_reserve && <Button label="Solicitar reserva ficticia" onPress={() => act({ action: "reserve" })} />}
        {activity?.activities.map(entry => (
          <View key={entry.id} style={styles.row}>
            <Text style={styles.text}>{entry.kind === "inquiry" ? "Consulta enviada" : {
              pending: "Reserva pendiente", confirmed: "Reserva confirmada", rejected: "Reserva rechazada", cancelled: "Reserva cancelada",
            }[entry.state]}</Text>
            {entry.kind === "reservation" && entry.can_cancel &&
              <Button label="Cancelar reserva ficticia" onPress={() => act({ action: "cancel", reservation_id: entry.id, expected_version: entry.version })} />}
          </View>
        ))}
      </>}
    </ScrollView>
  </GoNavigationRail>;
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 80, gap: 12 },
  heading: { fontSize: 20, fontWeight: "800", color: "#EEF0F5" },
  text: { fontSize: 15, color: "#EEF0F5" },
  notice: { color: "#F3D785", fontSize: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  button: { minHeight: 44, padding: 10, borderRadius: 12, justifyContent: "center",
    color: "#EEF0F5", borderColor: "#49566B", borderWidth: 1 },
  image: { height: 180, width: "100%" },
});
