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
| **Ariel Fabricio Chacha Pilco** | Scrum Master, Tech Lead, Frontend e IA | `src/`, `public/`, `api/`, `index.html`, configuración de Vite y de Cloudflare Workers |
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
* **Despliegue (Cloudflare Workers):**
  * [`worker/index.ts`](worker/index.ts): Entrada del Worker. Sirve la app compilada (`dist/`) y dirige `/api/ai` y `/api/usuarios` a las mismas funciones de `api/`. Un cron diario mantiene activo el proyecto gratuito de Supabase.
  * [`wrangler.jsonc`](wrangler.jsonc): Configuración del Worker publicado en https://app.ecdulearn.workers.dev y de los secretos que exige.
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
pnpm typecheck           # verificación estática de tipos (app y Worker)
pnpm build               # compilación de producción (tipos + vite build)
pnpm cf:dev              # compilar y probar el Worker de Cloudflare en local
pnpm cf:deploy           # compilar y publicar en Cloudflare Workers
```

### Variables de Entorno (`.env`)
Copia `.env.example` en `.env`:
* `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`: URL y clave pública `anon` del proyecto Supabase.
* `GEMINI_API_KEY`: Clave privada de Google Gemini (leída únicamente en el servidor por `api/ai.ts`, **sin** prefijo `VITE_`).
* `SUPABASE_SERVICE_ROLE_KEY`: Clave de servicio de Supabase (solo servidor, la usa `api/usuarios.ts`). Da control total de la base: nunca lleva prefijo `VITE_` ni se sube al repositorio.

En Cloudflare, las claves del servidor se cargan como secretos con `wrangler secret put <NOMBRE>`: `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` y `SUPABASE_ANON_KEY`. El despliegue falla si falta alguna.

---

## 🔑 Accesos de prueba

| Perfil | Cómo entrar |
| :--- | :--- |
| **Estudiante (Cero PII)** | PIN **`PISA26`** en la página de inicio (`/`) o en `/portal`. No pide ningún dato personal. |
| **Docente** | Cuenta de prueba en `/portal` → *Acceso Docentes*. El equipo entrega las credenciales al evaluador de forma privada. |
| **Administración** | No existe una cuenta pública. Los administradores se promueven con el procedimiento de [`supabase/migrations/20261027_admin_politicas_rls.sql`](supabase/migrations/20261027_admin_politicas_rls.sql) y reciben una contraseña temporal. |

Las contraseñas nunca se publican en este repositorio.

---

## 🌐 Versión publicada y materiales

| Recurso | Enlace |
| :--- | :--- |
| **Aplicación publicada** | https://app.ecdulearn.workers.dev |
| **Manual de usuario (PDF)** | [`public/manual/Manual_Usuario_ECduLearn.pdf`](public/manual/Manual_Usuario_ECduLearn.pdf) · en la app: https://app.ecdulearn.workers.dev/manual/Manual_Usuario_ECduLearn.pdf |
| **Video de demostración** | _Se agrega el enlace al publicar el video._ |
| **Business Model Canvas (diciembre 2026)** | [`entregables/Equipo_ECduLearn_BMC_v2.pdf`](entregables/Equipo_ECduLearn_BMC_v2.pdf) |
| **Plan financiero (Excel)** | [`entregables/PE_ECduLearn_Equipo.xlsx`](entregables/PE_ECduLearn_Equipo.xlsx) |

---

## 📊 Plan financiero

| Indicador | Valor |
| :--- | :--- |
| Precio (tentativo) | USD 8 por docente activo al mes, pagado por el colegio |
| Costos fijos (fase comercial) | USD 116,24 al mes (el piloto hoy cuesta USD 0) |
| Costo variable por docente | USD 0,648 al mes (IA ≈ 0,248 + pasarela de pago 5 %) |
| Margen de contribución | USD 7,352 por docente |
| Punto de equilibrio | 16 docentes que pagan (≈ 3 a 4 colegios) |
| VAN a 3 años (tasa 15 %, contando las horas del equipo) | USD 7 688,15 |
| TIR (contando las horas del equipo) | 131,68 % |

El precio, el consumo de IA y el crecimiento son supuestos del equipo, a validar con los colegios.

---

## 🔒 Protección de datos personales

ECduLearn cumple la Ley Orgánica de Protección de Datos Personales del Ecuador (2021) con el principio de minimización: solo guarda lo indispensable para que funcione.

| Dato | Para qué se usa | Dónde se guarda | Quién lo ve | Cómo se borra |
| :--- | :--- | :--- | :--- | :--- |
| Docente: nombre, correo, contraseña, rol, asignatura y último acceso | Iniciar sesión y mostrar su panel | Supabase Auth (contraseña con hash, nunca en texto plano) y PostgreSQL | El docente y la administración de su institución | El docente borra su cuenta en **Ajustes** |
| Ejercicios y planificaciones ERCA | Trabajo del docente | PostgreSQL en Supabase, protegido con Row Level Security | El docente dueño y su institución | El docente los elimina desde su panel |
| Alias anónimo del estudiante y PIN de aula | Entrar al aula | Tabla de sesiones anónimas | El docente del aula, solo en cifras agregadas | La administración ejecuta la purga de sesiones de más de 365 días ([`fn_purgar_datos_anonimos`](supabase/schema.sql)) |
| Avance, pistas usadas e intentos | Saber en qué paso se bloquea el estudiante | PostgreSQL, sin nombre ni contacto | El docente del aula | Junto con la sesión anónima |
| Mensajes del estudiante con el tutor | Mostrar al docente los resultados del grupo | PostgreSQL; se procesan con Google Gemini fuera del Ecuador | El docente del aula | Junto con la sesión anónima |

* **Estudiantes (menores de edad):** antes de entrar aceptan un acuerdo («Tengo 15 años o más y acepto…») que explica qué se guarda. No entregan nombre, correo, teléfono ni foto. Entran solo con el PIN de aula de 6 caracteres y reciben un alias anónimo. No escriben directamente en tablas: todo pasa por funciones RPC con token de sesión, y la respuesta correcta nunca llega al navegador.
* **Texto enviado a la IA:** la función del servidor borra correos, teléfonos y cédulas antes de enviar el texto a Google Gemini, y nunca envía el nombre, el correo ni el colegio del usuario. La clave de la IA vive solo en el servidor. El proyecto usa hoy el plan gratuito de la API de Gemini; en ese plan Google puede conservar los textos y usarlos para mejorar sus servicios, según sus [términos de la API](https://ai.google.dev/gemini-api/terms).
* **Servicios que tratan los datos:** Cloudflare (aloja la app y las funciones del servidor), Supabase (base de datos y cuentas) y Google Gemini (IA). Los tres funcionan fuera del Ecuador. Los registros del Worker no guardan el contenido de las peticiones.
* **Transporte:** todo el tráfico viaja por HTTPS.
* Para estudiantes menores de 15 años, el consentimiento lo da su representante legal a través de la institución.
* **Docentes:** aceptan el acuerdo de privacidad en el primer ingreso y pueden consultarlo después desde su panel.

---

## 🎓 Créditos

Proyecto académico de Emprendimiento Tecnológico (NRC 2667), PUCE, 2026. No es un producto oficial de la PUCE.

* **Profesor tutor:** Ing. Francisco Rodríguez, MsC.
* **Organización aliada:** Fe y Alegría (aprendizaje-servicio).
* **Equipo:** Ariel Fabricio Chacha Pilco, Melissa Dayana Molina Sierra y Joan Sebastian Santacruz Villamarin.

---

## 📄 Licencia

Distribuido bajo la Licencia MIT. Consulta el archivo [`LICENSE`](LICENSE) para más detalles.
