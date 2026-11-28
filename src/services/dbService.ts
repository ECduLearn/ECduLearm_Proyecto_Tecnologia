/**
 * SERVICIO CENTRAL DE BASE DE DATOS Y PERSISTENCIA (MVC / N-CAPAS)
 * Conexión cliente-servidor a PostgreSQL (Supabase) con mapeo 1:1 a 'schema.sql' v2.1.0
 * Incluye sanitización OWASP, autenticación JWT/roles, Zero-PII y fallback offline inquebrantable.
 */

import { VERSION_ACUERDO_DOCENTE } from "../models/acuerdoDocente";
import { VERSION_ACUERDO_ESTUDIANTE, type VersionAcuerdoEstudiante } from "../models/acuerdoEstudiante";
import { AVISO_CUENTA_ELIMINADA } from "../models/avisos";
import { getPathForView } from "../router";
import { isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient, getSupabaseConfig } from "./supabaseClient";
import {
  SEED_EJERCICIOS_PISA,
  FullPisaExercise,
  RETO_LOCAL_DEMO,
} from "../models/seedData";
import { Exercise, PasoBloqueo, RetoEstudiante, SesionEstudiante, TeacherUser } from "../models/types";
import { verificarRespuestaLocal } from "./respuestas";
import { MAX_EJERCICIOS_AULA } from "../models/limites";

// ==============================================================================
// 1. SEGURIDAD, OWASP Y SANITIZACIÓN DE ENTRADAS
// ==============================================================================

/**
 * Sanitiza cadenas de texto para prevenir ataques XSS e inyecciones básicas.
 */
export function sanitizeInput(input: string): string {
  if (typeof input !== "string") return "";
  return input
    .trim()
    .replace(/[<>]/g, "") // Eliminar etiquetas HTML
    .slice(0, 4000); // Limitar longitud defensiva
}

/**
 * Genera un hash SHA-256 en formato hexadecimal para tokens anónimos de dispositivo.
 */
/**
 * Zero-PII: si un estudiante escribe sin querer su correo, teléfono o cédula, no se guarda.
 * api/ai.ts aplica la misma regla antes de enviar el texto al modelo.
 */
export function redactarDatosPersonales(texto: string): string {
  return texto
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[correo]")
    .replace(/(\+?593[\s-]?|\b0)9\d(?:[\s-]?\d){7}\b/g, "[teléfono]")
    .replace(/\b\d{10}\b/g, "[número de identificación]");
}

export async function generateDeviceTokenHash(): Promise<string> {
  const raw =
    typeof window !== "undefined"
      ? localStorage.getItem("ecdulearn_device_entropy") ||
        `${Date.now()}-${Math.random()}-${navigator.userAgent}`
      : `${Date.now()}-${Math.random()}`;

  if (typeof window !== "undefined" && !localStorage.getItem("ecdulearn_device_entropy")) {
    localStorage.setItem("ecdulearn_device_entropy", raw);
  }

  // Si SubtleCrypto está disponible (HTTPS / localhost seguro)
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    try {
      const msgBuffer = new TextEncoder().encode(raw);
      const hashBuffer = await window.crypto.subtle.digest("SHA-256", msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      // Continuar al fallback
    }
  }

  // Fallback determinista de 64 caracteres hex
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash << 5) - hash + raw.charCodeAt(i);
    hash |= 0;
  }
  const hexPart = Math.abs(hash).toString(16).padStart(8, "0");
  return (hexPart.repeat(8)).slice(0, 64);
}

// ==============================================================================
// 2. MODELOS Y TIPOS DERIVADOS DEL ESQUEMA SQL (schema.sql)
// ==============================================================================

export interface DbInstitucion {
  id: string;
  nombre: string;
  codigo_amie: string | null;
  tipo_institucion: "PARTICULAR" | "FISCOMISIONAL" | "FISCAL" | "MUNICIPAL";
  plan_suscripcion: "ACTIVA" | "PILOTO" | "CONVENIO" | "SUSPENDIDA";
  pin_grado_autonomo: string | null;
  limite_docentes: number;
  ciudad: string;
  provincia: string;
}

export interface DbUsuarioInstitucional {
  id: string;
  institucion_id: string;
  nombre_completo: string;
  email_institucional: string;
  rol: "DOCENTE" | "COORDINADOR_RECTOR" | "ADMIN";
  asignatura_principal_id: number | null;
  activo: boolean;
}

export interface DbEjercicioPisa {
  id: string;
  docente_creador_id: string | null;
  ejercicio_padre_id: string | null;
  etiqueta_version: string;
  curso_bgu: "1ro BGU" | "2do BGU" | "3ro BGU";
  asignatura_id: number;
  tema_curricular: string;
  contexto_pisa: string;
  nivel_dificultad: "Básica" | "Intermedia" | "Avanzada";
  nivel_pisa: number | null;
  enunciado_contexto: string;
  pregunta_razonamiento: string;
  opciones_respuesta: any[] | null;
  respuesta_correcta: string;
  solucion_paso_a_paso_docente: string;
  pistas_socraticas_base: string[];
  es_publico: boolean;
  generado_por_ia: boolean;
  tiempo_creacion_segundos: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface DbPlanificacionErca {
  id: string;
  docente_id: string;
  titulo_guia: string;
  curso_bgu: "1ro BGU" | "2do BGU" | "3ro BGU";
  asignatura_id: number;
  destreza_dcd: string;
  duracion_minutos: number;
  fase_experiencia: string;
  fase_reflexion: string;
  fase_conceptualizacion: string;
  fase_aplicacion_texto: string;
  archivo_silabo_url?: string | null;
}

export interface DbAulaVirtual {
  id: string;
  pin_acceso: string;
  docente_id: string;
  planificacion_id: string | null;
  titulo_sesion: string;
  modo_aula: "RETO_CLASE" | "PRACTICA_LIBRE" | "SIMULADOR_ADMISION";
  tiempo_limite_minutos: number | null;
  max_estudiantes: number;
  activa: boolean;
  expires_at: string;
}

export interface DbSesionEstudianteAnonima {
  id: string;
  aula_id: string | null;
  institucion_id: string | null;
  alias_temporal: string; // 'Estudiante #N' (Zero-PII)
  token_dispositivo_hash: string;
  estado: "EN_PROGRESO" | "COMPLETADO" | "ABANDONADO";
  iniciado_en: string;
  tiempo_total_segundos: number | null;
  puntaje_simulador: number | null;
}

export interface DbMetricasDocente {
  ejerciciosGenerados: number;
  promedioSegundos: number;
  horasAhorradasEstimadas: number;
  pctResueltosConAyuda: number;
  estudiantesConectados: number;
  aulasActivas: number;
  pasoBloqueoFrecuente: string;
  estudiantesBloqueados: number;
  pctBloqueo: number;
  isOffline: boolean;
}

// ==============================================================================
// 3. PERSISTENCIA LOCAL (CACHE / FALLBACK OFFLINE)
// ==============================================================================

const STORAGE_KEYS = {
  USER_SESSION: "ecdulearn_auth_user",
  LEGACY_JWT_TOKEN: "ecdulearn_jwt_token",
  LOCAL_EJERCICIOS: "ecdulearn_db_ejercicios",
  LOCAL_PLANIFICACIONES: "ecdulearn_db_planificaciones",
  LOCAL_AULAS: "ecdulearn_db_aulas",
  LOCAL_SESIONES: "ecdulearn_db_sesiones_anonimas",
  LOCAL_INTENTOS: "ecdulearn_db_intentos",
  LOCAL_USUARIOS: "ecdulearn_db_usuarios_institucionales",
  LOCAL_INSTITUCIONES: "ecdulearn_db_instituciones",
  LOCAL_AUDITORIA: "ecdulearn_db_auditoria_admin",
};

// Perfil del docente de prueba cuando el servidor no responde
export const DEMO_DOCENTE_USER: DbUsuarioInstitucional = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  institucion_id: "11111111-1111-4111-8111-111111111111",
  nombre_completo: "Docente Demo PUCE",
  email_institucional: "docente@puce.edu.ec",
  rol: "DOCENTE",
  asignatura_principal_id: 1, // Matemáticas
  activo: true,
};

// ==============================================================================
// 4. CONTROLADOR DE AUTENTICACIÓN Y ROLES (usuarios_institucionales)
// ==============================================================================

// Si el servidor no está disponible, la cuenta de prueba trabaja con datos de este dispositivo
// (sin sesión de Supabase, RLS bloquea la base). Con conexión entra como una cuenta real más.
const DEMO_ACCOUNTS: Record<string, { password: string; user: TeacherUser }> = {
  "docente@puce.edu.ec": {
    password: "demo123",
    user: {
      id: DEMO_DOCENTE_USER.id,
      name: DEMO_DOCENTE_USER.nombre_completo,
      email: "docente@puce.edu.ec",
      institution: "Unidad Educativa Demo ECduLearn",
      role: "docente",
      isDemo: true,
    },
  },
};

type LoginResult = { success: boolean; user: TeacherUser | null; message: string };

function saveCurrentUser(user: TeacherUser): void {
  try {
    localStorage.setItem(STORAGE_KEYS.USER_SESSION, JSON.stringify(user));
    localStorage.removeItem(STORAGE_KEYS.LEGACY_JWT_TOKEN);
  } catch {
    // Sin almacenamiento la sesión dura lo que la pestaña.
  }
}

function clearCurrentUser(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.USER_SESSION);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_JWT_TOKEN);
  } catch {
    // Nada que limpiar.
  }
}

function demoLogin(email: string): LoginResult {
  const user = DEMO_ACCOUNTS[email].user;
  saveCurrentUser(user);
  return { success: true, user, message: "No pudimos conectar con el servidor: tus cambios se guardarán en este dispositivo." };
}

function mapRol(rol: string): TeacherUser["role"] {
  if (rol === "ADMIN") return "admin";
  if (rol === "COORDINADOR_RECTOR") return "coordinador";
  return "docente";
}

// El perfil solo es visible si el colegio pre-registró el correo y la institución está activa (RLS).
async function fetchTeacherProfile(client: SupabaseClient, authUserId: string): Promise<TeacherUser | null> {
  const { data, error } = await client
    .from("usuarios_institucionales")
    .select("id, nombre_completo, email_institucional, rol, instituciones(nombre)")
    .eq("auth_user_id", authUserId)
    .eq("activo", true)
    .maybeSingle();

  if (error || !data) {
    console.warn(
      error
        ? `[auth] Error al leer el perfil docente (${error.code}): ${error.message}`
        : "[auth] Sin perfil docente visible: falta vincular auth_user_id, el usuario está inactivo o la institución está suspendida."
    );
    return null;
  }
  const institucion = Array.isArray(data.instituciones) ? data.instituciones[0] : data.instituciones;
  return {
    id: data.id,
    name: data.nombre_completo,
    email: data.email_institucional,
    institution: (institucion as { nombre?: string } | null)?.nombre || "Institución educativa",
    role: mapRol(data.rol),
  };
}

// Errores de api/usuarios en lenguaje del usuario
const MENSAJES_API_USUARIOS: Record<string, string> = {
  servicio_no_configurado: "Falta configurar la clave de servicio de Supabase en el servidor (SUPABASE_SERVICE_ROLE_KEY).",
  requiere_admin: "Acceso denegado: se requiere perfil de Administrador.",
  usuario_inactivo: "Primero activa al usuario para poder darle acceso.",
  usuario_no_encontrado: "No encontramos a ese usuario.",
  sin_sesion: "Tu sesión venció. Vuelve a iniciar sesión.",
  sesion_invalida: "Tu sesión venció. Vuelve a iniciar sesión.",
  clave_debil: "La contraseña debe tener al menos 8 caracteres, con letras y números.",
  misma_clave: "Usa una contraseña distinta de la temporal.",
  clave_vencida: "Tu contraseña temporal venció. Pide una nueva a la administración de tu colegio.",
  acuerdo_pendiente: "Antes debes aceptar el acuerdo. Cierra sesión y vuelve a entrar.",
  acuerdo_desactualizado: "El acuerdo cambió. Recarga la página para leer la versión vigente.",
  clave_incorrecta: "La contraseña no es correcta.",
  demasiados_intentos: "Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo.",
  solo_docentes: "Solo los docentes pueden eliminar su cuenta desde aquí.",
  cuenta_demo: "La cuenta de demostración no se puede eliminar.",
  migracion_pendiente: "Falta aplicar en la base de datos la migración de eliminación de cuentas.",
  estado_incierto: "No pudimos confirmar si la cuenta se eliminó. Cierra sesión e intenta entrar para comprobarlo.",
  sin_cambio_pendiente: "Tu contraseña ya estaba configurada.",
  rate_limited: "Hiciste muchos intentos seguidos. Espera un minuto y vuelve a intentarlo.",
  sin_conexion: "No pudimos conectar con el servidor. Revisa tu internet y vuelve a intentarlo.",
};

function mensajeApiUsuarios(codigo: string): string {
  return MENSAJES_API_USUARIOS[codigo] ?? "No pudimos completar la acción. Vuelve a intentarlo.";
}

async function llamarApiUsuarios<T>(cuerpo: Record<string, unknown>): Promise<{ data: T } | { error: string }> {
  const client = getSupabaseClient();
  const { data } = client ? await client.auth.getSession() : { data: { session: null } };
  const token = data.session?.access_token;
  if (!token) return { error: "sin_sesion" };
  try {
    const res = await fetch("/api/usuarios", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(15_000),
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) return { error: String(payload?.error ?? `http_${res.status}`) };
    return { data: payload as T };
  } catch {
    return { error: "sin_conexion" };
  }
}

export type EstadoAcceso = "activo" | "pendiente" | "vencida" | "sin_acceso";

