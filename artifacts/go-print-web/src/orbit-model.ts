import { useCallback, useMemo, useState } from "react";

export type OrbitTone =
  "blue" | "violet" | "cyan" | "green" | "orange" | "rose" | "gold";
export type OrbitNode = {
  id: string;
  label: readonly [string, string];
  icon: string;
  tone: OrbitTone;
  children?: OrbitNode[];
  disabled?: boolean;
};
const node = (
  id: string,
  es: string,
  en: string,
  icon: string,
  tone: OrbitTone,
  children?: OrbitNode[],
  disabled = false,
): OrbitNode => ({ id, label: [es, en], icon, tone, children, disabled });
export function clientOrbitTree(
  hasOrder: boolean,
  modes: readonly ("black_white" | "color")[] = ["black_white", "color"],
  automatic = false,
): OrbitNode {
  if (hasOrder)
    return node("client-root", "Tu pedido", "Your order", "print", "gold", [
      node("status", "Estado", "Status", "activity", "blue"),
      node(
        "quote",
        automatic ? "Precio" : "Presupuesto",
        automatic ? "Price" : "Quote",
        "quote",
        "violet",
        automatic
          ? [
              node("price_summary", "Desglose", "Breakdown", "quote", "violet"),
              node(
                "price_options",
                "Modalidades",
                "Selections",
                "options",
                "blue",
              ),
              node(
                "price_confirm",
                "Confirmar importe",
                "Confirm price",
                "check",
                "green",
              ),
            ]
          : [
              node("quote_terms", "Condiciones", "Terms", "quote", "violet"),
              node("quote_accept", "Aceptar", "Accept", "check", "green"),
              node("quote_decline", "Rechazar", "Decline", "close", "rose"),
            ],
      ),
      node("received_documents", "Documentos", "Documents", "files", "cyan", [
        node(
          "document_status",
          "Estado archivos",
          "File status",
          "files",
          "cyan",
        ),
        node("document_retry", "Reintentar", "Retry", "upload", "blue"),
        node("document_remove", "Eliminar", "Delete", "trash", "rose"),
      ]),
      node("collection", "Recogida", "Collection", "package", "green"),
      node("private_link", "Enlace privado", "Private link", "link", "gold"),
      node("new_order", "Nuevo pedido", "New order", "plus", "orange"),
    ]);
  const colours: OrbitNode[] = [];
  if (modes.includes("black_white"))
    colours.push(
      node(
        "options_black_white",
        "Blanco y negro",
        "Black & white",
        "mono",
        "blue",
      ),
    );
  if (modes.includes("color"))
    colours.push(node("options_color", "Color", "Colour", "colour", "violet"));
  return node("client-root", "GO Imprimir", "GO Print", "print", "gold", [
    node("documents", "Documentos", "Documents", "files", "cyan", [
      node("documents_add", "Añadir", "Add files", "upload", "cyan"),
      node("documents_selected", "Seleccionados", "Selected", "files", "blue"),
      node(
        "documents_settings",
        "Por documento",
        "Per document",
        "copies",
        "orange",
      ),
    ]),
    node("options", "Opciones", "Print options", "options", "violet", [
      node("options_all", "Catálogo", "Catalogue", "options", "violet"),
      ...colours,
    ]),
    node("copies", "Copias", "Copies", "copies", "orange"),
    node("deadline", "Recogida", "Collection", "clock", "green"),
    node("review", "Visualizar", "Preview", "check", "blue", [
      node(
        "review_kind",
        "Normal / especial",
        "Standard / special",
        "options",
        "violet",
      ),
      node("review_summary", "Resumen", "Summary", "files", "blue"),
      node("review_send", "Enviar pedido", "Send order", "send", "green"),
    ]),
    node("tracking", "Seguimiento", "Tracking", "activity", "gold"),
  ]);
}
export function staffOrbitTree(
  authorized: boolean,
  hasSelected = false,
  immediate = false,
): OrbitNode {
  if (!authorized)
    return node(
      "staff-root",
      "GO Imprimir · profesional",
      "GO Print · staff",
      "print",
      "gold",
      [node("login", "Acceso", "Sign in", "lock", "gold"), node("register", "Registrarse", "Register", "plus", "green")],
    );
  const detail = node(
    "detail",
    "Pedido",
    "Order",
    "files",
    "gold",
    immediate
      ? [
          node("detail_summary", "Pedido", "Order", "files", "blue"),
          node("detail_documents", "Documentos", "Documents", "files", "cyan"),
          node("detail_print", "Cola", "Queue", "print", "orange"),
        ]
      : [
          node("detail_summary", "Resumen", "Summary", "files", "blue"),
          node("detail_documents", "Documentos", "Documents", "files", "cyan"),
          node("detail_quote", "Presupuesto", "Quote", "quote", "violet"),
          node("detail_actions", "Gestionar", "Manage", "options", "orange", [
            node("detail_note", "Nota", "Note", "note", "blue"),
            node("detail_capacity", "Franja", "Time slot", "clock", "rose"),
            node("detail_drawer", "Gaveta", "Drawer", "drawer", "violet"),
            node(
              "detail_transitions",
              "Estados",
              "States",
              "activity",
              "green",
            ),
          ]),
        ],
    !hasSelected,
  );
  const queue = (
    id: string,
    es: string,
    en: string,
    icon: string,
    tone: OrbitTone,
  ) => node(id, es, en, icon, tone, [detail]);
  return node("staff-root", "Tu imprenta", "Your print shop", "print", "gold", [
    node("orders", "Pedidos", "Orders", "files", "blue", [
      queue("orders_all", "Todos", "All", "files", "blue"),
      queue("orders_pending", "Pendientes", "Pending", "clock", "orange"),
      queue("orders_quotes", "Presupuestos", "Quotes", "quote", "violet"),
      queue("orders_accepted", "Aceptados", "Accepted", "check", "green"),
      queue("orders_closed", "Cerrados", "Closed", "archive", "rose"),
      detail,
    ]),
    node("production", "Preparación", "Production", "print", "orange", [
      queue("production_accepted", "Aceptados", "Accepted", "check", "green"),
      queue(
        "production_working",
        "En producción",
        "In production",
        "print",
        "orange",
      ),
      detail,
    ]),
    node("collections", "Recogidas", "Collections", "package", "green", [
      queue("collections_ready", "Listos", "Ready", "package", "green"),
      queue(
        "collections_delivered",
        "Entregados",
        "Collected",
        "check",
        "cyan",
      ),
      detail,
    ]),
    node("capacity", "Capacidad", "Capacity", "clock", "rose"),
    node("drawers", "Gavetas", "Drawers", "drawer", "violet"),
    node("search", "Buscar", "Search", "search", "cyan", [detail]),
    node("shop", "Configuración", "Settings", "options", "gold", [
      node("shop_link", "Enlace", "Link", "link", "blue"),
      node("shop_qr", "QR", "QR", "qr", "gold"),
      node("tariffs", "Tarifas", "Rates", "quote", "violet"),
      node("products", "Productos", "Products", "plus", "cyan"),
      node("printers", "Impresoras", "Printers", "print", "orange"),
      node("routing", "Distribución", "Routing", "options", "green"),
    ]),
  ]);
}
export function orbitAt(tree: OrbitNode, path: readonly string[]): OrbitNode {
  let current = tree;
  for (const id of path) {
    const next = current.children?.find((item) => item.id === id);
    if (!next) throw new Error("UNKNOWN_ORBIT");
    current = next;
  }
  return current;
}
export function orbitChildren(
  tree: OrbitNode,
  path: readonly string[],
): OrbitNode[] {
  const current = orbitAt(tree, path);
  return current.children?.length
    ? current.children
    : path.length
      ? (orbitAt(tree, path.slice(0, -1)).children ?? [])
      : [];
}
export function enterOrbit(
  tree: OrbitNode,
  path: readonly string[],
  id: string,
): string[] {
  const current = orbitAt(tree, path),
    child = current.children?.find((item) => item.id === id);
  if (child) {
    if (child.disabled) return [...path];
    return [...path, id];
  }
  const sibling = path.length
    ? orbitAt(tree, path.slice(0, -1)).children?.find((item) => item.id === id)
    : undefined;
  if (sibling) {
    if (sibling.disabled) return [...path];
    return [...path.slice(0, -1), id];
  }
  throw new Error("UNKNOWN_ORBIT");
}
export const backOrbit = (path: readonly string[]) => path.slice(0, -1);
export function reachableOrbitIds(tree: OrbitNode): string[] {
  const ids = new Set<string>();
  const visit = (item: OrbitNode) => {
    ids.add(item.id);
    item.children?.forEach(visit);
  };
  visit(tree);
  return [...ids];
}
// GO's "More" pattern keeps every action reachable on short landscape screens.
export function pageOrbits(
  nodes: OrbitNode[],
  requestedPage: number,
  compact: boolean,
) {
  const pages = compact && nodes.length > 4 ? Math.ceil(nodes.length / 3) : 1,
    page = ((requestedPage % pages) + pages) % pages;
  return {
    nodes: pages > 1 ? nodes.slice(page * 3, page * 3 + 3) : nodes,
    page,
    pages,
  };
}
export type OrbitNavigation = {
  path: string[];
  node: OrbitNode;
  orbits: OrbitNode[];
  depth: number;
  trail: OrbitNode[];
  open(id: string): void;
  jump(path: string[]): void;
  back(): void;
  home(): void;
};
export function useOrbitalNavigation(tree: OrbitNode): OrbitNavigation {
  const [stored, setPath] = useState<{ root: string; path: string[] }>({
    root: tree.id,
    path: [],
  });
  const path = useMemo(() => {
    if (stored.root !== tree.id) return [];
    const valid: string[] = [];
    let current = tree;
    for (const id of stored.path) {
      const next = current.children?.find(
        (item) => item.id === id && !item.disabled,
      );
      if (!next) break;
      valid.push(id);
      current = next;
    }
    return valid;
  }, [stored, tree]);
  const update = useCallback(
    (next: string[]) => setPath({ root: tree.id, path: next }),
    [tree.id],
  );
  return {
    path,
    node: orbitAt(tree, path),
    orbits: orbitChildren(tree, path),
    depth: path.length,
    trail: [
      tree,
      ...path.map((_id, index) => orbitAt(tree, path.slice(0, index + 1))),
    ],
    open: (id) => update(enterOrbit(tree, path, id)),
    jump: (next) => {
      orbitAt(tree, next);
      update(next);
    },
    back: () => update(backOrbit(path)),
    home: () => update([]),
  };
}
