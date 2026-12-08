# Revisión de accesibilidad de K-AI (8 de diciembre de 2026)

## En pocas palabras

Revisamos la app funcionando, en tamaño de teléfono (390 x 844), contra los puntos básicos del estándar WCAG 2.1 nivel AA. La base es buena: casi todo se puede recorrer con teclado, los botones principales son grandes y se permite el zoom. Lo más importante por corregir: la pantalla se descuadra con letra grande, las ventanas emergentes no se manejan bien con teclado y lector de pantalla, y muchos avisos no se anuncian.

| Severidad | Cantidad |
|---|---|
| Alta | 5 |
| Media | 9 |
| Baja | 5 |
| **Total** | **19** |

**Severidad:** Alta = impide o complica mucho usar la app a algunas personas. Media = molesta o confunde. Baja = detalle de pulido.
**Esfuerzo:** Bajo = horas. Medio = 1 a 2 días.

**Avisos sobre la vigencia**
- Mientras revisábamos, otro equipo estaba cambiando la app (agua, encabezados, confirmaciones, fecha y hora). La última pasada es de las 13:00 a 13:05. Lo que no pudimos volver a confirmar dice **"verificar tras cambios"**.
- Después de las mediciones **se quitó el acceso con contraseña**. Los resultados de las pantallas de contraseña ya no aplican y no se incluyen como hallazgos. Conviene revisar de nuevo la pantalla de entrada.
- No se probó con un lector de pantalla real (VoiceOver o TalkBack) ni en un teléfono físico. Se recomienda hacerlo.

## Estado tras las correcciones (8 de diciembre)

Los 19 hallazgos están corregidos en local (sin desplegar). Cada uno tiene su estado abajo; el resto del texto describe cómo estaba antes. Verificado con la comprobación de tipos, las 340 pruebas unitarias y un navegador automatizado con cuentas de prueba ya borradas. No se ejecutó la suite completa de Playwright, no se repitió axe y sigue pendiente la prueba con lector de pantalla y teléfono físico.

## Hallazgos de severidad Alta

### A11Y-01. Con letra grande o zoom, la pantalla se sale por los lados
- **Pantalla:** Hoy, Perfil (sobre todo); también Escanear, Progreso, Privacidad y Objetivo.
- **Problema:** quien usa letra grande ve cifras encimadas, textos cortados y botones fuera de la pantalla.
- **Evidencia:** con texto al 200 %, Hoy ocupa 600 px de ancho en una pantalla de 390 y Perfil 531 (los idiomas EN y PT y el interruptor del correo quedan fuera; "1,800" y "68.0" se enciman). Escanear 512. Con ancho de 320 px, Hoy ocupa 359 (se corta "Máx. diario").
- **Recomendación:** permitir que las filas pasen a una segunda línea, que las tres cifras se apilen cuando no quepan, que el anillo de calorías se encoja y que la tira de días reparta el ancho disponible.
- **Esfuerzo:** Medio.
- **Estado (8 dic):** Corregido. Comprobado con texto al 200 % (390 y 320 px) y a 320 px en Hoy, Progreso (incluidas "máximo recomendado" e "historial de peso"), Diario, Perfil, Privacidad, comida, Escanear, Revisar, Objetivo, Admin, Actividad y entrada: sin desplazamiento lateral. A 320 px con 200 % algunas palabras se parten en dos líneas (por ejemplo "Describir").

### A11Y-02. La ventana "Agregar alimento" no retiene el foco ni se cierra con Escape
- **Pantalla:** Revisar comida.
- **Problema:** con teclado o lector de pantalla se puede salir de la ventana y seguir navegando por detrás, sin darse cuenta.
- **Evidencia:** tras los resultados, el tabulador pasa al menú inferior y a la pantalla de atrás. Escape no la cierra. Al cerrarla, el foco se pierde (vuelve al inicio). No está identificada como ventana de diálogo.
- **Recomendación:** convertirla en un diálogo real (por ejemplo con el elemento `<dialog>`): foco dentro, Escape para cerrar y regreso al botón "Agregar ingrediente".
- **Esfuerzo:** Bajo a Medio.
- **Estado (8 dic):** Corregido. Es un `<dialog>` modal: el foco entra al buscador, no sale con Tab, Escape cierra y el foco vuelve a "Agregar ingrediente".

