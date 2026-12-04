import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { uuid } from "expo";
import { fetch as expoFetch } from "expo/fetch";
import { fromByteArray } from "base64-js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationRail } from "@/components/ui/GoNavigationRail";
import { GoPressable } from "@/components/ui/GoPressable";
import { PrintNativeOrbit, type PrintOrbitId } from "./PrintNativeOrbit";
import { PrintNativeStorefront } from "./PrintNativeStorefront";
import { createPrintDemoApi, type PrintDemoCatalog, type PrintDemoDraft, type PrintDemoOption,
  type PrintDemoOrder, type PrintDemoReceipt, type PrintDemoSettings, type PrintDemoView } from "./printDemoApi";

type Screen = "home" | PrintOrbitId | "qr" | "summary" | "staff" | "staff-detail" | "featured" | "storefront";
type Task = () => Promise<void>;
type Selection = { option: PrintDemoOption; orientation: "portrait" | "landscape"; copies: string; scale: string;
  fit: boolean; flip: "long_edge" | "short_edge"; onePage: boolean; material: string; finish: string };
const sampleName = "GO-Imprimir-ensayo.pdf";
const paperLabels = { portrait: "Vertical", landscape: "Horizontal", black_white: "Blanco y negro", color: "Color",
  single: "Una cara", double: "Doble cara", long_edge: "Borde largo", short_edge: "Borde corto" } as const;

function optionProducts(catalog: PrintDemoCatalog, option: PrintDemoOption) {
  const values = option.options;
  const links = catalog.inventory.product_options.filter(link => link.option_id === option.id);
  return catalog.inventory.products.filter(product => product.active && !product.retired &&
    product.paper_type === values.paper_type && product.sizes.includes(values.paper_size) &&
    (!product.color_modes.length || product.color_modes.includes(values.color_mode)) &&
    (!product.sides.length || product.sides.includes(values.sides)) &&
    (product.pricing_kind !== "complete" || links.some(link => link.product_id === product.id)));
}

function offeredOptions(catalog: PrintDemoCatalog) {
  return catalog.options.filter(option => option.active &&
    (["A4", "A3"].includes(option.options.paper_size) ||
      (catalog.inventory.formats.some(format => format.name === option.options.paper_size) &&
        optionProducts(catalog, option).some(product => product.pricing_kind === "complete"))));
}
function selectionSettings(selected: Selection, limit: number): PrintDemoSettings {
  const copies = Number(selected.copies), scale = selected.fit ? 100 : Number(selected.scale);
  if (!/^\d+$/.test(selected.copies) || copies < 1 || copies > limit)
    throw Error(`Selecciona entre 1 y ${limit} copias.`);
  if (!selected.fit && (!/^\d+$/.test(selected.scale) || scale < 10 || scale > 400))
    throw Error("La escala debe estar entre 10 y 400 %.");
  return {
    print_option_id: selected.option.id, copies, orientation: selected.orientation, product_ids: [selected.material, selected.finish].filter(Boolean),
    ...(selected.option.options.sides === "double" ? { duplex_binding: selected.flip } : {}),
    layout: { mode: selected.fit ? "fit" : "scale", scale_percent: scale,
      ...(selected.onePage ? { page_range: { from: 1, to: 1 } } : {}) },
  };
}

function Action({ label, onPress, disabled = false, primary = false }: {
  label: string; onPress: () => void | Promise<void>; disabled?: boolean; primary?: boolean;
}) {
  return (
    <GoPressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={[styles.action, primary && styles.primary, disabled && styles.inactive]}>
      <Text style={[styles.text, primary && styles.darkText]}>{label}</Text>
    </GoPressable>
  );
}

function Choice<T extends string>({ title, options, selected, onSelect, label = value => value }: {
  title: string; options: readonly T[]; selected: T; onSelect: (value: T) => void; label?: (value: T) => string;
}) {
  return <View style={styles.group}>
    <Text style={styles.caption}>{title}</Text>
    <View style={styles.options}>
      {options.map(value => (
        <GoPressable key={value} onPress={() => onSelect(value)} accessibilityRole="button"
          accessibilityState={{ selected: selected === value }}
          style={[styles.choice, selected === value && styles.choiceActive]}>
          <Text style={styles.text}>{label(value)}</Text>
        </GoPressable>
      ))}
    </View>
  </View>;
}

