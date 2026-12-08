-- Nuevo tipo de comida "once" (merienda de la tarde, ~18:00) entre almuerzo y cena. Aditivo: el codigo anterior nunca escribe 'once'.
ALTER TYPE "meal_log"."meal_type" ADD VALUE IF NOT EXISTS 'once' BEFORE 'dinner';
