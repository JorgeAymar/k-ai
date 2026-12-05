/** Pantalla Hoy, Diario, detalle de comida y componentes compartidos (navegación, agua, presupuesto, PWA). */
export const today = {
  greeting: { morning: "Buenos días", afternoon: "Buenas tardes", evening: "Buenas noches" },
  // Iniciales de la tira semanal (lunes a domingo).
  dow: { mon: "L", tue: "M", wed: "X", thu: "J", fri: "V", sat: "S", sun: "D" },
  week: "Semana", prevWeek: "Semana anterior", nextWeek: "Semana siguiente",
  consumed: "Consumidas", dailyMax: "Máx. diario",
  kcalLeft: "kcal disponibles", kcalOver: "kcal sobre el máximo",
  overDaily: "Pasaste tu máximo diario por {kcal}. Lo compensamos en tu presupuesto semanal.",
  nearDaily: "Estás cerca de tu máximo diario: te quedan {kcal}. Elige algo ligero.",
  macroLabel: { protein: "Proteína", carbs: "Carbos", fat: "Grasas" },
  macroOf: "de {max} g",
  mealsToday: "Comidas de hoy", mealsOfDay: "Comidas del día", add: "+ Agregar",
  emptyTitle: "Registra tu primera comida", emptyHint: "Toma una foto y la IA hace el resto",
  // Abreviaturas de macros en las etiquetas de cada comida.
  macroAbbr: { protein: "P", carbs: "C", fat: "G" },
  water: { title: "Agua", glass: "vaso", glasses: "vasos", glassN: "{n} vaso", glassesN: "{n} vasos" },
  budget: {
    title: "Esta semana", range: "Lun a dom", ofMax: "de {max} kcal máx.",
    whenToday: "hoy", whenDays: "los próximos {n} días",
    over: "Superaste el máximo semanal por {kcal}. Sin culpa: mañana es un buen día para volver al plan.",
    under: "Vas por debajo de tu plan esta semana. Mantén tu máximo de {perDay} {when}: no hace falta comer de más para compensar.",
    left: "Te quedan {kcal} esta semana. Para no pasarte: máximo {perDay} {when}.",
    kcalPerDay: "{n} kcal/día",
  },
  diary: {
    title: "Diario", subtitle: "Todo lo que comiste, día por día y a qué hora.",
    empty: "Aún no hay comidas registradas", logMeal: "Registrar comida", older: "Ver días anteriores",
  },
  meal: {
    name: "Nombre de la comida", date: "Fecha", time: "Hora",
    nameRequired: "Escribe un nombre para la comida.", nameTooLong: "El nombre admite hasta 120 caracteres.",
    pickDateTime: "Elige la fecha y la hora.", futureDate: "La fecha no puede estar en el futuro.",
    futureDateTime: "La fecha y hora no pueden estar en el futuro.",
    checkDate: "Revisa la fecha.", checkTime: "Revisa la hora.", pickType: "Elige el tipo de comida.", checkData: "Revisa los datos.",
    saveError: "No pudimos guardar los cambios. Intenta de nuevo.",
    saveChanges: "Guardar cambios", deleteMeal: "Eliminar comida",
    confirmDelete: "¿Eliminar esta comida? No se puede deshacer.",
    confirmDeleteWithPhoto: "¿Eliminar esta comida y su foto? No se puede deshacer.",
  },
  scanMeal: "Escanear comida",
  pwa: {
    install: "Instalar", title: "Instala K-AI",
    iosHint: "Toca {icon} y luego “Agregar a inicio”.", androidHint: "Ábrela como app, a pantalla completa.",
  },
};