// Uso de la plataforma (api/usuarios, acción «uso»): cifras agregadas, sin datos personales
export interface UsoPlataforma {
  generadoEn: string;
  docentes: { total: number; hoy: number; semana: number; mes: number; pendientes: number };
  estudiantes: { ahora: number; hoy: number; semana: number; mes: number };
  ultimos30: { ejercicios: number; mensajesTutor: number; copiasBloqueadas: number; pistas: number; retosResueltos: number };
  aulasActivas: number;
  serie: { fecha: string; sesiones: number; ejercicios: number; mensajesTutor: number }[];
  colegios: { id: string; nombre: string; docentes: number; docentesActivos: number; sesiones: number; ejercicios: number }[];
}

export interface ClaveTemporal {
  clave: string;
  expira: string;
}

export const authController = {
  /**
   * Inicia sesión con Supabase Auth (correo + contraseña); el rol sale del perfil en la base.
   * Sin Supabase o sin red, solo se admiten las cuentas demo públicas, marcadas como tales en la UI.
   */
  async loginDocente(email: string, password: string): Promise<LoginResult> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { success: false, user: null, message: "Escribe tu correo institucional y tu contraseña." };
    }
    const isDemoCredentials = DEMO_ACCOUNTS[cleanEmail]?.password === password;

    const client = getSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client.auth.signInWithPassword({ email: cleanEmail, password });

        if (!error && data.user) {
          const meta = data.user.app_metadata ?? {};
          if (meta.debe_cambiar_clave && Date.parse(String(meta.clave_temporal_expira)) < Date.now()) {
            await client.auth.signOut();
            return {
              success: false,
              user: null,
              message: "Tu contraseña temporal venció. Pide una nueva a la administración de tu colegio.",
            };
          }
          const profile = await fetchTeacherProfile(client, data.user.id);
          if (!profile) {
            await client.auth.signOut();
            return {
              success: false,
              user: null,
              message: "Tu cuenta existe, pero tu institución aún no la ha habilitado. Contacta con la coordinación de tu colegio.",
            };
          }
          const usuario: TeacherUser = { ...profile, debeCambiarClave: Boolean(meta.debe_cambiar_clave) };
          usuario.debeAceptarAcuerdo =
            usuario.debeCambiarClave && usuario.role === "docente" && meta.acuerdo_version !== VERSION_ACUERDO_DOCENTE;
          saveCurrentUser(usuario);
          return { success: true, user: usuario, message: `Te damos la bienvenida, ${profile.name}.` };
        }

        if (error && !isAuthRetryableFetchError(error)) {
          // Las cuentas demo siguen funcionando aunque no existan en Supabase Auth.
          if (isDemoCredentials) {
            console.info(
              `[auth] Modo demo: ${new URL(getSupabaseConfig().url).host} rechazó las credenciales demo (${error.code ?? error.status}).`
            );
            return demoLogin(cleanEmail);
          }
          if (error.code === "email_not_confirmed") {
            return { success: false, user: null, message: "Confirma tu correo institucional con el enlace que te enviamos y vuelve a intentarlo." };
          }
          return { success: false, user: null, message: "Correo o contraseña incorrectos." };
        }
      } catch {
        // Fallo de red: se evalúan las cuentas demo más abajo.
      }
    }

    if (isDemoCredentials) return demoLogin(cleanEmail);
    let message = "La base de datos no está configurada: solo están disponibles las cuentas demo.";
    if (client) message = "No pudimos conectar con el servidor. Revisa tu internet y vuelve a intentarlo.";
    else if (DEMO_ACCOUNTS[cleanEmail]) message = "Correo o contraseña incorrectos.";
    return { success: false, user: null, message };
  },

  getCurrentUser(): TeacherUser | null {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.USER_SESSION);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  },

  /** Devuelve el usuario solo si su sesión de Supabase sigue vigente (o si es una cuenta demo). */
  async restoreSession(): Promise<TeacherUser | null> {
    const cached = this.getCurrentUser();
    if (!cached || cached.isDemo) return cached;

    const client = getSupabaseClient();
    const { data } = client ? await client.auth.getSession() : { data: { session: null } };
    if (!data.session) {
      clearCurrentUser();
      return null;
    }
    const debeCambiarClave = Boolean(data.session.user.app_metadata?.debe_cambiar_clave);
    if (debeCambiarClave !== Boolean(cached.debeCambiarClave)) {
      const actualizado = { ...cached, debeCambiarClave };
      saveCurrentUser(actualizado);
      return actualizado;
    }
    return cached;
  },

  /** Primer ingreso del docente: registra en su cuenta la versión aceptada y la respuesta opcional. */
  async aceptarAcuerdoDocente(estudios: boolean): Promise<{ success: boolean; message: string }> {
    const res = await llamarApiUsuarios<{ ok: boolean }>({ accion: "aceptar-acuerdo", version: VERSION_ACUERDO_DOCENTE, estudios });
    if ("error" in res) return { success: false, message: mensajeApiUsuarios(res.error) };
    const cached = this.getCurrentUser();
    if (cached) saveCurrentUser({ ...cached, debeAceptarAcuerdo: false });
    return { success: true, message: "Acuerdo aceptado." };
  },

  /**
   * Primer ingreso: cambia la contraseña temporal por la del usuario. Lo hace el servidor
   * (api/usuarios) para que la marca de primer ingreso solo se quite si la contraseña cambió.
   */
  async cambiarClaveTemporal(nueva: string): Promise<{ success: boolean; sinSesion?: boolean; message: string }> {
    const res = await llamarApiUsuarios<{ ok: boolean }>({ accion: "cambiar-clave", nueva });
    if ("error" in res) return { success: false, message: mensajeApiUsuarios(res.error) };
    // Al cambiar la contraseña Supabase revoca las sesiones abiertas: renovar el token fallaría,
    // así que se abre una sesión nueva con la contraseña recién creada
    const cached = this.getCurrentUser();
    const client = getSupabaseClient();
    const acceso =
      client && cached
        ? await client.auth.signInWithPassword({ email: cached.email, password: nueva }).catch(() => null)
        : null;
    if (!acceso || acceso.error) {
      clearCurrentUser();
      return { success: true, sinSesion: true, message: "Tu contraseña quedó guardada. Inicia sesión con ella." };
    }
    if (cached) saveCurrentUser({ ...cached, debeCambiarClave: false });
    return { success: true, message: "Listo, tu contraseña quedó guardada." };
  },

  /** Cambia la contraseña de la sesión abierta por el enlace de recuperación de Supabase Auth. */
  async actualizarClave(nueva: string): Promise<{ success: boolean; message: string }> {
    const client = getSupabaseClient();
    if (!client) return { success: false, message: "La base de datos no está configurada." };
    const { data } = await client.auth.getSession();
    if (!data.session) {
      return { success: false, message: "El enlace ya no es válido. Pide uno nuevo a la administración de tu colegio." };
    }
    const { error } = await client.auth.updateUser({ password: nueva });
    if (error) {
      console.warn(`[auth] No se pudo actualizar la contraseña (${error.code}): ${error.message}`);
      return {
        success: false,
        message: error.code === "weak_password" ? "Esa contraseña es muy débil. Usa al menos 8 caracteres." : "No pudimos guardar la contraseña. Vuelve a intentarlo.",
      };
    }
    await client.auth.signOut();
    return { success: true, message: "Listo, tu contraseña quedó guardada. Ya puedes iniciar sesión." };
  },

  /**
   * El docente elimina su propia cuenta. El servidor comprueba la contraseña y borra todo en una
   * transacción; después se limpia este navegador y se recarga para vaciar también la memoria.
   */
  async eliminarCuentaDocente(clave: string): Promise<{ success: boolean; message: string }> {
    const res = await llamarApiUsuarios<{ ok: boolean }>({ accion: "eliminar-cuenta", clave, confirmacion: "ELIMINAR" });
    if ("error" in res) {
      // Sin respuesta no se sabe si el borrado llegó a completarse
      return { success: false, message: mensajeApiUsuarios(res.error === "sin_conexion" ? "estado_incierto" : res.error) };
    }
    try {
      await getSupabaseClient()?.auth.signOut({ scope: "local" });
    } catch {
      // La sesión ya no existe en el servidor.
    }
    clearCurrentUser();
    try {
      for (const k of [
        STORAGE_KEYS.LOCAL_EJERCICIOS,
        STORAGE_KEYS.LOCAL_PLANIFICACIONES,
        STORAGE_KEYS.LOCAL_AULAS,
        STORAGE_KEYS.LOCAL_SESIONES,
        STORAGE_KEYS.LOCAL_INTENTOS,
        ACTIVE_EXERCISE_KEY,
        BORRADOR_PLAN_KEY,
        EJERCICIO_PARA_PLAN_KEY,
        "ecdulearn_chat_docente",
        "ecdulearm_active_pin",
      ]) {
        localStorage.removeItem(k);
      }
      sessionStorage.setItem(AVISO_CUENTA_ELIMINADA, "1");
    } catch {
      // Sin almacenamiento no hay nada que limpiar.
    }
    window.location.replace(getPathForView("landing"));
    return { success: true, message: "Tu cuenta se eliminó." };
  },

  async logoutDocente(): Promise<void> {
    clearCurrentUser();
    const client = getSupabaseClient();
    if (!client) return;
    try {
      await client.auth.signOut();
    } catch {
      // Sin red el token se borra igualmente en local.
    }
  },
};

/**
 * Validador de formato UUID v4
 */
export function isValidUuid(val?: string | null): boolean {
  if (!val || typeof val !== "string") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val.trim());
}

// ==============================================================================
// 5. CONTROLADOR CRUD DE EJERCICIOS PISA (ejercicios_pisa)
// ==============================================================================

// Las escrituras de contenido docente solo van a la base con una sesión real: la cuenta demo
// trabaja en este navegador y no depende de que RLS rechace la escritura
function clienteDocente(): SupabaseClient | null {
  const client = getSupabaseClient();
  const user = authController.getCurrentUser();
  return client && user && !user.isDemo && isValidUuid(user.id) ? client : null;
}

const ACTIVE_EXERCISE_KEY = "ecdulearm_active_exercise";

/**
 * Primera etiqueta libre a partir de la deseada: Versión B → C → D…; Iteración 2 → 3 → 4…
 */
function etiquetaLibre(deseada: string, usadas: string[]): string {
  if (!usadas.includes(deseada)) return deseada;
  const letra = /^Versión ([A-Z])$/.exec(deseada)?.[1];
  if (letra) {
    for (let c = letra.charCodeAt(0) + 1; c <= 90; c++) {
      const candidata = `Versión ${String.fromCharCode(c)}`;
      if (!usadas.includes(candidata)) return candidata;
    }
  }
  const numeros = usadas.map((u) => Number(/^Iteración (\d+)$/.exec(u)?.[1] ?? 1));
  return `Iteración ${Math.min(999, Math.max(1, ...numeros) + 1)}`;
}

const RESPUESTAS_PENDIENTES = ["Revisa la solución paso a paso.", "Solución pendiente: complétala antes de publicar el ejercicio."];

// Fila de ejercicios_pisa (snake_case) → Exercise (camelCase) que usan las vistas
function filaAEjercicio(fila: Record<string, unknown>): Exercise {
  const texto = (valor: unknown) => (typeof valor === "string" ? valor : "");
  const opcional = (valor: unknown) => {
    const t = texto(valor).trim();
    return t && !RESPUESTAS_PENDIENTES.includes(t) ? t : undefined;
  };
  const preguntas = texto(fila.pregunta_razonamiento)
    .split("\n")
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    id: texto(fila.id),
    topic: texto(fila.tema_curricular),
    context: texto(fila.contexto_pisa),
    level: texto(fila.curso_bgu) || "2do BGU",
    difficulty: texto(fila.nivel_dificultad) || "Intermedia",
    questions: preguntas.length,
    version: 1,
    situation: texto(fila.enunciado_contexto),
    questionList: preguntas,
    solucionDocente: opcional(fila.solucion_paso_a_paso_docente),
    respuestaCorrecta: opcional(fila.respuesta_correcta),
    pistasSocraticas: Array.isArray(fila.pistas_socraticas_base) ? fila.pistas_socraticas_base.map(String) : [],
  };
}

