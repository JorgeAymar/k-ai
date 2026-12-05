/** Alimentos comunes por 100 g (USDA SR Legacy, redondeado). Respuesta instantánea y sin red. */
export type Per100 = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
type Food = { en: string; es: string; alias?: string[]; v: [number, number, number, number] };

const F: Food[] = [
  { en: "white rice cooked", es: "Arroz blanco", alias: ["rice", "white rice", "steamed rice"], v: [130, 2.7, 28.2, 0.3] },
  { en: "brown rice cooked", es: "Arroz integral", alias: ["brown rice"], v: [123, 2.7, 25.6, 1] },
  { en: "grilled chicken breast", es: "Pechuga de pollo a la plancha", alias: ["chicken breast", "chicken", "grilled chicken"], v: [165, 31, 0, 3.6] },
  { en: "fried chicken", es: "Pollo frito", v: [246, 19, 8, 15] },
  { en: "beef steak", es: "Bistec de res", alias: ["steak", "beef"], v: [250, 26, 0, 15] },
  { en: "ground beef cooked", es: "Carne molida", alias: ["ground beef", "minced meat"], v: [254, 26, 0, 17] },
  { en: "pork chop", es: "Chuleta de cerdo", alias: ["pork"], v: [231, 25, 0, 14] },
  { en: "salmon cooked", es: "Salmón", alias: ["salmon"], v: [206, 22, 0, 12] },
  { en: "tuna canned in water", es: "Atún en agua", alias: ["tuna"], v: [116, 26, 0, 0.8] },
  { en: "shrimp cooked", es: "Camarones", alias: ["shrimp", "prawns"], v: [99, 24, 0.2, 0.3] },
  { en: "egg boiled", es: "Huevo cocido", alias: ["egg", "eggs", "hard boiled egg"], v: [155, 12.6, 1.1, 10.6] },
  { en: "fried egg", es: "Huevo frito", v: [196, 13.6, 0.8, 15] },
  { en: "scrambled eggs", es: "Huevos revueltos", v: [149, 10, 1.6, 11] },
  { en: "broccoli steamed", es: "Brócoli", alias: ["broccoli"], v: [35, 2.4, 7.2, 0.4] },
  { en: "mixed green salad", es: "Ensalada verde", alias: ["salad", "green salad", "lettuce"], v: [17, 1.2, 3.3, 0.2] },
  { en: "tomato", es: "Tomate", alias: ["tomatoes"], v: [18, 0.9, 3.9, 0.2] },
  { en: "avocado", es: "Aguacate", alias: ["guacamole"], v: [160, 2, 8.5, 14.7] },
  { en: "black beans cooked", es: "Frijoles negros", alias: ["beans", "black beans", "refried beans"], v: [132, 8.9, 23.7, 0.5] },
  { en: "lentils cooked", es: "Lentejas", alias: ["lentils"], v: [116, 9, 20, 0.4] },
  { en: "chickpeas cooked", es: "Garbanzos", alias: ["chickpeas", "hummus"], v: [164, 8.9, 27.4, 2.6] },
  { en: "pasta cooked", es: "Pasta", alias: ["spaghetti", "noodles", "penne"], v: [158, 5.8, 30.9, 0.9] },
  { en: "pasta with tomato sauce", es: "Pasta con salsa de tomate", alias: ["spaghetti bolognese"], v: [130, 4.5, 22, 2.5] },
  { en: "bread white", es: "Pan blanco", alias: ["bread", "toast", "white bread"], v: [265, 9, 49, 3.2] },
  { en: "whole wheat bread", es: "Pan integral", v: [247, 13, 41, 3.4] },
  { en: "corn tortilla", es: "Tortilla de maíz", alias: ["tortilla", "tortillas"], v: [218, 5.7, 44.6, 2.9] },
  { en: "flour tortilla", es: "Tortilla de harina", v: [304, 8, 50, 8] },
  { en: "potato boiled", es: "Papa cocida", alias: ["potato", "potatoes", "mashed potatoes"], v: [87, 1.9, 20.1, 0.1] },
  { en: "french fries", es: "Papas fritas", alias: ["fries", "chips"], v: [312, 3.4, 41, 15] },
  { en: "sweet potato", es: "Camote", v: [90, 2, 20.7, 0.2] },
  { en: "oatmeal cooked", es: "Avena", alias: ["oats", "porridge", "oatmeal"], v: [71, 2.5, 12, 1.5] },
  { en: "banana", es: "Plátano", alias: ["bananas"], v: [89, 1.1, 22.8, 0.3] },
  { en: "apple", es: "Manzana", alias: ["apples"], v: [52, 0.3, 13.8, 0.2] },
  { en: "orange", es: "Naranja", v: [47, 0.9, 11.8, 0.1] },
  { en: "strawberries", es: "Fresas", alias: ["strawberry", "berries"], v: [32, 0.7, 7.7, 0.3] },
  { en: "mango", es: "Mango", v: [60, 0.8, 15, 0.4] },
  { en: "papaya", es: "Papaya", v: [43, 0.5, 10.8, 0.3] },
  { en: "greek yogurt plain", es: "Yogur griego", alias: ["yogurt", "greek yogurt"], v: [97, 9, 3.9, 5] },
  { en: "whole milk", es: "Leche entera", alias: ["milk"], v: [61, 3.2, 4.8, 3.3] },
  { en: "cheddar cheese", es: "Queso", alias: ["cheese"], v: [403, 25, 1.3, 33] },
  { en: "fresh cheese", es: "Queso fresco", alias: ["queso fresco", "panela"], v: [299, 18, 3, 24] },
  { en: "butter", es: "Mantequilla", v: [717, 0.9, 0.1, 81] },
  { en: "olive oil", es: "Aceite de oliva", alias: ["oil"], v: [884, 0, 0, 100] },
  { en: "peanut butter", es: "Crema de cacahuate", v: [588, 25, 20, 50] },
  { en: "almonds", es: "Almendras", alias: ["nuts"], v: [579, 21, 22, 50] },
  { en: "pizza", es: "Pizza", alias: ["pepperoni pizza", "cheese pizza"], v: [266, 11, 33, 10] },
  { en: "hamburger", es: "Hamburguesa", alias: ["burger", "cheeseburger"], v: [254, 13, 24, 12] },
  { en: "hot dog", es: "Hot dog", v: [290, 10, 24, 17] },
  { en: "tacos", es: "Tacos", alias: ["taco"], v: [226, 9, 20, 12] },
  { en: "burrito", es: "Burrito", v: [206, 8, 26, 8] },
  { en: "quesadilla", es: "Quesadilla", v: [300, 13, 25, 16] },
  { en: "sushi", es: "Sushi", alias: ["sushi roll", "maki"], v: [150, 5, 29, 1.5] },
  { en: "fried rice", es: "Arroz frito", v: [168, 6, 22, 6] },
  { en: "chocolate cake", es: "Pastel de chocolate", alias: ["cake"], v: [371, 5, 51, 17] },
  { en: "cookies", es: "Galletas", alias: ["cookie"], v: [488, 5, 65, 24] },
  { en: "ice cream", es: "Helado", v: [207, 3.5, 24, 11] },
  { en: "chocolate", es: "Chocolate", v: [546, 4.9, 61, 31] },
  { en: "orange juice", es: "Jugo de naranja", alias: ["juice"], v: [45, 0.7, 10.4, 0.2] },
  { en: "soda", es: "Refresco", alias: ["cola", "soft drink"], v: [42, 0, 10.6, 0] },
  { en: "coffee with milk", es: "Café con leche", alias: ["latte", "cappuccino"], v: [42, 2.4, 4, 1.8] },
  { en: "black coffee", es: "Café negro", alias: ["coffee", "espresso"], v: [2, 0.1, 0, 0] },
  { en: "soup vegetable", es: "Sopa de verduras", alias: ["soup", "vegetable soup"], v: [40, 1.5, 7, 0.8] },
  { en: "carrots", es: "Zanahoria", alias: ["carrot"], v: [41, 0.9, 9.6, 0.2] },
  { en: "corn", es: "Elote", alias: ["sweet corn"], v: [96, 3.4, 21, 1.5] },
  { en: "onion", es: "Cebolla", v: [40, 1.1, 9.3, 0.1] },
  { en: "bell pepper", es: "Pimiento", alias: ["peppers"], v: [26, 1, 6, 0.3] },
  { en: "spinach", es: "Espinaca", v: [23, 2.9, 3.6, 0.4] },
  { en: "cucumber", es: "Pepino", v: [15, 0.7, 3.6, 0.1] },
  { en: "tofu", es: "Tofu", v: [76, 8, 1.9, 4.8] },
  { en: "mozzarella", es: "Mozzarella", alias: ["mozzarella cheese", "fresh mozzarella", "burrata"], v: [280, 28, 3.1, 17] },
  { en: "white fish cooked", es: "Pescado blanco", alias: ["fish", "white fish", "tilapia", "cod", "grilled fish"], v: [128, 26, 0, 2.7] },
  { en: "roast chicken", es: "Pollo asado", alias: ["roasted chicken", "rotisserie chicken", "chicken thigh"], v: [190, 29, 0, 7.4] },
  { en: "salt", es: "Sal", alias: ["pepper", "spices"], v: [0, 0, 0, 0] },
  { en: "basil", es: "Albahaca", alias: ["herbs", "parsley", "cilantro"], v: [23, 3.2, 2.7, 0.6] },
  { en: "tomato sauce", es: "Salsa de tomate", alias: ["marinara", "pasta sauce"], v: [29, 1.3, 6.5, 0.2] },
  { en: "flour", es: "Harina de trigo", alias: ["wheat flour"], v: [364, 10, 76, 1] },
  { en: "margherita pizza", es: "Pizza margarita", alias: ["neapolitan pizza"], v: [250, 11, 31, 9] },
  { en: "chicken soup", es: "Caldo de pollo", alias: ["consomme", "chicken broth soup"], v: [36, 3.5, 3, 1.2] },
  { en: "enchiladas", es: "Enchiladas", v: [196, 9, 18, 10] },
  { en: "chilaquiles", es: "Chilaquiles", v: [210, 7, 22, 11] },
  { en: "pozole", es: "Pozole", v: [90, 6, 9, 3.5] },
  { en: "tamale", es: "Tamal", alias: ["tamales"], v: [215, 6, 23, 11] },
  { en: "granola", es: "Granola", v: [471, 10, 64, 20] },
  { en: "pancakes", es: "Hot cakes", alias: ["pancake"], v: [227, 6, 28, 10] },
  // Compuestos cuyo sustantivo principal engaña ("rice CAKE" no es pastel, "cauliflower RICE" no es arroz).
  { en: "rice cake", es: "Galleta de arroz", alias: ["rice cakes", "puffed rice cake", "rice crackers"], v: [387, 8.2, 81.5, 2.8] },
  { en: "cauliflower rice", es: "Arroz de coliflor", alias: ["riced cauliflower", "cauliflower"], v: [25, 1.9, 5, 0.3] },
  { en: "butter chicken", es: "Pollo a la mantequilla", alias: ["chicken tikka masala", "murgh makhani"], v: [150, 12, 5, 9] },
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["cooked", "boiled", "steamed", "grilled", "fried", "raw", "plain", "fresh", "with", "and", "de", "con", "la", "el", "en", "a", "the", "of", "canned", "in", "water"]);
const meaningful = (w: string) => w.length > 2 && !STOP.has(w);
const index = F.map((f) => ({ f, keys: [f.en, f.es, ...(f.alias ?? [])].map(norm) }));

