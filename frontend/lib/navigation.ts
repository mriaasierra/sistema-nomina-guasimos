import {
  FileText,
  LayoutDashboard,
  Palmtree,
  UsersRound,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  sublabel: string;
  description: string;
  icon: LucideIcon;
  /**
   * Roles con acceso al módulo. "admin" = superadministrador (acceso
   * total); "nomina" = personal de nómina (Dashboard, Personal y Nómina).
   */
  roles: readonly string[];
}

/** Roles válidos del sistema (tabla `usuarios.rol`). */
export type RolSistema = "admin" | "nomina";

export const navItems: NavItem[] = [
  {
    href: "/",
    label: "Panel principal",
    sublabel: "Inicio",
    description: "Resumen ejecutivo",
    icon: LayoutDashboard,
    roles: ["admin", "nomina"],
  },
  {
    href: "/personal",
    label: "Personal",
    sublabel: "Empleados",
    description: "Gestión de empleados",
    icon: UsersRound,
    roles: ["admin", "nomina"],
  },
  {
    href: "/nomina",
    label: "Nómina y Pagos",
    sublabel: "Procesos quincenales",
    description: "Procesamiento y pagos",
    icon: WalletCards,
    roles: ["admin", "nomina"],
  },
  {
    href: "/vacaciones",
    label: "Vacaciones y Bono Vacacional",
    sublabel: "Solicitudes y planificación",
    description: "Vacaciones y bono vacacional",
    icon: Palmtree,
    roles: ["admin"],
  },
  {
    href: "/liquidaciones",
    label: "Liquidaciones",
    sublabel: "Finiquitos",
    description: "Finiquitos y prestaciones",
    icon: FileText,
    roles: ["admin"],
  },
];

export function getNavItem(pathname: string): NavItem {
  return navItems.find((item) => item.href === pathname) ?? navItems[0];
}

/** Módulos visibles en la navegación según el rol de la sesión. */
export function modulosPermitidos(rol?: string | null): NavItem[] {
  if (!rol || rol === "admin") return navItems;
  return navItems.filter((item) => item.roles.includes(rol));
}

/** Indica si el rol puede entrar a la ruta de un módulo. */
export function puedeAccederModulo(
  rol: string | null | undefined,
  href: string,
): boolean {
  if (!rol) return false;
  const item = navItems.find((modulo) => modulo.href === href);
  if (!item) return true; // rutas fuera del menú (p. ej. /perfil) sin restricción
  return item.roles.includes(rol);
}