export const ejerciciosController = {
  /** Últimos ejercicios del docente que inició sesión (los de este dispositivo si no hay conexión). */
  async getMisEjercicios(limite = 8): Promise<{ ejercicio: Exercise; creadoEn: string | null }[]> {
    const client = clienteDocente();
    const user = authController.getCurrentUser();
    if (client && user) {
      const { data, error } = await client
        .from("ejercicios_pisa")
        .select(
          "id, tema_curricular, contexto_pisa, curso_bgu, nivel_dificultad, enunciado_contexto, pregunta_razonamiento, respuesta_correcta, solucion_paso_a_paso_docente, pistas_socraticas_base, created_at"
        )
        .eq("docente_creador_id", user.id)
        .eq("etiqueta_version", "Original")
        .order("created_at", { ascending: false })
        .limit(limite);
      if (!error && data) {
        return data.map((fila) => ({ ejercicio: filaAEjercicio(fila), creadoEn: String(fila.created_at ?? "") || null }));
      }
      if (error) console.warn(`[dbService] No se pudieron leer los ejercicios (${error.code}): ${error.message}`);
    }
    try {
      const semillas = new Set(SEED_EJERCICIOS_PISA.map((e) => e.id));
      const lista: FullPisaExercise[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_EJERCICIOS) || "[]");
      return lista
        .filter((e) => !semillas.has(e.id))
        .slice(0, limite)
        .map((e) => ({
          ejercicio: {
            id: e.id,
            topic: e.topic,
            context: e.context,
            level: e.level,
            difficulty: e.difficulty,
            questions: e.questions,
            version: e.version,
            situation: e.situation,
            questionList: e.questionList,
            solucionDocente: e.solucionDocente,
            respuestaCorrecta: e.respuestaCorrecta,
            pistasSocraticas: e.pistasSocraticas,
          },
          creadoEn: null,
        }));
    } catch {
      return [];
    }
  },

  /**
   * Guarda el ejercicio y lo deja como activo del docente, con el UUID real si la base lo aceptó,
   * para que las versiones y la publicación en un aula apunten al registro correcto.
   */
  async guardarComoActivo(
    ejercicio: Exercise,
    opciones: { ejercicioPadreId?: string; etiquetaVersion?: string; tiempoCreacionSegundos?: number; activo?: boolean } = {}
  ): Promise<Exercise> {
    // activo: false guarda sin tocar el ejercicio activo (lotes en paralelo, que si no se pisarían)
    const { activo: marcarActivo = true, ...datos } = opciones;
    const guardado = await this.createEjercicio({ ...ejercicio, ...datos });
    // Sin servidor también se usa el id de la copia local, para poder encontrarla al descartar
    const activo: Exercise = { ...ejercicio, id: guardado.data.id };
    if (marcarActivo) this.guardarActivoLocal(activo);
    return activo;
  },

  /** Olvida el ejercicio activo (el docente empezó un chat nuevo). */
  limpiarActivo(): void {
    try {
      localStorage.removeItem(ACTIVE_EXERCISE_KEY);
    } catch {
      // Nada que borrar sin almacenamiento.
    }
  },

  /**
   * Borra un ejercicio descartado junto con todo lo que cuelga de él (versiones B/C e iteraciones de
   * los atajos, que se encadenan por ejercicio_padre_id). Se borra en una sola sentencia: si alguno
   * está en un aula, una planificación o tiene intentos (ON DELETE RESTRICT), no se borra ninguno.
   */
  async descartarConVersiones(
    raizId: string,
    conocidos: string[] = []
  ): Promise<{ ok: boolean; motivo?: "en_uso" | "error" }> {
    const client = clienteDocente();
    // conocidos: versiones que el chat ya tiene (también las de este dispositivo, sin UUID)
    const locales = [...new Set([raizId, ...conocidos].filter(Boolean))];
    const ids = locales.filter((id) => isValidUuid(id));

    if (client && isValidUuid(raizId)) {
      try {
        let nivel = [raizId];
        // Tope de seguridad: nadie encadena 50 iteraciones sobre un mismo ejercicio
        for (let vuelta = 0; vuelta < 50 && nivel.length; vuelta++) {
          const { data, error } = await client.from("ejercicios_pisa").select("id").in("ejercicio_padre_id", nivel);
          if (error) throw error;
          nivel = (data ?? []).map((fila) => String(fila.id)).filter((id) => !ids.includes(id));
          ids.push(...nivel);
        }
        const { error } = await client.from("ejercicios_pisa").delete().in("id", ids);
        if (error) {
          if (error.code === "23503") return { ok: false, motivo: "en_uso" };
          console.warn(`[dbService] No se pudo descartar el ejercicio (${error.code}): ${error.message}`);
          return { ok: false, motivo: "error" };
        }
      } catch (err) {
        console.warn("[dbService] Fallo al descartar el ejercicio:", (err as Error).message);
        return { ok: false, motivo: "error" };
      }
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_EJERCICIOS);
      if (raw) {
        const lista: FullPisaExercise[] = JSON.parse(raw);
        const borrar = new Set([...locales, ...ids]);
        localStorage.setItem(STORAGE_KEYS.LOCAL_EJERCICIOS, JSON.stringify(lista.filter((e) => !borrar.has(e.id))));
      }
    } catch {
      // Sin almacenamiento no hay copia local que limpiar.
    }
    return { ok: true };
  },

  /** Guarda el ejercicio activo solo en este navegador (ediciones manuales aún sin enviar a la base). */
  guardarActivoLocal(ejercicio: Exercise): void {
    try {
      localStorage.setItem(ACTIVE_EXERCISE_KEY, JSON.stringify(ejercicio));
    } catch {
      // Sin almacenamiento la edición vive solo en memoria.
    }
  },

  getEjercicioActivo(): Exercise | null {
    try {
      const raw = localStorage.getItem(ACTIVE_EXERCISE_KEY);
      return raw ? (JSON.parse(raw) as Exercise) : null;
    } catch {
      return null;
    }
  },

  /**
   * Guarda un nuevo ejercicio contextualizado generado con IA o manual.
   */
  async createEjercicio(
    ejercicio: Partial<Exercise> & {
      solucionDocente?: string;
      pistasSocraticas?: string[];
      tiempoCreacionSegundos?: number;
      ejercicioPadreId?: string | null;
      etiquetaVersion?: string;
    }
  ): Promise<{ success: boolean; data: FullPisaExercise; isOffline: boolean }> {
    const id = isValidUuid(ejercicio.id) ? (ejercicio.id as string) : `ex-${Date.now()}`;
    const user = authController.getCurrentUser();
    const docenteId = isValidUuid(user?.id) ? (user!.id) : DEMO_DOCENTE_USER.id;

    // Normalizar etiqueta de versión según el constraint de base de datos:
    // ck_ejercicios_etiqueta: '^(Original|Iteración [0-9]{1,3}|Versión [A-Z])$'
    let etiqueta = ejercicio.etiquetaVersion;
    if (!etiqueta || !/^(Original|Iteración [0-9]{1,3}|Versión [A-Z])$/.test(etiqueta)) {
      if (!ejercicio.version || ejercicio.version === 1) {
        etiqueta = "Original";
      } else if (ejercicio.version === 2) {
        etiqueta = "Versión A";
      } else if (ejercicio.version === 3) {
        etiqueta = "Versión B";
      } else if (ejercicio.version === 4) {
        etiqueta = "Versión C";
      } else {
        etiqueta = `Iteración ${Math.min(999, ejercicio.version)}`;
      }
    }

    const record: FullPisaExercise = {
      id,
      topic: sanitizeInput(ejercicio.topic || "Razonamiento Lógico Cuantitativo"),
      context: sanitizeInput(ejercicio.context || "Situación Real"),
      level: ejercicio.level || "2do BGU",
      difficulty: (ejercicio.difficulty as any) || "Intermedia",
      questions: ejercicio.questions || (ejercicio.questionList?.length || 3),
      version: ejercicio.version || 1,
      situation: sanitizeInput(ejercicio.situation || ""),
      questionList: ejercicio.questionList || [
        "1. Identifica las variables principales del texto.",
        "2. Plantea el modelo matemático correspondiente.",
        "3. Justifica la solución en el contexto del problema.",
      ],
      rubric: sanitizeInput(ejercicio.rubric || "Estándar PISA Nivel 4"),
      teacherSolution: {
        steps: [
          {
            stepNumber: 1,
            title: "Resolución analítica oficial para el docente",
            explanation: ejercicio.solucionDocente || "Modelado algebraico y resolución guiada.",
            mathResult: "Verificación de razonamiento.",
          },
        ],
        finalAnswer: "Consultar procedimiento paso a paso.",
        pedagogicalNotes: "Procedimiento oficial exclusivo del docente.",
      },
      socraticHints: {
        level1: ejercicio.pistasSocraticas?.[0] || "¿Qué datos conocidos identificas en el enunciado?",
        level2: ejercicio.pistasSocraticas?.[1] || "¿Qué relación o fórmula vincula las variables?",
        level3: ejercicio.pistasSocraticas?.[2] || "Plantea la ecuación antes de operar numéricamente.",
      },
      solucionDocente: ejercicio.solucionDocente,
      respuestaCorrecta: ejercicio.respuestaCorrecta,
      pistasSocraticas: ejercicio.pistasSocraticas,
    };

    // Intentar persistir en Supabase en la tabla 'ejercicios_pisa'
    const client = clienteDocente();
    let savedInDb = false;

    if (client) {
      try {
        // uq_ejercicios_version: un mismo padre no puede repetir etiqueta
        if (isValidUuid(ejercicio.ejercicioPadreId)) {
          const { data: hermanos } = await client
            .from("ejercicios_pisa")
            .select("etiqueta_version")
            .eq("ejercicio_padre_id", ejercicio.ejercicioPadreId as string);
          etiqueta = etiquetaLibre(etiqueta, (hermanos ?? []).map((h) => String(h.etiqueta_version)));
        }

        const payload: any = {
          docente_creador_id: docenteId,
          ejercicio_padre_id: isValidUuid(ejercicio.ejercicioPadreId) ? ejercicio.ejercicioPadreId : null,
          etiqueta_version: etiqueta,
          curso_bgu: record.level,
          asignatura_id: 1, // 1 = Matemáticas
          tema_curricular: record.topic,
          contexto_pisa: record.context,
          nivel_dificultad: record.difficulty,
          nivel_pisa: 4,
          enunciado_contexto: record.situation,
          pregunta_razonamiento: record.questionList.join("\n"),
          respuesta_correcta: ejercicio.respuestaCorrecta || "Revisa la solución paso a paso.",
          solucion_paso_a_paso_docente:
            ejercicio.solucionDocente || "Solución pendiente: complétala antes de publicar el ejercicio.",
          pistas_socraticas_base: ejercicio.pistasSocraticas || [
            record.socraticHints.level1,
            record.socraticHints.level2,
            record.socraticHints.level3,
          ],
          es_publico: false,
          generado_por_ia: true,
          tiempo_creacion_segundos: Math.max(1, ejercicio.tiempoCreacionSegundos || 8),
        };

        if (isValidUuid(id)) {
          payload.id = id;
          const { data, error } = await client.from("ejercicios_pisa").upsert(payload).select().single();
          if (!error && data) {
            record.id = data.id;
            savedInDb = true;
          } else if (error) {
            console.warn(`[dbService] ejercicios_pisa rechazó el guardado (${error.code}): ${error.message}`);
          }
        } else {
          // Dejar que PostgreSQL gen_random_uuid() asigne el UUID
          const { data, error } = await client.from("ejercicios_pisa").insert(payload).select().single();
          if (!error && data) {
            record.id = data.id;
            savedInDb = true;
          } else if (error) {
            console.warn(`[dbService] ejercicios_pisa rechazó el guardado (${error.code}): ${error.message}`);
          }
        }
      } catch (err) {
        console.warn("[dbService] Fallo al guardar en ejercicios_pisa de Supabase:", err);
      }
    }

    // Persistencia en caché local
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_EJERCICIOS);
        const list: FullPisaExercise[] = raw ? JSON.parse(raw) : [...SEED_EJERCICIOS_PISA];
        const existingIdx = list.findIndex((e) => e.id === record.id || e.id === id);
        if (existingIdx >= 0) {
          list[existingIdx] = record;
        } else {
          list.unshift(record);
        }
        localStorage.setItem(STORAGE_KEYS.LOCAL_EJERCICIOS, JSON.stringify(list));
      } catch {
        // Fallback no bloqueante
      }
    }

    return {
      success: true,
      data: record,
      isOffline: !savedInDb,
    };
  },

  /**
   * Actualiza un ejercicio PISA existente (Chips de iteración rápida o edición a mano).
   */
  async updateEjercicio(
    id: string,
    cambios: Partial<Exercise>
  ): Promise<{ success: boolean; data: FullPisaExercise | null; isOffline: boolean }> {
    const list = await this.getEjercicios();
    const existing = list.find((e) => e.id === id);
    if (!existing) {
      return { success: false, data: null, isOffline: true };
    }

    const updated: FullPisaExercise = {
      ...existing,
      topic: cambios.topic || existing.topic,
      difficulty: (cambios.difficulty as any) || existing.difficulty,
      situation: cambios.situation || existing.situation,
      context: cambios.context || existing.context,
      level: cambios.level || existing.level,
      version: (existing.version || 1) + 1,
      questionList: cambios.questionList || existing.questionList,
    };

    let savedInDb = false;
    const client = clienteDocente();
    if (client && isValidUuid(id)) {
      try {
        const { error } = await client
          .from("ejercicios_pisa")
          .update({
            tema_curricular: updated.topic,
            nivel_dificultad: updated.difficulty,
            enunciado_contexto: updated.situation,
            pregunta_razonamiento: updated.questionList.join("\n"),
            contexto_pisa: updated.context,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id);
        if (!error) savedInDb = true;
      } catch (err) {
        console.warn("[dbService] Error actualizando en Supabase:", err);
      }
    }

    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_EJERCICIOS);
        const storedList: FullPisaExercise[] = raw ? JSON.parse(raw) : [...list];
        const idx = storedList.findIndex((e) => e.id === id);
        if (idx >= 0) {
          storedList[idx] = updated;
          localStorage.setItem(STORAGE_KEYS.LOCAL_EJERCICIOS, JSON.stringify(storedList));
        }
      } catch {}
    }

    return { success: true, data: updated, isOffline: !savedInDb };
  },

  /**
   * Elimina o archiva un ejercicio creado.
   */
  async deleteEjercicio(id: string): Promise<boolean> {
    const client = clienteDocente();
    if (client && isValidUuid(id)) {
      try {
        await client.from("ejercicios_pisa").delete().eq("id", id);
      } catch {}
    }
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_EJERCICIOS);
        if (raw) {
          const list: FullPisaExercise[] = JSON.parse(raw);
          const filtered = list.filter((e) => e.id !== id);
          localStorage.setItem(STORAGE_KEYS.LOCAL_EJERCICIOS, JSON.stringify(filtered));
        }
      } catch {}
    }
    return true;
  },

  /**
   * Carga el historial de ejercicios del docente y el banco base ministerial.
   */
  async getEjercicios(): Promise<FullPisaExercise[]> {
    const client = getSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client
          .from("ejercicios_pisa")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(25);

        if (data && !error && data.length > 0) {
          return data.map((d: any) => ({
            id: d.id,
            topic: d.tema_curricular,
            context: d.contexto_pisa,
            level: d.curso_bgu,
            difficulty: d.nivel_dificultad,
            questions: 3,
            version: d.etiqueta_version === "Original" ? 1 : 2,
            situation: d.enunciado_contexto,
            questionList: d.pregunta_razonamiento ? d.pregunta_razonamiento.split("\n").filter(Boolean) : [],
            rubric: `Estándar PISA Nivel ${d.nivel_pisa || 4}`,
            teacherSolution: {
              steps: [
                {
                  stepNumber: 1,
                  title: "Solución Docente",
                  explanation: d.solucion_paso_a_paso_docente || "",
                  mathResult: d.respuesta_correcta || "",
                },
              ],
              finalAnswer: d.respuesta_correcta || "",
              pedagogicalNotes: "Procedimiento oficial.",
            },
            socraticHints: {
              level1: d.pistas_socraticas_base?.[0] || "¿Qué variables reconoces?",
              level2: d.pistas_socraticas_base?.[1] || "¿Qué ecuación se puede plantear?",
              level3: d.pistas_socraticas_base?.[2] || "Despeja paso a paso.",
            },
          }));
        }
      } catch (err) {
        console.warn("[dbService] Usando banco de datos local:", err);
      }
    }

    // Fallback a almacenamiento local o semillas
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_EJERCICIOS);
        if (raw) return JSON.parse(raw);
      } catch {}
    }

    return SEED_EJERCICIOS_PISA;
  },
};

