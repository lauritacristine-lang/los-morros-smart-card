export const ORDER_STATUS: Record<string, string> = {
  new: "Recibido", in_kitchen: "En cocina", ready: "Listo", served: "Servido", on_the_way: "En camino", delivered: "Entregado", cancelled: "Cancelado",
};
export const CHANNEL: Record<string, string> = { qr: "QR", waiter: "Mesero", delivery: "Domicilio", takeaway: "Para llevar", counter: "Mostrador" };
export const TABLE_STATUS: Record<string, { label: string; color: string }> = {
  free: { label: "Disponible", color: "var(--t-free)" },
  occupied: { label: "Ocupada", color: "var(--t-occupied)" },
  ordered: { label: "Pidió", color: "var(--t-ordered)" },
  food_ready: { label: "Comida lista", color: "var(--t-ready)" },
  awaiting_payment: { label: "Esperando pago", color: "var(--t-awaiting)" },
  bill_requested: { label: "Cuenta", color: "var(--t-bill)" },
};
export const ROLE: Record<string, string> = { owner: "Dueño", admin: "Administrador", waiter: "Mesero", kitchen: "Cocina" };
export const PAY_METHOD: Record<string, string> = { cash: "Efectivo", card: "Tarjeta", transfer: "Transferencia", wallet: "Billetera / QR", link: "Enlace de pago" };
export const SHAPE: Record<string, string> = { square: "Cuadrada", round: "Redonda", rect: "Rectangular" };
export const ALLERGEN: Record<string, string> = { gluten: "gluten", lacteos: "lácteos", huevo: "huevo", frutos_secos: "frutos secos", mani: "maní", mariscos: "mariscos", pescado: "pescado", soya: "soya", ajonjoli: "ajonjolí" };
export const TAG: Record<string, string> = { vegano: "vegano", vegetariano: "vegetariano", nuevo: "nuevo", mas_pedido: "más pedido", sin_gluten: "sin gluten", recomendado: "recomendado" };
export const MODULE_LABEL: Record<string, { label: string; desc: string; proposed?: boolean }> = {
  dashboard: { label: "Inicio", desc: "Resumen del día" },
  orders: { label: "Pedidos QR", desc: "Pedidos desde la mesa" },
  waiter_orders: { label: "Tomar pedido", desc: "El mesero toma pedidos" },
  delivery: { label: "Domicilios", desc: "Enlace propio de domicilio y para llevar" },
  cash: { label: "Caja", desc: "Apertura, cobros y cierre" },
  floor: { label: "Salón en vivo", desc: "Mapa de mesas y llamados" },
  kitchen_display: { label: "Cocina (KDS)", desc: "Pantalla de cocina" },
  tables_qr: { label: "Mesas y QR", desc: "Mesas, zonas y códigos" },
  digital_menu: { label: "Menú", desc: "Carta digital" },
  trivia: { label: "Trivia", desc: "Juego entre mesas" },
  reservations: { label: "Reservas", desc: "Reservas y lista de espera" },
  inventory: { label: "Inventario", desc: "Insumos, recetas y compras" },
  shifts: { label: "Turnos", desc: "Horarios del equipo" },
  reviews: { label: "Reseñas", desc: "Reseñas privadas y a Google" },
  crm: { label: "CRM", desc: "Clientes, etiquetas y notas", proposed: true },
  loyalty: { label: "Fidelización (Smart Card)", desc: "Tarjeta digital, puntos, recompensas y canjes" },
  ai_agents: { label: "Agente IA", desc: "Recepcionista por WhatsApp", proposed: true },
  whatsapp: { label: "WhatsApp", desc: "Conversaciones", proposed: true },
  marketing: { label: "Marketing", desc: "Campañas", proposed: true },
  analytics: { label: "Analítica", desc: "Reportes por sucursal", proposed: true },
  integrations: { label: "Integraciones", desc: "GHL y otros", proposed: true },
};
