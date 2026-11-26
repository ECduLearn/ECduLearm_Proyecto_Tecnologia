# ECduLearn — Plataforma EdTech SaaS B2B (1ro a 3ro BGU · Ecuador)

Plataforma educativa web (HTTPS y PWA) diseñada para colegios del Ecuador (1ro a 3ro de Bachillerato General Unificado — BGU). Ayuda a los docentes a crear y adaptar ejercicios matemáticos de razonamiento lógico tipo **PISA** en segundos dentro de la estructura ministerial **ERCA** (Experiencia, Reflexión, Conceptualización y Aplicación), y ofrece a los estudiantes un **Tutor Socrático de IA** con candado anti-copia que guía paso a paso con preguntas y pistas graduales sin entregar jamás la respuesta final.

---

## 📌 El Problema Validado en Campo

* **Brecha de razonamiento (PISA):** El **80 %** de los estudiantes ecuatorianos se ubica bajo el Nivel 2 en Matemáticas en PISA y solo el **17,4 %** alcanza el desempeño básico.
* **Sobrecarga operativa docente:** Los profesores invierten hasta **10 horas semanales** fuera de horario buscando y adaptando material a mano para aulas de **35 a 40 estudiantes**.
* **Validación con docentes reales:** En nuestro estudio de campo con **28 de 30 docentes encuestados (93 % de cobertura)**, el **78,6 % (22/28)** adapta ejercicios con frecuencia y el **85,7 % (24/28)** calificó como útil o muy útil nuestra orientación tipo PISA.
* **Privacidad de menores (*Zero-PII*):** Los estudiantes ingresan únicamente con un código PIN de aula de 6 caracteres (ej. `PISA26`), sin crear cuenta ni entregar nombre, correo o teléfono.

---

## 👥 Equipo y Propiedad del Código

| Integrante | Rol | Responsabilidad Principal |
| :--- | :--- | :--- |
| **Ariel Fabricio Chacha Pilco** | Scrum Master, Tech Lead, Frontend e IA | `src/`, `public/`, `api/`, `index.html`, configuración de Vite y Vercel |
| **Melissa Dayana Molina Sierra** | Product Owner, UX/UI | Sistema de diseño y validación de usabilidad |
| **Joan Sebastian Santacruz Villamarin** | Backend y Base de Datos | [`supabase/`](supabase) (PostgreSQL 3FN, RLS, funciones RPC y migraciones) |

---

## 🏛️ Arquitectura Técnica (MVC + Serverless BFF + Supabase v2.1.0)

* **Capa de Modelos (`src/models/`):**
  * Tipos de dominio ([`types.ts`](src/models/types.ts)), datos semilla ([`seedData.ts`](src/models/seedData.ts)) y estado compartido de sesión docente ([`sesionDocente.ts`](src/models/sesionDocente.ts)).
* **Capa de Servicios y Controladores (`src/services/`):**
  * [`dbService.ts`](src/services/dbService.ts): Controladores conectados a Supabase PostgreSQL (`authController`, `ejerciciosController`, `planificacionesController`, `aulasController`, `estudianteSocraticoController`, `metricasController`, `reporteController`, `adminController`) con respaldo local determinista.
  * [`aiService.ts`](src/services/aiService.ts): Cliente hacia la función serverless `/api/ai` con *timeout* y *fallback* local determinista.
  * [`pinService.ts`](src/services/pinService.ts): Generación criptográfica (`crypto.getRandomValues`) y validación de códigos PIN de 6 caracteres.
* **Capa Serverless (`api/`):**
  * [`ai.ts`](api/ai.ts): Único punto que se comunica con Google Gemini (`GEMINI_API_KEY` en el servidor). Aloja los *system prompts* (incluido el candado pedagógico anti-copia), valida entradas, verifica el origen, limita peticiones por IP y tipo de tarea, y borra datos personales antes de enviar texto al modelo.
  * [`usuarios.ts`](api/usuarios.ts): Única pieza con la clave `SUPABASE_SERVICE_ROLE_KEY`. Crea cuentas docentes con contraseña temporal de un solo uso y calcula las métricas de uso para administración.
* **Capa de Vistas (`src/views/`):**
  * [`App.tsx`](src/App.tsx) solo enruta y carga cada pantalla bajo demanda (`React.lazy` + `<Suspense>`): [`LandingPage`](src/views/LandingPage.tsx), [`PortalAcceso`](src/views/PortalAcceso.tsx), [`PanelDocente`](src/views/PanelDocente.tsx), [`AsistenteDocente`](src/views/AsistenteDocente.tsx), [`EditorGuia`](src/views/EditorGuia.tsx), [`PlanificadorErca`](src/views/PlanificadorErca.tsx), [`ZonaEstudiante`](src/views/ZonaEstudiante.tsx), [`RetoColegio`](src/views/RetoColegio.tsx), [`SimuladorAdmision`](src/views/SimuladorAdmision.tsx), [`ReporteInstitucional`](src/views/ReporteInstitucional.tsx), [`PanelAdministracion`](src/views/PanelAdministracion.tsx), [`CrearClave`](src/views/CrearClave.tsx) y [`RestablecerClave`](src/views/RestablecerClave.tsx).
* **Base de datos (`supabase/`):**
  * [`schema.sql`](supabase/schema.sql) es la fuente de verdad del esquema; [`migrations/`](supabase/migrations) guarda los cambios aplicados sobre una base existente, con fecha en el nombre.

---

## 🚀 Instalación y Comandos (`pnpm`)

### Prerrequisitos
* Node.js 20+ y **pnpm** (fijado en `pnpm-lock.yaml`).

```bash
pnpm install             # instalar dependencias respetando pnpm-lock.yaml
pnpm dev                 # servidor de desarrollo local (incluye /api/ai)
pnpm typecheck           # verificación estática de tipos (tsc --noEmit)
pnpm build               # compilación de producción (tsc --noEmit + vite build)
```

### Variables de Entorno (`.env`)
Copia `.env.example` en `.env`:
* `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`: URL y clave pública `anon` del proyecto Supabase.
* `GEMINI_API_KEY`: Clave privada de Google Gemini (leída únicamente en el servidor por `api/ai.ts`, **sin** prefijo `VITE_`).
* `SUPABASE_SERVICE_ROLE_KEY`: Clave de servicio de Supabase (solo servidor, la usa `api/usuarios.ts`). Da control total de la base: nunca lleva prefijo `VITE_` ni se sube al repositorio.

---

## 🔑 Accesos de prueba

| Perfil | Cómo entrar |
| :--- | :--- |
| **Estudiante (Cero PII)** | PIN **`PISA26`** en la página de inicio (`/`) o en `/portal`. No pide ningún dato personal. |
| **Docente** | Cuenta de prueba en `/portal` → *Acceso Docentes*. El equipo entrega las credenciales al evaluador de forma privada. |
| **Administración** | No existe una cuenta pública. Los administradores se promueven con el procedimiento de [`supabase/migrations/20261027_admin_politicas_rls.sql`](supabase/migrations/20261027_admin_politicas_rls.sql) y reciben una contraseña temporal. |

Las contraseñas nunca se publican en este repositorio.

---

## 📄 Licencia

Distribuido bajo la Licencia MIT. Consulta el archivo [`LICENSE`](LICENSE) para más detalles.