// ==============================================================================
// 6. CONTROLADOR DE PLANIFICACIONES ERCA (planificaciones_erca)
// ==============================================================================

export interface BorradorPlanificacion {
  planId?: string;
  duracion: string;
  objetivo: string;
  curso: "1ro BGU" | "2do BGU" | "3ro BGU";
  destreza: string;
  fases: { key: string; label: string; time: string; title: string; body: string }[];
  ejercicio: Exercise | null;
  notas?: string;
}

const BORRADOR_PLAN_KEY = "ecdulearn_borrador_planificacion";
const EJERCICIO_PARA_PLAN_KEY = "ecdulearn_ejercicio_para_plan";

export const planificacionesController = {
  /** Borrador del planificador: sobrevive a salir de la vista y a recargar la página. */
  getBorrador(): BorradorPlanificacion | null {
    try {
      const raw = localStorage.getItem(BORRADOR_PLAN_KEY);
      return raw ? (JSON.parse(raw) as BorradorPlanificacion) : null;
    } catch {
      return null;
    }
  },

  /** El asistente deja aquí el ejercicio que el docente quiere llevar a la fase de Aplicación. */
  prepararEjercicioParaPlan(ejercicio: Exercise): void {
    try {
      localStorage.setItem(EJERCICIO_PARA_PLAN_KEY, JSON.stringify(ejercicio));
    } catch {
      // Sin almacenamiento el planificador abre con su borrador anterior.
    }
  },

  /** Lee el ejercicio pendiente sin borrarlo; el planificador lo descarta con descartarEjercicioParaPlan. */
  leerEjercicioParaPlan(): Exercise | null {
    try {
      const raw = localStorage.getItem(EJERCICIO_PARA_PLAN_KEY);
      return raw ? (JSON.parse(raw) as Exercise) : null;
    } catch {
      return null;
    }
  },

  descartarEjercicioParaPlan(): void {
    try {
      localStorage.removeItem(EJERCICIO_PARA_PLAN_KEY);
    } catch {
      // Nada que borrar.
    }
  },

  guardarBorrador(borrador: BorradorPlanificacion): void {
    try {
      localStorage.setItem(BORRADOR_PLAN_KEY, JSON.stringify(borrador));
    } catch {
      // Sin almacenamiento el borrador vive solo mientras la vista está abierta.
    }
  },

  /**
   * Guarda una guía de clase bajo las 4 fases ERCA en la base de datos.
   * Vincula automáticamente el ejercicio PISA en la fase de Aplicación si se especifica.
   */
  async savePlanificacion(plan: {
    id?: string;
    titulo: string;
    curso: "1ro BGU" | "2do BGU" | "3ro BGU";
    destreza: string;
    duracionMinutos?: number;
    experiencia: string;
    reflexion: string;
    conceptualizacion: string;
    aplicacion: string;
    ejercicioPisaId?: string;
  }): Promise<{ success: boolean; id: string; isOffline: boolean }> {
    let finalId = isValidUuid(plan.id) ? (plan.id as string) : `plan-${Date.now()}`;
    const user = authController.getCurrentUser();
    const docenteId = isValidUuid(user?.id) ? (user!.id) : DEMO_DOCENTE_USER.id;

    const client = clienteDocente();
    let savedInDb = false;

    if (client) {
      try {
        const payload: any = {
          docente_id: docenteId,
          titulo_guia: sanitizeInput(plan.titulo || "Planificación Microcurricular ERCA"),
          curso_bgu: plan.curso || "2do BGU",
          asignatura_id: 1, // Matemáticas
          destreza_dcd: sanitizeInput(plan.destreza || "M.5.2.3 Resolver problemas en contextos reales."),
          duracion_minutos: plan.duracionMinutos || 45,
          fase_experiencia: sanitizeInput(plan.experiencia || "Contacto con el entorno y vivencia directa."),
          fase_reflexion: sanitizeInput(plan.reflexion || "Preguntas socráticas desafiantes."),
          fase_conceptualizacion: sanitizeInput(plan.conceptualizacion || "Formalización de modelos matemáticos."),
          fase_aplicacion_texto: sanitizeInput(plan.aplicacion || "Resolución del reto PISA contextualizado."),
        };

        if (isValidUuid(finalId)) {
          payload.id = finalId;
          const { data, error } = await client.from("planificaciones_erca").upsert(payload).select().single();
          if (!error && data) {
            finalId = data.id;
            savedInDb = true;
          }
        } else {
          const { data, error } = await client.from("planificaciones_erca").insert(payload).select().single();
          if (!error && data) {
            finalId = data.id;
            savedInDb = true;
          }
        }

        // Vincular ejercicio en planificacion_ejercicios si hay ID válido
        if (savedInDb && isValidUuid(plan.ejercicioPisaId)) {
          await client.from("planificacion_ejercicios").upsert({
            planificacion_id: finalId,
            ejercicio_id: plan.ejercicioPisaId,
            orden: 1,
          }, { onConflict: "planificacion_id,ejercicio_id" });
        }
      } catch (err) {
        console.warn("[dbService] Fallo al guardar planificación ERCA:", err);
      }
    }

    // Caché local
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_PLANIFICACIONES);
        const list = raw ? JSON.parse(raw) : [];
        list.unshift({ ...plan, id: finalId, savedAt: Date.now() });
        localStorage.setItem(STORAGE_KEYS.LOCAL_PLANIFICACIONES, JSON.stringify(list));
      } catch {}
    }

    return { success: true, id: finalId, isOffline: !savedInDb };
  },

  /**
   * Obtiene las planificaciones ERCA registradas por el docente.
   */
  async getPlanificaciones(): Promise<any[]> {
    const client = getSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client
          .from("planificaciones_erca")
          .select("*, planificacion_ejercicios(ejercicio_id, ejercicios_pisa(tema_curricular))")
          .order("created_at", { ascending: false })
          .limit(10);
        if (data && !error && data.length > 0) return data;
      } catch {}
    }
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_PLANIFICACIONES);
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    return [];
  },
};

// ==============================================================================
// 7. CONTROLADOR DE AULAS VIRTUALES POR PIN (aulas_virtuales)
// ==============================================================================

export interface ResumenAula {
  id: string;
  pin: string;
  titulo: string;
  activa: boolean;
  expiraEn: string | null;
  estudiantes: number;
  intentos: number;
  resueltos: number;
  pistas: number;
  pctResueltos: number;
  pasoBloqueo: string;
  // false: el aula solo existe en este dispositivo y no recibe actividad de estudiantes
  enServidor: boolean;
}

/** Ejercicios de un aula guardada en este navegador: `ejercicios` (varios) o `ejercicio` (formato anterior). */
function ejerciciosDeAulaLocal(aula: Record<string, unknown>): Exercise[] {
  if (Array.isArray(aula.ejercicios)) return (aula.ejercicios as Exercise[]).filter(Boolean);
  return aula.ejercicio ? [aula.ejercicio as Exercise] : [];
}

function aulasDeEsteDispositivo(): ResumenAula[] {
  try {
    const aulas = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_AULAS) || "{}") as Record<
      string,
      { pin: string; titulo?: string; createdAt?: number }
    >;
    return Object.values(aulas)
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
      .map((a) => ({
        id: `local-${a.pin}`,
        pin: a.pin,
        titulo: a.titulo || "Clase",
        activa: true,
        expiraEn: null,
        estudiantes: 0,
        intentos: 0,
        resueltos: 0,
        pistas: 0,
        pctResueltos: 0,
        pasoBloqueo: "",
        enServidor: false,
      }));
  } catch {
    return [];
  }
}

export const aulasController = {
  /**
   * Aulas del docente con lo que pasó en cada PIN: estudiantes que entraron, pistas pedidas,
   * retos resueltos y el paso donde más se trabaron. RLS limita las filas al docente.
   */
  async getMisAulas(): Promise<{ estado: "ok" | "error"; aulas: ResumenAula[] }> {
    const client = clienteDocente();
    const user = authController.getCurrentUser();
    if (!client || !user) return { estado: "ok", aulas: aulasDeEsteDispositivo() };

    try {
      const [aulas, completitud] = await Promise.all([
        client
          .from("aulas_virtuales")
          .select("id, pin_acceso, titulo_sesion, activa, expires_at")
          .eq("docente_id", user.id)
          .order("created_at", { ascending: false })
          .limit(20),
        client
          .from("vw_completitud_socratica_aula")
          .select("aula_id, estudiantes_anonimos, intentos_totales, resueltos, promedio_pistas")
          .eq("docente_id", user.id),
      ]);
      const fallo = aulas.error || completitud.error;
      if (fallo) {
        console.warn(`[dbService] No se pudieron leer las aulas (${fallo.code}): ${fallo.message}`);
        return { estado: "error", aulas: [] };
      }

      const filas = aulas.data ?? [];
      const ids = filas.map((a) => String(a.id));
      const bloqueos = ids.length
        ? await client
            .from("vw_pasos_bloqueo_aula")
            .select("aula_id, paso_bloqueo_detectado, estudiantes_bloqueados")
            .in("aula_id", ids)
        : { data: [], error: null };
      if (bloqueos.error) console.warn(`[dbService] No se pudieron leer los bloqueos (${bloqueos.error.code}): ${bloqueos.error.message}`);

      const porAula = new Map((completitud.data ?? []).map((c) => [String(c.aula_id), c]));
      const pasoTop = new Map<string, { paso: string; total: number }>();
      for (const b of bloqueos.data ?? []) {
        const aula = String(b.aula_id);
        const total = Number(b.estudiantes_bloqueados ?? 0);
        if (total > (pasoTop.get(aula)?.total ?? 0)) pasoTop.set(aula, { paso: String(b.paso_bloqueo_detectado), total });
      }

      return {
        estado: "ok",
        aulas: filas.map((a) => {
          const c = porAula.get(String(a.id));
          const intentos = Number(c?.intentos_totales ?? 0);
          const resueltos = Number(c?.resueltos ?? 0);
          const paso = pasoTop.get(String(a.id))?.paso ?? "";
          return {
            id: String(a.id),
            pin: String(a.pin_acceso),
            titulo: String(a.titulo_sesion),
            activa: Boolean(a.activa) && (!a.expires_at || new Date(String(a.expires_at)).getTime() > Date.now()),
            expiraEn: a.expires_at ? String(a.expires_at) : null,
            estudiantes: Number(c?.estudiantes_anonimos ?? 0),
            intentos,
            resueltos,
            pistas: Math.round(Number(c?.promedio_pistas ?? 0) * intentos),
            pctResueltos: intentos ? Math.round((100 * resueltos) / intentos) : 0,
            pasoBloqueo: paso ? ETIQUETAS_PASO[paso] ?? paso : "",
            enServidor: true,
          };
        }),
      };
    } catch (err) {
      console.warn("[dbService] Error al cargar las aulas:", (err as Error).message);
      return { estado: "error", aulas: [] };
    }
  },

  /**
   * Publica un aula con PIN y le vincula los ejercicios en aula_ejercicios (en ese orden), para que el
   * estudiante los reciba en fn_iniciar_sesion_anonima. Los que aún no están en la base se guardan primero.
   * Devuelve los ejercicios con su id definitivo, para actualizarlos en la lista del chat.
   */
  async publicarAula(
    pin: string,
    titulo: string,
    lista: Exercise[]
  ): Promise<{
    success: boolean;
    pin: string;
    isOffline: boolean;
    ejercicios: Exercise[];
    motivo?: "pin_ocupado" | "sin_sesion" | "error";
  }> {
    const clean = sanitizeInput(pin).toUpperCase().replace(/\s+/g, "");
    const user = authController.getCurrentUser();
    const client = getSupabaseClient();
    const ejercicios = lista.slice(0, MAX_EJERCICIOS_AULA);
    if (!ejercicios.length || lista.length > MAX_EJERCICIOS_AULA) {
      return { success: false, pin: clean, isOffline: true, ejercicios: lista, motivo: "error" };
    }
    const ids: (string | undefined)[] = ejercicios.map((e) => (isValidUuid(e.id) ? (e.id as string) : undefined));
    let savedInDb = false;
    let motivo: "pin_ocupado" | "sin_sesion" | "error" | undefined;

    // RLS exige una sesión real de docente: la cuenta demo solo publica en este navegador
    if (client && user && !user.isDemo && isValidUuid(user.id)) {
      try {
        for (let i = 0; i < ejercicios.length; i++) {
          if (ids[i]) continue;
          const creado = await ejerciciosController.createEjercicio(ejercicios[i]);
          if (!creado.isOffline) ids[i] = creado.data.id;
        }

        if (ids.some((id) => !id)) {
          motivo = "error";
        } else {
          const { data: aula, error } = await client
            .from("aulas_virtuales")
            .upsert(
              {
                pin_acceso: clean,
                docente_id: user.id,
                titulo_sesion: sanitizeInput(titulo).slice(0, 150),
                modo_aula: "RETO_CLASE",
                max_estudiantes: 45,
                activa: true,
                expires_at: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
              },
              { onConflict: "pin_acceso" }
            )
            .select("id")
            .single();

          if (error || !aula) {
            // 23505: el PIN ya es de grado; 42501: el PIN pertenece al aula de otro docente
            motivo = error?.code === "23505" || error?.code === "42501" ? "pin_ocupado" : "error";
            if (error) console.warn(`[dbService] aulas_virtuales rechazó el PIN (${error.code}): ${error.message}`);
          } else {
            // Los vínculos anteriores del aula se reemplazan; un ejercicio repetido se vincula una sola vez
            await client.from("aula_ejercicios").delete().eq("aula_id", aula.id);
            const unicos = [...new Set(ids as string[])];
            const { error: errorVinculo } = await client
              .from("aula_ejercicios")
              .insert(unicos.map((ejercicioId, i) => ({ aula_id: aula.id, ejercicio_id: ejercicioId, orden: i + 1 })));
            if (errorVinculo) {
              motivo = "error";
              console.warn(`[dbService] aula_ejercicios rechazó el vínculo (${errorVinculo.code}): ${errorVinculo.message}`);
            } else {
              savedInDb = true;
            }
          }
        }
      } catch (err) {
        motivo = "error";
        console.warn("[dbService] Fallo al publicar el aula:", (err as Error).message);
      }
    } else {
      motivo = "sin_sesion";
    }

    const publicados = ejercicios.map((e, i) => ({ ...e, id: ids[i] ?? e.id }));

    // Respaldo local (modo demo u offline)
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_AULAS);
      const aulas = raw ? JSON.parse(raw) : {};
      aulas[clean] = {
        pin: clean,
        titulo,
        ejercicios: publicados,
        docente: user?.name || "Docente",
        createdAt: Date.now(),
        active: true,
      };
      localStorage.setItem(STORAGE_KEYS.LOCAL_AULAS, JSON.stringify(aulas));
    } catch {
      // Sin almacenamiento: el aula solo existe en la base de datos.
    }

    return {
      success: savedInDb || motivo === "sin_sesion",
      pin: clean,
      isOffline: !savedInDb,
      ejercicios: publicados,
      motivo: savedInDb ? undefined : motivo,
    };
  },

  /**
   * De estos ids, los que ya están vinculados a un aula del docente (aula_ejercicios, que RLS limita a
   * sus aulas) o a un aula guardada en este navegador. null si no se pudo consultar el servidor.
   */
  async idsPublicados(ids: string[]): Promise<Set<string> | null> {
    const publicados = new Set<string>();
    const buscados = new Set(ids);

    try {
      const aulas = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_AULAS) || "{}") as Record<string, Record<string, unknown>>;
      for (const aula of Object.values(aulas)) {
        for (const ej of ejerciciosDeAulaLocal(aula)) {
          if (ej.id && buscados.has(ej.id)) publicados.add(ej.id);
        }
      }
    } catch {
      // Sin almacenamiento solo cuenta lo que diga el servidor.
    }

    const validos = ids.filter((id) => isValidUuid(id));
    const client = clienteDocente();
    if (client && validos.length) {
      const { data, error } = await client.from("aula_ejercicios").select("ejercicio_id").in("ejercicio_id", validos);
      if (error) {
        console.warn(`[dbService] No se pudo saber qué ejercicios están publicados (${error.code}): ${error.message}`);
        return null;
      }
      for (const fila of data ?? []) publicados.add(String(fila.ejercicio_id));
    }
    return publicados;
  },
};