### A11Y-03. Las confirmaciones de borrado o bloqueo no reciben el foco
- **Pantalla:** detalle de comida, Admin, Privacidad (y las demás que usan la misma tarjeta de confirmación).
- **Problema:** al pulsar "Eliminar", una persona ciega no se entera de que apareció una confirmación.
- **Evidencia:** en Admin el foco se queda en el icono de papelera; en la comida y en "Eliminar mi cuenta" el foco se pierde. Escape no cierra. Tras "Cancelar" el foco vuelve al inicio de la página.
- **Recomendación:** al abrir, llevar el foco a "Cancelar"; Escape cancela; al cerrar, devolver el foco al botón original. Se arregla una vez en el componente común.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido en la tarjeta común: foco en "Cancelar", Escape cancela y el foco vuelve al botón que la abrió.

### A11Y-04. El selector de tipo de comida no tiene nombre
- **Pantalla:** Revisar comida y detalle de comida.
- **Problema:** el lector de pantalla dice solo "lista desplegable, Desayuno", sin explicar qué es.
- **Evidencia:** la herramienta automática (axe) lo marca como crítico (`select-name`) en ambas pantallas.
- **Recomendación:** ponerle una etiqueta "Tipo de comida", como la que ya tienen Fecha y Hora.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Etiqueta visible "Tipo de comida" en Revisar y en el detalle.

### A11Y-05. Muchos avisos y errores no se anuncian
- **Pantalla:** Escanear y Describir, Revisar, detalle de comida, Progreso (peso), Objetivo, Admin (invitaciones), Privacidad. **Verificar tras cambios.**
- **Problema:** una persona ciega no sabe que falló el análisis, que la comida tiene un error o que la foto se está analizando.
- **Evidencia:** esos mensajes aparecen como texto simple, sin marca de aviso. Los pasos "Identificando, Estimando..." tampoco se anuncian. En la última pasada ya existe una zona de avisos general (vacía al cargar); no comprobamos qué mensajes la usan.
- **Recomendación:** marcar los errores como alerta y los progresos ("Analizando", "Guardado", "Copiado", número de resultados de búsqueda) como estado.
- **Esfuerzo:** Medio.
- **Estado (8 dic):** Revisado y corregido. La zona general solo cubría los avisos emergentes (agua, perfil, peso, guardado); los errores en línea y los pasos del análisis no se anunciaban. Ahora son alertas o estados. Falta probar con un lector de pantalla real.

## Hallazgos de severidad Media

### A11Y-06. Textos de color con poco contraste
- **Pantalla:** Hoy, Progreso, Privacidad, Revisar, Admin, Actividad, Objetivo, detalle de comida.
- **Problema:** cuesta leerlos con sol o con baja visión. El mínimo es 4.5 a 1.
- **Evidencia:** azul sobre azul claro 4.07 (avisos de Hoy y Privacidad); rojo sobre fondo gris 4.25 ("Eliminar comida"); rojo sobre rosa 4.09 (errores); naranja sobre naranja claro 4.04 ("Bloquear", "Rechazado"); naranja sobre gris 4.12; gris sobre lima claro 4.37 ("Consumidas"); gris en pestañas de Progreso 4.34.
- **Recomendación:** oscurecer un poco los colores de texto (en `globals.css`): azul cerca de `#1f65a3`, rojo `#b82f2f`, naranja `#a84515`, gris `#5f645d`. Volver a medir.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Colores oscurecidos en `globals.css`; los pares señalados quedan entre 5.2 y 5.9 (calculado a partir de los colores).

### A11Y-07. Campos, interruptor y barras casi invisibles
- **Pantalla:** todas las que tienen formularios; Perfil, Hoy, Progreso.
- **Problema:** no se distingue dónde escribir, si el correo diario está activado ni cuánto avanzó una barra. El mínimo es 3 a 1.
- **Evidencia:** campo contra fondo 1.11; interruptor apagado 1.20 y encendido 1.88; barra lima contra su fondo 1.56; línea de peso 1.88; barras de macros naranja 2.22 y verde 2.34.
- **Recomendación:** borde gris visible en los campos, un gris más oscuro para el interruptor apagado y un verde más oscuro para líneas y barras.
- **Esfuerzo:** Bajo a Medio.
- **Estado (8 dic):** Corregido. Borde visible en campos (3.4 o más), interruptor y barras en verde oscuro o gris medio (3.4 o más).