const titleFor: Record<Screen, string> = {
  home: "GO Imprimir", documents: "Documentos", copies: "Copias", options: "Opciones", summary: "Resumen y precio",
  collection: "Recogida", review: "Revisar", tracking: "Seguimiento", qr: "QR de establecimiento",
  staff: "Profesional", "staff-detail": "Pedido recibido", featured: "Productos estrella", storefront: "Otros productos",
};

export function PrintNativeDemo({ origin, onClose }: { origin: string; onClose: () => void }) {
  const [navigation, setNavigation] = useState<Screen[]>(["home"]);
  const screen = navigation[navigation.length - 1];
  const open = (next: Screen) => setNavigation(stack => stack[stack.length - 1] === next ? stack : [...stack, next]);
  const back = () => setNavigation(stack => stack.length > 1 ? stack.slice(0, -1) : stack);
  const [catalog, setCatalog] = useState<PrintDemoCatalog | null>(null);
  const [selections, setSelections] = useState<Selection[]>([]);
  const [documentCount, setDocumentCount] = useState<1 | 2 | 3>(1);
  const [selectedDocument, setSelectedDocument] = useState(0);
  const selection = selections[selectedDocument];
  const [draft, setDraft] = useState<PrintDemoDraft | null>(null);
  const [proposal, setProposal] = useState<PrintDemoView | null>(null);
  const [receipt, setReceipt] = useState<PrintDemoReceipt | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [acceptCrop, setAcceptCrop] = useState(false);
  const [scanPaused, setScanPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [startup, setStartup] = useState(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [professional, setProfessional] = useState<string | null>(null);
  const [queue, setQueue] = useState<PrintDemoOrder[]>([]);
  const [staffOrder, setStaffOrder] = useState<PrintDemoReceipt | null>(null);
  const [cameraPermission, requestCamera] = useCameraPermissions();
  const creating = useRef<{ key: string; count: number; draft?: PrintDemoDraft } | null>(null);
  const inFlight = useRef(false);
  const ownerSession = useRef<{ controller: AbortController; client: ReturnType<typeof createPrintDemoApi> } | null>(null);
  const createApi = useMemo(() => (signal: AbortSignal) => createPrintDemoApi(origin, expoFetch, signal), [origin]);
  const api = () => {
    const session = ownerSession.current;
    if (!session || session.controller.signal.aborted) throw Error("La sesión de ensayo se cerró.");
    return session.client;
  };

  useEffect(() => {
    const controller = new AbortController();
    const client = createApi(controller.signal);
    ownerSession.current = { controller, client };
    setCatalog(null); setNotice("");
    const timeout = setTimeout(() => controller.abort(), 9000);
    void client.checkHost().then(client.loadCatalog).then(result => {
      if (!controller.signal.aborted) setCatalog(result);
    }).catch(() => {
      if (ownerSession.current?.controller === controller) setNotice("No se pudo abrir la demo privada. Comprueba la red privada y reintenta.");
    }).finally(() => clearTimeout(timeout));
    return () => { ownerSession.current = null; clearTimeout(timeout); controller.abort(); };
  }, [createApi, startup]);

  async function run(task: Task) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setNotice("");
    try { await task(); } catch (issue) {
      if (ownerSession.current) setNotice(issue instanceof Error ? issue.message : "No se pudo completar la operación.");
    } finally { inFlight.current = false; if (ownerSession.current) setBusy(false); }
  }

  const createSample = () => run(async () => {
    if (!catalog) return;
    const option = catalog.options.find(row => row.active && row.options.paper_size === "A4" &&
      row.options.color_mode === "black_white" && row.options.sides === "single");
    if (!option) throw Error("El establecimiento no ofrece la modalidad del PDF de ensayo.");
    const initial: Selection = { option, orientation: "portrait", copies: "1", scale: "100", fit: true, flip: "long_edge", onePage: false, material: "", finish: "" };
    const client = api(), bytes = await client.sample();
    const attempt = creating.current ?? { key: (uuid.v4() + uuid.v4()).replace(/-/g, "").slice(0, 43), count: documentCount };
    creating.current = attempt;
    const documents = Array.from({ length: attempt.count }, () => initial);
    attempt.draft ??= await client.create(catalog, documents.map(value => selectionSettings(value, catalog.shop.max_copies)), bytes, attempt.key, "es");
    const previous = await client.read(attempt.draft);
    for (const [index, document] of attempt.draft.documents.entries()) {
      if (!previous.review.print_result.documents.find(result => result.document_id === document.id)?.ready)
        await client.upload(attempt.draft, bytes, index);
    }
    setDraft(attempt.draft);
    setSelections(documents); setSelectedDocument(0); setProposal(null); setReceipt(null); setImage(null);
    open("options");
  });

  function change(patch: Partial<Selection>) {
    if (inFlight.current) return;
    setSelections(current => current.map((document, index) => index === selectedDocument ? { ...document, ...patch } : document));
    setProposal(null);
    setImage(null);
  }

  function changeOption<K extends keyof PrintDemoOption["options"]>(key: K, value: PrintDemoOption["options"][K]) {
    if (!catalog || !selection) return;
    const active = offeredOptions(catalog).filter(option => option.options[key] === value);
    const unchanged = active.find(option => Object.entries(selection.option.options)
      .every(([name, prior]) => name === key || option.options[name as keyof typeof option.options] === prior));
    const option = unchanged ?? active[0];
    if (option) {
      const defaultProduct = optionProducts(catalog, option).find(product => product.pricing_kind === "complete");
      change({ option, material: defaultProduct?.id ?? "", finish: "" });
    }
  }

  const loadReview = () => run(async () => {
    if (!draft || !selection || !catalog) return;
    const client = api(), view = await client.prepare(draft, selections.map(document => selectionSettings(document, catalog.shop.max_copies)));
    const bytes = await client.preview(draft, view, selectedDocument);
    setAcceptCrop(false);
    setImage("data:image/png;base64," + fromByteArray(bytes));
    setProposal(view);
    open("review");
  });

  const showDocument = (index: number) => run(async () => {
    if (!draft || !proposal) return;
    const bytes = await api().preview(draft, proposal, index);
    setImage("data:image/png;base64," + fromByteArray(bytes));
    setSelectedDocument(index);
  });

  const submit = () => run(async () => {
    if (!draft || !proposal) return;
    const client = api();
    await client.submit(draft, proposal, acceptCrop);
    setReceipt(await client.tracking(draft));
    open("tracking");
  });

  function confirmAbandon() {
    if (!draft || receipt) return;
    Alert.alert("Abandonar borrador", "Se abandonarán solo los documentos de este borrador de ensayo.", [
      { text: "Volver", style: "cancel" },
      { text: "Abandonar", style: "destructive", onPress: () => { void run(async () => {
        await api().abandon(draft);
        creating.current = null;
        setDraft(null); setSelections([]); setProposal(null); setImage(null);
      }); } },
    ]);
  }

  const track = () => run(async () => {
    if (!draft) return;
    setReceipt(await api().tracking(draft));
    open("tracking");
  });

  const openCamera = () => run(async () => {
    const permission = cameraPermission?.granted ? cameraPermission : await requestCamera();
    if (!permission.granted) throw Error("Permiso de cámara denegado. Puedes continuar con el establecimiento de ensayo.");
    setScanPaused(false);
    open("qr");
  });

  const scan = (value: string) => run(async () => {
    setScanPaused(true);
    const found = await api().resolveStoreQr(value);
    if (found.business !== catalog?.shop.business_id) throw Error("El QR corresponde a otro establecimiento.");
    back();
  });

  const login = () => run(async () => {
    if (!catalog) return;
    const client = api(), credential = await client.professionalLogin(email.trim(), password);
    setQueue(await client.queue(catalog, credential));
    setProfessional(credential); setPassword(""); setShowPassword(false);
  });

  const refreshQueue = () => run(async () => {
    if (professional && catalog) setQueue(await api().queue(catalog, professional));
  });

  const openStaffOrder = (order: PrintDemoOrder) => run(async () => {
    if (!catalog || !professional) return;
    setStaffOrder(await api().staffOrder(catalog, order, professional));
    open("staff-detail");
  });

  function orbitAction(id: PrintOrbitId) {
    setNotice("");
    if (id === "review" && draft && !receipt) return void loadReview();
    if (id === "tracking" && receipt) return void track();
    if ((id === "options" || id === "copies" || id === "review") && (!draft || receipt)) return open("documents");
    open(id);
  }

  let body: React.ReactNode;
  if (!catalog) {
    body = <View style={styles.panel}>{notice
      ? <Action label="Reintentar conexión" onPress={() => setStartup(value => value + 1)} />
      : <ActivityIndicator accessibilityLabel="Cargando establecimiento de ensayo" color="#C8A037" />}</View>;
  } else if (screen === "home") {
    body = <>
      <View style={styles.top}>
        <Action label="Leer QR" onPress={openCamera} disabled={busy} />
        <Action label="Profesional" onPress={() => open("staff")} disabled={busy} />
      </View>
      <View style={styles.top}>
        <Action label="Productos estrella" onPress={() => open("featured")} disabled={busy} />
        <Action label="Otros productos" onPress={() => open("storefront")} disabled={busy} />
      </View>
      <View style={styles.homeOrbit}>
        <PrintNativeOrbit busy={busy} onAction={orbitAction} onGo={() => open("documents")}
          onLongGo={() => setNotice("GO IA está deshabilitada para este ensayo.")} />
      </View>
    </>;
  } else if (screen === "qr") {
    body = <>
      <Text style={styles.text}>Escanea el QR del establecimiento autorizado.</Text>
      <CameraView style={styles.camera} barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={busy || scanPaused ? undefined : ({ data }) => { void scan(data); }} />
      {scanPaused && !busy && <Action label="Volver a escanear" onPress={() => { setNotice(""); setScanPaused(false); }} />}
    </>;
  } else if (screen === "documents") {
    body = <View style={styles.panel}>
      {draft && !receipt ? <>
        {selections.map((_, index) => <Action key={index} label={`Documento ${index + 1} · ${sampleName}`}
          onPress={() => { setSelectedDocument(index); open("options"); }} />)}
        <Action label="Abandonar borrador" onPress={confirmAbandon} disabled={busy} />
      </> : <>
        <Text style={styles.text}>PDF ficticio del establecimiento de ensayo.</Text>
        {(!creating.current || receipt) && <Choice title="Documentos de ensayo" options={["1", "2", "3"]}
          selected={String(documentCount)} onSelect={value => { if (!inFlight.current) setDocumentCount(Number(value) as 1 | 2 | 3); }} />}
        <Action label="Añadir PDF de ensayo" primary disabled={busy} onPress={() => {
          if (receipt) { creating.current = null; setDraft(null); setReceipt(null); }
          return createSample();
        }} />
      </>}
    </View>;
  } else if ((screen === "options" || screen === "copies") && selection) {
    const parameters = selection.option.options;
    const active = offeredOptions(catalog);
    const candidates = optionProducts(catalog, selection.option);
    const materialChoices = candidates.filter(product => product.component === "material_upgrade" || product.pricing_kind === "complete");
    const chosenMaterial = materialChoices.find(product => product.id === selection.material);
    const finishChoices = candidates.filter(product => product.component === "finishing" &&
      product.grammage === chosenMaterial?.grammage);
    const labelMaterial = (value: string) => {
      const material = materialChoices.find(product => product.id === value);
      return material ? (material.pricing_kind === "complete" ? material.name : `${material.grammage} g/m²`) : "Estándar";
    };
    const available = <K extends keyof PrintDemoOption["options"]>(key: K) => [...new Set(active.map(row => row.options[key]))];
    body = <View style={styles.panel}>
      <Text style={styles.caption}>{`Documento ${selectedDocument + 1} de ${selections.length} · ${sampleName}`}</Text>
      {selections.length > 1 && <Choice title="Documento" options={selections.map((_, index) => String(index + 1))}
        selected={String(selectedDocument + 1)} onSelect={value => { if (!inFlight.current) setSelectedDocument(Number(value) - 1); }} />}
      {screen === "options" && <>
        <Choice title="Tamaño" options={available("paper_size")} selected={parameters.paper_size} onSelect={value => changeOption("paper_size", value)} />
        <Choice title="Orientación" options={["portrait", "landscape"]} selected={selection.orientation} onSelect={orientation => change({ orientation })} label={value => paperLabels[value]} />
        <Choice title="Color" options={available("color_mode")} selected={parameters.color_mode} onSelect={value => changeOption("color_mode", value)} label={value => paperLabels[value]} />
        <Choice title="Caras" options={available("sides")} selected={parameters.sides} onSelect={value => changeOption("sides", value)} label={value => paperLabels[value]} />
        {parameters.sides === "double" && <Choice title="Volteo" options={["long_edge", "short_edge"]} selected={selection.flip}
          onSelect={flip => change({ flip })} label={value => paperLabels[value]} />}
        <Choice title="Papel" options={available("paper_type")} selected={parameters.paper_type} onSelect={value => changeOption("paper_type", value)} />
        {!!materialChoices.length && <Choice title="Gramaje y servicio"
          options={[...(["A4", "A3"].includes(parameters.paper_size) ? [""] : []), ...materialChoices.map(product => product.id)]}
          selected={selection.material} onSelect={material => change({ material, finish: "" })} label={labelMaterial} />}
        {!!finishChoices.length && <Choice title="Acabado" options={["", ...finishChoices.map(product => product.id)]}
          selected={selection.finish} onSelect={finish => change({ finish })} label={value => finishChoices.find(product => product.id === value)?.finish ?? "Sin acabado"} /> }
        <Choice title="Páginas" options={["Todas", "1–1"]} selected={selection.onePage ? "1–1" : "Todas"} onSelect={value => change({ onePage: value === "1–1" })} />
      </>}
      <View style={styles.options}>
        <View style={styles.quantity}><Text style={styles.caption}>Copias</Text>
          <TextInput value={selection.copies} onChangeText={copies => change({ copies })} maxLength={3}
            accessibilityLabel="Copias" keyboardType="number-pad" style={styles.input} editable={!busy} /></View>
        <View style={styles.quantity}><Text style={styles.caption}>Tamaño (%)</Text>
          <TextInput value={selection.scale} onChangeText={scale => change({ scale, fit: false })} maxLength={3}
            accessibilityLabel="Tamaño de impresión (%)" keyboardType="number-pad" style={styles.input} editable={!busy} /></View>
      </View>
      <Choice title="Ajuste" options={["Ajustar a página", "Porcentaje"]} selected={selection.fit ? "Ajustar a página" : "Porcentaje"}
        onSelect={value => change({ fit: value === "Ajustar a página" })} />
      <Action label="Visualizar" primary onPress={loadReview} disabled={busy} />
    </View>;
  } else if (screen === "review" && image) {
    body = <View style={styles.panel}>
      {selections.length > 1 && <Choice title="Previsualizar documento" options={selections.map((_, index) => String(index + 1))}
        selected={String(selectedDocument + 1)} onSelect={value => { void showDocument(Number(value) - 1); }} />}
      <Image source={{ uri: image }} accessibilityLabel="Vista segura del PDF ficticio sobre papel" resizeMode="contain" style={styles.image} />
      <Action label="Continuar por el resumen" primary onPress={() => open("summary")} />
    </View>;
  } else if (screen === "summary" && selection && proposal?.price) {
    const crop = proposal.review.print_result.documents.some(document => document.plan?.warnings.includes("POSSIBLE_CROP"));
    const money = (minor: number) => (minor / 100).toFixed(2).replace(".", ",") + " €";
    body = <View style={styles.panel}>
      {selections.map((document, index) => {
        const p = document.option.options;
        const line = proposal.price?.lines.find(value => value.document_id === draft?.documents[index].id);
        const blocks = [
          [`Documento ${index + 1}`, sampleName + " · 1 página"], ["Papel", p.paper_size + " · " + p.paper_type],
          ["Material y acabado", [document.material, document.finish].map(id => catalog.inventory.products.find(product => product.id === id)?.name).filter(Boolean).join(" · ") || "Estándar"],
          ["Impresión", [paperLabels[p.color_mode], paperLabels[p.sides], paperLabels[document.orientation], document.copies + " copias"].join(" · ")],
          ["Tamaño y ajuste", document.fit ? "Ajustar a página" : document.scale + " %"],
          ["Precio", line === undefined ? "Pendiente" : money(line.line_total_minor)],
        ];
        return <View style={styles.group} key={index}>{blocks.map(([title, detail]) =>
          <View style={styles.line} key={title}><Text style={styles.caption}>{title}</Text><Text style={styles.text}>{detail}</Text></View>)}</View>;
      })}
      <Text style={styles.heading}>Total · {money(proposal.price.total_minor)}</Text>
      {crop && <GoPressable accessibilityRole="checkbox" accessibilityState={{ checked: acceptCrop }}
        style={styles.action} onPress={() => setAcceptCrop(value => !value)} disabled={busy}>
        <Text style={styles.text}>{acceptCrop ? "✓ " : ""}Acepto el posible recorte</Text>
      </GoPressable>}
      <Action label="GO · Enviar pedido ficticio" primary onPress={submit} disabled={busy || !proposal.can_confirm || !!receipt || crop && !acceptCrop} />
    </View>;
  } else if (screen === "tracking" && receipt) {
    body = <View style={styles.panel}>
      <Text style={styles.text}>Pedido de ensayo · {receipt.order.status}</Text>
      {receipt.documents.map(document => <Text style={styles.caption} key={document.id}>{document.original_name} · {document.status}</Text>)}
      <Action label="Actualizar estado" onPress={track} disabled={busy} />
    </View>;
  } else if (screen === "staff") {
    body = <View style={styles.panel}>
      {!professional ? <>
        <Text style={styles.caption}>Cuenta profesional ficticia</Text>
        <Text style={styles.caption}>profesional@example.invalid · prueba-ficticia-24</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor="#A5ACB8"
          style={styles.input} accessibilityLabel="Email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
        <TextInput value={password} onChangeText={setPassword} placeholder="Contraseña" placeholderTextColor="#A5ACB8"
          style={styles.input} accessibilityLabel="Contraseña" autoCapitalize="none" autoCorrect={false} secureTextEntry={!showPassword} />
        <Action label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"} onPress={() => setShowPassword(value => !value)} />
        <Action label="Entrar" primary disabled={busy || !email || !password} onPress={login} />
      </> : <>
        <Action label="Actualizar pedidos" disabled={busy} onPress={refreshQueue} />
        {queue.length === 0 && <Text style={styles.caption}>No hay pedidos ficticios recibidos.</Text>}
        {queue.map(order => <Action key={order.id} label={`Pedido ${order.id.slice(-8)} · ${order.status}`}
          onPress={() => openStaffOrder(order)} disabled={busy} />)}
        <Action label="Cerrar sesión" disabled={busy} onPress={() => run(async () => {
          try { await api().logout(professional); } finally { setProfessional(null); setQueue([]); setStaffOrder(null); }
        })} />
      </>}
    </View>;
  } else if (screen === "staff-detail" && staffOrder) {
    body = <View style={styles.panel}>
      <Text style={styles.text}>Pedido recibido · {staffOrder.order.status}</Text>
      {staffOrder.documents.map(document => <Text key={document.id} style={styles.caption}>{document.original_name} · {document.status}</Text>)}
      <Text style={styles.caption}>Impresión y cobros deshabilitados en el ensayo.</Text>
    </View>;
  } else {
    body = <Text style={styles.text}>{screen === "collection"
      ? "La solicitud para recoger y sus franjas están pendientes de conversión nativa."
      : "Todavía no hay un pedido de ensayo confirmado."}</Text>;
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Feather name="printer" size={21} color="#C8A037" />
        <View><Text accessibilityRole="header" style={styles.heading}>{titleFor[screen]}</Text>
          <Text style={styles.caption}>DEMO · SOLO DOCUMENTOS FICTICIOS</Text></View>
      </View>
      {catalog && (screen === "featured" || screen === "storefront")
        ? <PrintNativeStorefront initialFeatured={screen === "featured"} catalog={catalog}
          api={api()} onBack={back} onClose={onClose} />
        : <GoNavigationRail controls={<>
        {navigation.length > 1 && <GoCloseButton level="panel" accessibilityLabel="Volver una profundidad" disabled={busy} onPress={back} />}
        <GoCloseButton level="container" accessibilityLabel="Volver a Módulos" onPress={onClose} />
      </>}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {!!notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
          {busy && <ActivityIndicator accessibilityLabel="Preparando la operación" color="#C8A037" />}
          {body}
        </ScrollView>
      </GoNavigationRail>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080A10" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: "#131822" },
  heading: { color: "#EEF0F5", fontSize: 19, fontWeight: "800" },
  content: { flexGrow: 1, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 68, gap: 12 },
  top: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  homeOrbit: { flexGrow: 1, justifyContent: "flex-end", paddingTop: 10 },
  panel: { backgroundColor: "#131822", borderRadius: 16, padding: 14, gap: 12 },
  group: { gap: 5 },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: "#49566B" },
  choiceActive: { borderColor: "#C8A037", backgroundColor: "#342B17" },
  action: { minHeight: 44, padding: 10, justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "#49566B" },
  primary: { backgroundColor: "#C8A037", borderColor: "#C8A037" },
  inactive: { opacity: 0.5 },
  darkText: { color: "#080A10", fontWeight: "800", textAlign: "center" },
  text: { color: "#EEF0F5", fontSize: 15 },
  caption: { color: "#B7C0D0", fontSize: 13 },
  notice: { color: "#F3D785", fontSize: 14, lineHeight: 20 },
  quantity: { flex: 1, minWidth: 96, gap: 4 },
  input: { minHeight: 44, borderWidth: 1, paddingHorizontal: 9, borderRadius: 12, color: "#EEF0F5", borderColor: "#49566B" },
  line: { borderBottomWidth: 1, borderColor: "#273040", paddingBottom: 8, gap: 4 },
  image: { width: "100%", height: 245 },
  camera: { height: 280, borderRadius: 16, overflow: "hidden" },
});