// ==============================================================================
// 8. CONTROLADOR DE ACCESO ESTUDIANTIL Y TUTOR SOCRÁTICO (CERO-PII)
// ==============================================================================

const SESION_ESTUDIANTE_KEY = "ecdulearn_sesion_estudiante";

type EjercicioJson = {
  id: string;
  tema?: string;
  contexto?: string;
  curso_bgu?: string;
  dificultad?: string;
  enunciado?: string;
  pregunta?: string;
  total_pistas?: number;
  opciones?: unknown;
};

function mapEjercicio(e: EjercicioJson): RetoEstudiante {
  return {
    id: e.id,
    tema: e.tema || "Reto de razonamiento",
    contexto: e.contexto || "",
    curso: e.curso_bgu || "",
    dificultad: e.dificultad || "",
    enunciado: e.enunciado || "",
    pregunta: e.pregunta || "",
    totalPistas: e.total_pistas ?? 0,
    opciones: Array.isArray(e.opciones) ? e.opciones.map(String) : undefined,
  };
}

function guardarSesion(sesion: SesionEstudiante): void {
  try {
    localStorage.setItem(SESION_ESTUDIANTE_KEY, JSON.stringify(sesion));
    // Claves sueltas que aún leen otras vistas
    localStorage.setItem("ecdulearn_sesion_id", sesion.sesionId);
    localStorage.setItem("ecdulearn_alias_temporal", sesion.alias);
  } catch {
    // Sin almacenamiento la sesión dura lo que la pestaña.
  }
}

function aulaLocal(pin: string): SesionEstudiante | null {
  try {
    const aulas = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_AULAS) || "{}");
    const aula = aulas[pin];
    const lista = aula ? ejerciciosDeAulaLocal(aula) : [];
    if (!lista.length) return null;
    return {
      sesionId: `ses-anon-${Date.now()}`,
      pin,
      alias: `Estudiante #${Math.floor(10 + Math.random() * 89)}`,
      titulo: aula.titulo || lista[0].topic,
      ejercicios: lista.map((ej, i) => {
        const pistas = ej.pistasSocraticas ?? [];
        return {
          id: ej.id || `local-${pin}-${i + 1}`,
          tema: ej.topic,
          contexto: ej.context,
          curso: ej.level,
          dificultad: String(ej.difficulty),
          enunciado: ej.situation || "",
          pregunta: (ej.questionList ?? []).join("\n"),
          totalPistas: pistas.length,
          pistasLocales: pistas,
          respuestaLocal: ej.respuestaCorrecta,
        };
      }),
      isOffline: true,
    };
  } catch {
    return null;
  }
}

function sesionLocal(pin: string): SesionEstudiante {
  return {
    sesionId: `ses-anon-${Date.now()}`,
    pin,
    alias: `Estudiante #${Math.floor(10 + Math.random() * 89)}`,
    titulo: "Reto de práctica",
    ejercicios: [RETO_LOCAL_DEMO],
    isOffline: true,
  };
}

// Las RPC del estudiante exigen sesión real (UUID) y el hash del dispositivo que la abrió.
async function rpcEstudiante<T>(fn: string, sesion: SesionEstudiante, params: Record<string, unknown>): Promise<T | null> {
  const client = getSupabaseClient();
  if (!client || sesion.isOffline || !isValidUuid(sesion.sesionId)) return null;
  const { data, error } = await client.rpc(fn, {
    p_sesion_id: sesion.sesionId,
    p_token_hash: await generateDeviceTokenHash(),
    ...params,
  });
  if (error) {
    console.warn(`[estudiante] ${fn} falló (${error.code}): ${error.message}`);
    return null;
  }
  return data as T;
}

export type ResultadoIngreso =
  | { estado: "activa" | "practica"; sesion: SesionEstudiante }
  | { estado: "no_encontrada" | "aula_llena" };

export const estudianteSocraticoController = {
  /**
   * Valida el PIN con fn_iniciar_sesion_anonima (el rol anon no puede leer aulas_virtuales) y crea o
   * retoma la sesión anónima. Exige el acuerdo aceptado: antes no se envía nada. Distingue PIN inexistente, aula llena y falta de conexión.
   */
  async ingresarConPin(pin: string, acuerdoVersion: VersionAcuerdoEstudiante): Promise<ResultadoIngreso> {
    const cleanPin = sanitizeInput(pin).toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9]{6}$/.test(cleanPin)) return { estado: "no_encontrada" };

    const client = getSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client.rpc("fn_iniciar_sesion_anonima", {
          p_pin: cleanPin,
          p_token_hash: await generateDeviceTokenHash(),
        });

        if (error?.code === "P0001") return { estado: "aula_llena" };
        if (error) {
          console.warn(`[estudiante] fn_iniciar_sesion_anonima falló (${error.code}): ${error.message}`);
        } else if (data?.sesion_id) {
          const sesion: SesionEstudiante = {
            sesionId: data.sesion_id,
            pin: cleanPin,
            alias: data.alias || "Estudiante anónimo",
            titulo: data.contenido?.titulo || "Reto del colegio",
            modo: data.contenido?.modo,
            tiempoLimiteMinutos: data.contenido?.tiempo_limite_minutos ?? undefined,
            ejercicios: (data.contenido?.ejercicios ?? []).map(mapEjercicio),
            isOffline: false,
            acuerdoVersion,
          };
          guardarSesion(sesion);
          return { estado: "activa", sesion };
        } else if (cleanPin !== "PISA26") {
          // La función respondió sin sesión: el PIN no existe en la base (puede ser un aula de la cuenta demo)
          const encontrada = aulaLocal(cleanPin);
          if (!encontrada) return { estado: "no_encontrada" };
          const local: SesionEstudiante = { ...encontrada, acuerdoVersion };
          guardarSesion(local);
          return { estado: "practica", sesion: local };
        }
      } catch {
        // Fallo de red: se continúa en modo práctica.
      }
    }

    // Sin conexión (o PISA26 sin datos semilla): aula de este navegador o reto de ejemplo
    const sesion: SesionEstudiante = { ...(aulaLocal(cleanPin) ?? sesionLocal(cleanPin)), acuerdoVersion };
    guardarSesion(sesion);
    return { estado: "practica", sesion };
  },

  tieneAcuerdo(sesion: SesionEstudiante): boolean {
    return sesion.acuerdoVersion === VERSION_ACUERDO_ESTUDIANTE;
  },

  /** Anota la aceptación en una sesión guardada antes de que existiera el acuerdo. */
  aceptarAcuerdo(sesion: SesionEstudiante, acuerdoVersion: VersionAcuerdoEstudiante): SesionEstudiante {
    const aceptada = { ...sesion, acuerdoVersion };
    guardarSesion(aceptada);
    return aceptada;
  },

  getSesionActual(): SesionEstudiante | null {
    try {
      const raw = localStorage.getItem(SESION_ESTUDIANTE_KEY);
      return raw ? (JSON.parse(raw) as SesionEstudiante) : null;
    } catch {
      return null;
    }
  },

  /**
   * Entrega la siguiente pista del ejercicio, en orden, y la cuenta en la base.
   * Devuelve null si no hay sesión real (la vista usa entonces las pistas locales o el tutor IA).
   */
  async solicitarPista(
    sesion: SesionEstudiante,
    ejercicioId: string
  ): Promise<{ pista: string | null; numero: number; restantes: number } | null> {
    return rpcEstudiante("fn_solicitar_pista", sesion, { p_ejercicio_id: ejercicioId });
  },

  /**
   * Registra en qué fase se trabó, si logró resolverlo o, en simuladores, la opción elegida
   * (la nota la pone el servidor). Devuelve si el intento quedó resuelto, o null sin sesión real.
   */
  async registrarIntento(
    sesion: SesionEstudiante,
    params: {
      ejercicioId: string;
      logroResolver?: boolean;
      pasoBloqueo?: PasoBloqueo;
      opcionSeleccionada?: number;
      marcadaConBandera?: boolean;
    }
  ): Promise<{ logro_resolver: boolean } | null> {
    return rpcEstudiante("fn_registrar_intento", sesion, {
      p_ejercicio_id: params.ejercicioId,
      p_logro_resolver: params.logroResolver ?? false,
      p_paso_bloqueo: params.pasoBloqueo ?? null,
      p_opcion_seleccionada: params.opcionSeleccionada ?? null,
      p_marcada_con_bandera: params.marcadaConBandera ?? false,
    });
  },

  /**
   * Comprueba el resultado que escribió el estudiante. Con sesión real lo decide el servidor
   * (fn_verificar_respuesta) y queda registrado; la respuesta correcta nunca llega al navegador.
   * verificable = false: no hay un resultado numérico con qué comparar.
   */
  async verificarRespuesta(
    sesion: SesionEstudiante,
    reto: RetoEstudiante,
    respuesta: string
  ): Promise<{ verificable: boolean; correcta?: boolean }> {
    const limpia = sanitizeInput(respuesta).slice(0, 500);
    if (sesion.isOffline) {
      const correcta = reto.respuestaLocal ? verificarRespuestaLocal(limpia, reto.respuestaLocal, reto.enunciado) : null;
      return correcta === null ? { verificable: false } : { verificable: true, correcta };
    }
    const data = await rpcEstudiante<{ verificable: boolean; correcta?: boolean }>("fn_verificar_respuesta", sesion, {
      p_ejercicio_id: reto.id,
      p_respuesta: limpia,
    });
    return data ?? { verificable: false };
  },

  /** Sale del aula en este dispositivo; la sesión del servidor se cierra sola por inactividad. */
  salirDelAula(): void {
    try {
      for (const clave of [SESION_ESTUDIANTE_KEY, "ecdulearn_sesion_id", "ecdulearn_alias_temporal", "ecdulearm_active_pin"]) {
        localStorage.removeItem(clave);
      }
    } catch {
      // Sin almacenamiento no queda nada guardado.
    }
  },

  /** Cierra la sesión; en un aula de simulador el servidor calcula el puntaje. */
  async finalizarSesion(sesion: SesionEstudiante): Promise<{ puntaje_simulador: number | null } | null> {
    return rpcEstudiante("fn_finalizar_sesion", sesion, {});
  },

  /** Guarda un mensaje de la conversación con el tutor (no bloquea la UI si falla). */
  async registrarMensaje(
    sesion: SesionEstudiante,
    params: {
      ejercicioId: string;
      remitente: "ESTUDIANTE" | "TUTOR_IA";
      tipo?: "TEXTO_LIBRE" | "CHIP_RAPIDO" | "INTENTO_COPIA_BLOQUEADO" | "REVISION_POST_SIMULADOR";
      contenido: string;
    }
  ): Promise<void> {
    const contenido = redactarDatosPersonales(sanitizeInput(params.contenido)).slice(0, 4000);
    if (!contenido) return;
    await rpcEstudiante("fn_registrar_mensaje", sesion, {
      p_ejercicio_id: params.ejercicioId,
      p_remitente: params.remitente,
      p_tipo_interaccion: params.tipo ?? "TEXTO_LIBRE",
      p_contenido: contenido,
    });
  },

  /**
   * Compatibilidad con vistas antiguas: registra el mensaje contra el primer reto de la sesión.
   */
  async registrarInteraccionSocratica(params: {
    pin: string;
    sesionId: string;
    role: "student" | "tutor";
    mensaje: string;
    isBlockedAttempt?: boolean;
    pasoBloqueo?: string;
    pistasUsadas?: number;
  }): Promise<void> {
    const sesion = this.getSesionActual();
    const ejercicioId = sesion?.ejercicios[0]?.id;
    if (!sesion || !ejercicioId) return;
    await this.registrarMensaje(sesion, {
      ejercicioId,
      remitente: params.role === "student" ? "ESTUDIANTE" : "TUTOR_IA",
      tipo: params.isBlockedAttempt ? "INTENTO_COPIA_BLOQUEADO" : "TEXTO_LIBRE",
      contenido: params.mensaje,
    });
  },
};