### A11Y-08. El indicador de "dónde estoy" con teclado es muy débil o no existe
- **Pantalla:** formularios; nombre de la comida (Revisar y detalle) y gramos.
- **Problema:** quien navega con teclado no ve en qué campo está.
- **Evidencia:** el borde lima de los campos tiene contraste 1.69 a 1.88. El nombre de la comida no muestra ningún borde al recibir el foco. Los botones sí muestran un anillo azul correcto (5.37).
- **Recomendación:** usar el mismo anillo oscuro de 2 px en todos los controles.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Un mismo anillo de 2 px en todos los controles (blanco sobre fondos oscuros).

### A11Y-09. Las opciones elegidas solo se distinguen por el color
- **Pantalla:** Objetivo (sexo, actividad, meta), Escanear (Foto/Describir), Revisar (porción), Progreso (Semana/Mes), menú inferior.
- **Problema:** el lector de pantalla no dice cuál está seleccionada.
- **Evidencia:** esos botones no declaran su estado (revisión del código y de la página).
- **Recomendación:** declarar "seleccionado" en los botones y "página actual" en el menú y las pestañas.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Estado "seleccionado" en las opciones y "página actual" en el menú y en los rangos.

### A11Y-10. Al cambiar de paso, el foco se pierde
- **Pantalla:** Objetivo (asistente) y entrada con código.
- **Problema:** el lector de pantalla no anuncia la pregunta nueva y hay que recorrer todo otra vez.
- **Evidencia:** tras "Continuar", el foco queda en la página en general. La barra de avance no dice "paso 2 de 6".
- **Recomendación:** llevar el foco al título del paso y añadir el texto "Paso X de Y".
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. En Objetivo el foco va al título del paso y se muestra "Paso X de Y". En la entrada con código el foco queda en el campo, que ahora lee a qué correo se envió (esta pantalla no se probó en el navegador para no enviar correos).

### A11Y-11. El aviso "Instala K-AI" tapa contenido y queda al final del recorrido
- **Pantalla:** Hoy y demás con menú.
- **Problema:** con teclado, el foco pasa por elementos escondidos detrás del aviso, y para cerrarlo hay que recorrer toda la página.
- **Evidencia:** "Agregar", la comida y los 8 vasos quedaron tapados al recibir el foco. Escape no lo cierra. "Instalar" mide 40 px de alto.
- **Recomendación:** cerrar con Escape, colocarlo antes en el orden y dejar espacio para que no tape.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. El aviso ya estaba dentro de la página, arriba (no tapa contenido); ahora además se cierra con Escape y "Instalar" mide 44 px.

### A11Y-12. Los gráficos de Progreso no se entienden sin verlos
- **Pantalla:** Progreso.
- **Problema:** una persona ciega no obtiene los pesos ni las calorías por día.
- **Evidencia:** el gráfico de peso tiene solo un título genérico; las barras son porcentajes sueltos y letras de día. **Verificar tras cambios.**
- **Recomendación:** añadir un resumen en texto (inicial, actual, meta) y una descripción por barra ("lunes: 1,750 kcal, 97 % del máximo").
- **Esfuerzo:** Medio.
- **Estado (8 dic):** Revisado y corregido. El gráfico de peso dice inicial, actual y meta; las barras tienen una lista equivalente para lector de pantalla. El historial de peso ya era texto.

### A11Y-13. El menú de la foto de perfil no funciona como menú
- **Pantalla:** Perfil. **Verificar tras cambios** (no se pudo repetir la prueba).
- **Problema:** al abrirlo el foco no entra, las flechas no hacen nada y Escape no lo cierra.
- **Evidencia:** medido en la primera pasada.
- **Recomendación:** foco en la primera opción, Escape para cerrar; o quitar el rol de "menú" y dejar botones normales.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Confirmado y corregido. El foco entra al menú, flechas para moverse, Escape y Tab lo cierran.

### A11Y-14. Campos que solo tienen texto de ejemplo
- **Pantalla:** Admin (invitación), alimento personalizado (nombre), buscador de alimentos, Perfil (nombre), Eliminar cuenta, Describir.
- **Problema:** al empezar a escribir desaparece la pista; el texto de ejemplo además se lee poco.
- **Evidencia:** contraste del ejemplo 3.34 a 3.52. En Admin, el texto desactivado "Escribe un correo para poder enviarla" tiene 2.01.
- **Recomendación:** etiqueta visible encima de cada campo y ejemplo en un gris más oscuro.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Etiqueta visible o título asociado en todos los campos señalados; ejemplo en gris más oscuro. El texto de la invitación ya no se ve atenuado.