const words = (s: string) => s.split(" ").filter(meaningful);

/**
 * Modificadores que cambian el alimento por completo ("cauliflower rice", "diet soda", "almond milk"):
 * si la consulta los trae y la clave no, la coincidencia parcial no es fiable y se deja a USDA.
 */
const SUBSTITUTE = new Set(["cauliflower", "zucchini", "konjac", "shirataki", "keto", "diet", "zero", "sugarfree", "vegan", "almond", "soy", "oat", "coconut", "rice", "protein"]);

/**
 * Busca por palabras completas (nunca por fragmentos: "sal" no coincide con "salmón").
 * Gana el alimento cuyas palabras están TODAS en la consulta, prefiriendo el más específico.
 */
export function lookupLocal(name: string): { ref: string; name_es: string; per100: Per100 } | null {
  const q = norm(name);
  const qw = new Set(words(q));
  if (!q) return null;
  let best: { f: Food; score: number } | null = null;
  for (const { f, keys } of index) {
    for (const k of keys) {
      let score = 0;
      if (k === q) score = 1000;
      else {
        const kw = words(k);
        // Bonus si coincide la última palabra (el sustantivo principal en inglés: "chicken TACOS").
        const head = q.split(" ").filter(meaningful).at(-1);
        const blocked = [...qw].some((w) => SUBSTITUTE.has(w) && !kw.includes(w));
        if (kw.length && !blocked && kw.every((w) => qw.has(w))) score = kw.length * 10 + kw.length / Math.max(qw.size, 1) + (kw.at(-1) === head ? 5 : 0);
      }
      if (score > (best?.score ?? 0)) best = { f, score };
    }
  }
  if (!best) return null;
  const [kcal, protein_g, carbs_g, fat_g] = best.f.v;
  return { ref: `local:${norm(best.f.en).replace(/ /g, "_")}`, name_es: best.f.es, per100: { kcal, protein_g, carbs_g, fat_g } };
}

export function searchLocal(q: string, limit = 8) {
  const n = norm(q);
  return index.filter(({ keys }) => keys.some((k) => k.includes(n))).slice(0, limit).map(({ f }) => ({
    ref: `local:${norm(f.en).replace(/ /g, "_")}`, name: f.es, name_en: f.en,
    per100: { kcal: f.v[0], protein_g: f.v[1], carbs_g: f.v[2], fat_g: f.v[3] },
  }));
}