// ==============================================================================
// 9. CONTROLADOR DE MÉTRICAS ANALÍTICAS EN VIVO (DASHBOARD DOCENTE & RECTOR)
// ==============================================================================

// Vocabulario cerrado de ck_intentos_paso en lenguaje del docente
const ETIQUETAS_PASO: Record<string, string> = {
  COMPRENSION_LECTORA: "Entender el enunciado",
  IDENTIFICACION_VARIABLES: "Identificar los datos",
  PLANTEAMIENTO_ECUACION: "Plantear la ecuación",
  CALCULO: "Hacer los cálculos",
  INTERPRETACION_RESULTADO: "Interpretar el resultado",
};

export interface ReporteInstitucional {
  docentesActivos: number;
  ejerciciosGenerados: number;
  horasAhorradas: number;
  aulasActivas: number;
  sesionesAnonimas: number;
  pctResueltosConAyuda: number;
  pasoBloqueoFrecuente: string;
  docentes: { nombre: string; ejercicios: number; horas: number }[];
}

export type ResultadoReporte =
  | { estado: "ok"; reporte: ReporteInstitucional }
  | { estado: "sin_permiso" | "error" };

// Una fila por curso, paralelo y docente, tal como la devuelve fn_reporte_institucional_paralelos
export interface FilaReporteParalelo {
  curso_bgu: string;
  paralelo: string;
  docente_nombre: string;
  docente_email: string;
  asignatura: string;
  total_aulas: number;
  aulas_activas: number;
  estudiantes_participantes: number;
  total_intentos: number;
  ejercicios_resueltos: number;
  pct_resueltos_con_ayuda: number;
  promedio_pistas: number;
  promedio_tiempo_segundos: number;
  paso_bloqueo_mas_frecuente: PasoBloqueo | "SIN_BLOQUEOS";
  desglose_bloqueos: Record<PasoBloqueo, number>;
}

export type ResultadoReporteParalelos =
  | { estado: "ok"; filas: FilaReporteParalelo[] }
  | { estado: "sin_permiso" | "error" };

export const reporteController = {
  /**
   * Reporte agregado del colegio (fn_dashboard_institucion): solo coordinación o administración.
   * Nunca expone datos por estudiante.
   */
  async getReporteInstitucional(): Promise<ResultadoReporte> {
    const client = getSupabaseClient();
    const user = authController.getCurrentUser();
    if (!client || !user || user.isDemo || !isValidUuid(user.id)) return { estado: "error" };

    try {
      const [resumen, porDocente] = await Promise.all([
        client.rpc("fn_dashboard_institucion"),
        client
          .from("vw_tiempo_ahorrado_docente")
          .select("nombre_completo, ejercicios_generados, horas_ahorradas_estimadas")
          .order("ejercicios_generados", { ascending: false }),
      ]);

      if (resumen.error?.code === "42501") return { estado: "sin_permiso" };
      if (resumen.error || !resumen.data) {
        console.warn(`[reporte] fn_dashboard_institucion falló (${resumen.error?.code}): ${resumen.error?.message}`);
        return { estado: "error" };
      }

      const d = resumen.data as Record<string, unknown>;
      const paso = d.paso_bloqueo_mas_frecuente ? String(d.paso_bloqueo_mas_frecuente) : "";
      return {
        estado: "ok",
        reporte: {
          docentesActivos: Number(d.docentes_activos ?? 0),
          ejerciciosGenerados: Number(d.ejercicios_generados ?? 0),
          horasAhorradas: Number(d.horas_ahorradas_estimadas ?? 0),
          aulasActivas: Number(d.aulas_activas ?? 0),
          sesionesAnonimas: Number(d.sesiones_anonimas ?? 0),
          pctResueltosConAyuda: Number(d.pct_resueltos_con_ayuda ?? 0),
          pasoBloqueoFrecuente: paso ? ETIQUETAS_PASO[paso] ?? paso : "",
          docentes: (porDocente.data ?? []).map((fila) => ({
            nombre: String(fila.nombre_completo),
            ejercicios: Number(fila.ejercicios_generados ?? 0),
            horas: Number(fila.horas_ahorradas_estimadas ?? 0),
          })),
        },
      };
    } catch (err) {
      console.warn("[reporte] Error al cargar el reporte:", (err as Error).message);
      return { estado: "error" };
    }
  },
};

// Sin conexión no se inventan cifras: la vista muestra el aviso para reintentar
const METRICAS_VACIAS: DbMetricasDocente = {
  ejerciciosGenerados: 0,
  promedioSegundos: 0,
  horasAhorradasEstimadas: 0,
  pctResueltosConAyuda: 0,
  estudiantesConectados: 0,
  aulasActivas: 0,
  pasoBloqueoFrecuente: "",
  estudiantesBloqueados: 0,
  pctBloqueo: 0,
  isOffline: true,
};

export const metricasController = {
  /**
   * Métricas del docente que inició sesión, sumando todas sus aulas. Las vistas vw_* usan
   * security_invoker, así que RLS ya limita los datos a lo que el docente puede ver.
   */
  async getMetricasEnVivo(): Promise<DbMetricasDocente> {
    const client = getSupabaseClient();
    const user = authController.getCurrentUser();

    if (client && user && !user.isDemo && isValidUuid(user.id)) {
      try {
        const [ahorro, aulas, bloqueos] = await Promise.all([
          client
            .from("vw_tiempo_ahorrado_docente")
            .select("ejercicios_generados, promedio_segundos_creacion, horas_ahorradas_estimadas")
            .eq("docente_id", user.id)
            .maybeSingle(),
          client
            .from("vw_completitud_socratica_aula")
            .select("estudiantes_anonimos, intentos_totales, resueltos_con_ayuda")
            .eq("docente_id", user.id),
          client
            .from("vw_pasos_bloqueo_aula")
            .select("paso_bloqueo_detectado, estudiantes_bloqueados, intentos_totales")
            .not("paso_bloqueo_detectado", "is", null),
        ]);

        const fallo = ahorro.error || aulas.error || bloqueos.error;
        if (fallo) {
          console.warn(`[dbService] No se pudieron leer las métricas (${fallo.code}): ${fallo.message}`);
        } else {
          const filasAulas = aulas.data ?? [];
          const intentos = filasAulas.reduce((t, a) => t + Number(a.intentos_totales ?? 0), 0);
          const conAyuda = filasAulas.reduce((t, a) => t + Number(a.resueltos_con_ayuda ?? 0), 0);

          // Un mismo paso puede repetirse en varias aulas y ejercicios: se suman
          const porPaso = new Map<string, number>();
          for (const fila of bloqueos.data ?? []) {
            const paso = String(fila.paso_bloqueo_detectado);
            porPaso.set(paso, (porPaso.get(paso) ?? 0) + Number(fila.estudiantes_bloqueados ?? 0));
          }
          const [pasoTop, bloqueadosTop] = [...porPaso.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];

          return {
            ejerciciosGenerados: Number(ahorro.data?.ejercicios_generados ?? 0),
            promedioSegundos: Number(ahorro.data?.promedio_segundos_creacion ?? 0),
            horasAhorradasEstimadas: Number(ahorro.data?.horas_ahorradas_estimadas ?? 0),
            pctResueltosConAyuda: intentos ? Math.round((1000 * conAyuda) / intentos) / 10 : 0,
            estudiantesConectados: filasAulas.reduce((t, a) => t + Number(a.estudiantes_anonimos ?? 0), 0),
            aulasActivas: filasAulas.length,
            pasoBloqueoFrecuente: pasoTop ? ETIQUETAS_PASO[pasoTop] ?? pasoTop : "",
            estudiantesBloqueados: bloqueadosTop ?? 0,
            pctBloqueo: intentos && bloqueadosTop ? Math.round((100 * bloqueadosTop) / intentos) : 0,
            isOffline: false,
          };
        }
      } catch (err) {
        console.warn("[dbService] Error al cargar las métricas:", (err as Error).message);
      }
    }

    return METRICAS_VACIAS;
  },
};

// ==============================================================================
// 10. CONTROLADOR DE ADMINISTRACIÓN B2B Y GESTIÓN DE USUARIOS (adminController)
// ==============================================================================

export interface DbAuditLog {
  id: string;
  timestamp: string;
  autor: string;
  accion:
    | "CREACION_USUARIO"
    | "MODIFICACION_PERMISOS"
    | "CAMBIO_ROL"
    | "DESACTIVACION_USUARIO"
    | "ACTIVACION_USUARIO"
    | "ELIMINACION_USUARIO"
    | "CREACION_COLEGIO"
    | "RESET_PASSWORD";
  detalle: string;
  target_email?: string;
}

export const CATALOGO_ASIGNATURAS: { id: number; nombre: string }[] = [
  { id: 1, nombre: "Matemáticas" },
  { id: 2, nombre: "Física" },
  { id: 3, nombre: "Química" },
  { id: 4, nombre: "Biología" },
  { id: 5, nombre: "Razonamiento Lógico y Verbal" },
];

export const SEED_INSTITUCIONES: DbInstitucion[] = [
  {
    id: "00000000-0000-4000-8000-000000000000",
    nombre: "ECduLearn HQ · Administración Central",
    codigo_amie: "17H99999",
    tipo_institucion: "PARTICULAR",
    plan_suscripcion: "ACTIVA",
    pin_grado_autonomo: "ADM001",
    limite_docentes: 50,
    ciudad: "Quito",
    provincia: "Pichincha",
  },
  {
    id: "11111111-1111-4111-8111-111111111111",
    nombre: "Unidad Educativa Demo ECduLearn (PUCE)",
    codigo_amie: "17H00000",
    tipo_institucion: "PARTICULAR",
    plan_suscripcion: "PILOTO",
    pin_grado_autonomo: "GRADO1",
    limite_docentes: 15,
    ciudad: "Quito",
    provincia: "Pichincha",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    nombre: "Colegio Experimental 24 de Mayo",
    codigo_amie: "17H00024",
    tipo_institucion: "FISCAL",
    plan_suscripcion: "CONVENIO",
    pin_grado_autonomo: "24MAYO",
    limite_docentes: 25,
    ciudad: "Quito",
    provincia: "Pichincha",
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    nombre: "Unidad Educativa Manuela Cañizares",
    codigo_amie: "17H00035",
    tipo_institucion: "FISCAL",
    plan_suscripcion: "ACTIVA",
    pin_grado_autonomo: "MANUEL",
    limite_docentes: 20,
    ciudad: "Quito",
    provincia: "Pichincha",
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    nombre: "Colegio San Gabriel de Quito",
    codigo_amie: "17H00048",
    tipo_institucion: "FISCOMISIONAL",
    plan_suscripcion: "ACTIVA",
    pin_grado_autonomo: "SANGAB",
    limite_docentes: 30,
    ciudad: "Quito",
    provincia: "Pichincha",
  },
];

export interface UsuarioConDetalles extends DbUsuarioInstitucional {
  institucion_nombre?: string;
  codigo_amie?: string;
  asignatura_nombre?: string;
  created_at?: string;
  ultimo_acceso_en?: string;
}