## Hallazgos de severidad Baja

### A11Y-15. Algunos botones y enlaces miden menos de 44 px
- **Pantalla y medidas (alto en px):** enlaces de fecha del Diario 28; "Buscar alimento" en Hoy 20; identificadores en Actividad 17; Foto/Describir 36; ejemplos de Describir 36; Semana/Mes y "Registrar peso" 36; idiomas 36 e interruptor 32 en Perfil; nombre en Perfil 28; porciones 42; política de privacidad 40; "Cerrar sesión en todos" 36.
- **Nota:** 44 px es la recomendación para dedos (nivel AAA y guías de Apple); no es obligatorio en AA.
- **Recomendación:** altura mínima de 44 px.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Los controles señalados miden al menos 44 px.

### A11Y-16. Casi todas las pestañas se llaman "K-AI"
- **Pantalla:** Hoy, Diario, Progreso, Perfil, Admin y otras.
- **Evidencia:** mismo título en todas; solo Privacidad pública y Consentimiento tienen título propio.
- **Recomendación:** "Diario · K-AI", etc.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Cada pantalla tiene su título ("Diario · K-AI", etc.), en los tres idiomas.

### A11Y-17. Encabezados y zonas sin identificar
- **Pantalla:** detalle de comida (sin título principal); Revisar y Escanear (tampoco); Perfil y Actividad tienen dos zonas de navegación sin nombre que las distinga.
- **Recomendación:** añadir título principal (puede ser invisible) y nombrar las zonas.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Título principal invisible en comida, Revisar y Escanear; zonas de navegación con nombre.

### A11Y-18. La tira de la semana dice poco
- **Pantalla:** Hoy.
- **Evidencia:** se lee "L 7"; el punto que indica que hay comidas es solo color. Los días futuros se ven muy tenues (1.94; están desactivados, así que no es obligatorio).
- **Recomendación:** nombre completo: "lunes 7 de diciembre, con comidas".
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Cada día se lee completo, con "con comidas" cuando corresponde.

### A11Y-19. Selector de idioma del perfil y vasos de agua
- **Pantalla:** Perfil y Hoy. **Verificar tras cambios** (agua).
- **Evidencia:** el selector de idioma se anuncia como opciones de radio pero las flechas no cambian de opción. Los vasos vacíos se ven con contraste 1.67 (medido antes del cambio).
- **Recomendación:** usar botones con estado "seleccionado"; oscurecer el vaso vacío.
- **Esfuerzo:** Bajo.
- **Estado (8 dic):** Corregido. Las flechas cambian de idioma (se mantienen como opciones de radio). Vaso vacío más oscuro (3.4).

## Lo que está bien

- El idioma de la página está declarado y se permite ampliar con los dedos.
- El orden del tabulador es lógico en las pantallas principales y los botones muestran un anillo de foco visible.
- Los campos de fecha y hora se pueden recorrer con teclado sin quedar atrapado, y ahora tienen etiqueta visible.
- La mayoría de botones con solo icono tienen nombre (volver, cerrar, tomar foto, galería, vasos, quitar alimento).
- Los errores de la entrada con código se anunciaban como alerta y el foco quedaba en el campo. **Verificar tras quitar la contraseña.**
- El buscador de alimentos pone el cursor en el campo al abrirse.
- El texto principal y el texto sobre botones lima activos tienen buen contraste.
- La mayoría de pantallas no se desbordan en Revisar, detalle de comida, Diario y Admin a 320 px (solo nombres largos abreviados).
- La barra inferior y los botones principales tienen buen tamaño táctil.

## Cómo se midió

Navegador automatizado (Chrome) sobre la app local, con cuentas de prueba temporales que se borraron al terminar. No se usó la cuenta de administrador real ni se cambió código. Herramientas: axe-core, medición de contraste y tamaños sobre la pantalla, recorrido con tabulador, anchos de 320 y 195 px (equivale a zoom 200 %) y texto al 200 %. La pantalla de revisión se probó con una comida simulada, sin usar la inteligencia artificial.
