export type Target = { kcal: number; proteinG: number; carbsG: number; fatG: number; waterGlasses: number };
export type Item = { id: string; name: string; grams: number; kcal: number; proteinG: number; carbsG: number; fatG: number; aiConfidence: number | null; userEdited: boolean; foodRef?: string | null };
export type Meal = {
  id: string; localDate: string; eatenAt: string; type: "breakfast" | "lunch" | "once" | "dinner" | "snack";
  source: string; title: string; photoKey: string | null; kcal: number; proteinG: number; carbsG: number; fatG: number; items?: Item[];
};
export type Day = { date: string; meals: Meal[]; totals: { kcal: number; proteinG: number; carbsG: number; fatG: number }; water: number };
export type ProfileRes = {
  profile: { sex: string; birthYear: number; heightCm: number; activity: string; goal: string; weeklyRateKg: number; targetWeightKg: number | null } | null;
  target: Target | null; weight: { date: string; kg: number } | null;
};