export const SEED_USUARIOS_INSTITUCIONALES: UsuarioConDetalles[] = [
  {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    institucion_id: "00000000-0000-4000-8000-000000000000",
    nombre_completo: "Joan Sebastian Santacruz",
    email_institucional: "joan.santacruz@ecdulearn.edu.ec",
    rol: "ADMIN",
    asignatura_principal_id: 1,
    activo: true,
    institucion_nombre: "ECduLearn HQ · Administración Central",
    codigo_amie: "17H99999",
    asignatura_nombre: "Matemáticas y Algoritmos",
    created_at: "2026-09-01T08:00:00Z",
    ultimo_acceso_en: "Hace 5 minutos",
  },
  {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    institucion_id: "00000000-0000-4000-8000-000000000000",
    nombre_completo: "Ariel Fabricio Chacha",
    email_institucional: "ariel.chacha@ecdulearn.edu.ec",
    rol: "ADMIN",
    asignatura_principal_id: 1,
    activo: true,
    institucion_nombre: "ECduLearn HQ · Administración Central",
    codigo_amie: "17H99999",
    asignatura_nombre: "Matemáticas y Arquitectura",
    created_at: "2026-09-01T08:00:00Z",
    ultimo_acceso_en: "Hace 12 minutos",
  },
  {
    id: "99999999-9999-4999-8999-999999999999",
    institucion_id: "00000000-0000-4000-8000-000000000000",
    nombre_completo: "Super Administrador ECduLearn",
    email_institucional: "admin@ecdulearn.edu.ec",
    rol: "ADMIN",
    asignatura_principal_id: 1,
    activo: true,
    institucion_nombre: "ECduLearn HQ · Administración Central",
    codigo_amie: "17H99999",
    asignatura_nombre: "Administración General",
    created_at: "2026-08-15T08:00:00Z",
    ultimo_acceso_en: "Activo ahora",
  },
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    institucion_id: "11111111-1111-4111-8111-111111111111",
    nombre_completo: "Docente Demo PUCE",
    email_institucional: "docente@puce.edu.ec",
    rol: "DOCENTE",
    asignatura_principal_id: 1,
    activo: true,
    institucion_nombre: "Unidad Educativa Demo ECduLearn (PUCE)",
    codigo_amie: "17H00000",
    asignatura_nombre: "Matemáticas",
    created_at: "2026-10-01T08:00:00Z",
    ultimo_acceso_en: "Hace 1 hora",
  },
  {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    institucion_id: "11111111-1111-4111-8111-111111111111",
    nombre_completo: "Mgs. Roberto Paredes (Rectorado PUCE)",
    email_institucional: "rector@puce.edu.ec",
    rol: "COORDINADOR_RECTOR",
    asignatura_principal_id: null,
    activo: true,
    institucion_nombre: "Unidad Educativa Demo ECduLearn (PUCE)",
    codigo_amie: "17H00000",
    asignatura_nombre: "Coordinación Pedagógica",
    created_at: "2026-10-01T08:00:00Z",
    ultimo_acceso_en: "Ayer",
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    institucion_id: "22222222-2222-4222-8222-222222222222",
    nombre_completo: "Prof. Marco Andrade",
    email_institucional: "marco.andrade@24demayo.edu.ec",
    rol: "DOCENTE",
    asignatura_principal_id: 1,
    activo: true,
    institucion_nombre: "Colegio Experimental 24 de Mayo",
    codigo_amie: "17H00024",
    asignatura_nombre: "Matemáticas",
    created_at: "2026-10-05T08:00:00Z",
    ultimo_acceso_en: "Hace 3 horas",
  },
  {
    id: "66666666-6666-4666-8666-666666666666",
    institucion_id: "33333333-3333-4333-8333-333333333333",
    nombre_completo: "Lcda. Patricia Morales",
    email_institucional: "patricia.morales@manuela.edu.ec",
    rol: "DOCENTE",
    asignatura_principal_id: 2,
    activo: true,
    institucion_nombre: "Unidad Educativa Manuela Cañizares",
    codigo_amie: "17H00035",
    asignatura_nombre: "Física",
    created_at: "2026-10-08T08:00:00Z",
    ultimo_acceso_en: "Hace 2 días",
  },
  {
    id: "77777777-7777-4777-8777-777777777777",
    institucion_id: "44444444-4444-4444-8444-444444444444",
    nombre_completo: "Lic. Carlos Mendoza",
    email_institucional: "carlos.mendoza@sangabriel.edu.ec",
    rol: "DOCENTE",
    asignatura_principal_id: 1,
    activo: true,
    institucion_nombre: "Colegio San Gabriel de Quito",
    codigo_amie: "17H00048",
    asignatura_nombre: "Matemáticas",
    created_at: "2026-10-10T08:00:00Z",
    ultimo_acceso_en: "Hace 4 horas",
  },
  {
    id: "88888888-8888-4888-8888-888888888888",
    institucion_id: "44444444-4444-4444-8444-444444444444",
    nombre_completo: "Dra. Carmen Salazar",
    email_institucional: "carmen.salazar@sangabriel.edu.ec",
    rol: "COORDINADOR_RECTOR",
    asignatura_principal_id: null,
    activo: false,
    institucion_nombre: "Colegio San Gabriel de Quito",
    codigo_amie: "17H00048",
    asignatura_nombre: "Vicerrectorado Académico",
    created_at: "2026-10-10T08:00:00Z",
    ultimo_acceso_en: "Hace 5 días",
  },
];

function recordAuditLog(
  accion: DbAuditLog["accion"],
  detalle: string,
  targetEmail?: string
) {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_AUDITORIA);
    const logs: DbAuditLog[] = raw ? JSON.parse(raw) : [];
    const currentUser = authController.getCurrentUser();
    const newEntry: DbAuditLog = {
      id: "log-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
      timestamp:
        new Date().toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) +
        " · " +
        new Date().toLocaleDateString("es-EC"),
      autor: currentUser?.name || "Administrador Central",
      accion,
      detalle,
      target_email: targetEmail,
    };
    logs.unshift(newEntry);
    localStorage.setItem(STORAGE_KEYS.LOCAL_AUDITORIA, JSON.stringify(logs.slice(0, 100)));
  } catch (err) {
    console.warn("[adminController] Error guardando log de auditoría:", err);
  }
}

// Las escrituras de administración van a la base solo con una sesión real; la cuenta demo trabaja en este navegador
function clienteAdmin(): SupabaseClient | null {
  const client = getSupabaseClient();
  const user = authController.getCurrentUser();
  return client && user && user.role === "admin" && !user.isDemo && isValidUuid(user.id) ? client : null;
}

// Las escrituras de administración exigen rol admin también en modo demo (no tocan ni el localStorage)
function esAdmin(): boolean {
  return authController.getCurrentUser()?.role === "admin";
}

const ACCESO_DENEGADO_ADMIN = "Acceso denegado: se requiere perfil de Administrador.";

function sufijoDemo(): string {
  return clienteAdmin() ? "" : " (sin conexión: solo en este dispositivo)";
}

function mensajeErrorAdmin(error: { code?: string; message: string }, accion: string): string {
  console.warn(`[adminController] ${accion} rechazado (${error.code}): ${error.message}`);
  if (error.code === "42501") {
    return "La base de datos no permite esta acción para tu cuenta. Revisa que tengas rol de administrador y que el SQL de administración esté aplicado.";
  }
  if (error.code === "23505") return "Ya existe un registro con esos datos (por ejemplo, el mismo correo).";
  return "No pudimos guardar el cambio en la base de datos. Vuelve a intentarlo.";
}

