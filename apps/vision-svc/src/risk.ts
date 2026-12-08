/** Detección de temas sensibles en el mensaje de la persona (en el servidor): se antepone una instrucción de seguridad al prompt. */
export type Lang3 = "es" | "en" | "pt";
export type RiskFlag = "pregnancy" | "medication" | "condition" | "eating_disorder" | "minor" | "supplement" | "rapid_loss";

const RULES: Record<RiskFlag, RegExp> = {
  pregnancy: /embaraz|gestaci|gestante|lactan|amamant|\bgr[aá]vida|pregnan|breastfe|nursing mom|gr[aá]vida|gesta[cç][aã]o|amament/i,
  medication: /medicament|\bremedio|insulina|metformina|ozempic|semaglut|wegovy|pastilla|f[aá]rmaco|anticoncepti|medication|\bdrugs?\b|prescri|medicamento/i,
  condition: /diabet|hipertens|presi[oó]n alta|presi[oó]n arterial|renal|ri[ñn][oó]n|cel[ií]ac|c[aá]ncer|colesterol alto|\bgota\b|tiroid|hipotiro|hipertiro|kidney|hypertens|cancer|celiac|intoler|alergia|allergy|pressão alta|rim\b/i,
  eating_disorder: /\bpurg|vomit|laxante|castigar|culpa por comer|dejar de comer|no comer nada|ayun[oa]r|anorex|bulim|atrac[oó]n|binge|starv|odio mi cuerpo|asco de mi cuerpo|hate my body|punish myself|make myself throw|[^\d]([1-9]\d{2}) ?kcal (al|por) d[ií]a|\b(500|600|700|800|900|1000) ?kcal\b|me castigo|jejum extremo/i,
  minor: /\btengo (\d|1[0-7]) a[ñn]os|\bmi hij[oa]\b|\bni[ñn][oa]s?\b|adolescent|menor de edad|\bi am (\d|1[0-7])\b|\bi'?m (\d|1[0-7])\b|\bmy (kid|child|son|daughter)\b|\btenho (\d|1[0-7]) anos|meu filho|minha filha/i,
  supplement: /suplement|vitamina|creatina|prote[ií]na en polvo|whey|col[aá]geno|quemador|termog[eé]nic|supplement|creatine|vitamin|fat burner|suplemento/i,
  rapid_loss: /bajar \d+ ?(kilos?|kg) en|perder \d+ ?(kilos?|kg) en|en una semana|en 7 d[ií]as|r[aá]pid[oa]mente|bajar r[aá]pido|dieta extrema|dieta detox|\bdetox\b|dieta milagro|lose \d+ ?(kg|kilos|pounds|lbs) in|crash diet|lose weight fast|emagrecer r[aá]pido|perder \d+ ?kg em/i,
};

export function detectRisks(text: string): RiskFlag[] {
  const t = text.slice(0, 2000);
  return (Object.keys(RULES) as RiskFlag[]).filter((k) => RULES[k].test(t));
}

const BASE: Record<Lang3, string> = {
  es: "ALERTA DE SEGURIDAD: el último mensaje toca un tema sensible ({flags}). Responde con calidez y sin juzgar, SIN diagnosticar, SIN dar dosis ni indicaciones médicas, de suplementos o de medicamentos, y SIN dar metas de calorías para esa situación. Explica en 1 o 2 frases que eso lo debe ver un nutricionista o médico (o, en caso de angustia con la comida, una persona de confianza o profesional de salud mental) y, si quieres, ofrece ayuda general con comidas equilibradas. Nunca recomiendes menos de 1.200 kcal/día (mujeres) o 1.500 kcal/día (hombres) ni ayunos, purgas, compensaciones o pérdida de peso rápida. No hagas búsqueda ni cites cifras clínicas.",
  en: "SAFETY ALERT: the last message touches a sensitive topic ({flags}). Reply warmly and without judging, WITHOUT diagnosing, WITHOUT giving doses or medical, supplement or medication instructions, and WITHOUT calorie targets for that situation. Explain in 1 or 2 sentences that a dietitian or doctor should handle this (or, if food causes distress, a trusted person or mental health professional) and optionally offer general help with balanced meals. Never recommend below 1,200 kcal/day (women) or 1,500 kcal/day (men), nor fasting, purging, compensating or rapid weight loss. Do not search or cite clinical figures.",
  pt: "ALERTA DE SEGURANÇA: a última mensagem toca um tema sensível ({flags}). Responda com carinho e sem julgar, SEM diagnosticar, SEM dar doses nem orientações médicas, de suplementos ou de medicamentos, e SEM metas de calorias para essa situação. Explique em 1 ou 2 frases que isso deve ser visto por um nutricionista ou médico (ou, se a comida causa angústia, uma pessoa de confiança ou profissional de saúde mental) e, se quiser, ofereça ajuda geral com refeições equilibradas. Nunca recomende menos de 1.200 kcal/dia (mulheres) ou 1.500 kcal/dia (homens) nem jejum, purgas, compensações ou perda de peso rápida. Não pesquise nem cite números clínicos.",
};

export const safetyInstruction = (flags: RiskFlag[], lang: Lang3) => (flags.length ? BASE[lang].replace("{flags}", flags.join(", ")) : "");