export const adminController = {
  /**
   * Obtiene la lista de usuarios institucionales (con nombres de colegio y asignatura).
   */
  async getUsuarios(): Promise<UsuarioConDetalles[]> {
    const client = clienteAdmin();
    if (client) {
      try {
        const { data, error } = await client
          .from("usuarios_institucionales")
          .select("*, instituciones(nombre, codigo_amie), asignaturas(nombre)")
          // «Cuenta eliminada» no es una persona: solo agrupa contenido anónimo
          .not("email_institucional", "like", "%@cuentas.invalid")
          .order("created_at", { ascending: false });

        if (!error && data) {
          return data.map((u: any) => ({
            id: u.id,
            institucion_id: u.institucion_id,
            nombre_completo: u.nombre_completo,
            email_institucional: u.email_institucional,
            rol: u.rol,
            asignatura_principal_id: u.asignatura_principal_id,
            activo: u.activo,
            institucion_nombre: u.instituciones?.nombre || "Institución Educativa",
            codigo_amie: u.instituciones?.codigo_amie || "N/A",
            asignatura_nombre: u.asignaturas?.nombre || "Sin Asignar",
            created_at: u.created_at,
            ultimo_acceso_en: u.ultimo_acceso_en || "No registrado",
          }));
        }
      } catch (err) {
        console.warn("[adminController] Consulta a Supabase no disponible, usando fallback local:", err);
      }
    }

    // Fallback LocalStorage
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_USUARIOS);
        if (raw) return JSON.parse(raw);
        localStorage.setItem(STORAGE_KEYS.LOCAL_USUARIOS, JSON.stringify(SEED_USUARIOS_INSTITUCIONALES));
      } catch {}
    }
    return SEED_USUARIOS_INSTITUCIONALES;
  },

  /**
   * Crea un nuevo usuario institucional (docente, directivo o admin).
   * Valida unicidad de correo y respeta límite de docentes contratado por la institución.
   */
  async createUsuario(data: {
    nombre_completo: string;
    email_institucional: string;
    rol: "DOCENTE" | "COORDINADOR_RECTOR" | "ADMIN";
    institucion_id: string;
    asignatura_principal_id?: number | null;
    activo?: boolean;
  }): Promise<{ success: boolean; usuario?: UsuarioConDetalles; claveTemporal?: ClaveTemporal; message: string }> {
    if (!esAdmin()) return { success: false, message: ACCESO_DENEGADO_ADMIN };
    const cleanEmail = sanitizeInput(data.email_institucional).toLowerCase();
    const cleanNombre = sanitizeInput(data.nombre_completo);

    if (!cleanNombre || cleanNombre.length < 3) {
      return { success: false, message: "El nombre completo debe tener al menos 3 caracteres." };
    }

    const emailRegex = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return { success: false, message: "El correo electrónico institucional no tiene un formato válido." };
    }

    const currentUsers = await this.getUsuarios();
    if (currentUsers.some((u) => u.email_institucional.toLowerCase() === cleanEmail)) {
      return { success: false, message: `Ya existe un usuario registrado con el correo «${cleanEmail}».` };
    }

    // Validar límite de docentes de la institución (regla de negocio SQL fn_validar_limite_docentes)
    const instituciones = await this.getInstituciones();
    const inst = instituciones.find((i) => i.id === data.institucion_id);
    if (inst && data.rol === "DOCENTE") {
      const docentesInst = currentUsers.filter((u) => u.institucion_id === inst.id && u.rol === "DOCENTE" && u.activo);
      if (docentesInst.length >= inst.limite_docentes) {
        return {
          success: false,
          message: `La institución «${inst.nombre}» ha alcanzado su límite de ${inst.limite_docentes} docentes contratados. Por favor amplía la suscripción del colegio.`,
        };
      }
    }

    const newId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : "usr-" + Date.now() + "-" + Math.random().toString(36).substring(2, 8);

    const asig = CATALOGO_ASIGNATURAS.find((a) => a.id === data.asignatura_principal_id);

    const newUser: UsuarioConDetalles = {
      id: newId,
      institucion_id: data.institucion_id,
      nombre_completo: cleanNombre,
      email_institucional: cleanEmail,
      rol: data.rol,
      asignatura_principal_id: data.asignatura_principal_id || null,
      activo: data.activo !== undefined ? data.activo : true,
      institucion_nombre: inst?.nombre || "Institución Educativa",
      codigo_amie: inst?.codigo_amie || "N/A",
      asignatura_nombre: asig?.nombre || (data.rol === "COORDINADOR_RECTOR" ? "Directivo Institucional" : "Sin Asignar"),
      created_at: new Date().toISOString(),
      ultimo_acceso_en: "Pendiente de primer ingreso",
    };

    // Intentar inserción en Supabase
    const client = clienteAdmin();
    if (client) {
      const { error } = await client.from("usuarios_institucionales").insert({
          id: newUser.id,
          institucion_id: newUser.institucion_id,
          nombre_completo: newUser.nombre_completo,
          email_institucional: newUser.email_institucional,
          rol: newUser.rol,
          asignatura_principal_id: newUser.asignatura_principal_id,
          activo: newUser.activo,
        });
      if (error) return { success: false, message: mensajeErrorAdmin(error, "Crear usuario") };
    }

    // Persistir localmente
    const updatedList = [newUser, ...currentUsers];
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.LOCAL_USUARIOS, JSON.stringify(updatedList));
    }

    recordAuditLog(
      "CREACION_USUARIO",
      `Se creó el usuario «${cleanNombre}» con rol ${data.rol} en «${newUser.institucion_nombre}».`,
      cleanEmail
    );

    if (!client) {
      return { success: true, usuario: newUser, message: `Usuario «${cleanNombre}» registrado${sufijoDemo()}.` };
    }
    if (!newUser.activo) {
      return {
        success: true,
        usuario: newUser,
        message: `Usuario «${cleanNombre}» registrado sin permiso. Actívalo y genera su contraseña temporal cuando deba entrar.`,
      };
    }

    // La cuenta de acceso se crea en el mismo paso: el usuario puede entrar en cuanto recibe la clave
    const acceso = await this.generarClaveTemporal(newUser.id);
    if (!acceso.success || !acceso.claveTemporal) {
      return {
        success: true,
        usuario: newUser,
        message: `Usuario «${cleanNombre}» registrado, pero no pudimos crear su acceso: ${acceso.message} Usa «Contraseña temporal» en la lista para reintentar.`,
      };
    }
    return {
      success: true,
      usuario: newUser,
      claveTemporal: acceso.claveTemporal,
      message: `Usuario «${cleanNombre}» creado con su acceso.`,
    };
  },

  /**
   * Modifica un usuario institucional y sus permisos/roles.
   */
  async updateUsuario(
    id: string,
    updates: Partial<UsuarioConDetalles>
  ): Promise<{ success: boolean; usuario?: UsuarioConDetalles; message: string }> {
    if (!esAdmin()) return { success: false, message: ACCESO_DENEGADO_ADMIN };
    const list = await this.getUsuarios();
    const index = list.findIndex((u) => u.id === id);
    if (index === -1) {
      return { success: false, message: "El usuario no fue encontrado en la base de datos." };
    }

    const previous = list[index];
    const cleanNombre = updates.nombre_completo ? sanitizeInput(updates.nombre_completo) : previous.nombre_completo;
    const cleanEmail = updates.email_institucional ? sanitizeInput(updates.email_institucional).toLowerCase() : previous.email_institucional;

    let instNombre = previous.institucion_nombre;
    let amie = previous.codigo_amie;
    if (updates.institucion_id && updates.institucion_id !== previous.institucion_id) {
      const instituciones = await this.getInstituciones();
      const inst = instituciones.find((i) => i.id === updates.institucion_id);
      if (inst) {
        instNombre = inst.nombre;
        amie = inst.codigo_amie || "N/A";
      }
    }

    let asigNombre = previous.asignatura_nombre;
    if (updates.asignatura_principal_id !== undefined) {
      const asig = CATALOGO_ASIGNATURAS.find((a) => a.id === updates.asignatura_principal_id);
      asigNombre = asig ? asig.nombre : "Sin Asignar";
    }

    const updatedUser: UsuarioConDetalles = {
      ...previous,
      ...updates,
      nombre_completo: cleanNombre,
      email_institucional: cleanEmail,
      institucion_nombre: instNombre,
      codigo_amie: amie,
      asignatura_nombre: asigNombre,
    };

    list[index] = updatedUser;

    const client = clienteAdmin();
    if (client) {
      const { error } = await client
          .from("usuarios_institucionales")
          .update({
            nombre_completo: updatedUser.nombre_completo,
            email_institucional: updatedUser.email_institucional,
            rol: updatedUser.rol,
            institucion_id: updatedUser.institucion_id,
            asignatura_principal_id: updatedUser.asignatura_principal_id,
            activo: updatedUser.activo,
          })
          .eq("id", id);
      if (error) return { success: false, message: mensajeErrorAdmin(error, "Editar usuario") };
    }

    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.LOCAL_USUARIOS, JSON.stringify(list));
    }

    const rolCambio = previous.rol !== updatedUser.rol;
    recordAuditLog(
      rolCambio ? "CAMBIO_ROL" : "MODIFICACION_PERMISOS",
      `Se actualizaron datos del usuario «${updatedUser.nombre_completo}». Rol anterior: ${previous.rol} -> Nuevo rol: ${updatedUser.rol}.`,
      updatedUser.email_institucional
    );

    return {
      success: true,
      usuario: updatedUser,
      message: `Usuario «${updatedUser.nombre_completo}» actualizado${sufijoDemo()}.`,
    };
  },

  /**
   * Concede o revoca permisos de acceso de un usuario con un clic (toggle activo).
   */
  async toggleUsuarioActivo(id: string, activo: boolean): Promise<{ success: boolean; message: string }> {
    if (!esAdmin()) return { success: false, message: ACCESO_DENEGADO_ADMIN };
    const list = await this.getUsuarios();
    const user = list.find((u) => u.id === id);
    if (!user) return { success: false, message: "Usuario no encontrado." };

    user.activo = activo;

    const client = clienteAdmin();
    if (client) {
      const { error } = await client.from("usuarios_institucionales").update({ activo }).eq("id", id);
      if (error) return { success: false, message: mensajeErrorAdmin(error, "Activar o desactivar usuario") };
    }

    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.LOCAL_USUARIOS, JSON.stringify(list));
    }

    recordAuditLog(
      activo ? "ACTIVACION_USUARIO" : "DESACTIVACION_USUARIO",
      activo
        ? `Se reactivaron los permisos y acceso de «${user.nombre_completo}».`
        : `Se suspendieron los permisos y revocó el acceso de «${user.nombre_completo}».`,
      user.email_institucional
    );

    return {
      success: true,
      message: activo
        ? `Permisos activados: «${user.nombre_completo}» ahora puede ingresar.`
        : `Permisos revocados: «${user.nombre_completo}» no podrá acceder a la plataforma.`,
    };
  },

  /**
   * Elimina un usuario de la lista de gestión institucional.
   */
  async deleteUsuario(id: string): Promise<{ success: boolean; message: string }> {
    if (!esAdmin()) return { success: false, message: ACCESO_DENEGADO_ADMIN };
    const list = await this.getUsuarios();
    const user = list.find((u) => u.id === id);
    if (!user) return { success: false, message: "Usuario no encontrado." };

    const remaining = list.filter((u) => u.id !== id);

    const client = clienteAdmin();
    if (client) {
      const { error } = await client.from("usuarios_institucionales").delete().eq("id", id);
      if (error) return { success: false, message: mensajeErrorAdmin(error, "Eliminar usuario") };
    }

    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.LOCAL_USUARIOS, JSON.stringify(remaining));
    }

    recordAuditLog(
      "ELIMINACION_USUARIO",
      `Se eliminó permanentemente el usuario «${user.nombre_completo}» (${user.email_institucional}).`,
      user.email_institucional
    );

    return {
      success: true,
      message: `Usuario «${user.nombre_completo}» eliminado${sufijoDemo()}.`,
    };
  },

  /**
   * Crea la cuenta de acceso (o reemplaza su contraseña) con una contraseña temporal de 72 h.
   * El usuario debe cambiarla en su primer ingreso. La clave solo se devuelve aquí, una vez.
   */
  async generarClaveTemporal(id: string): Promise<{ success: boolean; claveTemporal?: ClaveTemporal; message: string }> {
    if (!esAdmin()) return { success: false, message: ACCESO_DENEGADO_ADMIN };
    if (!clienteAdmin()) {
      return { success: false, message: "Sin conexión con el servidor no se pueden crear accesos. Vuelve a intentarlo cuando tengas conexión." };
    }
    const res = await llamarApiUsuarios<ClaveTemporal>({ accion: "generar-clave", usuarioId: id });
    if ("error" in res) return { success: false, message: mensajeApiUsuarios(res.error) };

    const user = (await this.getUsuarios()).find((u) => u.id === id);
    recordAuditLog(
      "RESET_PASSWORD",
      `Se generó una contraseña temporal para «${user?.nombre_completo ?? id}».`,
      user?.email_institucional
    );
    return { success: true, claveTemporal: res.data, message: "Contraseña temporal generada." };
  },

  /** Usuarios activos y uso de la plataforma en los últimos 30 días (solo administración). */
  async getUsoPlataforma(): Promise<{ estado: "ok"; uso: UsoPlataforma } | { estado: "error"; mensaje: string }> {
    if (!esAdmin()) return { estado: "error", mensaje: ACCESO_DENEGADO_ADMIN };
    if (!clienteAdmin()) return { estado: "error", mensaje: mensajeApiUsuarios("sin_conexion") };
    const res = await llamarApiUsuarios<UsoPlataforma>({ accion: "uso" });
    if ("error" in res) return { estado: "error", mensaje: mensajeApiUsuarios(res.error) };
    return { estado: "ok", uso: res.data };
  },

  /** Estado de acceso de cada usuario (cuenta creada, primer ingreso pendiente o vencido). */
  async getEstadosAcceso(): Promise<Record<string, EstadoAcceso>> {
    if (!clienteAdmin()) return {};
    const res = await llamarApiUsuarios<{ estados: Record<string, EstadoAcceso> }>({ accion: "estados" });
    if ("error" in res) {
      console.warn(`[adminController] No se pudieron leer los estados de acceso (${res.error}).`);
      return {};
    }
    return res.data.estados;
  },

  /**
   * Obtiene la lista de instituciones educativas / colegios B2B.
   */
  async getInstituciones(): Promise<DbInstitucion[]> {
    const client = clienteAdmin();
    if (client) {
      try {
        const { data, error } = await client
          .from("instituciones")
          .select("*")
          .order("nombre", { ascending: true });

        if (!error && data) {
          return data;
        }
      } catch (err) {
        console.warn("[adminController] Supabase instituciones no disponible:", err);
      }
    }

    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_INSTITUCIONES);
        if (raw) return JSON.parse(raw);
        localStorage.setItem(STORAGE_KEYS.LOCAL_INSTITUCIONES, JSON.stringify(SEED_INSTITUCIONES));
      } catch {}
    }
    return SEED_INSTITUCIONES;
  },

  /**
   * Registra una nueva institución educativa asociada.
   */
  async createInstitucion(
    data: Omit<DbInstitucion, "id">
  ): Promise<{ success: boolean; institucion?: DbInstitucion; message: string }> {
    if (!esAdmin()) return { success: false, message: ACCESO_DENEGADO_ADMIN };
    const cleanNombre = sanitizeInput(data.nombre);
    const cleanAmie = sanitizeInput(data.codigo_amie || "").toUpperCase();

    const newInst: DbInstitucion = {
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : "inst-" + Date.now(),
      nombre: cleanNombre,
      codigo_amie: cleanAmie || null,
      tipo_institucion: data.tipo_institucion,
      plan_suscripcion: data.plan_suscripcion,
      pin_grado_autonomo: data.pin_grado_autonomo || null,
      limite_docentes: Number(data.limite_docentes) || 15,
      ciudad: data.ciudad || "Quito",
      provincia: data.provincia || "Pichincha",
    };

    const client = clienteAdmin();
    if (client) {
      const { error } = await client.from("instituciones").insert(newInst);
      if (error) return { success: false, message: mensajeErrorAdmin(error, "Crear colegio") };
    }

    const list = await this.getInstituciones();
    const updated = [...list, newInst];
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.LOCAL_INSTITUCIONES, JSON.stringify(updated));
    }

    recordAuditLog(
      "CREACION_COLEGIO",
      `Se registró la nueva institución educativa «${newInst.nombre}» con cupo para ${newInst.limite_docentes} docentes.`
    );

    return {
      success: true,
      institucion: newInst,
      message: `Colegio «${newInst.nombre}» registrado${sufijoDemo()}.`,
    };
  },

  /**
   * Obtiene los registros de auditoría de acciones administrativas.
   */
  getAuditLogs(): DbAuditLog[] {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_AUDITORIA);
      if (raw) return JSON.parse(raw);
    } catch {}
    return [
      {
        id: "log-seed-1",
        timestamp: "2026-10-27 19:30:00 · Hoy",
        autor: "Joan Sebastian Santacruz (Fundador)",
        accion: "CREACION_USUARIO",
        detalle: "Se dio de alta al Docente Demo PUCE con asignación a Matemáticas.",
        target_email: "docente@puce.edu.ec",
      },
      {
        id: "log-seed-2",
        timestamp: "2026-10-27 18:45:00 · Hoy",
        autor: "Ariel Fabricio Chacha (Tech Lead)",
        accion: "MODIFICACION_PERMISOS",
        detalle: "Se activaron políticas de aislamiento relacional Cero-PII para colegios de Quito.",
      },
    ];
  },

  /**
   * Obtiene métricas globales del tenant para el dashboard de administración.
   */
  async getAdminStats() {
    const usuarios = await this.getUsuarios();
    const instituciones = await this.getInstituciones();

    const totalUsuarios = usuarios.length;
    const docentesActivos = usuarios.filter((u) => u.rol === "DOCENTE" && u.activo).length;
    const coordinadores = usuarios.filter((u) => u.rol === "COORDINADOR_RECTOR").length;
    const administradores = usuarios.filter((u) => u.rol === "ADMIN").length;
    const usuariosInactivos = usuarios.filter((u) => !u.activo).length;

    const totalCupos = instituciones.reduce((acc, curr) => acc + (curr.limite_docentes || 0), 0);
    const cuposUtilizados = usuarios.filter((u) => u.rol === "DOCENTE").length;
    const pctUtilizacion = totalCupos > 0 ? Math.round((cuposUtilizados / totalCupos) * 100) : 0;

    return {
      totalUsuarios,
      docentesActivos,
      coordinadores,
      administradores,
      usuariosInactivos,
      totalInstituciones: instituciones.length,
      totalCupos,
      cuposUtilizados,
      pctUtilizacion,
    };
  },

  /**
   * Reporte institucional por paralelo (HU-10, fn_reporte_institucional_paralelos): solo coordinación
   * o administración. Sin conexión o si la función falla devuelve error, nunca cifras inventadas.
   */
  async getReporteParalelos(cursoBgu?: string): Promise<ResultadoReporteParalelos> {
    const client = getSupabaseClient();
    const user = authController.getCurrentUser();
    if (!client || !user || user.isDemo || !isValidUuid(user.id)) return { estado: "error" };

    try {
      const { data, error } = await client.rpc("fn_reporte_institucional_paralelos", {
        p_curso_bgu: cursoBgu || null,
      });
      if (error?.code === "42501") return { estado: "sin_permiso" };
      if (error || !Array.isArray(data)) {
        console.warn(`[reporte] fn_reporte_institucional_paralelos falló (${error?.code}): ${error?.message}`);
        return { estado: "error" };
      }
      return { estado: "ok", filas: data as FilaReporteParalelo[] };
    } catch (err) {
      console.warn("[reporte] fn_reporte_institucional_paralelos no respondió:", err instanceof Error ? err.name : err);
      return { estado: "error" };
    }
  },
};


